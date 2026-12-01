// 드릴다운: 요약된 숫자나 막대를 누르면 그 숫자를 이루는 기록 목록을 그 자리에서 연다. 여기에는 목록을 여는 조건과 계산만 두고, 화면은 DrillPanel.tsx가 그린다.
// 조건은 종류와 필터로 적는 것이 기본이다("이 조건으로 표 보기"가 같은 필터로 종류 화면을 열 수 있다). 필터로 적을 수 없는 묶음은 기록의 id로 준다.
import { Filter, Kind, Prop, Rec, TITLE } from './model';
import { applyFilters, DateEnv, groupKey, Sort, sortRecs } from './query';

export interface DrillSpec {
  title: string; kind?: string; filters?: Filter[]; ids?: string[]; sort?: Sort;
  sum?: string;    // 합계를 내고 줄마다 값을 보여 줄 숫자 속성
  group?: string;  // 한 단계 더 들어갈 수 있게 먼저 묶어서 보여 줄 속성(종류로 묶을 때는 kind)
  route?: string;  // 필터로 적을 수 없을 때 "모두 보기"가 갈 화면
  note?: string;
  add?: { kind: string; props: Record<string, any>; label: string }; // 목록 아래에 두는 새 기록 버튼
}
export interface DrillSource { of: (kind: string) => Rec[]; get: (id: string) => Rec | undefined; kinds: Map<string, Kind> }
export const KIND_GROUP: Prop = { key: 'kind', name: '종류', type: 'select' };
const propOf = (spec: DrillSpec, key: string | undefined, kinds: Map<string, Kind>): Prop | undefined => !key ? undefined : key === 'kind' ? KIND_GROUP : key === 'title' ? TITLE : kinds.get(spec.kind || '')?.props.find(p => p.key === key);

export function drillRecs(spec: DrillSpec, src: DrillSource, env: DateEnv): Rec[] {
  const k = spec.kind ? src.kinds.get(spec.kind) : undefined;
  let list = spec.ids ? spec.ids.map(id => src.get(id)).filter((r): r is Rec => !!r && !r.deleted) : spec.kind ? src.of(spec.kind) : [];
  if (spec.filters?.length) list = applyFilters(list, spec.filters, { ...env, props: k?.props || [] });
  const sort = spec.sort || (spec.sum ? { key: spec.sum, dir: -1 as const } : spec.ids ? null : { key: 'date', dir: -1 as const });
  return sort ? sortRecs(list, sort, [TITLE, ...(k?.props || [{ key: 'date', name: '날짜', type: 'date' }, ...(spec.sum ? [{ key: spec.sum, name: '', type: 'number' as const }] : [])])]) : list;
}
export const drillSum = (recs: Rec[], key?: string): number => key ? recs.reduce((s, r) => s + (Number(r.props[key]) || 0), 0) : 0;
// 묶어서 보여 줄 때의 묶음들. 묶음이 하나뿐이면 묶지 않고 기록을 바로 보여 준다
export function drillGroups(recs: Rec[], spec: DrillSpec, kinds: Map<string, Kind>): { key: string; recs: Rec[]; sum: number }[] | null {
  const p = propOf(spec, spec.group, kinds); if (!p) return null;
  const m = new Map<string, Rec[]>(); for (const r of recs) { const g = groupKey(r, p, kinds); if (!m.has(g)) m.set(g, []); m.get(g)!.push(r); }
  if (m.size < 2) return null;
  const out = [...m].map(([key, rs]) => ({ key, recs: rs, sum: drillSum(rs, spec.sum) }));
  return spec.sum ? out.sort((a, b) => b.sum - a.sum) : out.sort((a, b) => b.recs.length - a.recs.length);
}
// 묶음 하나로 들어갈 때의 조건. 필터로 적을 수 있는 묶음(선택, 체크, 달, 종류)은 필터를 더해 "표 보기"가 같은 조건으로 열리게 한다
export function drillInto(spec: DrillSpec, g: { key: string; recs: Rec[] }, kinds: Map<string, Kind>): DrillSpec {
  const p = propOf(spec, spec.group, kinds), v = p && p.key !== 'kind' ? g.recs[0]?.props[p.key] : undefined, { group, ...rest } = spec;
  const f: Filter | null = !p || !spec.kind || p.key === 'kind' ? null : v == null || v === '' ? { key: p.key, op: 'none', value: '' } : p.type === 'select' ? { key: p.key, op: 'is', value: String(v) } : p.type === 'check' ? { key: p.key, op: v ? 'on' : 'off', value: '' } : p.type === 'date' ? { key: p.key, op: 'in', value: String(v).slice(0, 7) } : null;
  const kind = p?.key === 'kind' ? g.recs[0]?.kind : spec.kind;
  return { ...rest, title: `${spec.title}, ${g.key}`, ...(kind ? { kind } : {}), ...(f && spec.filters ? { filters: [...spec.filters, f], ids: spec.ids ? g.recs.map(r => r.id) : undefined } : { ids: g.recs.map(r => r.id), filters: undefined }) };
}
// "이 조건으로 표 보기"가 열 수 있는지: 종류와 필터로 적힌 조건이어야 한다
export const drillTable = (spec: DrillSpec): { kind: string; filters: Filter[]; sort?: Sort } | null => spec.kind && spec.filters ? { kind: spec.kind, filters: spec.filters, ...(spec.sort || spec.sum ? { sort: spec.sort || { key: spec.sum!, dir: -1 as const } } : {}) } : null;
