// 여행일지(2026-12-12, 사용자 요청: 여행은 그 기간 사진을 끌어오고 영상을 올려 여행 일기를 예쁘게 쓸 수 있게)의 계산.
// 여행일지는 새 기록 종류가 아니다. 여행 기록 하나와 그 기간의 일기를 날짜별로 엮어 한 편으로 보여 주는 화면이다(JournalViews.tsx).
//   - 하루의 글은 그날의 일기다(여행 중의 일기가 곧 여행일지의 한 쪽). 여행일지에서 쓰면 그날의 일기가 만들어진다.
//   - 사진은 그날의 일기에 붙는다. 사진 앱에서 기간의 사진을 가져오면 찍은 날짜에 따라 날마다의 일기로 나눠 붙인다(spread).
//     찍은 때는 기록의 숨은 값 shots({ 사진 id: { at, v } })에 둔다. 여행 기록에 붙여 둔 사진도 이 값이 있으면 그날에 놓고, 없으면 여행 사진으로 따로 모은다.
//   - 그날 쓴 돈(가계부), 일정(시간과 장소)을 날짜 아래에 함께 보인다.
// 날짜는 여행지의 시각으로 가른다(숨은 값 tz: UTC보다 앞선 분. 없으면 이 기기의 시각). 한국에서 두 시간 느린 곳에서 자정 무렵에 찍은 사진이 다음 날로 넘어가지 않게.
// 화면과 떨어진 계산이라 journal.test.ts로 시험한다.
import type { Rec } from './model';

export const SHOTS = 'shots', TRIP_TZ = 'tz';
export const DAYS_MAX = 62;       // 사진 앱에서 한 번에 볼 수 있는 기간(photos.ts의 SPAN_MAX와 같다)
export const PICK_PER_DAY = 10;   // 대표 사진 자동 선택: 하루에 고르는 장수
export const SHOW_PER_DAY = 9;    // 여행일지에서 하루에 먼저 보이는 장수(넘으면 모두 보기)
export const WEATHER = ['맑음', '구름', '흐림', '비', '눈', '바람'];
export const WEATHER_KEY = 'weather';
export const NEAR_MS = 20000;     // 이 간격 안에 이어 찍은 사진은 비슷한 사진으로 보고 하나만 고른다
export const VIDEO_MAX = 300 * 1024 * 1024; // 올릴 수 있는 영상 하나의 크기
export const VIDEO_PREFIX = 'v-';
export const isVideoId = (id: unknown): boolean => typeof id === 'string' && id.startsWith(VIDEO_PREFIX);

export interface ShotMeta { at?: number; v?: 1 }
// video: 올린 영상(틀 수 있다). frame: 사진 앱의 영상에서 가져온 한 장면(미리보기 그림만 있어 틀 수 없다)
export interface JShot { id: string; at: number | null; video: boolean; frame?: boolean; rec: string }
export interface JDay { day: string; n: number; diary: Rec | null; shots: JShot[]; spend: Rec[]; spendSum: number; events: Rec[]; places: string[] }
export interface Journal { days: JDay[]; loose: JShot[]; cover: string | null; stats: { days: number; nights: number; photos: number; videos: number; spend: number; written: number; places: number } }

const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s + 'T00:00:00Z'));
const nextDay = (s: string): string => { const d = new Date(s + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
// 여행의 날짜들. 시작일이 없으면 빈 목록, 종료일이 없거나 앞서면 하루, 길면 DAYS_MAX까지
export function tripDays(trip: Rec): string[] {
  const from = trip.props.date, to = isDay(trip.props.end) && trip.props.end >= from ? trip.props.end : from; if (!isDay(from)) return [];
  const out: string[] = []; for (let d = from; d <= to && out.length < DAYS_MAX; d = nextDay(d)) out.push(d);
  return out;
}
// 여행지의 시각(UTC보다 앞선 분). 값이 없거나 틀리면 이 기기의 시각(def)
export const tripTz = (trip: Rec, def: number): number => { const v = trip.props[TRIP_TZ]; return Number.isInteger(v) && Math.abs(v) <= 14 * 60 ? v : def; };
export const dayAt = (at: number, tz: number): string => new Date(at + tz * 60000).toISOString().slice(0, 10);
export const timeAt = (at: number, tz: number): string => new Date(at + tz * 60000).toISOString().slice(11, 16);
// 고를 수 있는 시각 차이(한국 기준). 값은 UTC보다 앞선 분
export const TZ_CHOICES: [number, string][] = [[540, '한국과 같은 시각'], [480, '1시간 느림 (대만, 싱가포르, 발리)'], [420, '2시간 느림 (태국, 베트남)'], [330, '3시간 30분 느림 (인도)'], [240, '5시간 느림 (두바이)'], [120, '7시간 느림 (유럽, 여름)'], [60, '8시간 느림 (유럽, 겨울)'], [0, '9시간 느림 (런던, 겨울)'], [-240, '13시간 느림 (뉴욕, 여름)'], [-300, '14시간 느림 (뉴욕, 겨울)'], [-420, '16시간 느림 (로스앤젤레스, 여름)'], [-480, '17시간 느림 (로스앤젤레스, 겨울)'], [-600, '19시간 느림 (하와이)'], [600, '1시간 빠름 (괌, 시드니 겨울)'], [660, '2시간 빠름 (시드니, 여름)'], [780, '4시간 빠름 (뉴질랜드, 여름)']];

export const shotsOf = (r: Rec | null | undefined): Record<string, ShotMeta> => { const v = r?.props?.[SHOTS]; return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, ShotMeta> : {}; };
// 기록에 사진을 더할 때 함께 적을 찍은 때. 지금 붙어 있는 사진의 것만 남긴다(뺀 사진의 값이 쌓이지 않게)
export function withShots(r: Rec | null | undefined, photos: string[], add: Record<string, ShotMeta>): Record<string, ShotMeta> {
  const cur = shotsOf(r), out: Record<string, ShotMeta> = {};
  for (const id of photos) { const m = add[id] || cur[id]; if (m && (Number.isFinite(m.at) || m.v)) out[id] = { ...(Number.isFinite(m.at) ? { at: Math.round(m.at!) } : {}), ...(m.v ? { v: 1 as const } : {}) }; }
  return out;
}
const shotList = (r: Rec): JShot[] => { const m = shotsOf(r); return (r.photos || []).map(id => ({ id, at: Number.isFinite(m[id]?.at) ? m[id].at! : null, video: isVideoId(id), ...(!isVideoId(id) && m[id]?.v === 1 ? { frame: true } : {}), rec: r.id })); };
const byTime = (a: JShot, b: JShot) => (a.at ?? Infinity) - (b.at ?? Infinity);
const amount = (r: Rec) => Number(r.props.amount) || 0;
const slotStart = (r: Rec) => String(r.props.slot || '99');

// 여행 한 건을 날짜별로 엮는다. recs: 지우지 않은 기록 전부, spend: 여행 경비에 드는 지출(stitch.ts의 tripSpend가 고른 것), tz: 여행지의 시각
export function journalOf(trip: Rec, recs: Rec[], spend: Rec[], tz: number): Journal {
  const dates = tripDays(trip), set = new Set(dates), diaries = new Map<string, Rec>(), events = new Map<string, Rec[]>();
  for (const r of recs) {
    if (r.deleted || !set.has(r.props.date)) continue;
    if (r.kind === 'diary') { const old = diaries.get(r.props.date); if (!old || r.createdAt < old.createdAt) diaries.set(r.props.date, r); }
    else if (r.kind === 'event') { let l = events.get(r.props.date); if (!l) events.set(r.props.date, l = []); l.push(r); }
  }
  // 여행 기록에 붙여 둔 사진: 찍은 때를 알면 그날로, 모르면 여행 사진으로
  const mine = shotList(trip), placed = new Map<string, JShot[]>(), loose: JShot[] = [];
  for (const s of mine) { const d = s.at != null ? dayAt(s.at, tz) : ''; if (d && set.has(d)) { let l = placed.get(d); if (!l) placed.set(d, l = []); l.push(s); } else loose.push(s); }
  const days: JDay[] = dates.map((day, i) => {
    const diary = diaries.get(day) || null, seen = new Set<string>(), shots = [...(diary ? shotList(diary) : []), ...(placed.get(day) || [])].filter(s => !seen.has(s.id) && !!seen.add(s.id));
    // 찍은 때를 아는 것은 시간순으로, 모르는 것(직접 올린 사진과 영상)은 붙인 차례대로 뒤에
    const timed = shots.filter(s => s.at != null).sort(byTime), rest = shots.filter(s => s.at == null);
    const sp = spend.filter(r => r.props.date === day), ev = (events.get(day) || []).sort((a, b) => slotStart(a).localeCompare(slotStart(b)));
    const places = [...new Set(ev.map(e => String(e.props.place || '').trim()).filter(Boolean))];
    return { day, n: i + 1, diary, shots: [...timed, ...rest], spend: sp, spendSum: sp.reduce((s, r) => s + amount(r), 0), events: ev, places };
  });
  const all = [...days.flatMap(d => d.shots), ...loose], firstStill = (l: JShot[]) => l.find(s => !s.video)?.id || null;
  const cover = (trip.photos || []).find(id => !isVideoId(id)) || firstStill(days.flatMap(d => d.shots)) || null;
  const stats = { days: dates.length, nights: Math.max(0, dates.length - 1), photos: all.filter(s => !s.video).length, videos: all.filter(s => s.video).length, spend: days.reduce((s, d) => s + d.spendSum, 0),
    written: days.filter(d => !!d.diary && d.diary.body.trim().length > 0).length, places: new Set(days.flatMap(d => d.places)).size };
  return { days, loose, cover, stats };
}
export const nightsText = (n: number): string => n <= 1 ? '당일' : `${n - 1}박 ${n}일`;

/* ---------- 대표 사진 고르기: 하루에 수십, 수백 장일 때 날마다 몇 장만 먼저 고른다 ---------- */
// 좋아요 표시한 것을 먼저, 이어 찍은 비슷한 사진은 하나만, 남는 자리는 하루에 고르게 퍼지게 고른다. 돌려주는 차례는 찍은 순서
export function pickDay<T extends { id: string; at: number; fav?: boolean }>(list: T[], n = PICK_PER_DAY, near = NEAR_MS): T[] {
  const sorted = [...list].sort((a, b) => a.at - b.at), groups: T[][] = [];
  for (const p of sorted) { const g = groups[groups.length - 1]; if (g && p.at - g[g.length - 1].at <= near) g.push(p); else groups.push([p]); }
  // 묶음마다 하나: 좋아요가 있으면 그것, 없으면 가운데 것
  const reps = groups.map(g => g.find(p => p.fav) || g[Math.floor((g.length - 1) / 2)]);
  if (reps.length <= n) return reps;
  const favs = reps.filter(p => p.fav).slice(0, n), need = n - favs.length, rest = reps.filter(p => !p.fav), out = new Set(favs.map(p => p.id));
  for (let i = 0; i < need; i++) out.add(rest[Math.min(rest.length - 1, Math.round((i + 0.5) * rest.length / need - 0.5))].id);
  return reps.filter(p => out.has(p.id));
}
export function pickDays<T extends { id: string; at: number; fav?: boolean }>(list: T[], tz: number, n = PICK_PER_DAY): string[] {
  const m = new Map<string, T[]>(); for (const p of list) { const d = dayAt(p.at, tz); let l = m.get(d); if (!l) m.set(d, l = []); l.push(p); }
  return [...m.values()].flatMap(l => pickDay(l, n).map(p => p.id));
}
// 고른 사진을 찍은 날짜별로 나눈다(여행 기간 밖의 날짜는 가장 가까운 끝날에 붙인다: 출발 전날 밤이나 돌아온 새벽에 찍은 것)
export function spread<T extends { id: string; at: number }>(picked: T[], dates: string[], tz: number): Map<string, T[]> {
  const out = new Map<string, T[]>(); if (!dates.length) return out;
  for (const p of [...picked].sort((a, b) => a.at - b.at)) { let d = dayAt(p.at, tz); if (d < dates[0]) d = dates[0]; else if (d > dates[dates.length - 1]) d = dates[dates.length - 1]; let l = out.get(d); if (!l) out.set(d, l = []); l.push(p); }
  return out;
}
// 여행일지에서 만드는 그날 일기의 제목
export const dayTitle = (trip: Rec, n: number): string => `${String(trip.props.place || trip.title || '여행').trim().slice(0, 20)} ${n}일차`;

/* ---------- 사진 배치: 장수에 따라 한 장 크게, 둘, 셋, 그 뒤로는 격자 ---------- */
// 돌려주는 값은 줄마다 놓을 장수. 첫 줄에 한 장을 크게 두고, 나머지는 셋씩(남는 둘은 둘이서 한 줄, 하나는 앞줄에 넷으로)
export function rowsOf(n: number): number[] {
  if (n <= 0) return []; if (n <= 3) return [n]; if (n === 4) return [2, 2];
  const rows = [1]; let left = n - 1;
  while (left > 0) { if (left === 4) { rows.push(2, 2); break; } if (left === 2) { rows.push(2); break; } if (left === 1) { rows[rows.length - 1] += 1; break; } rows.push(3); left -= 3; }
  return rows;
}

/* ---------- 글감: 빈 쪽 앞에서 막히지 않게 날마다 세 가지를 내놓는다 ---------- */
// 누르면 그날 일기의 본문에 작은 제목으로 들어간다. 첫날, 가운데 날, 마지막 날이 다르고 가운데 날은 날짜에 따라 돌아가며 바뀐다
// 질문은 여행 일기 안내 글들이 권하는 것에서 골랐다(2026-12-12 조사: Day One, Vakantio, Our Escape Clause). 하루에 두세 개만 내놓는다
export const PROMPTS = {
  first: ['도착했을 때의 첫인상', '오늘 가장 기억에 남는 순간', '내일 기대하는 것'],
  mid: ['오늘 가장 기억에 남는 순간', '오늘 처음 먹은 음식과 맛', '오늘 처음 해 본 일', '날씨와 하루', '가장 웃겼던 일', '잘 안 풀린 일과 그다음', '가장 오래 머문 곳', '사진에 담지 못한 것', '아깝지 않았던 지출', '내일 기대하는 것'],
  last: ['돌아오는 길', '이 여행에서 가장 오래 기억할 것', '다시 간다면 바꿀 것'],
};
export function promptsFor(n: number, total: number): string[] {
  if (total >= 2 && n === 1) return PROMPTS.first; if (total >= 2 && n === total) return PROMPTS.last;
  const m = PROMPTS.mid, i = ((n - 1) * 3) % m.length; return [m[0], m[1 + (i % (m.length - 1))], m[1 + ((i + 3) % (m.length - 1))]].filter((x, k, a) => a.indexOf(x) === k);
}
// 글감을 본문 끝에 작은 제목으로 더한다. 이미 있으면 그대로 둔다
export function addPrompt(body: string, q: string): string { const b = String(body || '').replace(/\s+$/, ''), head = `### ${q}`; return b.split('\n').some(l => l.trim() === head) ? b : (b ? b + '\n\n' : '') + head + '\n'; }

/* ---------- 클로드에게 맡기는 그날의 초안 ---------- */
// 그날의 기록(지출, 일정, 사진의 수와 시간대)만으로 사실을 엮게 한다. 사진의 내용은 클로드에게 보내지 않는다(photos.ts의 원칙 그대로)
export function draftJob(trip: Rec, d: JDay, tz: number): string {
  const still = d.shots.filter(s => !s.video).length, vids = d.shots.length - still, times = d.shots.filter(s => s.at != null).map(s => timeAt(s.at!, tz));
  const lines = [
    `여행 일기 초안: 「${trip.title || '여행'}」의 ${d.n}일차(${d.day}) 일기를 쓴다.${trip.props.place ? ` 여행지는 ${trip.props.place}.` : ''}`,
    d.events.length ? `그날의 일정: ${d.events.map(e => `${e.props.slot ? e.props.slot + ' ' : ''}${e.title}${e.props.place ? `(${e.props.place})` : ''}`).join(', ')}.` : '',
    d.spend.length ? `그날 쓴 돈: ${d.spend.map(r => `${r.title} ${amount(r).toLocaleString('ko-KR')}원`).join(', ')}.` : '',
    d.shots.length ? `그날의 사진 ${still}장${vids ? `과 영상 ${vids}개` : ''}${times.length ? `, 찍은 때는 ${times[0]}부터 ${times[times.length - 1]}까지` : ''}. 사진의 내용은 볼 수 없으니 무엇을 찍었는지 짐작해 쓰지 않는다.` : '',
    '이 일기에 이미 적힌 글이 있으면 지우지 말고 살려서 잇는다. 위의 사실과 이 기록에 연결된 그날의 기록만 쓴다. 없는 일을 지어내지 않고, 느낌과 생각은 적지 않고 비워 둔다(사용자가 채운다).',
    '시간 순서로 서너 문단, 담담한 일기 말투로 쓴다. 다 쓰면 이 일기의 본문을 고친다.',
  ];
  return lines.filter(Boolean).join('\n');
}
