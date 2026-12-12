// 맥의 사진 앱 연동에서 쓰는 계산. 화면, 서버(worker.ts), 다리(도구/클로드다리.mjs)가 함께 쓰고 logic.test.ts로 시험한다.
// 다리가 node로 이 파일을 바로 불러오므로 다른 파일을 불러오지 않고, 지울 수 있는 형 표기만 쓴다(enum 따위를 쓰지 않는다).
// 지키는 것: 보관함은 읽기만 한다. 숨긴 사진과 지운 사진은 빼고, 사진 자체는 클로드에게 보내지 않는다(일기 초안에는 장수와 시간대만 준다).

export const APPLE_EPOCH = 978307200;   // 보관함의 시각은 2001-01-01(UTC)부터의 초
export const DAY_MAX = 500;             // 한 번에 돌려주는 목록의 장수
export const SPAN_MAX = 62;             // 한 번에 볼 수 있는 기간(일). 긴 여행도 두 달까지
export const ADD_MAX = 60;              // 한 번에 가져오는 장수
export const FULL_MAX = 8 * 1024 * 1024, THUMB_MAX = 2 * 1024 * 1024; // 미리보기 파일 하나의 크기 한도
export const PHOTO_PREFIX = 'pa-';      // 사진 앱에서 가져온 사진의 저장소 id 머리. 뒤에 사진 앱의 uuid를 그대로 붙여 같은 사진을 알아본다

// 목록의 한 장. at은 찍은 때(유닉스 밀리초), loc은 위도와 경도(없으면 null)
// shot: 화면을 찍은 그림(보관함의 종류 값 10). 여행일지의 대표 사진 자동 선택에서 뺀다(2026-12-12)
export interface LibPhoto { id: string; at: number; video: boolean; loc: [number, number] | null; fav: boolean; w: number; h: number; shot?: boolean }

const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
// 사진 앱의 uuid인지 검사하고 대문자로 맞춘다. 맞지 않으면 null
export function cleanUuid(v: unknown): string | null { const s = typeof v === 'string' ? v.trim().toUpperCase() : ''; return UUID.test(s) ? s : null; }
// 보관함의 폴더 이름(ZDIRECTORY). 영문자, 숫자, 밑줄, 붙임표, 빗금만 받는다(점이 없으니 위 폴더로 올라갈 수 없다)
export function cleanDir(v: unknown): string | null { const s = typeof v === 'string' ? v : ''; return /^[0-9A-Za-z_-][0-9A-Za-z_/-]{0,63}$/.test(s) && !s.includes('//') ? s : null; }

// YYYY-MM-DD가 실제 있는 날인지
export function isDay(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d && y >= 2000 && y <= 2100;
}
const utcDay = (s: string) => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d); };
// 날짜(그 지역의 하루)를 보관함의 시각 범위로 바꾼다. tz는 그 지역이 UTC보다 앞선 분(한국 540). 끝은 다음 날 0시(포함하지 않음)
// 날짜가 틀렸거나, 끝이 시작보다 앞서거나, 기간이 너무 길면 null
export function libRange(from: string, to: string, tz: number): { a: number; b: number; days: number } | null {
  if (!isDay(from) || !isDay(to) || !Number.isInteger(tz) || Math.abs(tz) > 14 * 60) return null;
  const s = utcDay(from), e = utcDay(to), days = Math.round((e - s) / 86400000) + 1;
  if (days < 1 || days > SPAN_MAX) return null;
  const a = s / 1000 - tz * 60 - APPLE_EPOCH, b = e / 1000 + 86400 - tz * 60 - APPLE_EPOCH;
  return { a, b, days };
}

// sqlite3에 넘길 질의. 들어가는 값은 계산한 정수와 검사한 uuid뿐이라 바깥의 글이 질의에 섞이지 않는다
const SHOWN = 'COALESCE(ZHIDDEN, 0) = 0 AND COALESCE(ZTRASHEDSTATE, 0) = 0 AND COALESCE(ZVISIBILITYSTATE, 0) = 0 AND ZKIND IN (0, 1)';
export function dayQuery(r: { a: number; b: number }, limit = DAY_MAX): string {
  const a = Math.floor(Number(r.a)), b = Math.ceil(Number(r.b)), n = Math.max(1, Math.min(DAY_MAX, Math.floor(Number(limit)) || DAY_MAX));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b <= a) throw new Error('기간이 맞지 않습니다');
  return `SELECT ZUUID AS u, ZDATECREATED AS t, ZKIND AS k, ZLATITUDE AS la, ZLONGITUDE AS lo, ZFAVORITE AS f, ZWIDTH AS w, ZHEIGHT AS h, ZDIRECTORY AS d, ZKINDSUBTYPE AS s, COUNT(*) OVER () AS n FROM ZASSET WHERE ZDATECREATED >= ${a} AND ZDATECREATED < ${b} AND ${SHOWN} ORDER BY ZDATECREATED, ZUUID LIMIT ${n};`;
}
// 미리보기 하나를 찾을 때: uuid로 폴더를 찾는다. 숨긴 사진과 지운 사진은 찾지 않는다
export function fileQuery(uuid: string): string {
  const u = cleanUuid(uuid); if (!u) throw new Error('사진 id가 맞지 않습니다');
  return `SELECT ZDIRECTORY AS d FROM ZASSET WHERE ZUUID = '${u}' AND ${SHOWN} LIMIT 1;`;
}

// sqlite3가 준 줄을 목록으로 바꾼다. 모양이 이상한 줄은 버린다. 위치가 없으면 보관함에는 -180이 들어 있다
export function rowsToPhotos(rows: unknown): { list: LibPhoto[]; total: number } {
  const list: LibPhoto[] = []; let total = 0;
  for (const r of Array.isArray(rows) ? rows as any[] : []) {
    const id = cleanUuid(r?.u), t = Number(r?.t); if (!id || !Number.isFinite(t)) continue;
    const la = Number(r.la), lo = Number(r.lo), has = Number.isFinite(la) && Number.isFinite(lo) && la >= -90 && la <= 90 && lo > -180 && lo <= 180 && !(la === 0 && lo === 0);
    list.push({ id, at: Math.round((t + APPLE_EPOCH) * 1000), video: Number(r.k) === 1, loc: has ? [Math.round(la * 1e5) / 1e5, Math.round(lo * 1e5) / 1e5] : null, fav: Number(r.f) === 1, w: Math.max(0, Math.round(Number(r.w) || 0)), h: Math.max(0, Math.round(Number(r.h) || 0)), ...(Number(r.s) === 10 ? { shot: true } : {}) });
    total = Math.max(total, Number(r.n) || 0);
  }
  return { list, total: Math.max(total, list.length) };
}

// 미리보기 파일 고르기. names는 그 폴더의 파일 이름들이다.
// full: resources/derivatives/<폴더>/<uuid>_1_*.jpeg 중 105_c를 먼저, 없으면 102_o, 그다음 아무것이나
// thumb: resources/derivatives/masters/<폴더>/<uuid>_4_*.jpeg (격자에 쓰는 작은 그림)
export function pickPreview(names: string[], uuid: string, size: 'full' | 'thumb'): string | null {
  const u = cleanUuid(uuid); if (!u) return null;
  const head = u + (size === 'full' ? '_1_' : '_4_'), ok = names.filter(n => n.startsWith(head) && n.endsWith('.jpeg') && /^[0-9A-F-]+_\d+_\d+_[a-z]+\.jpeg$/.test(n)).sort();
  if (!ok.length) return null;
  if (size === 'thumb') return ok[0];
  return ok.find(n => n.endsWith('_105_c.jpeg')) || ok.find(n => n.endsWith('_102_o.jpeg')) || ok[0];
}
// 받은 내용이 JPEG인지(앞의 세 바이트)
export const isJpeg = (b: Uint8Array): boolean => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/* ---------- 기록에 붙이기 ---------- */
export const photoBlobId = (uuid: string): string => PHOTO_PREFIX + uuid;
// 기록의 사진 중 사진 앱에서 가져온 것의 uuid
export function appUuids(photos: string[] | undefined): Set<string> { const s = new Set<string>(); for (const p of photos || []) if (p.startsWith(PHOTO_PREFIX)) { const u = cleanUuid(p.slice(PHOTO_PREFIX.length)); if (u) s.add(u); } return s; }
// 고른 사진 중 기록에 새로 붙일 것: 이미 붙은 것과 겹친 것, 모양이 틀린 것은 빼고 한도까지만
export function photosToAdd(photos: string[] | undefined, picked: unknown[]): string[] {
  const have = appUuids(photos), out: string[] = [];
  for (const x of picked) { const u = cleanUuid(x); if (u && !have.has(u) && !out.includes(u)) out.push(u); if (out.length >= ADD_MAX) break; }
  return out;
}
// 기록의 사진 뒤에 새로 붙인 사진을 더한 목록(붙일 수 있었던 uuid만 받는다)
export const withAdded = (photos: string[] | undefined, added: string[]): string[] => { const cur = photos || [], have = appUuids(cur); return [...cur, ...added.filter(u => !have.has(u)).map(photoBlobId)]; };
// 그날 찍은 사진 중 아직 기록에 붙이지 않은 것의 수(오늘 화면의 알림)
export const notAdded = (list: LibPhoto[], photos: string[] | undefined): number => { const have = appUuids(photos); return list.filter(p => !have.has(p.id)).length; };

/* ---------- 화면에 보일 글 ---------- */
// 그 지역 시각의 날짜와 시. tz는 UTC보다 앞선 분
export const localDay = (at: number, tz: number): string => new Date(at + tz * 60000).toISOString().slice(0, 10);
export const localHour = (at: number, tz: number): number => new Date(at + tz * 60000).getUTCHours();
export const localTime = (at: number, tz: number): string => new Date(at + tz * 60000).toISOString().slice(11, 16);
// 날짜별로 나누기(여행처럼 여러 날일 때 격자에 날짜 머리를 단다)
export function byDay(list: LibPhoto[], tz: number): [string, LibPhoto[]][] { const m = new Map<string, LibPhoto[]>(); for (const p of list) { const d = localDay(p.at, tz); if (!m.has(d)) m.set(d, []); m.get(d)!.push(p); } return [...m.entries()]; }

// 시간대: 새벽(0~5시), 아침(6~11시), 오후(12~17시), 저녁(18~20시), 밤(21~23시)
export const PARTS: [string, number][] = [['새벽', 6], ['아침', 12], ['오후', 18], ['저녁', 21], ['밤', 24]];
export const partOf = (h: number): string => PARTS.find(([, end]) => h < end)![0];
// 일기 초안에 주는 재료: 그날 찍은 사진과 영상의 수와 시간대. 사진의 내용은 주지 않는다
export function photoBrief(list: LibPhoto[], tz: number, day = '오늘'): string {
  if (!list.length) return `사진 앱: ${day} 찍은 사진이 없다.`;
  const n = list.filter(p => !p.video).length, v = list.length - n, cnt = new Map<string, number>();
  for (const p of list) { const k = partOf(localHour(p.at, tz)); cnt.set(k, (cnt.get(k) || 0) + 1); }
  const parts = PARTS.map(([k]) => k).filter(k => cnt.has(k)).map(k => `${k} ${cnt.get(k)}`).join(', ');
  const first = localTime(list[0].at, tz), last = localTime(list[list.length - 1].at, tz);
  return `사진 앱: ${day} 찍은 ${[n ? `사진 ${n}장` : '', v ? `영상 ${v}개` : ''].filter(Boolean).join('과 ')}. 시간대별로 ${parts}${list.length > 1 ? `, 처음은 ${first}, 마지막은 ${last}` : `, ${first}`}. 사진의 내용은 볼 수 없으니 무엇을 찍었는지 짐작해 쓰지 않는다. 사진이 많았던 시간대에 무언가를 했다는 정도만 참고한다.`;
}
