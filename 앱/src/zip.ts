// zip 파일 읽기와 쓰기. 새 의존성 없이 필요한 만큼만 한다.
// 읽기: 카드 내역의 xlsx(엑셀 파일은 zip 안의 XML이다)와 사진 포함 백업 파일을 읽는다. 압축은 브라우저와 node에 있는 DecompressionStream('deflate-raw')로 푼다.
//   파일 전체를 메모리에 올리지 않게, 원하는 구간만 읽는 함수(ReadAt)를 받는다(브라우저는 File.slice, 시험은 Uint8Array).
// 쓰기: 사진 포함 백업(도구/백업.mjs와 설정의 사진 포함 내보내기)을 압축하지 않고(사진은 이미 JPEG라 더 줄지 않는다) 담는다. 4GB를 넘는 zip(zip64)은 만들지 않는다.
// 화면과 떨어진 계산이라 logic.test.ts로 시험하고, node가 바로 불러 쓴다(도구/백업.mjs).

export type ReadAt = (start: number, end: number) => Promise<Uint8Array>;
export interface ZipEntry { name: string; method: number; csize: number; usize: number; local: number; crc: number }
const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u32 = (b: Uint8Array, i: number) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
export const isZip = (b: Uint8Array): boolean => b.length >= 4 && b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04;
export const readerOf = (b: Uint8Array): ReadAt => async (s, e) => b.subarray(s, Math.min(e, b.length));

// 끝의 목록(central directory)에서 파일 목록을 읽는다
export async function zipIndex(size: number, read: ReadAt): Promise<ZipEntry[]> {
  const tail = await read(Math.max(0, size - 65557), size);
  let e = -1; for (let i = tail.length - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error('zip 파일의 목록을 찾을 수 없습니다');
  const n = u16(tail, e + 10), cdSize = u32(tail, e + 12), cdAt = u32(tail, e + 16), cd = await read(cdAt, cdAt + cdSize), out: ZipEntry[] = [], dec = new TextDecoder();
  for (let i = 0, k = 0; k < n && i + 46 <= cd.length; k++) {
    if (u32(cd, i) !== 0x02014b50) break;
    const nameLen = u16(cd, i + 28), extra = u16(cd, i + 30), comment = u16(cd, i + 32);
    out.push({ name: dec.decode(cd.subarray(i + 46, i + 46 + nameLen)), method: u16(cd, i + 10), crc: u32(cd, i + 16), csize: u32(cd, i + 20), usize: u32(cd, i + 24), local: u32(cd, i + 42) });
    i += 46 + nameLen + extra + comment;
  }
  return out;
}
async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new (globalThis as any).DecompressionStream('deflate-raw'), w = ds.writable.getWriter(); w.write(data); w.close();
  return new Uint8Array(await new Response(ds.readable).arrayBuffer());
}
// 파일 하나의 내용. 압축하지 않은 것(0)과 deflate(8)만 읽는다
export async function zipData(e: ZipEntry, read: ReadAt): Promise<Uint8Array> {
  const h = await read(e.local, e.local + 30); if (u32(h, 0) !== 0x04034b50) throw new Error('zip 파일 안의 파일을 읽을 수 없습니다');
  const at = e.local + 30 + u16(h, 26) + u16(h, 28), raw = await read(at, at + e.csize);
  if (e.method === 0) return raw;
  if (e.method === 8) return inflate(raw);
  throw new Error('이 방식으로 압축된 파일은 읽을 수 없습니다');
}

/* ---------- 쓰기 ---------- */
let table: Uint32Array | null = null;
export function crc32(b: Uint8Array, c = 0): number {
  if (!table) { table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let x = n; for (let k = 0; k < 8; k++) x = x & 1 ? 0xedb88320 ^ (x >>> 1) : x >>> 1; table[n] = x >>> 0; } }
  c = ~c >>> 0; for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 0xff] ^ (c >>> 8); return ~c >>> 0;
}
const le = (n: number, w: number) => { const b = new Uint8Array(w); for (let i = 0; i < w; i++) b[i] = (n >>> (8 * i)) & 0xff; return b; };
const cat = (...p: Uint8Array[]) => { const b = new Uint8Array(p.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of p) { b.set(x, o); o += x.length; } return b; };
// 압축하지 않고 차례로 쓰는 zip. add로 넣은 조각을 바로 내보내고(put), 마지막에 finish가 목록을 붙인다. 이름은 UTF-8(한글 이름)로 적는다
// node가 형 표시만 걷어 내고 바로 불러 쓰므로(도구/백업.mjs) 생성자의 매개변수 속성 같은 변환이 필요한 문법은 쓰지 않는다
export class ZipWriter {
  at = 0; list: { name: Uint8Array; crc: number; size: number; local: number }[] = []; put: (b: Uint8Array) => void | Promise<void>;
  constructor(put: (b: Uint8Array) => void | Promise<void>) { this.put = put; }
  async add(name: string, data: Uint8Array) {
    const nm = new TextEncoder().encode(name), crc = crc32(data);
    if (this.at + data.length > 0xfffffff0) throw new Error('백업이 4GB를 넘어 zip 파일 하나로 만들 수 없습니다');
    const head = cat(le(0x04034b50, 4), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(crc, 4), le(data.length, 4), le(data.length, 4), le(nm.length, 2), le(0, 2), nm);
    this.list.push({ name: nm, crc, size: data.length, local: this.at }); await this.put(head); await this.put(data); this.at += head.length + data.length;
  }
  async finish() {
    const start = this.at, parts = this.list.map(x => cat(le(0x02014b50, 4), le(20, 2), le(20, 2), le(0x0800, 2), le(0, 2), le(0, 2), le(0x21, 2), le(x.crc, 4), le(x.size, 4), le(x.size, 4), le(x.name.length, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 2), le(0, 4), le(x.local, 4), x.name));
    const cd = cat(...parts); await this.put(cd);
    await this.put(cat(le(0x06054b50, 4), le(0, 2), le(0, 2), le(this.list.length, 2), le(this.list.length, 2), le(cd.length, 4), le(start, 4), le(0, 2)));
  }
}
