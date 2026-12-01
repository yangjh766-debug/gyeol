// 집안일 일정 계산. 예전 집안일 매니저의 규칙을 그대로 옮겼다.
// 완료한 날을 기준으로 다음 주기를 잡고, 못 한 회차는 쌓이며, 쉬는 날 전용 일은 가장 가까운 주말이나 공휴일로 민다.
import { parseD, ymd } from './model';

export interface ChoreProps { freq?: string; every?: number | null; rest?: boolean; date?: string | null; last?: string | null; paused?: boolean; issue?: string | null; history?: { date: string; count?: number }[]; skipped?: number }

export const addDays = (s: string, n: number): string => { const d = parseD(s); d.setDate(d.getDate() + n); return ymd(d); };
export function addMonths(s: string, n: number): string {
  const d = parseD(s), day = d.getDate();
  d.setDate(1); d.setMonth(d.getMonth() + n);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last)); // 1월 31일의 한 달 뒤는 2월 말일
  return ymd(d);
}
export const isRest = (s: string, holidays: Set<string>): boolean => { const w = parseD(s).getDay(); return w === 0 || w === 6 || holidays.has(s); };
export function rollToRest(s: string, holidays: Set<string>): string { let d = s; for (let i = 0; i < 62; i++) { if (isRest(d, holidays)) return d; d = addDays(d, 1); } return s; }

export function nextByFreq(c: ChoreProps, from: string, holidays: Set<string>): string {
  let r: string;
  switch (c.freq) {
    case '매일': r = addDays(from, 1); break;
    case '매주': r = addDays(from, 7); break;
    case '격주': r = addDays(from, 14); break;
    case '매월': r = addMonths(from, 1); break;
    case '격월': r = addMonths(from, 2); break;
    case '분기': r = addMonths(from, 3); break;
    default: r = addDays(from, Math.max(1, Number(c.every) || 7));
  }
  return c.rest ? rollToRest(r, holidays) : r;
}
// 오늘까지 몇 회가 밀려 있는가
export function stackCount(c: ChoreProps, today: string, holidays: Set<string>): number {
  if (c.paused || !c.date) return 0;
  let n = 0, d = c.date;
  while (d <= today && n < 40) { n++; d = nextByFreq(c, d, holidays); }
  return n;
}
export type AdvanceMode = 'done' | 'doneAll' | 'skip';
// 완료, 모두 완료, 건너뛰기를 했을 때 바뀌는 속성만 돌려준다
export function advance(c: ChoreProps, mode: AdvanceMode, today: string, holidays: Set<string>): Partial<ChoreProps> & { message: string } {
  const stack = stackCount(c, today, holidays), due = c.date || today, early = due > today;
  const history = [...(c.history || [])];
  if (mode === 'done') {
    history.unshift({ date: today });
    const date = stack > 1 ? nextByFreq(c, due, holidays) : nextByFreq(c, today, holidays);
    return { history, last: today, issue: null, date, message: early ? '예정일보다 일찍 완료했습니다' : stack > 1 ? `1회 완료했습니다. 아직 ${stack - 1}회 남았습니다` : '마쳤습니다' };
  }
  if (mode === 'doneAll') {
    history.unshift({ date: today, count: stack });
    return { history, last: today, issue: null, date: nextByFreq(c, today, holidays), message: `${stack}회를 모두 완료한 것으로 표시했습니다` };
  }
  const date = stack > 1 ? nextByFreq(c, due, holidays) : nextByFreq(c, today, holidays);
  return { skipped: (c.skipped || 0) + 1, date, message: '이번 회차를 건너뛰었습니다' };
}
// 달력에 비춰 볼 앞으로의 예정일
export function occurrences(c: ChoreProps, start: string, end: string, holidays: Set<string>): string[] {
  if (c.paused || !c.date) return [];
  const res: string[] = []; let d = c.date;
  for (let i = 0; d <= end && i < 800; i++) { if (d >= start) res.push(d); d = nextByFreq(c, d, holidays); }
  return res;
}
// 예전 집안일 매니저 백업(JSON)을 기록으로 바꾼다
const FREQ_MAP: Record<string, string> = { daily: '매일', weekly: '매주', biweekly: '격주', monthly: '매월', bimonthly: '격월', quarterly: '분기', custom: '직접 지정' };
export function importLegacy(data: any): { chores: { title: string; body: string; props: Record<string, any> }[]; members: string[]; locations: string[]; holidays: [string, string][]; shopping: any[] } {
  const mem: Record<string, string> = {}; for (const m of data.members || []) mem[m.id] = m.name;
  const chores = (data.tasks || []).map((t: any) => ({
    title: t.name, body: t.memo || '',
    props: { loc: t.location, freq: FREQ_MAP[t.freqType] || '직접 지정', every: t.customDays ?? null, who: mem[t.assignee] || null, prio: ({ 1: '높음', 2: '보통', 3: '낮음' } as any)[t.priority || 2],
      rest: !!t.holidayOnly, date: t.nextDue || null, last: t.lastDone || null, paused: !!t.paused, issue: t.issue?.reason ?? (typeof t.issue === 'string' ? t.issue : null),
      history: (t.history || []).map((h: any) => ({ date: h.date, ...(h.count ? { count: h.count } : {}) })), skipped: t.skipped || 0 },
  }));
  return { chores, members: Object.values(mem), locations: (data.locations || []).map((l: any) => l.name ?? l), holidays: (data.holidays || []).map((h: any) => Array.isArray(h) ? h : [h.date, h.name]), shopping: Array.isArray(data.shopping) ? data.shopping : [] }; // 구매 목록은 cook.ts의 legacyShopping이 장보기 항목으로 바꾼다
}
