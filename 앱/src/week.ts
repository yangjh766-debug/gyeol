// 주간 일정표와 루틴 블록의 계산. 하루 일정표(plan.ts)를 한 주로 넓힌 것이고, 블록의 원본은 그대로 핵심 기록의 날짜(date)와 시간대(slot)다.
// 여기에는 계산만 둔다: 한 주의 날짜, 날마다의 블록과 시간을 정하지 않은 일, 한 주의 시간 범위, 다른 날과 시간으로 옮길 때의 검사와 값, 루틴의 해석과 놓을 기록.
// 달력에는 아무것도 쓰지 않는다(달력 일정은 읽어 온 것을 옮길 수 없는 블록으로 보여 주기만 한다). 화면은 WeekPlan.tsx가 그린다. logic.test.ts로 시험한다.
import { Rec } from './model';
import { addDays } from './chores';
import { FOCUS_MAX, focusDone, focusOf, minText } from './focus';
import { Block, CalEvent, dayRange, DAY, planOf, slotText, Span, STEP } from './plan';
import type { Routine } from './prefs';

const WD = '일월화수목금토';
// 그날이 든 한 주의 날짜 일곱 개. 한 주의 시작 요일(0 일요일, 1 월요일)을 따른다
export function weekOf(day: string, weekStart: number): string[] {
  const w = new Date(day + 'T00:00:00').getDay(), first = addDays(day, -((w - (weekStart === 1 ? 1 : 0) + 7) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}
export const weekLabel = (days: string[]): string => { const a = days[0], b = days[6], m = (d: string) => Number(d.slice(5, 7)), dd = (d: string) => Number(d.slice(8)); return m(a) === m(b) ? `${m(a)}월 ${dd(a)}일부터 ${dd(b)}일까지` : `${m(a)}월 ${dd(a)}일부터 ${m(b)}월 ${dd(b)}일까지`; };
export const dayName = (d: string): string => WD[new Date(d + 'T00:00:00').getDay()];

export interface WeekDay { date: string; items: Rec[]; blocks: Block[]; loose: Rec[]; core: number; events: CalEvent[] }
// 날마다의 블록(시간대를 정한 일)과 시간을 정하지 않은 일, 그날 핵심(일정표에만 놓은 일은 빼고)의 수. events: 날짜마다의 달력 일정(설정에서 켰을 때만 넘긴다)
export function weekPlan(focus: Rec[], days: string[], events: (d: string) => CalEvent[] = () => []): WeekDay[] {
  const by = new Map<string, Rec[]>(); for (const d of days) by.set(d, []);
  for (const r of focus) { const l = !r.deleted && by.get(r.props.date); if (l) l.push(r); }
  return days.map(d => { const items = focusOf(by.get(d)!, d), p = planOf(items); return { date: d, items, blocks: p.blocks, loose: p.loose, core: items.filter(r => r.props.side !== true).length, events: events(d) }; });
}
// 한 주를 같은 높이로 그리기 위한 시간 범위: 날마다의 블록과 일정을 모두 덮는다. now(오늘의 지금 시각)를 주면 그것도 덮는다
export function weekRange(hours: number, week: WeekDay[], now?: number | null): Span {
  return dayRange(hours, week.flatMap(w => [...w.blocks, ...w.events]), now);
}
// 다른 날로 옮겨도 되는지. 지난 날로는 옮기지 않고(지난 날은 보기만 한다), 핵심 3가지는 그날 이미 세 개면 옮기지 않는다(일정표에만 놓은 일은 개수와 상관없다). 되면 null, 안 되면 까닭
export function moveCheck(r: Rec, to: string, today: string, focus: Rec[]): string | null {
  if (to < today) return '지난 날짜로는 옮길 수 없습니다';
  if (r.props.date === to || r.props.side === true) return null;
  const n = focusOf(focus, to).filter(x => x.props.side !== true && x.id !== r.id).length;
  return n >= FOCUS_MAX ? `${Number(to.slice(5, 7))}월 ${Number(to.slice(8))}일에는 핵심이 이미 ${FOCUS_MAX}개입니다` : null;
}
// 옮길 때 기록에 적을 값: 날짜, 시간대, 그 길이만큼의 예상 시간. 지난 날의 기록이 옮겨지면 완료 표시는 그대로 둔다
export const movePatch = (to: string, s: Span): Record<string, any> => ({ date: to, slot: slotText(s.from, s.to), est: s.to - s.from });
// 고칠 수 있는 날인지(오늘과 앞날)
export const editable = (d: string, today: string): boolean => d >= today;
// 한 주의 합계: 블록 수, 핵심 수, 계획한 시간(분), 끝낸 블록
export function weekSum(week: WeekDay[]): { blocks: number; core: number; planned: number; done: number } {
  let blocks = 0, core = 0, planned = 0, done = 0;
  for (const w of week) { blocks += w.blocks.length; core += w.core; for (const r of w.items) { planned += Number(r.props.est) || 0; if (focusDone(r)) done++; } }
  return { blocks, core, planned, done };
}

/* ---------- 루틴 블록 ---------- */
// 루틴의 블록을 적은 글: 줄마다나 쉼표마다 "스트레칭 10분", "일기 15", "독서 1시간 30분". 시간이 없으면 15분
export function parseRoutine(text: string): { title: string; min: number }[] {
  return text.split(/\n|,|，/).map(x => x.trim()).filter(Boolean).map(x => {
    const m = x.match(/^(.*?)\s*(?:(\d+(?:\.\d+)?)\s*시간)?\s*(?:(\d+)\s*분?)?\s*$/), h = Number(m?.[2] || 0), mi = Number(m?.[3] || 0), title = (m?.[1] || x).replace(/[:：\-]\s*$/, '').trim();
    const min = Math.round((h * 60 + mi) / 5) * 5; return { title: title || x, min: Math.max(5, Math.min(480, min || 15)) };
  }).filter(x => x.title).slice(0, 12);
}
export const routineMin = (r: Routine): number => r.items.reduce((s, x) => s + x.min, 0);
export const routineText = (r: Routine): string => r.items.map(x => `${x.title} ${minText(x.min)}`).join(', ');
// 놓을 시작 시각의 기본값: 이름에 아침, 저녁, 밤이 있으면 그 시간, 아니면 9시. 오늘이면 지금 시각 뒤(15분 단위)로
export function routineStart(r: Routine, date: string, today: string, now: number): number {
  const base = /아침|모닝|출근/.test(r.name) ? 7 * 60 : /저녁|퇴근/.test(r.name) ? 19 * 60 : /밤|자기\s*전|잠/.test(r.name) ? 22 * 60 : 9 * 60;
  const at = date === today ? Math.max(base, Math.ceil(now / STEP) * STEP) : base;
  return Math.min(DAY - Math.max(STEP, routineMin(r)), at);
}
// 루틴을 일정표에 놓을 기록들: 블록마다 핵심 3가지 종류의 기록 하나. 일정표에만 놓는 일(side)이라 핵심 개수와 하루 마무리, 완료율에 들지 않는다.
// start를 주면 그 시각부터 차례로 이어 놓고, 주지 않으면 시간을 정하지 않은 일로 놓는다. 숨은 값 src는 routine, rt는 루틴 id, rtn은 루틴 이름(일정표가 묶음의 제목으로 쓴다)
export function routineRecs(r: Routine, date: string, start: number | null): { title: string; props: Record<string, any> }[] {
  let at = start ?? 0;
  return r.items.map(x => { const s = start == null ? null : { from: at, to: Math.min(DAY, at + x.min) }; if (s) at = s.to;
    return { title: x.title, props: { date, est: x.min, spent: null, sec: 0, status: '예정', slot: s && s.to > s.from ? slotText(s.from, s.to) : null, proj: null, why: null, tags: [], side: true, src: 'routine', rt: r.id, rtn: r.name } }; });
}
// 그날 이미 놓은 같은 루틴의 블록 수(같은 루틴을 두 번 놓으려 할 때 알린다)
export const routinePlaced = (focus: Rec[], r: Routine, date: string): number => focus.filter(x => !x.deleted && x.props.rt === r.id && x.props.date === date).length;
