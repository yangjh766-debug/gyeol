// 다시 보기의 화면: 오늘 화면의 다시 보기 카드(한 건씩 떠올려 본 뒤 펴 보고 결과를 고른다)와 기록 창의 추가와 빼기 버튼.
// 계산(대상, 간격, 오늘 볼 것, 하루 한도)은 revisit.ts에 있고, 상태는 기록의 숨은 값 revisit에 적는다.
import { useState } from 'react';
import { fmt, Rec, today } from './model';
import { plainText } from './md';
import { addDays } from './chores';
import { GRADE_NAME, GRADES, Grade, nextGap, revisitable, revisitGrade, revisitOf, RevisitPrefs, revisitQueue, RevisitQueue, revisitStart } from './revisit';
import { isArchived } from './para';
import { stageOf, STAGE_NAME } from './zettel';
import { allRecs, patchRec, S, showToast, useV } from './store';
import { prefsOf } from './prefs';
import { shownIn } from './start';
import { Ico, openRec } from './ui';

export const revisitPrefs = (): RevisitPrefs => prefsOf(S.settings).revisit;
// 오늘 볼 것. 메뉴에서 숨긴 종류는 뺀다. 판과 날짜와 설정이 같으면 다시 세지 않는다
let qAll: Rec[] | null = null, qDay = '', qSet: unknown = null, qNow: RevisitQueue | null = null;
export function revisitState(): RevisitQueue {
  const all = allRecs(), T = today();
  if (all !== qAll || T !== qDay || S.settings !== qSet || !qNow) {
    const hidden = prefsOf(S.settings).hidden, on = new Map<string, boolean>(), shown = (k: string) => { let v = on.get(k); if (v == null) on.set(k, v = shownIn(k, hidden) && !S.kinds.get(k)?.hidden); return v; };
    qAll = all; qDay = T; qSet = S.settings; qNow = revisitQueue(all.filter(r => shown(r.kind)), revisitPrefs(), T);
  }
  return qNow;
}
const label = (r: Rec): string => r.kind === 'note' ? STAGE_NAME[stageOf(r)] : r.kind === 'quiz' ? `하루 한 문제${r.props.status ? `, ${r.props.status}` : ''}` : S.kinds.get(r.kind)?.name || '';
const cut = (s: string, n: number) => s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
const opened = new Set<string>(); // 펴 본 기록(앱을 닫기 전까지)

export function RevisitBody() {
  useV();
  const [, tick] = useState(0), q = revisitState(), T = today(), p = revisitPrefs();
  if (!q.due.length) return <div className="from">{q.seen ? `오늘 ${q.seen}건을 다시 봤습니다. ` : '오늘 다시 볼 기록이 없습니다. '}{q.next ? `다음은 ${fmt(q.next.date)}, ${q.next.n}건입니다.` : ''}{q.later ? ` 하루 한도를 넘은 ${q.later}건은 다음 날로 넘겼습니다.` : ''}</div>;
  const { rec: r, s } = q.due[0], quiz = r.kind === 'quiz', open = opened.has(r.id);
  const grade = (g: Grade) => {
    const n = revisitGrade(r, p, g, T); opened.delete(r.id);
    patchRec(r.id, { props: { revisit: n } }, { undo: true });
    showToast(g === 'stop' ? `${r.title || '기록'}: 다시 보기에서 뺐습니다` : `${GRADE_NAME[g]}: ${fmt(n.due)}에 다시 봅니다`, true);
  };
  const body = quiz ? '' : cut(plainText(r.body || ''), 600);
  return <div className="rvs">
    <div className="rvs-k"><span>{label(r)}</span><span>{q.due.length}건 남음{q.later ? `, 다음 날로 넘긴 기록 ${q.later}건` : ''}</span></div>
    {quiz ? <div className="qtx rvs-q">{r.props.q || r.title}</div> : <b className="rvs-t">{r.title || '제목 없음'}</b>}
    {open ? <div className="rvs-b">{quiz ? <><b>정답</b><div className="qtx">{r.props.ans || '정답이 없습니다.'}</div>{r.props.sol ? <><b>풀이</b><div className="qtx">{r.props.sol}</div></> : null}{r.props.miss ? <p className="note-ex">지난번에 놓친 점: {r.props.miss}</p> : null}</>
      : <div className="qtx">{body || '본문이 없습니다. 기록을 열어 내용을 입력해 보세요.'}</div>}</div>
      : <p className="note-ex">{quiz ? '답을 먼저 떠올려 본 뒤 정답과 해설을 확인해 보세요.' : '어떤 내용이었는지 먼저 떠올려 본 뒤 본문을 확인해 보세요.'}</p>}
    <div className="btns">{open ? GRADES.map(([g, n]) => <button key={g} className={'btn sm' + (g === 'good' ? ' p' : g === 'stop' ? ' q' : '')} onClick={() => grade(g)}>{n}</button>)
      : <button className="btn p" onClick={() => { opened.add(r.id); tick(x => x + 1); }}>{quiz ? '정답과 해설 보기' : '본문 보기'}</button>}
      <button className="btn q" onClick={() => openRec(r.id)}>기록 열기</button></div>
    {open ? <p className="note-ex">기억남을 고르면 {nextGap(s, 'good')}일 뒤, 가물가물은 {nextGap(s, 'hard')}일 뒤, 잊음은 {nextGap(s, 'again')}일 뒤에 다시 봅니다.</p> : null}
  </div>;
}

/* ---------- 기록 창: 다시 보기에 추가하거나 빼기 ---------- */
export function RevisitButton({ rec }: { rec: Rec }) {
  if (!revisitable(rec) || isArchived(rec)) return null;
  const p = revisitPrefs(), s = revisitOf(rec, p), T = today();
  if (s) return <><button className="btn" onClick={() => { patchRec(rec.id, { props: { revisit: { ...(rec.props.revisit && typeof rec.props.revisit === 'object' ? rec.props.revisit : s), off: true } } }, { undo: true }); showToast('다시 보기에서 뺐습니다', true); }}><Ico k="again" />다시 보기에서 제외</button><span className="rvs-due">다음 다시 보기 {s.due <= T ? '오늘' : fmt(s.due)}</span></>;
  return <button className="btn" onClick={() => { patchRec(rec.id, { props: { revisit: revisitStart(rec, T) } }, { undo: true }); showToast(`다시 보기에 추가했습니다. ${fmt(addDays(T, 1))}부터 오늘 화면에 표시됩니다`, true); }}><Ico k="again" />다시 보기에 추가</button>;
}
