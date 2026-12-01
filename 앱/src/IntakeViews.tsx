// 자료를 넣으면 클로드가 읽고 정리해 맞는 곳에 넣는 흐름의 화면: 기록 창의 회의 정리 칸, 빠른 입력 창과 수신함 화면의 손글씨 사진 올리기.
// 계산(지시문, 답 검사, 넣을 곳 정하기)은 intake.ts에 있고 넣는 일은 서버가 한다. 여기서는 보여 주고 누르는 일만 한다. 말로 만드는 규칙의 화면은 설정(SettingsPage.tsx)에 있다.
import { useEffect, useRef, useState } from 'react';
import { fmt, isDone, Rec } from './model';
import { fromMeeting, HAND_BATCH, HAND_MAX, TODO_KINDS } from './intake';
import { isTiroUrl, TIRO_ONLY } from './transcript';
import { plainText } from './md';
import { addPhoto, allRecs, patchRec, recsOf, S, showToast } from './store';
import { authHeaders, syncNow, uploadBlob, useSync } from './sync';
import { Ck, Ico, isComposing, openRec, SAMPLE, Seg, setUI, vt } from './ui';
import { recall, remember } from './device';
import { post, said, useBusy } from './Desk';

/* ---------- 기록 창: 회의 정리 ---------- */
// 빠른 입력에서 "회의: tiro 링크"로 만든 회의록. 기록 창이 열리면 가져오기를 바로 시작한다
let soon: string | null = null;
export const importSoon = (id: string) => { soon = id; };
// 회의록을 열면 이 회의에서 나온 할 일이 보이고, 버튼을 누르면 클로드가 본문을 읽어 결정과 할 일과 다음에 다시 볼 것을 정리한다
export function MeetingBox({ rec, before }: { rec: Rec; before: () => void }) {
  const sync = useSync(), [busy, run] = useBusy('meeting:' + rec.id), off = SAMPLE || sync === 'off';
  const made = fromMeeting(allRecs(), rec.id), todos = made.filter(r => TODO_KINDS.includes(r.kind)), decs = made.filter(r => r.kind === 'wdecision'), left = todos.filter(t => !isDone(S.kinds.get(t.kind), t)).length;
  const tidy = () => { before(); run(async () => {
    // 방금 쓴 글이 서버에 가 있어야 한다. 아직이면 서버가 기다리라고 답하므로 동기화한 뒤 다시 보낸다
    for (let i = 0; i < 6; i++) {
      await syncNow();
      const r = await fetch('/api/meeting', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: rec.id, updatedAt: S.recs.get(rec.id)?.updatedAt || 0 }) }), j = await r.json().catch(() => ({}));
      if (r.status === 409) { await new Promise(res => setTimeout(res, 800)); continue; }
      if (!r.ok) throw new Error(j.error || String(r.status));
      said(j); return;
    }
    throw new Error('회의록을 서버에 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }); };
  // 링크에서 가져오기: 서버가 tiro 공유 링크를 받아 녹취를 회의록의 숨은 값에 두고, 클로드가 정리해 본문과 할 일과 결정 기록을 채운다
  const link = useRef<HTMLInputElement>(null), [pulling, pull] = useBusy('meeting-link:' + rec.id);
  const fetchLink = (raw?: string) => { const url = (raw ?? link.current?.value ?? '').trim(); if (!url) { link.current?.focus(); return; } if (!isTiroUrl(url)) { showToast(TIRO_ONLY); return; } before(); pull(async () => {
    if (url !== rec.props.link) patchRec(rec.id, { props: { link: url } });
    for (let i = 0; i < 6; i++) {
      await syncNow();
      const r = await fetch('/api/meeting/link', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ id: rec.id, url, updatedAt: S.recs.get(rec.id)?.updatedAt || 0 }) }), j = await r.json().catch(() => ({}));
      if (r.status === 409 || r.status === 404) { await new Promise(res => setTimeout(res, 800)); continue; } // 방금 만든 회의록이 아직 서버에 없으면 동기화한 뒤 다시 보낸다
      if (!r.ok) throw new Error(j.error || String(r.status));
      said(j); return;
    }
    throw new Error('회의록을 서버에 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }); };
  // 빠른 입력에서 "회의: 링크"로 만들었으면 창이 열리자마자 가져오기를 시작한다
  useEffect(() => { if (soon === rec.id && rec.props.link && !off) { soon = null; fetchLink(rec.props.link); } }, [rec.id]);
  const toggle = (t: Rec) => { const o = S.kinds.get(t.kind)?.props.find(p => p.key === 'status')?.options || [], done = isDone(S.kinds.get(t.kind), t); if (o.length) vt(() => patchRec(t.id, { props: { status: done ? o[0] : o[o.length - 1] } }, { undo: true })); };
  return <div className="quiz-q rbox mbox">
    <div className="sec-t">{todos.length ? `이 회의에서 나온 할 일 ${todos.length}건${left ? `, 남은 일 ${left}건` : ', 모두 완료'}` : '회의 정리'}</div>
    {todos.length ? <div>{todos.map(t => { const done = isDone(S.kinds.get(t.kind), t); return <div key={t.id} className={'trow' + (done ? ' done' : '')}><Ck on={done} label={`${t.title} ${done ? '완료 취소' : '완료 표시'}`} onToggle={() => toggle(t)} />
      <button className="o" onClick={() => { before(); openRec(t.id); }}><b>{t.title}</b><small>{[t.props.who ? `담당 ${t.props.who}` : '담당 미정', t.props.date ? `${fmt(t.props.date)}까지` : '기한 미정', S.kinds.get(t.kind)?.name].filter(Boolean).join(', ')}</small></button></div>; })}</div> : null}
    {decs.length ? <p className="note-ex">결정 {decs.length}건은 결정 기록에 추가했습니다. 아래의 이 기록을 연결한 기록에서 열 수 있습니다.</p> : null}
    <p className="note-ex">{todos.length || rec.props.tidied ? '회의록을 수정한 뒤 다시 정리해도 이미 추가한 할 일은 중복으로 만들지 않고, 담당자와 기한만 채웁니다.' : '클로드가 본문을 읽고 결정, 할 일, 다음에 다시 볼 것을 정리합니다. 할 일은 담당자와 기한을 채워 할 일에 추가하고, 본문에 없는 담당자와 기한은 비워 둔 뒤 결재함에서 확인을 요청합니다.'}</p>
    <div className="btns"><button className="btn p" disabled={busy || off} onClick={tidy}><Ico k="todo" />{busy ? '클로드가 회의록을 읽는 중' : '회의 정리'}</button></div>
    <div className="form mlink"><input ref={link} type="url" key={rec.props.link || ''} defaultValue={rec.props.link || ''} placeholder="tiro 공유 링크(https://tiro.ooo/...)" aria-label="회의 녹취 링크" disabled={pulling || off} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') fetchLink(); }} />
      <button className="btn" disabled={pulling || off} onClick={() => fetchLink()}>{pulling ? '녹취를 가져와 정리 중' : '링크에서 가져오기'}</button></div>
    {pulling ? <p className="note-ex">tiro에서 녹취를 가져와 클로드가 읽고 있습니다. 녹취가 길면 2분 정도 걸립니다. 창을 닫아도 계속 진행됩니다.</p> : <p className="note-ex">회의 녹취 서비스 tiro의 공유 링크를 붙여 넣으면 녹취를 가져와 요약, 주제별 논의, 결정, 할 일, 다음에 다시 볼 것을 본문에 정리합니다. 녹취 원문은 아래의 녹취 원문 보기에서 확인할 수 있습니다.</p>}
    {rec.props.script ? <details className="md mscript"><summary>녹취 원문 보기{rec.props.scriptAt ? `, ${fmt(new Date(rec.props.scriptAt).toISOString().slice(0, 10))}에 가져옴` : ''}</summary><div className="qtx">{String(rec.props.script)}</div></details> : null}
    {off ? <p className="note-ex">{SAMPLE ? '샘플에서는 회의 정리와 링크에서 가져오기를 쓸 수 없습니다. 맥에서 앱을 실행하면 클로드가 회의록을 읽고 할 일과 결정 사항을 정리합니다.' : '서버가 켜져 있을 때 쓸 수 있습니다.'}</p> : null}
    {busy ? <p className="note-ex">클로드가 회의록을 읽고 있습니다. 1분 정도 걸립니다. 창을 닫아도 계속됩니다.</p> : null}
  </div>;
}

/* ---------- 손글씨 사진 올리기: 빠른 입력 창과 수신함 화면에서 연다(종류에 묶이지 않는다) ---------- */
// 요리의 사진 등록과 같은 방식이다: 사진을 먼저 서버에 올린 뒤 요청한다. 오래 걸리지 않게 몇 장씩 나눠 차례로 보낸다(같은 날의 글은 서버가 한 일기로 합친다)
// 올리기 전에 어디로 보낼지 고른다: 알아서 나누기(날짜가 적힌 하루 기록은 일기로, 나머지는 수신함에 넣고 보낼 곳을 제안)와 전부 수신함으로. 고른 값은 이 기기에 기억한다
// start: 자료 넣기(IngestViews.tsx)에 사진을 넣었을 때 이미 고른 사진. 누를 때만 올린다
export function HandwritingAdd({ start }: { start?: File[] } = {}) {
  const sync = useSync(), file = useRef<HTMLInputElement>(null), [busy, run] = useBusy('diary-photo'), off = SAMPLE || sync === 'off', [to, setTo0] = useState<'auto' | 'inbox'>(() => recall<string>('hand-to', 'auto') === 'inbox' ? 'inbox' : 'auto');
  const asks = recsOf('ask').filter(a => a.props.auto === 'diary-photo').sort((x, y) => y.createdAt - x.createdAt).slice(0, 2);
  const pick = (fs: ArrayLike<File> | null) => { const all = Array.from(fs || []), list = all.slice(0, HAND_MAX); if (file.current) file.current.value = ''; if (!list.length) return;
    run(async () => { const ids: string[] = []; for (const f of list) ids.push(await addPhoto(f)); for (const id of ids) await uploadBlob(id);
      let last: any = null, need = false; for (let i = 0; i < ids.length; i += HAND_BATCH) { last = await post('/api/ask', { auto: 'diary-photo', photos: ids.slice(i, i + HAND_BATCH), to }); if (last.status !== '완료') need = true; }
      if (need && last.status === '완료') showToast('클로드가 확인을 요청했습니다. 결재함을 확인해 주세요.'); else said(last);
      if (all.length > HAND_MAX) showToast(`한 번에 ${HAND_MAX}장까지 읽습니다. 나머지 ${all.length - HAND_MAX}장은 다시 올려 주세요.`); }); };
  return <div className="form col pphoto">
    <p className="note-ex">손으로 쓴 다이어리나 메모지를 찍어 올리면 클로드가 글을 읽고 내용에 따라 분류합니다. 날짜가 적힌 하루 기록은 그 날짜의 일기로 추가하고, 할 일 목록, 지출 메모, 그 밖의 생각은 수신함에 넣어 할 일, 가계부, 메모 중 보낼 곳을 제안합니다. 수신함의 글은 승인해야 옮겨집니다. 원본 사진은 만든 기록마다 첨부하고, 읽기 어려운 단어는 [?]로 표시합니다.</p>
    <div className="hand-to"><span className="note-ex">보낼 곳</span><Seg value={to} label="보낼 곳" options={[['auto', '알아서 나누기'], ['inbox', '전부 수신함으로']]} onChange={v => { remember('hand-to', v); setTo0(v); }} /></div>
    {to === 'inbox' ? <p className="note-ex">일기도 바로 추가하지 않고 전부 수신함에 넣습니다. 수신함에서 확인한 뒤 일기, 할 일, 가계부, 메모로 옮기세요.</p> : null}
    {off ? <p className="note-ex">{SAMPLE ? '샘플에서는 사용할 수 없습니다. 맥에서 실행한 앱에서 사용할 수 있습니다.' : '서버가 켜져 있을 때 쓸 수 있습니다.'}</p> : null}
    <div className="btns"><button className="btn p" disabled={busy || off} onClick={() => file.current?.click()}><Ico k="photo" />{busy ? '클로드가 손글씨를 읽는 중' : '사진 선택'}</button>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => pick(e.target.files)} />{start?.length && !busy && !off ? <button className="btn" onClick={() => pick(start)}>선택한 사진 {start.length}장 읽기</button> : null}<span className="note-ex">한 번에 {HAND_MAX}장까지 올릴 수 있습니다.</span></div>
    {busy ? <p className="note-ex">사진을 올린 뒤 클로드가 글을 읽고 있습니다. 사진 한 장당 1분 정도 걸립니다. 다른 화면으로 이동해도 계속됩니다.</p> : null}
    {asks.map(a => <button key={a.id} className="askrow" onClick={() => { setUI({ cap: false }); openRec(a.id); }}><b>{a.title}</b><span className="st" data-s={a.props.status}>{a.props.status}</span>{a.body ? <small>{plainText(a.body)}</small> : null}</button>)}
  </div>;
}
