// 캘린더 화면의 시간표와 작은 창들(2026-12-01): 주와 일 보기의 시간표(TimeGrid), 새 일정 창(NewEventPop), 월과 연도 선택(MonthPick).
// 시간표: 왼쪽에 시간 눈금, 날마다 한 칸. 시간이 있는 것(일정, 핵심과 블록, 시간이 있는 회의록, 구글 캘린더 일정)은 시작과 종료에 맞춘 블록이고 겹치면 나란히 나눈다(plan.ts의 lanes).
// 시간이 없는 것과 기간 막대는 위쪽 종일 줄에 둔다(많으면 「N건 더」로 접고 누르면 그날 목록). 보이는 범위는 7시부터 22시, 그 밖에 블록이 있으면 넓힌다(calendar.ts의 timeRange).
// 빈 시간을 누르면 그 시각으로 한 시간짜리 새 일정 창이 열리고, 넓은 화면에서는 끌어서 길이를 정한다. 블록은 마우스로 끌어 다른 시간이나 요일로 옮기고 아래쪽 가장자리로 길이를 바꾼다(15분 단위).
// 옮길 수 있는 것은 일정, 핵심과 블록, 시간이 있는 회의록이고(calendar.ts의 timeMovable, timePlan), 구글 캘린더 일정은 옮기지 않는다.
import { isEventSrc, whoText } from './calendar';
import { useEffect, useRef, useState } from 'react';
import { fmt, Kind, today, wday } from './model';
import { CalItem, CalSrc, DAY_MARKS, isTimed, restBands, timeMovable, timeRange } from './calendar';
import { hm, lanes, minOf, slotText, snap, STEP } from './plan';
import { dayName } from './week';
import { eventProps, peopleText } from './event';
import { quarterTimes } from './gcal';
import { addRec, S, showToast } from './store';
import { Ico, isComposing, Seg } from './ui';
import { DateField, Pop, Select } from './inputs';
import { withTemplate } from './schema';

const pad = (n: number) => String(n).padStart(2, '0');
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export interface Pending { day: string; from: number; to: number }
type Ges = { it?: CalItem; mode: 'move' | 'size' | 'new'; day: string; x: number; y: number; from: number; to: number; off: number; moved: boolean };

export function TimeGrid({ days, items, spans, hue, srcs, narrow, hol, pending, onItem, onDay, onNew, onCommit, onPendingEl }: {
  days: string[]; items: (d: string) => CalItem[]; spans: CalItem[]; hue: Map<string, number>; srcs: CalSrc[]; narrow: boolean; hol: Map<string, string>; pending: Pending | null;
  onItem: (it: CalItem, el: HTMLElement) => void; onDay: (d: string, el: HTMLElement) => void; onNew: (p: Pending) => void; onCommit: (it: CalItem, day: string, span: { from: number; to: number }) => void; onPendingEl: (el: HTMLElement | null) => void;
}) {
  const T = today(), [now, setNow] = useState(nowMin), hasToday = days.includes(T);
  useEffect(() => { if (!hasToday) return; const id = setInterval(() => setNow(nowMin()), 30000); return () => clearInterval(id); }, [hasToday]);
  const per = new Map(days.map(d => [d, items(d)])), timed = new Map(days.map(d => [d, per.get(d)!.filter(isTimed)]));
  const range = timeRange([...timed.values()].flat(), hasToday ? now : null), total = range.to - range.from, HH = narrow ? 56 : 48;
  const body = useRef<HTMLDivElement>(null), ges = useRef<Ges | null>(null), dragged = useRef(false);
  const [drag, setDrag0] = useState<{ key: string; day: string; from: number; to: number } | null>(null), dragRef = useRef<typeof drag>(null), setDrag = (d: typeof drag) => { dragRef.current = d; setDrag0(d); };
  const [newSpan, setNewSpan0] = useState<Pending | null>(null), newRef = useRef<Pending | null>(null), setNewSpan = (p: Pending | null) => { newRef.current = p; setNewSpan0(p); };
  // 처음 열 때 지금 시각(오늘이 없으면 아침 9시) 근처가 보이게 본문을 넘긴다
  // 처음 보이는 자리에서 그 시각이 이미 보이면 넘기지 않는다(머리와 요일이 보이게)
  useEffect(() => { const m = document.getElementById('main'), b = body.current; if (!m || !b) return; const at = hasToday ? now : 9 * 60, y = b.getBoundingClientRect().top - m.getBoundingClientRect().top + m.scrollTop + (at - range.from) / 60 * HH;
    if (y - m.scrollTop > m.clientHeight * 0.8 || y < m.scrollTop) m.scrollTo({ top: Math.max(0, y - m.clientHeight * 0.35) }); }, [days.join()]); // eslint-disable-line
  const top = (m: number) => `${(m - range.from) / 60 * HH}px`;
  // 포인터 아래의 날과 시각
  const spot = (x: number, y: number): { day: string; at: number } | null => {
    for (const c of body.current?.querySelectorAll<HTMLElement>('.tq-col') || []) { const r = c.getBoundingClientRect(); if (x >= r.left && x <= r.right || days.length === 1) return { day: c.dataset.day!, at: range.from + (Math.max(r.top, Math.min(r.bottom, y)) - r.top) / r.height * total }; }
    return null;
  };
  const begin = (e: React.PointerEvent, mode: Ges['mode'], day: string, it?: CalItem) => {
    if (e.button !== 0) return; if (mode !== 'new' && e.pointerType !== 'mouse') return; // 손가락으로는 누르기만 한다(화면 넘기기와 부딪히지 않게)
    const sp = spot(e.clientX, e.clientY); if (!sp) return;
    if (mode !== 'new') { e.stopPropagation(); (e.currentTarget as Element).setPointerCapture?.(e.pointerId); }
    const f = it?.time ? it.time[0] : Math.floor(sp.at / STEP) * STEP, t = it?.time ? it.time[1] : f + 60;
    ges.current = { it, mode, day, x: e.clientX, y: e.clientY, from: f, to: t, off: sp.at - f, moved: false };
  };
  const move = (e: React.PointerEvent) => {
    const g = ges.current; if (!g) return; if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5) return;
    if (g.mode === 'new' && e.pointerType !== 'mouse') { ges.current = null; return; } // 손가락으로 끌면 화면 넘기기
    if (!g.moved && g.mode === 'new') (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    g.moved = true; const sp = spot(e.clientX, e.clientY); if (!sp) return;
    if (g.mode === 'new') { const a = Math.floor(Math.min(sp.at, g.from) / STEP) * STEP, b = Math.max(g.from + STEP, Math.ceil(Math.max(sp.at, g.from) / STEP) * STEP); setNewSpan({ day: g.day, from: Math.max(range.from, a), to: Math.min(range.to, b) }); return; }
    if (g.mode === 'size') { setDrag({ key: g.it!.key, day: g.day, from: g.from, to: Math.max(g.from + STEP, Math.min(1440, snap(sp.at))) }); return; }
    const len = g.to - g.from, f = Math.max(0, Math.min(1440 - len, snap(sp.at - g.off))); setDrag({ key: g.it!.key, day: sp.day, from: f, to: f + len });
  };
  const end = (e: React.PointerEvent) => {
    const g = ges.current; ges.current = null; if (!g) return;
    if (g.mode === 'new') { const p = newRef.current; setNewSpan(null); if (g.moved && p) onNew(p); else if (!g.moved) { const sp = spot(e.clientX, e.clientY); if (sp) { const f = Math.max(0, Math.min(1380, Math.floor(sp.at / STEP) * STEP)); onNew({ day: sp.day, from: f, to: f + 60 }); } } return; }
    const d = dragRef.current; setDrag(null);
    if (g.moved) { dragged.current = true; setTimeout(() => { dragged.current = false; }, 0); if (d && g.it) onCommit(g.it, d.day, { from: d.from, to: d.to }); }
  };
  const hours: number[] = []; for (let h = range.from; h <= range.to; h += 60) hours.push(h);
  const name = (src: string) => src === 'gcal' ? '구글 캘린더' : srcs.find(s => s.id === src)?.name || '';
  const chip = (it: CalItem, d: string) => <button key={it.key} type="button" className="tq-c" style={{ '--th': hue.get(it.src) ?? 48 } as any} {...(it.src === 'gcal' ? { 'data-cal': '' } : {})} {...(it.done ? { 'data-done': '' } : {})} {...(it.from !== it.to ? { 'data-span': '' } : {})}
    aria-label={`${name(it.src)}: ${it.title}${it.from !== it.to ? `, ${fmt(it.from)}부터 ${fmt(it.to)}까지` : it.allDay ? ', 종일' : ''}${it.tag ? `, ${it.tag}` : ''}`} onClick={e => onItem(it, e.currentTarget)}><i className="cv-dot" /><span>{it.title}</span></button>;
  const cap = narrow ? 4 : 3;
  return <div className="tq" style={{ '--n': days.length, '--hh': HH + 'px' } as any} data-n={days.length}>
    <div className="tq-head"><span />{days.map(d => <button key={d} type="button" className="tq-dh" {...(d === T ? { 'data-today': '' } : {})} {...(new Date(d + 'T00:00:00').getDay() === 0 || hol.has(d) ? { 'data-red': '' } : {})} aria-label={`${fmt(d)} ${wday(d)}요일${hol.get(d) ? ', ' + hol.get(d) : ''}, 목록 보기`} onClick={e => onDay(d, e.currentTarget)}><small>{dayName(d)}</small><b>{Number(d.slice(8))}</b>{hol.get(d) ? <i>{hol.get(d)}</i> : null}</button>)}</div>
    <div className="tq-all"><span className="tq-al">종일</span>{days.map(d => { const its = [...spans.filter(s => s.from <= d && s.to >= d), ...per.get(d)!.filter(x => !isTimed(x))], more = its.length > cap ? its.length - (cap - 1) : 0;
      return <div key={d} className="tq-ac">{(more ? its.slice(0, cap - 1) : its).map(it => chip(it, d))}{more ? <button type="button" className="cv-more" onClick={e => onDay(d, e.currentTarget)}>{more}건 더</button> : null}</div>; })}</div>
    <div className="tq-body" ref={body} style={{ height: total / 60 * HH }}>
      <div className="tq-hours" aria-hidden="true">{hours.map(h => days.length === 1 && hasToday && Math.abs(h - now) < 14 ? null : <span key={h} style={{ top: top(h) }} {...(DAY_MARKS.includes(h) ? { 'data-mark': '' } : {})}>{h === 1440 ? '24시' : `${h / 60}시`}</span>) /* 하루짜리에서 지금 시각 글과 겹치는 정시는 적지 않는다 */}</div>
      {days.map(d => { const list = timed.get(d)!.map(it => drag && drag.key === it.key ? { ...it, time: [drag.from, drag.to] as [number, number] } : it).filter(it => !(drag && drag.key === it.key && drag.day !== d));
        if (drag && drag.day === d && !list.some(x => x.key === drag.key)) { const src = [...timed.values()].flat().find(x => x.key === drag.key); if (src) list.push({ ...src, time: [drag.from, drag.to] }); }
        const lane = lanes(list.map(it => ({ id: it.key, from: it.time![0], to: it.time![1] }))), ghost = newSpan?.day === d ? newSpan : pending?.day === d ? pending : null;
        return <div key={d} className="tq-col" data-day={d} {...(d === T ? { 'data-today': '' } : {})} {...([0, 6].includes(new Date(d + 'T00:00:00').getDay()) || hol.has(d) ? { 'data-off': '' } : {})} role="group" aria-label={`${fmt(d)} ${wday(d)}요일 시간표. 빈 시간을 누르면 새 일정을 추가할 수 있습니다`}
          onPointerDown={e => { if (!(e.target as HTMLElement).closest('.tq-b')) begin(e, 'new', d); }} onPointerMove={move} onPointerUp={end} onPointerCancel={() => { ges.current = null; setNewSpan(null); setDrag(null); }}>
          {restBands(range).map(([a, b]) => <i key={'r' + a} className="tq-rest" {...(a === range.from ? { 'data-s': '' } : {})} {...(b === range.to ? { 'data-e': '' } : {})} style={{ top: top(a), height: `${(b - a) / 60 * HH}px` }} />)}
          {hours.slice(0, -1).map(h => <i key={h} className="tq-line" style={{ top: top(h) }} {...(h === range.from ? { 'data-top': '' } : DAY_MARKS.includes(h) ? { 'data-mark': '' } : {})} />)}
          {list.map(it => { const l = lane.get(it.key) || { col: 0, cols: 1 }, [f, t] = it.time!, len = t - f, mv = !narrow && timeMovable(it);
            return <div key={it.key} className="tq-b" role="button" tabIndex={0} style={{ top: top(f), height: `calc(${len / 60} * var(--hh) - 2px)`, left: `calc(100% * ${l.col / l.cols} + 2px)`, width: `calc(100% / ${l.cols} - 4px)`, '--th': hue.get(it.src) ?? 48 } as any}
              {...(it.src === 'gcal' ? { 'data-cal': '' } : {})} {...(it.core ? { 'data-core': '' } : it.side ? { 'data-side': '' } : {})} {...(it.done ? { 'data-done': '' } : {})} {...(len <= 30 ? { 'data-short': '' } : {})} {...(len < 20 ? { 'data-tiny': '', title: `${it.title}, ${slotText(f, t)}` } : {})} {...(drag?.key === it.key ? { 'data-drag': '' } : {})} {...(mv ? { 'data-mv': '' } : {})}
              aria-label={`${name(it.src)}: ${it.title}, ${fmt(d)} ${slotText(f, t)}${whoText(it) ? `, ${whoText(it)}` : ''}${it.done ? ', 완료' : ''}`}
              onPointerDown={e => { if (mv) begin(e, 'move', d, it); else e.stopPropagation(); }} onPointerMove={move} onPointerUp={end}
              onClick={e => { if (!dragged.current) onItem(it, e.currentTarget); }} onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !isComposing(e)) { e.preventDefault(); onItem(it, e.currentTarget); } }}>
              <b>{it.core ? <Ico k="aim" /> : null}{it.title}</b><small>{slotText(f, t)}{it.tag && !isEventSrc(it.src) ? `, ${it.tag}` : ''}{len > 30 && whoText(it) ? `, ${whoText(it)}` : ''}</small>
              {mv ? <i className="tq-size" aria-hidden="true" onPointerDown={e => { e.stopPropagation(); begin(e, 'size', d, it); }} /> : null}</div>; })}
          {ghost ? <div className="tq-b tq-new" ref={el => { if (pending?.day === d && !newSpan) onPendingEl(el); }} style={{ top: top(ghost.from), height: `calc(${(ghost.to - ghost.from) / 60} * var(--hh) - 2px)` }} aria-hidden="true"><b>새 일정</b><small>{slotText(ghost.from, ghost.to)}</small></div> : null}
          {d === T && now >= range.from && now <= range.to ? <div className="tt-now" style={{ top: top(now) }} aria-label={`현재 시각 ${hm(now)}`}><span>{hm(now)}</span></div> : null}
        </div>; })}
    </div>
  </div>;
}

// 새 일정 창: 제목, 날짜, 시간(종일 또는 시작과 종료, 15분 단위), 장소, 만난 사람. 저장하면 캘린더에 바로 보이고 실행 취소로 지운다. 아래에서 다른 종류로 추가할 수도 있다
export function NewEventPop({ anchor, day, from, to, space, others, onOther, onClose }: { anchor: HTMLElement; day: string; from: number | null; to: number | null; space: 'home' | 'work'; others: Kind[]; onOther: (k: Kind, day: string) => void; onClose: () => void }) {
  const times = quarterTimes().map(t => [t, t] as [string, string]);
  const [date, setDate] = useState(day), [allDay, setAllDay] = useState(from == null), [f, setF] = useState(from != null ? hm(from) : '09:00'), [t, setT] = useState(to != null ? (to >= 1440 ? '24:00' : hm(to)) : '10:00'), [err, setErr] = useState('');
  const title = useRef<HTMLInputElement>(null), place = useRef<HTMLInputElement>(null), ppl = useRef<HTMLInputElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const save = () => {
    const a = allDay ? null : minOf(f), b = allDay ? null : minOf(t);
    if (!allDay && (a == null || b == null || b <= a)) { setErr('종료 시간은 시작 시간보다 뒤여야 합니다'); return; }
    const k = S.kinds.get('event'), name = (title.current?.value || '').replace(/\s+/g, ' ').trim().slice(0, 120) || '새 일정';
    const r = addRec('event', { ...withTemplate(k, { title: name, props: eventProps({ date, from: a, to: b, place: place.current?.value || '', people: peopleText(ppl.current?.value || '') }) }), ...(space === 'work' ? { space: 'work' as const } : {}) });
    showToast(`일정을 추가했습니다: ${r.title}`, true); onClose();
  };
  const enter = (e: React.KeyboardEvent) => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); save(); } };
  return <Pop anchor={anchor} onClose={() => onClose()} cls="menu gs-pop ne-pop" title="새 일정">
    <div className="gs ne" role="dialog" aria-label="새 일정" onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="tt-pt"><b>새 일정</b><small>약속, 미팅, 예약처럼 시간이 정해진 일정을 추가합니다</small></div>
      <label className="pe-r"><span>제목</span><input ref={title} className="pin" maxLength={120} placeholder="예: 치과 정기 검진" aria-label="일정 제목" onKeyDown={enter} /></label>
      <div className="pe-r"><span>날짜</span><DateField cls="pin gs-d" label="일정 날짜" value={date} clear={false} onChange={v => v && setDate(v)} /></div>
      <div className="pe-r"><span>시간</span><Seg value={allDay ? 'all' : 'time'} label="종일 또는 시간 지정" options={[['all', '종일'], ['time', '시간 지정']]} onChange={v => setAllDay(v === 'all')} /></div>
      {allDay ? null : <div className="pe-r"><span /><div className="gs-t"><Select cls="tool" prefix="시작" label="시작 시간" value={f} options={times.slice(0, -1)} onChange={v => { if (!v) return; setF(v); if (t <= v) setT(times[Math.min(times.length - 1, times.findIndex(x => x[0] === v) + 4)][0]); }} />
        <Select cls="tool" prefix="종료" label="종료 시간" value={t} options={times.slice(1)} onChange={v => v && setT(v)} /></div></div>}
      <label className="pe-r"><span>장소</span><input ref={place} className="pin" maxLength={100} placeholder="비워 두어도 됩니다" aria-label="일정 장소" onKeyDown={enter} /></label>
      <label className="pe-r"><span>만난 사람</span><input ref={ppl} className="pin" maxLength={200} placeholder="쉼표로 구분합니다" aria-label="만난 사람" onKeyDown={enter} /></label>
      {err ? <p className="gs-e" role="alert">{err}</p> : null}
      <div className="btns"><button type="button" className="btn sm p" onClick={save}><Ico k="plus" />저장</button><button type="button" className="btn sm q" onClick={() => onClose()}>취소</button></div>
      {others.length ? <div className="ne-o"><span className="note-ex">다른 종류로 추가</span>{others.map(k => <button key={k.id} type="button" className="btn sm q" onClick={() => onOther(k, date)}>{k.name}</button>)}</div> : null}
    </div></Pop>;
}

// 월과 연도 선택: 머리의 「12월 2026」을 누르면 연도(앞뒤 버튼)와 열두 달 버튼이 뜬다. 화살표로 달을 옮기고(위아래는 세 달), PageUp과 PageDown으로 해를 옮기고, Enter로 고르고, Esc로 닫는다
export function MonthPick({ ym, onPick }: { ym: string; onPick: (ym: string) => void }) {
  const [open, setOpen] = useState(false), [y, setY] = useState(Number(ym.slice(0, 4))), [cur, setCur] = useState(Number(ym.slice(5, 7)) - 1), btn = useRef<HTMLButtonElement>(null), grid = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(); }, [open, cur, y]);
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  const T = today(), key = (e: React.KeyboardEvent) => {
    if (isComposing(e)) return; const k = e.key, mv = (n: number) => { e.preventDefault(); let c = cur + n, yy = y; while (c < 0) { c += 12; yy--; } while (c > 11) { c -= 12; yy++; } setCur(c); setY(yy); };
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (k === 'ArrowLeft') mv(-1); else if (k === 'ArrowRight') mv(1); else if (k === 'ArrowUp') mv(-3); else if (k === 'ArrowDown') mv(3);
    else if (k === 'PageUp') { e.preventDefault(); setY(y - 1); } else if (k === 'PageDown') { e.preventDefault(); setY(y + 1); }
  };
  return <><button ref={btn} type="button" className="cv-t cv-tb" aria-haspopup="dialog" aria-expanded={open} aria-label={`${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5, 7))}월, 연도와 월 선택`} onClick={() => { setY(Number(ym.slice(0, 4))); setCur(Number(ym.slice(5, 7)) - 1); setOpen(!open); }}>
    <span>{Number(ym.slice(5, 7))}월</span><small>{ym.slice(0, 4)}</small><Ico k="down" cls="i cv-tc" /></button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={close} cls="dp mp" title="연도와 월 선택">
      <div role="dialog" aria-label="연도와 월 선택" onKeyDown={key}>
        <div className="dp-h"><b><span>{y}년</span></b><button type="button" className="dp-n" aria-label="이전 해" onClick={() => setY(y - 1)}><Ico k="left" /></button><button type="button" className="dp-n" aria-label="다음 해" onClick={() => setY(y + 1)}><Ico k="right" /></button></div>
        <div className="mp-g" ref={grid} role="group" aria-label={`${y}년의 월`}>{Array.from({ length: 12 }, (_, i) => { const v = `${y}-${pad(i + 1)}`;
          return <button key={i} type="button" className="mp-m" tabIndex={i === cur ? 0 : -1} aria-pressed={v === ym.slice(0, 7)} {...(v === T.slice(0, 7) ? { 'aria-current': 'date' as const } : {})} onClick={() => { close(false); onPick(v); }}>{i + 1}월</button>; })}</div>
        <div className="dp-f"><button type="button" className="btn sm" onClick={() => { close(false); onPick(T.slice(0, 7)); }}>이번 달</button></div>
      </div></Pop> : null}</>;
}
