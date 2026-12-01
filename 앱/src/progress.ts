// 체크 목록 진행률: 본문에 "- [ ]"와 "- [x]" 줄이 있는 기록의 "3/5"와 막대. 리스트, 칸반, 표, 기록 창이 함께 쓰고, 표에서는 계산 칸(키 '@chk')으로 정렬과 필터가 된다.
// 기록 객체는 고칠 때마다 새로 만들어지므로(store.ts) 기록 객체를 열쇠로 한 번만 센다. 1만 건 표를 스크롤하거나 정렬해도 본문을 다시 읽지 않는다.
// 코드 묶음(```) 안의 줄은 세지 않는다. 체크 목록이 없는 기록은 null이다. logic.test.ts로 시험한다.
import type { Prop, Rec } from './model';

export interface Checks { done: number; total: number }
export const CHK_KEY = '@chk';
export const CHK_PROP: Prop = { key: CHK_KEY, name: '체크 진행률', type: 'number' };
const LINE = /^[ \t]*[-*+][ \t]+\[([ xX])\](?:[ \t]|$)/;
// 본문 하나를 센다(캐시 없이)
export function countChecks(body: string): Checks | null {
  if (!body || body.indexOf('[') < 0) return null;
  let done = 0, total = 0, fence = false;
  for (const line of body.split('\n')) {
    if (/^\s*```/.test(line)) { fence = !fence; continue; }
    if (fence) continue;
    const m = LINE.exec(line); if (!m) continue;
    total++; if (m[1] !== ' ') done++;
  }
  return total ? { done, total } : null;
}
const cache = new WeakMap<Rec, Checks | null>();
export function checksOf(r: Rec): Checks | null {
  let c = cache.get(r); if (c !== undefined) return c;
  c = countChecks(r.body); cache.set(r, c); return c;
}
// 진행률(0~100). 체크 목록이 없으면 null(빈 값으로 보아 정렬에서 뒤로 가고 필터의 없음에 걸린다)
export const chkPct = (r: Rec): number | null => { const c = checksOf(r); return c ? Math.round(c.done / c.total * 100) : null; };
export const chkText = (c: Checks | null): string => c ? `${c.done}/${c.total}` : '';
// 목록에 체크 목록이 든 기록이 하나라도 있는지(표에 진행률 칸을 둘지)
export function anyChecks(recs: Rec[]): boolean { for (const r of recs) if (checksOf(r)) return true; return false; }
