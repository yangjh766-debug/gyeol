// 관계 채우기의 화면: 기록 창의 관계 제안 칸, 결재함의 관계 제안 카드, 사람과 장소와 온톨로지 화면의 "관계 제안 N건"(몰아 보기).
// 계산은 relfill.ts에 있고 아는 이름은 store.ts의 sugCtx가 판마다 한 번 만든다. 승인과 거절은 실행 취소 한 번으로 되돌린다.
import { useMemo, useState } from 'react';
import { fmt, Rec } from './model';
import { addRec, allRecs, batchEdit, patchRec, S, showToast, sugCtx, sugInbox, useV } from './store';
import { already, OpenSug, openSugs, allSugs, Sug, SUG_LABEL, sugApply, sugKey, sugKindOk, sugPlan, sugReject, sugText, storedSugs, withClaudeSugs } from './relfill';
import { authHeaders, syncNow, useSync } from './sync';
import { useBusy } from './Desk';
import { Ico, openDrill, openRec, SAMPLE } from './ui';

const titleOf = (id: string) => { const r = S.recs.get(id); return r && !r.deleted ? r.title || '제목 없음' : undefined; };
// 제안 하나를 넣는다. 묶어서 승인할 때 같은 기록의 앞 제안이 칸을 채웠을 수 있어, 지금 기록으로 넣을 곳을 다시 정한다(관계 색인은 다시 만들지 않는다)
function applyOne(id: string, s: OpenSug): boolean {
  const rec = S.recs.get(id); if (!rec || rec.deleted) return false;
  const ctx = sugCtx(), alias = ctx.alias || {};
  if (s.t !== 'todo' && already(rec, s, s.ownerId, null, alias)) { if (storedSugs(rec).some(x => sugKey(x) === sugKey(s))) patchRec(id, { props: { sug: storedSugs(rec).filter(x => sugKey(x) !== sugKey(s)) } }); return false; }
  const plan = sugPlan(rec, s, S.kinds.get(rec.kind), s.ownerId); if (!plan) return false;
  const a = sugApply(rec, { ...s, plan }); let props = a.props;
  if (a.make) { const r = addRec(a.make.kind, { title: a.make.title, props: a.make.props }, { undo: false }); if (a.link === 'refs') props = { ...props, refs: [...new Set([...(Array.isArray(rec.props.refs) ? rec.props.refs : []), r.id])] }; }
  patchRec(id, { props }); return true;
}
export function approveSugs(list: { id: string; s: OpenSug }[]) {
  let n = 0; batchEdit(() => { for (const x of list) if (applyOne(x.id, x.s)) n++; });
  showToast(n ? (list.length === 1 ? `제안을 승인했습니다: ${sugText(list[0].s, titleOf)}` : `관계 제안 ${n}건을 승인했습니다`) : '이미 추가되어 변경된 내용이 없습니다', n > 0);
}
export function rejectSug(id: string, s: Sug) {
  const rec = S.recs.get(id); if (!rec) return;
  batchEdit(() => patchRec(id, { props: sugReject(rec, s) }));
  showToast(`${s.name} 제안을 거절했습니다. 이 기록에서는 다시 제안하지 않습니다`, true);
}

function SugRow({ id, s, compact }: { id: string; s: OpenSug; compact?: boolean }) {
  return <div className="sug-r">
    <span className="sug-k" data-t={s.t}>{SUG_LABEL[s.t]}</span>
    <span className="sug-x"><b>{sugText(s, titleOf)}</b>{s.by === 'claude' || s.quote ? <small>{[s.by === 'claude' ? '클로드가 찾음' : '', s.quote ? `근거: ${s.quote}` : ''].filter(Boolean).join(', ')}</small> : null}</span>
    <span className="sug-b"><button className="btn sm p" aria-label={`승인: ${sugText(s, titleOf)}`} onClick={() => approveSugs([{ id, s }])}>승인</button><button className={'btn sm' + (compact ? ' q' : '')} aria-label={`거절: ${sugText(s, titleOf)}`} onClick={() => rejectSug(id, s)}>거절</button></span>
  </div>;
}

/* ---------- 기록 창: 관계 제안 ---------- */
// 본문에서 찾은 아는 이름은 바로 보인다(규칙). 클로드 버튼은 처음 보는 사람, 장소, 약속을 찾아 제안에 더한다(누를 때만, 결 앱이 켜져 있을 때만)
export function SugBox({ rec, before }: { rec: Rec; before: () => void }) {
  const v = useV(), sync = useSync(), off = SAMPLE || sync === 'off', [busy, run] = useBusy('relate:' + rec.id), kind = S.kinds.get(rec.kind), ok = sugKindOk(kind);
  const list = useMemo(() => ok ? openSugs(rec, sugCtx()) : [], [v, rec, ok]);
  if (!ok || (!list.length && off)) return null;
  const find = () => { before(); run(async () => {
    // 방금 쓴 글이 서버에 가 있어야 한다. 아직이면 서버가 기다리라고 답하므로 동기화한 뒤 다시 보낸다(회의 정리와 같다)
    for (let i = 0; i < 6; i++) {
      await syncNow();
      const r = await fetch('/api/relate', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: rec.id, updatedAt: S.recs.get(rec.id)?.updatedAt || 0 }) }), j = await r.json().catch(() => ({}));
      if (r.status === 409 || r.status === 404) { await new Promise(res => setTimeout(res, 800)); continue; }
      if (!r.ok) throw new Error(j.error || String(r.status));
      const cur = S.recs.get(rec.id); if (!cur) return;
      const next = withClaudeSugs(cur, Array.isArray(j.sugs) ? j.sugs : []), added = next.length - storedSugs(cur).length;
      if (added) patchRec(rec.id, { props: { sug: next } });
      showToast(added ? `클로드가 새 제안 ${added}건을 찾았습니다. 승인해야 기록에 반영됩니다` : `클로드가 새로 찾은 사람, 장소, 약속이 없습니다${j.dropped ? `. 본문에서 확인되지 않은 답 ${j.dropped}건은 제외했습니다` : ''}`);
      return;
    }
    throw new Error('기록을 서버에 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }); };
  return <div className="sh-sec sugb">
    <div className="sug-h"><b>관계 제안</b><span>{list.length ? `${list.length}건` : '없음'}</span>
      {list.length > 1 ? <button className="btn sm" onClick={() => approveSugs(list.map(s => ({ id: rec.id, s })))}>모두 승인</button> : null}
      {!off ? <button className="btn sm" disabled={busy} onClick={find}><Ico k="search" />{busy ? '클로드가 본문을 읽는 중' : '클로드로 새 이름과 약속 찾기'}</button> : null}</div>
    {list.map(s => <SugRow key={sugKey(s)} id={rec.id} s={s} />)}
    {!list.length ? <p className="note-ex">본문에 나온 아는 이름은 모두 해당 기록의 칸이나 관계에 추가되어 있습니다. 처음 보는 사람, 장소, 날짜가 있는 약속은 클로드로 찾을 수 있습니다.</p> : null}
    {busy ? <p className="note-ex">클로드가 이 기록의 제목과 본문만 읽고 있습니다. 30초 정도 걸립니다.</p> : null}
  </div>;
}

/* ---------- 결재함: 저장할 때 계산했거나 클로드가 찾은 제안 ---------- */
function SugCard({ rec, sugs }: { rec: Rec; sugs: OpenSug[] }) {
  return <div className="inbox sugc">
    <button className="askrow" onClick={() => openRec(rec.id)}><b>{rec.title || '제목 없음'}</b><span className="st" data-s="확인 필요">관계 제안 {sugs.length}건</span><small>{[S.kinds.get(rec.kind)?.name, typeof rec.props.date === 'string' && rec.props.date ? fmt(rec.props.date) : ''].filter(Boolean).join(', ')}</small></button>
    {sugs.map(s => <SugRow key={sugKey(s)} id={rec.id} s={s} compact />)}
    {sugs.length > 1 ? <div className="btns"><button className="btn sm" onClick={() => approveSugs(sugs.map(s => ({ id: rec.id, s })))}>모두 승인</button></div> : null}
  </div>;
}
export const sugInboxCount = (): number => sugInbox().length;
export function SugInbox({ max }: { max: number }) {
  useV(); const list = sugInbox();
  return <>{list.slice(0, max).map(x => <SugCard key={x.rec.id} rec={x.rec} sugs={x.sugs} />)}</>;
}

/* ---------- 몰아 보기: 사람과 장소, 온톨로지 화면 ---------- */
// 지금 본문으로 계산한 모든 제안. 펴면 기록별로 보이고, 한꺼번에 승인하거나 하나씩 고른다(한 번에 그리는 기록은 30건까지)
const BULK_SHOW = 30;
export function SugBulk() {
  const v = useV(), [open, setOpen] = useState(false), [more, setMore] = useState(false);
  const list = useMemo(() => allSugs(allRecs(), sugCtx()), [v]), n = list.reduce((s, x) => s + x.sugs.length, 0);
  if (!n) return null;
  const all = list.flatMap(x => x.sugs.map(s => ({ id: x.rec.id, s }))), shown = more ? list : list.slice(0, BULK_SHOW);
  return <div className="sugbulk">
    <div className="sug-h"><b>관계 제안 {n}건</b><span>본문에 아는 이름이 나온 <button className="dk sug-n" aria-label={`관계 제안이 있는 기록 ${list.length}건, 목록 보기`} onClick={e => openDrill({ title: '관계 제안이 있는 기록', ids: list.map(x => x.rec.id), group: 'kind' }, e)}>기록 {list.length}건</button></span>
      <button className="btn sm" aria-expanded={open} onClick={() => setOpen(!open)}><Ico k={open ? 'up' : 'down'} />{open ? '접기' : '보기'}</button>
      <button className="btn sm p" onClick={() => approveSugs(all)}>모두 승인</button></div>
    {open ? <div className="sugl">{shown.map(x => <div key={x.rec.id} className="pgrp">
      <div className="pgh"><button className="lk sug-rec" onClick={() => openRec(x.rec.id)}><b>{x.rec.title || '제목 없음'}</b><span>{[S.kinds.get(x.rec.kind)?.name, typeof x.rec.props.date === 'string' && x.rec.props.date ? fmt(x.rec.props.date) : ''].filter(Boolean).join(', ')}</span></button></div>
      {x.sugs.map(s => <SugRow key={sugKey(s)} id={x.rec.id} s={s} compact />)}</div>)}
      {list.length > BULK_SHOW && !more ? <button className="btn sm" onClick={() => setMore(true)}>나머지 기록 {list.length - BULK_SHOW}건 보기</button> : null}</div> : null}
  </div>;
}
