// 실체 지도(2026-12-03, 사용자 지적: 온톨로지 화면이 기록의 종류끼리 이어진 건수만 보여 주어 뜻이 읽히지 않는다. 다시 생각해 보자).
// 점은 기록의 종류가 아니고 실제로 있는 것이다: 사람, 조직, 일(프로젝트와 다른 것과 이어진 할 일, 업무), 장소, 자료(클로드와 일하며 만들거나 고친 파일).
// 선은 "같은 기록에 함께 나왔다"로 긋고(그 기록이 근거다), 굵기 대신 함께 나온 기록 수를 센다. 점마다 얽힌 기록의 목록이 있어 "이 사람과 무엇을 했나", "이 일에 누가 얽혀 있나"에 답한다.
// 여기에는 계산만 둔다. 화면은 WorldViews.tsx(온톨로지 화면의 「실체」 보기), 그리는 틀은 메모의 연결 지도와 같은 layoutGraph를 쓴다.
import type { Kind, Rec } from './model';
import type { NameIndex } from './relations';
import type { Graph } from './zettel';

export type EntType = 'person' | 'org' | 'work' | 'place' | 'file';
export const ENT_TYPES: EntType[] = ['person', 'org', 'work', 'place', 'file'];
export const ENT_NAME: Record<EntType, string> = { person: '사람', org: '조직', work: '일', place: '장소', file: '자료' };
export const ENT_HUE: Record<EntType, number> = { person: 262, org: 22, work: 190, place: 140, file: 48 };
// own: 이 실체가 곧 기록이면 그 기록의 id(사람 기록, 회사, 프로젝트, 할 일, 업무). recs: 이 실체가 나온 기록의 id(근거)
export interface Ent { id: string; type: EntType; name: string; recs: string[]; own?: string; kind?: string }
export interface WLink { a: number; b: number; n: number }
export interface World { ents: Ent[]; links: WLink[]; shown: number; total: number }
export const WORLD_MAX = 160;   // 지도에 그리는 점의 수(얽힌 기록이 많은 것부터)
const PER_REC = 14;             // 기록 하나에서 서로 잇는 실체의 수(넘으면 앞의 것만. 참석자가 아주 많은 회의가 선을 뒤덮지 않게)
// 실체를 뽑지 않는 종류: 클로드 요청, 속도 시험, 파일(문서 지도가 따로 있다), 수신함, 핵심 3가지(고른 일이 따로 실체다), 하루 한 문제
const NO_WORLD = new Set(['ask', 'stress', 'file', 'inbox', 'focus', 'quiz']);
const TASKS = new Set(['todo', 'wtask']);
const key = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
const base = (p: string): string => { const t = p.replace(/\/+$/, ''), i = t.lastIndexOf('/'); return (i >= 0 ? t.slice(i + 1) : t) || t; };

export function worldOf(recs: Rec[], kinds: Map<string, Kind>, ni: NameIndex, o: { types?: Set<EntType>; max?: number } = {}): World {
  const ents = new Map<string, Ent>(), byRec = new Map<string, string[]>(), byId = new Map<string, Rec>();
  const live = recs.filter(r => { const k = kinds.get(r.kind); return !r.deleted && !!k && !k.sub && !NO_WORLD.has(r.kind); });
  for (const r of live) byId.set(r.id, r);
  const add = (id: string, type: EntType, name: string, rec: string, more: Partial<Ent> = {}) => {
    if (!name.trim() || !byId.has(rec)) return; let e = ents.get(id); if (!e) ents.set(id, e = { id, type, name: name.trim(), recs: [], ...more }); else if (more.own && !e.own) Object.assign(e, more);
    if (!e.recs.includes(rec)) e.recs.push(rec); let l = byRec.get(rec); if (!l) byRec.set(rec, l = []); if (!l.includes(id)) l.push(id);
  };
  const projByTitle = new Map<string, Rec>(), orgByTitle = new Map<string, Rec>();
  for (const r of live) { if (r.kind === 'wproject' && r.title) projByTitle.set(key(r.title), r); else if (r.kind === 'worg' && r.title) orgByTitle.set(key(r.title), r); }
  const proj = (title: string, rec: string) => { const p = projByTitle.get(key(title)); add(p ? 'w:' + p.id : 'w:t:' + key(title), 'work', p ? p.title : title, rec, p ? { own: p.id, kind: 'wproject' } : {}); };
  const org = (name: string, rec: string) => { const g = orgByTitle.get(key(name)); add('o:' + key(name), 'org', g ? g.title : name, rec, g ? { own: g.id, kind: 'worg' } : {}); };
  // 조직으로 아는 이름: 회사 기록의 제목과 조직 칸에 적힌 이름. 사람 칸(담당, 기다리는 상대)에 회사 이름을 적은 것은 사람이 아닌 조직의 점으로 모은다
  const orgNames = new Set(orgByTitle.keys()); for (const r of live) if (Array.isArray(r.props.orgs)) for (const x of r.props.orgs) if (typeof x === 'string' && x.trim()) orgNames.add(key(x));
  // 사람과 장소: 이름 칸의 글자를 모은 색인에서(합친 이름을 따른다)
  for (const e of ni.people.values()) for (const ref of e.refs) { if (orgNames.has(key(e.name))) org(e.name, ref.rec.id); else add('p:' + e.name, 'person', e.name, ref.rec.id, e.rec ? { own: e.rec.id, kind: e.rec.kind } : {}); }
  for (const e of ni.places.values()) for (const ref of e.refs) add('l:' + e.name, 'place', e.name, ref.rec.id, e.rec ? { own: e.rec.id, kind: e.rec.kind } : {});
  for (const r of live) {
    const k = kinds.get(r.kind)!;
    if (r.kind === 'wproject' && r.title) add('w:' + r.id, 'work', r.title, r.id, { own: r.id, kind: r.kind });
    if (r.kind === 'worg' && r.title) org(r.title, r.id);
    if (TASKS.has(r.kind) && r.title) add('w:' + r.id, 'work', r.title, r.id, { own: r.id, kind: r.kind });
    // 다른 종류의 제목을 값으로 쓰는 칸: 프로젝트와 회사
    for (const p of k.props) { const v = r.props[p.key]; if (typeof v !== 'string' || !v.trim()) continue; if (p.from === 'wproject') proj(v, r.id); else if (p.from === 'worg') org(v, r.id); }
    if (Array.isArray(r.props.orgs)) for (const x of r.props.orgs) if (typeof x === 'string') org(x, r.id);
    if (r.kind === 'worklog') {
      for (const id of Array.isArray(r.props.wtasks) ? r.props.wtasks : []) { const t = byId.get(id); if (t && t.title) add('w:' + t.id, 'work', t.title, r.id, { own: t.id, kind: t.kind }); }
      const fs: { p: string; r?: string }[] = Array.isArray(r.props.wfiles) ? r.props.wfiles.filter((f: any) => f && typeof f.p === 'string') : [], made = fs.filter(f => f.r === '만듦' || f.r === '고침');
      for (const f of (made.length ? made : fs).slice(0, 12)) add('f:' + f.p, 'file', base(f.p), r.id);
    }
  }
  // 선: 같은 기록에 함께 나온 실체끼리
  const pair = new Map<string, number>();
  for (const ids of byRec.values()) { const l = ids.slice(0, PER_REC); for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const kk = l[i] < l[j] ? l[i] + '\n' + l[j] : l[j] + '\n' + l[i]; pair.set(kk, (pair.get(kk) || 0) + 1); } }
  const deg = new Map<string, number>(); for (const [kk, n] of pair) for (const id of kk.split('\n')) deg.set(id, (deg.get(id) || 0) + n);
  // 다른 것과 이어지지 않은 점은 얽힌 기록이 둘 이상일 때만 그린다(혼자 한 번 나온 이름과 장소가 지도를 흩뜨리지 않게).
  // 할 일과 업무, 기록이 없는 프로젝트 이름은 다른 것과 이어졌을 때만 점이 된다(이어지지 않은 할 일 수백 개가 지도를 덮지 않게)
  const alone = (e: Ent) => !deg.get(e.id) && (e.recs.length < 2 || e.type === 'work' && (!e.own || TASKS.has(e.kind || '')));
  let list = [...ents.values()].filter(e => (!o.types || o.types.has(e.type)) && !alone(e));
  const total = list.length; list.sort((x, y) => (deg.get(y.id) || 0) + y.recs.length - (deg.get(x.id) || 0) - x.recs.length || x.name.localeCompare(y.name, 'ko')); list = list.slice(0, o.max ?? WORLD_MAX);
  const at = new Map(list.map((e, i) => [e.id, i])), links: WLink[] = [];
  for (const [kk, n] of pair) { const [x, y] = kk.split('\n'), a = at.get(x), b = at.get(y); if (a != null && b != null) links.push({ a, b, n }); }
  return { ents: list, links, shown: list.length, total };
}
export const worldGraph = (w: World): Graph => { const deg = w.ents.map(() => 0); for (const l of w.links) { deg[l.a] += l.n; deg[l.b] += l.n; } return { nodes: w.ents.map((e, i) => ({ id: e.id, title: e.name, kind: e.type, tag: '', tags: [], deg: deg[i] })), edges: w.links.map(l => [l.a, l.b] as [number, number]) }; };

// 점 하나의 모습: 함께 나온 것(많이 나온 순)과 얽힌 기록(최근 것부터)
export interface EntView { ent: Ent; near: { i: number; ent: Ent; n: number }[]; recs: Rec[] }
export function entView(w: World, i: number, byId: (id: string) => Rec | undefined): EntView | null {
  const ent = w.ents[i]; if (!ent) return null;
  const near = w.links.filter(l => l.a === i || l.b === i).map(l => { const j = l.a === i ? l.b : l.a; return { i: j, ent: w.ents[j], n: l.n }; }).sort((x, y) => y.n - x.n || x.ent.name.localeCompare(y.ent.name, 'ko'));
  const day = (r: Rec) => String(r.props.date || '') || new Date(r.createdAt + 9 * 3600000).toISOString().slice(0, 10);
  const recs = ent.recs.map(byId).filter((r): r is Rec => !!r && !r.deleted).sort((x, y) => day(y).localeCompare(day(x)) || y.updatedAt - x.updatedAt);
  return { ent, near, recs };
}
