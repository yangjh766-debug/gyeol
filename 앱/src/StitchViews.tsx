// 섬을 줄기에 잇기의 화면: 기록 창의 여행 경비(여행), 프로젝트에 모인 지식(업무 프로젝트와 PARA 화면), 본문에서 할 일 만들기(메모, 회의록, 일기),
// 그날의 발자취 넣기(일기). 계산은 stitch.ts에 있고 여기서는 보여 주고 누르는 일만 한다. 숫자를 누르면 그 숫자를 이루는 기록이 열린다(openDrill).
// 집안일과 운동의 일정표 연결은 FocusCard.tsx와 special.tsx에, 장보기의 지출은 CookViews.tsx에, 달력 일정의 회의록은 DayPlan.tsx와 FocusCard.tsx에 있다.
import { useMemo, useRef, useState } from 'react';
import { fmt, josa, Rec, today, won, ymd } from './model';
import { addRec, allRecs, patchRec, relationsNow, S, showToast, useV } from './store';
import { dayTrace, hasTrace, KnowGroup, projectKnow, putTrace, todoLines, todoTitle, tripSkip, tripSpend, TraceLine } from './stitch';
import { Ico, isComposing, openDrill, openRec, setUI, UI } from './ui';
import type { DrillSpec } from './drill';
import { Pop } from './inputs';

const money = (n: number) => <>{Math.round(n).toLocaleString('ko-KR')}<i>원</i></>;
// 기록 창 안의 숫자를 누를 때: 드릴다운 창은 기록 창이 열려 있는 동안 비켜 있으므로, 적던 본문을 저장하고 기록 창을 닫은 뒤 연다(계산 칸과 같은 방식)
const drillOut = (spec: DrillSpec, before: () => void) => { before(); setUI({ open: null }); openDrill(spec, null); };

/* ---------- 3. 여행 경비: 여행 기간의 지출 합계와 분류별 금액, 여행과 상관없는 지출 빼기 ---------- */
export function TripBox({ rec, before }: { rec: Rec; before: () => void }) {
  useV();
  const sp = useMemo(() => tripSpend(rec, relationsNow()), [rec, allRecs()]), [edit, setEdit] = useState(false);
  if (!rec.props.date) return null;
  const drill = (title: string, rs: Rec[], _e: unknown, note?: string) => drillOut({ title, kind: 'money', ids: rs.map(r => r.id), sum: 'amount', ...(rs.length > 1 ? { group: 'cat' } : {}), ...(note ? { note } : {}) }, before);
  const skip = (o: { id?: string; cat?: string; back?: boolean }, msg: string) => { patchRec(rec.id, { props: { skip: tripSkip(rec, o) } }, { undo: true }); showToast(msg, true); };
  const allCats = [...new Set(sp.all.map(r => String(r.props.cat || '기타')))], top = sp.cats[0]?.sum || 1, mine = Number(rec.props.amount) || 0;
  return <div className="quiz-q rbox tbox">
    <div className="sec-t">여행 경비</div>
    {!sp.all.length ? <p className="note-ex">{fmt(rec.props.date)}부터 {fmt(rec.props.end || rec.props.date)}까지 가계부에 기록한 지출이 없습니다. 여행 중에 쓴 돈을 가계부에 적으면 여기에 모입니다.</p> : <>
      <div className="wstat">
        <span><button className="dk" aria-label={`여행 경비 ${won(sp.total)}, 지출 ${sp.recs.length}건 보기`} onClick={e => drill(`${rec.title || '여행'}, 여행 경비`, sp.recs, e)}><b>{money(sp.total)}</b>여행 경비</button></span>
        <span><button className="dk" aria-label={`지출 ${sp.recs.length}건, 목록 보기`} onClick={e => drill(`${rec.title || '여행'}, 여행 경비`, sp.recs, e)}><b>{sp.recs.length}<i>건</i></b>지출</button></span>
        {sp.out.length ? <span><button className="dk" aria-label={`뺀 지출 ${won(sp.outSum)}, ${sp.out.length}건 보기`} onClick={e => drill(`${rec.title || '여행'}, 뺀 지출`, sp.out, e, '여행과 관련이 없어 경비에서 뺀 지출입니다.')}><b>{money(sp.outSum)}</b>뺀 지출 {sp.out.length}건</button></span> : null}
      </div>
      {sp.cats.length ? <div className="tcats">{sp.cats.map(c => <button key={c.cat} className="lbar dk" aria-label={`${c.cat} ${won(c.sum)}, 내역 보기`} onClick={e => drill(`${rec.title || '여행'}, ${c.cat}`, c.recs, e)}><span>{c.cat}</span><div><i style={{ width: Math.max(2, c.sum / top * 100) + '%' }} /></div><b>{won(c.sum)}</b><small>{sp.total ? Math.round(c.sum / sp.total * 100) : 0}%</small></button>)}</div> : <p className="note-ex">해당 기간의 지출을 모두 뺐습니다.</p>}
      <p className="note-ex">{fmt(rec.props.date)}부터 {fmt(rec.props.end || rec.props.date)}까지 가계부에 기록한 지출입니다.{mine ? ` 직접 입력한 경비는 ${won(mine)}입니다.` : ''}</p>
      <div className="btns"><button className="btn sm" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? '접기' : `여행과 상관없는 지출 빼기${sp.out.length ? `, ${sp.out.length}건 뺌` : ''}`}</button></div>
      {edit ? <div className="tout">
        <p className="note-ex">관리비나 구독료처럼 여행과 관련 없는 지출은 빼고 계산합니다. 분류를 누르면 해당 분류의 지출을 모두 빼고, 각 지출의 빼기를 누르면 해당 지출만 뺍니다.</p>
        <div className="chips">{allCats.map(c => { const out = sp.outCats.includes(c); return <button key={c} className={'tool' + (out ? ' on' : '')} aria-pressed={out} onClick={() => skip({ cat: c, back: out }, out ? `${c} 분류를 다시 포함했습니다` : `${c} 분류를 여행 경비에서 뺐습니다`)}>{out ? `${c} 다시 포함` : `${c} 빼기`}</button>; })}</div>
        {sp.all.map(r => { const byCat = sp.outCats.includes(String(r.props.cat || '기타')), byId = sp.outIds.includes(r.id);
          return <div key={r.id} className={'trow' + (byCat || byId ? ' off' : '')}><button className="o" onClick={() => { before(); openRec(r.id); }}><b>{r.title || '지출'}</b><small>{[fmt(r.props.date), r.props.cat || '기타', won(Number(r.props.amount) || 0), byCat ? '분류로 제외' : ''].filter(Boolean).join(', ')}</small></button>
            {byCat ? null : <button className="btn sm q" aria-label={`${r.title} ${byId ? '다시 포함' : '빼기'}`} onClick={() => skip({ id: r.id, back: byId }, byId ? `${r.title || '지출'}: 다시 포함했습니다` : `${r.title || '지출'}: 여행 경비에서 뺐습니다`)}>{byId ? '다시 포함' : '빼기'}</button>}</div>; })}
      </div> : null}
    </>}
  </div>;
}

/* ---------- 4. 프로젝트에 모인 지식: 종류별 묶음 ---------- */
// 업무 프로젝트의 기록 창(WorkViews.tsx의 ProjectBox)이 쓴다. 업무, 결정 기록, 회의록은 그 화면이 따로 보여 주므로 뺀다
export const PROJECT_SHOWN = ['wtask', 'wdecision', 'meeting'];
export const projectKnowOf = (p: Rec, skip = PROJECT_SHOWN): KnowGroup[] => projectKnow(p.title, p, allRecs(), relationsNow(), skip);
export function KnowGroups({ name, groups, open, before }: { name: string; groups: KnowGroup[]; open: (id: string) => void; before: () => void }) {
  if (!groups.length) return null;
  const n = groups.reduce((s, g) => s + g.recs.length, 0);
  return <div className="pgrp pknow"><div className="pgh"><b>지식과 연결된 기록</b><button className="dk wnum" aria-label={`지식과 연결된 기록 ${n}건, 목록 보기`} onClick={() => drillOut({ title: `${name}, 지식과 연결된 기록`, ids: groups.flatMap(g => g.recs.map(r => r.id)), group: 'kind', note: `PARA에서 ${name}에 속한 메모, 스크랩, 자료실, 책과 이 프로젝트에 연결된 기록입니다.` }, before)}>{n}건</button></div>
    {groups.map(g => { const kn = S.kinds.get(g.kind)?.name || g.kind; return <details key={g.kind} className="pst" open><summary><span>{kn}</span><button className="dk wnum" aria-label={`${kn} ${g.recs.length}건, 목록 보기`} onClick={e => { e.preventDefault(); drillOut({ title: `${name}, ${kn}`, ids: g.recs.map(r => r.id) }, before); }}>{g.recs.length}건</button></summary>
      {g.recs.slice(0, 4).map(r => <button key={r.id} className="lk" onClick={() => open(r.id)}><b>{r.title || '제목 없음'}</b><span>{[r.props.para ? `PARA ${r.props.para}` : '', r.props.date ? fmt(r.props.date) : ''].filter(Boolean).join(', ')}</span></button>)}
      {g.recs.length > 4 ? <p className="note-ex">외 {g.recs.length - 4}건</p> : null}</details>; })}
  </div>;
}

/* ---------- 5. 본문에서 할 일 만들기 ---------- */
// 단추를 누르는 순간 본문에서 고른 글을 읽는다(입력 칸의 선택, 서식이 입혀진 화면의 선택). 고른 글이 없으면 기록의 제목을 넣어 둔다.
// 창에서 본문의 줄을 골라 바꿀 수 있고, 업무 공간에서는 업무로 만들지 고를 수 있다. 만든 할 일은 숨은 값 fromRec으로 이 기록과 이어진다(관계 칸에 보인다)
export function MakeTodo({ rec, body, before }: { rec: Rec; body: () => string; before: () => void }) {
  const btn = useRef<HTMLButtonElement>(null), inp = useRef<HTMLInputElement>(null), [open, setOpen] = useState<{ text: string; lines: string[] } | null>(null);
  const grab = () => {
    const ta = document.querySelector<HTMLTextAreaElement>('.sheet textarea.sbody'), sel = ta && ta.selectionEnd > ta.selectionStart && !ta.hidden ? ta.value.slice(ta.selectionStart, ta.selectionEnd) : '';
    const ws = window.getSelection(), inSheet = ws && ws.rangeCount && ws.anchorNode && (ws.anchorNode.parentElement?.closest('.sheet') || null), picked = todoTitle(sel || (inSheet ? ws!.toString() : ''));
    return { text: picked || todoTitle(rec.title) || '', lines: todoLines(body()) };
  };
  const work = UI.space === 'work' && !!S.kinds.get('wtask'), todoOn = !!S.kinds.get('todo');
  const make = (kind: 'todo' | 'wtask') => {
    const title = todoTitle(inp.current?.value || ''); if (!title) { inp.current?.focus(); return; }
    before(); const k = S.kinds.get(kind), first = k?.props.find(p => p.key === 'status')?.options?.[0] || null;
    addRec(kind, { title, props: { status: first, fromRec: rec.id, ...(kind === 'wtask' && rec.props.proj ? { proj: rec.props.proj } : {}) } });
    setOpen(null); showToast(`${josa(k?.name || '할 일', '으로')} 만들었습니다: ${title}. 이 기록의 관계 칸에서 볼 수 있습니다`, true);
  };
  if (!todoOn && !work) return null;
  return <><button ref={btn} className="btn" aria-haspopup="dialog" aria-expanded={!!open} onPointerDown={e => { if (!open) e.preventDefault(); }} onClick={() => setOpen(open ? null : grab())}><Ico k="todo" />할 일 만들기</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={() => setOpen(null)} cls="menu mkt" title="할 일 만들기"><div className="cm pe mkt-c" role="dialog" aria-label="할 일 만들기">
      <label className="pe-r"><span>제목</span><input ref={inp} key={open.text} autoFocus className="pin" type="text" defaultValue={open.text} placeholder="할 일 제목" aria-label="할 일 제목" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') make(work ? 'wtask' : 'todo'); }} /></label>
      {open.lines.length ? <div className="mkt-l"><span className="note-ex">본문에서 선택</span>{open.lines.map(l => <button key={l} type="button" className="lk" onClick={() => { if (inp.current) { inp.current.value = l; inp.current.focus(); } }}><b>{l}</b></button>)}</div> : null}
      <div className="pe-b">{work ? <button type="button" className="btn p sm" onClick={() => make('wtask')}>업무로 만들기</button> : null}{todoOn ? <button type="button" className={'btn sm' + (work ? '' : ' p')} onClick={() => make('todo')}>할 일로 만들기</button> : null}</div>
    </div></Pop> : null}</>;
}

/* ---------- 7. 일기에 그날의 발자취 넣기 ---------- */
// 기록 창의 그날의 발자취 넣기 단추가 여는 미리 보기. 넣은 뒤에는 실행 취소가 된다. 이미 넣은 날은 바꿔 넣을지 묻는다. 줄을 누르면 근거가 된 기록이 열린다
export function TracePanel({ rec, body, set, before, close }: { rec: Rec; body: () => string; set: (b: string) => void; before: () => void; close: () => void }) {
  useV();
  const date = typeof rec.props.date === 'string' && rec.props.date ? rec.props.date : today(), all = allRecs();
  const lines = useMemo<TraceLine[]>(() => dayTrace(date, all, S.kinds, ms => ymd(new Date(ms)), rec), [date, all, rec]);
  const had = hasTrace(body());
  const put = () => { before(); const nb = putTrace(body(), lines); patchRec(rec.id, { body: nb }, { undo: true }); set(nb); close(); showToast(had ? '그날의 발자취를 바꿔 넣었습니다' : '그날의 발자취를 본문에 넣었습니다', true); };
  return <div className="quiz-q rbox trc" role="region" aria-label="그날의 발자취 미리 보기"><div className="sec-t">{fmt(date)}의 발자취</div>
    {lines.length ? <><ul className="trc-l">{lines.map(l => <li key={l.key}><button className="dk" aria-label={`${l.label}: ${l.text}, 근거 기록 보기`} disabled={!l.ids.length} onClick={() => { if (l.ids.length === 1) { before(); openRec(l.ids[0]); } else drillOut({ title: `${fmt(date)}, ${l.label}`, ids: l.ids, ...(l.key === 'money' ? { kind: 'money', sum: 'amount' } : { group: 'kind' }) }, before); }}><b>{l.label}</b><span>{l.text}</span></button></li>)}</ul>
      <p className="note-ex">{had ? '이 일기에는 이미 넣은 발자취가 있습니다. 바꿔 넣으면 그 부분만 새 내용으로 바뀝니다.' : '본문 끝에 이 목록을 넣습니다. 넣은 뒤에도 실행 취소할 수 있습니다.'} 앱에 있는 기록으로만 계산합니다.</p>
      <div className="btns"><button className="btn p sm" onClick={put}>{had ? '바꿔 넣기' : '본문에 넣기'}</button><button className="btn sm q" onClick={close}>취소</button></div></>
      : <><p className="note-ex">{fmt(date)}에 남긴 기록이 없어 넣을 발자취가 없습니다.</p><div className="btns"><button className="btn sm q" onClick={close}>닫기</button></div></>}
  </div>;
}
