// 다시 보기(간격 반복): 적어 둔 것을 1, 3, 7, 14, 30, 60일처럼 늘어나는 간격을 두고 다시 보여 준다.
// 이름: 주간 돌아보기(review)와 device.ts의 recall과 remember가 이미 있어, 코드에서는 revisit이라 부른다. 화면에서는 "다시 보기"다.
// 상태는 기록의 숨은 값 revisit에 둔다(속성 목록에 없어 표와 내보내기에 드러나지 않는다). 자동 대상(영구 메모, 틀리거나 부분 정답인 하루 한 문제)은
// 아직 한 번도 보지 않았으면 값을 적지 않고 "작성한 날 다음 날"을 처음 볼 날로 본다(기록을 한꺼번에 고치지 않는다). 보관한 기록과 지운 기록은 대상에서 뺀다.
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 화면은 RevisitViews.tsx가 그린다.
import { Rec } from './model';
import { addDays } from './chores';
import { stageOf } from './zettel';
import { isArchived } from './para';

export const STEPS = [1, 3, 7, 14, 30, 60];
export type Grade = 'good' | 'hard' | 'again' | 'stop';
export const GRADES: [Grade, string][] = [['good', '기억남'], ['hard', '가물가물'], ['again', '잊음'], ['stop', '그만 보기']];
export const GRADE_NAME = Object.fromEntries(GRADES) as Record<Grade, string>;
// on: 기록 창에서 직접 추가함, off: 그만 보기, step: 지금 간격의 차례(STEPS의 자리), due: 다음에 볼 날, last: 마지막으로 본 날, n: 본 횟수, lapse: 잊음 횟수, log: 최근에 본 날과 결과(20개까지)
export interface RevisitState { on?: boolean; off?: boolean; step: number; due: string; last?: string; n?: number; lapse?: number; log?: [string, Grade][] }
export interface RevisitPrefs { perm: boolean; quiz: boolean; limit: number }
export const REVISIT_DEFAULT: RevisitPrefs = { perm: true, quiz: true, limit: 5 };
// 다시 보기에 넣지 않는 종류: 읽을거리가 아닌 기록(돈, 일정, 할 일 따위)
const SKIP = new Set(['ask', 'stress', 'inbox', 'focus', 'money', 'chore', 'shop', 'food', 'dinner', 'workout', 'todo', 'wtask', 'wpack']);
export const revisitable = (r: Rec): boolean => !SKIP.has(r.kind);
const MISSED = ['틀림', '부분 정답'];
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const dayOf = (r: Rec): string => isDay(r.props.date) ? r.props.date : new Date(r.createdAt + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 설정에서 켠 자동 대상인지
export function autoTarget(r: Rec, p: RevisitPrefs): boolean {
  return (p.perm && r.kind === 'note' && stageOf(r) === '영구') || (p.quiz && r.kind === 'quiz' && MISSED.includes(r.props.status));
}
const stored = (r: Rec): RevisitState | null => { const s = r.props.revisit; return s && typeof s === 'object' && !Array.isArray(s) && isDay(s.due) ? s : null; };
// 지금 다시 보기 대상이면 그 상태를, 아니면 null. 적힌 값이 없는 자동 대상은 작성한 날 다음 날부터 본다
export function revisitOf(r: Rec, p: RevisitPrefs): RevisitState | null {
  if (r.deleted || isArchived(r) || !revisitable(r)) return null;
  const s = stored(r);
  if (s?.off) return null;
  if (s && (s.on || autoTarget(r, p))) return { ...s, step: Math.max(0, Math.min(STEPS.length - 1, Math.round(Number(s.step) || 0))) };
  if (!s && autoTarget(r, p)) return { step: 0, due: addDays(dayOf(r), STEPS[0]) };
  return null;
}
// 기록 창의 "다시 보기에 추가": 내일 처음 본다. 본 기록이 남아 있으면 이어서 쓴다
export function revisitStart(r: Rec, today: string): RevisitState {
  const s = stored(r);
  return { ...(s || {}), on: true, off: false, step: 0, due: addDays(today, STEPS[0]) };
}
// 고른 결과에 따른 다음 상태. 기억남은 다음 간격, 가물가물은 같은 간격 한 번 더, 잊음은 처음 간격, 그만 보기는 대상에서 뺀다
export function revisitGrade(r: Rec, p: RevisitPrefs, g: Grade, today: string): RevisitState {
  const s = revisitOf(r, p) || revisitStart(r, today), last = STEPS.length - 1;
  const log: [string, Grade][] = [...(Array.isArray(s.log) ? s.log : []), [today, g] as [string, Grade]].slice(-20), base = { ...s, n: (s.n || 0) + 1, last: today, log };
  if (g === 'stop') return { ...base, off: true };
  if (g === 'again') return { ...base, step: 0, due: addDays(today, STEPS[0]), lapse: (s.lapse || 0) + 1 };
  const step = g === 'good' ? Math.min(s.step + 1, last) : s.step;
  return { ...base, step, due: addDays(today, STEPS[step]) };
}
// 고르면 며칠 뒤에 다시 보는지(버튼 옆 안내에 쓴다)
export function nextGap(s: RevisitState, g: Grade): number { return g === 'again' ? STEPS[0] : STEPS[g === 'good' ? Math.min(s.step + 1, STEPS.length - 1) : s.step]; }

/* ---------- 오늘 볼 것 ---------- */
export interface RevisitItem { rec: Rec; s: RevisitState }
export interface RevisitQueue { due: RevisitItem[]; later: number; seen: number; pool: number; next: { date: string; n: number } | null }
// 오늘 볼 것: 볼 날이 오늘이거나 지난 것을 오래 밀린 순서로, 하루 한도에서 오늘 이미 본 수를 뺀 만큼. 넘친 것(later)은 다음 날로 넘긴다(값을 고치지 않고 내일 다시 센다)
export function revisitQueue(recs: Rec[], p: RevisitPrefs, today: string): RevisitQueue {
  const items: RevisitItem[] = []; let seen = 0;
  for (const r of recs) {
    if (r.deleted) continue;
    const raw = stored(r); if (raw?.log) for (const x of raw.log) if (x[0] === today) seen++;
    const s = revisitOf(r, p); if (s) items.push({ rec: r, s });
  }
  const dueAll = items.filter(x => x.s.due <= today).sort((a, b) => a.s.due.localeCompare(b.s.due) || (b.s.lapse || 0) - (a.s.lapse || 0) || a.rec.createdAt - b.rec.createdAt);
  const room = Math.max(0, p.limit - seen), due = dueAll.slice(0, room);
  const after = items.filter(x => x.s.due > today).map(x => x.s.due).sort(), first = after[0];
  return { due, later: dueAll.length - due.length, seen, pool: items.length, next: first ? { date: first, n: after.filter(d => d === first).length } : null };
}

/* ---------- 인사이트의 재료 ---------- */
// 최근 7일 동안 본 수와 결과(ids: 그 결과를 고른 기록, seen: 본 기록), 자주 잊는 기록(잊음이 두 번 이상, 많이 잊은 순)
export interface RevisitStats { week: number; grades: Record<Grade, number>; ids: Record<Grade, string[]>; seen: string[]; days: number; forgot: { rec: Rec; n: number }[] }
export function revisitStats(recs: Rec[], today: string): RevisitStats {
  const from = addDays(today, -6), grades: Record<Grade, number> = { good: 0, hard: 0, again: 0, stop: 0 }, ids: Record<Grade, string[]> = { good: [], hard: [], again: [], stop: [] }, seen: string[] = [], days = new Set<string>(), forgot: { rec: Rec; n: number }[] = []; let week = 0;
  for (const r of recs) {
    const s = stored(r); if (!s?.log || r.deleted) continue; let miss = 0, hit = false;
    for (const [d, g] of s.log) { if (g === 'again') miss++; if (d >= from && d <= today && GRADE_NAME[g]) { week++; grades[g]++; days.add(d); hit = true; if (!ids[g].includes(r.id)) ids[g].push(r.id); } }
    if (hit) seen.push(r.id);
    if (miss >= 2 && !s.off && !isArchived(r)) forgot.push({ rec: r, n: miss });
  }
  return { week, grades, ids, seen, days: days.size, forgot: forgot.sort((a, b) => b.n - a.n || a.rec.title.localeCompare(b.rec.title, 'ko')) };
}
// 인사이트를 낼 만큼 근거가 있는지: 최근 7일에 다섯 번 이상 봤거나, 두 번 이상 잊은 기록이 둘 이상
export const REVISIT_MIN_WEEK = 5, REVISIT_MIN_FORGOT = 2;
