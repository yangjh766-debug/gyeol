// 업무 연동의 화면(2026-12-10, 사용자 요청: 업무에 슬랙과 지메일, 구글 드라이브를 연동해서 작업하기).
// 업무 공간 오늘 화면의 「받은 요청」 카드(메일, 슬랙, 카카오톡에서 내가 처리할 것과 답을 기다리는 것을 후보로 읽어 와 고른 것만 업무로 추가),
// 업무와 프로젝트의 기록 창에 있는 「관련 자료」 칸(메일, 슬랙, 카카오톡, 드라이브에서 찾아 고른 것만 링크로 붙임), 설정의 연결 스위치.
// 읽는 일은 맥의 다리가 읽기 도구만 허락한 Claude Code로 하고(도구/클로드다리.mjs의 /inbound), 지시문과 답 검사는 서버와 inbound.ts가 한다. 화면은 버튼과 목록만 그린다.
// 가져온 후보는 기록이 아니다: 이 기기에만 두고(기기 값 inbound), 추가했거나 넘긴 것은 다시 내놓지 않는다(기기 값 inbound-seen). 보내기와 답장은 하지 않는다.
// 샘플 판은 연결을 부르지 않고 samples.ts의 지어낸 후보로 같은 화면을 보여 준다.
import { useState } from 'react';
import { Rec, today } from './model';
import { addRec, patchRec, S, saveSettings, showToast, useV } from './store';
import { prefsOf } from './prefs';
import { addRefs, dropRef, freshItems, IN_DAYS, IN_NAME, inboundPlan, InItem, InSrc, itemLabel, markSeen, refLabel, REFS, refsOf, srcsOf, srcText } from './inbound';
import { sampleFind, sampleInbound } from './samples';
import { recall, remember } from './device';
import { useSync } from './sync';
import { post, useBusy } from './Desk';
import { go, Ico, SAMPLE, Sw } from './ui';
import { settingsJump } from './PullViews';

interface Got { at: number; items: InItem[]; missing: InSrc[]; unread?: InSrc[]; note?: string }
const KIND_NAME: Record<string, string> = { ask: '요청', wait: '회신 대기', file: '자료' };
const openSettings = () => { settingsJump.tab = 'auto'; go('settings'); };
// 켠 출처. 샘플 판은 넷 다 켠 것으로 보여 준다
const srcsNow = (): InSrc[] => SAMPLE ? ['mail', 'slack', 'kakao', 'drive'] : srcsOf(prefsOf(S.settings).connect);
// 받은 요청은 드라이브를 읽지 않는다(파일은 관련 자료 찾기에서만)
export const inboundOn = (): boolean => srcsNow().some(s => s !== 'drive');
const clock = (at: number) => new Date(at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' });
// missing: 연결을 찾지 못한 곳, unread: 읽다가 오류가 난 곳(로그인이 풀린 커넥터)
const missText = (m: InSrc[], u: InSrc[] = []) => (m.length ? ` ${m.map(s => IN_NAME[s]).join(', ')} 연결은 찾지 못해 읽지 않았습니다.` : '') + (u.length ? ` ${u.map(s => IN_NAME[s]).join(', ')} 쪽은 읽는 중 오류가 났습니다. Claude Code에서 /mcp로 다시 로그인해야 할 수 있습니다.` : '');

/* ---------- 오늘 화면의 카드: 받은 요청 ---------- */
// 카드의 머리에 쓸 숫자와 한 줄
export function inboundState(): { list: InItem[]; got: Got | null } {
  const got = recall<Got | null>('inbound', null), seen = recall<string[]>('inbound-seen', []);
  return { got, list: got ? freshItems(got.items || [], seen) : [] };
}
export function InboundBody() {
  useV();
  const sync = useSync(), off = !SAMPLE && sync === 'off', [busy, run] = useBusy('inbound'), [, tick] = useState(0), srcs = srcsNow().filter(s => s !== 'drive'), { list, got } = inboundState();
  const pull = async () => {
    if (SAMPLE) { remember('inbound', { at: Date.now(), items: sampleInbound(today()), missing: [] }); tick(n => n + 1); showToast('예시로 만든 요청을 가져왔습니다. 샘플에서는 메일과 메신저를 읽지 않습니다.'); return; }
    try {
      const j = await post('/api/inbound', { do: 'fetch' });
      if (j.skipped) { showToast(String(j.note || '설정에서 연결을 켜 주세요')); return; }
      remember('inbound', { at: Number(j.at) || Date.now(), items: j.items || [], missing: j.missing || [], unread: j.unread || [] }); tick(n => n + 1);
      const n = freshItems(j.items || [], recall<string[]>('inbound-seen', [])).length;
      showToast((n ? `새로 확인할 것 ${n}건을 가져왔습니다.` : '새로 확인할 것이 없습니다.') + missText(j.missing || [], j.unread || []));
    } catch (e) { showToast(`가져오지 못했습니다. ${(e as Error).message}`); }
  };
  const seen = (ids: string[]) => { remember('inbound-seen', markSeen(recall<string[]>('inbound-seen', []), ids)); tick(n => n + 1); };
  const add = (i: InItem, as: 'task' | 'wait') => { const d = inboundPlan(i, as, today()); addRec(d.kind, { title: d.title, body: d.body, props: d.props, space: d.space }, { undo: true }); seen([i.id]); showToast(as === 'wait' ? `회신 대기에 추가: ${i.title}` : `업무에 추가: ${i.title}`, true); };
  return <>
    <div className="from">{srcText(srcs)}에서 최근 {IN_DAYS}일 동안 받은 요청과 답을 기다리는 것을 읽어 옵니다. 읽기만 하고, 선택한 것만 업무로 추가합니다.{SAMPLE ? ' 샘플에서는 예시로 만든 요청을 보여 줍니다.' : ''}</div>
    {list.map(i => <div key={i.id} className="trow ib-i">
      <div className="o"><b>{i.title}</b><small>{KIND_NAME[i.kind]}, {itemLabel(i)}</small>{i.note ? <small className="ib-n">{i.note}</small> : null}</div>
      <div className="ctl ib-c">
        <button className={'btn sm' + (i.kind === 'ask' ? ' p' : '')} onClick={() => add(i, 'task')}>업무로</button>
        <button className={'btn sm' + (i.kind === 'wait' ? ' p' : '')} onClick={() => add(i, 'wait')}>회신 대기로</button>
        {i.link ? <a className="btn sm q" href={i.link} target="_blank" rel="noopener">열기</a> : null}
        <button className="btn sm q" aria-label={`${i.title} 건너뛰기`} onClick={() => seen([i.id])}>건너뛰기</button>
      </div></div>)}
    <div className="btns"><button className={'btn' + (list.length ? '' : ' p')} disabled={busy || off} onClick={() => run(pull)}>{busy ? '읽는 중' : got ? '다시 가져오기' : '가져오기'}</button>
      {list.length > 1 ? <button className="btn q" onClick={() => seen(list.map(i => i.id))}>모두 건너뛰기</button> : null}</div>
    <div className="note-ex" role="status">{off ? '맥에서 결 앱을 켜면 가져올 수 있습니다.' : busy ? '메일과 메시지를 읽고 있습니다. 1분쯤 걸립니다.' : got ? `마지막으로 가져온 때는 ${clock(got.at)}입니다.${missText(got.missing || [], got.unread || [])}` : '아직 가져온 적이 없습니다.'}</div>
  </>;
}

/* ---------- 기록 창: 관련 자료(업무와 프로젝트) ---------- */
export function RefsBox({ rec }: { rec: Rec }) {
  useV();
  const sync = useSync(), off = !SAMPLE && sync === 'off', srcs = srcsNow(), refs = refsOf(rec.props[REFS]), [busy, run] = useBusy('inbound-find-' + rec.id);
  const [found, setFound] = useState<InItem[] | null>(null), [pick, setPick] = useState<Set<string>>(new Set()), [note, setNote] = useState('');
  if (!['wtask', 'wproject'].includes(rec.kind) || (!srcs.length && !refs.length)) return null;
  const have = new Set(refs.map(r => r.id)), list = (found || []).filter(i => !have.has(i.id));
  const find = async () => {
    setNote('');
    if (SAMPLE) { const l = sampleFind(rec.title, today()); setFound(l); setPick(new Set(l.map(i => i.id))); setNote('예시로 만든 결과입니다. 샘플에서는 메일과 드라이브를 읽지 않습니다.'); return; }
    try {
      const j = await post('/api/inbound', { do: 'find', id: rec.id });
      if (j.skipped) { setNote(String(j.note || '')); return; }
      const l: InItem[] = j.items || []; setFound(l); setPick(new Set(l.filter(i => !have.has(i.id)).map(i => i.id)));
      setNote((l.length ? `${l.length}건을 찾았습니다.` : '관련된 것을 찾지 못했습니다.') + missText(j.missing || [], j.unread || []));
    } catch (e) { setNote(`찾지 못했습니다. ${(e as Error).message}`); }
  };
  const attach = () => { const { refs: next, added } = addRefs(rec.props[REFS], list.filter(i => pick.has(i.id))); if (!added) return; patchRec(rec.id, { props: { [REFS]: next } }, { undo: true }); setFound(null); setPick(new Set()); setNote(''); showToast(`관련 자료 ${added}건을 추가했습니다`, true); };
  const drop = (id: string) => { patchRec(rec.id, { props: { [REFS]: dropRef(rec.props[REFS], id) } }, { undo: true }); showToast('관련 자료에서 삭제했습니다', true); };
  const toggle = (id: string) => { const n = new Set(pick); if (n.has(id)) n.delete(id); else n.add(id); setPick(n); };
  return <div className="quiz-q rbox ibox"><div className="sec-t">관련 자료</div>
    {refs.map(r => <div key={r.id} className="trow ib-i"><div className="o"><b>{r.t}</b><small>{refLabel(r)}</small></div>
      <div className="ctl ib-c">{r.l ? <a className="btn sm" href={r.l} target="_blank" rel="noopener">열기</a> : null}<button className="btn sm q" aria-label={`${r.t} 삭제`} onClick={() => drop(r.id)}><Ico k="x" /></button></div></div>)}
    {list.length ? <><div className="note-ex">추가할 항목을 선택합니다.</div>
      {list.map(i => <label key={i.id} className="trow ib-i ib-p"><input type="checkbox" checked={pick.has(i.id)} onChange={() => toggle(i.id)} />
        <div className="o"><b>{i.title}</b><small>{itemLabel(i)}</small>{i.note ? <small className="ib-n">{i.note}</small> : null}</div>
        {i.link ? <a className="btn sm q" href={i.link} target="_blank" rel="noopener" onClick={e => e.stopPropagation()}>열기</a> : null}</label>)}
      <div className="btns"><button className="btn sm p" disabled={!list.some(i => pick.has(i.id))} onClick={attach}>선택한 항목 추가</button><button className="btn sm q" onClick={() => { setFound(null); setNote(''); }}>닫기</button></div></> : null}
    {srcs.length ? <div className="btns"><button className="btn sm" disabled={busy || off || !rec.title.trim()} onClick={() => run(find)}>{busy ? '찾는 중' : `${srcText(srcs)}에서 찾기`}</button></div>
      : <div className="note-ex">연결이 모두 꺼져 있어 새로 찾을 수 없습니다. <button className="pl-lk" onClick={openSettings}>설정의 자동화에서 켜기</button></div>}
    {note || busy || off ? <div className="note-ex" role="status">{off ? '맥에서 결 앱을 켜면 찾을 수 있습니다.' : busy ? '제목과 프로젝트 이름으로 찾고 있습니다. 1분쯤 걸립니다.' : note}</div> : null}
  </div>;
}

/* ---------- 설정의 자동화: 업무 연동 스위치 ---------- */
export function InboundSettings() {
  useV();
  const p = prefsOf(S.settings), c = p.connect, set = (k: 'workMail' | 'slack' | 'kakao' | 'drive', v: boolean) => saveSettings({ connect: { ...c, [k]: v } });
  return <section><h2>업무 연동</h2><p>업무 공간의 오늘 화면에 있는 「받은 요청」과 업무, 프로젝트 기록 창의 「관련 자료」에서 사용합니다. 버튼을 누를 때만 읽고, 클로드는 읽기만 합니다. 메일이나 메시지를 보내거나 수정하지 않으며, 선택한 것만 기록에 추가합니다. 일기 초안이 참고하는 「달력과 메일」의 받은 메일과는 따로 켭니다.</p>
    <div className="trow"><div className="o"><b>받은 메일</b><small>지메일의 제목, 보낸 사람, 미리보기 글만 읽습니다. 본문 전체는 열지 않습니다</small></div><div className="ctl"><Sw on={c.workMail} label="업무 연동에 받은 메일 사용" onChange={v => set('workMail', v)} /></div></div>
    <div className="trow"><div className="o"><b>슬랙</b><small>나를 멘션한 메시지와 개인 메시지를 찾아 읽습니다. claude.ai 설정에서 슬랙 커넥터를 연결해야 합니다</small></div><div className="ctl"><Sw on={c.slack} label="슬랙 사용" onChange={v => set('slack', v)} /></div></div>
    <div className="trow"><div className="o"><b>카카오톡</b><small>이 맥의 Claude Code에 카카오톡 읽기 도구가 있을 때만 사용할 수 있습니다. 업무와 관련된 메시지만 후보로 올립니다</small></div><div className="ctl"><Sw on={c.kakao} label="카카오톡 사용" onChange={v => set('kakao', v)} /></div></div>
    <div className="trow"><div className="o"><b>구글 드라이브</b><small>관련 자료를 찾을 때 파일의 제목, 수정한 날짜, 주소만 읽습니다. 파일 내용은 열지 않습니다</small></div><div className="ctl"><Sw on={c.drive} label="구글 드라이브 사용" onChange={v => set('drive', v)} /></div></div>
    {c.workMail || c.slack || c.kakao || c.drive ? <p className="note-ex">연결되어 있지 않은 곳은 읽지 않고, 그 사실을 알려 줍니다.</p> : null}</section>;
}
