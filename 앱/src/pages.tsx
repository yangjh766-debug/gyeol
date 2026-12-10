// 오늘과 더보기 화면. 설정 화면은 SettingsPage.tsx에 있다
import { withTemplate } from './schema';
import { ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { fmt, inBudget, isDone, Kind, NOB_OFF, parseD, Rec, today, wday, won, ymd } from './model';
import { addDays } from './chores';
import { EXPLORE, EXPLORE_NAME, exploreHidden, MENU_GROUPS, menuHidden, monthRange, periodOf, prefsOf, sortByOrder } from './prefs';
import { plainText } from './md';
import { layoutCards, moveCard, shownIn } from './start';
import { reviewCount, SpendReview } from './ReviewViews';
import { tagReviewCount, TagReview } from './SweepViews';
import { allTodoOn } from './AllTodo';
import { addRec, allRecs, holidaySet, kindList, patchRec, recsOf, S, showToast, useV } from './store';
import { Ck, Empty, go, Ico, KIND_ICON, kindHue, openDrill, openRec, SAMPLE, Seg, setSpace, setUI, Stars, UI, useUI, vt } from './ui';
import { ExploreHide, exploreOn, HiddenNewLine, HideButton, isHidden, moveGroupBy, moveKindBy, setMenuEdit, UpDown } from './MenuEdit';
import { FavMore } from './FavViews';
import { useSync } from './sync';
import { askWaiting, CommandBody, InboxBody, inboxCount, post, QuizBody, quizSolved, quizToday, said, useBusy } from './Desk';
import { choreAct } from './special';
import { Method, METHODS } from './inputs';
type MethodKey = keyof typeof METHODS;
import { setDevice, toggleFold, useDevice } from './device';
import { DinnerBody, dinnerState } from './CookViews';
import { FocusBody, focusState } from './FocusCard';
import { TrayBody, trayList } from './InboxList';
import { TidyBody, tidyState } from './ZettelViews';
import { RevisitBody, revisitState } from './RevisitViews';
import { paraOn } from './ParaViews';
import { ontologyOn, peopleOn } from './RelationViews';
import { TodayPhotos, todayPhotoCount, useDayPhotos } from './PhotoPick';
import { InboundBody, inboundOn, inboundState } from './InboundViews';
import { DueBody, dueDrill, MeetBody, meetState, overDrill, PackBody, packNow, projDrill, ProjBody, waitDrill, WaitBody, weekDrill, WeekBody, workState } from './WorkViews';

const PRIO: Record<string, number> = { 높음: 0, 보통: 1, 낮음: 2 };
// 오늘의 발자취로 세지 않는 종류: 따로 카드가 있거나(할 일, 집안일, 저녁 메뉴), 날짜가 쓴 날이 아닌 것(재료의 유통기한, 장보기, 레시피)
const NOT_TRACE = ['chore', 'todo', 'stress', 'ask', 'food', 'shop', 'dinner', 'recipe', 'focus', 'inbox', 'file'];
// 메뉴에 보이는 종류인지. 설정에서 숨긴 종류의 카드와 숫자는 오늘 화면에도 내지 않는다
const kindOn = (id: string, hidden: string[]) => shownIn(id, hidden) && !S.kinds.get(id)?.hidden;

// 오늘 화면의 카드 하나. 제목 줄을 누르면 접히고 펴진다. 접힌 카드는 한 줄 요약(sum)만 보이고, 순서를 바꾸는 동안에는 위아래 버튼이 나온다
// method: 이 카드가 따르는 방법의 이름(펴져 있을 때 제목 줄 오른쪽에 작게 보인다)
function Card({ id, title, n, sum, now, open, cls, edit, first, last, method, onFold, onMove, children }: { id: string; title: string; n?: number; sum?: string; now: boolean; open: boolean; cls?: string; edit: boolean; first: boolean; last: boolean; method?: MethodKey; onFold: () => void; onMove: (dir: 1 | -1) => void; children: ReactNode }) {
  return <section className={'draft' + (cls ? ' ' + cls : '')} data-card={id} {...(now ? { 'data-now': '' } : {})} {...(open ? {} : { 'data-fold': '' })}>
    <div className="card-h"><button className="lab" aria-expanded={open} disabled={edit} onClick={onFold}><i />{title}{n != null ? <span className="cn">{n}</span> : null}{!open && sum ? <span className="sum">{sum}</span> : null}{edit ? null : <Ico k="down" cls="i fa" />}</button>{method && open && !edit ? <Method k={method} /> : null}
      {edit ? <span className="card-mv"><button className="btn rnd" aria-label={`${title} 위로 이동`} disabled={first} onClick={() => onMove(-1)}><Ico k="up" /></button><button className="btn rnd" aria-label={`${title} 아래로 이동`} disabled={last} onClick={() => onMove(1)}><Ico k="down" /></button></span> : null}</div>
    {open ? <div className="card-b">{children}</div> : null}
  </section>;
}

export function Today() {
  useV();
  const dev = useDevice(), [edit, setEdit] = useState(false), sync = useSync(), off = SAMPLE || sync === 'off', tl = useRef<HTMLElement>(null);
  // 넓은 화면에서 오른쪽 카드가 길어도 왼쪽의 오늘 작성한 기록이 따라 내려온다. 기록이 화면보다 길면 끝까지 본 뒤에 붙는다(붙는 자리를 음수로 둔다)
  useLayoutEffect(() => {
    const el = tl.current, m = document.getElementById('main'), head = document.querySelector('#main > .head') as HTMLElement | null; if (!el || !m) return;
    const put = () => { el.style.setProperty('--tlt', Math.min((head?.offsetHeight || 0) + 14, m.clientHeight - el.offsetHeight - 28) + 'px'); };
    put(); const ro = new ResizeObserver(put); ro.observe(el); ro.observe(m); if (head) ro.observe(head); return () => ro.disconnect();
  }, []);
  const T = today(), d = parseD(T), all = allRecs(), ym = T.slice(0, 7), p = prefsOf(S.settings), on = (id: string) => kindOn(id, p.hidden);
  // 업무 공간으로 바꾸면 오늘 화면이 업무 카드로 바뀐다(틀은 같고 카드만 다르다). 왼쪽의 기록도 업무 쪽 종류(업무 공간의 종류와 회의록)만 보인다
  const work = UI.space === 'work' && hasWork(), isWork = (r: Rec) => S.kinds.get(r.kind)?.space === 'work' || r.kind === 'meeting' || (r.kind === 'event' && r.space === 'work');
  // 날짜가 오늘이거나 오늘 만든 기록. 일정은 그날의 계획이라 날짜가 오늘인 것만 넣는다(다른 날의 약속을 오늘 입력했다고 오늘의 발자취에 올리지 않는다. 2026-12-08, 사용자 지적)
  const mine = all.filter(r => !NOT_TRACE.includes(r.kind) && !S.kinds.get(r.kind)?.sub && (work ? isWork(r) && r.kind !== 'wpack' : S.kinds.get(r.kind)?.space !== 'work' && !(r.kind === 'event' && r.space === 'work')) && (r.props.date === T || (!r.sample && r.kind !== 'event' && ymd(new Date(r.createdAt)) === T))).sort((a, b) => a.createdAt - b.createdAt);
  const tk = S.kinds.get('todo'), todos = recsOf('todo').filter(r => !isDone(tk, r) && ((r.props.date && r.props.date <= T) || (r.props.imp && r.props.urg))).sort((a, b) => String(a.props.date || '9').localeCompare(String(b.props.date || '9')));
  const chores = recsOf('chore').filter(r => !r.props.paused && !r.props.issue && r.props.date && r.props.date <= T).sort((a, b) => (PRIO[a.props.prio] ?? 1) - (PRIO[b.props.prio] ?? 1));
  const diary = recsOf('diary').find(r => r.props.date === T), ago = recsOf('diary').filter(r => r.props.date && r.props.date < T && String(r.props.date).slice(5) === T.slice(5));
  const [mf, mt] = monthRange(periodOf(T, p.monthStart), p.monthStart); // 지출은 가계부의 한 달(설정의 시작일)을 따른다
  const inMonth = (k: string) => recsOf(k).filter(r => String(r.props.date || '').startsWith(ym)).length, spent = recsOf('money').filter(r => r.props.date && r.props.date >= mf && r.props.date <= mt && inBudget(r)).reduce((s, r) => s + (Number(r.props.amount) || 0), 0);
  const spentToday = recsOf('money').filter(r => r.props.date === T && inBudget(r)).reduce((s, r) => s + (Number(r.props.amount) || 0), 0);
  const dated = new Set(all.filter(r => !NOT_TRACE.includes(r.kind) && !S.kinds.get(r.kind)?.sub && r.props.date).map(r => r.props.date as string)); let streak = 0; for (let x = T; dated.has(x); x = addDays(x, -1)) streak++;
  const time = (r: Rec) => { const c = new Date(r.createdAt); return ymd(c) === T ? `${String(c.getHours()).padStart(2, '0')}:${String(c.getMinutes()).padStart(2, '0')}` : ''; };
  const write = () => { const r = addRec('diary', withTemplate(S.kinds.get('diary'), { title: `${fmt(T)} ${wday(T)}요일`, props: { date: T } })); setUI({ open: r.id }, true); };
  // 일기 초안의 재료: 오늘 작성한 기록이 기본이고, 설정에서 켰으면 달력의 일정과 메일의 제목도 쓴다
  const [drafting, draft] = useBusy('diary-draft'), cn = p.connect, src = [...(cn.calendar ? ['달력의 일정'] : []), ...(cn.mail ? ['받은 메일 제목'] : []), ...(cn.photos ? ['오늘 찍은 사진 수'] : []), '오늘 작성한 기록'];
  // 사진 앱 연결을 켰으면 오늘 찍은 사진 중 아직 오늘 일기에 붙이지 않은 것의 수를 일기 카드에 조용히 알린다
  const shots = todayPhotoCount(useDayPhotos(T), diary);

  // 카드: 켜 둔 묶음의 것만 만든다. now는 지금 챙길 것이 있는지, n은 늘 보이는 건수, sum은 접혔을 때 보이는 한 줄
  const cards: { id: string; title: string; now: boolean; n?: number; sum?: string; cls?: string; method?: MethodKey; body: ReactNode }[] = [];
  const focus = focusState(), tray = trayList(), tidy = tidyState();
  const inbox = inboxCount(), quiz = quizToday(), dinner = ['food', 'recipe', 'dinner', 'shop'].some(on) ? dinnerState() : null, waiting = askWaiting();
  // 결재함: 내 결정을 기다리는 것을 한곳에 모은다. 클로드가 정하지 못한 요청과 관계 제안(InboxBody)이 먼저이고, 그 아래에 확인할 지출을 묶음 하나로 둔다(ReviewViews.tsx. 한 줄로 접혀 있다가 누르면 펼친다. 건수가 많아도 결재함을 덮지 않게)
  const spendQ = !work && on('money') ? reviewCount() : 0;
  // 태그 제안(SweepViews.tsx): 주기 정리가 올린 것. 관계 제안 아래, 확인할 지출 위에 묶음 한 줄로 둔다(기록마다 카드로 올리지 않는다). 차례는 클로드 요청, 관계 제안, 태그 제안, 확인할 지출
  const tagQ = tagReviewCount();
  if (inbox || tagQ || spendQ) cards.push({ id: 'inbox', title: '결재함', now: true, n: inbox + tagQ + spendQ, body: <>{inbox ? <InboxBody /> : null}{tagQ ? <TagReview limit={8} start={!inbox} /> : null}{spendQ ? <SpendReview limit={5} start={!inbox && !tagQ} /> : null}</> });
  // 오늘의 핵심 3가지(할 일을 켜 두었을 때), 수신함(글이 있을 때), 정리할 메모(임시 메모가 쌓였을 때)
  if (focus) cards.push({ id: 'focus', title: '오늘의 핵심 3가지', now: focus.now, sum: focus.sum, cls: 'fc', method: 'mit', body: <FocusBody /> });
  const ws = work ? workState() : null;
  if (ws) {
    // 업무 카드: 오늘 할 업무, 회신 대기(기준 일수를 넘긴 것이 있으면 위로), 이번 주 마감, 진행 중인 프로젝트, 회의록과 결정, 반복 업무
    const one = (rs: Rec[]) => rs.length ? rs[0].title + (rs.length > 1 ? ` 외 ${rs.length - 1}건` : '') : '없음', mt = meetState(T);
    if (on('wtask')) {
      cards.push({ id: 'wtoday', title: '오늘 할 업무', now: ws.due.length > 0, n: ws.due.length || undefined, sum: one(ws.due), body: <DueBody s={ws} /> });
      cards.push({ id: 'wwait', title: '회신 대기', method: 'gtdWait', now: ws.over.length > 0, n: ws.waits.length || undefined, sum: ws.waits.length ? `${ws.waits[0].rec.title}, ${ws.waits[0].days}일째${ws.over.length ? `, ${ws.limit}일 넘긴 것 ${ws.over.length}건` : ''}` : '없음', body: <WaitBody s={ws} /> });
      cards.push({ id: 'wweek', title: '이번 주 마감', now: false, n: ws.week.length || undefined, sum: one(ws.week), body: <WeekBody s={ws} /> });
      // 받은 요청(2026-12-10): 설정에서 메일, 슬랙, 카카오톡 가운데 하나를 켰을 때만. 새로 확인할 것이 있으면 위로 올라온다
      if (inboundOn()) { const ib = inboundState(); cards.push({ id: 'winb', title: '받은 요청', now: ib.list.length > 0, n: ib.list.length || undefined, sum: ib.list.length ? ib.list[0].title : ib.got ? '새로 확인할 것 없음' : '아직 가져오지 않음', body: <InboundBody /> }); }
    }
    if (on('wproject')) cards.push({ id: 'wproj', title: '진행 중인 프로젝트', now: false, n: ws.projects.length || undefined, sum: ws.projects.map(x => x.title).slice(0, 2).join(', ') || '없음', body: <ProjBody s={ws} /> });
    if (on('meeting') || on('wdecision')) cards.push({ id: 'wmeet', title: '회의록과 결정', now: mt.today > 0, n: mt.meets.length + mt.decs.length || undefined, sum: mt.meets[0]?.title || mt.decs[0]?.title || '최근 7일 동안 없음', body: <MeetBody T={T} /> });
    if (on('wtask') && shownIn('wpack', p.hidden) && !S.kinds.get('wpack')?.hidden) cards.push({ id: 'wpack', title: '반복 업무', now: packNow(ws), sum: ws.packs.length ? ws.packs.map(x => x.rec.title).join(', ') : '묶음 없음', body: <PackBody s={ws} /> });
  }
  if (!work && on('todo')) cards.push({ id: 'todo', title: '오늘 할 일', now: todos.length > 0, n: todos.length || undefined, sum: todos.length ? todos[0].title + (todos.length > 1 ? ` 외 ${todos.length - 1}건` : '') : '없음',
    body: todos.length ? <>{todos.slice(0, 6).map(r => <div key={r.id} className="trow"><Ck on={false} later label="완료로 표시" onToggle={() => { vt(() => patchRec(r.id, { props: { status: '완료' } }, { undo: true })); showToast(`${r.title}: 완료`, true); }} />
        <button className="o" onClick={() => openRec(r.id)}><b>{r.title}</b><small>{r.props.date ? (r.props.date < T ? '기한 지남, ' : '') + fmt(r.props.date) + '까지' : '중요하고 긴급'}</small></button></div>)}
        {todos.length > 6 ? <button className="radd" onClick={() => go('k/todo')}>할 일 {todos.length}건 모두 보기</button> : null}</>
      : <><div className="from">오늘까지 해야 하는 일이나 기한이 지난 일, 중요하고 긴급한 일이 여기에 모입니다.</div><div className="btns"><button className="btn" onClick={() => go('k/todo')}>할 일 보기</button></div></> });
  if (!work && on('chore')) cards.push({ id: 'chore', title: '오늘 할 집안일', now: chores.length > 0, n: chores.length || undefined, sum: chores.length ? chores[0].title + (chores.length > 1 ? ` 외 ${chores.length - 1}건` : '') : '없음',
    body: chores.length ? <>{chores.slice(0, 5).map(r => <div key={r.id} className="trow"><Ck on={false} later label={`${r.title} 완료`} onToggle={() => choreAct(r, 'done')} /><button className="o" onClick={() => openRec(r.id)}><b>{r.title}</b><small>{[r.props.loc, r.props.date < T ? '밀림' : '오늘'].filter(Boolean).join(', ')}</small></button></div>)}
        {chores.length > 5 ? <button className="radd" onClick={() => go('k/chore')}>집안일 {chores.length}건 모두 보기</button> : null}</>
      : <><div className="from">{recsOf('chore').length ? '오늘 할 집안일을 모두 마쳤습니다.' : '집안일을 주기와 함께 등록하면 오늘 할 집안일이 여기에 모입니다.'}</div><div className="btns"><button className="btn" onClick={() => go('k/chore')}>집안일 보기</button></div></> });
  if (!work && tray.length) cards.push({ id: 'recv', title: '수신함', now: true, n: tray.length, sum: tray[0].title, body: <TrayBody limit={3} /> });
  if (!work && tidy.now) cards.push({ id: 'tidy', title: '정리할 메모', now: true, n: tidy.list.length, sum: tidy.list[0].title, body: <TidyBody /> });
  // 다시 보기: 대상이 하나라도 있을 때. 오늘 볼 것이 있으면 위로 올라와 펴진다
  const rv = work ? null : revisitState();
  if (rv && rv.pool) cards.push({ id: 'revisit', title: '다시 보기', method: 'spaced', now: rv.due.length > 0, n: rv.due.length || undefined, sum: rv.due.length ? rv.due[0].rec.title || '제목 없음' : rv.next ? `다음은 ${fmt(rv.next.date)}` : '없음', body: <RevisitBody /> });
  if (!work && dinner) cards.push({ id: 'dinner', title: '오늘 저녁', now: dinner.now, sum: dinner.sum, cls: 'dn', body: <DinnerBody /> });
  if (!work && on('diary')) cards.push({ id: 'diary', title: '오늘의 일기', now: !diary, sum: (diary ? diary.title || '작성함' : '아직 쓰지 않음') + (shots ? `, 오늘 찍은 사진 ${shots}장` : ''),
    body: diary ? <><div className="tx">{plainText(diary.body) || diary.title}</div><TodayPhotos diary={diary} /><div className="btns"><button className="btn" onClick={() => openRec(diary.id)}>열기</button></div></>
      : <><TodayPhotos diary={undefined} /><div className="from">아직 오늘 일기를 쓰지 않았습니다.{off ? '' : ` 클로드에게 맡기면 ${src.join(', ')}을 모아 초안을 작성합니다.${cn.calendar || cn.mail ? '' : ' 달력과 메일은 설정의 자동화 메뉴에서 켤 수 있습니다.'}`}</div>
        <div className="btns"><button className="btn p" onClick={write}>오늘 일기 쓰기</button>{off ? null : <button className="btn" disabled={drafting} onClick={() => draft(async () => said(await post('/api/ask', { auto: 'diary' })))}>{drafting ? '클로드가 쓰는 중' : '클로드에게 초안 요청'}</button>}</div></> });
  if (!work && on('quiz') && (quiz || !off)) cards.push({ id: 'quiz', title: '오늘의 문제', now: !!quiz && !quizSolved(quiz), sum: quiz ? (quizSolved(quiz) ? `결과: ${quiz.props.status}` : quiz.title) : '아직 받지 않음', body: <QuizBody off={off} /> });
  if (!off) cards.push({ id: 'ask', title: '클로드에게 요청', now: false, sum: waiting ? `처리 중 ${waiting}건` : '', body: <CommandBody /> });
  if (!work && on('diary') && ago.length) cards.push({ id: 'ago', title: '과거의 오늘', now: true, n: ago.length, body: <>{ago.map(r => <button key={r.id} className="lk" onClick={() => openRec(r.id)}><b>{r.title}</b><span>{String(r.props.date).slice(0, 4)}년</span></button>)}</> });
  const months = ([['diary', '일기'], ['movie', '영화'], ['book', '책'], ['music', '음악']] as const).filter(([k]) => on(k));
  if (!work && (months.length || on('money'))) cards.push({ id: 'month', title: `${d.getMonth() + 1}월`, now: false, sum: on('money') ? `지출 ${won(spent)}` : months.map(([k, n]) => `${n} ${inMonth(k)}`).join(', '),
    body: <div className="month">{months.map(([k, n]) => <span key={k}><b>{inMonth(k)}</b>{n}</span>)}{on('money') ? <span><b>{spent.toLocaleString('ko-KR')}<i>원</i></b>지출</span> : null}</div> });
  const lay = layoutCards(cards, dev.cards, dev.cardFold), custom = dev.cards.length > 0 || Object.keys(dev.cardFold).length > 0;
  // 접고 펴기: 직접 정한 값이 기본(챙길 것이 있으면 폄)과 같아지면 정한 값을 지워 다시 알아서 접히게 둔다
  const fold = (c: { id: string; now: boolean; open: boolean }) => { const next = { ...dev.cardFold }; if (!c.open === c.now) delete next[c.id]; else next[c.id] = c.open; setDevice({ cardFold: next }); };
  const move = (c: { id: string; now: boolean }, dir: 1 | -1) => vt(() => setDevice({ cards: moveCard(dev.cards, lay.filter(x => x.now === c.now).map(x => x.id), c.id, dir) }));
  return <>
    <div className="head thead"><div className={'mast big' + (d.getDay() === 0 || holidaySet().has(T) ? ' red' : '')}><b>{d.getDate()}</b><span>{d.getMonth() + 1}월 {wday(T)}요일<small>{work ? '오늘의 업무' : '오늘의 발자취'}</small></span></div>
      {ws ? <div className="tstats">
        <span><button className="dk" aria-label={`오늘 할 업무 ${ws.due.length}건, 목록 보기`} onClick={e => openDrill(dueDrill(T), e)}><b>{ws.due.length}</b>오늘 할 업무</button></span>
        <span><button className="dk" aria-label={`회신 대기 ${ws.waits.length}건, 목록 보기`} onClick={e => openDrill(ws.over.length ? overDrill(ws) : waitDrill(), e)}><b>{ws.waits.length}</b>{ws.over.length ? `회신 대기(지연 ${ws.over.length})` : '회신 대기'}</button></span>
        <span><button className="dk" aria-label={`이번 주 마감 ${ws.week.length}건, 목록 보기`} onClick={e => openDrill(weekDrill(T, ws.weekEnd), e)}><b>{ws.week.length}</b>이번 주 마감</button></span>
        <span><button className="dk" aria-label={`진행 중인 프로젝트 ${ws.projects.length}건, 목록 보기`} onClick={e => openDrill(projDrill(), e)}><b>{ws.projects.length}</b>진행 중인 프로젝트</button></span></div>
      : <div className="tstats"><span><button className="dk" aria-label={`작성한 기록 ${mine.length}건, 목록 보기`} onClick={e => openDrill({ title: '오늘 작성한 기록', ids: mine.map(r => r.id), group: 'kind' }, e)}><b>{mine.length}</b>작성한 기록</button></span>
        {on('money') ? <span><button className="dk" aria-label={`오늘 지출 ${spentToday.toLocaleString('ko-KR')}원, 내역 보기`} onClick={e => openDrill({ title: '오늘 지출', kind: 'money', sum: 'amount', filters: [{ key: 'date', op: 'in', value: '@today' }, { key: 'flow', op: 'not', value: '수입' }, NOB_OFF] }, e)}><b>{spentToday.toLocaleString('ko-KR')}<i>원</i></b>오늘 지출</button></span> : null}
        {on('todo') ? <span><button className="dk" aria-label={`할 일 ${todos.length}건, 목록 보기`} onClick={e => openDrill({ title: '오늘 할 일', ids: todos.map(r => r.id), route: 'k/todo', note: '기한이 오늘까지이거나 지난 일, 중요하고 긴급한 일입니다.' }, e)}><b>{todos.length}</b>할 일</button></span> : null}
        <span><b>{streak}<i>일</i></b>이어서 기록</span></div>}</div>
    <div className="body"><div className="today">
      <section className="tl-s" ref={tl}><div className="sec-t">{work ? '오늘 작성한 업무 기록' : '오늘 작성한 기록'}</div>
        {mine.length ? <div className="tl">{mine.map((r, i) => { const k = S.kinds.get(r.kind); return <div key={r.id} className="tl-i"><time>{i && time(mine[i - 1]) === time(r) ? '' : time(r)}</time><div className="tl-r" style={{ '--th': kindHue(k) } as any}><Ico k={KIND_ICON[r.kind] || 'tag'} /></div><div className="tl-c"><div className="src">{k?.name}</div>
          <button className="tl-link" onClick={() => openRec(r.id)}><span><b>{r.title || '제목 없음'}</b><span className="note-ex">{[r.props.by, r.kind === 'money' ? won(Number(r.props.amount) || 0) : '', r.props.status].filter(Boolean).join(', ')} <Stars r={r.props.rating} /></span></span></button></div></div>; })}</div>
          : work ? <Empty title="오늘 작성한 업무 기록이 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>"회신 대기: 감사 자료 요청, A회계법인"이나 "회의: 결산 점검"처럼 한 줄로 적으면 업무와 회의록에 추가됩니다.</Empty>
          : <Empty title="오늘 작성한 기록이 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>본 영화, 쓴 돈, 떠오른 생각을 한 줄로 적으면 종류와 속성을 알아서 분류합니다.</Empty>}
      </section>
      <div className="aside-col" {...(edit ? { 'data-edit': '' } : {})}>
        {lay.map((c, i) => { const card = cards.find(x => x.id === c.id)!, group = lay.filter(x => x.now === c.now), at = group.indexOf(c);
          return <Card key={c.id} id={c.id} title={card.title} n={card.n} sum={card.sum} cls={card.cls} method={card.method} now={c.now} open={c.open && !edit} edit={edit} first={at === 0} last={at === group.length - 1} onFold={() => fold(c)} onMove={dir => move(c, dir)}>{card.body}</Card>; })}
        {lay.length > 1 ? <div className="btns card-ed">{edit ? <><button className="btn sm" onClick={() => setEdit(false)}>완료</button>{custom ? <button className="btn sm q" onClick={() => vt(() => setDevice({ cards: [], cardFold: {} }))}>초기화</button> : null}<span className="note-ex">확인이 필요한 카드가 위에 표시되고, 나머지는 아래에 접혀 표시됩니다. 순서는 이 기기에 저장됩니다.</span></>
          : <button className="btn sm q" onClick={() => setEdit(true)}><Ico k="tune" />카드 순서 바꾸기</button>}</div> : null}
      </div></div></div>
  </>;
}

// 메뉴의 묶음. 매일 쓰는 것이 위에 온다
export const GROUPS = MENU_GROUPS;
// 더보기의 찾아보기 줄마다의 아이콘 바탕 색상
const EX_HUE: Record<string, number> = { insights: 22, search: 205, tags: 172, para: 140, people: 205, ontology: 272 };
export const groupOf = (k: Kind | undefined): string => k && GROUPS.includes(k.group) ? k.group : '내 종류';
export const hasWork = () => kindList().some(k => k.space === 'work');
// 업무 공간의 종류는 업무로 바꿨을 때만 보인다. 클로드 요청은 두 공간에 다 보인다
// 설정의 메뉴에서 숨긴 종류는 빼고, 정해 둔 순서로 늘어놓는다. 처음 고르기를 거친 사람에게는 클로드 요청이 생긴 뒤에만 그 종류를 보여 준다
// 수신함과 핵심 3가지와 반복 업무는 기록이 생긴 뒤에만 메뉴에 보인다(쓰지 않는 사람의 메뉴가 늘지 않게). 들어가는 길은 오늘 화면의 카드다
// 사람과 장소는 기본으로 메뉴에 내놓지 않는다(prefs.ts의 OFF_MENU. 사람과 장소 화면에서 다루고, 메뉴 편집에서 켤 수 있다)
// 수신함은 비어 있어도 늘 보인다(2026-12-01 밤, 사용자 요청: 모아 두고 처리하는 자리는 늘 보이게)
const LAZY = ['focus', 'wpack', 'file']; // 작업 기록은 기록이 없어도 메뉴에 보인다(2026-12-03, 사용자 요청)
// withHidden: 메뉴 편집 중에는 설정에서 숨긴 종류도 함께 보여 다시 켤 수 있게 한다. 묶음의 차례는 설정의 묶음 순서(nav.groups)를 따른다
export function groupedKinds(withHidden = false) { const work = UI.space === 'work' && hasWork(), p = prefsOf(S.settings); const ks = sortByOrder(kindList().filter(k => !k.hidden && !k.sub && (withHidden || !menuHidden(p, k.id)) && (k.id !== 'stress' || recsOf('stress').length > 0) && (k.id !== 'ask' || !S.settings.started || recsOf('ask').length > 0) && (!LAZY.includes(k.id) || (recsOf(k.id).length > 0 && shownIn(k.id, p.hidden)))).filter(k => k.id === 'ask' || k.id === 'event' || k.id === 'worklog' || (k.space === 'work') === work), p.order); return p.groups.map(g => [g, ks.filter(k => (work && k.id === 'event' ? '업무' : groupOf(k)) === g)] as const).filter(x => x[1].length); }
// 일정은 두 공간에서 함께 쓰는 종류다(클로드 요청처럼). 개인 공간에서는 생활 묶음, 업무 공간에서는 업무 묶음에 보인다. 기록은 만든 공간을 기록의 space에 적는다
export function Menu() {
  useV(); const folded = useDevice().folded, edit = useUI().menuEdit, groups = groupedKinds(edit), gs = groups.map(x => x[0]), hidden = prefsOf(S.settings).hidden;
  // 종류마다 정해 둔 색으로 아이콘 바탕을 칠한 줄
  const row = (key: string, icon: string, name: string, on: () => void, n?: number, hue = 48) => <button key={key} className="mrow" style={{ '--th': hue } as any} onClick={on}><span className="mi"><Ico k={icon} /></span><b>{name}</b>{n != null ? <span>{n.toLocaleString('ko-KR')}</span> : null}<Ico k="right" cls="i chev" /></button>;
  // 메뉴 편집 중의 줄: 누르면 가지 않고, 위아래 버튼과 숨기기 버튼이 나온다. 숨긴 종류도 흐리게 보여 다시 켤 수 있다
  const erow = (k: Kind, i: number, ids: string[]) => <div key={k.id} className="mrow med-m" style={{ '--th': kindHue(k) } as any} {...(isHidden(k.id) ? { 'data-off': '' } : {})}><span className="mi"><Ico k={KIND_ICON[k.id] || 'tag'} /></span><b>{k.name}</b><UpDown name={k.name} first={i === 0} last={i === ids.length - 1} onMove={d => moveKindBy(k.id, ids, d)} /><HideButton k={k} /></div>;
  return <><div className="head"><div><h1>더보기</h1><div className="sub">기록 {allRecs().length.toLocaleString('ko-KR')}건</div></div>
      {/* 옆 메뉴가 없는 좁은 화면에서는 여기서 개인과 업무를 바꾸고, 메뉴를 편집한다 */}
      <div className="tools">{hasWork() && !edit ? <Seg value={UI.space} label="공간" options={[['home', '개인'], ['work', '업무']]} onChange={s => setSpace(s)} /> : null}
        {edit ? <button className="btn p sm" onClick={() => setMenuEdit(false)}>완료</button> : <><button className="btn sm" onClick={() => setUI({ guide: true })}><Ico k="book" />설명서</button><button className="btn sm" onClick={() => setMenuEdit(true)}><Ico k="tune" />메뉴 편집</button></>}</div></div>
    <div className="body menu">{edit ? null : <HiddenNewLine />}<FavMore />{edit ? <p className="med-note">묶음과 종류 옆의 화살표로 순서를 바꾸고, 눈 모양 버튼으로 숨기거나 다시 표시합니다. 순서와 숨김 설정은 모든 기기에 적용됩니다.</p> : null}
      {/* 찾아보기: 캘린더는 늘 보이고, 나머지는 메뉴 편집에서 숨길 수 있다(옆 메뉴와 같은 값 nav.hidden의 @insights 따위) */}
      <div><div className="gh">{EXPLORE_NAME}</div><div className="mgrid">{edit ? null : row('calendar', 'cal', '캘린더', () => go('calendar'), undefined, 262)}{edit || !allTodoOn() ? null : row('todos', 'todo', '모든 할 일', () => go('todos'), undefined, 240)}
        {EXPLORE.filter(([r]) => exploreOn(r, { para: paraOn, people: peopleOn, ontology: ontologyOn }) && (edit || !exploreHidden(hidden, r))).map(([r, icon, name]) => edit
          ? <div key={r} className="mrow med-m" style={{ '--th': EX_HUE[r] } as any} {...(exploreHidden(hidden, r) ? { 'data-off': '' } : {})}><span className="mi"><Ico k={icon} /></span><b>{name}</b><ExploreHide route={r} name={name} /></div>
          : row(r, icon, name, () => go(r), undefined, EX_HUE[r]))}</div></div>
      {groups.map(([g, ks], gi) => { const fold = folded.includes(g) && !edit, ids = ks.map(k => k.id); return <div key={g} data-g={g}>
        {edit ? <div className="gh med-gh"><span>{g}</span><UpDown name={`${g} 묶음`} first={gi === 0} last={gi === groups.length - 1} onMove={d => moveGroupBy(g, gs, d)} /></div>
          : <button className="gh ghf" aria-expanded={!fold} aria-label={`${g} 묶음, ${ks.length}가지 종류`} onClick={() => toggleFold(g)}><Ico k="down" cls="i fa" />{g}{fold ? <span>{ks.length}가지</span> : null}</button>}
        <div className="mfold" {...(fold ? { 'data-fold': '' } : {})}><div className="mgrid">{g === '작품' && !edit ? row('works', 'grid', '작품 모아 보기', () => go('works'), ks.reduce((s, k) => s + recsOf(k.id).length, 0), 272) : null}
          {ks.map((k, i) => edit ? erow(k, i, ids) : row(k.id, KIND_ICON[k.id] || 'tag', k.name, () => go('k/' + k.id), recsOf(k.id).length, kindHue(k)))}</div></div></div>; })}
      {edit ? null : <div><div className="gh">관리</div><div className="mgrid">{row('pick', 'check', '기록할 항목 선택', () => setUI({ welcome: 'edit' }, true), undefined, 82)}{row('new', 'plus', '새 종류 만들기', () => setUI({ kindForm: true }, true), undefined, 140)}{row('settings', 'gear', '설정', () => go('settings'), undefined, 240)}</div></div>}</div></>;
}
