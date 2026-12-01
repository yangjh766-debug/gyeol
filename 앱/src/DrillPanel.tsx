// 드릴다운 창: 요약된 숫자나 막대, 묶음을 누르면 그 숫자를 이루는 기록 목록을 누른 자리 옆에 연다. 좁은 화면에서는 아래에서 올라온다.
// 묶음이 있으면 묶음부터 보여 주고 누르면 한 단계 더 들어간다. 기록을 누르면 기록 창이 열리고, 기록 창을 닫으면 이 목록으로 돌아온다.
// 화살표로 옮기고 Enter로 열고 Esc로 한 단계 나오거나 닫는다. 창 밖을 누르면 닫힌다. 여는 조건과 계산은 drill.ts에 있다.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fmt, Rec } from './model';
import { DrillSpec, drillGroups, drillInto, drillRecs, drillSum, drillTable } from './drill';
import { addRec, dateEnv, recsOf, S, useV } from './store';
import { closeDrill, drillAt, go, Ico, isComposing, openRec, popDrill, pushDrill, setUI, useUI } from './ui';
import { openKindWith } from './KindPage';

const narrow = () => matchMedia('(max-width: 620px)').matches;
const SHOW = 200;
export function Drill() {
  const ui = useUI(), n = ui.drill.length;
  if (!n || ui.open || ui.cap || ui.kindForm) return null; // 기록 창이 열려 있는 동안에는 비켜 있다가, 닫히면 다시 나온다
  return <Panel key={n} spec={ui.drill[n - 1]} depth={n} />;
}
function Panel({ spec, depth }: { spec: DrillSpec; depth: number }) {
  const v = useV(), ref = useRef<HTMLDivElement>(null), sheet = narrow(), [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const recs = useMemo(() => drillRecs(spec, { of: recsOf, get: id => S.recs.get(id), kinds: S.kinds }, dateEnv(spec.kind)), [spec, v]);
  const groups = useMemo(() => drillGroups(recs, spec, S.kinds), [recs, spec]), total = drillSum(recs, spec.sum), table = drillTable(spec), unit = spec.sum === 'amount' ? '원' : spec.kind === 'focus' && (spec.sum === 'est' || spec.sum === 'spent') ? '분' : '';
  const num = (x: number) => (Math.round(x * 10) / 10).toLocaleString('ko-KR') + unit, multi = !spec.kind;
  useLayoutEffect(() => {
    if (sheet) return;
    const place = () => {
      const el = ref.current; if (!el) return;
      if (drillAt.el?.isConnected) drillAt.rect = drillAt.el.getBoundingClientRect();
      const a = drillAt.rect, w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight, m = 10;
      if (!a) { setPos({ left: Math.max(m, (vw - w) / 2), top: Math.max(m, (vh - h) / 3) }); return; }
      // 누른 자리의 오른쪽, 안 되면 왼쪽, 그것도 안 되면 아래나 위에 놓는다
      const side = a.right + 12 + w <= vw - m ? a.right + 12 : a.left - 12 - w >= m ? a.left - 12 - w : null;
      if (side != null) setPos({ left: side, top: Math.max(m, Math.min(a.top - 12, vh - h - m)) });
      else setPos({ left: Math.max(m, Math.min(a.left, vw - w - m)), top: vh - a.bottom - m >= h + 8 || a.top - m < h + 8 ? Math.max(m, Math.min(a.bottom + 8, vh - h - m)) : a.top - h - 8 });
    };
    place(); addEventListener('resize', place); addEventListener('scroll', place, true);
    return () => { removeEventListener('resize', place); removeEventListener('scroll', place, true); };
  }, [sheet, recs.length, !!groups]);
  useEffect(() => { (ref.current?.querySelector('.dr-row, .dr-f .btn') as HTMLElement | null)?.focus({ preventScroll: true }); }, []);
  const key = (e: React.KeyboardEvent) => {
    if (isComposing(e)) return;
    const rows = [...(ref.current?.querySelectorAll('.dr-row') || [])] as HTMLElement[], i = rows.indexOf(document.activeElement as HTMLElement), to = (n: number) => { e.preventDefault(); rows[Math.max(0, Math.min(rows.length - 1, n))]?.focus(); };
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); depth > 1 ? popDrill() : closeDrill(); }
    else if (e.key === 'ArrowDown') to(i + 1); else if (e.key === 'ArrowUp') to(i - 1); else if (e.key === 'Home') to(0); else if (e.key === 'End') to(rows.length - 1);
    else if ((e.key === 'ArrowLeft' || e.key === 'Backspace') && depth > 1) { e.preventDefault(); popDrill(); }
    else if (e.key === 'ArrowRight' && i >= 0 && rows[i].classList.contains('g')) { e.preventDefault(); rows[i].click(); }
  };
  const toTable = () => { if (!table) return; const t = table; closeDrill(false); openKindWith(t.kind, { filters: t.filters, ...(t.sort ? { sort: t.sort } : {}) }); go('k/' + t.kind); };
  const meta = (r: Rec) => [multi ? S.kinds.get(r.kind)?.name : '', r.props.date ? fmt(r.props.date) : '', spec.kind === 'money' && spec.group !== 'cat' ? r.props.cat : '', typeof r.props.status === 'string' ? r.props.status : ''].filter(Boolean).join(', ');
  return createPortal(<>
    <div className={'pop-bd' + (sheet ? ' dim' : '')} onClick={() => closeDrill(false)} />
    <div ref={ref} className={`pop glass drill${sheet ? ' as-sheet' : ''}`} role="dialog" aria-modal="true" aria-label={spec.title} onKeyDown={key} style={sheet ? undefined : pos ? pos : { left: 0, top: 0, opacity: 0, pointerEvents: 'none' }}>
      <div className="dr-h">{depth > 1 ? <button type="button" className="dp-n" aria-label="뒤로" onClick={popDrill}><Ico k="left" /></button> : null}
        <div><b>{spec.title}</b><small>{recs.length.toLocaleString('ko-KR')}건{spec.sum && recs.length ? `, 합계 ${num(total)}` : ''}</small></div>
        <button type="button" className="dp-n" aria-label="닫기" onClick={() => closeDrill()}><Ico k="x" /></button></div>
      {spec.note ? <p className="note-ex dr-n">{spec.note}</p> : null}
      <div className="dr-l">
        {groups ? groups.map(g => <button type="button" key={g.key} className="dr-row g" onClick={() => pushDrill(drillInto(spec, g, S.kinds))}><span className="o"><b>{g.key}</b><small>{g.recs.length.toLocaleString('ko-KR')}건</small></span>{spec.sum ? <em>{num(g.sum)}</em> : null}<Ico k="right" /></button>)
          : recs.slice(0, SHOW).map(r => <button type="button" key={r.id} className="dr-row" onClick={() => openRec(r.id)}><span className="o"><b>{r.title || '제목 없음'}</b><small>{meta(r)}</small></span>{spec.sum && r.props[spec.sum] != null && r.props[spec.sum] !== '' ? <em>{num(Number(r.props[spec.sum]) || 0)}</em> : null}</button>)}
        {!recs.length ? <p className="note-ex dr-n">조건에 맞는 기록이 없습니다.</p> : null}
        {!groups && recs.length > SHOW ? <p className="note-ex dr-n">처음 {SHOW}건만 표시합니다. 나머지는 표에서 볼 수 있습니다.</p> : null}
      </div>
      {table || spec.route || spec.add ? <div className="dr-f">
        {table ? <button type="button" className="btn sm" onClick={toTable}><Ico k="table" />이 조건으로 표 보기</button> : spec.route ? <button type="button" className="btn sm" onClick={() => { const r = spec.route!; closeDrill(false); go(r); }}>모두 보기</button> : null}
        {spec.add ? <button type="button" className="btn sm q" onClick={() => { const a = spec.add!, r = addRec(a.kind, { props: a.props }); setUI({ drill: [], open: r.id }, true); }}><Ico k="plus" />{spec.add.label}</button> : null}</div> : null}
    </div>
  </>, document.body);
}
