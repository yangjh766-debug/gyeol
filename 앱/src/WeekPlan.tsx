// 주간 일정표: 하루 일정표를 한 주로 넓힌 보기(핵심 3가지 종류의 보기 '주간 일정표'). 계산은 week.ts와 plan.ts에 있다.
// 요일 일곱 칸에 그날의 블록과(설정에서 달력을 켰으면) 달력 일정을 보여 주고, 블록을 끌어 다른 요일과 시간으로 옮긴다. 블록의 원본은 핵심 기록의 날짜와 시간대다.
// 오늘과 앞날만 고칠 수 있고 지난 날은 보기만 한다. 달력 일정은 옮길 수 없는 흐린 블록이고 달력에는 아무것도 쓰지 않는다.
// 아이폰 폭에서는 요일 막대에서 하루를 골라 그날만 보여 주고(이전 날과 다음 날로 넘긴다), 다른 요일로 옮길 때는 블록 창의 요일을 고른다.
// 루틴 블록(RoutineButton): 설정에 저장한 블록 묶음을 고른 날과 시각에 한 번에 놓는다. 일정표에만 놓는 블록(side)이라 핵심 3가지로 세지 않는다.
import { useEffect, useRef, useState } from 'react';
import { fmt, josa, Rec, today, uid, wday } from './model';
import { addDays } from './chores';
import { focusDone, minText, parseSlot } from './focus';
import { Block, clashes, eventBlocks, groupRoutines, hm, lanes, moveTo, resizeTo, slotText, snap, Span, STEP } from './plan';
import { dayName, editable, movePatch, moveCheck, parseRoutine, routineMin, routinePlaced, routineRecs, routineStart, routineText, weekLabel, weekOf, weekPlan, weekRange, weekSum, WeekDay } from './week';
import { addRec, agendaFor, batchEdit, delRec, patchRec, recsOf, S, saveSettings, showToast, useV } from './store';
import { prefsOf, Routine } from './prefs';
import { complete, removeSide, reopen, useRunning } from './FocusCard';
import { GroupRows, useNowMin } from './DayPlan';
import { sampleAgenda } from './samples';
import { Ico, isComposing, openRec, SAMPLE, UI, useNarrow } from './ui';
import { eventSpans } from './event';
import { Pop, Select } from './inputs';

const LENS = [15, 30, 45, 60, 90, 120, 150, 180, 240];
// 보고 있던 주와 고른 날: 앱을 닫기 전까지만 둔다(다른 화면에 다녀와도 그대로)
let shownWeek: string | null = null, shownDay: string | null = null;
const lenOf = (r: Rec) => Math.max(STEP, Math.ceil((Number(r.props.est) || 60) / STEP) * STEP);
const isWeekday = (d: string) => { const w = new Date(d + 'T00:00:00').getDay(); return w > 0 && w < 6; };
// 그날의 달력 일정: 설정에서 달력을 켰을 때만. 샘플 판은 평일마다 예시 일정을 보여 준다
// 결 앱의 일정 기록(시간이 있는 것)도 옮길 수 없는 블록으로 함께 놓는다(event.ts의 eventSpans)
const eventsOf = (d: string) => [...(SAMPLE ? (isWeekday(d) ? sampleAgenda(d).events : []) : prefsOf(S.settings).connect.calendar ? agendaFor(d)?.events || [] : []), ...eventSpans(recsOf('event'), d, UI.space === 'work' ? 'work' : 'home')];

export function WeekView({ recs }: { recs: Rec[] }) {
  useV();
  const T = today(), p = prefsOf(S.settings), narrow = useNarrow(), [anchor, setAnchor0] = useState(shownWeek || T), days = weekOf(anchor, p.weekStart);
  const setAnchor = (d: string) => { shownWeek = weekOf(d, p.weekStart).includes(T) ? null : d; setAnchor0(d); };
  const [day0, setDay0] = useState(shownDay && days.includes(shownDay) ? shownDay : days.includes(T) ? T : days[0]), day = days.includes(day0) ? day0 : days.includes(T) ? T : days[0];
  const setDay = (d: string) => { shownDay = d; setDay0(d); if (!days.includes(d)) setAnchor(d); };
  const hasToday = days.includes(T), nowMin = useNowMin(hasToday), week = weekPlan(recs, days, eventsOf), range = weekRange(p.focus.hours, week, hasToday ? nowMin : null), total = range.to - range.from, sum = weekSum(week);
  const shown = narrow ? week.filter(w => w.date === day) : week, run = useRunning();
  const byId = new Map(recs.map(r => [r.id, r]));
  // 날마다의 블록. 같은 루틴으로 이어 놓은 블록은 하나로 묶는다(plan.ts의 groupRoutines)
  const own = new Map(week.map(w => [w.date, groupRoutines(w.blocks, byId)])), groups = new Map<string, { day: string; b: Block }>();
  for (const [d, l] of own) for (const b of l) if (b.members) groups.set(b.id, { day: d, b });
  const [drag, setDrag0] = useState<(Span & { id: string; day: string }) | null>(null), dragRef = useRef<typeof drag>(null), setDrag = (d: typeof drag) => { dragRef.current = d; setDrag0(d); };
  const [pick, setPick] = useState<{ id: string; el: HTMLElement } | null>(null), [ghost, setGhost] = useState<{ x: number; y: number; title: string } | null>(null), [warn, setWarn] = useState('');
  const grid = useRef<HTMLDivElement>(null), ges = useRef<{ id: string; mode: 'move' | 'size' | 'drop'; day: string; y: number; x: number; from: number; to: number; off: number; moved: boolean } | null>(null), dragged = useRef(false);
  const pct = (m: number) => `${Math.max(0, Math.min(100, (m - range.from) / total * 100))}%`;
  // 끄는 자리: 일정표의 칸 가운데 포인터 아래의 날(넓은 화면은 일곱 칸, 좁은 화면은 하루 칸)
  const spot = (x: number, y: number): { day: string; at: number } | null => {
    const cols = [...(grid.current?.querySelectorAll<HTMLElement>('.wk-col') || [])];
    for (const c of cols) { const b = c.getBoundingClientRect(); if (x >= b.left - (cols.length === 1 ? 48 : 0) && x <= b.right && y >= b.top - 20 && y <= b.bottom + 20) return { day: c.dataset.day!, at: range.from + (Math.max(b.top, Math.min(b.bottom, y)) - b.top) / b.height * total }; }
    return null;
  };
  // 루틴 묶음을 옮긴다: 블록마다 같은 날로, 같은 만큼 민다. 실행 취소 한 번으로 돌아간다
  const commitGroup = (id: string, to: string, s: Span) => {
    const g = groups.get(id); if (!g) return; const by = s.from - g.b.from; if (!by && to === g.day) return;
    if (to < T) { showToast('지난 날짜로는 옮길 수 없습니다'); return; }
    batchEdit(() => { for (const m of g.b.members!) { const r = byId.get(m), x = week.find(w => w.date === g.day)?.blocks.find(b => b.id === m); if (r && x) patchRec(r.id, { props: movePatch(to, { from: x.from + by, to: x.to + by }) }); } });
    showToast(`${g.b.title}: ${to === g.day ? '' : `${fmt(to)} ${wday(to)}요일 `}${josa(slotText(s.from, s.to), '으로')} 옮겼습니다`, true);
  };
  const commit = (r: Rec, to: string, s: Span) => {
    if (r.props.date === to && slotText(s.from, s.to) === r.props.slot) return;
    const why = moveCheck(r, to, T, recsOf('focus')); if (why) { showToast(why); return; }
    patchRec(r.id, { props: movePatch(to, s) }, { undo: true });
    showToast(`${r.title}: ${to === r.props.date ? '' : `${fmt(to)} ${wday(to)}요일 `}${josa(slotText(s.from, s.to), '으로')} 옮겼습니다`, true);
  };
  const begin = (e: React.PointerEvent, id: string, day: string, mode: 'move' | 'size' | 'drop', s: Span) => {
    if (!editable(day, T) || (e.pointerType === 'mouse' && e.button !== 0)) return;
    (e.target as Element).setPointerCapture?.(e.pointerId);
    const sp = spot(e.clientX, e.clientY); // 블록의 어느 자리를 잡았는지(옮길 때 그 자리가 포인터를 따라간다)
    ges.current = { id, mode, day, y: e.clientY, x: e.clientX, from: s.from, to: s.to, off: mode === 'move' && sp ? sp.at - s.from : (s.to - s.from) / 2, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const g = ges.current; if (!g) return; const dy = e.clientY - g.y, dx = e.clientX - g.x;
    if (!g.moved && Math.abs(dy) < 4 && Math.abs(dx) < 4) return; g.moved = true; if (pick) setPick(null);
    const sp = spot(e.clientX, e.clientY), r = byId.get(g.id) || groups.get(g.id)?.b, len = g.to - g.from;
    if (g.mode === 'size') { const h = grid.current?.querySelector('.wk-col')?.getBoundingClientRect().height || total; setDrag({ id: g.id, day: g.day, ...resizeTo(g, g.to + dy / (h / total)) }); return; }
    if (g.mode === 'drop') setGhost({ x: e.clientX, y: e.clientY, title: r?.title || '' });
    if (!sp) { if (g.mode === 'drop') setDrag(null); return; }
    const ok = sp.day >= T;
    setWarn(ok ? '' : '지난 날짜로는 옮길 수 없습니다');
    setDrag({ id: g.id, day: ok ? sp.day : g.day, ...moveTo({ from: 0, to: len }, Math.max(range.from, Math.min(range.to - len, snap(sp.at - g.off)))) });
  };
  const end = () => {
    const g = ges.current; ges.current = null; if (!g) return; const d = dragRef.current, r = byId.get(g.id);
    if (g.moved) { dragged.current = true; setTimeout(() => { dragged.current = false; }, 0); if (d && r) commit(r, d.day, d); else if (d && groups.has(g.id)) commitGroup(g.id, d.day, d); }
    setDrag(null); setGhost(null); setWarn('');
  };
  const key = (e: React.KeyboardEvent, day: string, b: Block) => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick({ id: b.id, el: e.currentTarget as HTMLElement }); return; }
    if (!editable(day, T)) return; const r = byId.get(b.id), put = (to: string, sp: Span) => r ? commit(r, to, sp) : commitGroup(b.id, to, sp);
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); const d = e.key === 'ArrowUp' ? -STEP : STEP; put(day, e.shiftKey && r ? resizeTo(b, b.to + d) : moveTo(b, b.from + d)); }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); put(addDays(day, e.key === 'ArrowLeft' ? -1 : 1), b); }
  };
  useEffect(() => { if (pick && !byId.has(pick.id) && !groups.has(pick.id)) setPick(null); });
  const hours: number[] = []; for (let h = range.from; h <= range.to; h += 60) hours.push(h);
  const pr = pick ? byId.get(pick.id) : undefined, pg = pick ? groups.get(pick.id) : undefined;
  const dayHead = (w: WeekDay) => { const red = new Date(w.date + 'T00:00:00').getDay() === 0 || S.settings.holidays.some(h => h[0] === w.date);
    return <div key={w.date} className="wk-dh" {...(w.date === T ? { 'data-today': '' } : {})} {...(w.date < T ? { 'data-past': '' } : {})} {...(red ? { 'data-red': '' } : {})}><b>{dayName(w.date)}</b><span>{Number(w.date.slice(8))}</span><small>{w.items.length ? `${w.items.length}건` : ''}</small></div>; };
  return <div className="wk tt" data-edit="" style={{ '--n': shown.length } as any}>
    <div className="wk-nav">
      <b className="wk-t">{weekLabel(days)}</b>
      <button className="btn rnd" aria-label="이전 주" onClick={() => setAnchor(addDays(days[0], -7))}><Ico k="left" /></button><button className="btn rnd" aria-label="다음 주" onClick={() => setAnchor(addDays(days[0], 7))}><Ico k="right" /></button>
      {!hasToday ? <button className="btn" onClick={() => { setAnchor(T); setDay(T); }}>이번 주</button> : null}
      <span className="wk-sum">블록 {sum.blocks}개, 핵심 {sum.core}개, 계획 {minText(sum.planned)}</span>
      <RoutineButton days={days.filter(d => d >= T)} />
    </div>
    {narrow ? <div className="wk-strip" role="tablist" aria-label="요일">{week.map(w => <button key={w.date} role="tab" aria-selected={w.date === day} {...(w.date === T ? { 'data-today': '' } : {})} onClick={() => setDay(w.date)}><b>{dayName(w.date)}</b><span>{Number(w.date.slice(8))}</span><i>{w.items.length || ''}</i></button>)}</div> : null}
    {narrow ? <div className="wk-dnav"><button className="btn sm q" onClick={() => setDay(addDays(day, -1))}><Ico k="left" />이전 날</button><b>{fmt(day)} {wday(day)}요일{day === T ? ', 오늘' : day < T ? ', 지난 날짜' : ''}</b><button className="btn sm q" onClick={() => setDay(addDays(day, 1))}>다음 날<Ico k="right" /></button></div>
      : <div className="wk-heads"><span />{week.map(dayHead)}</div>}
    {shown.some(w => w.loose.length) ? <div className="wk-loose"><span className="wk-lt">시간 미정</span>{shown.map(w => <div key={w.date} className="wk-ld" data-day={w.date}>{w.loose.map(r => { const ed = editable(r.props.date, T);
      return <button key={r.id} className="tt-chip" data-id={r.id} {...(focusDone(r) ? { 'data-done': '' } : {})} {...(drag?.id === r.id ? { 'data-drag': '' } : {})} aria-label={`${r.title}, ${fmt(w.date)}, 시간을 정하지 않음${ed ? ', 끌어서 시간 정하기' : ''}`}
        onPointerDown={e => { if (ed) begin(e, r.id, w.date, 'drop', { from: 0, to: lenOf(r) }); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onClick={e => { if (!dragged.current) setPick({ id: r.id, el: e.currentTarget }); }}><b>{r.title || '제목 없음'}</b><small>{minText(lenOf(r))}</small></button>; })}</div>)}</div> : null}
    <div className="wk-grid" ref={grid} style={{ '--hrs': total / 60 } as any}>
      <div className="tt-hours" aria-hidden="true">{hours.map(h => <span key={h} style={{ top: pct(h) }}>{h / 60}시</span>)}</div>
      {shown.map(w => {
        const blocks: Block[] = own.get(w.date)!.map(b => drag && drag.id === b.id ? { ...b, from: drag.from, to: drag.to } : b).filter(b => !(drag && drag.id === b.id && drag.day !== w.date));
        const dg = drag ? groups.get(drag.id)?.b : undefined;
        if (drag && drag.day === w.date && !blocks.some(b => b.id === drag.id) && (byId.has(drag.id) || dg)) blocks.push(dg ? { ...dg, from: drag.from, to: drag.to } : { id: drag.id, title: byId.get(drag.id)!.title || '제목 없음', from: drag.from, to: drag.to, state: '예정' });
        const cal = eventBlocks(w.events), all = [...cal, ...blocks], lane = lanes(all), bad = new Set(clashes(all).map(c => c.id)), ed = editable(w.date, T);
        return <div key={w.date} className="tt-col wk-col" data-day={w.date} {...(w.date === T ? { 'data-today': '' } : {})} {...(!ed ? { 'data-past': '' } : {})} role="group" aria-label={`${fmt(w.date)} ${wday(w.date)}요일 일정표${ed ? '' : ', 지난 날짜라 보기만 할 수 있습니다'}`}>
          {hours.slice(0, -1).map(h => <i key={h} className="tt-line" style={{ top: pct(h) }} />)}
          {all.map(b => { const l = lane.get(b.id) || { col: 0, cols: 1 }, r = byId.get(b.id), len = b.to - b.from, style = { top: pct(b.from), height: `${len / total * 100}%`, left: `calc(100% * ${l.col / l.cols} + 2px)`, width: `calc(100% / ${l.cols} - 4px)` };
            if (b.members) { const n = b.members.filter(m => { const x = byId.get(m); return x && focusDone(x); }).length;
              return <div key={b.id} className="tt-b rtg" data-rt={b.id} style={style} role="button" tabIndex={0} aria-haspopup="dialog" aria-label={`루틴 ${b.title}, ${fmt(w.date)} ${wday(w.date)}요일 ${slotText(b.from, b.to)}, ${b.members.length}개 중 ${n}개 완료`}
                {...(b.done ? { 'data-done': '' } : {})} {...(drag?.id === b.id ? { 'data-drag': '' } : {})} {...(len <= 30 ? { 'data-short': '' } : {})}
                onPointerDown={e => { if (e.pointerType === 'mouse') begin(e, b.id, w.date, 'move', b); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={e => key(e, w.date, b)}
                onClick={e => { if (!dragged.current) setPick({ id: b.id, el: e.currentTarget }); }}>
                <b>{b.title}</b><small>루틴, {slotText(b.from, b.to)}, {n}/{b.members.length}</small>
                {ed ? <i className="tt-grip" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, b.id, w.date, 'move', b); }} onClick={e => e.stopPropagation()}><Ico k="dots" /></i> : null}</div>; }
            if (b.fixed && b.id.startsWith('ev:')) return <div key={b.id} className="tt-b cal evr" style={style} role="button" tabIndex={0} title={`${b.title}, ${slotText(b.from, b.to)}`} aria-label={`일정: ${b.title}, ${slotText(b.from, b.to)}. 누르면 기록 창이 열립니다`} {...(len <= 30 ? { 'data-short': '' } : {})} onClick={() => openRec(b.id.slice(3))} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRec(b.id.slice(3)); } }}><b>{b.title}</b><small>일정, {slotText(b.from, b.to)}</small></div>;
            if (b.fixed || !r) return <div key={b.id} className="tt-b cal" style={style} title={`${b.title}, ${slotText(b.from, b.to)}`} aria-label={`달력 일정: ${b.title}, ${slotText(b.from, b.to)}`} {...(len <= 30 ? { 'data-short': '' } : {})}><b>{b.title}</b><small>{slotText(b.from, b.to)}</small></div>;
            const cur = w.date === T && !b.done && b.state !== '미완료' && b.from <= nowMin && nowMin < b.to;
            return <div key={b.id} className="tt-b" data-id={b.id} {...(r.props.side === true ? { 'data-side': '' } : { 'data-core': '' })} style={style} role="button" tabIndex={0} aria-haspopup="dialog"
              aria-label={`${b.title}, ${fmt(w.date)} ${wday(w.date)}요일 ${slotText(b.from, b.to)}${b.done ? ', 완료' : ''}${bad.has(b.id) ? ', 시간이 겹칩니다' : ''}${ed ? '. 위아래 화살표로 시간을, 왼쪽과 오른쪽 화살표로 요일을 옮깁니다' : ''}`}
              {...(b.done ? { 'data-done': '' } : {})} {...(b.state === '미완료' ? { 'data-closed': '' } : {})} {...(run?.id === b.id ? { 'data-run': '' } : {})} {...(cur ? { 'data-now': '' } : {})} {...(bad.has(b.id) ? { 'data-clash': '' } : {})} {...(drag?.id === b.id ? { 'data-drag': '' } : {})} {...(len <= 30 ? { 'data-short': '' } : {})}
              onPointerDown={e => { if (e.pointerType === 'mouse') begin(e, r.id, w.date, 'move', b); }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onKeyDown={e => key(e, w.date, b)}
              onClick={e => { if (!dragged.current) setPick({ id: r.id, el: e.currentTarget }); }}>
              <b>{b.title}</b><small>{b.tag ? `${b.tag}, ` : ''}{slotText(b.from, b.to)}</small>
              {ed ? <><i className="tt-grip" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, r.id, w.date, 'move', b); }} onClick={e => e.stopPropagation()}><Ico k="dots" /></i>
                <i className="tt-size" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, r.id, w.date, 'size', b); }} onClick={e => e.stopPropagation()} /></> : null}
            </div>; })}
          {w.date === T && nowMin >= range.from && nowMin <= range.to ? <div className="tt-now" style={{ top: pct(nowMin) }} aria-label={`현재 시각 ${hm(nowMin)}`}>{narrow ? <span>{hm(nowMin)}</span> : null}</div> : null}
        </div>; })}
    </div>
    {warn ? <div className="tt-warn" role="status">{warn}</div> : null}
    {ghost ? <div className="tt-ghost" style={{ left: ghost.x, top: ghost.y }} aria-hidden="true">{ghost.title}</div> : null}
    {pr && pick ? <BlockPop r={pr} anchor={pick.el} days={days} range={range} onClose={() => setPick(null)} /> : null}
    {pg && pick ? <GroupPop g={pg.b} day={pg.day} byId={byId} anchor={pick.el} days={days} range={range} onMove={(to, sp) => commitGroup(pg.b.id, to, sp)} onClose={() => setPick(null)} /> : null}
    <p className="cal-leg">블록을 끌어 다른 요일과 시간으로 옮기고, 아래쪽을 끌어 길이를 바꿉니다. 블록을 누르면 요일과 시간을 선택할 수 있습니다. 지난 날은 보기만 합니다.{SAMPLE ? ' 흐린 블록은 달력 일정의 예시입니다.' : p.connect.calendar ? ' 흐리게 표시된 블록은 가져온 달력 일정이며, 달력에는 아무것도 쓰지 않습니다.' : ' 설정의 자동화 메뉴에서 달력을 켜면 가져온 달력 일정이 함께 표시됩니다.'}</p>
  </div>;
}

// 블록을 눌렀을 때의 창: 완료(오늘만. 지난 날은 보기만 한다), 열기, 일정표에서 빼기, 요일과 시작 시각과 길이 바꾸기(오늘과 앞날)
function BlockPop({ r, anchor, days, range, onClose }: { r: Rec; anchor: HTMLElement; days: string[]; range: Span; onClose: () => void }) {
  const T = today(), s = parseSlot(String(r.props.slot || '')), len = s ? s.to - s.from : lenOf(r), ed = editable(r.props.date, T), done = focusDone(r);
  const box = useRef<HTMLDivElement>(null); useEffect(() => { box.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }, []);
  const starts: [string, string][] = []; for (let m = Math.min(range.from, 6 * 60); m < Math.max(range.to, 22 * 60); m += STEP) starts.push([String(m), hm(m)]);
  const put = (to: string, sp: Span | null) => { if (!sp) { if (to !== r.props.date) { const why = moveCheck(r, to, T, recsOf('focus')); if (why) { showToast(why); return; } patchRec(r.id, { props: { date: to } }, { undo: true }); } return; }
    const why = moveCheck(r, to, T, recsOf('focus')); if (why) { showToast(why); return; } patchRec(r.id, { props: movePatch(to, sp) }, { undo: true });
    showToast(`${r.title}: ${to === r.props.date ? '' : `${fmt(to)} ${wday(to)}요일 `}${josa(slotText(sp.from, sp.to), '으로')} 옮겼습니다`, true); };
  const ref = r.props.ref ? S.recs.get(r.props.ref) : undefined;
  return <Pop anchor={anchor} onClose={onClose} cls="menu wk-pop" title={r.title || '블록'}>
    <div ref={box} className="wk-pb" role="dialog" aria-label={`${r.title} 일정`} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="tt-pt"><b>{r.title || '제목 없음'}</b><small>{fmt(r.props.date)} {wday(r.props.date)}요일, {s ? `${slotText(s.from, s.to)}, ${minText(len)}` : `시간을 정하지 않음, 예상 ${minText(len)}`}{r.props.side === true ? ', 일정표에만 추가한 일' : ', 핵심'}</small></div>
      <div className="btns">
        {r.props.date === T ? done ? <button className="btn sm" onClick={() => { onClose(); reopen(r); }}>완료 취소</button> : <button className="btn sm p" onClick={() => { onClose(); complete(r); }}><Ico k="check" />완료</button> : null}
        <button className="btn sm q" onClick={() => { onClose(); openRec(ref && !ref.deleted ? ref.id : r.id); }}>열기</button>
        {r.props.side === true && ed ? <button className="btn sm q" onClick={() => { onClose(); removeSide(r); }}>일정표에서 빼기</button> : null}</div>
      {ed ? <div className="tt-when"><span className="note-ex">요일과 시간</span>
        <Select cls="tool" label={`${r.title} 요일`} value={r.props.date} options={[...new Set([...days.filter(d => d >= T), r.props.date])].sort().map(d => [d, `${wday(d)}요일 ${Number(d.slice(5, 7))}.${Number(d.slice(8))}`] as [string, string])} onChange={v => v && put(v, s)} />
        <Select cls="tool" prefix="시작" label={`${r.title} 시작 시각`} value={s ? String(s.from) : ''} hint="정하기" options={s && !starts.some(o => o[0] === String(s.from)) ? [[String(s.from), hm(s.from)] as [string, string], ...starts] : starts} onChange={v => { if (v == null) return; put(r.props.date, moveTo({ from: 0, to: len }, Number(v))); }} />
        <Select cls="tool" prefix="길이" label={`${r.title} 소요 시간`} value={String(len)} options={[...new Set([...LENS, len])].sort((a, b) => a - b).map(n => [String(n), minText(n)] as [string, string])} onChange={v => { const n = Number(v); if (!(n > 0)) return; if (s) put(r.props.date, resizeTo(s, s.from + n)); else patchRec(r.id, { props: { est: n } }, { undo: true }); }} />
        {s ? <button className="tool" onClick={() => { patchRec(r.id, { props: { slot: null } }, { undo: true }); onClose(); }}>시간 지정 해제</button> : null}</div>
        : <p className="note-ex">지난 날짜의 블록은 볼 수만 있습니다.</p>}
    </div></Pop>;
}

// 루틴 묶음을 눌렀을 때의 창: 블록마다 완료(오늘만), 묶음의 요일과 시작 시각 바꾸기, 일정표에서 빼기(오늘과 앞날)
function GroupPop({ g, day, byId, anchor, days, range, onMove, onClose }: { g: Block; day: string; byId: Map<string, Rec>; anchor: HTMLElement; days: string[]; range: Span; onMove: (to: string, s: Span) => void; onClose: () => void }) {
  const T = today(), ed = editable(day, T), box = useRef<HTMLDivElement>(null); useEffect(() => { box.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }, []);
  const starts: [string, string][] = []; for (let m = Math.min(range.from, 5 * 60); m < Math.max(range.to, 22 * 60); m += STEP) starts.push([String(m), hm(m)]);
  return <Pop anchor={anchor} onClose={onClose} cls="menu wk-pop" title={g.title}>
    <div ref={box} className="wk-pb" role="dialog" aria-label={`${g.title} 루틴`} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="tt-pt"><b>{g.title}</b><small>루틴, {fmt(day)} {wday(day)}요일 {slotText(g.from, g.to)}, {minText(g.to - g.from)}</small></div>
      <GroupRows ids={g.members!} byId={byId} canDone={day === T} onDone={r => complete(r)} onUndo={r => reopen(r)} onOpen={r => { onClose(); openRec(r.id); }} />
      {ed ? <div className="tt-when"><span className="note-ex">요일과 시간</span>
        <Select cls="tool" label={`${g.title} 요일`} value={day} options={[...new Set([...days.filter(d => d >= T), day])].sort().map(d => [d, `${wday(d)}요일 ${Number(d.slice(5, 7))}.${Number(d.slice(8))}`] as [string, string])} onChange={v => v && onMove(v, g)} />
        <Select cls="tool" prefix="시작" label={`${g.title} 시작 시각`} value={String(g.from)} options={starts.some(o => o[0] === String(g.from)) ? starts : [[String(g.from), hm(g.from)] as [string, string], ...starts]} onChange={v => { if (v != null) onMove(day, moveTo(g, Number(v))); }} />
        <button className="tool" onClick={() => { onClose(); batchEdit(() => { for (const m of g.members!) delRec(m, { undo: false }); }); showToast(`${g.title} 블록 ${g.members!.length}개를 일정표에서 뺐습니다`, true); }}>일정표에서 빼기</button></div>
        : <p className="note-ex">지난 날짜의 블록은 볼 수만 있습니다.</p>}
    </div></Pop>;
}

/* ---------- 루틴 블록 ---------- */
// 루틴 버튼과 창: 저장한 루틴을 고른 날과 시각에 놓고, 새 루틴을 만들고, 고치고 지운다. date를 주면(오늘 화면의 하루 일정표) 그날에만 놓는다
export function RoutineButton({ days, date }: { days?: string[]; date?: string }) {
  const [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null);
  return <><button ref={btn} type="button" className="btn sm q" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}><Ico k="again" />루틴</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={() => { setOpen(false); btn.current?.focus(); }} cls="menu rt-pop" title="루틴 블록"><RoutinePanel days={date ? [date] : days?.length ? days : [today()]} onDone={() => setOpen(false)} /></Pop> : null}</>;
}
function RoutinePanel({ days, onDone }: { days: string[]; onDone: () => void }) {
  useV();
  const T = today(), list = prefsOf(S.settings).routines, [edit, setEdit] = useState<Routine | 'new' | null>(list.length ? null : 'new'), [day, setDay] = useState(days[0]), nowMin = useNowMin(true);
  const [starts, setStarts] = useState<Record<string, string>>({});
  const startOf = (r: Routine) => starts[r.id] ?? String(routineStart(r, day, T, nowMin));
  const place = (r: Routine) => {
    const v = startOf(r), at = v === 'none' ? null : Number(v), recs = routineRecs(r, day, at);
    batchEdit(() => { for (const x of recs) addRec('focus', x, { undo: false }); });
    showToast(`${r.name} 블록 ${recs.length}개를 ${day === T ? '오늘' : `${fmt(day)} ${wday(day)}요일`} ${at == null ? '시간을 정하지 않은 일로' : `${hm(at)}부터`} 추가했습니다`, true); onDone();
  };
  const del = (r: Routine) => { saveSettings({ routines: list.filter(x => x.id !== r.id) }); showToast(`${r.name} 루틴을 삭제했습니다`); };
  const times: [string, string][] = [['none', '시간 미정'], ...Array.from({ length: (23 - 5) * 4 + 1 }, (_, i) => { const m = 5 * 60 + i * STEP; return [String(m), hm(m)] as [string, string]; })];
  if (edit) return <RoutineForm r={edit === 'new' ? null : edit} onDone={() => setEdit(null)} canBack={list.length > 0} />;
  return <div className="rt">
    <p className="note-ex">자주 하는 블록 묶음을 일정표에 한 번에 추가합니다. 일정표에만 추가하는 블록이라 핵심 3가지에 포함하지 않습니다.</p>
    {days.length > 1 ? <div className="rt-day"><span className="note-ex">추가할 날짜</span><Select cls="tool" label="추가할 날짜" value={day} options={days.map(d => [d, `${wday(d)}요일 ${Number(d.slice(5, 7))}.${Number(d.slice(8))}${d === T ? ', 오늘' : ''}`] as [string, string])} onChange={v => v && setDay(v)} /></div> : null}
    {list.map(r => { const n = routinePlaced(recsOf('focus'), r, day); return <div key={r.id} className="rt-i">
      <div className="rt-h"><b>{r.name}</b><small>{minText(routineMin(r))}</small></div>
      <p className="rt-x">{routineText(r)}</p>
      <div className="btns"><Select cls="tool" prefix="시작" label={`${r.name} 시작 시각`} value={startOf(r)} options={times} onChange={v => v && setStarts(s => ({ ...s, [r.id]: v }))} />
        <button className="btn sm p" onClick={() => place(r)}>일정표에 추가</button><button className="btn sm q" onClick={() => setEdit(r)}>편집</button><button className="btn sm q" aria-label={`${r.name} 루틴 삭제`} onClick={() => del(r)}>삭제</button></div>
      {n ? <small className="rt-w">이 날에 이미 {r.name} 블록 {n}개가 있습니다</small> : null}
    </div>; })}
    <div className="btns"><button className="btn sm" onClick={() => setEdit('new')}><Ico k="plus" />새 루틴</button></div>
  </div>;
}
function RoutineForm({ r, onDone, canBack }: { r: Routine | null; onDone: () => void; canBack: boolean }) {
  const n = useRef<HTMLInputElement>(null), t = useRef<HTMLTextAreaElement>(null), [items, setItems] = useState(r ? r.items : []);
  const save = () => {
    const name = n.current?.value.trim() || '', its = parseRoutine(t.current?.value || '');
    if (!name) { n.current?.focus(); return; } if (!its.length) { t.current?.focus(); return; }
    const list = prefsOf(S.settings).routines, next: Routine = { id: r?.id || 'rt' + uid().slice(0, 8), name: name.slice(0, 30), items: its };
    saveSettings({ routines: r ? list.map(x => x.id === r.id ? next : x) : [...list, next] }); showToast(`${next.name} 루틴을 저장했습니다(${minText(routineMin(next))})`); onDone();
  };
  return <div className="rt rt-f">
    <label className="pe-r"><span>이름</span><input ref={n} className="pin" autoFocus defaultValue={r?.name || ''} placeholder="예: 아침 루틴" aria-label="루틴 이름" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') t.current?.focus(); }} /></label>
    <label className="pe-r"><span>블록</span><textarea ref={t} className="pin" rows={4} defaultValue={r ? r.items.map(x => `${x.title} ${x.min}분`).join('\n') : ''} placeholder={'한 줄에 하나씩\n스트레칭 10분\n일기 10분\n계획 10분'} aria-label="루틴의 블록을 한 줄에 하나씩 입력" onInput={e => setItems(parseRoutine(e.currentTarget.value))} /></label>
    {items.length ? <p className="note-ex">{items.length}개, 모두 {minText(items.reduce((s, x) => s + x.min, 0))}: {items.map(x => `${x.title} ${minText(x.min)}`).join(', ')}</p> : <p className="note-ex">시간을 입력하지 않은 블록은 15분으로 설정합니다.</p>}
    <div className="btns"><button className="btn sm p" onClick={save}>저장</button>{canBack || r ? <button className="btn sm q" onClick={onDone}>취소</button> : null}</div>
  </div>;
}
