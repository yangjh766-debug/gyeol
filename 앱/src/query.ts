// 거르기, 정렬, 묶기. 화면과 떨어진 순수한 계산이라 시험하기 쉽다.
import { CATQ, Filter, fmt, Kind, NOB, Op, Prop, Rec, TITLE } from './model';
import { addDays } from './chores';
import { monthRange, periodOf, shiftPeriod } from './prefs';
import { CHK_KEY, chkPct } from './progress';

export type { Filter, Op };
export interface Sort { key: string; dir: 1 | -1 }
export const OPS: Record<string, [Op, string][]> = {
  text: [['has', '포함']], tags: [['has', '포함']], number: [['gte', '이상'], ['lte', '이하']], rating: [['gte', '이상'], ['lte', '이하']],
  select: [['is', '같음'], ['not', '같지 않음']], date: [['after', '이후'], ['before', '이전']], check: [['on', '체크됨'], ['off', '체크하지 않음']],
  rel: [['has', '포함'], ['any', '있음'], ['none', '없음']], // 관계의 포함은 값이 기록 id다(필터 창에서 제목으로 고른다)
};
// 관계 조건: 속성이 아닌 관계 색인으로 거른다. 키는 '@rel'이고 조건은 있음(any), 없음(none), 어느 기록과 이어진 것(has, 값은 그 기록의 id)이다.
// 관계 색인은 화면(store.ts의 relLook)이 판마다 한 번 만든 것을 env로 받는다. 받지 못하면 이 조건은 모든 기록을 통과시킨다
export const REL_KEY = '@rel';
export const REL_PROP: Prop = { key: REL_KEY, name: '관계', type: 'rel', to: '*' };
export interface RelLook { of(id: string): Set<string> | undefined }
export const val = (r: Rec, key: string): any => key === 'title' ? r.title : key === 'kind' ? r.kind : key === CHK_KEY ? chkPct(r) : r.props[key];
// 체크 목록 진행률(progress.ts)의 조건: 있음, 없음, 몇 % 이상과 이하
export const CHK_OPS: [Op, string][] = [['any', '있음'], ['none', '없음'], ['gte', '% 이상'], ['lte', '% 이하']];
const blank = (v: any) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);

/* ---------- 기간: 저장한 보기가 해가 바뀌어도 맞도록 "올해", "이번 주" 같은 말을 그대로 두었다가 볼 때 날짜로 바꾼다 ---------- */
export interface DateEnv { today: string; weekStart?: number; monthStart?: number }
export const PERIODS: [string, string][] = [['@today', '오늘'], ['@yesterday', '어제'], ['@tomorrow', '내일'], ['@week', '이번 주'], ['@lastweek', '지난주'], ['@nextweek', '다음 주'],
  ['@month', '이번 달'], ['@lastmonth', '지난달'], ['@nextmonth', '다음 달'], ['@year', '올해'], ['@lastyear', '작년'], ['@past', '지남'], ['@future', '오늘부터']];
// 기간의 처음과 끝. 빈 글자는 그쪽이 열려 있다는 뜻이다. 한 달은 가계부의 시작일(monthStart)을 주면 그에 맞춘다
export function periodRange(v: string, e: DateEnv): [string, string] {
  const T = e.today, ws = e.weekStart === 1 ? 1 : 0, ms = e.monthStart || 1, y = Number(T.slice(0, 4));
  const week = (n: number): [string, string] => { const d = new Date(Number(T.slice(0, 4)), Number(T.slice(5, 7)) - 1, Number(T.slice(8, 10))).getDay(), a = addDays(T, -((d - ws + 7) % 7) + n * 7); return [a, addDays(a, 6)]; };
  const month = (n: number) => monthRange(shiftPeriod(periodOf(T, ms), n), ms);
  if (v.includes('..')) { const [a, b] = v.split('..'); return [a, b]; }
  if (/^\d{4}$/.test(v)) return [`${v}-01-01`, `${v}-12-31`];
  if (/^\d{4}-\d{2}$/.test(v)) return monthRange(v, 1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return [v, v];
  const m = v.match(/^@(last|next):(\d+)$/); if (m) return m[1] === 'last' ? [addDays(T, 1 - Number(m[2])), T] : [T, addDays(T, Number(m[2]) - 1)];
  switch (v) {
    case '@today': return [T, T]; case '@yesterday': return [addDays(T, -1), addDays(T, -1)]; case '@tomorrow': return [addDays(T, 1), addDays(T, 1)];
    case '@week': return week(0); case '@lastweek': return week(-1); case '@nextweek': return week(1);
    case '@month': return month(0); case '@lastmonth': return month(-1); case '@nextmonth': return month(1);
    case '@year': return [`${y}-01-01`, `${y}-12-31`]; case '@lastyear': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
    case '@past': return ['', addDays(T, -1)]; case '@future': return [T, ''];
  }
  return ['9999-99-99', '']; // 모르는 기간에는 아무것도 걸리지 않는다
}
export const isPeriod = (v: string): boolean => PERIODS.some(p => p[0] === v) || /^@(last|next):\d+$/.test(v) || /^\d{4}(-\d{2}(-\d{2})?)?$/.test(v) || /^(\d{4}-\d{2}-\d{2})?\.\.(\d{4}-\d{2}-\d{2})?$/.test(v);
export function periodLabel(v: string): string {
  const known = PERIODS.find(p => p[0] === v); if (known) return known[1];
  const m = v.match(/^@(last|next):(\d+)$/); if (m) return m[1] === 'last' ? `최근 ${m[2]}일` : `앞으로 ${m[2]}일`;
  if (/^\d{4}$/.test(v)) return `${v}년`;
  if (/^\d{4}-\d{2}$/.test(v)) return `${v.slice(0, 4)}년 ${Number(v.slice(5))}월`;
  if (v.includes('..')) { const [a, b] = v.split('..'); return a && b ? (a === b ? fmt(a) : `${fmt(a)}부터 ${fmt(b)}까지`) : a ? `${fmt(a)}부터` : b ? `${fmt(b)}까지` : '전체'; }
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt(v) : v;
}
// 순서가 있는 선택 속성의 마지막 선택지(완료). 필터 값 @done은 이것으로 바뀐다
export const doneOption = (p: Prop | undefined): string | undefined => p?.type === 'select' && p.key !== 'kind' ? p.options?.[p.options.length - 1] : undefined;
// 상대 기간과 @done을 지금의 값으로 바꾼다. 이미 날짜 범위로 적힌 것은 그대로 둔다
export function resolveFilters(fs: Filter[], props: Prop[], e: DateEnv): Filter[] {
  return fs.map(f => f.op === 'or' ? { ...f, or: resolveFilters(f.or || [], props, e) } : f.op === 'in' ? { ...f, value: periodRange(f.value, e).join('..') } : f.value === '@done' ? { ...f, value: doneOption(props.find(p => p.key === f.key)) ?? '@done' } : f);
}
// 또는 묶음: 조건 둘 이상을 하나로 묶는다(이미 묶음이면 펼쳐서 한 단계로 둔다). 하나뿐이면 그대로 돌려준다
export function orGroup(fs: Filter[]): Filter {
  const flat = fs.flatMap(f => f.op === 'or' ? f.or || [] : [f]);
  return flat.length === 1 ? flat[0] : { key: '', op: 'or', value: '', or: flat };
}
// 필터 목록이 맞는 모양인지(저장한 보기와 기기에 둔 값을 읽을 때). 또는 묶음 안에 또 묶음을 두지 않는다
export const okFilter = (f: any, depth = 0): f is Filter => !!f && typeof f === 'object' && typeof f.op === 'string' && (f.op === 'or' ? depth === 0 && Array.isArray(f.or) && f.or.length > 0 && f.or.every((x: any) => okFilter(x, 1)) : typeof f.key === 'string' && typeof f.value === 'string');
// 필터 하나를 기록을 받아 참과 거짓을 내는 함수로 만든다. 1만 건을 거를 때 필터를 매번 풀지 않기 위해서다
// def: 그 속성이 비어 있을 때 대신 보는 값(메모의 단계). 같음과 같지 않음을 가릴 때만 쓴다
export function compile(f: Filter, def?: string, props?: Prop[], rel?: RelLook): (r: Rec) => boolean {
  if (f.op === 'or') { const ps = (f.or || []).map(x => compile(x, props?.find(p => p.key === x.key)?.def, undefined, rel)); return r => { for (const p of ps) if (p(r)) return true; return false; }; }
  if (f.key === REL_KEY) { if (!rel) return () => true; const n = (r: Rec) => rel.of(r.id)?.size || 0; return f.op === 'any' ? r => n(r) > 0 : f.op === 'none' ? r => n(r) === 0 : f.op === 'has' ? r => !!rel.of(r.id)?.has(f.value) : () => true; }
  const k = f.key, raw = k === 'title' ? (r: Rec) => r.title : k === 'kind' ? (r: Rec) => r.kind : k === CHK_KEY ? chkPct : (r: Rec) => r.props[k];
  const get = def != null && (f.op === 'is' || f.op === 'not') ? (r: Rec) => { const v = raw(r); return v == null || v === '' ? def : v; } : raw;
  switch (f.op) {
    case 'has': { const t = f.value.toLowerCase(); return r => { const v = get(r); return String(Array.isArray(v) ? v.join(' ') : v ?? '').toLowerCase().includes(t); }; }
    case 'gte': { const n = Number(f.value); return r => { const v = get(r); return v != null && v !== '' && Number(v) >= n; }; }
    case 'lte': { const n = Number(f.value); return r => { const v = get(r); return v != null && v !== '' && Number(v) <= n; }; }
    case 'is': return r => get(r) === f.value;
    case 'not': return r => get(r) !== f.value;
    case 'after': return r => { const v = get(r); return !!v && v >= f.value; };
    case 'before': return r => { const v = get(r); return !!v && v <= f.value; };
    case 'in': { const [a, b] = f.value.includes('..') ? f.value.split('..') : ['9999-99-99', '']; return r => { const v = get(r); return !!v && (!a || v >= a) && (!b || v <= b); }; }
    case 'on': return r => !!get(r);
    case 'off': return r => !get(r);
    case 'none': return r => blank(get(r));
    case 'any': return r => !blank(get(r));
  }
  return () => true;
}
export const pass = (r: Rec, f: Filter): boolean => compile(f)(r);
// env를 주면 상대 기간과 @done을 풀어서 거른다
export function applyFilters(rs: Rec[], fs: Filter[], env?: DateEnv & { props: Prop[]; rel?: RelLook }): Rec[] {
  if (!fs.length) return rs;
  const ps = (env ? resolveFilters(fs, env.props, env) : fs).map(f => compile(f, env?.props.find(p => p.key === f.key)?.def, env?.props, env?.rel));
  return rs.filter(r => { for (const p of ps) if (!p(r)) return false; return true; });
}
// 필터를 화면에 적는 말: "날짜: 올해", "기한 지남", "상태: 완료 제외", "분류: 카페 또는 분류: 식비"
// recTitle: 관계 속성의 값(기록 id)을 제목으로 바꾼다
export function filterLabel(f: Filter, props: Prop[], kindName?: (id: string) => string | undefined, recTitle?: (id: string) => string | undefined): string {
  if (f.op === 'or') return (f.or || []).map(x => filterLabel(x, props, kindName, recTitle)).filter(Boolean).join(' 또는 ');
  if (f.key === REL_KEY) return f.op === 'any' ? '관계 있음' : f.op === 'none' ? '관계 없음' : `연결된 기록: ${recTitle?.(f.value) ?? '삭제된 기록'}`;
  if (f.key === 'parent') return `기록: ${recTitle?.(f.value) ?? '삭제된 기록'}`; // 기록 안의 표의 줄이 속한 부모(rectable.ts)
  if (f.key === CHK_KEY) return f.op === 'any' ? '체크 목록 있음' : f.op === 'none' ? '체크 목록 없음' : `체크 진행률 ${f.value}% ${f.op === 'gte' ? '이상' : '이하'}`;
  if (f.key === CATQ) return f.op === 'on' ? '분류하지 못함' : '';
  if (f.key === NOB) return f.op === 'on' ? '예산 제외' : '예산에 포함'; // 가계부의 숨은 값(model.ts). 가계부 화면의 합계를 이루는 내역을 표로 볼 때 걸린다
  const p = f.key === 'title' ? TITLE : props.find(x => x.key === f.key); if (!p) return '';
  const v = f.value === '@done' ? doneOption(p) ?? '완료' : p.key === 'kind' ? kindName?.(f.value) ?? f.value : p.type === 'rel' ? recTitle?.(f.value) ?? '삭제된 기록' : f.value;
  switch (f.op) {
    case 'on': return `${p.name} 체크됨`; case 'off': return `${p.name} 체크하지 않음`;
    case 'none': return `${p.name} 없음`; case 'any': return `${p.name} 있음`;
    case 'is': return `${p.name}: ${v}`; case 'not': return `${p.name}: ${v} 제외`;
    case 'in': return f.value === '@past' ? `${p.name} 지남` : `${p.name}: ${periodLabel(f.value)}`;
    case 'has': return `${p.name} ${v} 포함`; case 'gte': return `${p.name} ${v} 이상`; case 'lte': return `${p.name} ${v} 이하`;
    case 'after': return `${p.name} ${v} 이후`; case 'before': return `${p.name} ${v} 이전`;
  }
  return '';
}
export function sortLabel(s: Sort, props: Prop[], name?: string): string {
  const p = s.key === 'title' ? TITLE : props.find(x => x.key === s.key), n = name ?? p?.name ?? '', t = p?.type;
  const w = name || t === 'number' || t === 'rating' ? (s.dir < 0 ? (t === 'number' ? '큰 순' : '높은 순') : (t === 'number' ? '작은 순' : '낮은 순')) : t === 'date' ? (s.dir < 0 ? '최신순' : '오래된 순') : s.dir > 0 ? '오름차순' : '내림차순';
  return `${n} ${w}`.trim();
}

const CHK_NUM: Prop = { key: CHK_KEY, name: '체크 진행률', type: 'number' };
// calc를 주면 속성 대신 그 함수가 낸 값으로 정렬한다(계산 칸).
// 견줄 값은 기록마다 한 번만 뽑아 두고 자리 번호를 정렬한다(1만 건에서 견줄 때마다 값을 다시 뽑지 않는다)
export function sortRecs(rs: Rec[], s: Sort, props: Prop[], calc?: (r: Rec) => any): Rec[] {
  const p = calc ? undefined : s.key === 'title' ? TITLE : s.key === CHK_KEY ? CHK_NUM : props.find(x => x.key === s.key), k = s.key, n = rs.length;
  const rank = (v: any): any => {
    if (!p) return v ?? '';
    if (p.type === 'select' && p.options) { const i = p.options.indexOf(v); return i < 0 ? 999 : i; }
    if (p.type === 'tags') return (v || []).join(',');
    if (p.type === 'number' || p.type === 'rating') return v == null || v === '' ? -Infinity : Number(v);
    if (p.type === 'check') return v ? 1 : 0;
    return v || '';
  };
  const key: any[] = new Array(n), emp = new Uint8Array(n), at: number[] = new Array(n), made: number[] = new Array(n);
  for (let i = 0; i < n; i++) { const r = rs[i], v = calc ? calc(r) : k === 'title' ? r.title : k === 'kind' ? r.kind : k === CHK_KEY ? chkPct(r) : r.props[k]; key[i] = rank(v); emp[i] = v == null || v === '' || (Array.isArray(v) && !v.length) ? 1 : 0; at[i] = i; made[i] = r.createdAt; }
  // 빈 값은 방향과 상관없이 뒤로 보낸다
  const dir = s.dir;
  at.sort((a, b) => { if (emp[a] !== emp[b]) return emp[a] ? 1 : -1; const x = key[a], y = key[b]; return (x < y ? -1 : x > y ? 1 : 0) * dir || made[a] - made[b]; });
  const out: Rec[] = new Array(n); for (let i = 0; i < n; i++) out[i] = rs[at[i]];
  return out;
}

export function groupKey(r: Rec, p: Prop, kinds: Map<string, Kind>): string {
  if (p.key === 'kind') return kinds.get(r.kind)?.name ?? r.kind;
  const v0 = val(r, p.key), v = (v0 == null || v0 === '') && p.def != null ? p.def : v0;
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '정해지지 않음';
  if (p.type === 'rating') return `별 ${Math.floor(Number(v))}개대`;
  if (p.type === 'check') return v ? '체크됨' : '체크하지 않음';
  if (p.type === 'date') return `${String(v).slice(0, 4)}년 ${+String(v).slice(5, 7)}월`;
  if (p.type === 'tags') return v[0];
  return String(v);
}
export function groupRecs(rs: Rec[], p: Prop | undefined, kinds: Map<string, Kind>): [string | null, Rec[]][] {
  if (!p) return [[null, rs]];
  const m = new Map<string, Rec[]>();
  if (p.type === 'select' && p.options && p.key !== 'kind') p.options.forEach(o => m.set(o, []));
  for (const r of rs) { const g = groupKey(r, p, kinds); if (!m.has(g)) m.set(g, []); m.get(g)!.push(r); }
  return [...m].filter(x => x[1].length);
}
// 한국어는 낱말 끝에 조사가 붙으므로 부분 일치로 찾는다
export function search(rs: Rec[], q: string): Rec[] {
  const t = q.trim().toLowerCase(); if (!t) return [];
  const words = t.split(/\s+/);
  return rs.filter(r => { const hay = (r.title + ' ' + r.body + ' ' + Object.values(r.props).flat().join(' ')).toLowerCase(); return words.every(w => hay.includes(w)); });
}
