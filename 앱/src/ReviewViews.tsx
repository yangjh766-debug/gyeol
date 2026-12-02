// 확인할 지출(2026-12-01 밤, 사용자 요청: 자동으로 들어온 지출을 수신함처럼 모아 처리하기. GTD의 수집과 처리).
// 카드 문자로 들어온 지출 가운데 앱이 분류를 짐작한 것은 「확인 전」이다(숨은 값 catq에 짐작한 분류. model.ts의 toReview).
// 지출은 가계부에 그대로 두고(수신함 종류로 옮기지 않는다) 이 목록에서 분류를 고르거나 확인을 누르면 목록에서 빠진다.
// 한 번 확인한 가맹점은 다음부터 가맹점 기억(cardfile.ts의 shopMemo)이 따르므로 다시 묻지 않는다. 오늘 화면의 카드와 가계부 화면이 함께 쓴다.
import { useState } from 'react';
import { CATQ, CATS, fmt, Rec, toReview, won } from './model';
import { patchMany, recsOf, S, showToast, useV } from './store';
import { Select } from './inputs';
import { openRec } from './ui';

export const reviewList = (): Rec[] => recsOf('money').filter(toReview).sort((a, b) => String(b.props.date || '').localeCompare(String(a.props.date || '')) || b.createdAt - a.createdAt);
export const reviewCount = (): number => recsOf('money').filter(toReview).length;

export function SpendReview({ limit = 5, start = true }: { limit?: number; start?: boolean }) {
  useV();
  const list = reviewList(), [open, setOpen] = useState(start), [all, setAll] = useState(false), cats: string[] = S.kinds.get('money')?.props.find(p => p.key === 'cat')?.options || CATS;
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, limit), done = (r: Rec, cat?: string) => patchMany([{ id: r.id, props: { ...(cat ? { cat } : {}), [CATQ]: false } }]);
  return <div className="rvw">
    <div className="rvw-h"><button className="dk" aria-expanded={open} onClick={() => setOpen(!open)}>확인할 지출 {list.length}건</button><span>자동으로 가져온 지출 중 앱이 분류를 추정한 내역입니다. 분류를 선택하거나 확인을 누르면 목록에서 사라지고, 같은 가맹점의 지출은 다음부터 해당 분류를 따릅니다.</span>
      {open ? <button className="btn sm q" onClick={() => { const n = patchMany(list.map(r => ({ id: r.id, props: { [CATQ]: false } }))); showToast(`${n}건을 현재 분류대로 확인했습니다.`, true); }}>모두 확인</button> : null}</div>
    {open ? <>{shown.map(r => <div key={r.id} className="rvw-r">
      <button className="rvw-t" onClick={() => openRec(r.id)} aria-label={`${r.title} 열기`}><b>{r.title}</b><small>{r.props.date ? fmt(r.props.date) : ''}{r.props.sms ? ', 문자' : r.props.imp ? ', 카드 내역' : ''}</small></button>
      <span className="rvw-a">{won(Number(r.props.amount) || 0)}</span>
      <Select cls="tool" label={`${r.title} 분류`} value={r.props.cat || '기타'} options={[...new Set([...cats, r.props.cat || '기타'])].map(c => [c, c] as [string, string])} onChange={v => { if (v) done(r, v); }} />
      <button className="btn sm" onClick={() => done(r)}>확인</button></div>)}
      {list.length > shown.length ? <button className="btn sm q" onClick={() => setAll(true)}>나머지 {list.length - shown.length}건 보기</button> : null}</> : null}
  </div>;
}
