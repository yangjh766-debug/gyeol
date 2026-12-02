// 문서 온톨로지의 그림과 파일(2026-12-01). 파일 기록(docs.ts)을 문서, 주제, 사람, 조직, 이어진 다른 기록의 점과 선으로 바꾼다.
// 둘에 쓴다. 지도 보기(docMap: 파일 종류의 보기 「지도」. 자리 잡기는 메모의 연결 지도와 같은 zettel.ts의 layoutGraph)와,
// 파일로 내보내기(exportOntology: graph.json과 사람이 읽는 마크다운 요약. 다리가 결 폴더의 「온톨로지」 폴더에만 쓴다).
// 관계는 관계 색인(relations.ts)에서 꺼낸다. 화면과 서버가 함께 쓰고 docs.test.ts로 시험한다.
import { Kind, Rec } from './model';
import type { Graph, GNode } from './zettel';
import { RelIndex, relationsOf } from './relations';
import { autoOf, FILE_KIND, FLINKS, FREFS, isFile, pathOf, srcOf } from './docs';

const strs = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [];
const NO_NODE = new Set(['ask', 'stress']);
// 점의 종류(GNode.kind): 문서는 파일 종류의 id, 주제와 사람과 조직은 아래 이름, 다른 기록은 그 기록의 종류 id
export const N_TOPIC = '@topic', N_PERSON = '@person', N_ORG = '@org', N_DIR = '@dir';
export const topicNode = (t: string) => '#' + t, personNode = (n: string) => '@사람:' + n, orgNode = (n: string) => '@조직:' + n, dirNode = (d: string) => '/' + d;
export const DOC_MAP_MAX = 1200;   // 지도에 그리는 문서 수(최근에 고친 것부터)
export const TOPIC_MANY = 150;     // 주제가 이보다 많으면 문서가 둘 이상인 주제만 점으로 그린다

/* ---------- 지도 ---------- */
// topics, people, orgs, recs: 그 점을 그릴지(기본은 모두 그린다). dirs: 폴더도 점으로 그려 문서를 폴더에, 폴더를 위 폴더에 잇는다(기본은 그리지 않는다. 주제가 붙기 전에도 지도가 묶여 보이게 할 때 켠다). dir: 이 폴더(와 그 아래)의 문서만. max: 문서 수 한도
export interface DocMapOpts { topics?: boolean; people?: boolean; orgs?: boolean; recs?: boolean; dirs?: boolean; dir?: string; max?: number }
// total: 조건에 맞는 문서 수, shown: 그린 문서 수(한도를 넘으면 최근에 고친 것부터)
export interface DocMap { g: Graph; total: number; shown: number }
export function docMap(files: Rec[], ix: RelIndex | null, o: DocMapOpts = {}): DocMap {
  const max = o.max ?? DOC_MAP_MAX, want = (r: Rec) => isFile(r) && !r.deleted && (!o.dir || r.props.dir === o.dir || String(r.props.dir || '').startsWith(o.dir + '/'));
  const all = files.filter(want), docs = all.length > max ? [...all].sort((a, b) => (srcOf(b)?.mt || b.updatedAt) - (srcOf(a)?.mt || a.updatedAt)).slice(0, max) : all, shown = new Set(docs.map(r => r.id));
  const nodes: GNode[] = [], at = new Map<string, number>(), edges: [number, number][] = [], seen = new Set<string>();
  const node = (id: string, title: string, kind: string, tags: string[]): number => { let i = at.get(id); if (i == null) { i = nodes.length; at.set(id, i); nodes.push({ id, title, kind, tag: tags[0] || '', tags, deg: 0 }); } return i; };
  const edge = (a: number, b: number) => { if (a === b) return; const k = a < b ? a + '|' + b : b + '|' + a; if (seen.has(k)) return; seen.add(k); edges.push([a, b]); nodes[a].deg++; nodes[b].deg++; };
  // 주제가 아주 많으면 문서 하나에만 붙은 주제는 점으로 그리지 않는다(문서의 색으로는 남는다)
  const tc = new Map<string, number>(); for (const r of docs) for (const t of strs(r.props.tags)) tc.set(t, (tc.get(t) || 0) + 1);
  const minT = tc.size > TOPIC_MANY ? 2 : 1;
  for (const r of docs) node(r.id, r.title || '제목 없음', FILE_KIND, strs(r.props.tags).filter(t => t !== '클로드'));
  for (const r of docs) {
    const a = at.get(r.id)!, people = strs(r.props.people);
    if (o.topics !== false) for (const t of strs(r.props.tags)) if (t !== '클로드' && (tc.get(t) || 0) >= minT) edge(a, node(topicNode(t), t, N_TOPIC, [t]));
    if (o.people !== false) for (const n of people) edge(a, node(personNode(n), n, N_PERSON, []));
    if (o.orgs !== false) for (const n of strs(r.props.orgs)) edge(a, node(orgNode(n), n, N_ORG, []));
    if (o.dirs && typeof r.props.dir === 'string' && r.props.dir) { const segs = r.props.dir.split('/'); let prev = -1; for (let i = 1; i <= segs.length; i++) { const d = segs.slice(0, i).join('/'), x = node(dirNode(d), segs[i - 1], N_DIR, []); if (prev >= 0) edge(prev, x); prev = x; } edge(a, prev); }
    // 문서끼리의 연결과 다른 기록: 관계 색인이 있으면 거기서(본문 연결로 이 문서를 가리키는 메모도 잡힌다), 없으면 숨은 값에서
    const rels: { id: string; name?: boolean }[] = ix ? relationsOf(ix, r.id).map(x => ({ id: x.id, name: x.type.startsWith('n:') })) : [...strs(r.props[FLINKS]), ...strs(r.props[FREFS])].map(id => ({ id }));
    for (const x of rels) {
      if (shown.has(x.id)) { edge(a, at.get(x.id)!); continue; }
      const other = ix?.byId.get(x.id); if (!other || isFile(other) || NO_NODE.has(other.kind) || o.recs === false) continue;
      if (x.name && o.people !== false && people.includes(other.title.trim())) continue; // 사람 이름의 점이 이미 있다
      edge(a, node(other.id, other.title || '제목 없음', other.kind, strs(other.props.tags).filter(t => t !== '클로드')));
    }
  }
  return { g: { nodes, edges }, total: all.length, shown: docs.length };
}
// 지도에 보이는 폴더(문서 수가 많은 순). 설정에 넣은 폴더의 이름과 그 바로 아래 폴더까지만 고르게 한다
export function mapDirs(files: Rec[]): [string, number][] {
  const c = new Map<string, number>();
  for (const r of files) { if (!isFile(r) || r.deleted) continue; const d = String(r.props.dir || ''); if (!d) continue; const segs = d.split('/'); for (let i = 1; i <= Math.min(2, segs.length); i++) { const k = segs.slice(0, i).join('/'); c.set(k, (c.get(k) || 0) + 1); } }
  return [...c].sort((a, b) => a[0].localeCompare(b[0], 'ko'));
}

/* ---------- 파일로 내보내기 ----------
   graph.json: 점(nodes)과 선(links). 점의 type은 문서, 주제, 사람, 조직, 기록. 선의 relation은 관계의 이름이고 evidence는 근거가 규칙인지 클로드인지 사용자인지다.
   온톨로지 요약.md: 주제별 문서, 많이 이어진 문서, 이어지지 않은 문서, 사람과 조직. 파일을 고쳐도 앱에 되돌아오지 않는다(한 방향) */
export interface OntologyOut { json: string; md: string; nodes: number; links: number; docs: number }
const EV = { rule: '규칙', claude: '클로드', user: '사용자' } as const;
const STAGE = ['이름만', '규칙', '클로드'];
export function exportOntology(recs: Rec[], kinds: Map<string, Kind>, ix: RelIndex, now: number): OntologyOut {
  const docs = recs.filter(r => isFile(r) && !r.deleted).sort((a, b) => String(a.props.dir || '').localeCompare(String(b.props.dir || ''), 'ko') || a.title.localeCompare(b.title, 'ko')), ids = new Set(docs.map(r => r.id));
  const nodes: Record<string, any>[] = [], links: Record<string, any>[] = [], have = new Set<string>(), deg = new Map<string, number>(), lk = new Set<string>();
  const node = (n: Record<string, any>) => { if (!have.has(n.id)) { have.add(n.id); nodes.push(n); } };
  const link = (source: string, target: string, relation: string, evidence: string) => { const k = source + '|' + target + '|' + relation; if (source === target || lk.has(k)) return; lk.add(k); links.push({ source, target, relation, evidence }); deg.set(source, (deg.get(source) || 0) + 1); deg.set(target, (deg.get(target) || 0) + 1); };
  const roots = [...new Set(docs.map(r => srcOf(r)?.root).filter((x): x is string => !!x))];
  for (const r of docs) { const s = srcOf(r);
    node({ id: r.id, type: '문서', label: r.title, 폴더: r.props.dir || '', 형식: r.props.form || '', ...(r.props.type ? { 유형: r.props.type } : {}), ...(r.props.gist ? { 요약: r.props.gist } : {}), 고친날: r.props.date || '', 읽은단계: STAGE[s?.st ?? 0], ...(s ? { 경로: pathOf(s) } : {}), ...(s?.gone ? { 파일없음: true } : {}), ...(s?.redo ? { 다시읽을것: true } : {}) }); }
  const byTopic = new Map<string, Rec[]>(), byName = new Map<string, { org: boolean; docs: Rec[] }>(), lone: Rec[] = [];
  for (const r of docs) {
    const a = autoOf(r), tags = strs(r.props.tags).filter(t => t !== '클로드'), people = strs(r.props.people), orgs = strs(r.props.orgs); let n = tags.length + people.length + orgs.length;
    const ev = (v: string, c?: string[], ru?: string[]) => c?.includes(v) ? EV.claude : ru?.includes(v) ? EV.rule : EV.user;
    for (const t of tags) { node({ id: topicNode(t), type: '주제', label: t }); link(r.id, topicNode(t), '주제', ev(t, a.tc, a.tr)); let l = byTopic.get(t); if (!l) byTopic.set(t, l = []); l.push(r); }
    for (const p of people) { node({ id: personNode(p), type: '사람', label: p }); link(r.id, personNode(p), '사람', ev(p, a.pc, a.pr)); let e = byName.get(personNode(p)); if (!e) byName.set(personNode(p), e = { org: false, docs: [] }); e.docs.push(r); }
    for (const g of orgs) { node({ id: orgNode(g), type: '조직', label: g }); link(r.id, orgNode(g), '조직', ev(g, a.oc)); let e = byName.get(orgNode(g)); if (!e) byName.set(orgNode(g), e = { org: true, docs: [] }); e.docs.push(r); }
    for (const x of relationsOf(ix, r.id)) {
      const o = ix.byId.get(x.id), t = ix.types.get(x.type); if (!o || NO_NODE.has(o.kind) || (isFile(o) && !ids.has(o.id))) continue; n++;
      // 사람 칸의 이름과 제목이 같은 사람 기록: 사람 점에 그 기록을 적어 두고 선은 따로 긋지 않는다
      if (x.type.startsWith('n:') && people.includes(o.title.trim())) { const pn = nodes.find(q => q.id === personNode(o.title.trim())); if (pn) pn.기록 = o.id; continue; }
      if (!isFile(o)) node({ id: o.id, type: '기록', label: o.title || '제목 없음', 종류: kinds.get(o.kind)?.name || o.kind });
      const rule = x.type === 'h:' + FLINKS || x.type === 'h:' + FREFS, name = t?.name || (x.type.startsWith('n:') ? '이름' : '관계');
      if (x.dir === 'out') link(r.id, o.id, name, rule ? EV.rule : EV.user); else link(o.id, r.id, name, isFile(o) && rule ? EV.rule : EV.user);
    }
    if (!n) lone.push(r);
  }
  const json = JSON.stringify({ 앱: '결', 만든때: new Date(now).toISOString(), 설명: '결 앱의 문서 온톨로지입니다. 점은 문서, 주제, 사람, 조직, 문서와 연결된 기록을 나타내고 선은 관계를 나타냅니다. evidence는 선의 근거(규칙, 클로드, 사용자)를 나타냅니다. 이 파일을 수정해도 앱에는 반영되지 않습니다.', 폴더: roots, nodes, links }, null, 1);
  // 사람이 읽는 요약
  const n = (x: number) => x.toLocaleString('ko-KR'), where = (r: Rec) => `${r.title} (${r.props.dir || ''})`, day = new Date(now + 9 * 3600000).toISOString().slice(0, 16).replace('T', ' ');
  const topics = [...byTopic].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko')), top = [...docs].filter(r => (deg.get(r.id) || 0) > 0).sort((a, b) => (deg.get(b.id) || 0) - (deg.get(a.id) || 0) || a.title.localeCompare(b.title, 'ko')).slice(0, 30);
  const names = [...byName].sort((a, b) => b[1].docs.length - a[1].docs.length).slice(0, 80), read = docs.filter(r => (srcOf(r)?.st ?? 0) >= 1).length, claude = docs.filter(r => srcOf(r)?.st === 2).length;
  const md = [`# 문서 온톨로지 요약`, '', `생성일: ${day}`, '', `- 문서 ${n(docs.length)}건(글자를 읽은 문서 ${n(read)}건, 클로드가 읽은 문서 ${n(claude)}건)`, `- 주제 ${n(byTopic.size)}개, 사람과 조직 ${n(byName.size)}개, 관계 ${n(links.length)}개`, `- 결 앱에서 만든 파일입니다. 여기서 수정해도 앱에는 반영되지 않습니다. 같은 폴더의 graph.json에 모든 점과 선이 들어 있습니다.`, '',
    `## 주제별 문서`, '', ...(topics.length ? topics.slice(0, 80).flatMap(([t, l]) => [`### ${t} (${n(l.length)}건)`, '', ...l.slice(0, 30).map(r => `- ${where(r)}${r.props.gist ? ': ' + r.props.gist : ''}`), ...(l.length > 30 ? [`- 그 밖에 ${n(l.length - 30)}건`] : []), '']) : ['아직 주제가 지정된 문서가 없습니다. 설정에서 클로드가 문서를 읽도록 설정하면 주제가 지정됩니다.', '']),
    ...(topics.length > 80 ? [`그 밖의 주제 ${n(topics.length - 80)}개는 graph.json에 있습니다.`, ''] : []),
    `## 연결이 많은 문서`, '', ...(top.length ? top.map(r => `- ${where(r)}: 관계 ${n(deg.get(r.id) || 0)}개`) : ['아직 연결된 문서가 없습니다.']), '',
    `## 사람과 조직`, '', ...(names.length ? names.map(([id, e]) => `- ${id.slice(id.indexOf(':') + 1)}(${e.org ? '조직' : '사람'}): 문서 ${n(e.docs.length)}건`) : ['아직 사람이나 조직이 지정된 문서가 없습니다.']), '',
    `## 연결되지 않은 문서`, '', ...(lone.length ? [`주제도 사람도 다른 문서와의 연결도 없는 문서 ${n(lone.length)}건입니다.`, '', ...lone.slice(0, 200).map(r => `- ${where(r)}`), ...(lone.length > 200 ? [`- 그 밖에 ${n(lone.length - 200)}건`] : [])] : ['모든 문서가 연결되어 있습니다.']), ''].join('\n');
  return { json, md, nodes: nodes.length, links: links.length, docs: docs.length };
}
