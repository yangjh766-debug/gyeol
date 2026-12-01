// 검색: 단어로 찾고 종류, 기간, 태그, 사람으로 좁힌다. 화면과 떨어진 계산이라 logic.test.ts로 시험한다.
// 1만 건에서도 글자를 칠 때마다 다시 찾을 수 있도록, 기록마다 찾을 글(소문자로 바꾼 제목, 속성, 본문)을 한 번만 만들어 둔다.
// 기록 객체는 고칠 때마다 새로 만들어지므로 객체를 열쇠로 기억해 두면 바뀐 기록만 다시 만든다.
import { Kind, Rec, ymd } from './model';

export interface Entry { t: string; p: string; b: string; date: string; tags: string[]; people: string[] }
export interface FindOpts { kinds?: string[]; from?: string; to?: string; tags?: string[]; people?: string[]; sort?: 'new' | 'kind' }
export interface Hit { rec: Rec; score: number; at: 't' | 'p' | 'b' | '' }
export interface Found { hits: Hit[]; words: string[]; kinds: [string, number][]; tags: [string, number][]; people: [string, number][] }

const cache = new WeakMap<Rec, Entry>();
// 속성 목록에 있는 값만 찾는다(하루 한 문제의 정답과 해설 같은 숨은 값은 찾지 않는다)
export function entryOf(r: Rec, kind: Kind | undefined): Entry {
  let e = cache.get(r); if (e) return e;
  let p = '', people: string[] = [];
  for (const x of kind?.props || []) { const v = r.props[x.key]; if (v == null || v === '' || v === false || v === true) continue; if (Array.isArray(v)) { if (v.length) { p += v.join(' ') + ' '; if (x.type === 'tags' && x.key !== 'tags') people = people.concat(v); } } else p += v + ' '; }
  e = { t: r.title.toLowerCase(), p: p.toLowerCase(), b: r.body.toLowerCase(), date: typeof r.props.date === 'string' && r.props.date ? r.props.date : ymd(new Date(r.createdAt)), tags: Array.isArray(r.props.tags) ? r.props.tags : [], people };
  cache.set(r, e); return e;
}
export const splitWords = (q: string): string[] => q.trim().toLowerCase().split(/\s+/).filter(Boolean);

// 한국어는 단어 끝에 조사가 붙으므로 부분 일치로 찾는다. 띄어 쓴 단어는 모두 들어 있어야 한다
export function find(recs: Rec[], kinds: Map<string, Kind>, q: string, o: FindOpts = {}): Found {
  const words = splitWords(q), ks = o.kinds?.length ? new Set(o.kinds) : null, hits: Hit[] = [], kc = new Map<string, number>(), tc = new Map<string, number>(), pc = new Map<string, number>();
  const narrowed = !!(ks || o.from || o.to || o.tags?.length || o.people?.length);
  if (!words.length && !narrowed) return { hits, words, kinds: [], tags: [], people: [] };
  const nw = words.length;
  for (const r of recs) {
    if (r.deleted) continue;
    const e = entryOf(r, kinds.get(r.kind));
    let score = 0, at: Hit['at'] = '';
    if (nw) {
      let inT = 0, inP = 0, ok = true;
      for (let i = 0; i < nw; i++) { const w = words[i]; if (e.t.includes(w)) inT++; else if (e.p.includes(w)) inP++; else if (!e.b.includes(w)) { ok = false; break; } }
      if (!ok) continue;
      at = inT === nw ? 't' : inT + inP === nw ? (inT ? 't' : 'p') : 'b'; score = inT * 3 + inP * 2 + (nw - inT - inP) + (e.t.startsWith(words[0]) ? 1 : 0);
    }
    if ((o.from && e.date < o.from) || (o.to && e.date > o.to)) continue;
    if (o.tags?.length && !o.tags.every(t => e.tags.includes(t))) continue;
    if (o.people?.length && !o.people.every(t => e.people.includes(t))) continue;
    kc.set(r.kind, (kc.get(r.kind) || 0) + 1); // 종류별 개수는 종류로 좁히기 전의 것(다른 종류에 몇 건 있는지 보인다)
    if (ks && !ks.has(r.kind)) continue;
    for (const t of e.tags) tc.set(t, (tc.get(t) || 0) + 1);
    for (const t of e.people) pc.set(t, (pc.get(t) || 0) + 1);
    hits.push({ rec: r, score, at });
  }
  const dateOf = (h: Hit) => cache.get(h.rec)!.date;
  if (o.sort === 'kind') hits.sort((a, b) => a.rec.kind < b.rec.kind ? -1 : a.rec.kind > b.rec.kind ? 1 : b.score - a.score || (dateOf(a) < dateOf(b) ? 1 : dateOf(a) > dateOf(b) ? -1 : b.rec.createdAt - a.rec.createdAt));
  else hits.sort((a, b) => (dateOf(a) < dateOf(b) ? 1 : dateOf(a) > dateOf(b) ? -1 : b.score - a.score || b.rec.createdAt - a.rec.createdAt));
  const top = (m: Map<string, number>, n: number) => [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, n);
  return { hits, words, kinds: top(kc, 40), tags: top(tc, 14), people: top(pc, 10) };
}
// 찾은 단어를 강조하기 위해 글을 조각으로 나눈다: [글, 찾은 단어인지]
export function marks(text: string, words: string[]): [string, boolean][] {
  if (!text || !words.length) return text ? [[text, false]] : [];
  const low = text.toLowerCase(), cuts: [number, number][] = [];
  for (const w of words) { if (!w) continue; let i = low.indexOf(w); while (i >= 0 && cuts.length < 40) { cuts.push([i, i + w.length]); i = low.indexOf(w, i + w.length); } }
  if (!cuts.length || low.length !== text.length) return [[text, false]];
  cuts.sort((a, b) => a[0] - b[0]);
  const out: [string, boolean][] = []; let pos = 0;
  for (const [a, b] of cuts) { if (b <= pos) continue; const s = Math.max(a, pos); if (s > pos) out.push([text.slice(pos, s), false]); out.push([text.slice(s, b), true]); pos = b; }
  if (pos < text.length) out.push([text.slice(pos), false]);
  return out;
}
// 본문에서 단어가 나오는 자리 둘레를 잘라 보여 준다. 마크다운 기호는 걷어 낸다
export function snippet(body: string, words: string[], len = 96): string {
  const text = body.replace(/\[\[([^\]\n]+)\]\]/g, '$1').replace(/^\s*(#{1,3}|>|[-*]\s\[[ xX]\]|[-*]|\d+\.)\s+/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
  if (text.length <= len) return text;
  const low = text.toLowerCase(); let at = -1; for (const w of words) { const i = low.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
  const a = at < 0 ? 0 : Math.max(0, at - Math.round(len * 0.3));
  return (a > 0 ? '…' : '') + text.slice(a, a + len).trim() + (a + len < text.length ? '…' : '');
}
// 속성에서 찾았을 때 어느 속성인지: "만든 사람: 드니 빌뇌브"
export function propHit(r: Rec, kind: Kind | undefined, words: string[]): string {
  for (const p of kind?.props || []) { const v = r.props[p.key]; if (v == null || v === '' || typeof v === 'boolean') continue; const s = Array.isArray(v) ? v.join(', ') : String(v); if (words.some(w => s.toLowerCase().includes(w))) return `${p.name}: ${s}`; }
  return '';
}
