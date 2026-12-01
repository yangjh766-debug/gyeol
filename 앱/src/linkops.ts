// 제텔카스텐의 연결 다루기: [[ 자동 완성의 제목 찾기(초성, 조합 중인 글자), 연결과 언급의 문맥, 메모 나누기와 합치기의 계산.
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 화면은 Editor.tsx(자동 완성), LinkViews.tsx(미리 보기, 문맥, 나누기, 합치기)가 그린다.
import { Kind, Rec } from './model';
import { Edit, lineInfo } from './md';
import { mergeInto, renameLinks } from './zettel';
import { HIDDEN_RELS, renameRefs } from './relations';

/* ---------- 제목 찾기(초성과 조합 중인 글자) ---------- */
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
// 받침을 다음 글자의 첫소리로 볼 때(조합 중인 "길"은 "기록"의 "기"와 "ㄹ"일 수 있다). 겹받침은 넘긴다
const JONG_CHO: Record<number, number> = { 1: 0, 2: 1, 4: 2, 7: 3, 8: 5, 16: 6, 17: 7, 19: 9, 20: 10, 21: 11, 22: 12, 23: 14, 24: 15, 25: 16, 26: 17, 27: 18 };
const syl = (c: string | undefined): number => { if (!c) return -1; const k = c.charCodeAt(0) - 0xac00; return k >= 0 && k < 11172 ? k : -1; };
// 제목의 초성: 한글 음절은 첫소리로, 나머지 글자는 그대로
export function choOf(s: string): string { let o = ''; for (const c of s) { const k = syl(c); o += k >= 0 ? CHO[Math.floor(k / 588)] : c; } return o; }
const isCho = (c: string) => CHO.includes(c);
// 조합 중일 수 있는 마지막 글자가 제목의 그 자리 글자(c)와 다음 글자(n)에 맞는지
function lastOk(c: string | undefined, n: string | undefined, last: string): boolean {
  if (!c) return false; if (c === last) return true;
  const k = syl(c); if (k < 0) return false;
  if (isCho(last)) return Math.floor(k / 588) === CHO.indexOf(last);
  const l = syl(last); if (l < 0) return false;
  if (l % 28 === 0) return Math.floor(k / 28) === l / 28; // 받침 없는 글자: 첫소리와 가운뎃소리가 같으면
  // 받침 있는 글자: 받침이 다음 글자의 첫소리로 옮겨 갈 수 있다("길"과 "기록")
  const j = JONG_CHO[l % 28]; if (j == null) return false;
  const nk = syl(n); return k % 28 === 0 && Math.floor(k / 28) === Math.floor(l / 28) && nk >= 0 && Math.floor(nk / 588) === j;
}
// 찾은 자리. 없으면 -1. 마지막 글자는 조합 중일 수 있으므로 느슨하게 본다(목록이 글자를 칠 때마다 비었다 찼다 하지 않게)
export function looseAt(low: string, q: string): number {
  if (!q) return 0;
  const i = low.indexOf(q); if (i >= 0) return i;
  const head = q.slice(0, -1), last = q.slice(-1); if (!isCho(last) && syl(last) < 0) return -1;
  for (let j = low.indexOf(head); j >= 0 && j < low.length; j = low.indexOf(head, j + 1)) if (lastOk(low[j + head.length], low[j + head.length + 1], last)) return j;
  return -1;
}
export interface TitleEntry { id: string; title: string; kind: string; at: number; low: string; cho: string }
// 자동 완성이 찾는 제목: 최근에 고친 순. 제목이 같은 기록은 연결이 가리키는 쪽(먼저 만든 것) 하나만 둔다
const NO_LINK = new Set(['stress', 'ask']), entryCache = new WeakMap<Rec, TitleEntry>();
export const linkableTitle = (t: string): boolean => !!t.trim() && !/[\[\]\n]/.test(t);
export function titleIndex(recs: Rec[]): TitleEntry[] {
  const first = new Map<string, Rec>();
  for (const r of recs) { if (r.deleted || NO_LINK.has(r.kind) || !linkableTitle(r.title)) continue; const t = r.title.trim(), o = first.get(t); if (!o || r.createdAt < o.createdAt) first.set(t, r); }
  const out: TitleEntry[] = [];
  for (const r of first.values()) { let e = entryCache.get(r); if (!e) { const t = r.title.trim(); e = { id: r.id, title: t, kind: r.kind, at: r.updatedAt, low: t.toLowerCase(), cho: choOf(t.toLowerCase()) }; entryCache.set(r, e); } out.push(e); }
  return out.sort((a, b) => b.at - a.at);
}
// 순위: 0 제목이 그 글로 시작, 1 낱말 머리에서 시작, 2 제목 가운데(초성만 적었으면 초성으로 같은 순위). 같은 순위에서는 같은 종류가 먼저, 그다음 최근에 고친 순
export function rankOf(e: TitleEntry, q: string, choQ: boolean): number {
  const i = looseAt(e.low, q);
  if (i === 0) return 0; if (i > 0) return e.low[i - 1] === ' ' ? 1 : 2;
  // 초성만 적었으면 초성으로 같은 순위를 매긴다(제목의 시작, 낱말 머리, 가운데). 빈칸을 빼고 맞는 것은 가운데로 본다
  if (choQ) { const c = e.cho.indexOf(q); if (c >= 0) return c === 0 ? 0 : e.cho[c - 1] === ' ' ? 1 : 2; if (e.cho.replace(/\s+/g, '').includes(q.replace(/\s+/g, ''))) return 2; }
  return -1;
}
export function findTitles(list: TitleEntry[], query: string, o: { kind?: string; self?: string; max?: number } = {}): TitleEntry[] {
  const q = query.trim().toLowerCase(), max = o.max ?? 8, choQ = !!q && [...q.replace(/\s+/g, '')].every(isCho);
  const buckets: TitleEntry[][] = [[], [], [], [], [], [], [], []];
  for (const e of list) {
    if (e.id === o.self) continue;
    const r = q ? rankOf(e, q, choQ) : 0; if (r < 0) continue;
    const b = buckets[r * 2 + (e.kind === o.kind ? 0 : 1)]; if (b.length < max) b.push(e);
  }
  return buckets.flat().slice(0, max);
}

/* ---------- 쓰는 중인 [[ ---------- */
// 커서 앞에서 아직 닫지 않은 [[의 자리와 그 뒤에 적은 글. 같은 줄 안에서만 보고, 글이 길거나 괄호가 섞이면 연결을 쓰는 중이 아니다
export function linkQueryAt(v: string, caret: number): { from: number; q: string } | null {
  const ls = v.lastIndexOf('\n', caret - 1) + 1, seg = v.slice(ls, caret), i = seg.lastIndexOf('[[');
  if (i < 0) return null; const q = seg.slice(i + 2);
  if (/[\[\]]/.test(q) || q.length > 80) return null;
  return { from: ls + i, q };
}
// [[부터 커서(to)까지를 [[제목]]으로 바꾼다. 바로 뒤에 ]]가 이미 있으면(연결 버튼으로 넣은 기호) 그것까지 바꾼다
export function completeLink(v: string, from: number, to: number, title: string): Edit {
  const end = v.startsWith(']]', to) ? to + 2 : to, text = `[[${title}]]`;
  return { from, to: end, text, sel: [from + text.length, from + text.length] };
}

/* ---------- 문맥 ---------- */
// 연결이나 언급이 든 줄과 그 앞뒤 한 줄. hit는 강조할 낱말(연결은 기호를 뗀 제목)
export interface Ctx { pre: string; hit: string; post: string }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const clean = (s: string) => s.replace(/\*\*(\S(?:[^\n]*?\S)?)\*\*/g, '$1').replace(/\[\[([^\]\n]+)\]\]/g, '$1');
const lineText = (s: string) => clean(s.slice(lineInfo(s).pre)).trim();
const SIDE = 90;
// at부터 len 글자가 강조할 자리. 앞뒤 줄은 비어 있지 않은 줄만 붙이고, 길면 강조한 낱말 가까이만 남긴다
export function contextAt(body: string, at: number, len: number, hit: string): Ctx {
  const ls = body.lastIndexOf('\n', at - 1) + 1, le0 = body.indexOf('\n', at + len), le = le0 < 0 ? body.length : le0, line = body.slice(ls, le), pre0 = lineInfo(line).pre;
  let pre = clean(line.slice(Math.min(pre0, at - ls), at - ls)).replace(/^\s+/, ''), post = clean(line.slice(at - ls + len)).replace(/\s+$/, '');
  const lines = body.split('\n'), idx = body.slice(0, ls).split('\n').length - 1;
  // 앞뒤 줄: 빈 줄 하나까지는 건너뛰고 찾는다
  const prev = (() => { for (let i = idx - 1; i >= Math.max(0, idx - 2); i--) { const t = lineText(lines[i]); if (t) return t; } return ''; })();
  const next = (() => { for (let i = idx + 1; i <= Math.min(lines.length - 1, idx + 2); i++) { const t = lineText(lines[i]); if (t) return t; } return ''; })();
  if (prev && pre.length + prev.length < SIDE) pre = prev + '\n' + pre;
  if (next && post.length + next.length < SIDE) post = post + '\n' + next;
  if (pre.length > SIDE) pre = '…' + pre.slice(pre.length - SIDE + 1);
  if (post.length > SIDE) post = post.slice(0, SIDE - 1) + '…';
  return { pre, hit, post };
}
// 본문에서 [[title]] 연결이 나오는 자리마다의 문맥(max개까지)
export function linkContexts(body: string, title: string, max = 2): Ctx[] {
  const out: Ctx[] = []; if (!body.includes('[[')) return out;
  const re = new RegExp(`\\[\\[\\s*${esc(title.trim())}\\s*\\]\\]`, 'g');
  for (const m of body.matchAll(re)) { out.push(contextAt(body, m.index!, m[0].length, title.trim())); if (out.length >= max) break; }
  return out;
}
// 언급(at 자리의 제목)을 [[제목]]으로 바꾼다. 그 자리가 이미 바뀌었으면 처음으로 연결되지 않은 자리를 찾는다(zettel.ts의 linkMention)
export function linkAt(body: string, at: number, title: string, fallback: (b: string, t: string) => string): string {
  if (body.startsWith(title, at) && !inLink(body, at)) return body.slice(0, at) + `[[${title}]]` + body.slice(at + title.length);
  return fallback(body, title);
}
const inLink = (body: string, at: number): boolean => { const a = body.lastIndexOf('[[', at), b = body.lastIndexOf(']]', at); return a >= 0 && a > b && body.indexOf(']]', at) >= 0 && body.slice(a, at).indexOf('\n') < 0; };

/* ---------- 나누기 ---------- */
// 고른 글에서 새 메모의 제목: 첫 줄의 글(목록과 제목 기호, 굵게와 연결 기호를 뗀다). 연결에 쓸 수 없는 괄호는 뺀다
export function splitTitle(sel: string): string {
  const first = sel.split('\n').map(lineText).find(Boolean) || '';
  const t = first.replace(/[\[\]]/g, '').replace(/\s+/g, ' ').replace(/[.。]+$/, '').trim(); // 문장 끝의 마침표는 제목에서 뺀다
  return [...t].length > 60 ? [...t].slice(0, 60).join('').trim() : t;
}
// 나눈 뒤: 원래 메모는 고른 자리에 [[제목]]이 남고, 새 메모의 본문은 고른 글이다(첫 줄이 제목과 같은 제목 줄이면 뺀다)
export function splitApply(v: string, s: number, e: number, title: string): { body: string; newBody: string } {
  const sel = v.slice(s, e), lines = sel.replace(/^\n+/, '').split('\n'), li = lineInfo(lines[0] || '');
  const drop = (li.t === 'h1' || li.t === 'h2' || li.t === 'h3') && lineText(lines[0]) === title;
  const newBody = (drop ? lines.slice(1) : lines).join('\n').replace(/^\n+/, '').replace(/\s+$/, '') + '\n';
  const at = v.slice(0, s), after = v.slice(e);
  return { body: at + `[[${title}]]` + after, newBody: newBody.trim() ? newBody : '' };
}

/* ---------- 합치기 ---------- */
// src를 dst에 합칠 때 함께 고칠 것: dst의 본문과 태그, 다른 기록의 [[src]] 연결, src를 가리키던 관계(관계 속성의 id, 숨은 값의 id, 제목을 값으로 쓰는 속성).
// dst 안에서 서로를 가리키던 연결은 글자로 남긴다(합친 뒤에는 같은 메모라서). 같은 제목의 기록이 또 있으면 연결은 바꾸지 않는다(renameLinks)
export interface MergePlan { dst: { body: string; props: Record<string, any> }; fix: { id: string; body?: string; props?: Record<string, any> }[] }
export function mergePlan(recs: Rec[], kinds: Map<string, Kind>, src: Rec, dst: Rec): MergePlan {
  const m = mergeInto(dst, src), self = (b: string, t: string) => t.trim() ? b.replace(new RegExp(`\\[\\[\\s*${esc(t.trim())}\\s*\\]\\]`, 'g'), t.trim()) : b;
  const body = self(self(m.body, src.title), dst.title), props: Record<string, any> = { tags: m.tags };
  // 관계 속성은 두 메모의 값을 합친다(자기 자신은 뺀다). 출처(of)는 dst에 없을 때만 가져온다
  for (const p of kinds.get(dst.kind)?.props || []) if (p.type === 'rel') { const ids = [...new Set([...ids0(dst.props[p.key]), ...ids0(src.props[p.key])])].filter(x => x !== dst.id && x !== src.id); if (ids.length !== ids0(dst.props[p.key]).length) props[p.key] = ids; }
  if (!dst.props.of && src.props.of) props.of = src.props.of;
  const fix = new Map<string, { id: string; body?: string; props?: Record<string, any> }>(), add = (id: string, d: { body?: string; props?: Record<string, any> }) => { const o = fix.get(id) || { id }; if (d.body != null) o.body = d.body; if (d.props) o.props = { ...(o.props || {}), ...d.props }; fix.set(id, o); };
  for (const f of renameLinks(recs, src.title, dst.title, src.id)) if (f.id !== dst.id) add(f.id, { body: f.body });
  for (const f of renameRefs(recs, kinds, src, dst.title).fix) if (f.id !== dst.id) add(f.id, { props: f.props });
  const swap = (v: any): any => Array.isArray(v) ? [...new Set(v.map(x => x === src.id ? dst.id : x))] : v === src.id ? dst.id : v;
  const hasSrc = (v: any) => Array.isArray(v) ? v.includes(src.id) : v === src.id;
  for (const r of recs) {
    if (r.deleted || r.id === src.id || r.id === dst.id) continue; const patch: Record<string, any> = {};
    for (const h of HIDDEN_RELS) if ((!h.kinds || h.kinds.includes(r.kind)) && hasSrc(r.props[h.key])) patch[h.key] = swap(r.props[h.key]);
    for (const p of kinds.get(r.kind)?.props || []) if (p.type === 'rel' && hasSrc(r.props[p.key])) patch[p.key] = swap(r.props[p.key]);
    if (Object.keys(patch).length) add(r.id, { props: patch });
  }
  return { dst: { body, props }, fix: [...fix.values()] };
}
const ids0 = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : typeof v === 'string' && v ? [v] : [];
