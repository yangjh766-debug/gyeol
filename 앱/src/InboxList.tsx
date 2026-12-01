// 수신함의 화면: 빠른 입력이 종류를 확신하지 못한 글을 한 건씩 일기, 할 일, 메모, 가계부로 보내거나 삭제한다.
// 오늘 화면의 카드와 수신함 종류의 "분류" 보기가 함께 쓴다. 판단 기준과 보낼 때 채울 값은 inbox.ts에 있고, 옮기는 일은 store.ts의 sendFromInbox(move.ts의 옮기기)가 한다.
// 서버가 켜져 있으면 클로드에게 분류를 맡겨 제안을 받는다. 제안은 보여 주기만 하고, 사용자가 승인을 눌러야 옮긴다.
import { useSyncExternalStore } from 'react';
import { fmt, josa, Rec } from './model';
import { inboxHint, inboxText, SEND_TO, SortPick } from './inbox';
import { delRec, recsOf, S, sendFromInbox, showToast, useV } from './store';
import { prefsOf } from './prefs';
import { shownIn } from './start';
import { useSync } from './sync';
import { post, useBusy } from './Desk';
import { Empty, go, Ico, openRec, SAMPLE, setUI } from './ui';
import { Select } from './inputs';
import { InboxPara } from './ParaViews';

export const inboxOn = () => shownIn('inbox', prefsOf(S.settings).hidden) && !S.kinds.get('inbox')?.hidden;
export const trayList = (): Rec[] => inboxOn() ? [...recsOf('inbox')].sort((a, b) => b.createdAt - a.createdAt) : [];
// 보낼 수 있는 종류: 메뉴에 켜 둔 것만
const targets = () => { const hidden = prefsOf(S.settings).hidden; return SEND_TO.map(id => S.kinds.get(id)).filter(k => !!k && !k.hidden && shownIn(k.id, hidden)) as { id: string; name: string }[]; };

// 클로드의 분류 제안: 화면에만 두고 기록에는 적지 않는다(승인하면 옮기고 지운다)
let picks = new Map<string, SortPick>(), pv = 0; const psubs = new Set<() => void>();
const setPicks = (m: Map<string, SortPick>) => { picks = m; pv++; psubs.forEach(f => f()); };
const usePicks = () => { useSyncExternalStore(f => { psubs.add(f); return () => { psubs.delete(f); }; }, () => pv); return picks; };
// 기록에 붙어 온 제안: 손글씨 사진에서 읽어 수신함에 넣은 글에는 클로드가 보낼 곳을 함께 적어 둔다(숨은 값 pick). 방금 받은 제안이 있으면 그것이 먼저다
const pickOf = (r: Rec, m: Map<string, SortPick>): SortPick | undefined => m.get(r.id) || (r.props.pick && typeof r.props.pick.kind === 'string' ? { id: r.id, kind: r.props.pick.kind, why: String(r.props.pick.why || '') } : undefined);

function send(r: Rec, kindId: string, extra: Record<string, any> = {}) {
  const k = S.kinds.get(kindId); if (!k || !sendFromInbox(r.id, kindId, extra)) return;
  if (picks.has(r.id)) { const m = new Map(picks); m.delete(r.id); setPicks(m); }
  showToast(`${josa(k.name, '으로')} 옮겼습니다${extra.para ? `. PARA: ${extra.para}${extra.paraIn ? `, ${extra.paraIn}` : ''}` : ''}`, true);
}
function Item({ r, kinds }: { r: Rec; kinds: { id: string; name: string }[] }) {
  const pick = pickOf(r, usePicks()), pk = pick ? kinds.find(k => k.id === pick.kind) : undefined, hint = inboxHint(inboxText(r));
  // 규칙이 짐작한 종류를 맨 앞에 둔다
  const order = hint ? [...kinds.filter(k => k.id === hint), ...kinds.filter(k => k.id !== hint)] : kinds, quick = order.slice(0, 4), rest = order.slice(4);
  return <div className="tray-i" data-id={r.id}>
    <button className="o" onClick={() => openRec(r.id)}><b>{r.title || '제목 없음'}</b><small>{r.props.date ? fmt(r.props.date) : ''}</small></button>
    {pk ? <div className="tray-s"><span><b>클로드 제안: {pk.name}</b>{pick!.why ? ` ${pick!.why}` : ''}</span><button className="btn sm p" onClick={() => send(r, pk.id)}>승인</button></div> : null}
    <div className="tray-a">{quick.map((k, i) => <button key={k.id} className={'tool' + (hint && i === 0 ? ' on' : '')} aria-label={`${r.title}: ${josa(k.name, '으로')} 이동`} onClick={() => send(r, k.id)}>{josa(k.name, '으로')}</button>)}
      {kinds.some(k => k.id === 'note') ? <InboxPara r={r} onSend={extra => send(r, 'note', extra)} /> : null}
      {rest.length ? <Select cls="tool" value="" hint="다른 종류 선택" label="다른 종류로 이동" options={rest.map(k => [k.id, k.name] as [string, string])} onChange={v => { if (v) send(r, v); }} /> : null}
      <button className="tool del" aria-label={`${r.title} 삭제`} onClick={() => { delRec(r.id); showToast(`${josa(r.title || '글', '을')} 삭제했습니다`, true); }}><Ico k="trash" /></button></div>
  </div>;
}
// limit: 오늘 화면의 카드에서는 몇 건만 보여 주고 나머지는 수신함으로 간다
export function TrayBody({ limit }: { limit?: number }) {
  useV();
  const sync = useSync(), off = SAMPLE || sync === 'off', list = trayList(), kinds = targets(), all = usePicks(), [sorting, run] = useBusy('inbox-sort');
  const live = list.filter(r => { const p = pickOf(r, all); return !!p && kinds.some(k => k.id === p.kind); });
  const ask = () => run(async () => { const j = await post('/api/inbox/sort', {}); const m = new Map<string, SortPick>(); for (const x of (j.picks || []) as SortPick[]) m.set(x.id, x); setPicks(m); showToast(m.size ? `클로드가 ${m.size}건의 분류를 제안했습니다. 확인하고 승인해 주세요.` : '클로드가 종류를 정하지 못했습니다. 직접 골라 주세요.'); });
  if (!list.length) return <Empty title="수신함이 비어 있습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>빠른 입력에 적은 글 중 종류를 알 수 없는 글이 여기에 모입니다. 여기서 일기, 할 일, 메모로 옮길 수 있습니다.</Empty>;
  return <div className="tray">
    {(limit ? list.slice(0, limit) : list).map(r => <Item key={r.id} r={r} kinds={kinds} />)}
    {limit && list.length > limit ? <button className="radd" onClick={() => go('k/inbox')}>수신함 {list.length}건 모두 보기</button> : null}
    <div className="btns tray-f">
      {live.length > 1 ? <button className="btn sm p" onClick={() => { const n = live.length; for (const r of live) { const k = pickOf(r, all)!.kind; sendFromInbox(r.id, k); } setPicks(new Map()); showToast(`제안 ${n}건을 승인하고 옮겼습니다`); }}>제안 {live.length}건 모두 승인</button> : null}
      {off ? (limit ? null : <span className="note-ex">{SAMPLE ? '샘플에서는 클로드에게 분류를 맡길 수 없습니다. 맥에서 실행한 앱에서는 클로드가 분류를 제안하고, 승인한 글만 옮깁니다.' : '서버가 켜져 있으면 클로드에게 분류를 맡길 수 있습니다.'}</span>)
        : <button className="btn sm" disabled={sorting} onClick={ask}>{sorting ? '클로드가 읽는 중' : '클로드에게 분류 맡기기'}</button>}
      {off || limit ? null : <span className="note-ex">클로드는 제안만 합니다. 승인한 글만 옮깁니다.</span>}</div>
  </div>;
}
