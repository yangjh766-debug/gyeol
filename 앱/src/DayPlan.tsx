// 하루 일정표의 화면: 아침부터 저녁까지의 시간 줄 위에 핵심 일을 블록으로 놓는다. 계산은 plan.ts에 있고, 블록의 시간은 핵심 기록의 시간대(slot)에 적는다.
// 오늘 화면의 핵심 3가지 카드(고칠 수 있음)와 핵심 3가지 종류의 캘린더에서 고른 지난 날(보기만)이 함께 쓴다.
// 조작: 마우스는 블록을 끌어 옮기고 아래쪽을 끌어 길이를 바꾼다. 터치는 블록의 손잡이를 끈다(블록의 나머지 자리는 화면 스크롤에 맡긴다).
// 키보드는 위아래 화살표로 옮기고 Shift와 함께 눌러 길이를 바꾼다. 블록을 누르면 시작, 완료, 시간 바꾸기가 나온다. 달력 일정은 옮길 수 없는 흐린 블록이고, 누르면 회의록 만들기가 나온다(달력에는 쓰지 않는다).
// 집안일과 운동에서 온 블록은 작은 표시(집안일, 운동)를 붙이고, 일정표에만 놓은 블록은 창에서 일정표에서 뺄 수 있다(stitch.ts).
import { useEffect, useRef, useState } from 'react';
import { Rec } from './model';
import { focusDone, minText } from './focus';
import { actualSpans, Block, blockTag, CalEvent, clashes, dayRange, eventBlocks, eventOf, groupRoutines, hm, lanes, moveTo, planOf, resizeTo, shiftPatch, slotPatch, slotText, snap, Span, STEP } from './plan';
import { Ck, Ico, openRec } from './ui';
import { batchEdit, delRec, showToast } from './store';
import { parseSlot } from './focus';
import { Select } from './inputs';

const localNow = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
// 지금 시각(분). 20초마다 다시 본다. 오늘이 아닌 날의 일정표에서는 쓰지 않는다
export function useNowMin(on = true): number {
  const [m, set] = useState(localNow);
  useEffect(() => { if (!on) return; const id = setInterval(() => set(localNow()), 20000); return () => clearInterval(id); }, [on]);
  return m;
}
const LENS = [15, 30, 45, 60, 90, 120, 150, 180, 240];
// 카드가 넘기는 일들. 없으면(지난 날) 보기만 한다
// remove: 일정표에만 놓은 블록을 뺀다. meet: 달력 일정으로 회의록을 만들거나 이미 만든 것을 연다(made는 이미 만든 회의록이 있는지)
export interface PlanActs { running: string | null; start: (r: Rec) => void; stop: (r: Rec) => void; complete: (r: Rec) => void; reopen: (r: Rec) => void; open: (r: Rec) => void; set: (r: Rec, props: Record<string, any>) => void; remove?: (r: Rec) => void; meet?: (e: CalEvent) => void; made?: (e: CalEvent) => boolean }

export function DayPlan({ items, events = [], hours, now = null, acts, onOpen }: { items: Rec[]; events?: CalEvent[]; hours: number; now?: number | null; acts?: PlanActs; onOpen?: (r: Rec) => void }) {
  // 같은 루틴으로 이어 놓은 블록은 하나로 그린다(groupRoutines). 묶음은 함께 옮기고, 누르면 블록마다 완료한다
  const edit = !!acts, { blocks: own0, loose } = planOf(items), byId = new Map(items.map(r => [r.id, r])), own = groupRoutines(own0, byId);
  const [drag, setDrag0] = useState<(Span & { id: string }) | null>(null), dragRef = useRef<(Span & { id: string }) | null>(null), setDrag = (d: (Span & { id: string }) | null) => { dragRef.current = d; setDrag0(d); };
  const [pick, setPick] = useState<string | null>(null), [ghost, setGhost] = useState<{ x: number; y: number; title: string } | null>(null);
  const col = useRef<HTMLDivElement>(null), pop = useRef<HTMLDivElement>(null), ges = useRef<{ id: string; mode: 'move' | 'size' | 'drop'; y: number; x: number; from: number; to: number; ppm: number; moved: boolean } | null>(null), dragged = useRef(false);
  // 끄는 동안에는 끄는 블록을 옮긴 자리로 보여 준다(시간대가 없던 일은 놓을 자리의 미리 보기)
  const shown: Block[] = own.map(b => drag && drag.id === b.id ? { ...b, from: drag.from, to: drag.to } : b);
  if (drag && !own.some(b => b.id === drag.id) && byId.has(drag.id)) shown.push({ id: drag.id, title: byId.get(drag.id)!.title || '제목 없음', from: drag.from, to: drag.to, state: '예정' });
  const cal = eventBlocks(events), all = [...cal, ...shown], range = dayRange(hours, [...cal, ...own], now), total = range.to - range.from;
  const lane = lanes(all), clash = clashes(all), bad = new Set(clash.map(c => c.id));
  const acted = items.flatMap(r => actualSpans(r).map((s, i) => ({ ...s, key: r.id + i, title: r.title, spent: Number(r.props.spent) || s.to - s.from })));
  const pct = (m: number) => `${Math.max(0, Math.min(100, (m - range.from) / total * 100))}%`;
  const ppm = () => (col.current?.getBoundingClientRect().height || total) / total;
  const commit = (id: string, s: Span) => {
    const g = own.find(b => b.id === id && b.members);
    if (g) { const by = s.from - g.from; if (by && acts) batchEdit(() => { for (const m of g.members!) { const r = byId.get(m), b = own0.find(x => x.id === m); if (r && b) acts.set(r, shiftPatch(b, by)); } }); return; }
    const r = byId.get(id); if (r && acts && slotText(s.from, s.to) !== r.props.slot) acts.set(r, slotPatch(s));
  };

  /* 끌기: 블록 옮기기(move), 길이 바꾸기(size), 시간을 정하지 않은 일을 일정표에 놓기(drop) */
  const begin = (e: React.PointerEvent, id: string, mode: 'move' | 'size' | 'drop', s: Span) => {
    if (!edit || (e.pointerType === 'mouse' && e.button !== 0)) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    ges.current = { id, mode, y: e.clientY, x: e.clientX, from: s.from, to: s.to, ppm: ppm(), moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const g = ges.current; if (!g) return; const dy = e.clientY - g.y, dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dy) < 4 && Math.abs(dx) < 4) return; g.moved = true; if (pick) setPick(null);
    if (g.mode === 'move') setDrag({ id: g.id, ...moveTo(g, g.from + dy / g.ppm) });
    else if (g.mode === 'size') setDrag({ id: g.id, ...resizeTo(g, g.to + dy / g.ppm) });
    else { // 일정표 위에 있을 때만 놓을 자리를 보여 준다
      const box = col.current?.getBoundingClientRect(), len = g.to - g.from; setGhost({ x: e.clientX, y: e.clientY, title: byId.get(g.id)?.title || '' });
      if (box && e.clientX >= box.left - 48 && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom) setDrag({ id: g.id, ...moveTo({ from: 0, to: len }, Math.max(range.from, Math.min(range.to - len, snap(range.from + (e.clientY - box.top) / g.ppm)))) });
      else setDrag(null);
    }
  };
  const end = () => {
    const g = ges.current; ges.current = null; if (!g) return; const d = dragRef.current;
    if (g.moved) { dragged.current = true; setTimeout(() => { dragged.current = false; }, 0); if (d) commit(d.id, d); }
    setDrag(null); setGhost(null);
  };
  const key = (e: React.KeyboardEvent, b: Block) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); const r = byId.get(b.id); if (edit) setPick(pick === b.id ? null : b.id); else if (r) onOpen?.(r); return; }
    if (!edit || b.fixed || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault(); const d = e.key === 'ArrowUp' ? -STEP : STEP;
    commit(b.id, e.shiftKey && !b.members ? resizeTo(b, b.to + d) : moveTo(b, b.from + d));
  };
  // 떠 있는 창: Esc와 창 밖을 누르면 닫는다(선택 상자의 목록은 창 밖이 아니다)
  useEffect(() => {
    if (!pick) return;
    const down = (e: PointerEvent) => { const t = e.target as Element; if (!pop.current?.contains(t) && !t.closest?.('.pop,.pop-bd,.tt-b,.tt-chip')) setPick(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); setPick(null); } };
    document.addEventListener('pointerdown', down); document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', esc, true); };
  }, [pick]);
  useEffect(() => { if (pick) pop.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }, [pick]);
  useEffect(() => { if (pick && !byId.has(pick) && !eventOf(events, pick) && !own.some(b => b.id === pick)) setPick(null); });

  const pr = pick ? byId.get(pick) : undefined, pb = pr ? own.find(b => b.id === pr.id) : undefined, pe = pick && acts?.meet ? eventOf(events, pick) : undefined, pg = pick ? own.find(b => b.id === pick && b.members) : undefined, at = pb || pe || pg;
  const starts: [string, string][] = []; for (let m = range.from; m < range.to; m += STEP) starts.push([String(m), hm(m)]);
  const lenOf = (r: Rec) => Math.max(STEP, Math.ceil((Number(r.props.est) || 60) / STEP) * STEP);
  const hoursList: number[] = []; for (let h = range.from; h <= range.to; h += 60) hoursList.push(h);
  const popAt = at ? (at.to - range.from) / total > 0.62 ? { bottom: `calc(${100 - (at.from - range.from) / total * 100}% + 6px)` } : { top: `calc(${pct(at.to)} + 6px)` } : { top: '8px' };
  return <div className="tt" {...(edit ? { 'data-edit': '' } : {})}>
    {loose.length ? <div className="tt-loose" role="group" aria-label="시간을 정하지 않은 일"><span className="note-ex">{edit ? '시간을 정하지 않은 일입니다. 일정표로 끌어다 놓거나 눌러서 시간을 정하세요.' : '시간을 정하지 않은 일'}</span>
      {loose.map(r => { const done = focusDone(r), spent = Number(r.props.spent) || 0, tag = blockTag(r);
        return <button key={r.id} className="tt-chip" data-id={r.id} {...(done ? { 'data-done': '' } : {})} {...(drag?.id === r.id ? { 'data-drag': '' } : {})} aria-label={`${r.title}, 예상 ${minText(lenOf(r))}${edit ? ', 시간 정하기' : ''}`}
          onPointerDown={e => begin(e, r.id, 'drop', { from: 0, to: lenOf(r) })} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
          onClick={() => { if (dragged.current) return; if (edit) setPick(pick === r.id ? null : r.id); else onOpen?.(r); }}><b>{r.title || '제목 없음'}</b><small>{tag ? `${tag}, ` : ''}{edit || !spent ? minText(lenOf(r)) : `예상 ${minText(lenOf(r))}, 실제 ${minText(spent)}`}</small></button>; })}</div> : null}
    <div className="tt-grid" style={{ '--hrs': total / 60 } as any}>
      <div className="tt-hours" aria-hidden="true">{hoursList.map(h => now != null && Math.abs(h - now) < 14 ? null : <span key={h} style={{ top: pct(h) }}>{h / 60}시</span>) /* 지금 시각의 글자와 겹치는 정시는 적지 않는다 */}</div>
      <div className="tt-col" ref={col} {...(acted.length ? { 'data-act': '' } : {})} role="group" aria-label={`하루 일정표, ${hm(range.from)}부터 ${hm(range.to)}까지`}>
        {hoursList.slice(0, -1).map(h => <i key={h} className="tt-line" style={{ top: pct(h) }} />)}
        {all.map(b => { const l = lane.get(b.id) || { col: 0, cols: 1 }, r = byId.get(b.id), run = acts?.running === b.id, cur = !b.fixed && now != null && !b.done && b.state !== '미완료' && b.from <= now && now < b.to, len = b.to - b.from;
          const style = { top: pct(b.from), height: `${len / total * 100}%`, left: `calc((100% - var(--actw)) * ${l.col / l.cols} + 3px)`, width: `calc((100% - var(--actw)) / ${l.cols} - 6px)` };
          // 결 앱의 일정 기록: 옮길 수 없는 블록이고 누르면 그 기록 창이 열린다
          if (b.fixed && b.id.startsWith('ev:')) return <div key={b.id} className="tt-b cal evr" style={style} role="button" tabIndex={0} aria-label={`일정: ${b.title}, ${slotText(b.from, b.to)}. 누르면 기록 창이 열립니다`} title={`${b.title}, ${slotText(b.from, b.to)}`} {...(len <= 30 ? { 'data-short': '' } : {})}
            onClick={() => openRec(b.id.slice(3))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRec(b.id.slice(3)); } }}><b>{b.title}</b><small>일정, {slotText(b.from, b.to)}</small></div>;
          if (b.fixed) return acts?.meet ? <div key={b.id} className="tt-b cal" data-cal={b.id} style={style} role="button" tabIndex={0} aria-haspopup="dialog" aria-expanded={pick === b.id} aria-label={`달력 일정: ${b.title}, ${slotText(b.from, b.to)}. 누르면 회의록을 만들 수 있습니다`} title={`${b.title}, ${slotText(b.from, b.to)}`} {...(len <= 30 ? { 'data-short': '' } : {})}
              onClick={() => setPick(pick === b.id ? null : b.id)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(pick === b.id ? null : b.id); } }}><b>{b.title}</b><small>{slotText(b.from, b.to)}</small></div>
            : <div key={b.id} className="tt-b cal" style={style} aria-label={`달력 일정: ${b.title}, ${slotText(b.from, b.to)}`} title={`${b.title}, ${slotText(b.from, b.to)}`} {...(len <= 30 ? { 'data-short': '' } : {})}><b>{b.title}</b><small>{slotText(b.from, b.to)}</small></div>;
          if (b.members) { const n = b.members.filter(m => { const x = byId.get(m); return x && focusDone(x); }).length;
            return <div key={b.id} className="tt-b rtg" data-rt={b.id} style={style} role="button" tabIndex={0} aria-haspopup="dialog" aria-expanded={pick === b.id} aria-label={`루틴 ${b.title}, ${slotText(b.from, b.to)}, ${b.members.length}개 중 ${n}개 완료${edit ? '. 위아래 화살표 키로 옮길 수 있습니다' : ''}`}
              {...(b.done ? { 'data-done': '' } : {})} {...(drag?.id === b.id ? { 'data-drag': '' } : {})} {...(len <= 30 ? { 'data-short': '' } : {})}
              onPointerDown={e => { if (e.pointerType === 'mouse') begin(e, b.id, 'move', b); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={e => key(e, b)}
              onClick={() => { if (dragged.current) return; setPick(pick === b.id ? null : b.id); }}>
              <b>{b.title}</b><small>루틴, {slotText(b.from, b.to)}, {n}/{b.members.length}</small>
              {edit ? <i className="tt-grip" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, b.id, 'move', b); }} onClick={e => e.stopPropagation()}><Ico k="dots" /></i> : null}</div>; }
          return <div key={b.id} className="tt-b" data-id={b.id} {...(r?.props.side === true ? { 'data-side': '' } : { 'data-core': '' })} style={style} role="button" tabIndex={0} aria-haspopup={edit ? 'dialog' : undefined} aria-expanded={edit ? pick === b.id : undefined}
            aria-label={`${b.title}, ${slotText(b.from, b.to)}${b.done ? ', 완료' : ''}${bad.has(b.id) ? ', 시간이 겹칩니다' : ''}${edit ? '. 위아래 화살표 키로 옮기고 Shift와 함께 누르면 길이를 바꿀 수 있습니다' : ''}`}
            {...(b.done ? { 'data-done': '' } : {})} {...(b.state === '미완료' ? { 'data-closed': '' } : {})} {...(run ? { 'data-run': '' } : {})} {...(cur ? { 'data-now': '' } : {})} {...(bad.has(b.id) ? { 'data-clash': '' } : {})} {...(drag?.id === b.id ? { 'data-drag': '' } : {})} {...(len <= 30 ? { 'data-short': '' } : {})}
            onPointerDown={e => { if (e.pointerType === 'mouse') begin(e, b.id, 'move', b); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={e => key(e, b)}
            onClick={() => { if (dragged.current || !r) return; if (edit) setPick(pick === b.id ? null : b.id); else onOpen?.(r); }}>
            <b>{r?.props.side === true ? null : <Ico k="aim" />}{b.title}</b><small>{b.tag ? `${b.tag}, ` : r?.props.side === true ? '블록, ' : '핵심, '}{slotText(b.from, b.to)}{cur ? ', 지금 할 일' : run ? ', 시간 측정 중' : b.done ? ', 완료' : ''}</small>
            {edit ? <><i className="tt-grip" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, b.id, 'move', b); }} onClick={e => e.stopPropagation()}><Ico k="dots" /></i>
              <i className="tt-size" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, b.id, 'size', b); }} onClick={e => e.stopPropagation()} /></> : null}
          </div>; })}
        {acted.map(s => <i key={s.key} className={'tt-act' + (s.guess ? ' guess' : '')} style={{ top: pct(s.from), height: `${(Math.min(s.to, range.to) - Math.max(s.from, range.from)) / total * 100}%` }} title={`${s.title}: 실제 ${minText(s.spent)}`} />)}
        {now != null && now >= range.from && now <= range.to ? <div className="tt-now" style={{ top: pct(now) }} aria-label={`현재 시각 ${hm(now)}`}><span>{hm(now)}</span></div> : null}
        {pr && acts ? <div className="tt-pop" ref={pop} role="dialog" aria-label={`${pr.title} 일정`} style={popAt}>
          <div className="tt-pt"><b>{pr.title || '제목 없음'}</b><small>{pb ? `${slotText(pb.from, pb.to)}, ${minText(pb.to - pb.from)}` : `시간을 정하지 않음, 예상 ${minText(lenOf(pr))}`}</small></div>
          <div className="btns">
            {focusDone(pr) || pr.props.status === '미완료' ? null : acts.running === pr.id ? <button className="btn sm p" onClick={() => { acts.stop(pr); setPick(null); }}><Ico k="stop" />정지</button> : <button className="btn sm p" onClick={() => { acts.start(pr); setPick(null); }}><Ico k="play" />시작</button>}
            {focusDone(pr) ? <button className="btn sm" onClick={() => { acts.reopen(pr); setPick(null); }}>완료 취소</button> : <button className="btn sm" onClick={() => { acts.complete(pr); setPick(null); }}><Ico k="check" />완료</button>}
            <button className="btn sm q" onClick={() => { setPick(null); acts.open(pr); }}>열기</button>
            {acts.remove && pr.props.side === true ? <button className="btn sm q" onClick={() => { setPick(null); acts.remove!(pr); }}>일정표에서 빼기</button> : null}</div>
          <div className="tt-when"><span className="note-ex">시간 바꾸기</span>
            <Select cls="tool" prefix="시작" label={`${pr.title} 시작 시각`} value={pb ? String(pb.from) : ''} hint="정하기" options={pb && !starts.some(o => o[0] === String(pb.from)) ? [[String(pb.from), hm(pb.from)] as [string, string], ...starts] : starts}
              onChange={v => { if (v == null) return; const len = pb ? pb.to - pb.from : lenOf(pr); commit(pr.id, moveTo({ from: 0, to: len }, Number(v))); }} />
            <Select cls="tool" prefix="길이" label={`${pr.title} 소요 시간`} value={String(pb ? pb.to - pb.from : lenOf(pr))} options={[...new Set([...LENS, pb ? pb.to - pb.from : lenOf(pr)])].sort((a, b) => a - b).map(n => [String(n), minText(n)] as [string, string])}
              onChange={v => { const n = Number(v); if (!(n > 0)) return; if (pb) commit(pr.id, resizeTo(pb, pb.from + n)); else acts.set(pr, { est: n }); }} />
            {pb ? <button className="tool" onClick={() => { acts.set(pr, { slot: null }); setPick(null); }}>시간 지정 해제</button> : null}</div>
        </div> : null}
        {pg && pg.members ? <div className="tt-pop" ref={pop} role="dialog" aria-label={`${pg.title} 루틴`} style={popAt}>
          <div className="tt-pt"><b>{pg.title}</b><small>루틴, {slotText(pg.from, pg.to)}, {minText(pg.to - pg.from)}</small></div>
          <GroupRows ids={pg.members} byId={byId} canDone={!!acts} onDone={r => acts?.complete(r)} onUndo={r => acts?.reopen(r)} onOpen={r => { setPick(null); (acts ? acts.open : onOpen)?.(r); }} />
          {acts ? <div className="tt-when"><span className="note-ex">시간 바꾸기</span>
            <Select cls="tool" prefix="시작" label={`${pg.title} 시작 시각`} value={String(pg.from)} options={starts.some(o => o[0] === String(pg.from)) ? starts : [[String(pg.from), hm(pg.from)] as [string, string], ...starts]} onChange={v => { if (v == null) return; commit(pg.id, moveTo(pg, Number(v))); }} />
            <button className="tool" onClick={() => { setPick(null); batchEdit(() => { for (const m of pg.members!) delRec(m, { undo: false }); }); showToast(`${pg.title} 블록 ${pg.members!.length}개를 일정표에서 뺐습니다`, true); }}>일정표에서 빼기</button></div> : null}
        </div> : null}
        {pe && acts?.meet ? <div className="tt-pop" ref={pop} role="dialog" aria-label={`${pe.title} 달력 일정`} style={popAt}>
          <div className="tt-pt"><b>{pe.title}</b><small>달력 일정, {slotText(pe.from, pe.to)}{pe.people?.length ? `, 참석 ${pe.people.join(', ')}` : ''}</small></div>
          <div className="btns"><button className="btn sm p" onClick={() => { setPick(null); acts.meet!(pe); }}><Ico k="people" />{acts.made?.(pe) ? '회의록 열기' : '회의록 만들기'}</button></div>
        </div> : null}
      </div>
    </div>
    {clash.length ? <div className="tt-warn" role="status">{clash.map(c => <span key={c.id}><b>{c.title}</b> 시간이 겹칩니다: {[...c.own, ...c.cal.map(t => `달력 일정 ${t}`)].join(', ')}</span>)}</div> : null}
    {ghost ? <div className="tt-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">{ghost.title}</div> : null}
  </div>;
}

// 루틴 묶음의 블록들: 블록마다 완료 체크와 열기. canDone이 거짓이면(앞날) 체크 없이 보여 준다
export function GroupRows({ ids, byId, canDone, onDone, onUndo, onOpen }: { ids: string[]; byId: Map<string, Rec>; canDone: boolean; onDone: (r: Rec) => void; onUndo: (r: Rec) => void; onOpen?: (r: Rec) => void }) {
  return <div className="tt-gl">{ids.map(id => { const r = byId.get(id); if (!r) return null; const s = parseSlot(String(r.props.slot || '')), done = focusDone(r);
    return <div key={id} className="tt-gi" {...(done ? { 'data-done': '' } : {})}>{canDone ? <Ck on={done} label={done ? `${r.title} 완료 취소` : `${r.title} 완료로 표시`} onToggle={() => done ? onUndo(r) : onDone(r)} /> : null}
      <button className="o" onClick={() => onOpen?.(r)}><b>{r.title || '제목 없음'}</b><small>{s ? slotText(s.from, s.to) : ''}{s ? `, ${minText(s.to - s.from)}` : ''}</small></button></div>; })}</div>;
}
