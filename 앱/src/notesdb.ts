// 메모 앱: 이 맥의 메모 보관함(~/Library/Group Containers/group.com.apple.notes/NoteStore.sqlite)에서 설정에 적은 폴더의 메모만 읽을 때 쓰는 계산.
// 다리(도구/클로드다리.mjs)가 node로 이 파일을 바로 불러오므로 다른 파일을 불러오지 않고, 지울 수 있는 형 표기만 쓴다. 서버(worker.ts)도 함께 쓰고 logic.test.ts로 시험한다.
// 지키는 것: 보관함은 읽기만 한다(sqlite3 -readonly, mode=ro). 메모 앱을 실행하거나 조작하지 않고 메모를 고치거나 지우지 않는다.
// 폴더 이름은 질의에 넣지 않는다(폴더 목록을 받아 이름이 같은 폴더의 번호만 넣는다). 잠긴 메모, 지운 메모, 최근 삭제된 항목 폴더의 메모는 읽지 않는다.
// 다른 폴더의 메모는 제목도 본문도 읽지 않는다(폴더 이름과 메모 수만 설정 화면에 보인다). 메모의 내용은 클로드에게 보내지 않는다.

export const MAC_EPOCH = 978307200;     // 보관함의 시각은 2001-01-01(UTC)부터의 초
export const NOTES_MAX = 60;            // 한 번에 읽는 메모 수(최근에 고친 것부터)
export const NOTE_DATA_MAX = 200000;    // 압축된 본문이 이보다 크면 읽지 않는다(바이트)
export const NOTE_TEXT_MAX = 20000;     // 메모 하나에서 쓰는 글자 수
export const NOTE_FOLDER = '결';        // 폴더 이름의 기본값
const TABLE = 'ZICCLOUDSYNCINGOBJECT';

// 폴더 이름: 앞뒤 빈칸을 떼고 40자까지. 줄바꿈 같은 제어 문자가 있으면 받지 않는다
export function cleanFolder(v: unknown): string | null {
  const s = typeof v === 'string' ? v.trim() : '';
  return s && s.length <= 40 && !/[\u0000-\u001f\u007f]/.test(s) ? s : null;
}
// 메모의 id(보관함의 ZIDENTIFIER). 영문자, 숫자, 붙임표만
export const cleanNoteId = (v: unknown): string | null => typeof v === 'string' && /^[0-9A-Za-z-]{8,64}$/.test(v) ? v : null;

/* ---------- 보관함 질의 ----------
   메모와 폴더는 한 표에 들어 있고, 칸 이름의 끝 숫자는 맥의 판마다 다르다(고친 때가 ZMODIFICATIONDATE1인 판과 아닌 판). 그래서 먼저 칸 이름을 받아 쓸 칸을 고른다 */
export const COLS_QUERY = `SELECT name FROM pragma_table_info('${TABLE}');`;
export interface NoteCols { mod: string; made: string }
const NEED = ['Z_PK', 'ZTITLE2', 'ZFOLDER', 'ZNOTEDATA', 'ZFOLDERTYPE', 'ZMARKEDFORDELETION', 'ZISPASSWORDPROTECTED', 'ZIDENTIFIER'];
// 쓸 칸 고르기. 꼭 있어야 하는 칸이 없으면 null(이 맥의 메모 보관함 모양을 모른다)
export function noteCols(rows: unknown): NoteCols | null {
  const names = new Set((Array.isArray(rows) ? rows as any[] : []).map(r => String(r?.name || '')));
  if (NEED.some(n => !names.has(n))) return null;
  const mod = ['ZMODIFICATIONDATE1', 'ZMODIFICATIONDATE'].find(n => names.has(n)), made = ['ZCREATIONDATE3', 'ZCREATIONDATE1', 'ZCREATIONDATE'].find(n => names.has(n));
  return mod && made ? { mod, made } : null;
}
// 폴더 목록: 번호, 이름, 그 폴더의 메모 수. 최근 삭제된 항목(ZFOLDERTYPE 1)과 스마트 폴더(3), 지운 폴더는 뺀다. 메모의 제목과 본문은 읽지 않는다
export const FOLDERS_QUERY = `SELECT f.Z_PK AS pk, f.ZTITLE2 AS t, (SELECT COUNT(*) FROM ${TABLE} n WHERE n.ZFOLDER = f.Z_PK AND n.ZNOTEDATA IS NOT NULL AND COALESCE(n.ZMARKEDFORDELETION, 0) = 0 AND COALESCE(n.ZISPASSWORDPROTECTED, 0) = 0) AS c FROM ${TABLE} f WHERE f.ZTITLE2 IS NOT NULL AND f.ZNOTEDATA IS NULL AND COALESCE(f.ZFOLDERTYPE, 0) = 0 AND COALESCE(f.ZMARKEDFORDELETION, 0) = 0 ORDER BY f.ZTITLE2 LIMIT 200;`;
export interface NoteFolder { pk: number; name: string; count: number }
export function rowsToFolders(rows: unknown): NoteFolder[] {
  return (Array.isArray(rows) ? rows as any[] : []).flatMap(r => { const pk = Number(r?.pk), name = cleanFolder(r?.t); return Number.isInteger(pk) && pk > 0 && name ? [{ pk, name, count: Math.max(0, Math.round(Number(r.c) || 0)) }] : []; });
}
// 이름이 같은 폴더의 번호(계정이 여럿이면 같은 이름의 폴더가 여럿일 수 있다). 대소문자와 앞뒤 빈칸은 가리지 않는다
export function folderPks(list: NoteFolder[], name: string): number[] { const want = (cleanFolder(name) || '').toLowerCase(); return want ? list.filter(f => f.name.toLowerCase() === want).map(f => f.pk) : []; }
// 그 폴더들의 메모: id, 고친 때, 만든 때, 압축된 본문(16진 글자). 잠긴 메모와 지운 메모는 빼고, 최근에 고친 것부터. 들어가는 값은 정수뿐이다
export function notesQuery(pks: number[], cols: NoteCols, limit = NOTES_MAX): string {
  const ids = [...new Set(pks.map(Number).filter(n => Number.isInteger(n) && n > 0))].slice(0, 20); if (!ids.length) throw new Error('폴더가 없습니다');
  if (!/^Z[A-Z0-9]+$/.test(cols.mod) || !/^Z[A-Z0-9]+$/.test(cols.made)) throw new Error('칸 이름이 맞지 않습니다');
  const n = Math.max(1, Math.min(NOTES_MAX, Math.floor(Number(limit)) || NOTES_MAX));
  return `SELECT n.ZIDENTIFIER AS id, n.${cols.mod} AS m, n.${cols.made} AS c, length(d.ZDATA) AS len, CASE WHEN length(d.ZDATA) <= ${NOTE_DATA_MAX} THEN hex(d.ZDATA) END AS z FROM ${TABLE} n JOIN ZICNOTEDATA d ON d.Z_PK = n.ZNOTEDATA WHERE n.ZFOLDER IN (${ids.join(', ')}) AND COALESCE(n.ZMARKEDFORDELETION, 0) = 0 AND COALESCE(n.ZISPASSWORDPROTECTED, 0) = 0 AND d.ZDATA IS NOT NULL ORDER BY n.${cols.mod} DESC LIMIT ${n};`;
}

/* ---------- 본문에서 글자 꺼내기 ----------
   메모의 본문(ZDATA)은 gzip으로 압축한 protobuf다. 압축은 다리가 node의 zlib로 풀고, 여기서는 푼 바이트에서 글자만 꺼낸다:
   맨 바깥의 2번 칸(문서) 안의 3번 칸(메모) 안의 2번 칸이 본문 글자다. 서식과 첨부는 읽지 않는다 */
function field(b: Uint8Array, want: number): Uint8Array | null {
  let i = 0;
  const varint = (): number => { let v = 0, s = 0; for (;;) { if (i >= b.length || s > 63) throw new Error('끝'); const c = b[i++]; v += (c & 0x7f) * 2 ** s; s += 7; if (!(c & 0x80)) return v; } };
  try {
    while (i < b.length) {
      const key = varint(), no = Math.floor(key / 8), type = key & 7;
      if (type === 0) varint();
      else if (type === 1) i += 8;
      else if (type === 5) i += 4;
      else if (type === 2) { const n = varint(); if (i + n > b.length) return null; if (no === want) return b.subarray(i, i + n); i += n; }
      else return null;
    }
  } catch { /* 중간에 끊긴 값 */ }
  return null;
}
export function noteText(proto: Uint8Array): string | null {
  const doc = field(proto, 2), note = doc && field(doc, 3), text = note && field(note, 2);
  if (!note) return null;
  return text ? new TextDecoder('utf-8').decode(text) : '';
}
// 본문 다듬기: 첨부 자리 글자(U+FFFC)를 떼고 줄바꿈을 맞춘다. 줄 끝의 빈칸과 앞뒤 빈 줄을 뗀다
export const cleanNoteText = (s: string): string => s.replace(/\uFFFC/g, '').replace(/\r\n?|\u2028|\u2029/g, '\n').split('\n').map(l => l.replace(/[ \t\u00a0]+$/, '')).join('\n').replace(/^\n+|\n+$/g, '').slice(0, NOTE_TEXT_MAX);

// 보관함에서 읽은 메모 하나. mod는 마지막으로 고친 때, made는 만든 때(유닉스 밀리초)
export interface RawNote { id: string; mod: number; made: number; text: string }
const hexBytes = (hex: string): Uint8Array => { const out = new Uint8Array(hex.length / 2); for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16); return out; };
// sqlite3가 준 줄을 메모로 바꾼다. gunzip은 다리가 넘긴다(node의 zlib). 너무 크거나 풀지 못한 메모는 skipped로, 글자가 없는 메모는 empty로 센다
export function rowsToNotes(rows: unknown, gunzip: (b: Uint8Array) => Uint8Array): { list: RawNote[]; skipped: number; empty: number } {
  const list: RawNote[] = []; let skipped = 0, empty = 0;
  const num = (v: unknown) => v == null || v === '' ? NaN : Number(v);
  for (const r of Array.isArray(rows) ? rows as any[] : []) {
    // 고친 때가 비어 있으면 만든 때를 쓴다. 둘 다 없으면 읽지 않는다
    const id = cleanNoteId(r?.id), c = num(r?.c), m = Number.isFinite(num(r?.m)) ? num(r?.m) : c; if (!id || !Number.isFinite(m)) { skipped++; continue; }
    if (typeof r.z !== 'string' || !r.z || r.z.length % 2 || !/^[0-9A-Fa-f]+$/.test(r.z)) { skipped++; continue; }
    let text: string | null = null; try { text = noteText(gunzip(hexBytes(r.z))); } catch { text = null; }
    if (text == null) { skipped++; continue; }
    const t = cleanNoteText(text); if (!t.trim()) { empty++; continue; }
    list.push({ id, mod: Math.round((m + MAC_EPOCH) * 1000), made: Math.round(((Number.isFinite(c) ? c : m) + MAC_EPOCH) * 1000), text: t });
  }
  return { list, skipped, empty };
}
// 다리의 답을 서버가 받을 때 한 번 더 모양을 본다
export function cleanNoteList(v: unknown): RawNote[] {
  return (Array.isArray(v) ? v as any[] : []).flatMap(x => { const id = cleanNoteId(x?.id); return id && Number.isFinite(Number(x.mod)) && typeof x.text === 'string' && x.text.trim() ? [{ id, mod: Number(x.mod), made: Number.isFinite(Number(x.made)) ? Number(x.made) : Number(x.mod), text: cleanNoteText(x.text) }] : []; }).slice(0, NOTES_MAX);
}
