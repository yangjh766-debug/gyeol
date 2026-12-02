// 표의 칸: 칸 목록(속성, 계산 칸, 수식 칸), 보기마다의 숨김과 순서, 합계 줄의 계산. 화면과 떨어진 계산이라 logic.test.ts로 시험한다.
// 칸의 id는 속성이면 속성 키, 계산 칸과 수식 칸이면 'ru:키'다. 숨김과 순서와 계산은 종류 화면의 상태(KindPage.tsx의 keepState)에 기기마다 두고, 저장한 보기에도 함께 담는다.
import { Formula, Kind, Prop, Rec, Rollup } from './model';
import { CHK_KEY, CHK_PROP, chkPct } from './progress';

// chk: 체크 목록 진행률(progress.ts). 칸 id는 '@chk'이고 본문에서 계산한 값이라 고칠 수 없다
// par: 기록 안의 표의 줄이 속한 기록(표 종류 화면에서 부모로 거르지 않았을 때), tbl: 이 기록 안의 표의 줄 수(표가 든 기록이 있는 종류). 둘 다 계산한 값이라 고칠 수 없고 값은 표가 aux로 받는다(rectable.ts)
export interface Col { id: string; name: string; type: Prop['type'] | 'kind' | 'ru' | 'fx' | 'chk' | 'par' | 'tbl'; p?: Prop; d?: Rollup; f?: Formula }
export const PAR_COL: Col = { id: '@par', name: '기록', type: 'par' }, TBL_COL: Col = { id: '@tbl', name: '표', type: 'tbl' };
// 보기마다의 칸 설정. order는 칸 id의 차례(빠진 칸은 기본 차례로 뒤), hide는 숨긴 칸, calc는 합계 줄의 계산
// w: 사용자가 머리 칸의 경계를 끌어 정한 칸 너비(px, 칸 id별. 제목 칸은 title). 없으면 유형에 따른 기본 너비
export interface ColState { order?: string[]; hide?: string[]; calc?: Record<string, CalcFn>; w?: Record<string, number> }
export const COL_W_MIN = 56, COL_W_MAX = 720;
export const clampW = (n: number): number => Math.max(COL_W_MIN, Math.min(COL_W_MAX, Math.round(n)));
// 칸 하나의 너비를 정하거나(n) 원래대로 돌린다(null)
export function setColW(s: ColState, id: string, n: number | null): ColState {
  const w = { ...(s.w || {}) }; if (n == null) delete w[id]; else w[id] = clampW(n);
  const { w: _old, ...rest } = s; return Object.keys(w).length ? { ...rest, w } : rest;
}
export type CalcFn = 'sum' | 'avg' | 'count' | 'filled' | 'none';
export const CALC_LABEL: Record<CalcFn, string> = { sum: '합계', avg: '평균', count: '개수', filled: '채워진 비율', none: '계산 안 함' };

// 기본 차례: 계산 칸, 수식 칸, 체크 진행률, 속성(계산 칸은 제목 바로 뒤에 두어 좁은 화면에서도 보인다). chk: 체크 목록이 든 기록이 있는 표에만 진행률 칸을 둔다
export const CHK_COL: Col = { id: CHK_KEY, name: CHK_PROP.name, type: 'chk', p: CHK_PROP };
export function allCols(props: Prop[], rollups: Rollup[] = [], formulas: Formula[] = [], chk = false, extra: Col[] = []): Col[] {
  return [...extra, ...rollups.map((d): Col => ({ id: 'ru:' + d.key, name: d.name, type: 'ru', d })), ...formulas.map((f): Col => ({ id: 'ru:' + f.key, name: f.name, type: 'fx', f })), ...(chk ? [CHK_COL] : []), ...props.map((p): Col => ({ id: p.key, name: p.name, type: p.key === 'kind' ? 'kind' : p.type, p }))];
}
// 보일 칸과 차례
export function orderCols(cols: Col[], s: ColState): Col[] {
  const hide = new Set(s.hide || []), at = new Map((s.order || []).map((id, i) => [id, i])), base = new Map(cols.map((c, i) => [c.id, i]));
  return cols.filter(c => !hide.has(c.id)).sort((a, b) => { const x = at.get(a.id), y = at.get(b.id); return x != null && y != null ? x - y : x != null ? -1 : y != null ? 1 : base.get(a.id)! - base.get(b.id)!; });
}
// 칸 하나를 보이는 칸 가운데 to 자리로 옮긴 새 차례. 숨긴 칸의 자리는 그대로 둔다
export function moveCol(cols: Col[], s: ColState, id: string, to: number): string[] {
  const shown = orderCols(cols, s).map(c => c.id), i = shown.indexOf(id); if (i < 0) return s.order || [];
  shown.splice(i, 1); shown.splice(Math.max(0, Math.min(shown.length, to)), 0, id);
  const hidden = cols.map(c => c.id).filter(x => !shown.includes(x));
  return [...shown, ...hidden];
}
export const hideCol = (s: ColState, id: string): ColState => ({ ...s, hide: [...new Set([...(s.hide || []), id])] });
export const showCol = (s: ColState, id: string): ColState => ({ ...s, hide: (s.hide || []).filter(x => x !== id) });

/* ---------- 합계 줄 ---------- */
const numeric = (c: Col) => c.type === 'number' || c.type === 'rating' || c.type === 'ru' || c.type === 'fx' || c.type === 'tbl';
export const calcsFor = (c: Col): CalcFn[] => c.type === 'kind' ? [] : c.type === 'chk' ? ['avg', 'count', 'filled', 'none'] : numeric(c) ? ['sum', 'avg', 'count', 'filled', 'none'] : ['count', 'filled', 'none'];
// 고르지 않은 칸의 계산: 숫자 칸은 합계(연도와 간격, 요리의 수량처럼 더해도 뜻이 없는 것은 빼고), 그 밖에는 계산하지 않는다
const NO_SUM_KIND = ['food', 'recipe', 'dinner'], NO_SUM_KEY = ['year', 'every', 'no']; // no: 표 본보기의 회차(rectable.ts)
export function defaultCalc(kindId: string | undefined, c: Col): CalcFn {
  return c.type === 'number' && !NO_SUM_KEY.includes(c.id) && !NO_SUM_KIND.includes(kindId || '') ? 'sum' : 'none';
}
export const calcOf = (kindId: string | undefined, c: Col, s: ColState): CalcFn => s.calc?.[c.id] && calcsFor(c).includes(s.calc[c.id]) ? s.calc[c.id] : defaultCalc(kindId, c);
const blank = (v: any) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
// get: 칸의 값을 꺼내는 함수(속성은 r.props, 계산 칸은 모아 둔 값). 값이 없으면 null
export function calcValue(recs: Rec[], fn: CalcFn, get: (r: Rec) => any): number | null {
  if (fn === 'none') return null;
  let n = 0, filled = 0, sum = 0;
  for (const r of recs) { const v = get(r); if (blank(v)) continue; filled++; if (fn === 'sum' || fn === 'avg') { const x = Number(v); if (Number.isFinite(x)) { sum += x; n++; } } }
  if (fn === 'count') return filled;
  if (fn === 'filled') return recs.length ? filled / recs.length : null;
  if (fn === 'sum') return n ? sum : null; // 값이 하나도 없는 칸에는 합계를 적지 않는다
  return n ? sum / n : null;
}
export function calcText(fn: CalcFn, v: number | null, c?: Col): string {
  if (v == null) return '';
  if (fn === 'filled') return Math.round(v * 100) + '%';
  if (fn === 'count') return v.toLocaleString('ko-KR') + '건';
  if (c?.type === 'chk') return Math.round(v) + '%';
  if (c?.type === 'tbl' && fn === 'sum') return Math.round(v).toLocaleString('ko-KR') + '줄';
  const r = fn === 'avg' || c?.type === 'rating' ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100;
  return r.toLocaleString('ko-KR');
}
// 줄마다의 값 하나를 꺼내는 함수. ru: 계산 칸과 수식 칸의 값
// aux: 기록 안의 표의 칸(par, tbl)의 값을 꺼내는 함수
export type Aux = (r: Rec, c: Col) => any;
export const getter = (c: Col, ru?: Map<string, Record<string, any>> | null, aux?: Aux) => c.type === 'ru' || c.type === 'fx' ? (r: Rec) => ru?.get(r.id)?.[c.id.slice(3)] : c.type === 'chk' ? chkPct : c.type === 'par' || c.type === 'tbl' ? (r: Rec) => aux?.(r, c) : (r: Rec) => r.props[c.id];

// 칸 설정을 읽을 때 모양을 검사한다(기기에 둔 값과 저장한 보기)
export function colStateOf(x: any): ColState {
  if (!x || typeof x !== 'object') return {};
  const ids = (a: any) => Array.isArray(a) ? a.filter((v: any) => typeof v === 'string').slice(0, 200) : undefined;
  const calc = x.calc && typeof x.calc === 'object' ? Object.fromEntries(Object.entries(x.calc).filter(([, v]) => typeof v === 'string' && v in CALC_LABEL)) as Record<string, CalcFn> : undefined;
  const w = x.w && typeof x.w === 'object' ? Object.fromEntries(Object.entries(x.w).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).slice(0, 200).map(([k, v]) => [k, clampW(v as number)])) as Record<string, number> : undefined;
  return { ...(ids(x.order)?.length ? { order: ids(x.order) } : {}), ...(ids(x.hide)?.length ? { hide: ids(x.hide) } : {}), ...(calc && Object.keys(calc).length ? { calc } : {}), ...(w && Object.keys(w).length ? { w } : {}) };
}
export const emptyCols = (s: ColState) => !s.order?.length && !s.hide?.length && !Object.keys(s.calc || {}).length && !Object.keys(s.w || {}).length;
// 종류에 있는 칸만 남긴다(지운 속성의 설정은 버리지 않고 두어도 되지만, 저장한 보기에 담을 때는 정리한다)
export const pruneCols = (s: ColState, k: Kind): ColState => { const ok = new Set(allCols(k.props, k.rollups, k.formulas, true, [PAR_COL, TBL_COL]).map(c => c.id)); return { ...(s.w ? (w => Object.keys(w).length ? { w } : {})(Object.fromEntries(Object.entries(s.w).filter(([id]) => id === 'title' || ok.has(id)))) : {}), ...(s.order?.length ? { order: s.order.filter(x => ok.has(x)) } : {}), ...(s.hide?.length ? { hide: s.hide.filter(x => ok.has(x)) } : {}), ...(s.calc ? { calc: Object.fromEntries(Object.entries(s.calc).filter(([k]) => ok.has(k))) as Record<string, CalcFn> } : {}) }; };
