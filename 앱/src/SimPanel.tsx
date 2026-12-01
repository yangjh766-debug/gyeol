// 시뮬레이션 화면: 조절할 것들(막대와 버튼)과, 지금 추세와 조절한 뒤를 나란히 그린 차트. 계산은 sim.ts에 있고 여기서는 틀(SimModel)만 안다.
// 가계부와 운동이 같은 화면을 쓴다. 차트는 SVG로 직접 그린다: 실제 값은 먹색 실선, 지금 추세는 점선, 조절한 뒤는 강조색 실선.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, won } from './model';
import { baseValues, futureDays, goalOf, Lever, leverDiff, leverText, project, SimModel, simText, stepLever } from './sim';
import { Goal } from './prefs';
import { Ico, openDrill } from './ui';

const f1 = (n: number) => (Math.round(n * 10) / 10).toLocaleString('ko-KR');
function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, []);
  return [ref, w];
}
// 축에 적는 짧은 값: 1,250,000은 125만
const short = (n: number, unit: string) => unit !== '원' ? f1(n) : n >= 10000 ? `${f1(n / 10000)}만` : Math.round(n).toLocaleString('ko-KR');
const full = (n: number, unit: string) => unit === '원' ? won(n) : `${f1(n)}${unit}`;

function Chart({ m, v }: { m: SimModel; v: Record<string, number> }) {
  const [box, W] = useWidth(), [hov, setHov] = useState<number | null>(null);
  const base = useMemo(() => project(m), [m]), next = useMemo(() => project(m, v), [m, v]);
  const n = m.days.length, H = W < 480 ? 220 : 260, padL = 6, padR = W < 480 ? 86 : 112, padT = 18, padB = 26, iw = Math.max(10, W - padL - padR), ih = H - padT - padB;
  const top = Math.max(base[n - 1] || 0, next[n - 1] || 0, m.limit || 0, 1) * 1.1, x = (i: number) => padL + (n > 1 ? i / (n - 1) : 0) * iw, y = (val: number) => padT + ih - val / top * ih;
  const s = m.start, from = Math.max(0, s), line = (a: number[], i0: number, i1: number) => a.slice(i0, i1 + 1).map((val, i) => `${i ? 'L' : 'M'}${x(i0 + i).toFixed(1)} ${y(val).toFixed(1)}`).join('');
  // 앞으로의 선은 실제 값이 있으면 그 마지막 날에서, 없으면 첫날에서 시작한다
  const fut = (a: number[]) => line(a, from, n - 1);
  const moved = Math.abs((next[n - 1] || 0) - (base[n - 1] || 0)) > (m.unit === '원' ? 500 : 0.05);
  const band = moved ? `${fut(base)}L${[...next.slice(from)].reverse().map((val, i) => `${x(n - 1 - i).toFixed(1)} ${y(val).toFixed(1)}`).join('L')}Z` : '';
  // 끝 값의 이름표: 두 값이 가까우면 겹치지 않게 위아래로 벌린다
  let yb = y(base[n - 1] || 0), yn = y(next[n - 1] || 0); if (moved && Math.abs(yb - yn) < 30) { const mid = (yb + yn) / 2, up = yb < yn; yb = mid + (up ? -15 : 15); yn = mid + (up ? 15 : -15); }
  const ticks = [0.25, 0.5, 0.75, 1].map(t => top / 1.1 * t), i = hov;
  const move = (e: React.PointerEvent) => { const r = (e.currentTarget as SVGElement).getBoundingClientRect(), k = Math.round((e.clientX - r.left - padL) / iw * (n - 1)); setHov(Math.max(0, Math.min(n - 1, k))); };
  const today = s >= 0 ? s : -1;
  return <div className="sim-c" ref={box}>
    <div className="sim-lg" aria-hidden="true">{s >= 0 ? <span><i className="a" />실제</span> : null}<span><i className="b" />지금 추세</span><span><i className="n" />조절한 뒤</span>{m.limit ? <span><i className="l" />{m.limitName}</span> : null}</div>
    {W ? <svg width={W} height={H} role="img" aria-label={`${m.endLabel} 예상. 지금 추세 ${full(base[n - 1] || 0, m.unit)}, 조절한 뒤 ${full(next[n - 1] || 0, m.unit)}`} onPointerMove={move} onPointerLeave={() => setHov(null)}>
      {ticks.map(t => <g key={t}><line className="g" x1={padL} x2={padL + iw} y1={y(t)} y2={y(t)} /><text className="t" x={padL + 2} y={y(t) - 4}>{short(t, m.unit)}</text></g>)}
      <line className="ax" x1={padL} x2={padL + iw} y1={y(0)} y2={y(0)} />
      {m.limit ? <g><line className="lim" x1={padL} x2={padL + iw} y1={y(m.limit)} y2={y(m.limit)} /><text className="t e" x={padL + iw} y={y(m.limit) - 5}>{m.limitName} {short(m.limit, m.unit)}</text></g> : null}
      {today >= 0 ? <g><line className="now" x1={x(today)} x2={x(today)} y1={padT} y2={y(0)} /><text className="t m" x={x(today)} y={H - 8}>오늘</text></g> : null}
      <text className="t" x={padL} y={H - 8}>{fmt(m.days[0])}</text><text className="t e" x={padL + iw} y={H - 8}>{fmt(m.days[n - 1])}</text>
      {band ? <path className="band" d={band} /> : null}
      {s >= 0 ? <path className="act" d={line(m.actual, 0, s)} /> : null}
      <path className="base" d={fut(base)} /><path className="next" d={fut(next)} />
      <circle className="dn" cx={x(n - 1)} cy={y(next[n - 1] || 0)} r="4.5" />{moved ? <circle className="db" cx={x(n - 1)} cy={y(base[n - 1] || 0)} r="3.5" /> : null}
      {moved ? <text className="lb" x={x(n - 1) + 10} y={yb + 4}><tspan className="k">지금 추세</tspan><tspan x={x(n - 1) + 10} dy="13">{short(base[n - 1] || 0, m.unit)}{m.unit === '원' ? '' : m.unit}</tspan></text> : null}
      <text className="lb on" x={x(n - 1) + 10} y={yn + (moved ? 4 : -2)}><tspan className="k">{moved ? '조절한 뒤' : '지금 추세'}</tspan><tspan x={x(n - 1) + 10} dy="13">{short(next[n - 1] || 0, m.unit)}{m.unit === '원' ? '' : m.unit}</tspan></text>
      {i != null ? <g><line className="cross" x1={x(i)} x2={x(i)} y1={padT} y2={y(0)} />{i > s ? <circle className="db" cx={x(i)} cy={y(base[i])} r="3.5" /> : null}<circle className="dn" cx={x(i)} cy={y(next[i])} r="4" /></g> : null}
    </svg> : <div style={{ height: H }} />}
    {i != null && W ? <div className="sim-tip" style={{ left: Math.max(4, Math.min(W - 168, x(i) - 80)), top: 30 }}><b>{fmt(m.days[i])}</b>{i <= s ? <span>실제 <em>{full(next[i], m.unit)}</em></span> : <><span>지금 추세 <em>{full(base[i], m.unit)}</em></span><span>조절한 뒤 <em>{full(next[i], m.unit)}</em></span></>}</div> : null}
  </div>;
}

function LeverRow({ m, l, value, onChange }: { m: SimModel; l: Lever; value: number; onChange: (n: number) => void }) {
  const d = leverDiff(m, l, value), changed = Math.abs(value - l.base) > 1e-9;
  return <div className="lv" {...(changed ? { 'data-on': '' } : {})}>
    {l.drill ? <button className="lv-n dk" onClick={e => openDrill(l.drill!, e)} aria-label={`${l.label}, 기준이 된 기록 보기`}>{l.label}</button> : <span className="lv-n">{l.label}</span>}
    <button className="btn rnd" aria-label={`${l.label} 줄이기`} disabled={value <= l.min} onClick={() => onChange(stepLever(l, value, -1))}><Ico k="minus" /></button>
    <input className="rng" type="range" min={l.min} max={l.max} step={l.step} value={value} aria-label={l.label} aria-valuetext={leverText(l, value)} style={{ '--p': `${(value - l.min) / (l.max - l.min) * 100}%`, '--b': `${(l.base - l.min) / (l.max - l.min) * 100}%` } as any} onChange={e => onChange(Number(e.target.value))} />
    <button className="btn rnd" aria-label={`${l.label} 늘리기`} disabled={value >= l.max} onClick={() => onChange(stepLever(l, value, 1))}><Ico k="plus" /></button>
    <span className="lv-t">{leverText(l, value)}</span>
    <b className="lv-d">{changed && Math.abs(d) >= (m.unit === '원' ? 1 : 0.05) ? `${d < 0 ? '−' : '+'}${m.unit === '원' ? won(Math.abs(d)) : f1(Math.abs(d)) + m.unit}` : ''}</b>
  </div>;
}

// goal: 이미 저장한 목표. onSave와 onClear를 주면 조합을 목표로 저장하는 버튼이 보인다(가계부)
// 조절해 둔 값: 다른 화면에 다녀와도 그대로 둔다(앱을 닫기 전까지). 기록이 바뀌어 기준이 달라지면 버린다
const keptValues = new Map<string, { sig: string; v: Record<string, number> }>();
export function SimPanel({ m, goal, onSave, onClear }: { m: SimModel; goal?: Goal | null; onSave?: (g: Goal) => void; onClear?: () => void }) {
  const sig = m.levers.map(l => l.id + ':' + l.base.toFixed(3)).join('|') + m.days[0], [v, setV0] = useState<Record<string, number>>(() => { const k = keptValues.get(m.id); return k && k.sig === sig ? k.v : baseValues(m); }), first = useRef(true);
  const setV = (next: Record<string, number> | ((x: Record<string, number>) => Record<string, number>)) => setV0(x => { const n = typeof next === 'function' ? next(x) : next; keptValues.set(m.id, { sig, v: n }); return n; });
  useEffect(() => { if (first.current) { first.current = false; return; } setV(baseValues(m)); }, [sig]); // 기록이 바뀌어 기준이 달라지면 처음 값으로 돌아간다
  const t = simText(m, v), changed = m.levers.some(l => Math.abs((v[l.id] ?? l.base) - l.base) > 1e-9), month = m.period ? `${Number(m.period.slice(5))}월` : '';
  return <div className="sim" data-t={t.tone}>
    <div className="sim-top"><div className="sim-r" aria-live="polite"><b>{t.main}</b><span>{t.sub}</span></div>
      <div className="btns">{onSave ? <button className="btn p" disabled={!changed || !futureDays(m)} onClick={() => onSave(goalOf(m, v, Date.now()))}>{month} 목표로 저장</button> : null}<button className="btn" disabled={!changed} onClick={() => setV(baseValues(m))}>처음으로</button></div></div>
    <Chart m={m} v={v} />
    <div className="lvs">{m.levers.map(l => <LeverRow key={l.id} m={m} l={l} value={v[l.id] ?? l.base} onChange={n => setV(x => ({ ...x, [l.id]: n }))} />)}</div>
    <p className="note-ex">{m.basis}{m.id === 'budget' ? ' 자주 쓰는 분류는 주 몇 회인지, 나머지는 퍼센트로 조절합니다. 분류 이름을 누르면 기준이 된 내역을 볼 수 있습니다.' : ''}</p>
    {goal && onClear ? <p className="sim-goal">저장한 {Number(goal.period.slice(5))}월 목표는 {won(goal.total)}입니다. 가계부에서 이 달의 예산으로 사용합니다.<button className="btn sm q" onClick={onClear}>목표 삭제</button></p> : null}
  </div>;
}
