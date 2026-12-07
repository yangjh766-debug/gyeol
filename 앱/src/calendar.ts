// 캘린더 화면(#calendar, 2026-12-01): 날짜가 있는 기록과 읽어 온 구글 캘린더 일정을 한 달력에 모아 본다. 여기에는 계산만 두고 화면은 CalendarPage.tsx가 그린다.
// 보일 종류(source)는 공간마다 다르다. 개인: 할 일의 기한, 핵심과 블록, 일기, 여행(기간), 집안일 예정, 가계부(기본 꺼짐), 날짜 속성이 있는 다른 종류와 기록 안의 표의 줄(기본 꺼짐).
// 업무: 업무의 기한, 회신 대기의 요청일과 기한, 반복 업무로 생긴 업무, 프로젝트의 기간(시작일부터 마감까지, 시작일이 없으면 마감만), 회의록, 핵심과 블록.
// 기록의 날짜별 색인(calIndex)은 store.ts의 calNow가 판마다 한 번 만든다(1만 건에서 달을 옮길 때 다시 훑지 않는다). 집안일의 앞으로 예정과 달력 일정은 보는 기간만 그때 계산한다.
// 화면과 떨어져 있어 logic.test.ts로 시험한다.
import { isDone, Kind, Prop, Rec, won } from './model';
import { addDays, occurrences } from './chores';
import { focusDone, parseSlot } from './focus';
import { Agenda, blockTag, CalEvent, hm, minOf, slotText } from './plan';
import { moveCheck, weekOf } from './week';

export type Space = 'home' | 'work';
// 보일 종류 하나: id, 이름, 색상(--th), 처음에 켜 둘지(def), 이 종류가 기대는 기록 종류(메뉴에서 꺼 두었으면 내지 않는다)
export interface CalSrc { id: string; name: string; hue: number; def: boolean; kind?: string }
// 달력에 놓이는 것 하나. 기록이면 id가 있고, 달력 일정이면 ev(시간이 있는 일정)나 allDay(종일)가 있다
export interface CalItem {
  key: string; src: string; id?: string; title: string;
  core?: boolean; side?: boolean;  // 핵심 3가지인지, 일정표에만 놓은 블록인지(둘을 다르게 그린다. 2026-12-07, 사용자 요청)
  who?: string[]; place?: string;  // 일정의 만난 사람과 장소(시간표의 블록과 그날 목록에 함께 보인다. 2026-12-07, 사용자 요청)
  from: string; to: string;        // 날짜. 하루짜리는 같다
  time?: [number, number];         // 시간(분)
  tag?: string; done?: boolean; sub?: string;
  dateKey?: string;                // 옮길 때 바꿀 날짜 속성(하루짜리)
  span?: [string, string];         // 기간 기록의 시작과 끝 속성(여행의 시작일과 종료일, 프로젝트의 시작일과 마감)
  fixed?: boolean;                 // 옮길 수 없음(집안일의 앞으로 예정, 달력 일정)
  ev?: CalEvent; allDay?: boolean;
}
export interface CalIndex { byDay: Map<string, CalItem[]>; spans: CalItem[] }

// 일정(event, 2026-12-01)은 두 공간 모두 맨 앞이고, 메뉴에서 꺼 두었어도 캘린더에는 보인다(만들 수도 있다)
const EV_SRC: CalSrc = { id: 'event', name: '일정', hue: 262, def: true, kind: 'event' };
// 개인 일정과 업무 일정의 색 구분(2026-12-03, 사용자 요청): 업무 공간이 있으면 두 공간의 캘린더가 일정을 모두 보이고, 기록의 space에 따라 출처를 나눠 색을 달리한다.
// 구분은 기록 창의 「구분」에서 바꾼다(기록의 space를 고친다). 업무 공간이 없으면 예전처럼 일정 하나다
export const WEV_SRC: CalSrc = { id: 'wevent', name: '업무 일정', hue: 190, def: true, kind: 'event' };
export const isEventSrc = (src: string): boolean => src === 'event' || src === 'wevent';
// 일정에 붙여 보일 글: 만난 사람, 그다음 장소. 사람이 넷을 넘으면 앞의 셋과 나머지 수
export const whoText = (it: { who?: string[]; place?: string }): string => { const w = it.who || [], names = w.length > 4 ? `${w.slice(0, 3).join(', ')} 외 ${w.length - 3}명` : w.join(', '); return [names, it.place || ''].filter(Boolean).join(', '); };
const HOME: CalSrc[] = [EV_SRC,
  { id: 'todo', name: '할 일', hue: 240, def: true, kind: 'todo' }, { id: 'focus', name: '핵심과 블록', hue: 22, def: true, kind: 'focus' },
  { id: 'diary', name: '일기', hue: 48, def: true, kind: 'diary' }, { id: 'trip', name: '여행', hue: 345, def: true, kind: 'trip' },
  { id: 'chore', name: '집안일', hue: 172, def: true, kind: 'chore' }, { id: 'money', name: '가계부', hue: 82, def: false, kind: 'money' },
];
const WORK: CalSrc[] = [EV_SRC,
  { id: 'wtask', name: '업무', hue: 240, def: true, kind: 'wtask' }, { id: 'wait', name: '회신 대기', hue: 308, def: true, kind: 'wtask' },
  { id: 'pack', name: '반복 업무', hue: 172, def: true, kind: 'wtask' }, { id: 'wproject', name: '프로젝트', hue: 205, def: true, kind: 'wproject' },
  { id: 'meeting', name: '회의록', hue: 140, def: true, kind: 'meeting' }, { id: 'focus', name: '핵심과 블록', hue: 22, def: true, kind: 'focus' },
];
export const GCAL_SRC: CalSrc = { id: 'gcal', name: '구글 캘린더 일정', hue: 230, def: true };
export const SUB_SRC: CalSrc = { id: 'sub', name: '기록 안의 표', hue: 60, def: false };
// 캘린더에 넣지 않는 종류: 클로드 요청, 속도 시험 기록, 수신함(날짜가 받은 날이다)
const NOT_CAL = ['ask', 'stress', 'inbox'];
const COVERED: Record<Space, Set<string | undefined>> = { home: new Set(HOME.map(s => s.kind)), work: new Set(WORK.map(s => s.kind)) };
export const WAIT_STATUS = '회신 대기';

export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
// 종류의 날짜 속성: 키가 date인 것이 먼저, 없으면 첫 날짜 속성
export const dateProp = (k: Kind): Prop | undefined => k.props.find(p => p.key === 'date' && p.type === 'date') || k.props.find(p => p.type === 'date');
const inSpace = (k: Kind, space: Space): boolean => k.id === 'event' || (space === 'work' ? k.space === 'work' || k.id === 'meeting' || k.id === 'focus' : k.space !== 'work');
// 일정 기록은 만든 공간(기록의 space)의 캘린더에만 보인다
const recSpace = (r: Rec): Space => r.space === 'work' ? 'work' : 'home';

// 보일 종류의 목록. shown: 그 종류가 메뉴에 보이는지(꺼 둔 종류는 내지 않는다), hueOf: 다른 종류의 색상, gcal: 구글 캘린더 일정을 보일지(설정에서 켰을 때)
export function calSources(space: Space, kinds: Kind[], shown: (id: string) => boolean, o: { gcal: boolean; hueOf?: (k: Kind) => number }): CalSrc[] {
  const has = new Map(kinds.filter(k => !k.hidden).map(k => [k.id, k])), two = kinds.some(k => k.space === 'work' && !k.hidden);
  const base = (space === 'work' ? WORK : HOME).flatMap(s => s !== EV_SRC || !two ? [s] : space === 'work' ? [WEV_SRC, { ...EV_SRC, name: '개인 일정' }] : [{ ...EV_SRC, name: '개인 일정' }, WEV_SRC]).filter(s => !s.kind || (has.has(s.kind) && (s.kind === 'event' || shown(s.kind))));
  const extra = kinds.filter(k => !k.hidden && !k.sub && !NOT_CAL.includes(k.id) && !COVERED[space].has(k.id) && inSpace(k, space) && shown(k.id) && dateProp(k))
    .map(k => ({ id: 'k:' + k.id, name: k.name, hue: o.hueOf?.(k) ?? 48, def: false, kind: k.id }));
  // 업무 공간에서는 개인 쪽 종류(할 일, 일기 따위)를 내지 않는다. 회의록은 개인 공간에서는 다른 종류로 켤 수 있다
  const subs = space === 'home' && kinds.some(k => k.sub && !k.hidden && dateProp(k)) ? [SUB_SRC] : [];
  return [...base, ...extra, ...subs, ...(o.gcal ? [GCAL_SRC] : [])];
}
// 켜 둔 종류: 기기에 적어 둔 값(saved)이 있으면 그것을, 없으면 처음 값(def)
export const srcOn = (list: CalSrc[], saved: Record<string, boolean>): Set<string> => new Set(list.filter(s => saved[s.id] ?? s.def).map(s => s.id));

// 회의록 본문 첫머리의 "시간: 10:00~11:00"(달력 일정으로 만든 회의록)
export function meetingTime(body: string): [number, number] | null {
  const m = String(body || '').slice(0, 200).match(/^\s*시간:\s*(\d{1,2}:\d{2})\s*~\s*(\d{1,2}:\d{2})/m); if (!m) return null;
  const f = minOf(m[1]), t = minOf(m[2]); return f != null && t != null && t > f ? [f, t] : null;
}
// 기록 하나가 달력에 놓이는 것들(집안일은 calIndex에 넣지 않고 choreItems가 기간마다 계산한다)
export function itemsOf(r: Rec, k: Kind, space: Space): CalItem[] {
  const P = r.props, title = r.title || '제목 없음';
  const one = (src: string, d: unknown, x: Partial<CalItem> = {}): CalItem[] => isDay(d) ? [{ key: `${src}:${r.id}:${x.dateKey || 'date'}`, src, id: r.id, title, from: d, to: d, dateKey: 'date', ...x }] : [];
  // 기간: 시작과 끝이 모두 있고 끝이 뒤면 막대, 하나만 있으면 그날 하루
  const span = (src: string, a: string, b: string, x: Partial<CalItem> = {}, only?: [string, string]): CalItem[] => {
    if (isDay(P[a]) && isDay(P[b]) && P[b] > P[a]) return [{ key: `${src}:${r.id}:span`, src, id: r.id, title, from: P[a], to: P[b], span: [a, b], ...x }];
    return isDay(P[a]) ? one(src, P[a], { dateKey: a, ...(only ? { tag: only[0] } : {}), ...x }) : one(src, P[b], { dateKey: b, ...(only ? { tag: only[1] } : {}), ...x });
  };
  if (r.kind === 'chore') return [];
  if (r.kind === 'event') { const s = parseSlot(String(P.slot || '')), who = (Array.isArray(P.people) ? P.people : []).filter((x: unknown): x is string => typeof x === 'string' && !!x.trim()).slice(0, 8), place = typeof P.place === 'string' ? P.place.trim().slice(0, 40) : '';
    return one(recSpace(r) === 'work' ? 'wevent' : 'event', P.date, { ...(s ? { time: [s.from, s.to] as [number, number] } : {}), ...(who.length ? { who } : {}), ...(place ? { place } : {}) }); } // 두 공간의 일정을 모두 낸다. 업무 공간이 없으면 업무 일정의 출처가 없어 보이지 않는다
  if (space === 'home' && r.kind === 'todo') return one('todo', P.date, { tag: '기한', done: isDone(k, r) });
  if (space === 'home' && r.kind === 'diary') return one('diary', P.date);
  if (space === 'home' && r.kind === 'trip') return span('trip', 'date', 'end');
  if (space === 'home' && r.kind === 'money') return one('money', P.date, { sub: won(Number(P.amount) || 0), ...(P.flow === '수입' ? { tag: '수입' } : {}) });
  if (r.kind === 'focus') { const s = parseSlot(String(P.slot || '')); return one('focus', P.date, { done: focusDone(r), ...(P.side === true ? { side: true } : { core: true }), tag: P.side === true ? blockTag(r) || '블록' : '핵심', ...(s ? { time: [s.from, s.to] } : {}) }); }
  if (space === 'work' && r.kind === 'wtask') {
    const done = isDone(k, r);
    if (P.status === WAIT_STATUS) return [...one('wait', P.asked, { tag: '요청', dateKey: 'asked', done }), ...one('wait', P.date, { tag: '기한', done })];
    return one(P.pack ? 'pack' : 'wtask', P.date, { tag: '기한', done });
  }
  if (space === 'work' && r.kind === 'wproject') return span('wproject', 'start', 'date', { done: isDone(k, r) }, ['시작', '마감']);
  if (space === 'work' && r.kind === 'meeting') { const t = meetingTime(r.body); return one('meeting', P.date, t ? { time: t } : {}); }
  const dp = dateProp(k); if (!dp) return [];
  return one(k.sub ? 'sub' : 'k:' + k.id, P[dp.key], { dateKey: dp.key, ...(isDone(k, r) ? { done: true } : {}) });
}
// 날짜별 색인: 하루짜리는 날짜마다, 기간은 따로 모은다. 하루 안에서는 시간이 없는 것이 먼저, 그다음 시작 시각 순
export function calIndex(recs: Rec[], kinds: Map<string, Kind>, space: Space): CalIndex {
  const byDay = new Map<string, CalItem[]>(), spans: CalItem[] = [];
  for (const r of recs) {
    if (r.deleted || NOT_CAL.includes(r.kind)) continue; const k = kinds.get(r.kind); if (!k || k.hidden || !inSpace(k, space)) continue;
    for (const it of itemsOf(r, k, space)) { if (it.from !== it.to) { spans.push(it); continue; } let a = byDay.get(it.from); if (!a) byDay.set(it.from, a = []); a.push(it); }
  }
  for (const a of byDay.values()) if (a.length > 1) a.sort(byTime);
  return { byDay, spans };
}
export const byTime = (a: CalItem, b: CalItem): number => (a.time ? a.time[0] : -1) - (b.time ? b.time[0] : -1) || (a.time ? a.time[1] : 0) - (b.time ? b.time[1] : 0);

// 집안일의 예정(보는 기간만): 다음 예정일과 주기로 계산한 앞으로의 날. 매일 하는 일은 달력이 복잡해지지 않게 뺀다. 옮길 수 있는 것은 다음 예정일 하나다
export function choreItems(chores: Rec[], from: string, to: string, holidays: Set<string>): CalItem[] {
  const out: CalItem[] = [];
  for (const r of chores) { if (r.deleted || r.props.paused || r.props.freq === '매일') continue;
    for (const d of occurrences(r.props as any, from, to, holidays)) out.push({ key: `chore:${r.id}:${d}`, src: 'chore', id: r.id, title: r.title || '제목 없음', from: d, to: d, tag: '예정', ...(d === r.props.date ? { dateKey: 'date' } : { fixed: true }) }); }
  return out;
}
// 읽어 온 달력 일정(보는 기간만): 종일 일정이 먼저, 그다음 시간 순. 옮길 수 없다
export function gcalItems(days: string[], get: (d: string) => Agenda | null): CalItem[] {
  const out: CalItem[] = [];
  for (const d of days) { const a = get(d); if (!a) continue;
    (a.allDay || []).forEach((t, i) => out.push({ key: `g:${d}:a${i}`, src: 'gcal', title: t, from: d, to: d, allDay: true, fixed: true }));
    a.events.forEach((e, i) => out.push({ key: `g:${d}:${i}`, src: 'gcal', title: e.title, from: d, to: d, time: [e.from, e.to], ev: e, fixed: true })); }
  return out;
}
// 그날 칸에 보일 것: 색인의 하루짜리와 기간마다 계산한 것(집안일, 달력 일정)을 켜 둔 종류만 모은다
export function dayItems(day: string, ix: CalIndex, extra: Map<string, CalItem[]>, on: Set<string>): CalItem[] {
  const a = (ix.byDay.get(day) || []).filter(x => on.has(x.src)), b = (extra.get(day) || []).filter(x => on.has(x.src));
  return b.length ? [...a, ...b].sort(byTime) : a;
}
export const byDayMap = (list: CalItem[]): Map<string, CalItem[]> => { const m = new Map<string, CalItem[]>(); for (const x of list) { let a = m.get(x.from); if (!a) m.set(x.from, a = []); a.push(x); } return m; };

/* ---------- 달력의 칸 ---------- */
// 한 달의 주들(설정의 한 주 시작 요일). 앞뒤 달의 날도 채워 주마다 7일
export function monthWeeks(ym: string, ws: number): string[][] {
  const first = ym + '-01', last = (() => { const [y, m] = ym.split('-').map(Number), n = new Date(y, m, 0).getDate(); return `${ym}-${String(n).padStart(2, '0')}`; })();
  const out: string[][] = []; let s = weekOf(first, ws)[0];
  while (s <= last && out.length < 6) { out.push(Array.from({ length: 7 }, (_, i) => addDays(s, i))); s = addDays(s, 7); }
  return out;
}
// 보는 기간(구글 캘린더를 읽을 범위): 월 보기는 칸에 보이는 첫날부터 끝날까지, 주 보기는 그 주
export function viewRange(view: 'month' | 'week', anchor: string, ws: number): [string, string] {
  const days = view === 'week' ? weekOf(anchor, ws) : monthWeeks(anchor.slice(0, 7), ws).flat(); return [days[0], days[days.length - 1]];
}
// 한 주 줄의 막대: 기간 기록을 줄(lane)에 겹치지 않게 놓는다. 먼저 시작하고 긴 것이 위에. cutL과 cutR은 앞뒤 주로 이어지는지
export interface Bar { item: CalItem; col: number; len: number; lane: number; cutL: boolean; cutR: boolean }
export function weekBars(spans: CalItem[], days: string[]): Bar[] {
  const a = days[0], b = days[days.length - 1], ends: string[] = [], out: Bar[] = [];
  const list = spans.filter(s => s.from <= b && s.to >= a).sort((x, y) => x.from.localeCompare(y.from) || y.to.localeCompare(x.to) || x.title.localeCompare(y.title));
  for (const s of list) {
    const f = s.from < a ? a : s.from, t = s.to > b ? b : s.to; let lane = ends.findIndex(e => e < f);
    if (lane < 0) { lane = ends.length; ends.push(t); } else ends[lane] = t;
    out.push({ item: s, col: days.indexOf(f), len: days.indexOf(t) - days.indexOf(f) + 1, lane, cutL: s.from < a, cutR: s.to > b });
  }
  return out;
}
// 칸 하나에 몇 줄을 보일지: 막대 줄을 먼저 쓰고 남은 줄에 하루짜리를 둔다. 넘치면 마지막 줄을 "N건 더"로 쓴다
export function cellFit(lanes: number, items: number, rows: number, hidden = 0): { show: number; more: number } {
  const room = Math.max(0, rows - lanes);
  if (!hidden && items <= room) return { show: items, more: 0 }; // 그리지 못한 막대가 있으면 늘 "N건 더"로 알린다
  const show = Math.max(0, Math.min(items, room - 1)); return { show, more: items - show + hidden };
}

/* ---------- 다른 날로 옮기기 ---------- */
export const dayDiff = (a: string, b: string): number => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
// 끌어 놓았을 때 기록에 적을 값. 기간 기록은 잡은 날(grab)에서 놓은 날까지 시작과 끝을 함께 민다. 핵심 3가지는 주간 일정표와 같은 검사(지난 날 안 됨, 그날 세 개까지)를 따른다
export function movePlan(item: CalItem, to: string, grab: string | null, r: Rec | undefined, ctx: { today: string; focus: Rec[] }): { props: Record<string, any> } | { error: string } | null {
  if (item.fixed || !item.id || !r || r.deleted) return { error: '이 일정은 옮길 수 없습니다' };
  if (item.span) { const by = dayDiff(grab && grab >= item.from && grab <= item.to ? grab : item.from, to); if (!by) return null; const [a, b] = item.span; return { props: { [a]: addDays(item.from, by), [b]: addDays(item.to, by) } }; }
  const key = item.dateKey || 'date'; if (r.props[key] === to) return null;
  if (r.kind === 'focus') { const why = moveCheck(r, to, ctx.today, ctx.focus); if (why) return { error: why }; }
  return { props: { [key]: to } };
}

/* ---------- 구글 캘린더로 보낼 값의 처음 값 ---------- */
// 제목, 날짜(누른 칸의 날짜가 먼저), 시간(일정표 블록의 시간대, 달력 일정으로 만든 회의록의 시간, 없으면 종일), 장소(여행지처럼 장소 속성이 있으면)
export function sendDraft(r: Rec, day?: string | null, time?: [number, number] | null): { title: string; date: string; from: string | null; to: string | null; place: string | null } {
  const s = r.kind === 'focus' || r.kind === 'event' ? parseSlot(String(r.props.slot || '')) : null, t = time || (s ? [s.from, s.to] as [number, number] : r.kind === 'meeting' ? meetingTime(r.body) : null);
  const place = typeof r.props.place === 'string' && r.props.place.trim() ? r.props.place.trim().slice(0, 100) : null;
  return { title: [...(r.title || '제목 없음').replace(/\s+/g, ' ').trim()].slice(0, 100).join(''), date: day || String(r.props.date || ''), from: t ? hm(t[0]) : null, to: t ? hm(t[1]) : null, place };
}
// 구글 캘린더로 보낼 수 있는 기록인지: 날짜가 있고, 클로드 요청과 수신함과 속도 시험 기록이 아닌 것
// 구글 캘린더에서 가져온 일정(숨은 값 cal)은 보내지 않는다(되돌려 보내 같은 일정이 둘 생기지 않게)
export const sendable = (r: Rec | undefined): boolean => !!r && !r.deleted && !NOT_CAL.includes(r.kind) && isDay(r.props.date) && !r.props.cal;
// 캘린더의 기록 목록에서 보낼 수 있는 기록인지(날짜는 누른 칸의 날짜를 쓴다)
export const sendKind = (r: Rec | undefined): boolean => !!r && !r.deleted && !NOT_CAL.includes(r.kind) && !r.props.cal;

/* ---------- 주와 일의 시간표(2026-12-01) ---------- */
// 시간이 있는 것(일정, 핵심과 블록, 시간이 있는 회의록, 구글 캘린더 일정)은 시간표의 블록, 나머지(기한만 있는 일, 일기, 종일 일정)와 기간 막대는 위쪽 종일 줄
export const isTimed = (it: CalItem): boolean => !!it.time && !it.allDay && it.time[1] > it.time[0];
// 보이는 시간 범위: 기본 7시부터 22시, 그 밖에 블록이 있거나 지금 시각이 있으면 정시 단위로 넓힌다
// 하루의 마디(2026-12-01 밤, 사용자 요청): 업무 시작 9시, 점심 12시, 오후 업무 시작 13시, 업무 종료 18시. 시간표가 이 줄을 진하게 긋고 업무 시간이 아닌 구간을 옅게 칠한다
export const DAY_MARKS = [9 * 60, 12 * 60, 13 * 60, 18 * 60];
// 업무 시간이 아닌 구간(보이는 범위 안에서): 아침, 점심, 저녁
export function restBands(range: { from: number; to: number }): [number, number][] {
  return ([[0, 9 * 60], [12 * 60, 13 * 60], [18 * 60, 1440]] as [number, number][]).map(([a, b]) => [Math.max(a, range.from), Math.min(b, range.to)] as [number, number]).filter(([a, b]) => b > a);
}
export function timeRange(items: CalItem[], now?: number | null): { from: number; to: number } {
  let from = 6 * 60, to = 22 * 60;
  for (const it of items) if (isTimed(it)) { from = Math.min(from, Math.floor(it.time![0] / 60) * 60); to = Math.max(to, Math.ceil(it.time![1] / 60) * 60); }
  if (now != null) { if (now < from) from = Math.floor(now / 60) * 60; if (now >= to) to = Math.min(1440, (Math.floor(now / 60) + 1) * 60); }
  return { from: Math.max(0, from), to: Math.min(1440, to) };
}
// 시간표에서 옮기거나 길이를 바꿀 수 있는 것: 일정, 핵심과 블록, 시간이 있는 회의록. 구글 캘린더 일정은 옮기지 못한다
export const timeMovable = (it: CalItem): boolean => !it.fixed && !!it.id && isTimed(it) && (isEventSrc(it.src) || it.src === 'focus' || it.src === 'meeting');
// 시간표에서 옮기거나 길이를 바꿀 때 기록에 적을 값. 핵심 3가지는 주간 일정표와 같은 검사(moveCheck)와 값(시간대와 예상 시간)
export function timePlan(it: CalItem, day: string, span: { from: number; to: number }, r: Rec | undefined, ctx: { today: string; focus: Rec[] }): { props: Record<string, any>; body?: string } | { error: string } | null {
  if (!timeMovable(it) || !r || r.deleted) return { error: '이 일정은 옮길 수 없습니다' };
  const slot = slotText(span.from, span.to);
  if (r.props.date === day && (r.kind === 'meeting' ? meetingTime(r.body)?.join() === [span.from, span.to].join() : r.props.slot === slot)) return null;
  if (r.kind === 'focus') { const why = r.props.date === day && day >= ctx.today ? null : moveCheck(r, day, ctx.today, ctx.focus); if (why) return { error: why }; return { props: { date: day, slot, est: span.to - span.from } }; }
  if (r.kind === 'meeting') return { props: { date: day }, body: String(r.body || '').replace(/^(\s*시간:\s*)\d{1,2}:\d{2}\s*~\s*\d{1,2}:\d{2}/m, `$1${slot}`) };
  return { props: { date: day, slot } };
}
