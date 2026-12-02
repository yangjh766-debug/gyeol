// 모든 할 일(2026-12-01 밤, 사용자 요청): 개인 공간의 할 일과 업무 공간의 업무를 한 화면에서 본다(주소 #todos).
// 두 종류는 중요(imp), 긴급(urg), 상태(status), 기한(date), 담당(who)의 키가 같아 한 매트릭스에 놓을 수 있다. 기록은 옮기거나 고치지 않고 함께 보기만 한다.
// 카드마다 개인인지 업무인지 표시하고, 업무는 상태와 프로젝트와 기다리는 상대를 함께 보인다. 종류 화면(KindPage)과 따로 둔 작은 화면이다.
import { DragEvent, useRef, useState } from 'react';
import { fmt, isDone, Rec, today } from './model';
import { moveRec, patchRec, recsOf, S, showToast, useV } from './store';
import { post, said, useBusy } from './Desk';
import { useSync } from './sync';
import { isComposing, SAMPLE } from './ui';
import { recall, remember } from './device';
import { Ck, Empty, go, openRec, Seg, vt } from './ui';
import { Method } from './inputs';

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
// 기한이 가까운 순(기한이 없는 것은 뒤), 같으면 최근에 만든 순
export const byDue = (a: Rec, b: Rec) => String(a.props.date || '9999').localeCompare(String(b.props.date || '9999')) || b.createdAt - a.createdAt;

function Card({ r, T, drag }: { r: Rec; T: string; drag?: boolean }) {
  const info = todoInfo(r, T), done = () => { vt(() => patchRec(r.id, { props: { status: '완료' } }, { undo: true })); showToast(`${r.title}: 완료`, true); };
  return <div className="kcard at-c" data-id={r.id} {...(drag ? { draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move'; } } : {})}>
    <Ck on={false} later label="완료로 표시" onToggle={done} />
    <button className="o" onClick={() => openRec(r.id)}><span style={{ minWidth: 0 }}><b>{r.title || '제목 없음'}</b><small {...(info.late ? { 'data-late': '' } : {})}>{info.text || (isWork(r) ? '업무' : '할 일')}</small></span></button>
    <button type="button" className="at-s" data-s={isWork(r) ? 'work' : 'home'} title={isWork(r) ? '개인의 할 일로 옮기기' : '업무로 옮기기'} aria-label={`${r.title}: ${isWork(r) ? '업무. 누르면 개인의 할 일로 옮깁니다' : '개인. 누르면 업무로 옮깁니다'}`}
      onClick={() => { const to = isWork(r) ? 'todo' : 'wtask', m = moveRec(r.id, to); if (m) showToast(`${r.title}: ${to === 'wtask' ? '업무로' : '개인의 할 일로'} 옮겼습니다${m.lost.length ? `. 가져가지 못한 속성: ${m.lost.join(', ')}` : ''}`, true); }}>{isWork(r) ? '업무' : '개인'}</button></div>;
}

// 이 화면의 일을 두고 클로드에게 요청하기: 지금 보이는 일의 id를 함께 보내 "여기 있는 것 전부"가 통하게 한다(서버가 id를 다시 찾아 할 일과 업무만 받는다)
function AskLine({ ids }: { ids: string[] }) {
  const input = useRef<HTMLInputElement>(null), [sending, run] = useBusy('alltodo-ask'), off = SAMPLE || useSync() === 'off';
  const send = () => { const text = input.current?.value.trim(); if (!text) return; if (off) return showToast(SAMPLE ? '샘플에서는 클로드에게 요청할 수 없습니다. 맥에서 앱을 실행하면 사용할 수 있습니다.' : '맥의 결 서버에 연결되어 있을 때 요청할 수 있습니다.'); input.current!.value = ''; run(async () => said(await post('/api/ask', { text, ids: ids.slice(0, 60) }))); };
  return <div className="form ask1 at-ask"><input ref={input} type="text" placeholder="클로드에게 요청, 예: 여기 있는 일 전부 업무로 옮겨 줘" aria-label="이 화면의 일에 대해 클로드에게 요청" disabled={sending} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') send(); }} /><button className="btn p" disabled={sending} onClick={send}>{sending ? '처리 중' : '보내기'}</button></div>;
}

export function AllTodo() {
  useV();
  const [view, setView] = useState(() => recall<'quad' | 'list'>('alltodo-view', 'quad')), [scope, setScope] = useState(() => recall<Scope>('alltodo-scope', 'all')), [over, setOver] = useState(-1), T = today();
  if (!allTodoOn()) return <><div className="head"><div><h1>모든 할 일</h1></div></div><div className="body"><Empty title="업무 공간이 없습니다" action="할 일 열기" onAction={() => go('k/todo')}>개인 공간의 할 일과 업무 공간의 업무를 함께 보는 화면입니다. 업무 공간을 만들면 여기에 함께 표시됩니다.</Empty></div></>;
  const all = openTodos(), list = all.filter(r => scope === 'all' || (scope === 'work') === isWork(r)).sort(byDue), nw = all.filter(isWork).length;
  const drop = (i: number) => (e: DragEvent) => { e.preventDefault(); setOver(-1); const id = e.dataTransfer.getData('text/plain'), r = S.recs.get(id), [x, y] = CELLS[i]; if (!r || (!!r.props.imp === x && !!r.props.urg === y)) return;
    vt(() => patchRec(id, { props: { imp: x, urg: y } }, { undo: true })); showToast(`${r.title}: ${NAMES[i]}`, true); };
  return <>
    <div className="head"><div><h1>모든 할 일{view === 'quad' ? <Method k="eisenhower" /> : null}</h1><div className="sub">끝내지 않은 일 {all.length}건(개인 {all.length - nw}건, 업무 {nw}건)</div></div></div>
    <div className="body at">
      <div className="at-t"><Seg value={view} label="보기" options={[['quad', '매트릭스'], ['list', '리스트']]} onChange={v => { setView(v); remember('alltodo-view', v); }} />
        <Seg value={scope} label="범위" options={[['all', '전체'], ['home', '개인'], ['work', '업무']]} onChange={v => { setScope(v); remember('alltodo-scope', v); }} /></div>
      <AskLine ids={list.map(r => r.id)} />
      {!list.length ? <Empty title="끝내지 않은 일이 없습니다" action="할 일 열기" onAction={() => go('k/todo')}>할 일이나 업무를 추가하면 여기에 함께 나옵니다.</Empty>
        : view === 'quad' ? <><div className="quad">{CELLS.map(([x, y], i) => { const C = list.filter(r => !!r.props.imp === x && !!r.props.urg === y);
          return <div key={i} className="qcell" data-q={i} {...(over === i ? { 'data-over': '' } : {})} onDragOver={e => { e.preventDefault(); if (over !== i) setOver(i); }} onDragLeave={() => setOver(-1)} onDrop={drop(i)}>
            <h3><b>{NAMES[i]}</b><span>{NOTES[i]}, {C.length}건</span></h3>{C.map(r => <Card key={r.id} r={r} T={T} drag />)}</div>; })}</div>
          <p className="cal-leg">카드를 다른 칸으로 끌면 중요도와 긴급도가 함께 바뀝니다. 네모를 누르면 완료 처리되어 여기서 사라집니다. 카드 오른쪽에 개인 할 일인지 업무인지 표시됩니다.</p></>
        : <div className="at-l">{list.map(r => <Card key={r.id} r={r} T={T} />)}</div>}
    </div>
  </>;
}
