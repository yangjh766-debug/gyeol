// 관계 색인: 기록 사이의 관계를 한 모양으로 모은다. 한 기록에 대해 어떤 관계로(유형), 어느 방향으로(가리킴과 가리켜짐), 어느 기록과 이어졌는지를 돌려준다.
// 관계가 오는 곳은 넷이다. 다른 기록을 값으로 쓰는 속성(값이 제목인 것: from이 붙은 선택 속성과 계산 칸이 속성으로 잇는 것. 값이 id인 것: 관계 유형 속성), 본문의 [[제목]] 연결(zettel.ts의 색인을 그대로 받는다),
// 다른 기록의 id를 담은 숨은 값(회의에서 나옴, 출처 따위), 날짜가 기간 안에 드는 계산 칸(여행 기간의 지출).
// 사람과 장소는 기록이 아니라 글자라서 따로 모은다(nameIndex): 만난 사람, 참석, 담당, 기다리는 상대, 여행지 같은 칸의 값을 이름별로 묶고, 사용자가 합친 이름(설정의 alias)을 따른다.
// 판마다 한 번 만들어 store.ts의 relationsNow와 namesNow가 나눠 쓰고, 서버의 클로드 창구(get_relations, find_by_name)도 함께 쓴다. 화면은 RelationViews.tsx가 그린다.
// 새 관계를 만들면 여기에 유형을 등록한다(숨은 값이면 HIDDEN_RELS에 한 줄, 사람과 장소의 칸이면 NAME_FIELDS에 한 줄).
// 사람과 장소의 이름이 기록이 되면(사람 종류와 장소 종류의 기록, 업무 공간의 회사) 그 이름을 적은 칸에서 그 기록으로 관계가 생긴다(via 'name'). 칸의 글자는 고치지 않는다.
import { Kind, Rec } from './model';
import { applyFilters, DateEnv } from './query';
import type { LinkIndex } from './zettel';

export type RelVia = 'prop' | 'link' | 'hidden' | 'period' | 'name';
// 관계의 유형. name은 사람이 읽는 이름(가리키는 쪽에서 본 이름)이다. key는 속성이나 숨은 값의 이름. back은 가리켜지는 쪽에서 볼 이름(관계 속성에서 정한 것)
export interface RelType { id: string; name: string; via: RelVia; key?: string; back?: string }
// 한 기록의 관계 하나: 어떤 관계로(type), 어느 방향으로(out 가리킴, in 가리켜짐), 어느 기록과(id)
export interface Rel { type: string; dir: 'out' | 'in'; id: string }
// 종류 사이의 선 하나(온톨로지 화면): 관계 유형, 가리키는 종류, 가리켜지는 종류, 이어진 건수, 가리키는 쪽 기록의 id
export interface KindEdge { type: string; from: string; to: string; n: number; src: string[] }
interface Period { type: string; host: string; src: string; start: string; end: string; date: string; sorted: Rec[]; dates: string[]; ids: Set<string>; hosts: Rec[] }
export interface RelIndex { types: Map<string, RelType>; byId: Map<string, Rec>; out: Map<string, [string, string][]>; back: Map<string, [string, string][]>; edges: KindEdge[]; periods: Period[]; n: number }

/* ---------- 관계 유형 ---------- */
export const LINK_TYPE: RelType = { id: 'link', name: '본문 연결', via: 'link' };
// 다른 기록의 id를 담은 숨은 값. kinds를 주면 그 종류의 기록에서만 읽는다
// sub: 기록 안의 표(rectable.ts)의 종류에서만 읽는다(표 종류의 id는 사용자가 만들 때 정해져 kinds로 적을 수 없다)
export const HIDDEN_RELS: { key: string; name: string; kinds?: string[]; sub?: boolean }[] = [
  { key: 'parent', name: '속한 기록', sub: true },                 // 기록 안의 표의 줄이 속한 부모 기록. 부모 쪽에서는 표 이름으로 묶인다(관계 칸은 "표: 회차별 자료 12줄")
  { key: 'meet', name: '회의에서 나옴' },                        // 회의 정리가 만든 할 일, 업무, 결정 기록
  { key: 'refs', name: '본문에서 언급' },                         // 관계 제안을 승인해 이은 사람 기록, 장소 기록(그 기록에 맞는 이름 칸이 없을 때. relfill.ts)
  { key: 'fromRec', name: '원래 기록', kinds: ['todo', 'wtask'] },  // 관계 제안의 약속을 승인해 만든 할 일과, 메모와 회의록과 일기의 본문에서 만든 할 일과 업무가 나온 기록(stitch.ts)
  { key: 'of', name: '출처', kinds: ['note'] },                   // 문헌 메모를 만든 책, 스크랩, 영화 따위
  { key: 'ref', name: '선택한 일', kinds: ['focus'] },              // 핵심 3가지로 고른 할 일이나 업무
  { key: 'pack', name: '반복 업무', kinds: ['wtask'] },           // 반복 업무 묶음이 만든 업무
  { key: 'from', name: '넣은 저녁 메뉴', kinds: ['shop'] },       // 저녁 메뉴가 장보기에 넣은 재료
  { key: 'buy', name: '구매한 재료', kinds: ['money'] },            // 장보기를 마칠 때 적은 금액으로 만든 지출이 가리키는 재료(stitch.ts)
  { key: 'use', name: '사용한 재료', kinds: ['dinner'] },             // 요리를 마칠 때 줄인 재료
  { key: 'targetId', name: '요청 대상', kinds: ['ask'] },         // 클로드 요청의 대상 기록
  { key: 'flinks', name: '문서 연결', kinds: ['file'] },          // 파일 기록(docs.ts): 문서의 [[제목]]과 상대 경로 링크가 가리키는 다른 문서. 규칙으로 찾는다
  { key: 'frefs', name: '문서에 나옴', kinds: ['file'] },         // 파일 기록: 문서에 이름이 나오는 프로젝트, 회사, 장소 기록(아는 이름, relfill.ts). 사람은 사람 칸(people)의 이름으로 잇는다
  { key: 'wtasks', name: '작업한 일', kinds: ['worklog'] },   // 작업 기록(worklog.ts): 클로드와 한 작업이 해당하는 할 일, 업무, 프로젝트
  { key: 'wdocs', name: '다룬 문서', kinds: ['worklog'] },    // 작업 기록: 다룬 파일 가운데 파일 기록으로 있는 것
];
// 다른 종류의 기록을 값으로 쓰는 속성. 값이 제목인 것: from이 붙은 선택 속성과, 계산 칸이 속성으로 잇는 것(값이 그 종류의 제목이어야 계산된다).
// 값이 id인 것(byId): 관계 유형 속성. 둘을 같은 모양으로 읽어 관계 색인에 넣는다
export interface RefProp { kind: string; key: string; target: string; name: string; byId?: boolean; back?: string }
export function refProps(kinds: Map<string, Kind>): RefProp[] {
  const out: RefProp[] = [], has = (k: string, key: string, t: string) => out.some(x => x.kind === k && x.key === key && x.target === t);
  for (const k of kinds.values()) for (const p of k.props) {
    if (p.type === 'rel' && p.to && kinds.has(p.to) && !has(k.id, p.key, p.to)) out.push({ kind: k.id, key: p.key, target: p.to, name: p.name, byId: true, ...(p.back ? { back: p.back } : {}) });
    else if (p.from && p.type !== 'rel' && kinds.has(p.from) && !has(k.id, p.key, p.from)) out.push({ kind: k.id, key: p.key, target: p.from, name: p.name });
  }
  for (const h of kinds.values()) for (const d of h.rollups || []) if ('prop' in d.link && kinds.has(d.from) && !has(d.from, d.link.prop, h.id)) {
    const p = kinds.get(d.from)!.props.find(x => x.key === (d.link as { prop: string }).prop); if (p && p.type !== 'rel') out.push({ kind: d.from, key: p.key, target: h.id, name: p.name });
  }
  return out;
}
const propTypeId = (p: RefProp) => `p:${p.key}>${p.target}`;
const text = (v: unknown): string => typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
const vals = (v: unknown): string[] => Array.isArray(v) ? v.map(text).filter(Boolean) : text(v) ? [text(v)] : [];

/* ---------- 색인 만들기 ---------- */
// recs: 지우지 않은 기록. links: 본문 연결의 색인(store.ts의 linksNow, 서버는 linkIndex). env: 계산 칸 조건의 상대 기간을 풀 때 쓴다. alias: 사람과 장소 화면에서 합친 이름
export function relationIndex(recs: Rec[], kinds: Map<string, Kind>, links: LinkIndex | null, env: DateEnv, alias: Record<string, string> = {}): RelIndex {
  const types = new Map<string, RelType>(), byId = new Map<string, Rec>(), out = new Map<string, [string, string][]>(), back = new Map<string, [string, string][]>();
  const pairs = new Map<string, KindEdge>(), periods: Period[] = []; let n = 0;
  for (const r of recs) if (!r.deleted) byId.set(r.id, r);
  const add = (type: string, a: Rec, b: Rec | undefined) => {
    if (!b || a.id === b.id) return;
    let o = out.get(a.id); if (!o) out.set(a.id, o = []); for (const x of o) if (x[0] === type && x[1] === b.id) return; // 같은 관계는 한 번만
    o.push([type, b.id]); let i = back.get(b.id); if (!i) back.set(b.id, i = []); i.push([type, a.id]); n++;
    const pk = type + '|' + a.kind + '|' + b.kind; let e = pairs.get(pk); if (!e) pairs.set(pk, e = { type, from: a.kind, to: b.kind, n: 0, src: [] });
    e.n++; if (e.src[e.src.length - 1] !== a.id) e.src.push(a.id);
  };
  // 1. 제목을 값으로 쓰는 속성. 같은 종류에 제목이 같은 기록이 여럿이면 먼저 만든 것을 가리킨다(본문 연결과 같은 규칙)
  const rps = refProps(kinds), targets = new Set(rps.filter(p => !p.byId).map(p => p.target)), titles = new Map<string, Map<string, Rec>>();
  for (const r of byId.values()) { if (!targets.has(r.kind)) continue; const t = r.title.trim(); if (!t) continue; let m = titles.get(r.kind); if (!m) titles.set(r.kind, m = new Map()); const o = m.get(t); if (!o || r.createdAt < o.createdAt) m.set(t, r); }
  const byKind = new Map<string, RefProp[]>(); for (const p of rps) { let a = byKind.get(p.kind); if (!a) byKind.set(p.kind, a = []); a.push(p); const id = propTypeId(p); if (!types.has(id)) types.set(id, { id, name: p.name, via: 'prop', key: p.key, ...(p.back ? { back: p.back } : {}) }); }
  const hidden = HIDDEN_RELS.map(h => ({ ...h, id: 'h:' + h.key })); for (const h of hidden) types.set(h.id, { id: h.id, name: h.name, via: 'hidden', key: h.key });
  // 이름의 주인이 될 기록(사람, 장소, 회사)이 하나라도 있을 때만 이름 칸을 읽는다
  const owners = ownerIndex(byId.values(), alias), nameBy = owners.n ? fieldsByKind(nameFields(kinds)) : null;
  for (const r of byId.values()) {
    for (const p of byKind.get(r.kind) || []) {
      if (p.byId) { for (const id of vals(r.props[p.key])) { const b = byId.get(id); if (b && b.kind === p.target) add(propTypeId(p), r, b); } continue; }
      const m = titles.get(p.target); if (m) for (const t of vals(r.props[p.key])) add(propTypeId(p), r, m.get(t));
    }
    // 3. 숨은 값의 id
    for (const h of hidden) { if ((h.kinds && !h.kinds.includes(r.kind)) || (h.sub && !kinds.get(r.kind)?.sub)) continue; const v = r.props[h.key]; if (v == null || v === '') continue; for (const id of vals(v)) add(h.id, r, byId.get(id)); }
    // 5. 이름 칸의 글자가 사람, 장소, 회사 기록의 제목과 같은 것
    for (const f of nameBy?.get(r.kind) || []) for (const raw of vals(r.props[f.key])) { if (!nameOk(raw)) continue; const b = ownerOf(owners, f.place, raw, alias); if (b) { const id = 'n:' + f.kind + '.' + f.key; if (!types.has(id)) types.set(id, { id, name: f.name, via: 'name', key: f.key }); add(id, r, b); } }
  }
  // 2. 본문 연결
  if (links) { types.set(LINK_TYPE.id, LINK_TYPE); for (const [a, tos] of links.out) { const ra = byId.get(a); if (ra) for (const b of tos) add(LINK_TYPE.id, ra, byId.get(b)); } }
  // 4. 기간으로 잇는 계산 칸: 날짜순으로 늘어놓고 둘로 나눠 찾는다. 짝이 많을 수 있어 관계를 하나씩 만들지 않고, 건수만 세어 두고 기록을 열 때 찾는다(relationsOf)
  for (const h of kinds.values()) for (const d of h.rollups || []) {
    if ('prop' in d.link || !kinds.has(d.from)) continue;
    const { start, end, date } = d.link, type = `r:${h.id}:${d.key}`, k = kinds.get(d.from);
    types.set(type, { id: type, name: d.name, via: 'period' });
    const src = applyFilters([...byId.values()].filter(r => r.kind === d.from && typeof r.props[date] === 'string' && r.props[date]), d.where || [], { ...env, props: k?.props || [] });
    const sorted = src.sort((a, b) => a.props[date] < b.props[date] ? -1 : a.props[date] > b.props[date] ? 1 : 0), dates = sorted.map(r => r.props[date] as string);
    const hosts = [...byId.values()].filter(r => r.kind === h.id && typeof r.props[start] === 'string' && r.props[start]);
    const p: Period = { type, host: h.id, src: d.from, start, end, date, sorted, dates, ids: new Set(sorted.map(r => r.id)), hosts }; periods.push(p);
    const e: KindEdge = { type, from: h.id, to: d.from, n: 0, src: [] };
    for (const r of hosts) { const [i, j] = range(p, r), self = p.ids.has(r.id) && within(p, r, r.props[date]) ? 1 : 0, c = j - i - self; if (c > 0) { e.n += c; e.src.push(r.id); } }
    if (e.n) { pairs.set(type + '|' + h.id + '|' + d.from, e); n += e.n; }
  }
  return { types, byId, out, back, edges: [...pairs.values()].sort((a, b) => b.n - a.n), periods, n };
}
const lower = (a: string[], x: string) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] < x) lo = m + 1; else hi = m; } return lo; };
const upper = (a: string[], x: string) => { let lo = 0, hi = a.length; while (lo < hi) { const m = (lo + hi) >> 1; if (a[m] <= x) lo = m + 1; else hi = m; } return lo; };
const span = (p: Period, h: Rec): [string, string] => { const s = h.props[p.start] as string, e = (h.props[p.end] as string) || s; return [s, e < s ? s : e]; };
const range = (p: Period, h: Rec): [number, number] => { const [s, e] = span(p, h); return [lower(p.dates, s), upper(p.dates, e)]; };
const within = (p: Period, h: Rec, d: unknown) => { if (typeof d !== 'string' || !d) return false; const [s, e] = span(p, h); return d >= s && d <= e; };

// 한 기록의 관계 전부. 가리키는 쪽(out)이 먼저 온다
export function relationsOf(ix: RelIndex, id: string): Rel[] {
  const r = ix.byId.get(id); if (!r) return [];
  const list: Rel[] = [...(ix.out.get(id) || []).map(([type, x]): Rel => ({ type, dir: 'out', id: x })), ...(ix.back.get(id) || []).map(([type, x]): Rel => ({ type, dir: 'in', id: x }))];
  for (const p of ix.periods) {
    if (r.kind === p.host && typeof r.props[p.start] === 'string' && r.props[p.start]) { const [i, j] = range(p, r); for (let k = i; k < j; k++) if (p.sorted[k].id !== id) list.push({ type: p.type, dir: 'out', id: p.sorted[k].id }); }
    if (r.kind === p.src && p.ids.has(id)) for (const h of p.hosts) if (h.id !== id && within(p, h, r.props[p.date])) list.push({ type: p.type, dir: 'in', id: h.id });
  }
  return list;
}

/* ---------- 기록 창의 관계 칸: 관계 유형과 방향으로 묶는다 ---------- */
// label: 묶음의 이름. 가리키는 쪽은 관계 이름(프로젝트, 본문 연결), 가리켜지는 쪽은 상대 기록의 종류 이름(업무, 메모)이고 sub에 관계 이름을 둔다
export interface RelGroup { key: string; type: string; dir: 'out' | 'in'; label: string; sub: string; recs: Rec[] }
export function relGroups(ix: RelIndex, id: string, kinds: Map<string, Kind>, skip?: Set<string>): RelGroup[] {
  const m = new Map<string, RelGroup>();
  for (const x of relationsOf(ix, id)) {
    const r = ix.byId.get(x.id), t = ix.types.get(x.type); if (!r || !t || skip?.has(r.id)) continue;
    const key = x.dir === 'out' ? `o|${x.type}` : `i|${x.type}|${r.kind}`;
    // 가리켜지는 쪽: 관계 속성에 반대쪽 이름(back)이 있으면 그 이름을 묶음 이름으로 쓴다
    let g = m.get(key); if (!g) m.set(key, g = { key, type: x.type, dir: x.dir, label: x.dir === 'out' ? t.name : t.back || kinds.get(r.kind)?.name || r.kind, sub: x.dir === 'out' ? '' : t.back ? kinds.get(r.kind)?.name || r.kind : t.name, recs: [] });
    if (!g.recs.some(y => y.id === r.id)) g.recs.push(r);
  }
  const day = (r: Rec) => String(r.props.date || '');
  for (const g of m.values()) g.recs.sort((a, b) => day(b).localeCompare(day(a)) || b.createdAt - a.createdAt);
  return [...m.values()].sort((a, b) => Number(a.dir === 'in') - Number(b.dir === 'in') || b.recs.length - a.recs.length || a.label.localeCompare(b.label, 'ko'));
}

// 관계가 하나라도 있는지(메뉴에 온톨로지를 보일지). 색인을 만들지 않고 처음 찾은 곳에서 멈춘다
export function hasRelations(recs: Rec[], kinds: Map<string, Kind>, alias: Record<string, string> = {}): boolean {
  const rps = refProps(kinds), byKind = new Map<string, RefProp[]>(); for (const p of rps) { let a = byKind.get(p.kind); if (!a) byKind.set(p.kind, a = []); a.push(p); }
  const owners = ownerIndex(recs.filter(r => !r.deleted), alias), nameBy = owners.n ? fieldsByKind(nameFields(kinds)) : null;
  const titles = new Set<string>(); for (const r of recs) if (!r.deleted && rps.some(p => p.target === r.kind && !p.byId) && r.title.trim()) titles.add(r.kind + '\n' + r.title.trim());
  let ids: Set<string> | null = null; const live = () => ids ??= new Set(recs.filter(r => !r.deleted).map(r => r.id));
  for (const r of recs) {
    if (r.deleted || r.kind === 'stress') continue;
    if (r.body.includes('[[')) return true;
    for (const h of HIDDEN_RELS) if ((!h.kinds || h.kinds.includes(r.kind)) && (!h.sub || kinds.get(r.kind)?.sub) && vals(r.props[h.key]).length) return true;
    for (const p of byKind.get(r.kind) || []) for (const t of vals(r.props[p.key])) if (p.byId ? live().has(t) : titles.has(p.target + '\n' + t)) return true;
    for (const f of nameBy?.get(r.kind) || []) for (const t of vals(r.props[f.key])) if (nameOk(t) && ownerOf(owners, f.place, t, alias)) return true;
  }
  return false;
}

/* ---------- 제목을 바꿀 때 ---------- */
// 이 기록의 제목을 값으로 쓰던 속성을 새 제목으로 바꾼 값들. 같은 종류에 옛 제목의 기록이 또 있으면(어느 쪽을 가리키던 값인지 알 수 없다) 바꾸지 않고 skipped에 그 수를 적는다
export function renameRefs(recs: Rec[], kinds: Map<string, Kind>, target: Rec, to: string): { fix: { id: string; props: Record<string, any> }[]; skipped: number } {
  const from = target.title.trim(); to = to.trim();
  const rps = refProps(kinds).filter(p => p.target === target.kind && !p.byId); if (!from || !to || from === to || !rps.length) return { fix: [], skipped: 0 };
  const fix: { id: string; props: Record<string, any> }[] = [];
  for (const r of recs) {
    if (r.deleted || r.id === target.id) continue; const patch: Record<string, any> = {};
    for (const p of rps) { if (p.kind !== r.kind) continue; const v = r.props[p.key]; if (Array.isArray(v)) { if (v.some(x => text(x) === from)) patch[p.key] = [...new Set(v.map(x => text(x) === from ? to : x))]; } else if (text(v) === from) patch[p.key] = to; }
    if (Object.keys(patch).length) fix.push({ id: r.id, props: patch });
  }
  const dup = recs.some(r => !r.deleted && r.id !== target.id && r.kind === target.kind && r.title.trim() === from);
  return dup ? { fix: [], skipped: fix.length } : { fix, skipped: 0 };
}

/* ---------- 사람과 장소 ---------- */
// 이름을 모을 칸. 없는 종류나 속성은 건너뛴다. 사용자가 만든 종류라도 키가 people인 태그 속성은 사람으로 본다
export const NAME_FIELDS: { kind: string; key: string; place?: boolean }[] = [
  { kind: 'diary', key: 'people' }, { kind: 'meeting', key: 'people' }, { kind: 'trip', key: 'people' }, { kind: 'todo', key: 'who' },
  { kind: 'wtask', key: 'who' }, { kind: 'wtask', key: 'waitWho' }, { kind: 'worg', key: 'person' }, { kind: 'trip', key: 'place', place: true },
  { kind: 'event', key: 'people' }, { kind: 'event', key: 'place', place: true }, // 일정(2026-12-01): 만난 사람과 장소
  { kind: 'worklog', key: 'people' }, // 작업 기록(2026-12-02): 그 일에 얽힌 사람
];
// 사람의 이름으로 보지 않는 값: 나 자신, 클로드, 담당의 구분(팀, 외부)
export const NOT_NAMES = new Set(['나', '본인', '클로드', '팀', '외부', '함께 사는 사람', '미정', '없음']);
export interface NameRef { rec: Rec; key: string }
// rec: 이 이름의 사람 기록이나 장소 기록(사람과 장소 화면에서 만든 것). recs: 합친 이름까지 이 이름의 기록 전부
export interface Entity { name: string; place: boolean; refs: NameRef[]; alias: string[]; rec?: Rec; recs?: Rec[] }
export interface NameField { kind: string; key: string; place: boolean; name: string }
export interface NameIndex { people: Map<string, Entity>; places: Map<string, Entity>; fields: NameField[] }
export const nameFields = (kinds: Map<string, Kind>): NameField[] => {
  const out: NameField[] = [];
  for (const f of NAME_FIELDS) { const p = kinds.get(f.kind)?.props.find(x => x.key === f.key); if (p) out.push({ kind: f.kind, key: f.key, place: !!f.place, name: p.name }); }
  for (const k of kinds.values()) { const p = k.props.find(x => x.key === 'people' && x.type === 'tags'); if (p && !out.some(f => f.kind === k.id && f.key === 'people')) out.push({ kind: k.id, key: 'people', place: false, name: p.name }); }
  return out;
};
const nameOk = (s: string) => s.length >= 2 && s.length <= 40 && !NOT_NAMES.has(s) && !/[\[\]\n]/.test(s);
const fieldsByKind = (fields: NameField[]) => { const m = new Map<string, NameField[]>(); for (const f of fields) { let a = m.get(f.kind); if (!a) m.set(f.kind, a = []); a.push(f); } return m; };
// 이름의 주인이 되는 기록: 사람 종류(person), 장소 종류(place), 업무 공간의 회사(worg). 사람과 장소는 합친 이름의 대표 이름으로 찾고, 제목이 대표 이름과 같은 기록이 먼저, 그다음 먼저 만든 기록이다
export const PERSON_KIND = 'person', PLACE_KIND = 'place', ORG_KIND = 'worg';
export interface Owners { people: Map<string, Rec>; places: Map<string, Rec>; orgs: Map<string, Rec>; n: number }
export function ownerIndex(recs: Iterable<Rec>, alias: Record<string, string> = {}): Owners {
  const o: Owners = { people: new Map(), places: new Map(), orgs: new Map(), n: 0 };
  for (const r of recs) {
    const m = r.kind === PERSON_KIND ? o.people : r.kind === PLACE_KIND ? o.places : r.kind === ORG_KIND ? o.orgs : null; if (!m) continue;
    const t = r.title.trim(); if (!t) continue; const key = m === o.orgs ? t : alias[t] || t, old = m.get(key);
    if (!old) m.set(key, r); else { const a = t === key, b = old.title.trim() === key; if (a !== b ? a : r.createdAt < old.createdAt) m.set(key, r); }
    o.n++;
  }
  return o;
}
// 이름 하나의 주인 기록. 장소 칸은 장소 기록, 사람 칸은 사람 기록이 먼저이고 없으면 제목이 같은 회사(기다리는 상대에 적은 회사 이름)
export function ownerOf(o: Owners, place: boolean, raw: string, alias: Record<string, string> = {}): Rec | undefined {
  const canon = alias[raw] || raw;
  return place ? o.places.get(canon) : o.people.get(canon) || o.orgs.get(raw) || o.orgs.get(canon);
}
// alias: 합친 이름(다른 이름에서 대표 이름으로). prefs.ts의 prefsOf가 고른 값을 넘긴다
export function nameIndex(recs: Rec[], kinds: Map<string, Kind>, alias: Record<string, string> = {}): NameIndex {
  const fields = nameFields(kinds), byKind = new Map<string, NameField[]>(); for (const f of fields) { let a = byKind.get(f.kind); if (!a) byKind.set(f.kind, a = []); a.push(f); }
  const people = new Map<string, Entity>(), places = new Map<string, Entity>();
  for (const r of recs) {
    if (r.deleted) continue; const fs = byKind.get(r.kind); if (!fs) continue;
    for (const f of fs) { const seen = new Set<string>(); for (const raw of vals(r.props[f.key])) {
      if (!nameOk(raw)) continue; const name = alias[raw] || raw, m = f.place ? places : people;
      let e = m.get(name); if (!e) m.set(name, e = { name, place: f.place, refs: [], alias: [] });
      if (!seen.has(name)) { seen.add(name); e.refs.push({ rec: r, key: f.key }); } // 한 칸에 같은 사람이 두 번(합친 이름 포함) 있어도 한 번만
      if (raw !== name && !e.alias.includes(raw)) e.alias.push(raw);
    } }
  }
  // 사람 기록과 장소 기록: 칸에 적힌 적이 없는 이름도 목록에 보이게 하고, 이름에 기록을 붙인다
  for (const r of recs) {
    if (r.deleted || (r.kind !== PERSON_KIND && r.kind !== PLACE_KIND)) continue;
    const t = r.title.trim(); if (!t || t.length > 40) continue;
    const place = r.kind === PLACE_KIND, m = place ? places : people, name = alias[t] || t;
    let e = m.get(name); if (!e) m.set(name, e = { name, place, refs: [], alias: [] });
    (e.recs ??= []).push(r); if (t !== name && !e.alias.includes(t)) e.alias.push(t);
  }
  for (const e of [...people.values(), ...places.values()]) if (e.recs) { e.recs.sort((a, b) => Number(b.title.trim() === e.name) - Number(a.title.trim() === e.name) || a.createdAt - b.createdAt); e.rec = e.recs[0]; }
  return { people, places, fields };
}
// 많이 나온 이름부터
export const entityList = (m: Map<string, Entity>): Entity[] => [...m.values()].sort((a, b) => b.refs.length - a.refs.length || a.name.localeCompare(b.name, 'ko'));
// 칸별로 묶은 기록(일기의 만난 사람, 회의록의 참석 따위). 칸 차례는 NAME_FIELDS를 따른다
export function entityGroups(e: Entity, fields: NameField[]): { field: NameField; recs: Rec[] }[] {
  const day = (r: Rec) => String(r.props.date || '');
  return fields.map(field => ({ field, recs: e.refs.filter(x => x.rec.kind === field.kind && x.key === field.key).map(x => x.rec).sort((a, b) => day(b).localeCompare(day(a)) || b.createdAt - a.createdAt) })).filter(g => g.recs.length);
}
// 같은 사람일 수 있는 이름: 한쪽이 다른 쪽을 품거나(민준, 김민준) 빈칸만 다른 것(김 이사, 김이사). 제안만 하고 합치는 것은 사용자가 고른다
export function similarNames(name: string, all: string[]): string[] {
  const bare = (s: string) => s.replace(/\s+/g, ''), b = bare(name);
  return all.filter(x => x !== name && (bare(x) === b || (bare(x).length >= 2 && b.length >= 2 && (bare(x).includes(b) || b.includes(bare(x)))))).sort((x, y) => Number(bare(y) === b) - Number(bare(x) === b) || Math.abs(x.length - name.length) - Math.abs(y.length - name.length) || x.localeCompare(y, 'ko'));
}
// 본문과 제목에 이름이 나오는 기록(사람의 화면에서 칸에 없던 언급을 모을 때). 낱말 가운데에서 시작하는 것(앞 글자가 한글, 영문, 숫자)은 뺀다
const NO_SCAN = new Set(['stress', 'ask', 'quiz', 'money', 'workout', 'food', 'shop', 'chore']);
const wordChar = (c: string) => /[0-9A-Za-z가-힣]/.test(c);
export function nameMentions(recs: Rec[], names: string[], skip: Set<string>): Rec[] {
  const ns = names.filter(n => n.length >= 2), out: Rec[] = []; if (!ns.length) return out;
  const hit = (s: string) => { for (const n of ns) { let i = s.indexOf(n); while (i >= 0) { if (!(i > 0 && wordChar(s[i - 1]))) return true; i = s.indexOf(n, i + 1); } } return false; };
  for (const r of recs) { if (r.deleted || skip.has(r.id) || NO_SCAN.has(r.kind) || ns.includes(r.title.trim())) continue; if (hit(r.title) || hit(r.body)) out.push(r); }
  const day = (r: Rec) => String(r.props.date || '');
  return out.sort((a, b) => day(b).localeCompare(day(a)) || b.createdAt - a.createdAt);
}
// 이름과 제목이 같은 기록(사람이나 회사의 메모). 사람의 화면 위에 보인다. 사람 기록과 장소 기록은 따로 보여 주므로 뺀다
export const sameNamed = (recs: Rec[], names: string[]): Rec[] => recs.filter(r => !r.deleted && !NO_SCAN.has(r.kind) && r.kind !== PERSON_KIND && r.kind !== PLACE_KIND && names.includes(r.title.trim())).sort((a, b) => a.createdAt - b.createdAt);
// 온톨로지 화면의 사람과 장소 선: 칸마다 이름이 하나라도 있는 기록의 수. 기록이 있는 이름은 관계 색인이 그 기록으로 잇므로 여기서 뺀다
export const PERSON = '@person', PLACE = '@place';
export function nameEdges(ix: NameIndex): KindEdge[] {
  const out = new Map<string, KindEdge>(), seen = new Set<string>();
  for (const e of [...ix.people.values(), ...ix.places.values()]) if (!e.rec) for (const x of e.refs) {
    const k = x.rec.kind + '.' + x.key; let g = out.get(k); if (!g) out.set(k, g = { type: 'n:' + k, from: x.rec.kind, to: e.place ? PLACE : PERSON, n: 0, src: [] });
    if (!seen.has(k + '|' + x.rec.id)) { seen.add(k + '|' + x.rec.id); g.src.push(x.rec.id); g.n++; }
  }
  return [...out.values()].sort((a, b) => b.n - a.n);
}

/* ---------- 여러 단계 따라가기 ----------
   한 기록에서 관계를 따라 N단계(최대 3) 안에 있는 기록을 경로와 함께 찾는다. 관계 색인의 선(relationsOf)에 더해, 기록이 없는 사람과 장소 이름도 점으로 거친다
   (회의록의 참석에 적힌 민준을 거쳐 담당이 민준인 할 일로). 이름에 사람 기록이나 장소 기록이 있으면 관계 색인이 이미 그 기록으로 잇으므로 이름 점은 만들지 않는다.
   1만 건에서도 느려지지 않게 방문 표시(한 점은 한 번만), 점 하나에서 펼칠 선의 수(fan), 찾을 점의 수(max)를 둔다. 클로드 요청과 속도 시험 기록은 거치지 않는다 */
export const NAME_NODE = '@'; // 이름 점의 id는 '@사람:민준', '@장소:제주' 모양이다
export const nameNode = (place: boolean, name: string) => `${NAME_NODE}${place ? '장소' : '사람'}:${name}`;
export const isNameNode = (id: string) => id.startsWith(NAME_NODE);
export const nameOfNode = (id: string): { place: boolean; name: string } => ({ place: id.startsWith(NAME_NODE + '장소:'), name: id.slice(id.indexOf(':') + 1) });
export interface Hop { id: string; type: string; dir: 'out' | 'in' }  // 앞 점에서 이 점(id)으로 온 선
export interface Reached { id: string; depth: number; path: Hop[] }   // path의 마지막이 이 점이다
export const REACH_MAX = 3;
const NO_HOP = new Set(['ask', 'stress']);
export function reach(ix: RelIndex, start: string, o: { depth?: number; names?: NameIndex; alias?: Record<string, string>; max?: number; fan?: number } = {}): Reached[] {
  const D = Math.max(1, Math.min(REACH_MAX, o.depth || 1)), max = o.max ?? 4000, fan = o.fan ?? 300, ni = o.names, alias = o.alias || {};
  const fields = ni ? fieldsByKind(ni.fields) : null, seen = new Map<string, Reached>(), out: Reached[] = [];
  if (!ix.byId.has(start) && !(isNameNode(start) && ni)) return out;
  seen.set(start, { id: start, depth: 0, path: [] });
  const next = (id: string): Hop[] => {
    const hops: Hop[] = [];
    if (isNameNode(id)) { // 이름 점: 그 이름이 적힌 기록들
      const { place, name } = nameOfNode(id), e = (place ? ni?.places : ni?.people)?.get(name);
      for (const x of e?.refs || []) { hops.push({ id: x.rec.id, type: 'n:' + x.rec.kind + '.' + x.key, dir: 'in' }); if (hops.length >= fan) break; }
      return hops;
    }
    const r = ix.byId.get(id); if (!r) return hops;
    for (const x of relationsOf(ix, id)) { hops.push({ id: x.id, type: x.type, dir: x.dir }); if (hops.length >= fan) return hops; }
    for (const f of fields?.get(r.kind) || []) for (const raw of vals(r.props[f.key])) {
      if (!nameOk(raw)) continue; const name = alias[raw] || raw, e = (f.place ? ni!.places : ni!.people).get(name);
      if (e && !e.rec) hops.push({ id: nameNode(f.place, name), type: 'n:' + r.kind + '.' + f.key, dir: 'out' });
    }
    return hops;
  };
  let front = [start];
  for (let d = 1; d <= D && front.length; d++) {
    const nf: string[] = [];
    for (const id of front) {
      const from = seen.get(id)!;
      for (const h of next(id)) {
        if (seen.has(h.id)) continue; const r = ix.byId.get(h.id); if (r && NO_HOP.has(r.kind)) continue;
        const x: Reached = { id: h.id, depth: d, path: [...from.path, h] }; seen.set(h.id, x); out.push(x); nf.push(h.id);
        if (out.length >= max) return out;
      }
    }
    front = nf;
  }
  return out;
}
// 선의 이름. 이름 칸의 선(n:종류.키)은 색인에 등록되지 않았을 수 있어 칸 이름을 찾아 쓴다
export function hopName(ix: RelIndex, type: string, kinds: Map<string, Kind>): string {
  const t = ix.types.get(type); if (t) return t.name;
  if (type.startsWith('n:')) { const [k, key] = type.slice(2).split('.'); return kinds.get(k)?.props.find(p => p.key === key)?.name || key; }
  return type;
}
// 경로를 사람이 읽는 글로: "11월 결산 ← 점검 회의(본문 연결) → 민준(참석)". 화살표 방향은 관계의 방향이다
export function pathText(ix: RelIndex, start: string, path: Hop[], kinds: Map<string, Kind>): string {
  const title = (id: string) => isNameNode(id) ? nameOfNode(id).name : ix.byId.get(id)?.title || '제목 없음';
  return [title(start), ...path.map(h => `${h.dir === 'out' ? '→' : '←'} ${title(h.id)}(${hopName(ix, h.type, kinds)})`)].join(' ');
}

/* ---------- 함께 나온 이름 ----------
   사람(장소) 하나를 고르면, 그 이름이 나온 기록(이름 칸에 적힌 기록과, 사람 기록이 있으면 그 기록을 가리키는 기록)에 함께 적힌 사람과 장소를 건수와 함께 센다.
   건수는 근거가 된 기록의 수이고 ids가 그 기록이다(사람과 장소 화면에서 누르면 열린다) */
export interface CoName { name: string; ids: string[] }
export function together(ni: NameIndex, ix: RelIndex | null, e: Entity, alias: Record<string, string> = {}, limit = 12): { people: CoName[]; places: CoName[] } {
  const ev = new Map<string, Rec>(); for (const x of e.refs) ev.set(x.rec.id, x.rec);
  if (ix) for (const own of e.recs || []) for (const x of relationsOf(ix, own.id)) { const r = ix.byId.get(x.id); if (r && x.dir === 'in' && !NO_HOP.has(r.kind)) ev.set(r.id, r); }
  const fields = fieldsByKind(ni.fields), people = new Map<string, Set<string>>(), places = new Map<string, Set<string>>();
  const put = (m: Map<string, Set<string>>, name: string, id: string) => { let s = m.get(name); if (!s) m.set(name, s = new Set()); s.add(id); };
  const self = (place: boolean, name: string) => place === e.place && name === e.name;
  for (const r of ev.values()) {
    for (const f of fields.get(r.kind) || []) for (const raw of vals(r.props[f.key])) { if (!nameOk(raw)) continue; const name = alias[raw] || raw; if (!self(f.place, name)) put(f.place ? places : people, name, r.id); }
    // 본문에서 언급(refs)처럼 칸이 아닌 관계로 이은 사람 기록과 장소 기록
    if (ix) for (const x of ix.out.get(r.id) || []) { const o = ix.byId.get(x[1]); if (!o || (o.kind !== PERSON_KIND && o.kind !== PLACE_KIND)) continue; const t = o.title.trim(), place = o.kind === PLACE_KIND, name = alias[t] || t; if (t && !self(place, name)) put(place ? places : people, name, r.id); }
  }
  const list = (m: Map<string, Set<string>>) => [...m].map(([name, s]) => ({ name, ids: [...s] })).sort((a, b) => b.ids.length - a.ids.length || a.name.localeCompare(b.name, 'ko')).slice(0, limit);
  return { people: list(people), places: list(places) };
}
