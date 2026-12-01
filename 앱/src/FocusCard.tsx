// 오늘 화면의 카드 "오늘의 핵심 3가지": 하루에 꼭 끝낼 일을 세 개까지 고르고, 쓸 시간을 정하고, 시간을 재고, 하루를 마무리한다. 계산은 focus.ts에 있다.
// 고른 일 하나가 "핵심 3가지" 종류의 기록 하나라서, 지난 계획은 그 종류의 캘린더와 표로 본다.
// 재는 중인 일은 이 기기에 적어 둔다(다른 화면에 가거나 새로 고쳐도 이어진다). 한 번에 하나만 잰다.
// 하루 일정표(DayPlan.tsx): 고른 일을 시간 줄 위의 블록으로 놓고, 설정에서 달력을 켰으면 오늘의 달력 일정을 옮길 수 없는 블록으로 함께 보여 준다.
// 섬을 줄기에 잇기(stitch.ts): 오늘 할 집안일과 밀린 집안일을 핵심이나 일정표에 놓고, 운동 블록을 놓는다. 일정표에만 놓은 일(숨은 값 side)은 핵심 3가지로 세지 않는다.
// 집안일을 고른 핵심이나 블록을 완료하면 집안일도 완료되어 다음 날짜가 정해지고, 운동 블록을 완료하면 운동 기록이 생긴다. 실행 취소 한 번으로 함께 돌아간다.
// 달력 일정 블록에서는 회의록을 만든다(같은 일정으로 만든 회의록이 있으면 연다).
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { fmt, isDone, Rec, today, wday } from './model';
import { CloseAnswer, clock, closePlan, DEFAULT_EST, elapsedSec, EST_CHOICES, FOCUS_MAX, focusBudget, focusCandidates, focusDone, focusOf, focusProps, minText, parseSlot, Running, secOf, stopPatch } from './focus';
import { agendaFor, addRec, batchEdit, delRec, holidaySet, patchRec, recsOf, S, setAgenda, showToast, useV } from './store';
import { autoPlace, CalEvent, dayRange, eventBlocks, hm, nowTask, planOf, ranPatch, slotPatch } from './plan';
import { calKey, CHORE_EST, choreCands, choreDone, choreDoneElsewhere, choreFocusProps, choreUndo, isSide, lastWorkoutType, meetingFromEvent, meetingOfEvent, tzText, workoutBlockProps, workoutFromBlock, workoutPairs } from './stitch';
import { DayPlan, PlanActs, useNowMin } from './DayPlan';
import { sampleAgenda } from './samples';
import { eventSpans } from './event';
import { prefsOf } from './prefs';
import { shownIn } from './start';
import { recall, remember } from './device';
import { useSync } from './sync';
import { post, useBusy } from './Desk';
import { Ck, go, Ico, isComposing, openDrill, openRec, SAMPLE, UI } from './ui';
import { Method, Select } from './inputs';
import { WAIT } from './workday';
import { RoutineButton } from './WeekPlan';
import { openKindWith } from './KindPage';

/* ---------- 재는 중인 일(기기에 저장) ---------- */
const loadRun = (): Running | null => { const r = recall<any>('focus-timer', null); return r && typeof r.id === 'string' && Number.isFinite(r.at) ? { id: r.id, at: r.at } : null; };
let running: Running | null = loadRun(); const rsubs = new Set<() => void>();
const setRun = (r: Running | null) => { running = r; remember('focus-timer', r); rsubs.forEach(f => f()); };
export const useRunning = () => useSyncExternalStore(f => { rsubs.add(f); return () => { rsubs.delete(f); }; }, () => running);
// 1초마다 다시 그리는 것은 시계 글자 하나뿐이다
function Tick({ base, run }: { base: number; run: Running }) { const [, t] = useState(0); useEffect(() => { const id = setInterval(() => t(n => n + 1), 1000); return () => clearInterval(id); }, []); return <span className="fx-ck">{clock(base + elapsedSec(run, Date.now()))}</span>; }

export const focusOn = () => { const h = prefsOf(S.settings).hidden; return shownIn('focus', h) && !S.kinds.get('focus')?.hidden; };
const kindOn = (id: string) => !!S.kinds.get(id) && shownIn(id, prefsOf(S.settings).hidden) && !S.kinds.get(id)?.hidden;
// 후보로 삼을 일: 개인 공간에서는 할 일을 먼저, 업무 공간이 있으면 업무를 뒤에. 업무 공간으로 바꿨으면 업무에서만 고르고, 회신을 기다리는 업무는 뺀다(내가 할 수 있는 일이 아니다)
const tasks = (): Rec[] => { const h = prefsOf(S.settings).hidden, w = S.kinds.get('wtask'), work = w && !w.hidden && shownIn('wtask', h) ? recsOf('wtask') : []; return UI.space === 'work' && work.length ? work.filter(r => r.props.status !== WAIT) : [...recsOf('todo'), ...work]; };
export function focusState() {
  if (!focusOn()) return null;
  // items: 그날 일정표의 모든 일(핵심과 일정표에만 놓은 일), core: 핵심 3가지. 집안일 후보는 개인 공간에서 집안일을 켜 두었을 때만
  const T = today(), all = recsOf('focus'), items = focusOf(all, T), core = items.filter(r => !isSide(r)), cands = core.length < FOCUS_MAX ? focusCandidates(tasks(), S.kinds, T, core, all) : [];
  const chores = UI.space !== 'work' && kindOn('chore') ? choreCands(recsOf('chore'), T, holidaySet(), items) : [];
  const open = core.filter(r => !focusDone(r) && r.props.status !== '미완료'), done = core.filter(focusDone).length, d = new Date(), cur = nowTask(items, d.getHours() * 60 + d.getMinutes());
  return { items, core, cands, chores, now: open.length > 0 || (!core.length && cands.length > 0), sum: core.length ? `${core.length}개 중 ${done}개 완료${cur ? `, 지금 할 일: ${cur.title}` : open[0] ? `, ${open[0].title}` : ''}` : cands.length ? '아직 선택하지 않음' : '없음' };
}

// 재기를 멈출 때 적을 값: 쌓인 시간과 상태(focus.ts)에 더해, 일정표에 실제로 쓴 시간을 그릴 수 있게 잰 구간(ran)을 덧붙인다
const stopped = (r: Rec, now: number, done = false): Record<string, any> => ({ ...stopPatch(r, running, now, done), ...(running && running.id === r.id ? ranPatch(r, running.at, now) : {}) });
function stopOther(now: number) { const o = running && S.recs.get(running.id); if (running && o && !o.deleted) patchRec(o.id, { props: stopped(o, now) }); }
export function start(r: Rec) { const now = Date.now(); if (running && running.id !== r.id) stopOther(now); setRun({ id: r.id, at: now }); if (r.props.status !== '진행 중') patchRec(r.id, { props: { status: '진행 중' } }); }
export function stop(r: Rec) { patchRec(r.id, { props: stopped(r, Date.now()) }); setRun(null); }
// 운동 기록의 시작 시각에 붙일 이 기기의 시간대
const tz = () => tzText(-new Date().getTimezoneOffset());
// 완료: 재던 시간을 쌓고, 고른 할 일도 완료로 바꾼다. 집안일이면 집안일을 마쳐 다음 날짜를 정하고, 운동 블록이면 블록의 시간으로 운동 기록을 만든다. 실행 취소 한 번으로 함께 돌아온다
export function complete(r: Rec) {
  const now = Date.now(), t = r.props.ref ? S.recs.get(r.props.ref) : undefined, live = !!t && !t.deleted, tk = t ? S.kinds.get(t.kind) : undefined, last = tk?.props.find(p => p.key === 'status')?.options?.slice(-1)[0];
  // 집안일에 적을 값은 핵심을 완료로 바꾸기 전에 계산한다(그래야 이 핵심에도 마치기 전 날짜 was가 붙는다)
  const c = live && t!.kind === 'chore' && t!.props.last !== r.props.date ? choreDone(t!, recsOf('focus'), r.props.date, holidaySet()) : null;
  let msg = `${r.title}: 완료`;
  batchEdit(() => {
    patchRec(r.id, { props: stopped(r, now, true) });
    if (live && t!.kind === 'chore') { if (c) { patchRec(t!.id, { props: c.chore }); for (const f of c.focus) patchRec(f.id, { props: f.props }); msg = `${r.title}: 완료. 다음은 ${fmt(c.chore.date)} ${wday(c.chore.date)}요일`; } }
    else if (r.props.src === 'workout' && !live) { const w = addRec('workout', workoutFromBlock(r, tz()), { undo: false }); patchRec(r.id, { props: { ref: w.id, made: true } }); msg = `${r.title}: 완료. 운동 기록을 추가했습니다`; }
    else if (live && last && !isDone(tk, t!)) patchRec(t!.id, { props: { status: last } });
  });
  if (running?.id === r.id) setRun(null); showToast(msg, true);
}
// 완료 취소: 고른 할 일이 완료로 바뀌어 있으면 함께 되돌린다(그대로 두면 핵심이 다시 완료로 맞춰진다). 집안일은 마치기 전 날짜로, 블록이 만든 운동 기록은 지운다
export function reopen(r: Rec) {
  const t = r.props.ref ? S.recs.get(r.props.ref) : undefined, live = !!t && !t.deleted, tk = t ? S.kinds.get(t.kind) : undefined, first = tk?.props.find(p => p.key === 'status')?.options?.[0];
  batchEdit(() => {
    // 집안일을 되돌리지 못했으면(was: null) 다른 곳에서 마친 것으로 다시 맞추지 않는다
    patchRec(r.id, { props: { status: secOf(r) ? '진행 중' : '예정', ...(live && t!.kind === 'chore' ? { was: null } : {}) } });
    if (live && t!.kind === 'chore') { const u = choreUndo(t!, r, r.props.date); if (u) { patchRec(t!.id, { props: u }); for (const f of recsOf('focus')) if (f.id !== r.id && f.props.ref === t!.id && f.props.date === r.props.date && focusDone(f)) patchRec(f.id, { props: { status: secOf(f) ? '진행 중' : '예정', was: null } }); } }
    else if (r.props.src === 'workout' && live && r.props.made) { delRec(t!.id, { undo: false }); patchRec(r.id, { props: { ref: null, made: null } }); }
    else if (live && first && isDone(tk, t!)) patchRec(t!.id, { props: { status: first } });
  });
  showToast(`${r.title}: 완료를 취소했습니다`, true);
}
// 집안일을 핵심(side 없음)이나 일정표(side)에 놓는다. 예상 시간은 정하지 않았으면 30분
function addChore(c: Rec, side: boolean) { addRec('focus', { title: c.title, props: choreFocusProps(c, today(), side, CHORE_EST) }); showToast(side ? `${c.title}: 일정표의 시간을 정하지 않은 일에 추가했습니다` : `${c.title}: 오늘의 핵심에 추가했습니다`, true); }
function addWorkout() { const type = lastWorkoutType(recsOf('workout')); addRec('focus', { title: type || '운동', props: workoutBlockProps(today(), type) }); showToast(`${type || '운동'} 블록을 시간을 정하지 않은 일에 추가했습니다`, true); }
export function removeSide(r: Rec) { if (running?.id === r.id) setRun(null); delRec(r.id); showToast(`${r.title}: 일정표에서 뺐습니다`, true); }
// 달력 일정으로 회의록 만들기. 같은 일정으로 만든 회의록이 있으면 그것을 연다. 달력에는 쓰지 않는다
function meet(e: CalEvent) {
  const T = today(), had = meetingOfEvent(recsOf('meeting'), calKey(T, e));
  if (had) { openRec(had.id); return; }
  const r = addRec('meeting', meetingFromEvent(e, T)); openRec(r.id); showToast(`${e.title}: 회의록을 만들었습니다`, true);
}
function add(task: Rec | null, title: string, extra: Record<string, any> = {}) { addRec('focus', { title, props: focusProps(task, today(), DEFAULT_EST, extra) }); }

function Item({ r, run, cur }: { r: Rec; run: Running | null; cur: boolean }) {
  const done = focusDone(r), closed = r.props.status === '미완료', on = run?.id === r.id, est = Number(r.props.est) || 0, [custom, setCustom] = useState(false), sec = secOf(r);
  // 예상 시간을 바꾸면 시간대가 있는 일은 블록의 길이도 함께 바꾼다(시작은 그대로)
  const putEst = (n: number) => { const s = parseSlot(String(r.props.slot || '')); patchRec(r.id, { props: s ? slotPatch({ from: s.from, to: Math.min(1440, s.from + n) }) : { est: n } }); };
  const setEst = (v: string | null) => { if (v === 'custom') { setCustom(true); return; } const n = Number(v); if (n > 0) putEst(n); };
  const setSlot = (raw: string) => { const t = raw.trim(); if (!t) { if (r.props.slot) patchRec(r.id, { props: { slot: null } }); return; } const s = parseSlot(t); if (!s) { showToast('시간대는 09:00~10:30처럼 입력해 주세요'); return; } if (s.text !== r.props.slot) patchRec(r.id, { props: { slot: s.text, est: s.to - s.from } }); };
  const opts: [string, string][] = [...[...new Set([...EST_CHOICES, ...(est ? [est] : [])])].sort((a, b) => a - b).map(n => [String(n), minText(n)] as [string, string]), ['custom', '직접 입력']];
  const meta = [done ? '완료' : closed ? '미완료' : on ? '시간 측정 중' : cur ? '지금 할 일' : '', sec && !on ? `실제 ${minText(Number(r.props.spent) || 1)}` : '', r.props.carried ? '어제 넘긴 일' : '', closed && r.props.why ? `이유: ${r.props.why}` : '', r.props.by === 'claude' ? `클로드 제안${r.props.pick ? `: ${r.props.pick}` : ''}` : ''].filter(Boolean).join(', ');
  return <div className="fx" data-id={r.id} {...(done ? { 'data-done': '' } : {})} {...(on ? { 'data-run': '' } : {})} {...(cur ? { 'data-nowdo': '' } : {})}>
    <Ck on={done} label={done ? '완료 취소' : '완료로 표시'} onToggle={() => done ? reopen(r) : complete(r)} />
    <div className="fx-m"><button className="o" onClick={() => openRec(r.props.ref && S.recs.get(r.props.ref) && !S.recs.get(r.props.ref)!.deleted ? r.props.ref : r.id)}><b>{r.title || '제목 없음'}</b>{meta ? <small>{meta}</small> : null}</button>
      <div className="fx-a">
        {custom ? <input className="cin fx-n" type="text" inputMode="numeric" autoFocus defaultValue={est || ''} placeholder="분" aria-label={`${r.title} 예상 시간(분)`} onBlur={e => { const n = Math.round(Number(e.target.value.replace(/[^\d.]/g, ''))); setCustom(false); if (n > 0 && n <= 960 && n !== est) putEst(n); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} />
          : <Select cls="tool" prefix="예상" label={`${r.title} 예상 시간`} value={est ? String(est) : ''} hint="정하기" options={opts} onChange={setEst} />}
        <input className="cin fx-s" type="text" key={String(r.props.slot)} defaultValue={r.props.slot || ''} placeholder="시간대" aria-label={`${r.title} 시간대`} onBlur={e => setSlot(e.target.value)} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} />
        {done || closed ? null : on ? <button className="btn sm p fx-t" onClick={() => stop(r)}><Ico k="stop" />정지<Tick base={sec} run={run!} /></button> : <button className="btn sm fx-t" onClick={() => start(r)}><Ico k="play" />시작</button>}
        <button className="tool del" aria-label={`${r.title} 제외`} title="오늘의 핵심에서 제외" onClick={() => { if (on) setRun(null); delRec(r.id); showToast(`${r.title}: 오늘의 핵심에서 뺐습니다`, true); }}><Ico k="x" /></button>
      </div></div>
  </div>;
}

export function FocusBody() {
  useV();
  const sync = useSync(), off = SAMPLE || sync === 'off', run = useRunning(), st = focusState(), input = useRef<HTMLInputElement>(null), [closing, setClosing] = useState(false), [ans, setAns] = useState<Record<string, CloseAnswer>>({}), [asking, ask] = useBusy('focus-pick');
  const items = st?.items || [], core = st?.core || [], T = today(), nowMin = useNowMin(), p = prefsOf(S.settings), [fetching, fetchCal] = useBusy('agenda');
  // 달력 일정: 설정에서 달력을 켰을 때만 보여 준다. 샘플 판에서는 예시 일정을 쓴다
  // 결 앱의 일정 기록(시간이 있는 것)도 옮길 수 없는 블록으로 함께 놓고, 빈 시간에 배치할 때 피한다
  const ag = SAMPLE ? sampleAgenda(T) : p.connect.calendar ? agendaFor(T) : null, mineEv = eventSpans(recsOf('event'), T, UI.space === 'work' ? 'work' : 'home'), events = [...(ag?.events || []), ...mineEv], cur = st ? nowTask(items, nowMin) : null;
  // 고른 할 일을 다른 곳에서 완료했으면 핵심도 완료로 맞춘다(집안일은 그날 마쳤으면). 그날 운동 기록이 생기면 운동 블록을 완료로 바꾼다. 재던 기록이 사라졌으면 재기를 멈춘다
  useEffect(() => {
    for (const r of items) { const t = r.props.ref ? S.recs.get(r.props.ref) : undefined; if (t && !t.deleted && !focusDone(r) && r.props.status !== '미완료' && isDone(S.kinds.get(t.kind), t)) { patchRec(r.id, { props: stopped(r, Date.now(), true) }); if (running?.id === r.id) setRun(null); } }
    for (const r of choreDoneElsewhere(items, id => S.recs.get(id))) if (r.props.was !== null) { patchRec(r.id, { props: stopped(r, Date.now(), true) }); if (running?.id === r.id) setRun(null); }
    for (const x of workoutPairs(items, recsOf('workout'), T)) { const r = S.recs.get(x.id); if (r) { patchRec(r.id, { props: { ...stopped(r, Date.now(), true), ref: x.ref } }); if (running?.id === r.id) setRun(null); } }
    if (running) { const o = S.recs.get(running.id); if (!o || o.deleted) setRun(null); }
  });
  if (!st) return null;
  const hours = p.focus.hours, b = focusBudget(core, hours), openAll = items.filter(r => !focusDone(r) && r.props.status !== '미완료'), left = openAll.filter(r => !isSide(r));
  // 빈 시간에 배치: 시간을 정하지 않은 남은 일(일정표에만 놓은 집안일과 운동 포함)을 지금 시각 뒤의 빈 시간에 차례로 놓는다. 달력 일정과 이미 놓은 블록은 피한다
  const plan = planOf(items), loose = plan.loose.filter(r => openAll.includes(r)), range = dayRange(hours, [...events, ...plan.blocks], nowMin);
  const place = () => { const out = autoPlace(loose.map(r => ({ id: r.id, len: Number(r.props.est) || DEFAULT_EST })), [...eventBlocks(events), ...plan.blocks], range, nowMin);
    if (out.placed.length) batchEdit(() => { for (const s of out.placed) patchRec(s.id, { props: slotPatch(s) }); });
    showToast(!out.placed.length ? `${hm(range.to)}까지 빈 시간이 부족해 배치하지 못했습니다` : out.left.length ? `${out.placed.length}건을 배치했습니다. ${out.left.length}건은 빈 시간이 부족해 배치하지 못했습니다.` : `${out.placed.length}건을 빈 시간에 배치했습니다`, out.placed.length > 0); };
  const acts: PlanActs = { running: run?.id || null, start, stop, complete, reopen, open: r => openRec(r.props.ref && S.recs.get(r.props.ref) && !S.recs.get(r.props.ref)!.deleted ? r.props.ref : r.id), set: (r, props) => patchRec(r.id, { props }, { undo: true }), remove: removeSide,
    ...(S.kinds.has('meeting') ? { meet, made: (e: CalEvent) => !!meetingOfEvent(recsOf('meeting'), calKey(T, e)) } : {}) };
  const wkOn = UI.space !== 'work' && kindOn('workout');
  const pull = () => fetchCal(async () => { const j = await post('/api/agenda', {}); if (j.agenda) setAgenda(j.agenda); showToast(j.skipped ? j.note : `달력 일정 ${j.count}건을 가져왔습니다`); });
  const direct = () => { const t = input.current?.value.trim(); if (!t) return; input.current!.value = ''; add(null, t); };
  const answer = (id: string, p: Partial<CloseAnswer>) => setAns(a => ({ ...a, [id]: { ...({ id, why: '', next: false } as CloseAnswer), ...a[id], ...p } }));
  const close = () => {
    const now = Date.now(), plan = closePlan(core, Object.values(ans), T);
    batchEdit(() => { for (const p of plan.patches) { const r = S.recs.get(p.id)!; patchRec(p.id, { props: { ...(running?.id === p.id ? stopped(r, now) : {}), ...p.props } }); } for (const c of plan.carry) addRec('focus', c, { undo: false }); });
    if (running && plan.patches.some(p => p.id === running!.id)) setRun(null);
    setClosing(false); setAns({}); showToast(plan.carry.length ? `하루를 마무리했습니다. ${plan.carry.length}건은 내일의 핵심으로 넘겼습니다.` : '하루를 마무리했습니다', true);
  };
  return <div className="fxs">
    {core.map(r => <Item key={r.id} r={r} run={run} cur={cur?.id === r.id} />)}
    {core.length < FOCUS_MAX ? <>
      {st.cands.length ? <div className="fx-c"><div className="from">{core.length ? `${FOCUS_MAX - core.length}개 더 고를 수 있습니다.` : '오늘 꼭 끝낼 일을 세 개까지 고르세요.'} {UI.space === 'work' ? '업무 중 ' : ''}즉시 실행 칸의 일과 기한이 오늘까지인 일을 먼저 보여 줍니다.</div>
        {st.cands.slice(0, 3).map(c => <div key={c.rec.id} className="trow"><button className="o" onClick={() => openRec(c.rec.id)}><b>{c.rec.title}</b><small>{[S.kinds.get(c.rec.kind)?.space === 'work' ? '업무' : '', c.why].filter(Boolean).join(', ')}</small></button><button className="btn sm" aria-label={`${c.rec.title} 추가`} onClick={() => add(c.rec, c.rec.title)}>추가</button></div>)}</div>
        : !core.length ? <div className="from">오늘 꼭 끝낼 일을 세 개까지 고르세요. 할 일에 중요, 긴급, 기한을 입력해 두면 후보가 여기에 표시됩니다.</div> : null}
      <div className="form"><input ref={input} type="text" placeholder="후보에 없는 일 직접 입력" aria-label="핵심에 추가할 일" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') direct(); }} /><button className="btn" onClick={direct}>추가</button></div>
      {!core.length && !off && st.cands.length ? <div className="btns"><button className="btn sm" disabled={asking} onClick={() => ask(async () => { const j = await post('/api/focus', {}); showToast(j.made ? `클로드가 ${j.made}개를 제안하고 시간대를 정했습니다. 바꾸거나 뺄 수 있습니다.` : j.note || '제안을 받지 못했습니다'); })}>{asking ? '클로드가 고르는 중' : '클로드에게 제안 요청'}</button></div> : null}</> : null}
    {st.chores.length ? <div className="fx-ch"><div className="from">오늘 할 집안일 {st.chores.length}건입니다. 핵심으로 고르거나 일정표에 추가할 수 있습니다.</div>
      {st.chores.slice(0, 3).map(c => <div key={c.rec.id} className="trow"><button className="o" onClick={() => openRec(c.rec.id)}><b>{c.rec.title}</b><small>{c.why}</small></button>
        <span className="fx-ca">{core.length < FOCUS_MAX ? <button className="btn sm" aria-label={`${c.rec.title} 핵심에 추가`} onClick={() => addChore(c.rec, false)}>핵심에 추가</button> : null}<button className="btn sm q" aria-label={`${c.rec.title} 일정표에 추가`} onClick={() => addChore(c.rec, true)}>일정표에 추가</button></span></div>)}
      {st.chores.length > 3 ? <button className="radd" onClick={() => go('k/chore')}>집안일 {st.chores.length}건 모두 보기</button> : null}</div> : null}
    {items.length || events.length ? <div className="fx-p"><div className="fx-ph"><span className="fx-pt"><b>하루 일정표</b><Method k="timebox" /></span>
        {loose.length ? <button className="btn sm" onClick={place}>빈 시간에 배치</button> : null}
        {wkOn ? <button className="btn sm q" onClick={addWorkout}><Ico k="plus" />운동 블록</button> : null}
        <RoutineButton date={T} />
        <button className="btn sm q" onClick={() => { openKindWith('focus', { view: 'week' }); go('k/focus'); }}><Ico k="cal" />주간 일정표</button>
        {!off && p.connect.calendar ? <button className="btn sm q" disabled={fetching} onClick={pull}>{fetching ? '달력 일정을 가져오는 중' : '일정 다시 가져오기'}</button> : null}</div>
      {ag?.allDay?.length ? <div className="from">종일 일정: {ag.allDay.join(', ')}</div> : null}
      <DayPlan items={items} events={events} hours={hours} now={nowMin} acts={acts} />
      <div className="from">{SAMPLE ? '흐린 블록은 달력 일정의 예시입니다. ' : p.connect.calendar ? (ag ? (ag.note ? `달력 일정을 가져오지 못했습니다: ${ag.note} ` : ((ag.events || []).length ? `흐리게 표시된 블록은 달력 일정 ${ag.events.length}건입니다` : '오늘 달력에 시간이 정해진 일정이 없습니다') + `(${hm(new Date(ag.at).getHours() * 60 + new Date(ag.at).getMinutes())}에 가져옴). `) : off ? '' : '달력 일정을 아직 가져오지 않았습니다. ') : ''}블록을 끌어 시간을 옮기고 아래쪽을 끌어 길이를 바꿉니다. 블록을 누르면 시작, 완료, 시간 바꾸기가 표시됩니다. 오른쪽의 띠는 실제로 쓴 시간입니다.{SAMPLE || p.connect.calendar ? '' : ' 설정의 자동화 메뉴에서 달력을 켜면 오늘의 달력 일정이 함께 표시됩니다.'}</div></div> : null}
    {!items.length && !events.length ? <div className="btns">{wkOn ? <button className="btn sm q" onClick={addWorkout}><Ico k="plus" />일정표에 운동 블록 추가</button> : null}<RoutineButton date={T} /></div> : null}
    {core.length ? <div className="fx-b"><button className="dk" aria-label="오늘의 핵심 3가지, 목록 보기" onClick={e => openDrill({ title: '오늘의 핵심 3가지', kind: 'focus', sum: 'est', filters: [{ key: 'date', op: 'in', value: '@today' }], ...(core.length !== items.length ? { ids: core.map(r => r.id) } : {}) }, e)}>배정 <b>{minText(b.planned)}</b></button>
      <span>근무 {hours}시간 중 {b.left >= 0 ? <>여유 <b>{minText(b.left)}</b></> : <><b className="over">{minText(-b.left)}</b> 초과</>}</span>{b.spent ? <span>실제 <b>{minText(b.spent)}</b></span> : null}</div> : null}
    {left.length && !closing ? <div className="btns"><button className="btn sm q" onClick={() => setClosing(true)}>하루 마무리</button></div> : null}
    {closing ? <div className="fx-e"><div className="from">끝내지 못한 이유를 한 줄로 입력하고, 내일로 넘길 일을 고르세요.</div>
      {left.map(r => <div key={r.id} className="fx-w"><b>{r.title}</b><input className="cin" type="text" placeholder="못 끝낸 이유" aria-label={`${r.title} 못 끝낸 이유`} defaultValue={ans[r.id]?.why || ''} onChange={e => answer(r.id, { why: e.target.value })} />
        <label className="fx-nx"><Ck on={!!ans[r.id]?.next} label={`${r.title} 내일로 넘기기`} onToggle={() => answer(r.id, { next: !ans[r.id]?.next })} />내일로 넘기기</label></div>)}
      <div className="btns"><button className="btn sm p" onClick={close}>마무리 저장</button><button className="btn sm q" onClick={() => setClosing(false)}>취소</button></div></div> : null}
  </div>;
}
