// PARA의 화면: 종류를 가로질러 보는 PARA 화면, 기록 창의 PARA와 속한 곳 칸, 수신함에서 메모로 보낼 때 PARA를 함께 정하는 메뉴.
// 계산(네 칸과 묶음, 짐작한 제안, 속한 곳의 후보)은 para.ts에 있다. 제안은 기기 안의 규칙으로만 만들고 보여 주기만 한다.
import { useMemo } from 'react';
import { fmt, Rec } from './model';
import { ARCHIVE, guessCtx, GuessCtx, guessText, isArchived, NO_PLACE, PARA, PARA_KINDS, PARA_NOTE, paraBoard, paraGuess, paraOf, ParaGroup, placeChoices, placeOf, projectEnded } from './para';
import { projectKnow } from './stitch';
import { allRecs, batchEdit, patchRec, recsOf, relationsNow, S, showToast, useV } from './store';
import { prefsOf } from './prefs';
import { shownIn } from './start';
import { Empty, go, Ico, isComposing, openDrill, openRec, Seg, setUI } from './ui';
import { setProp } from './views';
import { Method, Select } from './inputs';

const kindOn = (id: string) => shownIn(id, prefsOf(S.settings).hidden) && !S.kinds.get(id)?.hidden;
// PARA를 쓸 수 있는지: PARA를 정하는 종류 중 하나라도 메뉴에 보이면 화면을 연다
export const paraOn = (): boolean => PARA_KINDS.some(kindOn);
// 짐작의 재료는 판이 바뀔 때 한 번만 만든다(allRecs는 판이 같으면 같은 배열을 돌려준다)
let gAll: Rec[] | null = null, gCtx: GuessCtx | null = null;
const ctxNow = (): GuessCtx => { const all = allRecs(); if (all !== gAll || !gCtx) { gAll = all; gCtx = guessCtx(all.filter(r => PARA_KINDS.includes(r.kind)), recsOf('wproject'), S.kinds.get('wproject')); } return gCtx; };
export const guessFor = (r: Rec) => paraGuess(r, ctxNow());
const endedProject = (name: string): boolean => { const p = name ? recsOf('wproject').find(x => x.title === name) : undefined; return !!p && projectEnded(p, S.kinds.get('wproject')); };
const toArchive = (recs: Rec[], label: string) => { batchEdit(() => { for (const r of recs) patchRec(r.id, { props: { para: ARCHIVE } }); }); showToast(`${label} 기록 ${recs.length}건을 보관으로 옮겼습니다`, true); };

/* ---------- PARA 화면 ---------- */
// 지식 표와 PARA 화면을 오가는 단추(두 화면의 머리 오른쪽에 같은 모양으로 둔다). 지식 표는 옆 막대에 메뉴를 늘리지 않고 이 단추로 들어간다
export const ParaSwitch = ({ on }: { on: 'para' | 'know' }) => <Seg value={on} label="PARA와 지식 표" options={[['para', 'PARA'], ['know', '지식 표']]} onChange={v => go(v)} />;
export function ParaPage() {
  const v = useV(), kinds = PARA_KINDS.filter(kindOn);
  const b = useMemo(() => paraBoard(allRecs(), recsOf('wproject'), S.kinds.get('wproject'), kinds), [v, kinds.join()]);
  const names = kinds.map(k => S.kinds.get(k)?.name).filter(Boolean).join(', ');
  const drill = (title: string, recs: Rec[], e: { currentTarget: Element }, note?: string) => openDrill({ title, ids: recs.map(r => r.id), group: 'kind', ...(note ? { note } : {}) }, e);
  // 프로젝트 묶음: 속한 곳이 그 프로젝트인 기록에 더해, 같은 이름의 업무 프로젝트와 관계로 이어진 기록을 종류별로 함께 연다(업무 공간의 프로젝트 화면과 같은 내용. stitch.ts의 projectKnow)
  const projDrill = (g: ParaGroup, e: { currentTarget: Element }) => {
    const pr = g.proj ? S.recs.get(g.proj.id) || null : null, gs = projectKnow(g.name, pr, allRecs(), pr ? relationsNow() : null), ids = gs.flatMap(x => x.recs.map(r => r.id)), more = ids.length - g.recs.length;
    openDrill({ title: `프로젝트, ${g.name}`, ids, group: 'kind', note: more > 0 ? `${g.name}에 속한 기록 ${g.recs.length}건과 이 프로젝트와 연결된 기록 ${more}건입니다.` : `${g.name}에 속한 기록입니다.` }, e);
  };
  return <>
    <div className="head"><div><h1><Method k="para" title /></h1><div className="sub">기록 {b.total.toLocaleString('ko-KR')}건{b.none.length ? `, 구분을 정하지 않은 기록 ${b.none.length.toLocaleString('ko-KR')}건` : ''}</div></div>
      {b.total ? <div className="tools"><ParaSwitch on="para" /></div> : null}</div>
    <div className="body">
      {!b.total ? <Empty title="PARA로 분류할 기록이 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>{names || '메모'}를 작성하면 프로젝트, 영역, 자료, 보관 네 칸으로 나눠 볼 수 있습니다.</Empty> : <>
        <p className="cal-leg">{names}를 네 칸으로 나눠 봅니다. 묶음을 누르면 해당 기록이 열립니다. 보관한 기록은 평소 목록과 오늘 화면, 다시 보기에서 빠지고 여기와 검색에서만 보입니다.</p>
        {b.ended.map(g => <div key={g.name} className="pa-end"><span><b>{g.name}</b> 프로젝트가 {g.proj!.status || '종료'} 상태입니다. 이 프로젝트의 기록 {g.recs.length}건을 보관으로 옮길까요?</span><button className="btn sm" onClick={() => toArchive(g.recs, g.name)}>보관으로 옮기기</button></div>)}
        <div className="pa-grid">{b.cols.map(c => <section key={c.para} className="pa-col" data-p={c.para}>
          <button className="pa-h dk" disabled={!c.recs.length} aria-label={`${c.para} ${c.recs.length}건, 목록 보기`} onClick={e => drill(c.para, c.recs, e)}><b>{c.para}</b><span>{c.recs.length.toLocaleString('ko-KR')}</span></button>
          <small className="pa-n">{PARA_NOTE[c.para]}</small>
          {c.groups.length ? <div className="pa-l">{c.groups.map(g => <button key={g.name} className="pa-r dk" aria-label={`${c.para} ${g.name} ${g.recs.length}건, 목록 보기`} onClick={e => c.para === '프로젝트' && g.name !== NO_PLACE ? projDrill(g, e) : drill(`${c.para}, ${g.name}`, g.recs, e, g.name === NO_PLACE ? '속한 곳을 입력하지 않은 기록입니다. 기록을 열어 속한 곳을 입력해 주세요.' : undefined)}>
            <span className={g.name === NO_PLACE ? 'pa-x' : undefined}>{g.name}</span>{g.proj ? <em {...(g.proj.ended ? { 'data-end': '' } : {})}>{g.proj.status || '업무'}</em> : null}<b>{g.recs.length}</b></button>)}</div>
            : <p className="note-ex">{c.para === ARCHIVE ? '끝난 프로젝트의 기록이나 더 이상 쓰지 않는 기록을 옮겨 둡니다.' : '아직 기록이 없습니다.'}</p>}
        </section>)}</div>
        {b.none.length ? <section className="pa-none"><div className="sec-t">구분을 정하지 않은 기록 {b.none.length.toLocaleString('ko-KR')}건</div>
          <p className="note-ex">태그와 연결된 기록을 바탕으로 짐작한 제안이 있으면 함께 보여 줍니다. 제안을 누르거나 구분을 선택하면 바로 적용됩니다.</p>
          {b.none.slice(0, 12).map(r => <NoneRow key={r.id} r={r} />)}
          {b.none.length > 12 ? <button className="radd" onClick={e => drill('구분을 정하지 않은 기록', b.none, e)}>{b.none.length.toLocaleString('ko-KR')}건 모두 보기</button> : null}</section> : null}
      </>}
    </div>
  </>;
}
function NoneRow({ r }: { r: Rec }) {
  const g = guessFor(r), k = S.kinds.get(r.kind);
  const set = (para: string, name?: string) => { patchRec(r.id, { props: { para, ...(name && !placeOf(r) ? { paraIn: name } : {}) } }, { undo: true }); showToast(`${r.title || '기록'}: ${name ? `${para}, ${name}` : para}`, true); };
  return <div className="pa-i">
    <button className="o" onClick={() => openRec(r.id)}><b>{r.title || '제목 없음'}</b><small>{[k?.name, r.props.date ? fmt(r.props.date) : ''].filter(Boolean).join(', ')}</small></button>
    <div className="pa-a">{g ? <button className="tool on" title={g.why} aria-label={`${r.title}: 제안대로 ${guessText(g)}`} onClick={() => set(g.para, g.name)}>제안: {guessText(g)}</button> : null}
      <Select cls="tool" value="" hint="구분 선택" label={`${r.title} 구분 선택`} options={PARA} onChange={x => { if (x) set(x); }} />
      {g ? <small className="pa-why">{g.why}</small> : null}</div>
  </div>;
}

/* ---------- 기록 창의 PARA 칸과 속한 곳 칸 ---------- */
export function ParaEdit({ rec }: { rec: Rec }) {
  const v = paraOf(rec), g = v ? null : guessFor(rec), ended = v === '프로젝트' && endedProject(placeOf(rec));
  return <dd className="pa-dd"><Seg value={v} label="PARA" options={PARA.map(o => [o, o] as [string, string])} onChange={o => setProp(rec, 'para', v === o ? null : o)} />
    {g ? <button className="pa-g" onClick={() => patchRec(rec.id, { props: { para: g.para, ...(g.name && !placeOf(rec) ? { paraIn: g.name } : {}) } }, { undo: true })}><span>제안: {guessText(g)}</span><small>{g.why}</small></button> : null}
    {ended ? <div className="pa-g warn"><span>{placeOf(rec)} 프로젝트가 끝났습니다.</span><button className="tool" onClick={() => { patchRec(rec.id, { props: { para: ARCHIVE } }, { undo: true }); showToast('보관으로 옮겼습니다', true); }}>보관으로 옮기기</button></div> : null}</dd>;
}
const HOLD: Record<string, string> = { 프로젝트: '프로젝트 이름', 영역: '영역 이름, 예: 건강, 재무', 자료: '주제, 예: 회계, 글쓰기', 보관: '이름' };
export function PlaceEdit({ rec }: { rec: Rec }) {
  const para = paraOf(rec) || '자료', cur = placeOf(rec), all = allRecs();
  const choices = useMemo(() => placeChoices(para, all.filter(r => PARA_KINDS.includes(r.kind)), recsOf('wproject'), S.kinds.get('wproject')), [all, para]).filter(c => c !== cur).slice(0, 6);
  const save = (raw: string) => { const t = raw.trim(); if (t !== cur) setProp(rec, 'paraIn', t || null); };
  return <dd className="pa-pl"><input className="pin" key={cur} type="text" defaultValue={cur} placeholder={HOLD[para]} aria-label="속한 곳" onBlur={e => save(e.target.value)} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} />
    {choices.length ? <div className="pa-ch">{choices.map(c => <button key={c} className="tool" onClick={() => setProp(rec, 'paraIn', c)}>{c}</button>)}</div> : null}</dd>;
}

/* ---------- 수신함: PARA를 정하며 메모로 보내기 ---------- */
export function InboxPara({ r, onSend }: { r: Rec; onSend: (extra: Record<string, any>) => void }) {
  const g = guessFor(r), opts: [string, string][] = [...(g ? [['g', `${guessText(g)} (제안)`] as [string, string]] : []), ...PARA.filter(x => x !== ARCHIVE).map(x => [x, x] as [string, string])];
  return <Select cls="tool" value="" hint="PARA 설정 후 메모로 이동" label={`${r.title}: PARA 설정 후 메모로 이동`} options={opts} onChange={x => { if (!x) return; onSend(x === 'g' && g ? { para: g.para, ...(g.name ? { paraIn: g.name } : {}) } : { para: x }); }} />;
}
// 보관한 기록에 붙이는 작은 표시(검색 결과)
export const ArchivedMark = ({ r }: { r: Rec }) => isArchived(r) ? <span className="pa-ar"><Ico k="para" />보관</span> : null;
