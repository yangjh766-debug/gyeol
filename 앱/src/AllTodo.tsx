// 모든 할 일(2026-12-01 밤, 사용자 요청): 개인 공간의 할 일과 업무 공간의 업무를 한 화면에서 본다(주소 #todos).
// 두 종류는 중요(imp), 긴급(urg), 상태(status), 기한(date), 담당(who)의 키가 같아 한 매트릭스에 놓을 수 있다. 기록은 옮기거나 고치지 않고 함께 보기만 한다.
// 카드마다 개인인지 업무인지 표시하고, 업무는 상태와 프로젝트와 기다리는 상대를 함께 보인다. 종류 화면(KindPage)과 따로 둔 작은 화면이다.
import { DragEvent, useRef, useState } from 'react';
import { fmt, isDone, Rec, today, ymd } from './model';
import { addRec, delRec, moveRec, patchRec, recsOf, S, showToast, useV } from './store';
import { post, said, useBusy } from './Desk';
import { useSync } from './sync';
import { isComposing, SAMPLE } from './ui';
import { recall, remember } from './device';
import { Ck, Empty, go, Ico, openRec, Seg, vt } from './ui';
import { Method, Pop, Select } from './inputs';
import { coreOf, DEFAULT_EST, FOCUS_MAX, focusOf, focusProps, minText, parseSlot } from './focus';
import { hm, slotText, Span, suggestStart } from './plan';
import { addDays } from './chores';

type Scope = 'all' | 'home' | 'work';
const KINDS = ['todo', 'wtask'] as const, CELLS: [boolean, boolean][] = [[true, true], [true, false], [false, true], [false, false]];
const NAMES = ['즉시 실행', '계획 수립', '위임', '제거'], NOTES = ['중요하고 긴급한 일', '중요하지만 긴급하지 않은 일', '긴급하지만 중요하지 않은 일', '중요하지도 긴급하지도 않은 일'];
const isWork = (r: Rec) => r.kind === 'wtask';

// 함께 볼 수 있는지: 두 종류가 모두 있고 지워지지 않았을 때(업무 공간을 만들지 않았으면 할 일 화면과 같아 내놓지 않는다)
export const allTodoOn = (): boolean => KINDS.every(id => { const k = S.kinds.get(id); return !!k && !k.hidden; });
// 아직 끝내지 않은 할 일과 업무
export const openTodos = (): Rec[] => KINDS.flatMap(id => { const k = S.kinds.get(id); return k && !k.hidden ? recsOf(id).filter(r => !isDone(k, r)) : []; });

// 카드의 둘째 줄: 기한이 먼저이고, 업무는 상태(대기는 적지 않는다), 프로젝트, 기다리는 상대, 담당을, 개인은 담당과 태그를 적는다
export function todoInfo(r: Rec, T: string): { text: string; late: boolean } {
  const d = typeof r.props.date === 'string' ? r.props.date : '', late = !!d && d < T, who = String(r.props.who || '');
  const due = d ? (d === T ? '오늘까지' : `${fmt(d)}까지`) : '';
  const parts = isWork(r)
    ? [due, r.props.status && r.props.status !== '대기' ? String(r.props.status) : '', r.props.proj ? String(r.props.proj) : '', r.props.status === '회신 대기' && r.props.waitWho ? `${r.props.waitWho}의 회신 대기` : '', who && who !== '나' ? `담당 ${who}` : '']
    : [due, r.props.status === '진행 중' ? '진행 중' : '', who ? `담당 ${who}` : '', ...(Array.isArray(r.props.tags) ? r.props.tags.slice(0, 3) : [])];
  return { text: parts.filter(Boolean).join(', '), late };
}
// 리스트 보기의 알약(2026-12-02, 사용자 요청): 둘째 줄의 글을 속성별 알약으로 나눠 중요, 긴급, 기한, 상태가 한눈에 구분되게 한다. k는 색을 정한다
export interface Chip { t: string; k: 'imp' | 'urg' | 'late' | 'today' | 'due' | 'st' | 'wait' | 'proj' | 'who' | 'tag' }
export function todoChips(r: Rec, T: string, flags = true): Chip[] {
  const d = typeof r.props.date === 'string' ? r.props.date : '', who = String(r.props.who || ''), st = String(r.props.status || ''), out: Chip[] = [];
  if (flags && r.props.imp) out.push({ t: '중요', k: 'imp' });
  if (flags && r.props.urg) out.push({ t: '긴급', k: 'urg' });
  if (d) out.push(d < T ? { t: `${fmt(d)}까지, 기한 지남`, k: 'late' } : d === T ? { t: '오늘까지', k: 'today' } : { t: `${fmt(d)}까지`, k: 'due' });
  if (isWork(r)) {
    if (st === '회신 대기') out.push({ t: r.props.waitWho ? `${r.props.waitWho}의 회신 대기` : '회신 대기', k: 'wait' }); else if (st && st !== '대기') out.push({ t: st, k: 'st' });
    if (r.props.proj) out.push({ t: String(r.props.proj), k: 'proj' });
    if (who && who !== '나') out.push({ t: `담당 ${who}`, k: 'who' });
  } else {
    if (st === '진행 중') out.push({ t: st, k: 'st' });
    if (who) out.push({ t: `담당 ${who}`, k: 'who' });
    for (const t of Array.isArray(r.props.tags) ? r.props.tags.slice(0, 3) : []) out.push({ t: String(t), k: 'tag' });
  }
  return out;
}
// 리스트 보기의 묶음: 중요도순은 매트릭스의 네 칸 차례로, 기한순은 지난 것, 오늘, 7일 안, 그 뒤, 기한 없음으로 나눈다. 빈 묶음은 내지 않는다
export type ListSort = 'quad' | 'due';
export function listGroups(list: Rec[], by: ListSort, T: string): { name: string; note: string; recs: Rec[] }[] {
  const rank = (r: Rec) => (r.props.imp ? 2 : 0) + (r.props.urg ? 1 : 0);
  if (by === 'quad') return CELLS.map(([x, y], i) => ({ name: NAMES[i], note: NOTES[i], recs: list.filter(r => !!r.props.imp === x && !!r.props.urg === y).sort(byDue) })).filter(g => g.recs.length);
  const week = addDays(T, 7), at = (r: Rec) => { const d = typeof r.props.date === 'string' ? r.props.date : ''; return !d ? 4 : d < T ? 0 : d === T ? 1 : d <= week ? 2 : 3; };
  return [['기한 지남', '먼저 정리할 일'], ['오늘까지', ''], ['7일 이내', ''], ['이후', ''], ['기한 없음', '']].map(([name, note], i) => ({ name, note, recs: list.filter(r => at(r) === i).sort((a, b) => String(a.props.date || '').localeCompare(String(b.props.date || '')) || rank(b) - rank(a) || b.createdAt - a.createdAt) })).filter(g => g.recs.length);
}
// 기한이 가까운 순(기한이 없는 것은 뒤), 같으면 최근에 만든 순
export const byDue = (a: Rec, b: Rec) => String(a.props.date || '9999').localeCompare(String(b.props.date || '9999')) || b.createdAt - a.createdAt;

// 이 일을 핵심이나 일정표에 놓은 기록(오늘이나 그 뒤의 것. 핵심으로 고른 것이 앞선다)
export const pickedAs = (id: string, T: string): Rec | undefined => { const fs = recsOf('focus').filter(f => !f.deleted && f.props.ref === id && String(f.props.date || '') >= T); return fs.find(f => f.props.side !== true) || fs[0]; };
const dayWord = (d: string, T: string) => d === T ? '오늘' : d === addDays(T, 1) ? '내일' : fmt(d);
const pickedText = (f: Rec, T: string) => `${dayWord(String(f.props.date), T)}${f.props.side === true ? ' 일정표' : '의 핵심'}${f.props.slot ? ` ${f.props.slot}` : ''}`;
const STARTS: [string, string][] = Array.from({ length: 33 }, (_, i) => { const t = hm(360 + i * 30); return [t, t] as [string, string]; }), ESTS: [string, string][] = [['30', '30분'], ['60', '1시간'], ['90', '1시간 반'], ['120', '2시간']];
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

// 핵심으로 보내기 창(2026-12-02, 사용자 요청): 오늘이나 내일의 핵심 3가지로 넣으면서 시작 시각과 예상 시간을 정한다. 할 일은 그대로 두고 핵심 기록을 새로 만든다(오늘 화면에서 고를 때와 같다).
// 그날 핵심이 이미 세 개면 핵심으로는 넣지 않지만, 핵심으로 세지 않는 일정표의 일(side)로는 놓을 수 있다. 이미 놓은 일(f)을 넘기면 날짜와 시간을 고치거나 빼는 창이 된다
function FocusPop({ r, f, anchor, onClose }: { r: Rec; f?: Rec; anchor: HTMLElement; onClose: () => void }) {
  const T = today(), all = recsOf('focus').filter(x => x.id !== f?.id), wasSide = f?.props.side === true, d0f = f ? String(f.props.date) : '', days = [...new Set([T, addDays(T, 1), ...(f ? [d0f] : [])])].sort();
  const count = (d: string) => coreOf(all, d).length, full = (d: string) => count(d) >= FOCUS_MAX;
  const busyOf = (d: string): (Span & { title: string })[] => focusOf(all, d).flatMap(x => { const s = parseSlot(String(x.props.slot || '')); return s ? [{ from: s.from, to: s.to, title: x.title }] : []; });
  const guess = (d: string, len: number) => { const s = suggestStart(busyOf(d), len, d === T ? Math.max(540, nowMin()) : 540); return s == null ? '' : hm(s); };
  const s0 = f ? parseSlot(String(f.props.slot || '')) : null, d0 = f ? d0f : full(T) && !full(days[1]) ? days[1] : T, e0 = s0 ? s0.to - s0.from : f ? Number(f.props.est) || DEFAULT_EST : DEFAULT_EST;
  const [date, setDate] = useState(d0), [est, setEst] = useState(e0), [start, setStart] = useState(() => f ? (s0 ? hm(s0.from) : '') : guess(d0, e0)), touched = useRef(!!f);
  const from = start ? Number(start.slice(0, 2)) * 60 + Number(start.slice(3)) : null, slot = from == null ? null : slotText(from, Math.min(1440, from + est)), n = count(date), isFull = !wasSide && n >= FOCUS_MAX, day = dayWord(date, T);
  const clash = from == null ? [] : busyOf(date).filter(b => b.from < from + est && from < b.to).map(b => b.title);
  const pick = (d: string, len: number) => { setDate(d); setEst(len); if (!touched.current) setStart(guess(d, len)); };
  const add = (side: boolean) => { if (!side && isFull) return; vt(() => addRec('focus', { title: r.title, props: focusProps(r, date, est, { ...(slot ? { slot } : {}), ...(side ? { side: true } : {}) }) }, { undo: true })); showToast(`${r.title}: ${side ? `${day} 일정표에 추가했습니다` : `${day}의 핵심에 추가했습니다`}${slot ? `(${slot})` : ''}`, true); onClose(); };
  const save = () => { if (!f || isFull) return; vt(() => patchRec(f.id, { props: { date, est, slot } }, { undo: true })); showToast(`${r.title}: ${slot ? `${day} ${slot}으로 바꿨습니다` : `${day}로 바꿨습니다. 시간은 정하지 않았습니다`}`, true); onClose(); };
  const drop = () => { if (!f) return; vt(() => delRec(f.id, { undo: true })); showToast(`${r.title}: ${wasSide ? '일정표에서' : '핵심에서'} 뺐습니다`, true); onClose(); };
  const name = f ? (wasSide ? '일정표 시간 변경' : '핵심 시간 변경') : '핵심에 추가';
  const note = isFull ? `${day}의 핵심이 이미 ${FOCUS_MAX}개입니다. ${f ? '다른 날을 고르세요.' : `핵심으로 세지 않고 일정표에만 추가할 수 있습니다.${days.some(d => d !== date && !full(d)) ? ` ${dayWord(days.find(d => d !== date && !full(d))!, T)}은 핵심을 추가할 수 있습니다.` : ''}`}`
    : `${f ? '' : `${day}의 핵심 ${n}개에 하나를 추가합니다. `}${slot ? `${slot}에 일정표에 놓입니다.` : '시간은 오늘 화면의 일정표에서 나중에 정할 수 있습니다.'}${clash.length ? ` 이 시간에 다른 일이 있습니다: ${clash.slice(0, 2).join(', ')}` : ''}`;
  return <Pop anchor={anchor} onClose={() => onClose()} cls="menu gs-pop at-fp" title={name}>
    <div className="gs" role="dialog" aria-label={name} onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      <div className="tt-pt"><b>{r.title || '제목 없음'}</b><small>{f ? `지금: ${pickedText(f, T)}. 할 일은 그대로이고 ${wasSide ? '일정표에 있는 일' : '핵심'}만 바뀝니다` : '핵심 3가지에 추가하고 언제 할지 정합니다. 할 일은 그대로 남습니다'}</small></div>
      <div className="pe-r"><span>날짜</span><Seg value={date} label="날짜" options={days.map(d => [d, wasSide ? dayWord(d, T) : `${dayWord(d, T)} ${count(d) + (f && d === d0f ? 1 : 0)}/${FOCUS_MAX}`] as [string, string])} onChange={v => pick(v, est)} /></div>
      <div className="pe-r"><span>시작</span><Select cls="tool" label="시작 시각" value={start} none="정하지 않음" options={STARTS} onChange={v => { touched.current = true; setStart(v || ''); }} /></div>
      <div className="pe-r"><span>예상 시간</span><Seg value={String(est)} label="예상 시간" options={ESTS} onChange={v => pick(date, Number(v))} /></div>
      <p className="note-ex" {...(isFull ? { role: 'alert' } : {})}>{note}</p>
      {f ? <div className="btns"><button className="btn sm p" disabled={isFull} onClick={save}>저장</button><button className="btn sm" onClick={drop}>{wasSide ? '일정표에서 빼기' : '핵심에서 빼기'}</button><button className="btn sm q" onClick={() => onClose()}>취소</button></div>
        : <div className="btns"><button className="btn sm p" disabled={isFull} onClick={() => add(false)}><Ico k="aim" />핵심에 추가</button><button className="btn sm" onClick={() => add(true)}>일정표에만 추가</button><button className="btn sm q" onClick={() => onClose()}>취소</button></div>}
    </div></Pop>;
}

function Card({ r, T, drag, rich }: { r: Rec; T: string; drag?: boolean; rich?: ListSort }) {
  const info = todoInfo(r, T), done = () => { vt(() => patchRec(r.id, { props: { status: '완료' } }, { undo: true })); showToast(`${r.title}: 완료`, true); };
  const [pop, setPop] = useState<HTMLElement | null>(null), f = pickedAs(r.id, T), when = f ? pickedText(f, T) : '', chips = rich ? todoChips(r, T, rich !== 'quad') : [];
  return <div className="kcard at-c" data-id={r.id} {...(drag ? { draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move'; } } : {})}>
    <Ck on={false} later label="완료로 표시" onToggle={done} />
    <button className="o" onClick={() => openRec(r.id)}><span style={{ minWidth: 0 }}><b>{r.title || '제목 없음'}</b>{rich
      ? (f || chips.length ? <span className="at-m">{f ? <i className="at-b" data-k={f.props.side === true ? 'side' : 'pick'}>{f.props.side === true ? null : <Ico k="aim" />}{when}</i> : null}{chips.map((c, i) => <i key={i} className="at-b" data-k={c.k}>{c.t}</i>)}</span> : <small>기한과 속성 없음</small>)
      : <small {...(info.late ? { 'data-late': '' } : {})}>{f ? <i className="at-f" {...(f.props.side === true ? { 'data-side': '' } : {})}>{f.props.side === true ? null : <Ico k="aim" />}{when}</i> : null}{f && info.text ? ', ' : ''}{info.text || (f ? '' : isWork(r) ? '업무' : '할 일')}</small>}</span></button>
    <button type="button" className="nx at-fb" {...(f ? { 'data-on': f.props.side === true ? 'side' : 'core' } : {})} title={f ? `${when}. 누르면 날짜와 시간을 바꾸거나 뺄 수 있습니다` : '핵심 3가지에 추가'} aria-label={f ? `${r.title}: ${when}. 누르면 날짜와 시간을 바꾸거나 뺄 수 있습니다` : `${r.title}: 핵심 3가지에 추가하고 시간 정하기`} aria-haspopup="dialog"
      onClick={e => setPop(e.currentTarget)}><Ico k="aim" /></button>
    <button type="button" className="at-s" data-s={isWork(r) ? 'work' : 'home'} title={isWork(r) ? '개인 할 일로 옮기기' : '업무로 옮기기'} aria-label={`${r.title}: ${isWork(r) ? '업무. 누르면 개인 할 일로 옮깁니다' : '개인. 누르면 업무로 옮깁니다'}`}
      onClick={() => { const to = isWork(r) ? 'todo' : 'wtask', m = moveRec(r.id, to); if (m) showToast(`${r.title}: ${to === 'wtask' ? '업무로' : '개인 할 일로'} 옮겼습니다${m.lost.length ? `. 가져가지 못한 속성: ${m.lost.join(', ')}` : ''}`, true); }}>{isWork(r) ? '업무' : '개인'}</button>
    {pop ? <FocusPop r={r} f={f} anchor={pop} onClose={() => setPop(null)} /> : null}</div>;
}

// 한 일(2026-12-02, 사용자 요청): 완료한 할 일과 업무를 화면 아래의 접는 표로 본다. 완료한 날별로 묶어 최근 것부터, 완료한 시각과 함께.
// 완료한 때는 숨은 값 doneAt(store.ts의 stampDone)이고, 이 값이 없는 예전 기록과 클로드가 완료한 기록은 마지막으로 고친 때를 쓴다
export const doneTime = (r: Rec): number => Number(r.props.doneAt) || r.updatedAt;
export const doneTodos = (): Rec[] => KINDS.flatMap(id => { const k = S.kinds.get(id); return k && !k.hidden ? recsOf(id).filter(r => !r.deleted && isDone(k, r)) : []; }).sort((a, b) => doneTime(b) - doneTime(a));
const WD = ['일', '월', '화', '수', '목', '금', '토'];
function DoneList({ list, T }: { list: Rec[]; T: string }) {
  const [open, setOpen] = useState(() => recall<boolean>('alltodo-done', false)), [max, setMax] = useState(30);
  if (!list.length) return null;
  const day = (r: Rec) => ymd(new Date(doneTime(r))), nToday = list.filter(r => day(r) === T).length, groups: [string, Rec[]][] = [];
  for (const r of list.slice(0, max)) { const d = day(r), g = groups[groups.length - 1]; if (g && g[0] === d) g[1].push(r); else groups.push([d, [r]]); }
  // 그 일을 핵심으로 놓고 실제로 쓴 시간(분)
  const spent = new Map<string, number>(); for (const f of recsOf('focus')) if (!f.deleted && typeof f.props.ref === 'string' && Number(f.props.spent) > 0) spent.set(f.props.ref, (spent.get(f.props.ref) || 0) + Number(f.props.spent));
  const back = (r: Rec) => { const first = S.kinds.get(r.kind)?.props.find(p => p.key === 'status')?.options?.[0] || null; vt(() => patchRec(r.id, { props: { status: first } }, { undo: true })); showToast(`${r.title}: 완료를 취소했습니다`, true); };
  const memo = (r: Rec) => [isWork(r) && r.props.proj ? String(r.props.proj) : '', spent.get(r.id) ? `쓴 시간 ${minText(spent.get(r.id)!)}` : ''].filter(Boolean).join(', ');
  return <section className="at-d">
    <button type="button" className="at-dh" aria-expanded={open} onClick={() => { setOpen(!open); remember('alltodo-done', !open); }}><Ico k="down" /><b>한 일</b><span>{list.length}건{nToday ? `, 오늘 ${nToday}건` : ''}</span></button>
    {open ? <><table className="at-dt"><thead><tr><th>완료한 시간</th><th>한 일</th><th>구분</th><th>메모</th></tr></thead>
      {groups.map(([d, rs]) => { const w = new Date(d + 'T00:00:00'); return <tbody key={d}><tr className="g"><th colSpan={4}>{d === T ? '오늘, ' : d === addDays(T, -1) ? '어제, ' : ''}{fmt(d)} {WD[w.getDay()]}요일<span>{rs.length}건</span></th></tr>
        {rs.map(r => { const t = new Date(doneTime(r)); return <tr key={r.id} data-id={r.id}><td className="t">{hm(t.getHours() * 60 + t.getMinutes())}</td>
          <td className="n"><div><Ck on label={`${r.title}: 완료 취소`} onToggle={() => back(r)} /><button type="button" onClick={() => openRec(r.id)}><s>{r.title || '제목 없음'}</s></button></div></td>
          <td><span className="at-s" data-s={isWork(r) ? 'work' : 'home'} style={{ cursor: 'default' }}>{isWork(r) ? '업무' : '개인'}</span></td><td className="m">{memo(r)}</td></tr>; })}</tbody>; })}</table>
      {list.length > max ? <button type="button" className="btn sm q" onClick={() => setMax(max + 50)}>나머지 {list.length - max}건 보기</button> : null}</> : null}
  </section>;
}

// 이 화면의 일을 두고 클로드에게 요청하기: 지금 보이는 일의 id를 함께 보내 "여기 있는 것 전부"가 통하게 한다(서버가 id를 다시 찾아 할 일과 업무만 받는다)
function AskLine({ ids }: { ids: string[] }) {
  const input = useRef<HTMLInputElement>(null), [sending, run] = useBusy('alltodo-ask'), off = SAMPLE || useSync() === 'off';
  const send = () => { const text = input.current?.value.trim(); if (!text) return; if (off) return showToast(SAMPLE ? '샘플에서는 클로드에게 요청할 수 없습니다. 맥에서 앱을 실행하면 사용할 수 있습니다.' : '맥의 결 서버에 연결되어 있을 때 요청할 수 있습니다.'); input.current!.value = ''; run(async () => said(await post('/api/ask', { text, ids: ids.slice(0, 60) }))); };
  return <div className="form ask1 at-ask"><input ref={input} type="text" placeholder="클로드에게 요청, 예: 여기 있는 일 전부 업무로 옮겨 줘" aria-label="이 화면에 있는 일에 대해 클로드에게 요청" disabled={sending} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') send(); }} /><button className="btn p" disabled={sending} onClick={send}>{sending ? '처리 중' : '보내기'}</button></div>;
}

export function AllTodo() {
  useV();
  const [view, setView] = useState(() => recall<'quad' | 'list'>('alltodo-view', 'quad')), [scope, setScope] = useState(() => recall<Scope>('alltodo-scope', 'all')), [sort, setSort] = useState(() => recall<ListSort>('alltodo-sort', 'quad')), [over, setOver] = useState(-1), T = today();
  if (!allTodoOn()) return <><div className="head"><div><h1>모든 할 일</h1></div></div><div className="body"><Empty title="업무 공간이 없습니다" action="할 일 열기" onAction={() => go('k/todo')}>개인 공간의 할 일과 업무 공간의 업무를 함께 보는 화면입니다. 업무 공간을 만들면 여기에 함께 표시됩니다.</Empty></div></>;
  const all = openTodos(), list = all.filter(r => scope === 'all' || (scope === 'work') === isWork(r)).sort(byDue), nw = all.filter(isWork).length, done = doneTodos().filter(r => scope === 'all' || (scope === 'work') === isWork(r));
  const drop = (i: number) => (e: DragEvent) => { e.preventDefault(); setOver(-1); const id = e.dataTransfer.getData('text/plain'), r = S.recs.get(id), [x, y] = CELLS[i]; if (!r || (!!r.props.imp === x && !!r.props.urg === y)) return;
    vt(() => patchRec(id, { props: { imp: x, urg: y } }, { undo: true })); showToast(`${r.title}: ${NAMES[i]}`, true); };
  return <>
    <div className="head"><div><h1>모든 할 일{view === 'quad' ? <Method k="eisenhower" /> : null}</h1><div className="sub">끝내지 않은 일 {all.length}건(개인 {all.length - nw}건, 업무 {nw}건)</div></div></div>
    <div className="body at">
      <div className="at-t"><Seg value={view} label="보기" options={[['quad', '매트릭스'], ['list', '리스트']]} onChange={v => { setView(v); remember('alltodo-view', v); }} />
        <Seg value={scope} label="범위" options={[['all', '전체'], ['home', '개인'], ['work', '업무']]} onChange={v => { setScope(v); remember('alltodo-scope', v); }} />
        {view === 'list' ? <Seg value={sort} label="리스트 순서" options={[['quad', '중요도순'], ['due', '기한순']]} onChange={v => { setSort(v); remember('alltodo-sort', v); }} /> : null}</div>
      <AskLine ids={list.map(r => r.id)} />
      {!list.length ? <Empty title="끝내지 않은 일이 없습니다" action="할 일 열기" onAction={() => go('k/todo')}>할 일이나 업무를 추가하면 여기에 함께 나옵니다.</Empty>
        : view === 'quad' ? <><div className="quad">{CELLS.map(([x, y], i) => { const C = list.filter(r => !!r.props.imp === x && !!r.props.urg === y);
          return <div key={i} className="qcell" data-q={i} {...(over === i ? { 'data-over': '' } : {})} onDragOver={e => { e.preventDefault(); if (over !== i) setOver(i); }} onDragLeave={() => setOver(-1)} onDrop={drop(i)}>
            <h3><b>{NAMES[i]}</b><span>{NOTES[i]}, {C.length}건</span></h3>{C.map(r => <Card key={r.id} r={r} T={T} drag />)}</div>; })}</div>
          <p className="cal-leg">카드를 다른 칸으로 끌면 중요도와 긴급도가 함께 바뀝니다. 네모를 누르면 완료 처리되어 여기서 사라집니다. 카드 오른쪽에 개인 할 일인지 업무인지 표시됩니다. 과녁 모양 버튼을 누르면 오늘이나 내일의 핵심 3가지에 추가하고 시간을 정할 수 있습니다. 이미 추가한 일은 같은 버튼으로 시간을 바꾸거나 뺄 수 있습니다.</p></>
        : <div className="at-l">{listGroups(list, sort, T).map((g, i) => <section key={g.name} className="at-g" data-g={sort === 'quad' ? NAMES.indexOf(g.name) : g.name === '기한 지남' ? 'late' : 'd'}>
          <h3><b>{g.name}</b><span>{g.note ? `${g.note}, ` : ''}{g.recs.length}건</span></h3>{g.recs.map(r => <Card key={r.id} r={r} T={T} rich={sort} />)}</section>)}</div>}
      <DoneList list={done} T={T} />
    </div>
  </>;
}
