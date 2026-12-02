// 제텔카스텐: 메모의 단계, [[제목]] 연결의 색인과 연결 지도, 연결 안 된 언급 찾기, 제목을 바꿀 때 따라 바꿀 연결, 구조 메모와 문헌 메모의 초안, 정리할 메모와 고아 메모.
// 연결 지도는 연결된 기록을 종류와 관계없이 보여 주고(mapKeep), 스크랩과 자료실은 출처로 다뤄 메모로 옮겼는지를 센다(movedSet, sourceStats).
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 화면은 ZettelViews.tsx가 그리고, 서버는 클로드에게 보낼 지시문(noteLinkJob, noteRefineJob)을 함께 쓴다.
import { Kind, linkTitles, Rec, STAGES } from './model';

export const STAGE_NAME: Record<string, string> = { 임시: '임시 메모', 문헌: '문헌 메모', 영구: '영구 메모', 구조: '구조 메모' };
// 단계가 비어 있는 메모(단계가 생기기 전에 쓴 것)는 임시 메모로 본다
export const stageOf = (r: Rec): string => STAGES.includes(r.props.stage) ? r.props.stage : '임시';
const dayOf = (r: Rec): string => typeof r.props.date === 'string' && r.props.date ? r.props.date : new Date(r.createdAt + 9 * 3600 * 1000).toISOString().slice(0, 10);
// 보관(PARA)으로 옮긴 기록은 정리할 메모, 고아 메모, 옮기지 않은 출처에서 뺀다
const archived = (r: Rec): boolean => r.props.para === '보관';
const gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/* ---------- 연결 색인 ---------- */
// 기록 객체는 고칠 때마다 새로 만들어지므로, 객체를 열쇠로 본문의 연결을 한 번만 뽑아 둔다
const NONE: string[] = [], linkCache = new WeakMap<Rec, string[]>();
export function linksOf(r: Rec): string[] {
  let l = linkCache.get(r); if (l) return l;
  l = r.body.includes('[[') ? linkTitles(r.body) : NONE; linkCache.set(r, l); return l;
}
// out: 이 기록이 연결한 기록의 id, back: 이 기록을 연결한 기록의 id. 제목이 같은 기록이 여럿이면 먼저 만든 것을 가리킨다
export interface LinkIndex { byTitle: Map<string, Rec>; byId: Map<string, Rec>; out: Map<string, string[]>; back: Map<string, string[]> }
export function linkIndex(recs: Rec[]): LinkIndex {
  const byTitle = new Map<string, Rec>(), byId = new Map<string, Rec>(), out = new Map<string, string[]>(), back = new Map<string, string[]>();
  for (const r of recs) { if (r.deleted || r.kind === 'stress') continue; byId.set(r.id, r); if (r.title && !byTitle.has(r.title)) byTitle.set(r.title, r); }
  for (const r of byId.values()) {
    const ts = linksOf(r); if (!ts.length) continue;
    const ids: string[] = [];
    for (const t of ts) { const to = byTitle.get(t); if (!to || to.id === r.id || ids.includes(to.id)) continue; ids.push(to.id); let b = back.get(to.id); if (!b) back.set(to.id, b = []); b.push(r.id); }
    if (ids.length) out.set(r.id, ids);
  }
  return { byTitle, byId, out, back };
}
export const degreeOf = (ix: LinkIndex, id: string): number => (ix.out.get(id)?.length || 0) + (ix.back.get(id)?.length || 0);

/* ---------- 연결 지도 ---------- */
export interface GNode { id: string; title: string; kind: string; tag: string; tags: string[]; deg: number; stage?: string }
export interface Graph { nodes: GNode[]; edges: [number, number][] }
const tagsOf = (r: Rec): string[] => ((r.props.tags || []) as string[]).filter(t => t !== '클로드');
const firstTag = (r: Rec): string => tagsOf(r)[0] || '';
// 점: 연결이 하나라도 있는 기록과 메모(메모는 연결이 없어도 보인다). keep으로 바꿀 수 있다(필터로 좁힌 메모만 볼 때). 선: [[제목]] 연결. deg는 지도 안에서의 연결 수
export function buildGraph(ix: LinkIndex, keep: (r: Rec, deg: number) => boolean = (r, deg) => deg > 0 || r.kind === 'note'): Graph {
  const nodes: GNode[] = [], at = new Map<string, number>(), edges: [number, number][] = [];
  for (const r of ix.byId.values()) { if (!keep(r, degreeOf(ix, r.id))) continue; const tags = tagsOf(r); at.set(r.id, nodes.length); nodes.push({ id: r.id, title: r.title || '제목 없음', kind: r.kind, tag: tags[0] || '', tags, deg: 0, ...(r.kind === 'note' ? { stage: stageOf(r) } : {}) }); }
  for (const [from, tos] of ix.out) { const a = at.get(from); if (a == null) continue; for (const to of tos) { const b = at.get(to); if (b != null) { edges.push([a, b]); nodes[a].deg++; nodes[b].deg++; } } }
  return { nodes, edges };
}
// 지도에 남길 기록을 정한다. 연결된 기록은 종류와 관계없이 모두 남긴다.
// home: 지도를 연 종류(메모, 스크랩, 자료실). 그 종류의 기록은 연결이 없어도 점이 되고, list를 주면 그 안의 것만 남긴다(필터로 좁힌 화면)
// seeds: 태그나 검색 결과에서 열었을 때의 기록들. 그 기록과 바로 연결된 기록만 남긴다
export interface MapScope { home?: string; list?: Set<string>; seeds?: Set<string> }
export function mapKeep(ix: LinkIndex, s: MapScope = {}): (r: Rec, deg: number) => boolean {
  if (s.seeds) { const near = new Set(s.seeds); for (const id of s.seeds) { for (const x of ix.out.get(id) || []) near.add(x); for (const x of ix.back.get(id) || []) near.add(x); } return r => near.has(r.id); }
  return (r, deg) => r.kind === s.home ? !s.list || s.list.has(r.id) : deg > 0;
}
// 지도에 보이는 종류와 점의 수(많은 순). 위쪽의 종류 고르기가 쓴다
export function kindCounts(g: Graph): [string, number][] { const c = new Map<string, number>(); for (const n of g.nodes) c.set(n.kind, (c.get(n.kind) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]); }
// 고른 점만 남긴 지도. 남은 점끼리의 선만 두고 연결 수를 다시 센다
export function subGraph(g: Graph, keep: (n: GNode) => boolean): Graph {
  const at = new Map<number, number>(), nodes: GNode[] = [], edges: [number, number][] = [];
  g.nodes.forEach((n, i) => { if (keep(n)) { at.set(i, nodes.length); nodes.push({ ...n, deg: 0 }); } });
  for (const [a, b] of g.edges) { const x = at.get(a), y = at.get(b); if (x != null && y != null) { edges.push([x, y]); nodes[x].deg++; nodes[y].deg++; } }
  return { nodes, edges };
}
// 지도의 필터: 단계(메모만 남는다), 태그, PARA('-'는 정하지 않은 지식 기록), 연결 수(없는 것만, MANY개 이상), 기간(날짜 속성, 없으면 만든 날), 준비된 보기(ids: 지식 표의 보기에 든 기록)
export interface MapFilter { stage?: string; tag?: string; para?: string; deg?: 'none' | 'many'; range?: [string, string]; ids?: Set<string> }
export const MANY = 3;
const KNOW4 = ['note', 'clip', 'artifact', 'book'];
export function mapPass(n: GNode, r: Rec | undefined, f: MapFilter): boolean {
  if (f.ids && !f.ids.has(n.id)) return false;
  if (f.stage && n.stage !== f.stage) return false;
  if (f.tag && !n.tags.includes(f.tag)) return false;
  if (f.para) { const v = typeof r?.props.para === 'string' ? r.props.para : ''; if (f.para === '-' ? v || !KNOW4.includes(n.kind) : v !== f.para) return false; }
  if (f.deg === 'none' && n.deg > 0) return false;
  if (f.deg === 'many' && n.deg < MANY) return false;
  if (f.range) { if (!r) return false; const d = dayOf(r); if (d < f.range[0] || d > f.range[1]) return false; }
  return true;
}
// 점 하나에서 depth 걸음 안에 있는 점들(지도에서 점을 눌렀을 때 또렷하게 남길 점)
export function nearSet(g: Graph, i: number, depth: number): Set<number> {
  const adj: number[][] = g.nodes.map(() => []); for (const [a, b] of g.edges) { adj[a].push(b); adj[b].push(a); }
  const seen = new Set<number>(i >= 0 && i < g.nodes.length ? [i] : []); let edge = [...seen];
  for (let d = 0; d < depth && edge.length; d++) { const next: number[] = []; for (const x of edge) for (const y of adj[x]) if (!seen.has(y)) { seen.add(y); next.push(y); } edge = next; }
  return seen;
}
// 점의 자리를 잡는다. 서로 밀어내고(가까운 점끼리만, 칸으로 나눠 찾는다) 연결된 점끼리 당기고 가운데로 모으는 일을 정해진 횟수만큼 되풀이한다.
// 같은 지도는 언제나 같은 모양이 나오게 처음 자리를 번호로 정한다. 수백 점은 수십 밀리초, 2천 점도 1초 안에 끝난다
export interface Layout { x: Float32Array; y: Float32Array; minX: number; minY: number; maxX: number; maxY: number }
export function layoutGraph(g: Graph, iters?: number): Layout {
  const n = g.nodes.length, x = new Float32Array(n), y = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
  const GA = Math.PI * (3 - Math.sqrt(5)), GAP = 46;
  for (let i = 0; i < n; i++) { const r = GAP * Math.sqrt(i + 0.5), a = i * GA; x[i] = r * Math.cos(a); y[i] = r * Math.sin(a); }
  const steps = iters ?? (n <= 300 ? 240 : n <= 1000 ? 140 : 70), R = 150, R2 = R * R, LEN = 64, cells = new Map<number, number[]>(), key = (cx: number, cy: number) => (cx + 4096) * 8192 + (cy + 4096);
  for (let s = 0; s < steps && n > 1; s++) {
    const cool = 1 - s / steps, k = 0.9 * cool + 0.1;
    cells.clear();
    for (let i = 0; i < n; i++) { const c = key(Math.floor(x[i] / R), Math.floor(y[i] / R)); let a = cells.get(c); if (!a) cells.set(c, a = []); a.push(i); }
    for (let i = 0; i < n; i++) {
      const cx = Math.floor(x[i] / R), cy = Math.floor(y[i] / R); let fx = 0, fy = 0;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const a = cells.get(key(cx + dx, cy + dy)); if (!a) continue;
        for (let m = 0; m < a.length; m++) { const j = a[m]; if (j === i) continue; let ex = x[i] - x[j], ey = y[i] - y[j], d2 = ex * ex + ey * ey; if (d2 >= R2) continue; if (d2 < 0.01) { ex = ((i * 7 + j * 13) % 11) - 5 || 1; ey = ((i * 3 + j * 5) % 7) - 3 || 1; d2 = ex * ex + ey * ey; } const f = 900 / d2 * (1 - d2 / R2); fx += ex * f; fy += ey * f; }
      }
      // 가운데로 모으는 힘: 연결이 없는 점은 약하게 당겨 바깥에 둘러서게 한다
      const pull = g.nodes[i].deg ? 0.012 : 0.006; vx[i] = (vx[i] + fx - x[i] * pull) * 0.82; vy[i] = (vy[i] + fy - y[i] * pull) * 0.82;
    }
    for (let e = 0; e < g.edges.length; e++) { const a = g.edges[e][0], b = g.edges[e][1], ex = x[b] - x[a], ey = y[b] - y[a], d = Math.sqrt(ex * ex + ey * ey) || 1, f = (d - LEN) / d * 0.06; vx[a] += ex * f; vy[a] += ey * f; vx[b] -= ex * f; vy[b] -= ey * f; }
    for (let i = 0; i < n; i++) { const sp = Math.sqrt(vx[i] * vx[i] + vy[i] * vy[i]), lim = 30 * k + 2, c = sp > lim ? lim / sp : 1; x[i] += vx[i] * c * k; y[i] += vy[i] * c * k; }
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < n; i++) { if (x[i] < minX) minX = x[i]; if (x[i] > maxX) maxX = x[i]; if (y[i] < minY) minY = y[i]; if (y[i] > maxY) maxY = y[i]; }
  if (!n) minX = minY = maxX = maxY = 0;
  return { x, y, minX, minY, maxX, maxY };
}
// 기록 창의 작은 지도: 그 기록(가운데)과 바로 연결된 기록(안쪽 고리), 그 너머로 한 걸음 더 간 기록(바깥 고리). 자리는 가운데를 0,0으로 한 고리 위에 고르게 놓는다
export interface LocalNode extends GNode { ring: 0 | 1 | 2; x: number; y: number }
export function localGraph(ix: LinkIndex, id: string, max1 = 10, max2 = 10): { nodes: LocalNode[]; edges: [number, number][]; more: number } {
  const me = ix.byId.get(id); if (!me) return { nodes: [], edges: [], more: 0 };
  const near = (x: string) => [...(ix.out.get(x) || []), ...(ix.back.get(x) || [])], seen = new Set([id]), ring1: string[] = [], ring2: [string, number][] = [];
  for (const x of near(id)) if (!seen.has(x)) { seen.add(x); ring1.push(x); }
  const all1 = ring1.length, r1 = ring1.slice(0, max1);
  r1.forEach((p, i) => { for (const x of near(p)) if (!seen.has(x) && ring2.length < max2) { seen.add(x); ring2.push([x, i]); } });
  const node = (rid: string, ring: 0 | 1 | 2, x: number, y: number): LocalNode => { const r = ix.byId.get(rid)!, tags = tagsOf(r); return { id: rid, title: r.title || '제목 없음', kind: r.kind, tag: tags[0] || '', tags, deg: degreeOf(ix, rid), ring, x, y }; };
  const nodes: LocalNode[] = [node(id, 0, 0, 0)], at = new Map<string, number>([[id, 0]]), ang = (i: number) => (r1.length <= 2 ? 0 : -Math.PI / 2) + (i / Math.max(1, r1.length)) * Math.PI * 2; // 하나나 둘이면 옆으로 놓는다(작은 지도는 옆으로 넓다)
  r1.forEach((p, i) => { at.set(p, nodes.length); nodes.push(node(p, 1, Math.cos(ang(i)), Math.sin(ang(i)))); });
  // 바깥 고리의 점은 이어진 안쪽 점의 방향 가까이에 둔다
  const per = new Map<number, number>(), cnt = new Map<number, number>(); for (const [, i] of ring2) cnt.set(i, (cnt.get(i) || 0) + 1);
  for (const [p, i] of ring2) { const k = per.get(i) || 0, c = cnt.get(i)!, spread = Math.min(Math.PI * 2 / Math.max(1, r1.length), 2.2) * 0.8, a = ang(i) + (c === 1 ? 0 : (k / (c - 1) - 0.5) * spread), rr = c > 2 && k % 2 ? 1.5 : 1.85; per.set(i, k + 1); at.set(p, nodes.length); nodes.push(node(p, 2, Math.cos(a) * rr, Math.sin(a) * rr)); } // 여럿이면 부채꼴로 펴고 거리를 번갈아 달리해 이름이 겹치지 않게 한다
  const edges: [number, number][] = [], has = new Set<string>();
  for (const [rid, a] of at) for (const to of ix.out.get(rid) || []) { const b = at.get(to); if (b == null) continue; const k = a < b ? a + ':' + b : b + ':' + a; if (!has.has(k)) { has.add(k); edges.push([a, b]); } }
  return { nodes, edges, more: all1 - r1.length };
}

/* ---------- 연결 안 된 언급 ---------- */
// 언급으로 찾지 않는 종류: 제목이 흔한 낱말이거나 날짜인 것(가계부의 "택시", 일기의 "11월 30일 일요일")
const NO_MENTION = new Set(['money', 'chore', 'shop', 'food', 'dinner', 'workout', 'ask', 'stress', 'todo', 'wtask', 'inbox', 'focus', 'diary', 'quiz', 'file']);
const COMMON = new Set(['제목 없음', '아이디어', '회의록', '스크랩', '가계부', '장보기', '집안일', '레시피', '자료실', '할 일', '수신함', '오늘의 문제']);
const wordChar = (c: string) => /[0-9A-Za-z가-힣]/.test(c);
// 언급으로 찾을 만한 제목인지: 빈칸을 뺀 글자가 세 자 이상이고, 숫자와 기호뿐이 아니며, 흔한 말이 아니어야 한다
export function mentionable(title: string, kindNames?: Set<string>): boolean {
  const t = title.trim(), bare = t.replace(/\s/g, '');
  return bare.length >= 3 && !/^[\d\s.,:/\-~()]+$/.test(t) && !COMMON.has(t) && !kindNames?.has(t) && !/[\[\]\n]/.test(t);
}
export interface Mention { title: string; id: string; kind: string; at: number }
export interface MentionIndex { by2: Map<string, { title: string; id: string; kind: string }[]>; size: number }
// 제목의 첫 두 글자로 후보를 나눠 둔다. 본문을 한 번 훑으면서 그 자리의 두 글자로 시작하는 제목만 견준다(제목이 1만 개여도 본문 길이만큼만 든다)
export function mentionIndex(recs: Rec[], kinds?: Map<string, Kind>): MentionIndex {
  const names = kinds ? new Set([...kinds.values()].map(k => k.name)) : undefined, by2 = new Map<string, { title: string; id: string; kind: string }[]>(), seen = new Set<string>();
  for (const r of recs) {
    if (r.deleted || NO_MENTION.has(r.kind)) continue; const t = r.title.trim();
    if (seen.has(t) || !mentionable(t, names)) continue; seen.add(t);
    const k = t.slice(0, 2); let a = by2.get(k); if (!a) by2.set(k, a = []); a.push({ title: t, id: r.id, kind: r.kind });
  }
  for (const a of by2.values()) a.sort((p, q) => q.title.length - p.title.length); // 긴 제목부터 견준다("소년이 온다"가 "소년이"보다 먼저)
  return { by2, size: seen.size };
}
// 본문에서 [[ ]] 안에 든 자리들
function linkSpans(body: string): [number, number][] { const out: [number, number][] = []; if (!body.includes('[[')) return out; for (const m of body.matchAll(/\[\[[^\]\n]+\]\]/g)) out.push([m.index!, m.index! + m[0].length]); return out; }
// 다른 기록의 제목이 본문에 나오는데 [[제목]]으로 연결되지 않은 것. 낱말 가운데에서 시작하는 것(앞 글자가 한글, 영문, 숫자)은 뺀다
export function unlinkedMentions(rec: { id: string; title: string; body: string }, ix: MentionIndex): Mention[] {
  const body = rec.body, n = body.length, out: Mention[] = []; if (n < 3 || !ix.size) return out;
  const spans = linkSpans(body), linked = new Set(linkTitles(body)), found = new Set<string>(); let si = 0;
  for (let i = 0; i < n - 1; i++) {
    while (si < spans.length && spans[si][1] <= i) si++;
    if (si < spans.length && i >= spans[si][0]) { i = spans[si][1] - 1; continue; }
    const cands = ix.by2.get(body.substr(i, 2)); if (!cands || (i > 0 && wordChar(body[i - 1]))) continue;
    for (const c of cands) {
      if (!body.startsWith(c.title, i)) continue;
      if (c.id !== rec.id && c.title !== rec.title.trim() && !linked.has(c.title) && !found.has(c.title)) { found.add(c.title); out.push({ ...c, at: i }); }
      i += c.title.length - 1; break; // 가장 긴 제목 하나만 받고 그 뒤로 넘어간다
    }
  }
  return out;
}
// 본문에서 연결되지 않은 첫 언급을 [[제목]]으로 바꾼다
export function linkMention(body: string, title: string): string {
  const spans = linkSpans(body); let from = 0;
  for (;;) {
    const i = body.indexOf(title, from); if (i < 0) return body;
    const inside = spans.some(([a, b]) => i >= a && i < b);
    if (!inside && !(i > 0 && wordChar(body[i - 1]))) return body.slice(0, i) + `[[${title}]]` + body.slice(i + title.length);
    from = i + title.length;
  }
}

/* ---------- 제목을 바꿀 때 ---------- */
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 옛 제목을 가리키던 [[옛 제목]]을 새 제목으로 바꾼 본문들. 같은 옛 제목의 기록이 또 있으면(어느 쪽을 가리키던 것인지 알 수 없다) 바꾸지 않는다
export function renameLinks(recs: Rec[], from: string, to: string, selfId: string): { id: string; body: string }[] {
  from = from.trim(); to = to.trim();
  if (!from || !to || from === to || from === '제목 없음' || /[\[\]\n]/.test(to)) return [];
  const re = new RegExp(`\\[\\[\\s*${esc(from)}\\s*\\]\\]`, 'g'), out: { id: string; body: string }[] = [];
  for (const r of recs) { if (r.deleted || r.id === selfId) continue; if (r.title === from && r.kind !== 'stress') return []; }
  for (const r of recs) { if (r.deleted || r.id === selfId || !r.body.includes('[[') || !r.body.includes(from)) continue; const body = r.body.replace(re, `[[${to}]]`); if (body !== r.body) out.push({ id: r.id, body }); }
  return out;
}

/* ---------- 초안: 문헌 메모, 구조 메모, 합치기 ---------- */
export function freeTitle(base: string, taken: (t: string) => boolean): string { if (!taken(base)) return base; for (let i = 2; i < 100; i++) if (!taken(`${base} ${i}`)) return `${base} ${i}`; return `${base} ${Date.now().toString(36)}`; }
// 문헌 메모를 만들 수 있는 종류: 책, 스크랩, 영화, 음악, 자료실, 회의록
export const LIT_SOURCES = ['book', 'clip', 'movie', 'music', 'artifact', 'meeting'];
export function litDraft(src: Rec, taken: (t: string) => boolean, today: string): { title: string; body: string; props: Record<string, any> } {
  const name = src.title || '제목 없음', ok = !/[\[\]\n]/.test(name) && !!src.title, by = typeof src.props.by === 'string' && src.props.by ? ` (${src.props.by})` : '';
  // 출처에 PARA를 정해 두었으면(보관이 아닐 때) 문헌 메모도 같은 칸과 속한 곳으로 시작한다
  const para = typeof src.props.para === 'string' && src.props.para && src.props.para !== '보관' ? { para: src.props.para, paraIn: src.props.paraIn || null } : {};
  return { title: freeTitle(`${name} 메모`, taken), body: `출처: ${ok ? `[[${name}]]` : name}${by}\n\n`, props: { stage: '문헌', date: today, tags: ((src.props.tags || []) as string[]).filter(t => t !== '클로드'), of: src.id, ...para } };
}
// 구조 메모에 넣지 않는 종류: 읽을거리가 아닌 기록(할 일, 가계부, 집안일 따위)
const INDEX_SKIP = new Set(['money', 'chore', 'shop', 'food', 'dinner', 'workout', 'ask', 'stress', 'todo', 'wtask', 'inbox', 'focus', 'quiz']);
// 그 태그가 붙은 기록을 연결 목록으로 넣은 구조 메모의 초안. 메모가 먼저 오고 다른 종류는 종류 이름 아래에 모은다
export function indexDraft(tag: string, recs: Rec[], kinds: Map<string, Kind>, taken: (t: string) => boolean, today: string): { title: string; body: string; props: Record<string, any>; count: number } {
  const hit = recs.filter(r => !r.deleted && !INDEX_SKIP.has(r.kind) && r.title && !/[\[\]\n]/.test(r.title) && ((r.props.tags || []) as string[]).includes(tag) && !(r.kind === 'note' && stageOf(r) === '구조'));
  const seen = new Set<string>(), groups = new Map<string, string[]>();
  for (const r of [...hit.filter(r => r.kind === 'note'), ...hit.filter(r => r.kind !== 'note')]) { if (seen.has(r.title)) continue; seen.add(r.title); const g = r.kind === 'note' ? '메모' : kinds.get(r.kind)?.name || '기록'; if (!groups.has(g)) groups.set(g, []); groups.get(g)!.push(r.title); }
  const body = [...groups].map(([g, ts]) => `## ${g}\n${ts.map(t => `- [[${t}]]`).join('\n')}`).join('\n\n');
  return { title: freeTitle(`${tag} 구조 메모`, taken), body: body ? body + '\n' : '', props: { stage: '구조', date: today, tags: [tag] }, count: seen.size };
}
// 임시 메모를 다른 메모에 합친 뒤의 본문과 태그. 합친 메모의 제목을 작은 제목으로 남긴다
export function mergeInto(dst: Rec, src: Rec): { body: string; tags: string[] } {
  const add = src.body.trim() ? `## ${src.title || '제목 없음'}\n${src.body.trim()}` : `- ${src.title || ''}`.trim(), base = dst.body.replace(/\s+$/, '');
  return { body: (base ? base + '\n\n' : '') + add + '\n', tags: [...new Set([...((dst.props.tags || []) as string[]), ...((src.props.tags || []) as string[])])] };
}

/* ---------- 출처: 스크랩과 자료실 ---------- */
// 스크랩과 자료실은 제텔카스텐의 출처로 다룬다. 메모가 그 기록을 [[제목]]으로 연결했거나 그 기록에서 만든 문헌 메모(숨은 값 of에 출처의 id)가 있으면 메모로 옮긴 것이다
export const SOURCE_KINDS = ['clip', 'artifact'];
export function movedSet(ix: LinkIndex): Set<string> {
  const s = new Set<string>();
  for (const r of ix.byId.values()) { if (r.kind !== 'note') continue; if (typeof r.props.of === 'string' && r.props.of) s.add(r.props.of); for (const t of ix.out.get(r.id) || []) s.add(t); }
  return s;
}
// 종류마다 전체 건수, 메모로 옮긴 건수, 아직 옮기지 않은 기록(오래된 것부터). 기록이 없는 종류는 내지 않는다
export function sourceStats(recs: Rec[], ix: LinkIndex, moved: Set<string> = movedSet(ix)): { kind: string; total: number; moved: number; left: Rec[] }[] {
  return SOURCE_KINDS.map(kind => { const l = recs.filter(r => !r.deleted && r.kind === kind && !archived(r)), left = l.filter(r => !moved.has(r.id)).sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.createdAt - b.createdAt); return { kind, total: l.length, moved: l.length - left.length, left }; }).filter(x => x.total > 0);
}

/* ---------- 정리할 메모와 고아 메모 ---------- */
export const TIDY_MIN = 3, TIDY_OLD = 7, STALE_DAYS = 14;
// 정리할 메모: 임시 메모를 오래된 것부터. 세 건 이상 쌓였거나 일주일 넘은 것이 있으면 오늘 화면이 알려 준다(now)
export function tidyList(notes: Rec[], today: string): { list: Rec[]; old: number; now: boolean } {
  const list = notes.filter(r => !r.deleted && !archived(r) && stageOf(r) === '임시').sort((a, b) => dayOf(a).localeCompare(dayOf(b)) || a.createdAt - b.createdAt), old = list.filter(r => gap(dayOf(r), today) >= TIDY_OLD).length;
  return { list, old, now: list.length >= TIDY_MIN || old > 0 };
}
// 고아 메모: 어디에도 연결되지 않은 영구 메모(perm)와 2주 넘게 그대로인 임시 메모(stale)
export function orphanNotes(notes: Rec[], ix: LinkIndex, today: string): { perm: Rec[]; stale: Rec[] } {
  const live = notes.filter(r => !r.deleted && !archived(r));
  return { perm: live.filter(r => stageOf(r) === '영구' && !degreeOf(ix, r.id)), stale: live.filter(r => stageOf(r) === '임시' && gap(dayOf(r), today) >= STALE_DAYS) };
}
export const stageCounts = (notes: Rec[]): Record<string, number> => { const c: Record<string, number> = { 임시: 0, 문헌: 0, 영구: 0, 구조: 0 }; for (const r of notes) if (!r.deleted) c[stageOf(r)]++; return c; };

/* ---------- 클로드에게 맡기는 일의 지시문 ---------- */
export const NOTE_JOBS: Record<string, string> = { 'note-link': '관련 메모 연결 제안', 'note-refine': '영구 메모로 다듬기' };
export const noteLinkJob = (r: Rec): string => `관련 메모 연결 제안: 대상 메모 "${r.title}"를 get_record로 읽고, search_records로 뜻이 이어지는 메모와 기록을 찾아 세 건에서 다섯 건을 제안해 줘. 단어가 겹치는 것만이 아니라 같은 생각을 다른 말로 적은 것, 근거나 반례가 되는 것을 찾는다. 이미 본문에 [[제목]]으로 연결된 기록은 뺀다.
이 일에서는 기록을 고치지 않는다. 보고를 "확인 필요:"로 시작하고, 제안마다 번호와 제목과 왜 이어지는지 한 줄을 적는다. 사용자가 번호로 답하면 그때 대상 메모의 본문 끝에 "- [[제목]]: 이어지는 이유" 줄을 덧붙인다(append_body). 이어지는 기록을 찾지 못했으면 지어내지 않고 그렇게 보고한다.`;
export const noteRefineJob = (r: Rec): string => `영구 메모로 다듬기: 대상 메모 "${r.title}"를 get_record로 읽고 영구 메모로 다듬어 줘. 영구 메모는 나중에 이것만 읽어도 뜻이 통하도록 한 가지 생각을 완결된 문장으로 적은 메모다.
- 사용자가 적은 뜻과 말투를 지키고 새 주장이나 사실을 보태지 않는다. 줄임말과 조각난 구절을 문장으로 풀고, 생각이 둘 이상이면 가장 중심이 되는 하나만 다듬고 나머지는 보고에 따로 적어 메모를 나누라고 제안한다.
- 다듬은 글을 본문 맨 위에 쓰고, 그 아래에 "## 처음 적은 글"이라는 작은 제목을 두고 원래 본문을 한 글자도 바꾸지 않고 그대로 둔다. 본문에 있던 [[제목]] 연결은 지우지 않는다.
- 제목이 내용을 한 줄로 말해 주지 않으면 주장이 드러나는 제목을 보고에서 제안만 한다(제목은 바꾸지 않는다).
- 단계 속성을 영구로 바꾼다. 본문이 비었거나 너무 짧아 다듬을 것이 없으면 고치지 않고 "확인 필요:"로 보고한다.`;
