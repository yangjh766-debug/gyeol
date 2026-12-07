// 캘린더 화면(#calendar, 2026-12-01): 날짜가 있는 기록과 불러온 구글 캘린더 일정을 한 달력에 모아 본다. 계산은 calendar.ts, 시간표와 새 일정 창과 월 선택은 CalTime.tsx에 있다.
// 개인 공간과 업무 공간을 따르고, 위쪽의 종류 버튼으로 표시할 것을 켜고 끈다(공간마다 기기에 기억). 월, 주, 일 보기, 앞뒤 이동, 오늘로 가기, 머리를 눌러 월과 연도나 날짜 선택.
// 월 보기(넓은 화면): 날짜 칸에 종류별 색 점과 제목을 몇 줄 보이고 넘치면 「N건 더」. 기간 기록(여행, 프로젝트)은 막대로 잇는다. 날짜를 누르면 그날의 목록 창,
// 기록을 누르면 기록 창, 칸의 +로 그 날짜의 새 일정(다른 종류도 고를 수 있다). 기록을 다른 날짜로 끌어 옮긴다(실행 취소 한 번, 핵심 3가지는 주간 일정표와 같은 검사).
// 주와 일 보기: 시간표(CalTime.tsx의 TimeGrid). 아이폰 폭의 월 보기는 칸에 점만 찍고 아래에 고른 날의 목록, 주 보기는 요일 막대와 하루 시간표.
// 구글 캘린더: 머리 줄의 「구글 캘린더」 버튼이 창(GcalPanel)을 연다(불러오기와 보내기 스위치, 지금 불러오기, 마지막으로 불러온 때). 스위치는 설정 화면과 같은 값이고 둘 다 기본 꺼짐이다.
// 불러오기는 「지금 불러오기」나 「구글 캘린더 다시 불러오기」를 누를 때만 한다(켜자마자, 자동으로 되풀이해 불러오지 않는다). 샘플은 예시만 보인다.
import { isEventSrc } from './calendar';
import { useEffect, useRef, useState } from 'react';
import { fmt, josa, Kind, today, wday } from './model';
import { addDays } from './chores';
import { byDayMap, CalItem, CalSrc, calSources, cellFit, choreItems, dateProp, dayItems, gcalItems, monthWeeks, movePlan, sendKind, Space, srcOn, timePlan, weekBars } from './calendar';
import { hm, slotText } from './plan';
import { weekLabel, weekOf, dayName } from './week';
import { menuHidden, prefsOf, weekLabels } from './prefs';
import { shownIn } from './start';
import { addRec, agendaFor, calNow, holidaySet, kindList, patchRec, recsOf, S, saveSettings, setAgendas, showToast, useV } from './store';
import { recall, remember } from './device';
import { Ico, isComposing, kindHue, openRec, SAMPLE, Seg, setUI, Sw, useNarrow, useUI } from './ui';
import { DateField, Pop } from './inputs';
import { post, useBusy } from './Desk';
import { useSync } from './sync';
import { hasWork } from './pages';
import { newProps } from './views';
import { withTemplate } from './schema';
import { sampleCalAgenda } from './samples';
import { EventPop, SendButton, sendOn } from './GcalViews';
import { calKey } from './stitch';
import { allDayKey } from './event';
import { MonthPick, NewEventPop, Pending, TimeGrid } from './CalTime';

type View = 'month' | 'week' | 'day';
// 보고 있던 날: 앱을 닫기 전까지만 둔다(다른 화면에 다녀와도 그대로)
let shownAnchor: string | null = null;
// 넓은 화면의 월 보기에서 칸 하나에 보일 줄 수(막대 줄 포함)
const MONTH_ROWS = 4, MONTH_LANES = 2;
// 새 기록으로 만들 종류: 처음 것이 기본이다(두 공간 모두 일정. 업무 공간은 바로 다음이 업무)
const NEW_KINDS: Record<Space, string[]> = { home: ['event', 'todo', 'diary', 'trip', 'money', 'chore'], work: ['event', 'wtask', 'meeting', 'wproject', 'wdecision'] };
const shownKind = (id: string) => { const p = prefsOf(S.settings); return shownIn(id, p.hidden) && !menuHidden(p, id); };
const when = (ms: number) => { const d = new Date(ms); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${hm(d.getHours() * 60 + d.getMinutes())}`; };
const dowOf = (d: string) => new Date(d + 'T00:00:00').getDay();
const isRed = (d: string, hol: Map<string, string>) => new Date(d + 'T00:00:00').getDay() === 0 || hol.has(d);

// 떠 있는 창의 속: 열리면 첫 버튼에 초점을 두고 Esc로 닫는다(창 밖을 누르면 닫히는 것은 Pop이 한다)
function PopBox({ onClose, children, label }: { onClose: () => void; children: React.ReactNode; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { box.current?.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true }); }, []);
  return <div ref={box} role="dialog" aria-label={label} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>{children}</div>;
}

export function CalendarPage() { const ui = useUI(), space: Space = ui.space === 'work' && hasWork() ? 'work' : 'home'; return <Cal key={space} space={space} />; }

function Cal({ space }: { space: Space }) {
  useV();
  const T = today(), p = prefsOf(S.settings), ws = p.weekStart, narrow = useNarrow();
  const [view, setView0] = useState<View>(() => { const v = recall<string>('cal-view', 'month'); return v === 'week' || v === 'day' ? v : 'month'; });
  const [anchor, setAnchor0] = useState(shownAnchor || T), [sel, setSel] = useState<string>(shownAnchor || T);
  const [saved, setSaved] = useState<Record<string, boolean>>(() => recall('cal-src-' + space, {}));
  const [dayPop, setDayPop] = useState<{ day: string; el: HTMLElement } | null>(null), [gPop, setGPop] = useState<HTMLElement | null>(null);
  const [evPop, setEvPop] = useState<{ item: CalItem; el: HTMLElement } | null>(null), [morePop, setMorePop] = useState<HTMLElement | null>(null), [over, setOver] = useState<string | null>(null);
  // 새 일정: 시간표에서 누르거나 끈 자리(pending)와 창을 붙일 곳(el)
  const [newEv, setNewEv] = useState<{ day: string; from: number | null; to: number | null; el: HTMLElement | null; grid?: boolean } | null>(null);
  const drag = useRef<{ it: CalItem; grab: string | null } | null>(null), opened = useUI().open;
  // 기록 창이 열리면(목록이나 일정 창에서 기록을 열었거나 새 기록을 만들었을 때) 떠 있는 창을 닫는다
  useEffect(() => { if (opened) { setDayPop(null); setEvPop(null); setNewEv(null); } }, [opened]);
  const setView = (v: View) => { remember('cal-view', v); setView0(v); if (v !== 'month') setAnchor(narrow ? sel : anchor); };
  const setAnchor = (d: string) => { shownAnchor = d === T ? null : d; setAnchor0(d); };
  const pick = (d: string) => { setSel(d); setAnchor(d); };

  const gcal = SAMPLE || p.connect.calendar, srcs = calSources(space, kindList(), shownKind, { gcal, hueOf: kindHue }), on = srcOn(srcs, saved), hue = new Map(srcs.map(s => [s.id, s.hue]));
  const toggle = (id: string) => { const s = srcs.find(x => x.id === id); if (!s) return; const next = { ...saved, [id]: !on.has(id) }; if (next[id] === s.def) delete next[id]; remember('cal-src-' + space, next); setSaved(next); };
  const ix = calNow(space), weeks = view === 'month' ? monthWeeks(anchor.slice(0, 7), ws) : [weekOf(anchor, ws)], days = view === 'day' ? [anchor] : weeks.flat(), from = days[0], to = days[days.length - 1];
  // 내 일정으로 가져온 구글 캘린더 일정은 한 번만 보이게 흐린 쪽을 뺀다(같은 열쇠 cal)
  const mine = new Set(recsOf('event').filter(r => !r.deleted && r.props.cal).map(r => String(r.props.cal)));
  const gItems = on.has('gcal') ? gcalItems(days, d => SAMPLE ? sampleCalAgenda(d, T) : agendaFor(d)).filter(it => !mine.has(it.ev ? calKey(it.from, it.ev) : allDayKey(it.from, it.title))) : [];
  const extra = byDayMap([...(on.has('chore') ? choreItems(recsOf('chore'), from, to, holidaySet()) : []), ...gItems]);
  const spans = ix.spans.filter(s => on.has(s.src) && s.from <= to && s.to >= from), hol = new Map(S.settings.holidays);
  const listOf = (d: string): CalItem[] => [...spans.filter(s => s.from <= d && s.to >= d), ...dayItems(d, ix, extra, on)];
  const shift = (n: number) => {
    const a = view === 'month' ? (() => { const x = new Date(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1 + n, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-01`; })() : addDays(anchor, (view === 'day' ? 1 : 7) * n);
    setAnchor(a); if (view !== 'month') setSel(view === 'day' ? a : addDays(sel, 7 * n)); else if (narrow) setSel(a.slice(0, 7) === T.slice(0, 7) ? T : a);
  };
  const hasToday = view === 'month' ? anchor.slice(0, 7) === T.slice(0, 7) && (!narrow || sel === T) : view === 'day' ? anchor === T : days.includes(T) && (!narrow || sel === T);

  // 누르기: 달력 일정은 일정 창, 기록은 기록 창. 날짜는 넓은 화면에서 목록 창, 아이폰 폭에서는 아래 목록
  const openItem = (it: CalItem, el: HTMLElement) => { if (it.src === 'gcal') { setEvPop({ item: it, el }); return; } if (it.id) { setDayPop(null); openRec(it.id); } };
  const openDay = (d: string, el: HTMLElement) => { if (narrow && view === 'month') pick(d); else setDayPop({ day: d, el }); };
  // 끌어 옮기기(월 보기, 넓은 화면, 마우스): 놓은 날짜로 날짜 속성을 바꾼다. 기간 기록은 잡은 날에서 놓은 날까지 함께 민다
  const dragStart = (e: React.DragEvent, it: CalItem) => {
    const cell = (document.elementsFromPoint(e.clientX, e.clientY).find(x => (x as HTMLElement).dataset?.day) as HTMLElement | undefined)?.dataset.day || null;
    drag.current = { it, grab: cell }; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', it.title);
  };
  const drop = (d: string) => {
    const g = drag.current; drag.current = null; setOver(null); if (!g) return;
    const r = g.it.id ? S.recs.get(g.it.id) : undefined, res = movePlan(g.it, d, g.grab, r, { today: T, focus: recsOf('focus') });
    if (!res || !r) return; if ('error' in res) { showToast(res.error); return; }
    patchRec(r.id, { props: res.props }, { undo: true });
    const span = g.it.span ? [res.props[g.it.span[0]], res.props[g.it.span[1]]] as string[] : null;
    showToast(span ? `${r.title || '기록'}: ${fmt(span[0])}부터 ${fmt(span[1])}까지로 옮겼습니다` : `${r.title || '기록'}: ${fmt(d)} ${wday(d)}요일로 옮겼습니다`, true);
  };
  // 시간표에서 옮기거나 길이를 바꿨을 때(calendar.ts의 timePlan). 실행 취소 한 번
  const commitTime = (it: CalItem, d: string, sp: { from: number; to: number }) => {
    const r = it.id ? S.recs.get(it.id) : undefined, res = timePlan(it, d, sp, r, { today: T, focus: recsOf('focus') });
    if (!res || !r) return; if ('error' in res) { showToast(res.error); return; }
    patchRec(r.id, { props: res.props, ...(res.body != null ? { body: res.body } : {}) }, { undo: true });
    showToast(`${r.title || '일정'}: ${fmt(d)} ${wday(d)}요일 ${josa(slotText(sp.from, sp.to), '으로')} 옮겼습니다`, true);
  };
  const dnd = (d: string) => narrow ? {} : { onDragOver: (e: React.DragEvent) => { if (!drag.current) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (over !== d) setOver(d); }, onDragLeave: () => { if (over === d) setOver(null); }, onDrop: (e: React.DragEvent) => { if (!drag.current) return; e.preventDefault(); drop(d); } };
  const canDrag = (it: CalItem) => !narrow && !it.fixed && !!it.id;
  // 다른 종류로 새 기록: 그 날짜를 날짜 속성에 넣어 만들고 기록 창을 연다
  const makeOther = (k: Kind, d: string) => { const dp = dateProp(k)!, r = addRec(k.id, withTemplate(k, { props: { ...newProps(k), [dp.key]: d } })); setNewEv(null); setDayPop(null); setUI({ open: r.id }, true); };

  const item = (it: CalItem) => <button key={it.key} type="button" className="cv-i" style={{ '--th': hue.get(it.src) ?? 48 } as any} {...(it.src === 'gcal' ? { 'data-cal': '' } : {})} {...(it.core ? { 'data-core': '' } : it.side ? { 'data-side': '' } : {})} {...(it.done ? { 'data-done': '' } : {})}
    draggable={canDrag(it)} onDragStart={e => dragStart(e, it)} onDragEnd={() => { drag.current = null; setOver(null); }}
    aria-label={`${it.src === 'gcal' ? '구글 캘린더 일정' : srcs.find(s => s.id === it.src)?.name || ''}: ${it.title}${it.time ? `, ${slotText(it.time[0], it.time[1])}` : it.allDay ? ', 종일' : ''}${it.tag ? `, ${it.tag}` : ''}${it.done ? ', 완료' : ''}`}
    onClick={e => { e.stopPropagation(); openItem(it, e.currentTarget); }}><i className="cv-dot" />{it.time ? <time>{hm(it.time[0])}</time> : null}<span>{it.title}</span></button>;
  const cell = (d: string, lanes: number, hiddenBars: number, inMonth: boolean) => {
    const its = dayItems(d, ix, extra, on), fit = cellFit(lanes, its.length, MONTH_ROWS, hiddenBars), n = its.length + spans.filter(s => s.from <= d && s.to >= d).length;
    return <div key={d} className="cv-d" data-day={d} {...(d === T ? { 'data-today': '' } : {})} {...(!inMonth ? { 'data-out': '' } : {})} {...(isRed(d, hol) ? { 'data-red': '' } : {})} {...(dowOf(d) === 6 ? { 'data-sat': '' } : dowOf(d) === 0 ? { 'data-sun': '' } : {})} {...(over === d ? { 'data-over': '' } : {})} {...(narrow && sel === d ? { 'data-sel': '' } : {})}
      onClick={e => openDay(d, e.currentTarget)} {...dnd(d)}>
      <div className="cv-dh"><button type="button" className="cv-dn" aria-label={`${fmt(d)} ${wday(d)}요일${hol.get(d) ? ', ' + hol.get(d) : ''}, ${n}건, 목록 보기`} onClick={e => { e.stopPropagation(); openDay(d, e.currentTarget.closest('.cv-d') as HTMLElement); }}>{!inMonth && d.slice(8) === '01' ? `${Number(d.slice(5, 7))}월 1일` : Number(d.slice(8))}</button>
        {hol.get(d) && !narrow ? <i className="cv-hol">{hol.get(d)}</i> : null}
        {narrow ? null : <button type="button" className="cv-add" aria-label={`${fmt(d)}에 새 일정 추가`} onClick={e => { e.stopPropagation(); setNewEv({ day: d, from: null, to: null, el: e.currentTarget }); }}><Ico k="plus" /></button>}</div>
      {narrow ? <span className="cv-dots" aria-hidden="true">{its.slice(0, 4).map(it => <i key={it.key} style={{ '--th': hue.get(it.src) ?? 48 } as any} {...(it.src === 'gcal' ? { 'data-cal': '' } : {})} />)}</span>
        : <div className="cv-its">{its.slice(0, fit.show).map(item)}{fit.more ? <button type="button" className="cv-more" onClick={e => { e.stopPropagation(); openDay(d, e.currentTarget.closest('.cv-d') as HTMLElement); }}>{fit.more}건 더</button> : null}</div>}
    </div>;
  };
  const week = (w: string[]) => {
    const bars = weekBars(spans, w), lanes = Math.min(MONTH_LANES, bars.reduce((m, b) => Math.max(m, b.lane + 1), 0)), month = anchor.slice(0, 7);
    return <div key={w[0]} className="cv-wk" style={{ '--ln': lanes } as any}>
      {w.map(d => cell(d, lanes, bars.filter(b => b.lane >= lanes && w.indexOf(d) >= b.col && w.indexOf(d) < b.col + b.len).length, d.slice(0, 7) === month))}
      {bars.filter(b => b.lane < lanes).map(b => <button key={b.item.key} type="button" className="cv-bar" style={{ '--c': b.col, '--n': b.len, '--l': b.lane, '--th': hue.get(b.item.src) ?? 48 } as any} {...(b.cutL ? { 'data-cl': '' } : {})} {...(b.cutR ? { 'data-cr': '' } : {})} {...(b.item.done ? { 'data-done': '' } : {})}
        draggable={canDrag(b.item)} onDragStart={e => dragStart(e, b.item)} onDragEnd={() => { drag.current = null; setOver(null); }} tabIndex={narrow ? -1 : 0}
        aria-label={`${srcs.find(s => s.id === b.item.src)?.name || ''}: ${b.item.title}, ${fmt(b.item.from)}부터 ${fmt(b.item.to)}까지`} onClick={e => { e.stopPropagation(); if (narrow) pick(w[b.col]); else openItem(b.item, e.currentTarget); }}>{narrow ? null : <span>{b.item.title}</span>}</button>)}
    </div>;
  };

  const base = srcs.filter(s => !s.id.startsWith('k:') && s.id !== 'sub'), others = srcs.filter(s => s.id.startsWith('k:') || s.id === 'sub');
  const chip = (s: CalSrc) => <button key={s.id} type="button" className="cv-chip" aria-pressed={on.has(s.id)} style={{ '--th': s.hue } as any} {...(s.id === 'gcal' ? { 'data-cal': '' } : {})} onClick={() => toggle(s.id)}><i />{s.name}</button>;
  // 머리: 월 보기는 「12월 2026」을 눌러 월과 연도 선택, 주와 일 보기는 기간 글을 눌러 날짜 선택
  const title = view === 'month' ? <MonthPick ym={anchor.slice(0, 7)} onPick={ym => { const d = ym === T.slice(0, 7) ? T : ym + '-01'; setAnchor(d); setSel(d); }} />
    : <DateField cls="cv-tdate" label={view === 'week' ? '주 선택' : '날짜 선택'} value={view === 'day' || narrow ? (view === 'day' ? anchor : sel) : anchor} clear={false} format={d => view === 'week' ? weekLabel(weekOf(d, ws)) : `${fmt(d)} ${wday(d)}요일`} onChange={v => { if (v) { setAnchor(v); setSel(v); } }} />;
  const grid = (ds: string[]) => <TimeGrid days={ds} items={d => dayItems(d, ix, extra, on)} spans={spans} hue={hue} srcs={srcs} narrow={narrow} hol={hol} pending={newEv?.grid ? { day: newEv.day, from: newEv.from!, to: newEv.to! } : null}
    onItem={openItem} onDay={(d, el) => setDayPop({ day: d, el })} onCommit={commitTime} onNew={(pp: Pending) => setNewEv({ ...pp, el: null, grid: true })} onPendingEl={el => { if (el && newEv?.grid && !newEv.el) setNewEv({ ...newEv, el }); }} />;
  const otherKinds = newKinds(space).filter(k => k.id !== 'event');
  return <>
    <div className="head"><div><h1>캘린더</h1><div className="sub">{space === 'work' ? '업무의 기한과 일정을 한곳에서 확인합니다' : '날짜가 있는 기록을 한곳에서 확인합니다'}</div></div>
      <div className="tools"><Seg value={view} label="보기" options={[['month', '월'], ['week', '주'], ['day', '일']]} onChange={v => setView(v)} /></div></div>
    <div className="body cv" data-view={view}>
      <div className="cv-nav">{title}
        <button className="btn rnd" aria-label={view === 'month' ? '이전 달' : view === 'week' ? '이전 주' : '이전 날'} onClick={() => shift(-1)}><Ico k="left" /></button><button className="btn rnd" aria-label={view === 'month' ? '다음 달' : view === 'week' ? '다음 주' : '다음 날'} onClick={() => shift(1)}><Ico k="right" /></button>
        <button className="btn" disabled={hasToday} onClick={() => { setAnchor(T); setSel(T); }}>오늘</button></div>
      <div className="cv-src" role="group" aria-label="표시할 종류">{base.map(chip)}{others.filter(s => on.has(s.id)).map(chip)}
        {others.length ? <button type="button" className="cv-chip cv-ot" aria-haspopup="dialog" aria-expanded={!!morePop} onClick={e => setMorePop(e.currentTarget)}><Ico k="plus" />다른 종류</button> : null}
        <button type="button" className="cv-chip cv-gb" aria-haspopup="dialog" aria-expanded={!!gPop} {...(p.connect.calendar || p.connect.calendarWrite ? { 'data-on': '' } : {})} onClick={e => setGPop(e.currentTarget)}><Ico k="cal" />구글 캘린더</button></div>
      <GcalLine gcal={gcal} days={days} onOpen={el => setGPop(el)} />
      {view === 'month' ? <div className="cv-grid" role="grid" aria-label={`${Number(anchor.slice(5, 7))}월 캘린더`}>
          <div className="cv-wd" aria-hidden="true">{weekLabels(ws).map((w, i) => <span key={w} {...((ws === 1 ? i === 6 : i === 0) ? { 'data-red': '' } : (ws === 1 ? i === 5 : i === 6) ? { 'data-sat': '' } : {})}>{w}</span>)}</div>
          {weeks.map(week)}</div>
        : view === 'week' && narrow ? <>
          <div className="wk-strip cv-strip" role="tablist" aria-label="요일">{days.map(d => <button key={d} type="button" role="tab" data-day={d} aria-selected={d === sel} {...(d === T ? { 'data-today': '' } : {})} onClick={() => setSel(d)}><b>{dayName(d)}</b><span>{Number(d.slice(8))}</span><i>{listOf(d).length || ''}</i></button>)}</div>
          {grid([days.includes(sel) ? sel : days[0]])}</>
        : grid(days)}
      {narrow && view === 'month' ? <DayList day={sel} items={listOf(sel)} hue={hue} srcs={srcs} space={space} hol={hol.get(sel)} onItem={openItem} onEvent={el => setNewEv({ day: sel, from: null, to: null, el })} onOther={makeOther} /> : null}
      <p className="cal-leg">{view === 'month' ? (narrow ? '날짜를 누르면 아래에서 그날의 기록을 볼 수 있습니다. 기록을 누르면 기록 창이 열립니다.' : '날짜를 누르면 그날의 기록 목록이 열리고, 기록을 누르면 기록 창이 열립니다. 칸의 +를 누르면 해당 날짜에 새 일정을 추가할 수 있고, 기록을 다른 날짜로 끌어 옮길 수 있습니다. 옮긴 기록은 실행 취소로 되돌릴 수 있습니다.')
        : narrow ? '빈 시간을 누르면 해당 시각에 새 일정을 추가할 수 있습니다. 블록을 누르면 기록 창이 열립니다.' : '빈 시간을 누르면 한 시간짜리 새 일정을 추가할 수 있고, 끌어서 일정의 길이를 정할 수도 있습니다. 블록을 끌어 다른 시간이나 요일로 옮기고, 아래쪽 가장자리를 끌어 일정의 길이를 바꿀 수 있습니다. 옮긴 일정은 실행 취소로 되돌릴 수 있습니다.'}
        {gcal ? ' 흐리게 표시된 항목은 구글 캘린더 일정입니다. 누르면 내 일정으로 가져오거나 회의록을 만들 수 있습니다.' : ''}</p>
    </div>
    {dayPop ? <Pop anchor={dayPop.el} onClose={() => setDayPop(null)} cls="menu cv-pop" title={`${fmt(dayPop.day)} ${wday(dayPop.day)}요일`}><PopBox label={`${fmt(dayPop.day)} 기록 목록`} onClose={() => { const el = dayPop.el; setDayPop(null); (el.querySelector<HTMLElement>('.cv-dn') || el).focus({ preventScroll: true }); }}><DayList day={dayPop.day} items={listOf(dayPop.day)} hue={hue} srcs={srcs} space={space} hol={hol.get(dayPop.day)} onItem={openItem} onEvent={el => setNewEv({ day: dayPop.day, from: null, to: null, el })} onOther={makeOther} /></PopBox></Pop> : null}
    {newEv?.el ? <NewEventPop anchor={newEv.el} day={newEv.day} from={newEv.from} to={newEv.to} space={space} others={otherKinds} onOther={makeOther} onClose={() => { setNewEv(null); setDayPop(null); }} /> : null}
    {evPop ? <EventPop item={evPop.item} anchor={evPop.el} onClose={() => { const el = evPop.el; setEvPop(null); if (el.isConnected) el.focus({ preventScroll: true }); }} /> : null}
    {morePop ? <Pop anchor={morePop} onClose={() => setMorePop(null)} cls="menu cv-more-pop" title="다른 종류"><PopBox label="다른 종류" onClose={() => { const el = morePop; setMorePop(null); el.focus({ preventScroll: true }); }}><div className="cv-mo"><p className="note-ex">날짜가 있는 다른 종류의 기록도 캘린더에 표시할 수 있습니다. 선택한 내용은 이 기기에 저장됩니다.</p><div className="cv-src">{others.map(chip)}</div></div></PopBox></Pop> : null}
    {gPop ? <Pop anchor={gPop} onClose={() => setGPop(null)} cls="menu cv-gp-pop" title="구글 캘린더"><PopBox label="구글 캘린더" onClose={() => { const el = gPop; setGPop(null); el.focus({ preventScroll: true }); }}><GcalPanel days={days} /></PopBox></Pop> : null}
  </>;
}

// 불러오기: 보고 있는 기간(월 보기는 칸에 보이는 6주까지, 주와 일 보기는 그 기간)을 한 번에 불러온다. 누를 때만
function useLoad(days: string[]): [boolean, () => void] {
  const [busy, run] = useBusy('cal-range');
  return [busy, () => run(async () => { const j = await post('/api/agenda/range', { from: days[0], to: days[days.length - 1] }); if (Array.isArray(j.days)) setAgendas(j.days); showToast(j.skipped ? j.note : `구글 캘린더 일정 ${j.count}건을 불러왔습니다`); })];
}
const lastAt = (days: string[]) => { const ats = days.map(d => agendaFor(d)?.at || 0); return { last: Math.max(0, ...ats), gaps: ats.filter(a => !a).length }; };

// 구글 캘린더 줄: 불러오기를 꺼 두었으면 연결 버튼 하나, 켰으면 마지막으로 불러온 때와 다시 불러오기(한 번도 불러오지 않은 기간에는 지금 불러오기)
function GcalLine({ gcal, days, onOpen }: { gcal: boolean; days: string[]; onOpen: (el: HTMLElement) => void }) {
  const [busy, load] = useLoad(days), sync = useSync();
  if (SAMPLE) return <p className="cv-g">흐리게 표시된 항목은 구글 캘린더 일정의 예시입니다. 샘플에서는 구글 캘린더를 불러오지 않습니다.</p>;
  if (!gcal) return <div className="cv-g"><button type="button" className="btn sm" onClick={e => onOpen(e.currentTarget)}><Ico k="cal" />구글 캘린더 연결</button></div>;
  const { last, gaps } = lastAt(days);
  return <div className="cv-g"><span>{last ? `구글 캘린더: ${when(last)}에 불러옴${gaps ? `, 불러오지 않은 날 ${gaps}일` : ''}` : '이 기간의 구글 캘린더 일정은 아직 불러오지 않았습니다'}</span>
    {sync === 'off' ? null : <button className={'btn sm' + (last ? ' q' : ' p')} disabled={busy} onClick={load}><Ico k="again" />{busy ? '불러오는 중' : last ? '구글 캘린더 다시 불러오기' : '지금 불러오기'}</button>}</div>;
}

// 구글 캘린더 창: 불러오기와 보내기 스위치(설정 화면과 같은 값, 둘 다 기본 꺼짐), 지금 불러오기, 마지막으로 불러온 때. 켜자마자 불러오지 않고 「지금 불러오기」를 눌러야 불러온다
function GcalPanel({ days }: { days: string[] }) {
  useV();
  const p = prefsOf(S.settings), c = p.connect, [busy, load] = useLoad(days), sync = useSync(), [fresh, setFresh] = useState(false), { last } = lastAt(days);
  const set = (k: 'calendar' | 'calendarWrite', v: boolean) => { saveSettings({ connect: { ...c, [k]: v } }); if (k === 'calendar') setFresh(v); };
  return <div className="cv-gp">
    <div className="tt-pt"><b>구글 캘린더</b><small>이 맥의 Claude 계정에 연결된 구글 캘린더를 사용합니다</small></div>
    {SAMPLE ? <p className="note-ex">샘플에서는 구글 캘린더에 연결하지 않습니다. 흐리게 표시된 항목은 예시입니다. 맥에서 실행한 결 앱에서는 이 창에서 연결을 켤 수 있습니다.</p> : null}
    <div className="cv-gr"><div className="o"><b>구글 캘린더 일정 불러오기</b><small>캘린더와 하루 일정표에 구글 캘린더 일정을 흐리게 표시합니다. 「지금 불러오기」를 누를 때만 불러옵니다</small></div><Sw on={c.calendar} label="구글 캘린더 일정 불러오기" disabled={SAMPLE} onChange={v => set('calendar', v)} /></div>
    <div className="cv-gr"><div className="o"><b>구글 캘린더로 보내기</b><small>날짜가 있는 기록을 구글 캘린더에 일정으로 추가합니다. 보낼 때마다 확인을 받고, 이미 있는 일정을 수정하거나 삭제하지 않습니다</small></div><Sw on={c.calendarWrite} label="구글 캘린더로 보내기" disabled={SAMPLE} onChange={v => set('calendarWrite', v)} /></div>
    {!SAMPLE && c.calendar ? <div className="cv-gl"><span className="note-ex">{last ? `마지막으로 불러온 시간: ${when(last)}` : '이 기간의 일정은 아직 불러오지 않았습니다'}</span>
      {sync === 'off' ? <span className="note-ex">서버에 연결되어 있을 때 불러올 수 있습니다</span> : <button type="button" className={'btn sm' + (fresh || !last ? ' p' : '')} disabled={busy} onClick={() => { setFresh(false); load(); }}><Ico k="again" />{busy ? '불러오는 중' : '지금 불러오기'}</button>}</div> : null}
  </div>;
}

// 그날의 목록: 기록과 달력 일정, 줄마다 구글 캘린더로 보내기(설정에서 켰을 때 작은 아이콘 버튼), 아래에 새 일정과 다른 종류
function DayList({ day, items, hue, srcs, space, hol, onItem, onEvent, onOther }: { day: string; items: CalItem[]; hue: Map<string, number>; srcs: CalSrc[]; space: Space; hol?: string; onItem: (it: CalItem, el: HTMLElement) => void; onEvent: (el: HTMLElement) => void; onOther: (k: Kind, d: string) => void }) {
  const T = today(), send = sendOn(), ks = newKinds(space);
  return <section className="cv-list" aria-label={`${fmt(day)} ${wday(day)}요일 기록`}>
    <div className="cv-lh"><b {...(day === T ? { 'data-today': '' } : {})}>{fmt(day)} {wday(day)}요일{day === T ? ', 오늘' : ''}</b><small>{hol ? `${hol}, ` : ''}{items.length}건</small></div>
    {items.length ? items.map(it => { const r = it.id ? S.recs.get(it.id) : undefined, name = it.src === 'gcal' ? '구글 캘린더' : srcs.find(s => s.id === it.src)?.name || '';
      const sub = [name, isEventSrc(it.src) ? '' : it.tag, it.time ? slotText(it.time[0], it.time[1]) : it.allDay ? '종일' : '', it.from !== it.to ? `${fmt(it.from)}부터 ${fmt(it.to)}까지` : '', it.src === 'event' && r?.props.place ? r.props.place : '', it.sub, it.done ? '완료' : ''].filter(Boolean).join(', ');
      return <div key={it.key} className="cv-row" style={{ '--th': hue.get(it.src) ?? 48 } as any} {...(it.src === 'gcal' ? { 'data-cal': '' } : {})} {...(it.core ? { 'data-core': '' } : it.side ? { 'data-side': '' } : {})} {...(it.done ? { 'data-done': '' } : {})}>
        <button type="button" className="o" onClick={e => onItem(it, e.currentTarget)}><i className="cv-dot" /><span><b>{it.title}</b><small>{sub}</small></span></button>
        {send && r && sendKind(r) ? <SendButton rec={r} day={it.from === it.to ? day : it.from} time={it.time || null} cls="btn sm q" icon /> : null}</div>; })
      : <p className="note-ex cv-none">표시할 기록이 없습니다.</p>}
    <div className="cv-new"><span className="note-ex">이 날짜에 새 기록 추가</span>
      <button type="button" className="btn sm p" onClick={e => onEvent(e.currentTarget)}><Ico k="plus" />일정</button>
      {ks.filter(k => k.id !== 'event').map(k => <button key={k.id} type="button" className="btn sm q" onClick={() => onOther(k, day)}>{k.name}</button>)}</div>
  </section>;
}

// 새 기록으로 고를 수 있는 종류: 일정은 메뉴에서 꺼 두었어도 늘 쓸 수 있고, 다른 종류는 메뉴에 보이는 것만. 개인 공간은 날짜 속성이 있는 내가 만든 종류도
function newKinds(space: Space): Kind[] {
  const out: Kind[] = []; for (const id of NEW_KINDS[space]) { const k = S.kinds.get(id); if (k && !k.hidden && (id === 'event' || shownKind(id)) && dateProp(k)) out.push(k); }
  if (space === 'home') for (const k of kindList()) if (!k.builtin && !k.sub && !k.hidden && k.space !== 'work' && shownKind(k.id) && dateProp(k) && !out.includes(k)) out.push(k);
  return out;
}
