// 구글 캘린더와 잇는 화면 부품(2026-12-01): 기록을 구글 캘린더로 보내는 확인 창(SendPop), 기록 창의 버튼(GcalButton), 읽어 온 달력 일정을 누르면 뜨는 창(EventPop).
// 보내기는 설정의 「구글 캘린더로 보내기」를 켰을 때만 보이고, 확인 창에서 값(제목, 날짜, 시간, 장소)을 보고 고친 뒤 「보내기」를 눌러야 보낸다. 본문과 다른 속성은 보내지 않는다.
// 한 기록은 한 번만 보낸다. 보낸 기록에는 「구글 캘린더에서 열기」가 보이고, 보낸 뒤 날짜나 시간이 바뀌었으면 그렇다고 알리기만 한다(구글 캘린더의 일정은 고치지 않는다).
import { useEffect, useRef, useState } from 'react';
import { fmt, Rec, wday } from './model';
import { CalItem, sendDraft } from './calendar';
import { cleanSend, quarterTimes, sendState, sentOf } from './gcal';
import { slotText } from './plan';
import { calKey, meetingFromEvent, meetingOfEvent } from './stitch';
import { prefsOf } from './prefs';
import { addRec, patchRec, recsOf, S, showToast, useV } from './store';
import { authHeaders, syncNow } from './sync';
import { Ico, isComposing, openRec, SAMPLE, Seg, UI } from './ui';
import { allDayKey, fromGcal, importedOf } from './event';
import { DateField, Pop, Select } from './inputs';

// 보내기를 켰는지: 설정의 달력과 메일에 있는 스위치(달력 읽기와 따로)
export const sendOn = (): boolean => prefsOf(S.settings).connect.calendarWrite;
// 보내는 중인 기록(창을 닫아도 버튼에 보낸다고 보이게 모듈에 둔다)
const sending = new Set<string>();

// 확인 창: 값을 보고 고친 뒤 「보내기」를 눌러야 보낸다. day와 time은 캘린더에서 누른 칸의 날짜와 시간
export function SendPop({ rec, anchor, day, time, onClose }: { rec: Rec; anchor: HTMLElement; day?: string | null; time?: [number, number] | null; onClose: () => void }) {
  const d0 = sendDraft(rec, day, time), times = quarterTimes().map(t => [t, t] as [string, string]);
  const [date, setDate] = useState(d0.date), [allDay, setAllDay] = useState(!d0.from), [from, setFrom] = useState(d0.from || '09:00'), [to, setTo] = useState(d0.to || '10:00');
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), title = useRef<HTMLInputElement>(null), place = useRef<HTMLInputElement>(null), box = useRef<HTMLDivElement>(null);
  useEffect(() => { title.current?.focus({ preventScroll: true }); }, []);
  const go = async () => {
    const c = cleanSend({ title: title.current?.value, date, from: allDay ? null : from, to: allDay ? null : to, place: place.current?.value });
    if ('error' in c) { setErr(c.error); return; }
    if (SAMPLE) { setErr('샘플에서는 구글 캘린더로 보내지 않습니다. 실제 앱에서는 이 창에서 보내기를 누르면 일정 하나가 만들어집니다.'); return; }
    setErr(''); setBusy(true); sending.add(rec.id);
    try {
      await syncNow(); // 서버가 이 기록을 알아야 보낼 수 있다
      const r = await fetch('/api/calendar/send', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: rec.id, confirm: true, ...c.value }) }), j = await r.json().catch(() => ({}));
      if (j.gcal && (r.ok || r.status === 409)) { patchRec(rec.id, { props: { gcal: j.gcal } }); showToast(r.status === 409 ? '이미 구글 캘린더로 보낸 기록입니다' : j.twice ? '구글 캘린더에 일정을 만들었습니다. 같은 일정이 두 번 생겼을 수 있으니 구글 캘린더에서 확인해 주세요.' : `구글 캘린더에 일정을 만들었습니다: ${c.value.title}`); onClose(); }
      else setErr(j.error || '구글 캘린더로 보내지 못했습니다');
    } catch { setErr('결 서버에 연결하지 못했습니다. 맥에서 결 앱이 켜져 있는지 확인해 주세요.'); }
    sending.delete(rec.id); setBusy(false);
  };
  const enter = (e: React.KeyboardEvent) => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); go(); } };
  return <Pop anchor={anchor} onClose={() => onClose()} cls="menu gs-pop" title="구글 캘린더로 보내기">
    <div ref={box} className="gs" role="dialog" aria-label="구글 캘린더로 보내기" onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="tt-pt"><b>구글 캘린더로 보내기</b><small>내용을 확인하고 보내기를 누르면 일정 하나가 만들어집니다</small></div>
      <label className="pe-r"><span>제목</span><input ref={title} className="pin" defaultValue={d0.title} maxLength={100} aria-label="일정 제목" onKeyDown={enter} /></label>
      <div className="pe-r"><span>날짜</span><DateField cls="pin gs-d" label="일정 날짜" value={date} clear={false} onChange={v => v && setDate(v)} /></div>
      <div className="pe-r"><span>시간</span><Seg value={allDay ? 'all' : 'time'} label="종일 또는 시간 지정" options={[['all', '종일'], ['time', '시간 지정']]} onChange={v => setAllDay(v === 'all')} /></div>
      {allDay ? null : <div className="pe-r"><span /><div className="gs-t"><Select cls="tool" prefix="시작" label="시작 시간" value={from} options={times.slice(0, -1)} onChange={v => { if (!v) return; setFrom(v); if (to <= v) setTo(times[Math.min(times.length - 1, times.findIndex(t => t[0] === v) + 4)][0]); }} />
        <Select cls="tool" prefix="종료" label="종료 시간" value={to} options={times.slice(1)} onChange={v => v && setTo(v)} /></div></div>}
      <label className="pe-r"><span>장소</span><input ref={place} className="pin" defaultValue={d0.place || ''} maxLength={100} placeholder="비워 두면 보내지 않습니다" aria-label="일정 장소" onKeyDown={enter} /></label>
      <p className="note-ex">제목, 날짜, 시간, 장소만 보내고 본문과 다른 속성은 보내지 않습니다. 참석자, 알림, 반복은 설정하지 않습니다. 보낸 일정은 구글 캘린더에서 수정하거나 삭제할 수 있습니다.</p>
      {err ? <p className="gs-e" role="alert">{err}</p> : null}
      <div className="btns"><button className="btn sm p" disabled={busy} onClick={go}><Ico k="cal" />{busy ? '보내는 중' : '보내기'}</button><button className="btn sm q" onClick={() => onClose()}>취소</button></div>
    </div></Pop>;
}

// 보낸 기록의 표시: 「구글 캘린더에서 열기」와 한 줄(이미 보냈습니다, 또는 보낸 뒤 날짜가 바뀌었습니다)
export function SentLink({ rec, cls = 'btn' }: { rec: Rec; cls?: string }) {
  const s = sentOf(rec.props.gcal); if (!s) return null; const moved = sendState(rec.props) === 'moved';
  return <span className="gs-sent"><a className={cls} href={s.link} target="_blank" rel="noopener"><Ico k="cal" />구글 캘린더에서 열기</a><small {...(moved ? { 'data-moved': '' } : {})}>{moved ? '보낸 뒤 날짜가 바뀌었습니다' : '이미 보냈습니다'}</small></span>;
}
// 보내기 버튼과 확인 창. 이미 보낸 기록이면 열기로 바뀐다. 기록 창(날짜가 있는 기록)과 캘린더의 기록 목록이 함께 쓴다
// icon: 이름 없이 아이콘만 보이는 작은 버튼(캘린더의 날짜 목록. 이름은 풍선 도움말과 접근성 이름으로)
export function SendButton({ rec, day, time, cls = 'btn', before, icon }: { rec: Rec; day?: string | null; time?: [number, number] | null; cls?: string; before?: () => void; icon?: boolean }) {
  useV(); const [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null);
  if (!sendOn() || rec.props.cal) return null; // 구글 캘린더에서 가져온 일정은 되돌려 보내지 않는다
  const sent = sentOf(rec.props.gcal);
  if (sent) return icon ? <a className={cls + ' gs-ic'} href={sent.link} target="_blank" rel="noopener" title={sendState(rec.props) === 'moved' ? '보낸 뒤 날짜가 바뀌었습니다. 구글 캘린더에서 열기' : '이미 보냈습니다. 구글 캘린더에서 열기'} aria-label={`${rec.title || '기록'}, 구글 캘린더에서 열기`} data-sent=""><Ico k="check" /></a> : <SentLink rec={rec} cls={cls} />;
  const busy = sending.has(rec.id), label = busy ? '보내는 중' : '구글 캘린더로 보내기';
  return <><button ref={btn} type="button" className={cls + (icon ? ' gs-ic' : '')} aria-haspopup="dialog" aria-expanded={open} disabled={busy} {...(icon ? { title: label, 'aria-label': `${rec.title || '기록'}, ${label}` } : {})} onClick={() => { before?.(); setOpen(true); }}><Ico k="cal" />{icon ? null : label}</button>
    {open && btn.current ? <SendPop rec={rec} anchor={btn.current} day={day} time={time} onClose={() => { setOpen(false); btn.current?.focus({ preventScroll: true }); }} /> : null}</>;
}

// 읽어 온 달력 일정을 눌렀을 때의 창: 제목, 날짜와 시간, 장소, 참석자, 회의록 만들기(이미 만든 회의록이 있으면 열기). 달력에는 쓰지 않는다
export function EventPop({ item, anchor, onClose }: { item: CalItem; anchor: HTMLElement; onClose: () => void }) {
  useV();
  const e = item.ev, d = item.from, meet = !!e && S.kinds.has('meeting') && !S.kinds.get('meeting')?.hidden, had = e && meet ? meetingOfEvent(recsOf('meeting'), calKey(d, e)) : undefined;
  const box = useRef<HTMLDivElement>(null); useEffect(() => { box.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true }); }, []);
  const make = () => { onClose(); if (!e) return; if (had) { openRec(had.id); return; } const r = addRec('meeting', meetingFromEvent(e, d)); openRec(r.id); showToast(`${e.title}: 회의록을 만들었습니다`, true); };
  // 내 일정으로 가져오기: 누를 때만 일정 기록 하나를 만든다. 같은 일정(숨은 값 cal)으로 이미 만들었으면 그것을 연다
  const key = e ? calKey(d, e) : allDayKey(d, item.title), mine = importedOf(recsOf('event'), key);
  const take = () => { onClose(); if (mine) { openRec(mine.id); return; } const x = fromGcal(d, e || null, item.title), r = addRec('event', { ...x, ...(UI.space === 'work' ? { space: 'work' as const } : {}) }); showToast(`${r.title}: 내 일정으로 가져왔습니다`, true); };
  return <Pop anchor={anchor} onClose={() => onClose()} cls="menu wk-pop ev-pop" title={item.title}>
    <div ref={box} className="wk-pb ev" role="dialog" aria-label={`${item.title} 달력 일정`} onKeyDown={x => { if (x.key === 'Escape' && !isComposing(x)) { x.preventDefault(); x.stopPropagation(); onClose(); } }}>
      <div className="tt-pt"><b>{item.title}</b><small>구글 캘린더, {fmt(d)} {wday(d)}요일 {item.time ? slotText(item.time[0], item.time[1]) : '종일'}</small></div>
      {e?.place || e?.people?.length ? <dl className="ev-d">{e.place ? <><dt>장소</dt><dd>{e.place}</dd></> : null}{e.people?.length ? <><dt>참석</dt><dd>{e.people.join(', ')}</dd></> : null}</dl> : null}
      <div className="btns"><button className="btn sm p" onClick={take}><Ico k="cal" />{mine ? '내 일정 열기' : '내 일정으로 가져오기'}</button>{meet ? <button className="btn sm" onClick={make}><Ico k="people" />{had ? '회의록 열기' : '회의록 만들기'}</button> : null}</div>
      <p className="note-ex">{mine ? '이미 내 일정으로 가져온 일정입니다. ' : ''}구글 캘린더에서 불러온 일정이라 결 앱에서는 수정하거나 옮길 수 없습니다. 내 일정으로 가져오면 결 앱의 일정 기록으로 추가됩니다.</p>
    </div></Pop>;
}
