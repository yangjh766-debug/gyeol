// 온톨로지 화면의 「실체」 보기(계산은 world.ts). 사람, 조직, 일, 장소, 자료를 점으로, 같은 기록에 함께 나온 것을 선으로 그린다.
// 그리는 틀과 손짓(끌어 옮기기, 두 손가락 확대, 점을 누르면 이어진 점만 또렷하게)은 메모의 연결 지도, 문서 지도와 같다(.zmap, .zc, .ze, .zt). 점의 모양만 wm-로 더했다.
// 점을 누르면 지도 아래에 그 실체와 함께 나온 것과 얽힌 기록이 최근 것부터 나온다
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt } from './model';
import { allRecs, namesNow, S, useV } from './store';
import { GNode, layoutGraph, nearSet } from './zettel';
import { ENT_HUE, ENT_NAME, ENT_TYPES, EntType, entView, worldGraph, worldOf } from './world';
import { recall, remember } from './device';
import { Ico, openRec, setUI } from './ui';
import { Empty } from './ui';

type View = { k: number; tx: number; ty: number };
const n0 = (x: number) => x.toLocaleString('ko-KR');
const cut = (s: string, n: number) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };
const fill = (t: EntType) => `oklch(var(--tint-solid) ${ENT_HUE[t]})`;
let keepFocus: string | null = null; // 보고 있던 점은 앱을 닫기 전까지만 기억한다

export function WorldMap() {
  const v = useV(), box = useRef<HTMLDivElement>(null), layer = useRef<SVGGElement>(null), [size, setSize] = useState<[number, number]>([0, 0]), [view, setView] = useState<View | null>(null);
  const [off, setOff0] = useState<EntType[]>(() => recall<EntType[]>('world-off', [])), setOff = (x: EntType[]) => { remember('world-off', x); setOff0(x); };
  const [focus, setFocus0] = useState<string | null>(keepFocus), setFocus = (id: string | null) => { keepFocus = id; setFocus0(id); };
  const all = useMemo(() => worldOf(allRecs(), S.kinds, namesNow()), [v]);
  const w = useMemo(() => off.length ? worldOf(allRecs(), S.kinds, namesNow(), { types: new Set(ENT_TYPES.filter(t => !off.includes(t))) }) : all, [all, off]);
  const g = useMemo(() => worldGraph(w), [w]), n = g.nodes.length;
  const sig = useMemo(() => g.nodes.map(x => x.id).join() + '|' + g.edges.map(e => e[0] + '-' + e[1]).join(), [g]);
  const lay = useMemo(() => layoutGraph(g), [sig]);
  const counts = useMemo(() => { const c = Object.fromEntries(ENT_TYPES.map(t => [t, 0])) as Record<EntType, number>; for (const e of all.ents) c[e.type]++; return c; }, [all]);
  const cur = useRef<View>({ k: 1, tx: 0, ty: 0 }), ptrs = useRef(new Map<number, { x: number; y: number }>()), ges = useRef<{ x: number; y: number; v: View; moved: number; d: number } | null>(null);
  const fi = focus ? g.nodes.findIndex(x => x.id === focus) : -1, near = useMemo(() => fi >= 0 ? nearSet(g, fi, 1) : null, [g, fi]);
  const fv = useMemo(() => fi >= 0 ? entView(w, fi, id => S.recs.get(id)) : null, [w, fi, v]);
  useEffect(() => { if (focus && fi < 0) setFocus(null); }, [fi, focus]);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight])); ro.observe(el); setSize([el.clientWidth, el.clientHeight]); return () => ro.disconnect(); }, [n > 0]);
  const fit = (): View => { const [bw0, bh0] = size, bw = Math.max(40, lay.maxX - lay.minX), bh = Math.max(40, lay.maxY - lay.minY), k = Math.max(0.12, Math.min((bw0 - 140) / bw, (bh0 - 96) / bh, 1.6)); return { k, tx: bw0 / 2 - (lay.minX + lay.maxX) / 2 * k, ty: bh0 / 2 - 8 - (lay.minY + lay.maxY) / 2 * k }; };
  const put = (nv: View, commit = false) => { cur.current = nv; layer.current?.setAttribute('transform', `translate(${nv.tx} ${nv.ty}) scale(${nv.k})`); if (commit) { setView(nv); box.current?.removeAttribute('data-mv'); } else if (n > 150) box.current?.setAttribute('data-mv', ''); };
  useEffect(() => { if (size[0] && size[1]) put(fit(), true); }, [sig, size[0], size[1]]);
  const zoom = (f: number, cx = size[0] / 2, cy = size[1] / 2, commit = true) => { const o = cur.current, k = Math.max(0.12, Math.min(4, o.k * f)), r = k / o.k; put({ k, tx: cx - (cx - o.tx) * r, ty: cy - (cy - o.ty) * r }, commit); };
  useEffect(() => { const el = box.current; if (!el) return; let t: any; const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = el.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top, false); clearTimeout(t); t = setTimeout(() => put(cur.current, true), 160); }; el.addEventListener('wheel', wheel, { passive: false }); return () => { el.removeEventListener('wheel', wheel); clearTimeout(t); }; }, [size[0], size[1], n > 0]);
  const at = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = (p: { x: number; y: number }): number => { const c = cur.current, gx = (p.x - c.tx) / c.k, gy = (p.y - c.ty) / c.k, lim = (20 / c.k + 8) ** 2; let best = -1, bd = lim; for (let i = 0; i < n; i++) { const dx = lay.x[i] - gx, dy = lay.y[i] - gy, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } return best; };
  const tap = (i: number) => setFocus(g.nodes[i].id === focus ? null : g.nodes[i].id);
  const down = (e: React.PointerEvent) => { if ((e.target as Element).closest('button')) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, at(e)); const ps = [...ptrs.current.values()];
    ges.current = { x: ps.length === 2 ? (ps[0].x + ps[1].x) / 2 : ps[0].x, y: ps.length === 2 ? (ps[0].y + ps[1].y) / 2 : ps[0].y, v: { ...cur.current }, moved: ps.length === 2 ? 99 : ges.current?.moved || 0, d: ps.length === 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1 : 0 }; };
  const move = (e: React.PointerEvent) => { const s = ges.current; if (!s || !ptrs.current.has(e.pointerId)) return; ptrs.current.set(e.pointerId, at(e)); const ps = [...ptrs.current.values()];
    if (ps.length >= 2 && s.d) { const mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2, k = Math.max(0.12, Math.min(4, s.v.k * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / s.d)), r = k / s.v.k; put({ k, tx: mx - (s.x - s.v.tx) * r, ty: my - (s.y - s.v.ty) * r }); }
    else { const dx = ps[0].x - s.x, dy = ps[0].y - s.y; s.moved = Math.max(s.moved, Math.abs(dx), Math.abs(dy)); if (s.moved > 5) put({ k: s.v.k, tx: s.v.tx + dx, ty: s.v.ty + dy }); } };
  const up = (e: React.PointerEvent) => { const s = ges.current, p = ptrs.current.get(e.pointerId); if (!s || !p) return; ptrs.current.delete(e.pointerId);
    if (ptrs.current.size) { const q = [...ptrs.current.values()][0]; ges.current = { x: q.x, y: q.y, v: { ...cur.current }, moved: 99, d: 0 }; return; }
    ges.current = null; if (s.moved <= 5) { const i = hit(p); if (i >= 0) { tap(i); return; } if (focus) setFocus(null); } put(cur.current, true); };
  const k = view?.k || 1, kq = Math.round(k * 20) / 20, rad = (x: GNode) => Math.min(15, 6 + Math.sqrt(x.deg) * 2.2);
  // 이름표: 얽힌 것이 많은 점부터. 이미 놓은 이름표와 겹치면 건너뛴다. 점을 눌렀으면 이어진 점의 이름표만 놓는다
  const labels = useMemo(() => { const order = g.nodes.map((_, i) => i).sort((a, b) => g.nodes[b].deg - g.nodes[a].deg || a - b), placed: number[][] = [], set = new Set<number>();
    for (const i of order) { if (set.size >= 160) break; if (near && !near.has(i)) continue; const wd = [...cut(g.nodes[i].title, 12)].length * 11 + 8, cx = lay.x[i] * kq, cy = (lay.y[i] + rad(g.nodes[i])) * kq + 12, b = [cx - wd / 2, cy - 10, cx + wd / 2, cy + 6];
      if (placed.some(q => !(b[2] < q[0] || b[0] > q[2] || b[3] < q[1] || b[1] > q[3]))) continue; placed.push(b); set.add(i); }
    return set; }, [g, lay, kq, near]);
  const dimI = (i: number) => !!near && !near.has(i), fs = 12 / k;
  const shape = (x: GNode, i: number) => {
    const t = x.kind as EntType, cls = 'zc wm-' + t + (dimI(i) ? ' dim' : '') + (i === fi ? ' zf' : ''), r = rad(x), cx = lay.x[i], cy = lay.y[i], st = { fill: fill(t) };
    const a11y = n <= 120 ? { tabIndex: 0, role: 'button', 'aria-label': `${ENT_NAME[t]} ${x.title}, 함께 등장한 기록 ${x.deg}건`, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') tap(i); } } : {};
    if (t === 'work') return <rect key={x.id} data-nid={x.id} className={cls} x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={r * 0.28} transform={`rotate(45 ${cx} ${cy})`} style={st} {...a11y}><title>{x.title}</title></rect>;
    if (t === 'org' || t === 'file') return <rect key={x.id} data-nid={x.id} className={cls} x={cx - r * 0.9} y={cy - r * 0.9} width={r * 1.8} height={r * 1.8} rx={t === 'file' ? 2 : r * 0.35} style={st} {...a11y}><title>{x.title}</title></rect>;
    return <circle key={x.id} data-nid={x.id} className={cls} cx={cx} cy={cy} r={r} style={st} {...a11y}><title>{x.title}</title></circle>;
  };
  if (!all.ents.length) return <Empty title="아직 연결된 사람, 일, 장소가 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>일정에 만난 사람과 장소를 적거나, 업무에 담당자와 프로젝트를 지정하거나, 클로드와 한 일을 작업 기록에 적으면 여기에 점과 선으로 표시됩니다.</Empty>;
  const chip = (t: EntType) => <button key={t} className="chip" aria-pressed={!off.includes(t)} disabled={!counts[t]} onClick={() => setOff(off.includes(t) ? off.filter(x => x !== t) : [...off, t])}><i style={{ background: fill(t) }} className={'wm-k wm-k-' + t} />{ENT_NAME[t]}<span className="cn">{n0(counts[t])}</span></button>;
  const top = !fv ? g.nodes.map((x, i) => ({ x, i })).filter(o => o.x.deg > 0).sort((a, b) => b.x.deg - a.x.deg).slice(0, 12) : [];
  return <div className="zwrap wm">
    <div className="zleg" role="group" aria-label="지도에 표시할 점"><span className="note-ex">점</span>{ENT_TYPES.map(chip)}</div>
    <div className="zmap" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg role="group" aria-label={`관계 지도. 점 ${n}개, 선 ${g.edges.length}개`}><g ref={layer} transform={view ? `translate(${view.tx} ${view.ty}) scale(${view.k})` : undefined} style={view ? undefined : { opacity: 0 }}>
        <g className="zes">{w.links.map((l, i) => <line key={i} className={dimI(l.a) || dimI(l.b) ? 'ze dim' : near ? 'ze on' : 'ze'} style={{ strokeWidth: Math.min(4, 0.8 + l.n * 0.6) }} x1={lay.x[l.a]} y1={lay.y[l.a]} x2={lay.x[l.b]} y2={lay.y[l.b]} />)}</g>
        {g.nodes.map(shape)}
        {g.nodes.map((x, i) => labels.has(i) && !dimI(i) ? <text key={x.id} className={'zt' + (i === fi ? ' zf' : '')} x={lay.x[i]} y={lay.y[i] + rad(x) * (x.kind === 'work' ? 1.42 : 1) + fs * 1.15} fontSize={fs} textAnchor="middle">{cut(x.title, 12)}</text> : null)}
      </g></svg>
      <div className="zctl"><button className="btn rnd" aria-label="확대" onClick={() => zoom(1.35)}><Ico k="plus" /></button><button className="btn rnd" aria-label="축소" onClick={() => zoom(1 / 1.35)}><Ico k="minus" /></button><button className="btn sm" onClick={() => put(fit(), true)}>전체 보기</button></div>
    </div>
    {fv ? <section className="wm-p" aria-label={`${fv.ent.name}의 관계`}>
      <div className="wm-h"><i style={{ background: fill(fv.ent.type) }} className={'wm-k wm-k-' + fv.ent.type} /><div><b>{fv.ent.name}</b><span>{ENT_NAME[fv.ent.type]}, 관련 기록 {n0(fv.recs.length)}건, 함께 등장한 항목 {n0(fv.near.length)}개</span></div>
        {fv.ent.own && S.recs.get(fv.ent.own) ? <button className="btn sm" onClick={() => openRec(fv.ent.own!)}>기록 열기</button> : null}<button className="btn rnd sm" aria-label="선택 해제" onClick={() => setFocus(null)}><Ico k="x" /></button></div>
      {fv.near.length ? <div className="wm-n" role="group" aria-label="함께 등장한 항목">{fv.near.slice(0, 24).map(o => <button key={o.ent.id} className="chip" onClick={() => setFocus(o.ent.id)}><i style={{ background: fill(o.ent.type) }} className={'wm-k wm-k-' + o.ent.type} />{cut(o.ent.name, 16)}<span className="cn">{n0(o.n)}</span></button>)}</div> : <p className="note-ex">아직 다른 항목과 함께 등장한 기록이 없습니다.</p>}
      <div className="wm-r">{fv.recs.slice(0, 30).map(r => <div key={r.id} className="trow"><button className="o" onClick={() => openRec(r.id)}><b>{r.title || '제목 없음'}</b><small>{[r.props.date ? fmt(r.props.date) : '', S.kinds.get(r.kind)?.name || ''].filter(Boolean).join(', ')}</small></button></div>)}
        {fv.recs.length > 30 ? <p className="note-ex">최근 30건만 표시합니다. 전체 {n0(fv.recs.length)}건.</p> : null}</div>
    </section> : <section className="wm-p" aria-label="연결이 많은 항목">
      <div className="wm-h"><div><b>연결이 많은 항목</b><span>점을 누르면 함께 등장한 항목과 관련 기록을 볼 수 있습니다</span></div></div>
      <div className="wm-n" role="group" aria-label="연결이 많은 항목">{top.map(o => <button key={o.x.id} className="chip" onClick={() => setFocus(o.x.id)}><i style={{ background: fill(o.x.kind as EntType) }} className={'wm-k wm-k-' + o.x.kind} />{cut(o.x.title, 16)}<span className="cn">{n0(o.x.deg)}</span></button>)}</div>
    </section>}
    <p className="cal-leg">점 {n0(w.shown)}개{w.shown < w.total ? `(전체 ${n0(w.total)}개 중 연결이 많은 항목만)` : ''}, 선 {n0(w.links.length)}개. 원은 사람과 장소, 둥근 네모는 조직, 마름모는 일(프로젝트와 다른 것과 이어진 할 일, 업무), 작은 네모는 클로드와 일하며 만들거나 고친 자료입니다. 같은 기록에 함께 등장하면 선으로 연결되고, 함께 등장한 기록이 많을수록 선이 굵습니다.</p>
  </div>;
}
