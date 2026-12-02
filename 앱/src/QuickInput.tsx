// 빠른 입력과 찾기, 그리고 말로 새 종류 만들기
import { tidySoon } from './TidyRun';
import { withTemplate } from './schema';
import { useEffect, useMemo, useRef, useState } from 'react';
import { josa, TYPE_LABEL, today, WORKS } from './model';
import { kindFromParse, parseCapture, parseKind } from './capture';
import { search } from './query';
import { holidaySet, addRec, allRecs, patchRec, recsOf, S, saveKind, showToast } from './store';
import { menuHidden, prefsOf } from './prefs';
import { shownIn } from './start';
import { go, Ico, isComposing, openRec, SAMPLE, setUI, Stars, UI, useDragClose, vt } from './ui';
import { openSearch } from './SearchPage';
import { HandwritingAdd, importSoon } from './IntakeViews';
import { hasFiles, openIngest } from './IngestViews';
import { pasteWorthy } from './ingest';
import { NotesButton } from './PullViews';

const EXAMPLES = ['오펜하이머 봤다 별 넷 반', '점심 국밥 9,000원', '오늘 한강 산책, 바람이 차고 맑았다', '할 일: 세탁소에 코트 찾으러 가기, 긴급', '회의: 연말 일정, 결정 휴가는 24일부터', '메모: 유리 질감은 탐색 층에만', '장보기: 두부 1모'];
export function Capture() {
  // 주소에 ?q=글을 붙여 열었으면 그 글로 채워 연다(main.tsx). 한 번 쓰고 비운다
  const [q, setQ] = useState(() => { const t = UI.capText; UI.capText = ''; return t; }), ref = useRef<HTMLInputElement>(null), [hand, setHand] = useState(false), [pasted, setPasted] = useState(''), [over, setOver] = useState(false);
  useEffect(() => { ref.current?.focus(); }, []);
  const works = useMemo(() => allRecs().filter(r => WORKS.includes(r.kind)), []);
  // 수신함을 메뉴에서 꺼 두었으면 종류를 알 수 없는 글도 예전처럼 일기로 넣는다
  const inbox = shownIn('inbox', prefsOf(S.settings).hidden) && !S.kinds.get('inbox')?.hidden;
  // 업무 공간이 있고 업무를 메뉴에서 꺼 두지 않았으면 "회신 대기:"를 업무로 받는다
  const wk = S.kinds.get('wtask'), work = !!wk && !wk.hidden && shownIn('wtask', prefsOf(S.settings).hidden), projects = useMemo(() => work ? recsOf('wproject').map(r => r.title).filter(Boolean) : [], [work]);
  const d = useMemo(() => parseCapture(q, works, today(), { inbox, work, projects, holidays: holidaySet() }), [q, works, inbox, work, projects]);
  const found = useMemo(() => q.trim().length >= 2 ? search(allRecs(), q).slice(0, 5) : [], [q]);
  const close = () => setUI({ cap: false });
  const commit = () => {
    if (!d) return;
    let id: string, msg: string; const kind = S.kinds.get(d.kind)!;
    if (d.existing) { patchRec(d.existing.id, { props: d.props }, { undo: true }); id = d.existing.id; msg = `${d.title} 기록을 수정했습니다`; }
    else { id = addRec(d.kind, { ...withTemplate(kind, { title: d.title, body: d.body, props: d.props }), ...(d.kind === 'event' && UI.space === 'work' ? { space: 'work' as const } : {}) }).id; msg = `${kind.name}에 추가했습니다`; } // 일정은 만든 공간을 적는다
    // 메뉴에서 꺼 둔 종류에 넣었으면 어디서 다시 찾는지 알린다(메뉴 아래의 숨긴 종류 줄과 검색)
    if (!d.existing && d.kind !== 'inbox' && menuHidden(prefsOf(S.settings), d.kind)) msg += `. ${josa(kind.name, '은')} 메뉴에서 꺼 둔 종류라 메뉴의 숨긴 종류 줄과 검색에서 볼 수 있습니다`; // 템플릿: 적은 글이 본문이 되면 본문 틀은 채우지 않는다(withTemplate)
    // 회의: tiro 링크면 회의록을 열고 링크에서 가져오기를 바로 시작한다
    if (d.kind === 'meeting' && d.props.link) { setUI({ cap: false }); go('k/meeting'); if (SAMPLE) { openRec(id); showToast('샘플에서는 링크에서 가져올 수 없습니다. 회의록만 추가했습니다.'); } else { importSoon(id); openRec(id); showToast('회의록을 만들고 링크에서 녹취를 가져오는 중입니다'); } return; }
    if (!d.existing) tidySoon(id, q.trim()); // 입력 다듬기(설정에서 켰을 때만): 클로드가 제목과 속성을 한 번 다듬는다
    UI.freshId = id; setUI({ cap: false }); go('k/' + d.kind); showToast(msg, true);
    setTimeout(() => { UI.freshId = null; }, 2500);
  };
  return <>
    <div className="scrim" onClick={close} />
    {/* 자료 넣기: 파일을 끌어다 놓거나 버튼으로 고르면 자료 넣기 창(IngestViews.tsx)으로 넘긴다 */}
    <div className={'cap glass' + (over ? ' cap-over' : '')} role="dialog" aria-modal="true" aria-label="빠른 입력" onDragOver={e => { if (hasFiles(e)) { e.preventDefault(); e.stopPropagation(); setOver(true); } }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(false); }} onDrop={e => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); setOver(false); openIngest({ files: Array.from(e.dataTransfer.files) }); }}>
       <label className="cap-in"><Ico k="search" /><input ref={ref} id="cap-in" type="text" autoComplete="off" value={q} placeholder="한 줄로 적거나 단어로 검색" onChange={e => { setQ(e.target.value); if (!e.target.value) setPasted(''); }}
        onPaste={e => { const t = e.clipboardData.getData('text/plain'); setPasted(pasteWorthy(t) ? t : ''); }}
        onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); commit(); } else if (e.key === 'Escape') { e.stopPropagation(); close(); } }} /></label>
      <div className="pv">{d ? <span className="o"><span className="kind">{S.kinds.get(d.kind)?.name}{d.props.status ? ', ' + d.props.status : ''} <Stars r={d.props.rating} /></span><b>{d.title}</b><small>{d.note}</small></span>
        : <span className="o"><b>한 줄로 적으면 종류와 속성을 알아서 분류합니다</b><small>영화, 책, 음악, 일기, 가계부, 할 일, 집안일, 장보기, 재료, 레시피, 회의록, 메모, 주소를 붙여 넣어 만든 스크랩입니다.{work ? ' 업무 공간에서 "회신 대기:"로 시작하는 업무를 입력하면 회신을 기다리는 업무로 등록됩니다.' : ''} 종류를 알 수 없는 글은 수신함에 넣습니다</small></span>}
        {d ? <button className="btn p" onClick={commit}>추가</button> : null}</div>
      {/* 여러 줄이나 표를 붙여 넣었으면 자료로 넣기를 권한다(입력 칸은 한 줄이라 줄바꿈이 사라진다) */}
      {pasted ? <div className="cap-paste"><span>붙여 넣은 글이 {pasted.trim().split('\n').length > 1 ? `${pasted.trim().split('\n').length}줄입니다` : '깁니다'}. 표나 긴 글은 자료로 넣으면 알맞은 곳에 나눠 넣습니다.</span><button className="btn p sm" onClick={() => openIngest({ text: pasted })}>자료로 넣기</button></div> : null}
      {/* 손글씨 사진 올리기: 종이에 쓴 글을 찍어 올리면 클로드가 읽어 일기, 할 일, 가계부, 메모로 나눈다 */}
      <div className="cap-x"><button className="tool" aria-expanded={hand} onClick={() => setHand(!hand)}><Ico k="photo" />손글씨 사진 올리기</button><button className="tool" onClick={() => openIngest()}><Ico k="put" />자료 넣기</button><NotesButton /></div>
      {hand ? <HandwritingAdd /> : found.length ? <div className="exs"><div className="lab">찾은 기록</div>{found.map(r => <button key={r.id} onClick={() => { setUI({ cap: false }); openRec(r.id); }}><b>{r.title}</b> <span className="note-ex">{S.kinds.get(r.kind)?.name}</span></button>)}<button onClick={() => { setUI({ cap: false }); openSearch(q.trim()); }}><Ico k="search" cls="i si" />검색 화면에서 모두 보기</button></div>
        : !q ? <div className="exs"><div className="lab">입력 예시</div>{[...EXAMPLES, ...(work ? ['회신 대기: 감사 자료 요청, A회계법인'] : [])].map(x => <button key={x} onClick={() => { setQ(x); ref.current?.focus(); }}>{x}</button>)}</div> : null}
      <div className="ft">Enter로 추가, Esc로 닫기. 지금은 간단한 규칙으로 종류를 알아봅니다.</div>
    </div>
  </>;
}

const KIND_EX = ['전시 기록 만들어 줘. 어디 갔는지 뭐 그런 것까지', '전시 기록 만들어 줘, 장소와 동행과 별점 넣어서', '운동 기록, 종목과 시간(분)과 거리와 상태', '맛집 기록 만들어 줘, 동네와 가격대와 별점과 다시 갈지'];
export function KindForm() {
  const [q, setQ] = useState(''), ref = useRef<HTMLInputElement>(null), p = useMemo(() => parseKind(q), [q]);
  useEffect(() => { ref.current?.focus(); }, []);
  const close = () => setUI({ kindForm: false }, true), drag = useDragClose(close);
  const make = () => {
    if (!p) { ref.current?.focus(); return; }
    const same = [...S.kinds.values()].find(k => k.name === p.name && !k.sub); // 기록 안의 표의 이름과 같아도 새 종류를 만든다
    if (same?.hidden) { vt(() => saveKind({ ...kindFromParse(same.id, p), hidden: false })); setUI({ kindForm: false }); go('k/' + same.id); showToast(`${p.name} 종류를 만들었습니다`); return; }
    if (same) { setUI({ kindForm: false }); go('k/' + same.id); showToast(`${p.name} 종류가 이미 있어 해당 종류로 이동했습니다`); return; }
    const id = 'k' + Date.now().toString(36); vt(() => saveKind(kindFromParse(id, p)));
    setUI({ kindForm: false }); go('k/' + id); showToast(`${p.name} 종류를 만들었습니다`);
  };
  return <>
    <div className="scrim" onClick={close} />
    <div className="sheet" role="dialog" aria-modal="true" aria-label="새 종류">
      <i className="grab" aria-hidden="true" {...drag} /><button className="x" onClick={close} aria-label="닫기"><Ico k="x" /></button>
      <div className="kind">새 종류</div><h2>어떤 종류를 만들까요?</h2>
      <p className="kp">원하는 내용을 편하게 적으면 기록할 수 있는 종류를 만듭니다. 아래에서 만들어질 속성을 미리 볼 수 있습니다. 속성을 말하지 않으면 종류에 맞는 기본 속성을 채우고, 나중에 표에서 추가할 수 있습니다.</p>
      <input ref={ref} className="kin" type="text" autoComplete="off" value={q} aria-label="새 종류 설명" placeholder="예: 전시 기록 만들어 줘, 장소와 동행과 별점 넣어서" onChange={e => setQ(e.target.value)} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); make(); } }} />
      <div className="exs" style={{ padding: '8px 0 0' }}><div className="lab" style={{ paddingLeft: 0 }}>눌러서 입력</div>{KIND_EX.map(x => <button key={x} style={{ paddingLeft: 0 }} onClick={() => { setQ(x); ref.current?.focus(); }}>{x}</button>)}</div>
      <div className="kpv">{p ? <><b>{p.name}</b>{p.props.map(x => <span key={x.key} className="pchip">{x.name}{TYPE_LABEL[x.type] === x.name ? null : <small>{TYPE_LABEL[x.type]}</small>}</span>)}</> : <span className="note-ex">이름과 넣고 싶은 속성을 한 줄로 적어 주세요.</span>}</div>
      <div className="btns"><button className="btn p" onClick={make}>만들기</button></div>
    </div>
  </>;
}
