// 오늘 화면의 책상: 오늘의 문제, 결재함(클로드가 확인을 구한 일), 지시하기. 운영 데스크의 뼈대(지시, 결재, 보고)를 기록 위에 얹은 것이다.
import { useRef, useState } from 'react';
import { Rec, today } from './model';
import { plainText } from './md';
import { batchEdit, patchRec, recsOf, S, showToast, useV } from './store';
import { ACT_TEXT, actTargets, RuleAct } from './rules';
import { revisitStart } from './revisit';
import { SugInbox, sugInboxCount } from './RelFillViews';
import { authHeaders, syncNow } from './sync';
import { isComposing, openRec, SAMPLE } from './ui';

export const post = async (path: string, body: unknown) => { const r = await fetch(path, { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || String(r.status)); return j; };
const busy = new Set<string>();
// 누르는 동안의 진행 표시를 화면이 바뀌어도 잃지 않게 모듈에 둔다
export function useBusy(key: string): [boolean, (f: () => Promise<void>) => Promise<void>] {
  const [, tick] = useState(0);
  return [busy.has(key), async f => { if (busy.has(key)) return; busy.add(key); tick(n => n + 1); try { await f(); } catch (e: any) { showToast(e?.message && !/^\d+$/.test(e.message) ? e.message : '요청을 보내지 못했습니다. 서버가 켜져 있는지 확인해 주세요.'); } busy.delete(key); tick(n => n + 1); syncNow(); }];
}
export const said = (j: any) => showToast(j.status === '완료' ? '클로드: ' + String(j.text).slice(0, 80) : j.status === '대기' ? '클로드 연결이 꺼져 있어 요청을 대기 중으로 바꿨습니다' : '클로드가 확인을 요청했습니다. 결재함을 확인해 주세요.');

// 오늘 화면의 카드는 pages.tsx가 틀(제목, 접기, 순서)을 그리고, 여기서는 카드 안에 들어갈 내용만 그린다
export const quizToday = (): Rec | undefined => recsOf('quiz').find(r => r.props.date === today());
export const quizSolved = (q: Rec): boolean => !!q.props.status && q.props.status !== '풀기 전';
export function QuizBody({ off }: { off: boolean }) {
  useV();
  const q = quizToday(), [making, run] = useBusy('quiz');
  if (q) { const solved = quizSolved(q); return <><div className="tx"><b>{q.title}</b></div><div className="from">{[q.props.type, q.props.time, q.props.level ? '난이도 ' + q.props.level : ''].filter(Boolean).join(', ')}</div>
    <div className="btns"><button className={'btn' + (solved ? '' : ' p')} onClick={() => openRec(q.id)}>{solved ? `결과: ${q.props.status}` : q.body ? '이어서 풀기' : '풀기'}</button>
      {!solved && !q.body && !q.props.seen && !off ? <button className="btn" disabled={making} onClick={() => run(async () => { const j = await post('/api/quiz', { again: true }); showToast(j.made ? '다른 문제로 바꿨습니다' : '문제를 바꾸지 못했습니다'); })}>{making ? '새 문제를 만드는 중' : '다른 문제로 바꾸기'}</button> : null}</div></>; }
  return <><div className="from">아직 오늘의 문제가 없습니다. 코덱스가 문제를 내고 클로드가 다시 풀어 정답을 확인합니다. 1분에서 3분쯤 걸립니다.</div>
    <div className="btns"><button className="btn p" disabled={making} onClick={() => run(async () => { const j = await post('/api/quiz', {}); showToast(j.made ? '오늘의 문제가 도착했습니다' : '오늘의 문제가 이미 있습니다'); })}>{making ? '문제를 만드는 중' : '오늘의 문제 받기'}</button></div></>;
}

// 관계를 대상으로 하는 규칙이 올린 일(보관으로 옮기기, 다시 보기에 추가): 클로드를 부르지 않고 승인하면 앱이 실행한다. 실행 취소 한 번으로 되돌린다
function applyPlan(a: Rec) {
  const p = a.props.plan, act = p?.act as RuleAct, T = today(); if (!ACT_TEXT[act]) return;
  const recs = (Array.isArray(p.ids) ? p.ids : []).map((id: string) => S.recs.get(id)).filter((r: Rec | undefined): r is Rec => !!r && !r.deleted), list = actTargets(act, recs, S.kinds);
  batchEdit(() => { for (const r of list) patchRec(r.id, { props: act === 'archive' ? { para: '보관' } : { revisit: revisitStart(r, T) } }); patchRec(a.id, { body: `${a.body}\n\n승인: ${list.length}건을 ${act === 'archive' ? '보관으로 옮겼습니다' : '다시 보기에 추가했습니다'}.`, props: { status: '완료' } }); });
  showToast(list.length ? `${list.length}건을 ${act === 'archive' ? '보관으로 옮겼습니다' : '다시 보기에 추가했습니다'}` : '이미 처리된 기록이라 변경된 내용이 없습니다', true);
}
function InboxCard({ a }: { a: Rec }) {
  const input = useRef<HTMLInputElement>(null), [sending, run] = useBusy('reply:' + a.id);
  if (a.props.plan) return <div className="inbox">
    <button className="askrow" onClick={() => openRec(a.id)}><b>{a.title}</b><span className="st" data-s="확인 필요">승인 필요</span>{a.body ? <small>{plainText(a.body)}</small> : null}</button>
    <div className="btns"><button className="btn p" onClick={() => applyPlan(a)}>승인</button><button className="btn" onClick={() => patchRec(a.id, { props: { status: '완료' } }, { undo: true })}>닫기</button></div></div>;
  const reply = () => { const text = input.current?.value.trim(); if (!text) return; run(async () => said(await post('/api/ask', { text, parent: a.id }))); };
  return <div className="inbox">
    <button className="askrow" onClick={() => openRec(a.id)}><b>{a.title}</b><span className="st" data-s="확인 필요">{a.props.target || '확인 필요'}</span>{a.body ? <small>{plainText(a.body)}</small> : null}</button>
    <div className="form"><input ref={input} type="text" placeholder={SAMPLE ? '샘플에서는 답변할 수 없습니다' : '답을 적으면 클로드가 이어서 진행합니다'} aria-label="클로드에게 답하기" disabled={sending || SAMPLE} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') reply(); }} />
      <button className="btn p" disabled={sending || SAMPLE} onClick={reply}>{sending ? '처리 중' : '답하기'}</button><button className="btn" onClick={() => patchRec(a.id, { props: { status: '완료' } }, { undo: true })}>닫기</button></div>
  </div>;
}
// 결재함: 클로드가 정하지 못해 확인을 구한 일
export const inboxList = (): Rec[] => recsOf('ask').filter(a => a.props.status === '확인 필요').sort((x, y) => y.createdAt - x.createdAt);
// 관계 제안(relfill.ts)이 있는 기록도 결재함에 올라온다. 클로드 요청 다섯 건을 먼저 보이고, 남은 자리에 관계 제안을 보인다
export const inboxCount = (): number => inboxList().length + sugInboxCount();
export function InboxBody() {
  useV();
  const list = inboxList(), sn = sugInboxCount(), room = Math.max(2, 6 - Math.min(list.length, 5));
  return <>{list.slice(0, 5).map(a => <InboxCard key={a.id} a={a} />)}{list.length > 5 ? <p className="note-ex">나머지 {list.length - 5}건은 클로드 요청에서 볼 수 있습니다.</p> : null}
    {sn ? <SugInbox max={room} /> : null}{sn > room ? <p className="note-ex">관계 제안이 있는 기록 {sn - room}건이 더 있습니다. 사람과 장소 화면의 관계 제안에서 한꺼번에 볼 수 있습니다.</p> : null}</>;
}

export const askWaiting = (): number => recsOf('ask').filter(a => a.props.status === '대기' || a.props.status === '진행 중').length;
export function CommandBody() {
  const input = useRef<HTMLInputElement>(null), [sending, run] = useBusy('command');
  const send = () => { const text = input.current?.value.trim(); if (!text) return; input.current!.value = ''; run(async () => said(await post('/api/ask', { text }))); };
  return <><div className="form ask1"><input ref={input} type="text" placeholder="예: 이번 주 지출을 분류별로 정리해 메모로 저장해 줘" aria-label="클로드에게 요청" disabled={sending} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') send(); }} /><button className="btn p" disabled={sending} onClick={send}>{sending ? '처리 중' : '보내기'}</button></div>
    <p className="note-ex">결과는 클로드 요청에 보고로 남고, 클로드가 결정하지 못한 일은 결재함에 표시됩니다.</p></>;
}

// 기록 창의 하루 한 문제: 문제를 보여 주고, 내 답을 적은 뒤에만 해설을 연다
export function QuizQuestion({ rec }: { rec: Rec }) {
  return <div className="quiz-q"><div className="sec-t">문제{rec.props.time ? `, 예상 ${rec.props.time}` : ''}</div><div className="qtx">{rec.props.q || '문제가 없습니다.'}</div></div>;
}
export function QuizSolution({ rec }: { rec: Rec }) {
  const answered = rec.body.trim().length >= 10, open = !!rec.props.seen;
  if (!rec.props.sol) return <div className="sh-sec"><h3>해설</h3><p className="note-ex">이 문제에는 해설이 없습니다. 답을 적은 뒤 아래에서 클로드에게 "해설 써 줘"라고 요청하세요.</p></div>;
  return <div className="sh-sec"><h3>해설</h3>
    {open ? <div className="quiz-sol"><b>정답</b><div className="qtx">{rec.props.ans}</div><b>풀이</b><div className="qtx">{rec.props.sol}</div>{rec.props.checked ? <p className="note-ex">{rec.props.checked}</p> : null}<p className="note-ex">위에서 결과를 고르고, 놓친 점 하나를 적어 두세요. 다음에 같은 부분에서 덜 틀릴 수 있습니다.</p></div>
      : <><div className="btns"><button className="btn p" disabled={!answered} onClick={() => patchRec(rec.id, { props: { seen: true } })}>해설 보기</button></div><p className="note-ex">{answered ? '답과 이유를 적었으면 열어 보세요. 한 번 열면 다시 닫히지 않습니다.' : '내 답과 이유를 먼저 적으면 열립니다. 막히면 확실히 아는 것과 추측인 것을 한 줄씩 적어도 됩니다.'}</p></>}
  </div>;
}
