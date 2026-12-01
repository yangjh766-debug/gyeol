// 시뮬레이션: 지금 추세대로 갔을 때와 조절한 뒤를 나란히 견준다. 화면과 떨어진 계산이라 logic.test.ts로 시험한다.
// 틀은 하나다. 조절할 것(Lever)들의 값에서 하루치 변화량을 내는 함수(daily)가 있으면, 실제 값 뒤에 그 변화량을 날마다 쌓아 선을 만든다.
// 가계부(분류별 지출을 줄이면 월말 지출)와 운동(주간 횟수를 바꾸면 4주 거리)이 같은 틀을 쓰고, 화면(SimPanel.tsx)은 틀만 안다.
import { inBudget, NOB_OFF, Rec, won } from './model';
import { addDays } from './chores';
import { Goal, monthRange, periodOf, shiftPeriod } from './prefs';
import { josa } from './lens';
import type { DrillSpec } from './drill';

// mode: count는 주 몇 회, pct는 지금의 몇 퍼센트, value는 값 그대로
export interface Lever { id: string; label: string; mode: 'count' | 'pct' | 'value'; unit: string; base: number; min: number; max: number; step: number; sofar?: number; drill?: DrillSpec }
export interface SimModel {
  id: 'budget' | 'run'; unit: string; days: string[];
  start: number;      // 실제 값이 있는 마지막 날의 자리. 없으면 -1
  actual: number[];   // 그날까지 쌓인 실제 값
  levers: Lever[]; daily: (v: Record<string, number>) => number;
  limit?: number | null; limitName?: string; basis: string; endLabel: string; period?: string;
}
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ko-KR');
export const baseValues = (m: SimModel): Record<string, number> => Object.fromEntries(m.levers.map(l => [l.id, l.base]));
// 날마다 쌓인 값. 실제 값이 있는 날까지는 실제 값, 그 뒤는 하루치 변화량을 더해 간다
export function project(m: SimModel, v: Record<string, number> = baseValues(m)): number[] {
  const d = m.daily(v), out: number[] = []; let acc = m.start >= 0 ? m.actual[m.start] : 0;
  for (let i = 0; i < m.days.length; i++) { if (i <= m.start) out.push(m.actual[i]); else { acc += d; out.push(acc); } }
  return out;
}
export const futureDays = (m: SimModel): number => m.days.length - 1 - m.start;
// 조절할 것 하나만 바꿨을 때 끝 값이 달라지는 양
export const leverDiff = (m: SimModel, l: Lever, value: number): number => (m.daily({ ...baseValues(m), [l.id]: value }) - m.daily(baseValues(m))) * futureDays(m);
export function leverText(l: Lever, v: number): string {
  const same = Math.abs(v - l.base) < 1e-9;
  if (l.mode === 'pct') return same ? '지금처럼' : v < l.base ? `${Math.round(l.base - v)}% 줄이기` : `${Math.round(v - l.base)}% 늘리기`;
  const pre = l.mode === 'count' ? '주 ' : '';
  return same ? `${pre}${f1(l.base)}${l.unit}` : `${pre}${f1(l.base)}${l.unit}에서 ${f1(v)}${l.unit}로`;
}
// 버튼으로 한 칸 옮긴 값. 횟수는 정수에 맞춘다(주 4.7회에서 줄이면 4회)
export function stepLever(l: Lever, v: number, dir: 1 | -1): number {
  const unit = l.mode === 'pct' ? 10 : l.mode === 'count' ? 1 : l.step, n = dir > 0 ? Math.floor(v / unit + 1e-9) * unit + unit : Math.ceil(v / unit - 1e-9) * unit - unit;
  return Math.max(l.min, Math.min(l.max, Math.round(n * 100) / 100));
}
export function simText(m: SimModel, v: Record<string, number>): { base: number; next: number; diff: number; main: string; sub: string; tone: 'good' | 'warn' | 'info' } {
  const b = project(m), n = project(m, v), base = b[b.length - 1] ?? 0, next = n[n.length - 1] ?? 0, diff = next - base;
  if (m.id === 'run') {
    const main = Math.abs(diff) < 0.05 ? `지금처럼 달리면 ${m.endLabel}까지 ${f1(base)}km를 달릴 수 있습니다` : `${m.endLabel}까지 달리는 거리가 ${f1(Math.abs(diff))}km ${diff > 0 ? '늘어납니다' : '줄어듭니다'}`;
    return { base, next, diff, main, sub: Math.abs(diff) < 0.05 ? '횟수나 거리를 바꾸면 거리가 얼마나 달라지는지 보여 줍니다.' : `${f1(base)}km에서 ${f1(next)}km로 바뀝니다.`, tone: diff > 0.05 ? 'good' : diff < -0.05 ? 'warn' : 'info' };
  }
  const lim = m.limit || 0, name = m.limitName || '예산', moved = Math.abs(diff) >= 500;
  const main = moved ? `${m.endLabel} 지출이 ${won(Math.abs(diff))} ${diff < 0 ? '줄어듭니다' : '늘어납니다'}` : `지금처럼 쓰면 ${m.endLabel} 지출은 ${won(base)}입니다`;
  const sub = !lim ? (moved ? `${won(base)}에서 ${won(next)}으로 바뀝니다.` : '분류별 지출을 조절하면 금액이 얼마나 달라지는지 보여 줍니다.') : next <= lim ? (base > lim ? `${name} 이내입니다. ${won(lim - next)}이 남습니다.` : `${josa(name, '이', '가')} ${won(lim - next)} 남습니다.`) : `${josa(name, '을', '를')} ${won(next - lim)} 초과합니다.`;
  return { base, next, diff, main, sub, tone: lim ? (next <= lim ? 'good' : 'warn') : diff < -500 ? 'good' : diff > 500 ? 'warn' : 'info' };
}

/* ---------- 가계부: 분류별 지출을 조절하면 월말 지출이 어떻게 되는가 ----------
   기준은 이번 달에 쓴 속도다(기록이 다섯 건이 안 되거나 이레가 안 지났으면 지난달). 자주 쓰는 분류(세 건 이상)는 주 몇 회로, 나머지는 퍼센트로 조절한다.
   달이 사흘도 안 남았으면 다음 달을 그린다. */
export function budgetModel(money: Rec[], o: { today: string; monthStart?: number; budget?: number | null; goal?: Goal | null }): SimModel | null {
  const ms = o.monthStart || 1, T = o.today, label = periodOf(T, ms), [from, to] = monthRange(label, ms), amt = (r: Rec) => Number(r.props.amount) || 0;
  const spend = money.filter(r => !r.deleted && inBudget(r) && r.props.date && amt(r) > 0), cur = spend.filter(r => r.props.date >= from && r.props.date <= T);
  const elapsed = gap(from, T) + 1, dim = gap(from, to) + 1, [pf, pt] = monthRange(shiftPeriod(label, -1), ms), prev = spend.filter(r => r.props.date >= pf && r.props.date <= pt);
  const useCur = cur.length >= 5 && elapsed >= 7, basis = useCur ? cur : prev, bdays = useCur ? elapsed : gap(pf, pt) + 1, bf = useCur ? from : pf, bt = useCur ? T : pt;
  if (basis.length < 3) return null;
  const next = dim - elapsed < 3, period = next ? shiftPeriod(label, 1) : label, [hf, ht] = monthRange(period, ms), days: string[] = []; for (let d = hf; d <= ht; d = addDays(d, 1)) days.push(d);
  const start = next ? -1 : elapsed - 1, actual: number[] = [];
  if (!next) { const by = new Map<string, number>(); for (const r of cur) by.set(r.props.date, (by.get(r.props.date) || 0) + amt(r)); let acc = 0; for (let i = 0; i <= start; i++) { acc += by.get(days[i]) || 0; actual.push(acc); } }
  const cats = new Map<string, { n: number; sum: number }>(); for (const r of basis) { const c = r.props.cat || '기타', x = cats.get(c) || { n: 0, sum: 0 }; x.n++; x.sum += amt(r); cats.set(c, x); }
  const sorted = [...cats].sort((a, b) => b[1].sum - a[1].sum), top = sorted.slice(0, 6), fixed = sorted.slice(6).reduce((s, x) => s + x[1].sum, 0) / bdays;
  const levers: Lever[] = top.map(([c, x]) => {
    const sofar = next ? 0 : cur.filter(r => (r.props.cat || '기타') === c).reduce((s, r) => s + amt(r), 0), drill: DrillSpec = { title: `${c} ${useCur ? '이번 달' : '지난달'} 지출`, kind: 'money', sum: 'amount', filters: [{ key: 'cat', op: 'is', value: c }, { key: 'flow', op: 'not', value: '수입' }, NOB_OFF, { key: 'date', op: 'in', value: `${bf}..${bt}` }] };
    if (x.n >= 3) { const base = x.n / bdays * 7; return { id: c, label: c, mode: 'count', unit: '회', base, min: 0, max: Math.max(Math.ceil(base * 1.5), Math.ceil(base) + 2), step: 0.5, sofar, drill }; }
    return { id: c, label: c, mode: 'pct', unit: '%', base: 100, min: 0, max: 150, step: 5, sofar, drill };
  });
  const rate = new Map(top.map(([c, x]) => [c, x.n >= 3 ? x.sum / x.n / 7 : x.sum / bdays / 100])); // 값 1(주 1회, 1퍼센트)이 하루에 얼마인지
  const g = o.goal && o.goal.period === period ? o.goal : null;
  return { id: 'budget', unit: '원', days, start, actual, levers, daily: v => fixed + levers.reduce((s, l) => s + (v[l.id] ?? l.base) * rate.get(l.id)!, 0),
    limit: g ? g.total : o.budget || null, limitName: g ? '목표' : '예산', period, endLabel: next ? '다음 달 말' : '월말',
    basis: useCur ? `이번 달 ${elapsed}일 동안의 지출 추이를 기준으로 계산합니다.` : '이번 달 기록이 적어 지난달 지출 추이를 기준으로 계산합니다.' };
}
// 조절한 조합을 목표로 저장할 때의 값. 바꾼 분류만 분류별 목표로 적는다
export function goalOf(m: SimModel, v: Record<string, number>, now: number): Goal {
  const end = project(m, v), fut = futureDays(m), cats: Record<string, number> = {};
  for (const l of m.levers) if (Math.abs((v[l.id] ?? l.base) - l.base) > 1e-9) cats[l.id] = Math.round(((l.sofar || 0) + (m.daily({ ...baseValues(m), [l.id]: v[l.id] }) - m.daily({ ...baseValues(m), [l.id]: 0 })) * fut) / 100) * 100;
  return { period: m.period || '', total: Math.round((end[end.length - 1] || 0) / 100) * 100, cats, at: now };
}

/* ---------- 운동: 주간 횟수와 한 번에 달리는 거리를 바꾸면 4주 동안 달리는 거리가 어떻게 되는가 ---------- */
export function runModel(workouts: Rec[], o: { today: string }): SimModel | null {
  const T = o.today, w4 = addDays(T, -27), runs = workouts.filter(r => !r.deleted && r.props.type === '달리기' && r.props.date && r.props.date >= w4 && r.props.date <= T && Number(r.props.km) > 0);
  if (runs.length < 2) return null;
  const km = runs.reduce((s, r) => s + Number(r.props.km), 0), freq = runs.length / 4, dist = Math.round(km / runs.length * 10) / 10, days: string[] = []; for (let i = 1; i <= 28; i++) days.push(addDays(T, i));
  return { id: 'run', unit: 'km', days, start: -1, actual: [], endLabel: '4주 뒤', basis: `최근 4주 동안 ${runs.length}번, 한 번에 평균 ${f1(dist)}km를 달린 것을 기준으로 계산합니다.`,
    levers: [{ id: 'freq', label: '주간 횟수', mode: 'count', unit: '회', base: freq, min: 0, max: 7, step: 0.5 }, { id: 'dist', label: '한 번에 달리는 거리', mode: 'value', unit: 'km', base: dist, min: 1, max: Math.max(10, Math.ceil(dist * 2)), step: 0.5 }],
    daily: v => (v.freq ?? freq) * (v.dist ?? dist) / 7 };
}
