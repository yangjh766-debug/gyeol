// 폴더의 문서 넣기의 화면(2026-12-01): 파일 종류의 지도 보기(문서, 주제, 사람, 조직, 이어진 기록을 점으로), 종류 화면 위의 한 줄, 기록 창의 원본 파일 칸, 설정 > 자료의 묶음.
// 읽는 일은 맥의 다리가 하고 기록으로 만드는 일은 서버가 한다(/api/docs/…). 화면은 버튼과 상태와 지도만 그린다. 계산은 docs.ts와 docgraph.ts에 있다.
// 지도는 메모의 연결 지도(ZettelViews.tsx)와 같은 자리 잡기(zettel.ts의 layoutGraph)와 같은 모양(.zmap, .zc, .ze, .zt)을 쓴다. 클래스 이름은 dm-으로 시작한다.
// 샘플 판은 폴더를 읽지 않고 samples.ts의 지어낸 문서(sampleDocs)로 지도와 관계가 어떻게 보이는지만 보여 준다.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { fmt, Rec } from './model';
import { docsNow, docStatsNow, recsOf, relationsNow, S, saveSettings, showToast, useV } from './store';
import { DocsSet, prefsOf } from './prefs';
import { cleanRootText, ROOT_MAX } from './docfiles';
import { FILE_KIND, READ_RUNS, srcOf } from './docs';
import { docMap, mapDirs, N_DIR, N_ORG, N_PERSON, N_TOPIC } from './docgraph';
import { GNode, layoutGraph, nearSet } from './zettel';
import { pullWhen } from './pull';
import { authHeaders, syncNow, useSync } from './sync';
import { post } from './Desk';
import { Select } from './inputs';
import { settingsJump } from './PullViews';
import { go, Ico, isComposing, kindHue, openDrill, openRec, SAMPLE, Sw, tintHue } from './ui';

const n0 = (x: number) => x.toLocaleString('ko-KR');
const cut = (s: string, n: number) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };
const hueOf = (tag: string) => tag ? `oklch(var(--tint-solid) ${tintHue(tag)})` : 'var(--ink-3)';
const when = (at: number) => pullWhen(at, Date.now(), -new Date().getTimezoneOffset());
const openSettings = () => { settingsJump.tab = 'data'; go('settings'); };

/* ---------- 훑기와 읽히기의 진행 ----------
   설정 화면을 떠나도 이어지게 모듈에 둔다. 훑기는 서버가 한 번에 다 읽지 못하면 이어서 부르고, 읽히기는 클로드를 한 번 부를 때마다 문서 여덟 개씩 정한 건수까지 부른다. 멈추기는 지금 부른 것이 끝난 뒤에 멈춘다 */
interface Run { kind: 'scan' | 'read' | 'export' | null; done: number; total: number; stop: boolean }
let run: Run = { kind: null, done: 0, total: 0, stop: false };
const rsubs = new Set<() => void>(), setRun = (p: Partial<Run>) => { run = { ...run, ...p }; rsubs.forEach(f => f()); };
const useRun = () => useSyncExternalStore(f => { rsubs.add(f); return () => { rsubs.delete(f); }; }, () => run);
const SAMPLE_NOTE = '샘플 버전에서는 폴더를 읽지 않습니다. 가상의 예시 문서로 파일 화면과 지도를 확인할 수 있습니다';
export async function scanDocs(force = false) {
  if (SAMPLE) { showToast(SAMPLE_NOTE); return; }
  if (run.kind) return; setRun({ kind: 'scan', done: 0, total: 0, stop: false });
  try {
    const t0 = Date.now(); let fresh = 0, changed = 0, last: any = null;
    for (let i = 0; i < 120 && !run.stop; i++) {
      const j = await post('/api/docs/scan', force ? { force: t0 } : {}); last = j; fresh += Number(j.fresh) || 0; changed += Number(j.changed) || 0;
      setRun({ done: (Number(j.total) || 0) - Math.max(0, (Number(j.total) || 0) - (Number(j.stats?.docs) || 0)), total: Number(j.total) || 0 }); syncNow();
      if (!j.more) break;
    }
    if (last) showToast(last.more ? '스캔을 멈췄습니다. 다시 누르면 이어서 읽습니다' : String(last.text || '문서를 스캔했습니다') + (last.exp && !last.exp.ok ? `. 온톨로지 파일은 내보내지 못했습니다: ${last.exp.text}` : ''));
  } catch (e: any) { showToast(e?.message || '문서를 스캔하지 못했습니다'); }
  setRun({ kind: null }); syncNow();
}
export async function readDocs() {
  if (SAMPLE) { showToast(SAMPLE_NOTE); return; }
  if (run.kind) return; const per = prefsOf(S.settings).connect.docs.per, todo = docStatsNow().todo;
  setRun({ kind: 'read', done: 0, total: Math.min(per, todo), stop: false });
  let read = 0, tried = 0, calls = 0; const skip: string[] = [];
  try {
    while (tried < per && !run.stop) {
      const j = await post('/api/docs/read', { skip, first: tried === 0 }), ids: string[] = Array.isArray(j.ids) ? j.ids : [];
      if (!ids.length) break;
      skip.push(...ids); tried += ids.length; read += Number(j.read) || 0; calls += Number(j.calls) || 0;
      setRun({ done: tried, total: Math.max(tried, Math.min(per, tried + (Number(j.left) || 0))) }); syncNow();
      if (!j.left) break;
    }
    // 읽기가 끝났으면 온톨로지 파일을 다시 쓴다
    if (read) await post('/api/docs/export', {}).catch(() => null);
    showToast(tried ? `클로드가 문서 ${n0(read)}건을 읽었습니다(클로드 호출 ${n0(calls)}번)${tried > read ? `. ${n0(tried - read)}건은 읽지 못했습니다` : ''}${run.stop ? '. 멈췄습니다' : ''}` : '클로드가 읽을 문서가 없습니다');
  } catch (e: any) { showToast((read ? `문서 ${n0(read)}건을 읽은 뒤 멈췄습니다. ` : '') + (e?.message || '클로드가 문서를 읽지 못했습니다')); }
  setRun({ kind: null }); syncNow();
}
async function exportDocs() {
  if (SAMPLE) { showToast('샘플 버전에서는 파일을 저장하지 않습니다'); return; }
  if (run.kind) return; setRun({ kind: 'export', done: 0, total: 0, stop: false });
  try { const j = await post('/api/docs/export', {}); showToast(String(j.text || '온톨로지 파일을 내보냈습니다')); } catch (e: any) { showToast(e?.message || '온톨로지 파일을 내보내지 못했습니다'); }
  setRun({ kind: null }); syncNow();
}
const runText = (r: Run) => r.kind === 'scan' ? (r.total ? `문서를 읽는 중 ${n0(r.done)}/${n0(r.total)}건` : '폴더 스캔 중') : r.kind === 'read' ? `클로드가 읽는 중 ${n0(r.done)}/${n0(r.total)}건` : r.kind === 'export' ? '파일 저장 중' : '';

/* ---------- 파일 화면 위의 한 줄 ---------- */
export function DocsLine() {
  useV(); const r = useRun(), c = docStatsNow(), st = docsNow(), d = prefsOf(S.settings).connect.docs;
  if (!c.docs) return null;
  return <div className="dm-line"><span role="status">{r.kind ? runText(r) : `텍스트를 읽은 문서 ${n0(c.read)}건, 클로드가 읽은 문서 ${n0(c.claude)}건${c.gone ? `, 파일 없음 ${n0(c.gone)}건` : ''}${st?.at ? `. 마지막으로 스캔한 때는 ${when(st.at)}` : ''}`}</span>
    {SAMPLE ? <span className="note-ex">가상의 예시 문서입니다</span> : <>{d.on && d.folders.length ? <button className="btn sm" disabled={!!r.kind} onClick={() => scanDocs()}>지금 스캔</button> : null}<button className="btn sm" onClick={openSettings}><Ico k="gear" />설정</button></>}</div>;
}

/* ---------- 기록 창: 원본 파일 ---------- */
const WHY: Record<string, string> = { name: '이 형식(PDF, 한글 hwp)은 파일 이름과 폴더만 등록하고 텍스트는 읽지 않습니다.', big: '파일이 커서 파일 이름과 폴더만 등록했습니다.', empty: '텍스트를 찾지 못해 파일 이름과 폴더만 등록했습니다.', fail: '텍스트를 읽지 못해 파일 이름과 폴더만 등록했습니다.' };
const sizeText = (b: number) => b >= 1048576 ? `${(b / 1048576).toFixed(1)}MB` : b >= 1024 ? `${Math.round(b / 1024)}KB` : `${b}바이트`;
export function DocBox({ rec }: { rec: Rec }) {
  const sync = useSync(), s = srcOf(rec), [busy, setBusy] = useState(false);
  if (rec.kind !== FILE_KIND || !s) return null;
  const name = s.rel.slice(s.rel.lastIndexOf('/') + 1).normalize('NFC'), off = SAMPLE || sync === 'off';
  const state = s.gone ? '파일 없음: 마지막으로 스캔했을 때 이 파일을 찾지 못했습니다. 기록은 그대로 유지합니다.'
    : s.st === 0 ? WHY[s.why || 'fail'] || WHY.fail
    : s.st === 2 ? (s.redo ? '클로드가 읽은 뒤 파일이 변경되었습니다. 다시 읽을 문서로 표시했습니다.' : '클로드가 문서를 읽고 한 줄 요약과 주제를 작성했습니다.')
    : '규칙 단계까지 읽었습니다. 설정에서 클로드가 문서를 읽도록 하면 한 줄 요약과 주제가 추가됩니다.';
  const reveal = async () => { if (SAMPLE) { showToast('샘플 버전에서는 파인더를 열지 않습니다'); return; } setBusy(true); try { await post('/api/docs/reveal', { id: rec.id }); } catch (e: any) { showToast(e?.message || '파인더를 열지 못했습니다'); } setBusy(false); };
  return <div className="sh-sec dm-box"><h3>원본 파일</h3>
    <p className="dm-path"><b>{name}</b><span>{String(rec.props.dir || '')} 폴더, {sizeText(s.size)}, {fmt(String(rec.props.date || ''))}에 수정</span></p>
    <p className="note-ex">{state}{s.st >= 1 ? ` 본문에는 검색에 사용하는 앞부분만 발췌해 표시하며, 원본 파일은 수정하지 않습니다.${s.cut ? ' 긴 문서라 앞부분만 읽었습니다.' : ''}` : ''}</p>
    <div className="btns"><button className="btn" disabled={busy || off || !!s.gone} onClick={reveal}><Ico k="search" />파인더에서 보기</button></div></div>;
}

/* ---------- 지도 ----------
   점: 문서(채운 원, 색은 첫 주제), 주제(마름모), 사람(테두리만 있는 원), 조직(점선 테두리 원), 이어진 다른 기록(네모), 폴더(회색 네모. 켰을 때만). 선: 문서와 주제, 사람, 조직, 다른 문서, 다른 기록.
   점을 누르면 그 점과 이어진 점만 또렷하게 남는다(주제를 누르면 그 주제의 문서만). 같은 점을 한 번 더 누르면 문서와 기록은 열리고, 주제와 사람과 조직은 그 문서 목록이 열린다 */
interface View { k: number; tx: number; ty: number }
const mapOpt = { topics: true, people: true, orgs: true, recs: true, dirs: false, dir: '' }; // 앱을 닫기 전까지 기억한다
let dirsTried = false; // 선이 하나도 없는 지도(주제가 붙기 전)는 한 번 폴더로 묶어 보인다
const TYPE_NAME: Record<string, string> = { [N_TOPIC]: '주제', [N_PERSON]: '사람', [N_ORG]: '조직', [N_DIR]: '폴더' };
export function DocMap({ recs }: { recs: Rec[] }) {
  const v = useV(), box = useRef<HTMLDivElement>(null), layer = useRef<SVGGElement>(null), [size, setSize] = useState<[number, number]>([0, 0]), [view, setView] = useState<View | null>(null);
  const [opt, setOpt0] = useState({ ...mapOpt }), setOpt = (p: Partial<typeof mapOpt>) => { Object.assign(mapOpt, p); setOpt0({ ...mapOpt }); setFocus(null); };
  const [focus, setFocus] = useState<{ id: string; depth: number } | null>(null);
  const dirs = useMemo(() => mapDirs(recs), [recs]), dir = dirs.some(d => d[0] === opt.dir) ? opt.dir : '';
  const m = useMemo(() => docMap(recs, relationsNow(), { topics: opt.topics, people: opt.people, orgs: opt.orgs, recs: opt.recs, dirs: opt.dirs, dir }), [v, recs, opt, dir]), g = m.g, n = g.nodes.length;
  const sig = useMemo(() => g.nodes.map(x => x.id).join() + '|' + g.edges.map(e => e[0] + '-' + e[1]).join(), [g]);
  const lay = useMemo(() => layoutGraph(g), [sig]);
  const counts = useMemo(() => { const c: Record<string, number> = { doc: 0, [N_TOPIC]: 0, [N_PERSON]: 0, [N_ORG]: 0, [N_DIR]: 0, rec: 0 }; for (const x of g.nodes) c[x.kind === FILE_KIND ? 'doc' : x.kind in TYPE_NAME ? x.kind : 'rec']++; return c; }, [g]);
  const cur = useRef<View>({ k: 1, tx: 0, ty: 0 }), ptrs = useRef(new Map<number, { x: number; y: number }>()), ges = useRef<{ x: number; y: number; v: View; moved: number; d: number } | null>(null);
  const fi = focus ? g.nodes.findIndex(x => x.id === focus.id) : -1, near = useMemo(() => fi >= 0 ? nearSet(g, fi, focus!.depth) : null, [g, fi, focus?.depth]);
  const wider = useMemo(() => fi >= 0 && focus!.depth < 3 ? nearSet(g, fi, focus!.depth + 1).size > near!.size : false, [g, fi, focus?.depth, near]);
  useEffect(() => { if (focus && fi < 0) setFocus(null); }, [fi, focus]);
  useEffect(() => { if (!dirsTried && !opt.dirs && counts.doc > 1 && !g.edges.length) { dirsTried = true; setOpt({ dirs: true }); } }, [sig]);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight])); ro.observe(el); setSize([el.clientWidth, el.clientHeight]); return () => ro.disconnect(); }, []);
  const fit = (): View => { const [w, h] = size, bw = Math.max(40, lay.maxX - lay.minX), bh = Math.max(40, lay.maxY - lay.minY), k = Math.max(0.12, Math.min((w - 140) / bw, (h - 96) / bh, 1.6)); return { k, tx: w / 2 - (lay.minX + lay.maxX) / 2 * k, ty: h / 2 - 8 - (lay.minY + lay.maxY) / 2 * k }; };
  // 옮기고 확대하는 동안에는 묶음 하나의 변환만 바꾸고, 점이 많으면 이름표를 잠깐 감춘다(메모의 연결 지도와 같다)
  const put = (nv: View, commit = false) => { cur.current = nv; layer.current?.setAttribute('transform', `translate(${nv.tx} ${nv.ty}) scale(${nv.k})`); if (commit) { setView(nv); box.current?.removeAttribute('data-mv'); } else if (n > 150) box.current?.setAttribute('data-mv', ''); };
  useEffect(() => { if (size[0] && size[1]) put(fit(), true); }, [sig, size[0], size[1]]);
  const zoom = (f: number, cx = size[0] / 2, cy = size[1] / 2, commit = true) => { const o = cur.current, k = Math.max(0.12, Math.min(4, o.k * f)), r = k / o.k; put({ k, tx: cx - (cx - o.tx) * r, ty: cy - (cy - o.ty) * r }, commit); };
  useEffect(() => { const el = box.current; if (!el) return; let t: any; const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = el.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top, false); clearTimeout(t); t = setTimeout(() => put(cur.current, true), 160); }; el.addEventListener('wheel', wheel, { passive: false }); return () => { el.removeEventListener('wheel', wheel); clearTimeout(t); }; }, [size[0], size[1], n > 0]);
  const at = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = (p: { x: number; y: number }): number => { const c = cur.current, gx = (p.x - c.tx) / c.k, gy = (p.y - c.ty) / c.k, lim = (20 / c.k + 8) ** 2; let best = -1, bd = lim; for (let i = 0; i < n; i++) { const dx = lay.x[i] - gx, dy = lay.y[i] - gy, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } return best; };
  // 점 열기: 문서와 기록은 기록 창, 주제와 사람과 조직은 그 값이 붙은 문서 목록
  const openNode = (x: GNode, e?: { currentTarget: Element } | null) => {
    if (x.kind === N_TOPIC) openDrill({ title: `주제: ${x.title}`, kind: FILE_KIND, filters: [{ key: 'tags', op: 'has', value: x.title }] }, e);
    else if (x.kind === N_PERSON) openDrill({ title: `사람: ${x.title}`, kind: FILE_KIND, filters: [{ key: 'people', op: 'has', value: x.title }] }, e);
    else if (x.kind === N_ORG) openDrill({ title: `조직: ${x.title}`, kind: FILE_KIND, filters: [{ key: 'orgs', op: 'has', value: x.title }] }, e);
    else if (x.kind === N_DIR) openDrill({ title: `폴더: ${x.id.slice(1)}`, kind: FILE_KIND, filters: [{ key: 'dir', op: 'is', value: x.id.slice(1) }] }, e);
    else openRec(x.id);
  };
  const tap = (i: number) => { const x = g.nodes[i]; if (focus?.id === x.id) openNode(x); else setFocus({ id: x.id, depth: 1 }); };
  const down = (e: React.PointerEvent) => { if ((e.target as Element).closest('button')) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, at(e)); const ps = [...ptrs.current.values()];
    ges.current = { x: ps.length === 2 ? (ps[0].x + ps[1].x) / 2 : ps[0].x, y: ps.length === 2 ? (ps[0].y + ps[1].y) / 2 : ps[0].y, v: { ...cur.current }, moved: ps.length === 2 ? 99 : ges.current?.moved || 0, d: ps.length === 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1 : 0 }; };
  const move = (e: React.PointerEvent) => { const s = ges.current; if (!s || !ptrs.current.has(e.pointerId)) return; ptrs.current.set(e.pointerId, at(e)); const ps = [...ptrs.current.values()];
    if (ps.length >= 2 && s.d) { const mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2, k = Math.max(0.12, Math.min(4, s.v.k * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / s.d)), r = k / s.v.k; put({ k, tx: mx - (s.x - s.v.tx) * r, ty: my - (s.y - s.v.ty) * r }); }
    else { const dx = ps[0].x - s.x, dy = ps[0].y - s.y; s.moved = Math.max(s.moved, Math.abs(dx), Math.abs(dy)); if (s.moved > 5) put({ k: s.v.k, tx: s.v.tx + dx, ty: s.v.ty + dy }); } };
  const up = (e: React.PointerEvent) => { const s = ges.current, p = ptrs.current.get(e.pointerId); if (!s || !p) return; ptrs.current.delete(e.pointerId);
    if (ptrs.current.size) { const q = [...ptrs.current.values()][0]; ges.current = { x: q.x, y: q.y, v: { ...cur.current }, moved: 99, d: 0 }; return; }
    ges.current = null; if (s.moved <= 5) { const i = hit(p); if (i >= 0) { tap(i); return; } if (focus) setFocus(null); } put(cur.current, true); };
  const k = view?.k || 1, kq = Math.round(k * 20) / 20, isDoc = (x: GNode) => x.kind === FILE_KIND, named = (x: GNode) => x.kind in TYPE_NAME;
  const rad = (x: GNode) => x.kind === N_TOPIC ? Math.min(13, 6 + x.deg * 0.7) : isDoc(x) ? Math.min(9, 4.5 + x.deg * 0.5) : Math.min(9, 4.5 + x.deg * 0.6);
  // 이름표: 주제를 먼저, 그다음 연결이 많은 점부터. 이미 놓은 이름표와 겹치면 건너뛴다. 점을 눌렀으면 이어진 점의 이름표만 놓는다
  const labels = useMemo(() => { const order = g.nodes.map((_, i) => i).sort((a, b) => Number(g.nodes[b].kind === N_TOPIC) - Number(g.nodes[a].kind === N_TOPIC) || Number(named(g.nodes[b])) - Number(named(g.nodes[a])) || g.nodes[b].deg - g.nodes[a].deg || a - b), placed: number[][] = [], set = new Set<number>(), lim = kq >= 0.9 ? 180 : 70;
    for (const i of order) { if (set.size >= lim) break; if (near && !near.has(i)) continue; const w = [...cut(g.nodes[i].title, 14)].length * 10.5 + 8, cx = lay.x[i] * kq, cy = (lay.y[i] + rad(g.nodes[i])) * kq + 12, b = [cx - w / 2, cy - 10, cx + w / 2, cy + 6];
      if (placed.some(q => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]))) continue; placed.push(b); set.add(i); }
    return set; }, [g, lay, kq, near]);
  const dimI = (i: number) => !!near && !near.has(i), fs = 11.5 / k, fnode = fi >= 0 ? g.nodes[fi] : null;
  const chip = (key: 'topics' | 'people' | 'orgs' | 'recs' | 'dirs', name: string, c: number) => <button className="chip" aria-pressed={opt[key]} onClick={() => setOpt({ [key]: !opt[key] })}><i className={'dm-k dm-k-' + key} />{name}{opt[key] ? <span className="cn">{n0(c)}</span> : null}</button>;
  const shape = (x: GNode, i: number) => {
    const cls = 'zc' + (dimI(i) ? ' dim' : '') + (i === fi ? ' zf' : ''), r = rad(x), cx = lay.x[i], cy = lay.y[i], a11y = n <= 80 ? { tabIndex: 0, role: 'button', 'aria-label': `${TYPE_NAME[x.kind] || (isDoc(x) ? '문서' : S.kinds.get(x.kind)?.name || '기록')} ${x.title}`, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') tap(i); } } : {};
    if (x.kind === N_TOPIC) return <rect key={x.id} data-nid={x.id} className={cls + ' dm-t'} x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={2.5} transform={`rotate(45 ${cx} ${cy})`} style={{ fill: hueOf(x.title) }} {...a11y}><title>{x.title}</title></rect>;
    if (x.kind === N_PERSON || x.kind === N_ORG) return <circle key={x.id} data-nid={x.id} className={cls + ' o dm-n' + (x.kind === N_ORG ? ' dm-o' : '')} cx={cx} cy={cy} r={r} {...a11y}><title>{x.title}</title></circle>;
    if (x.kind === N_DIR) return <rect key={x.id} data-nid={x.id} className={cls + ' dm-d'} x={cx - r} y={cy - r * 0.8} width={r * 2} height={r * 1.6} rx={3} {...a11y}><title>{x.title}</title></rect>;
    if (!isDoc(x)) return <rect key={x.id} data-nid={x.id} className={cls + ' o dm-r'} x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={2} style={{ stroke: `oklch(var(--tint-solid) ${kindHue(S.kinds.get(x.kind))})` }} {...a11y}><title>{x.title}</title></rect>;
    return <circle key={x.id} data-id={x.id} className={cls} cx={cx} cy={cy} r={r} style={{ fill: hueOf(x.tag) }} {...a11y}><title>{x.title}</title></circle>;
  };
  return <div className="zwrap dm">
    <div className="zleg" role="group" aria-label="지도에 표시할 점"><span className="note-ex">점</span><span className="chip dm-doc"><i className="dm-k dm-k-doc" />문서<span className="cn">{n0(counts.doc)}</span></span>
      {chip('topics', '주제', counts[N_TOPIC])}{chip('people', '사람', counts[N_PERSON])}{chip('orgs', '조직', counts[N_ORG])}{chip('recs', '연결된 기록', counts.rec)}{chip('dirs', '폴더', counts[N_DIR])}
      {dirs.length > 1 ? <Select cls="tool" prefix="폴더" label="폴더" value={dir} none="전체" options={dirs.map(([d, c]) => [d, `${d} ${n0(c)}`] as [string, string])} onChange={x => setOpt({ dir: x || '' })} /> : null}</div>
    <div className="zmap" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg role="group" aria-label={`문서 지도. 문서 ${counts.doc}건, 주제 ${counts[N_TOPIC]}개, 선 ${g.edges.length}개`}><g ref={layer} transform={view ? `translate(${view.tx} ${view.ty}) scale(${view.k})` : undefined} style={view ? undefined : { opacity: 0 }}>
        <g className="zes">{g.edges.map(([a, b], i) => <line key={i} className={dimI(a) || dimI(b) ? 'ze dim' : near ? 'ze on' : 'ze'} x1={lay.x[a]} y1={lay.y[a]} x2={lay.x[b]} y2={lay.y[b]} />)}</g>
        {g.nodes.map(shape)}
        {g.nodes.map((x, i) => labels.has(i) && !dimI(i) ? <text key={x.id} className={'zt' + (named(x) || i === fi ? ' zf' : '')} x={lay.x[i]} y={lay.y[i] + rad(x) * (x.kind === N_TOPIC ? 1.42 : 1) + fs * 1.15} fontSize={fs} textAnchor="middle">{cut(x.title, 14)}</text> : null)}
      </g></svg>
      {fnode ? <div className="zfoc" role="group" aria-label="선택한 점">
        <div className="zfoc-t"><b>{cut(fnode.title, 22)}</b><span>{TYPE_NAME[fnode.kind] || (isDoc(fnode) ? '문서' : S.kinds.get(fnode.kind)?.name || '기록')}, {focus!.depth === 1 ? `직접 연결된 점 ${n0(near!.size - 1)}개` : `${focus!.depth}단계 이내의 점 ${n0(near!.size - 1)}개`}</span></div>
        <div className="zfoc-b"><button className="btn sm p" onClick={e => openNode(fnode, e)}>{named(fnode) ? '문서 목록' : '열기'}</button>
          <button className="btn sm" disabled={!wider} onClick={() => setFocus({ id: fnode.id, depth: focus!.depth + 1 })}>한 단계 더 보기</button>
          {focus!.depth > 1 ? <button className="btn sm" onClick={() => setFocus({ id: fnode.id, depth: focus!.depth - 1 })}>좁히기</button> : null}
          <button className="btn rnd sm" aria-label="선택 해제" onClick={() => setFocus(null)}><Ico k="x" /></button></div></div> : null}
      <div className="zctl"><button className="btn rnd" aria-label="확대" onClick={() => zoom(1.35)}><Ico k="plus" /></button><button className="btn rnd" aria-label="축소" onClick={() => zoom(1 / 1.35)}><Ico k="minus" /></button><button className="btn sm" onClick={() => put(fit(), true)}>전체 보기</button></div>
    </div>
    <p className="cal-leg">문서 {n0(m.shown)}건{m.shown < m.total ? `(조건에 맞는 ${n0(m.total)}건 중 최근에 수정한 문서만)` : ''}, 선 {n0(g.edges.length)}개. 채워진 원은 문서이고 색은 첫 주제를 따릅니다. 마름모는 주제, 테두리만 있는 원은 사람, 점선 원은 조직, 네모는 문서와 이어진 다른 기록, 회색 네모는 폴더입니다. 점을 누르면 그 점과 이어진 점만 또렷하게 남고, 한 번 더 누르면 문서가 열리거나 그 주제의 문서 목록이 열립니다. 끌어서 옮기거나 두 손가락으로 벌려 확대할 수 있습니다.</p>
  </div>;
}

/* ---------- 설정 > 자료: 폴더의 문서 넣기 ---------- */
const saveDocs = (patch: Partial<DocsSet>) => { const p = prefsOf(S.settings); saveSettings({ connect: { ...p.connect, docs: { ...p.connect.docs, ...patch } } }); };
const getJson = async (path: string) => { const r = await fetch(path, { headers: authHeaders() }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || String(r.status)); return j; };
interface FolderInfo { text: string; ok: boolean; n: number; over: boolean; error: string }
export function DocsSettings() {
  useV();
  const sync = useSync(), r = useRun(), d = prefsOf(S.settings).connect.docs, st = docsNow(), c = docStatsNow(), off = !SAMPLE && sync === 'off', input = useRef<HTMLInputElement>(null);
  const [info, setInfo] = useState<{ folders: FolderInfo[]; error?: string } | null>(null), [tick, again] = useState(0), key = d.folders.join('\n');
  useEffect(() => { if (!d.on || off || SAMPLE || !d.folders.length) { setInfo(null); return; } let live = true; setInfo(null);
    getJson('/api/docs/check').then(j => { if (live) setInfo({ folders: j.folders || [] }); }, e => { if (live) setInfo({ folders: [], error: e?.message || '폴더를 확인하지 못했습니다' }); });
    return () => { live = false; }; }, [d.on, off, key, tick]);
  const add = () => { const el = input.current, t = cleanRootText(el?.value || ''); if (!el) return;
    if (!t) { showToast('폴더 경로를 /Users/로 시작하는 전체 경로나 ~/Documents/폴더 이름처럼 입력해 주세요. 점으로 시작하는 폴더는 추가할 수 없습니다'); return; }
    if (d.folders.includes(t)) { showToast('이미 추가한 폴더입니다'); return; }
    if (d.folders.length >= ROOT_MAX) { showToast(`폴더는 ${ROOT_MAX}개까지 추가할 수 있습니다`); return; }
    saveDocs({ folders: [...d.folders, t] }); el.value = ''; showToast('폴더를 추가했습니다. 지금 스캔을 누르면 문서를 읽습니다'); };
  const drop = (f: string) => { saveDocs({ folders: d.folders.filter(x => x !== f) }); showToast('폴더를 목록에서 삭제했습니다. 이미 등록한 문서 기록은 그대로 유지합니다'); };
  const fi = (f: string) => info?.folders.find(x => x.text === f), sample = SAMPLE && recsOf(FILE_KIND).length > 0;
  return <section className="pl dm-set"><div className="shead"><div><h2>폴더의 문서 추가</h2>
    <p>이 맥의 폴더에 있는 문서를 파일 기록으로 추가해 다른 기록과 연결합니다. 추가한 폴더 아래의 문서(마크다운, 텍스트, 웹 문서, 워드, 파워포인트, 엑셀, 한글 hwpx)만 읽으며, 원본 파일을 수정하거나 삭제하지 않습니다. PDF와 한글 hwp는 파일 이름과 폴더만 등록합니다. 기본 설정은 꺼져 있습니다.</p></div>
    <Sw on={d.on} label="폴더의 문서 추가" onChange={v => saveDocs({ on: v })} /></div>
    {d.on ? <>
      {SAMPLE ? <p className="note-ex">샘플 버전에서는 폴더를 읽지 않고, 가상의 예시 문서로 작동 방식만 보여 줍니다.</p> : off ? <p className="note-ex">맥에서 결 앱을 켜면 사용할 수 있습니다.</p> : null}
      <div className="trow"><div className="o"><b>읽을 폴더</b><small>{ROOT_MAX}개까지 추가할 수 있습니다. 홈 폴더 밖과 라이브러리 폴더, 점으로 시작하는 폴더는 읽지 않습니다</small>
        {d.folders.length ? <ul className="dm-fl">{d.folders.map(f => { const x = fi(f); return <li key={f}><span className="dm-fp">{f}</span><small role="status">{SAMPLE || off ? '' : !info ? '확인하는 중' : info.error ? info.error : !x ? '' : x.ok ? `문서 ${n0(x.n)}건${x.over ? ' 이상' : ''}` : x.error}</small><button className="btn sm" aria-label={`${f} 폴더 삭제`} onClick={() => drop(f)}>빼기</button></li>; })}</ul> : null}
        <div className="dm-add"><input ref={input} className="cin wide" type="text" defaultValue="" placeholder="~/Documents/폴더 이름" aria-label="추가할 폴더 경로" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') add(); }} /><button className="btn sm" onClick={add}>폴더 추가</button>{info && !off && !SAMPLE ? <button className="btn sm" onClick={() => again(x => x + 1)}>다시 확인</button> : null}</div></div></div>
      <div className="trow"><div className="o"><b>상태</b><small role="status">{r.kind === 'scan' ? runText(r) : `문서 ${n0(c.docs)}건, 텍스트를 읽은 문서 ${n0(c.read)}건, 클로드가 읽은 문서 ${n0(c.claude)}건${c.gone ? `, 파일 없음 ${n0(c.gone)}건` : ''}. ${st?.at ? `마지막으로 스캔한 때는 ${when(st.at)}${st.ok ? '' : `, 스캔하지 못했습니다: ${st.text}`}` : '아직 스캔한 적이 없습니다'}.`}</small></div>
        <div className="ctl">{r.kind === 'scan' ? <button className="btn sm" onClick={() => setRun({ stop: true })}>멈추기</button> : <><button className="btn sm" disabled={!!r.kind || off || (!SAMPLE && !d.folders.length)} onClick={() => scanDocs()}>지금 스캔</button><button className="btn sm" disabled={!!r.kind || off || !c.docs || SAMPLE} onClick={() => scanDocs(true)}>전부 다시 읽기</button></>}</div></div>
      <div className="trow"><div className="o"><b>클로드로 읽기</b><small role="status">{r.kind === 'read' ? runText(r) : `클로드가 아직 읽지 않은 문서 ${n0(c.todo)}건${c.redo ? `(바뀌어서 다시 읽을 문서 ${n0(c.redo)}건 포함)` : ''}. 문서의 앞부분을 클로드에게 보내 한 줄 요약, 주제, 사람과 조직 이름을 받습니다. 버튼을 누를 때만 읽고 자동으로 읽지 않습니다`}</small></div>
        <div className="ctl">{r.kind === 'read' ? <button className="btn sm" onClick={() => setRun({ stop: true })}>멈추기</button> : <><Select cls="tool" prefix="한 번에" label="한 번에 읽을 건수" value={String(d.per)} options={READ_RUNS.map(x => [String(x), `${x}건`] as [string, string])} onChange={x => saveDocs({ per: Number(x) || READ_RUNS[0] })} /><button className="btn sm" disabled={!!r.kind || off || !c.todo || SAMPLE} onClick={readDocs}>클로드로 읽기</button></>}</div></div>
      <div className="trow"><div className="o"><b>온톨로지 파일</b><small role="status">{r.kind === 'export' ? runText(r) : `결 폴더의 온톨로지 폴더에 graph.json과 온톨로지 요약.md를 저장합니다. 스캔과 클로드 읽기가 끝나면 다시 저장하며, 파일을 수정해도 앱에는 반영되지 않습니다. ${st?.exp ? (st.exp.ok ? `마지막으로 내보낸 때는 ${when(st.exp.at)}` : `내보내지 못했습니다: ${st.exp.text}`) : '아직 내보낸 적이 없습니다'}.`}</small></div>
        <div className="ctl"><button className="btn sm" disabled={!!r.kind || off || !c.docs || SAMPLE} onClick={exportDocs}>파일로 내보내기</button>{c.docs ? <button className="btn sm" onClick={() => go('k/' + FILE_KIND)}>파일 화면 열기</button> : null}</div></div>
      <p className="note-ex">{sample ? '예시 문서는 가상의 문서입니다. ' : ''}스캔은 클로드 없이 규칙으로만 합니다. 수정한 때와 크기가 그대로인 문서는 건너뛰고, 마크다운의 [[제목]]과 다른 파일을 가리키는 링크로 문서끼리 연결하며, 이미 있는 사람, 회사, 프로젝트 기록의 이름이 문서에 나오면 그 기록과 연결합니다. 켜 두면 맥에서 결 앱을 켜 둔 동안 하루에 한 번 자동으로 스캔합니다. 없어진 파일의 기록은 지우지 않고 파일 없음으로 표시합니다. 넣은 문서는 파일 화면의 표와 지도, 태그, 사람과 장소, 온톨로지 화면에 나타나고, 오늘 화면과 인사이트에는 세지 않습니다.</p>
    </> : null}
  </section>;
}
