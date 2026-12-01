// 고정 지출: 매달 나가는 지출(월세, 관리비, 구독료)을 설정에 등록해 두면 그 달의 예정 지출로 보이고, 실제 지출과 짝을 지어 이번 달에 남은 것을 알려 준다.
// 지출 기록은 자동으로 만들지 않는다. 예정으로만 보이고, 사용자가 「지출로 기록」을 누를 때만 생긴다(그 지출에는 숨은 값 fix로 고정 지출의 id를 붙인다).
// 짝짓기: 그 달의 지출 가운데 fix가 그 고정 지출인 것이 먼저, 다음은 가맹점 이름(제목)에 고정 지출의 이름이나 정한 말이 들어 있고 금액이 절반에서 두 배 사이인 것,
// 마지막은 분류가 같고 금액이 똑같은 것. 지출 하나는 고정 지출 하나에만 짝지어진다. 기록은 고치지 않는다(짝은 볼 때마다 계산한다).
// 여기에는 계산만 두고 logic.test.ts로 시험한다. 가계부 화면(LedgerViews.tsx)과 인사이트의 예산 속도가 함께 쓴다.
import { Rec } from './model';
import { FixedCost, monthRange } from './prefs';

const norm = (s: string) => String(s || '').replace(/[\s()（）\[\]·.,_\-*/]/g, '').toLowerCase();
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
const pad = (n: number) => String(n).padStart(2, '0');
// 가계부의 한 달(시작일이 1일이 아니면 두 달에 걸친다) 안에서 고정 지출이 나가는 날. 그 달에 날짜가 없으면(2월 30일) 그달의 말일
export function dueIn(f: FixedCost, from: string, to: string): string {
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7);) {
    const y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)), d = `${ym}-${pad(Math.min(f.day, lastDay(y, m)))}`;
    if (d >= from && d <= to) return d;
    const n = new Date(y, m, 1); ym = `${n.getFullYear()}-${pad(n.getMonth() + 1)}`;
  }
  return to;
}
export const wordsOf = (f: FixedCost): string[] => [...new Set([f.name, ...(f.words || [])].map(norm).filter(w => w.length >= 2))];
export type FixState = 'paid' | 'due' | 'late';
export interface FixRow { f: FixedCost; date: string; paid: Rec | null; state: FixState }
export interface FixMonth { rows: FixRow[]; total: number; paid: number; left: number; leftN: number; paidIds: Set<string> }
// period: 가계부의 달(2026-12), monthStart: 한 달의 시작일, money: 가계부 기록
export function fixedMonth(list: FixedCost[], money: Rec[], period: string, monthStart: number, today: string): FixMonth {
  const [from, to] = monthRange(period, monthStart), used = new Set<string>(), amt = (r: Rec) => Number(r.props.amount) || 0;
  const spend = money.filter(r => !r.deleted && r.props.flow !== '수입' && typeof r.props.date === 'string' && r.props.date >= from && r.props.date <= to);
  const paid = new Map<string, Rec>(), dates = new Map(list.map(f => [f.id, dueIn(f, from, to)]));
  const gap = (r: Rec, f: FixedCost) => Math.abs(Date.parse(r.props.date) - Date.parse(dates.get(f.id)!));
  const take = (f: FixedCost, ok: (r: Rec) => boolean) => { if (paid.has(f.id)) return; const c = spend.filter(r => !used.has(r.id) && ok(r)).sort((a, b) => gap(a, f) - gap(b, f))[0]; if (c) { paid.set(f.id, c); used.add(c.id); } };
  for (const f of list) take(f, r => r.props.fix === f.id);
  for (const f of list) { const ws = wordsOf(f); take(f, r => r.props.fix == null && ws.some(w => norm(r.title).includes(w)) && amt(r) >= f.amount / 2 && amt(r) <= f.amount * 2); }
  for (const f of list) take(f, r => r.props.fix == null && (r.props.cat || '기타') === f.cat && amt(r) === f.amount);
  const rows = list.map((f): FixRow => { const p = paid.get(f.id) || null, date = dates.get(f.id)!; return { f, date, paid: p, state: p ? 'paid' : date < today ? 'late' : 'due' }; }).sort((a, b) => a.date.localeCompare(b.date) || a.f.name.localeCompare(b.f.name, 'ko'));
  const total = list.reduce((s, f) => s + f.amount, 0), paidSum = rows.reduce((s, x) => s + (x.paid ? amt(x.paid) : 0), 0), open = rows.filter(x => !x.paid);
  return { rows, total, paid: paidSum, left: open.reduce((s, x) => s + x.f.amount, 0), leftN: open.length, paidIds: new Set([...paid.values()].map(r => r.id)) };
}
// 「지출로 기록」을 누를 때 만들 지출. 날짜는 예정일이 지났으면 예정일, 오늘보다 뒤면 오늘이다(앞날짜의 지출을 미리 만들지 않는다)
export function fixedExpense(f: FixedCost, date: string, today: string): { title: string; props: Record<string, any> } {
  return { title: f.name, props: { amount: f.amount, flow: '지출', cat: f.cat, pay: f.pay || '이체', date: date > today ? today : date, tags: [], fix: f.id } };
}
// 등록 창에 적은 말: "관리비, 월세"처럼 쉼표로
export const parseWords = (s: string): string[] => [...new Set(s.split(/[,，]/).map(x => x.trim()).filter(Boolean))].slice(0, 6);
export const dayText = (d: number): string => d >= 31 ? '말일' : `${d}일`;
