// 앱의 틀: 옆 막대, 본문, 아래 탭 막대, 그리고 위에 뜨는 창들
import { TripJournal } from './JournalViews';
import { useEffect, useRef } from 'react';
import { allRecs, hideToast, recsOf, S, redo, undo, useToast, useV } from './store';
import { syncedOnce, useSync } from './sync';
import { EXPLORE, EXPLORE_FOLD, EXPLORE_NAME, exploreHidden, prefsOf } from './prefs';
import { shouldAsk, tabsFor } from './start';
import { closeWelcome, Welcome } from './Welcome';
import { Crash } from './Crash';
import { AllTodo, allTodoOn } from './AllTodo';
import { closeDrill, go, Ico, KIND_ICON, Mark, SAMPLE, Seg, setSpace, setUI, UI, useRoute, useUI } from './ui';
import { KindPage } from './KindPage';
import { Sheet } from './Sheet';
import { Capture, KindForm } from './QuickInput';
import { groupedKinds, hasWork, Menu, Today } from './pages';
import { Settings } from './SettingsPage';
import { Tags } from './Tags';
import { ParaPage, paraOn } from './ParaViews';
import { OntologyPage, ontologyOn, PeoplePage, peopleOn } from './RelationViews';
import { Guide } from './Guide';
import { Insights } from './InsightPage';
import { openSearch, SearchPage } from './SearchPage';
import { Drill } from './DrillPanel';
import { closePicker, PhotoPick } from './PhotoPick';
import { dragStart, ExploreHide, exploreOn, HiddenNewLine, HideButton, isHidden, moveGroupBy, moveKindBy, setMenuEdit, UpDown } from './MenuEdit';
import { CalendarPage } from './CalendarPage';
import { toggleFold, useDevice } from './device';
import { FavSide, TablesPage } from './FavViews';
import { hasFiles, IngestSheet, openIngest } from './IngestViews';

// 아래 탭 막대에서 이름이 긴 종류는 줄여 적는다
const TAB_NAME: Record<string, string> = { quiz: '문제', dinner: '저녁', artifact: '자료실' };
const SYNC_LABEL: Record<string, string> = { off: '이 기기에만 저장', ok: '동기화됨', syncing: '동기화 중', offline: '연결 끊김', locked: '비밀번호 필요' };
export function App() {
  useV();
  const route = useRoute(), ui = useUI(), toast = useToast(), sync = useSync(), folded = useDevice().folded, lat = useRef<HTMLSpanElement>(null), main = useRef<HTMLElement>(null);
  useEffect(() => { main.current?.scrollTo(0, 0); }, [route]);
  // 처음 열었을 때 무엇을 기록할지 묻는다. 이미 기록이 있거나 메뉴를 손댄 사람에게는 묻지 않는다(start.ts의 shouldAsk)
  const nav0 = prefsOf(S.settings), ask = S.ready && shouldAsk({ sample: SAMPLE, started: !!S.settings.started, synced: syncedOnce(), recs: allRecs().length, custom: nav0.hidden.length > 0 || nav0.order.length > 0 || !!S.settings.nav?.groups?.length });
  useEffect(() => { if (ask && !UI.welcome) setUI({ welcome: 'first' }); }, [ask]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return; // 한글 조합 중에는 단축키를 처리하지 않는다
      const t = e.target as HTMLElement, typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable;
      // 검색 화면: ⌘와 Shift와 K(⌘K는 빠른 입력), 글을 쓰는 중이 아니면 / 키로도 연다
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'k') { e.preventDefault(); setUI({ cap: false }); if (route === 'search') document.getElementById('search-in')?.focus(); else openSearch(); return; }
      if (e.key === '/' && !typing && !e.metaKey && !e.ctrlKey && !e.altKey && !ui.open && !ui.cap && !ui.kindForm && !ui.welcome) { e.preventDefault(); if (route === 'search') document.getElementById('search-in')?.focus(); else openSearch(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setUI({ cap: !ui.cap }); return; }
      // ⌘Z는 실행 취소, ⌘⇧Z(윈도우 키보드는 Ctrl+Y도)는 다시 실행. 글을 쓰는 칸에서는 브라우저의 것에 맡긴다
      if ((e.metaKey || e.ctrlKey) && !typing && ((e.key.toLowerCase() === 'z' && e.shiftKey) || (e.ctrlKey && e.key.toLowerCase() === 'y'))) { e.preventDefault(); redo(); return; }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && !typing) { e.preventDefault(); undo(); return; }
      if (e.key === 'Escape') { if (ui.guide) { setUI({ guide: false }); return; } if (ui.pick) closePicker(); else if (ui.welcome) closeWelcome(); else if (ui.ingest) setUI({ ingest: false }, true); else if (ui.cap) setUI({ cap: false }); else if (ui.kindForm) setUI({ kindForm: false }, true); else if (ui.open) { (document.activeElement as HTMLElement)?.blur?.(); setUI({ open: null }, true); } else if (ui.drill.length) closeDrill(); else if (ui.menuEdit) setMenuEdit(false); }
    };
    // 반응 시간: 누른 순간부터 화면이 다시 그려질 때까지
    const measure = (e: Event) => { const t0 = e.timeStamp; requestAnimationFrame(() => setTimeout(() => { const d = Math.max(1, Math.round(performance.now() - t0)), el = lat.current; if (el) { el.dataset.l = d <= 50 ? 'good' : d <= 100 ? 'warn' : 'bad'; el.lastChild!.textContent = `최근 조작 반응 시간 ${d}밀리초`; } }, 0)); };
    document.addEventListener('keydown', key); document.addEventListener('pointerup', measure, true);
    return () => { document.removeEventListener('keydown', key); document.removeEventListener('pointerup', measure, true); };
  }, [ui.cap, ui.kindForm, ui.open, ui.welcome, ui.drill.length, ui.pick, ui.menuEdit, ui.guide, ui.ingest, route]);
  // 화면 어디에든 파일을 끌어다 놓으면 자료 넣기 창으로 받는다(자료 넣기 창이나 빠른 입력 창 안에 놓은 것은 그 창이 받는다)
  useEffect(() => {
    const over = (e: DragEvent) => { if (hasFiles(e) && !e.defaultPrevented) { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; } };
    const drop = (e: DragEvent) => { if (!hasFiles(e) || e.defaultPrevented) return; e.preventDefault(); const fs = Array.from(e.dataTransfer?.files || []); if (fs.length) openIngest({ files: fs }); };
    window.addEventListener('dragover', over); window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);
  if (!S.ready) return <div className="boot"><Mark />결</div>;
  const page = route === 'today' ? <Today /> : route === 'settings' ? <Settings /> : route === 'menu' ? <Menu /> : route === 'tags' ? <Tags /> : route === 'para' ? <ParaPage /> : route === 'people' ? <PeoplePage /> : route === 'ontology' ? <OntologyPage /> : route === 'insights' ? <Insights /> : route === 'search' ? <SearchPage /> : route === 'tables' ? <TablesPage /> : route === 'calendar' ? <CalendarPage /> : route === 'todos' ? <AllTodo /> : route === 'works' ? <KindPage id="works" key="works" /> : route === 'know' ? <KindPage id="know" key="know" /> : route.startsWith('journal/') ? <TripJournal id={route.slice(8)} key={route} /> : route.startsWith('k/') ? <KindPage id={route.slice(2)} key={route} /> : <Today />;
  // 지식 표는 PARA 화면과 함께 PARA 메뉴로 들어간다(옆 막대에 메뉴를 늘리지 않는다)
  const nb = (r: string, icon: string, name: string, n?: number) => <button key={r} onClick={() => go(r)} {...(route === r || (r === 'para' && route === 'know') ? { 'aria-current': 'page' as const } : {})}><Ico k={icon} />{name}{n ? <span className="n">{n}</span> : null}</button>;
  // 아래 탭 막대: 오늘과 더보기 사이의 세 칸은 메뉴에 켜 둔 종류에서 고른다
  // 찾아보기 묶음(인사이트, 검색, 태그, PARA, 사람과 장소, 온톨로지): 접을 수 있고, 메뉴 편집에서 하나씩 숨긴다(nav.hidden의 @insights 따위). 묶음 끌기와 종류 줄 끌기에는 걸리지 않게 data-g와 data-dk를 달지 않는다
  const hidden = prefsOf(S.settings).hidden, explore = EXPLORE.filter(([r]) => exploreOn(r, { para: paraOn, people: peopleOn, ontology: ontologyOn }) && (ui.menuEdit || !exploreHidden(hidden, r))), exFold = folded.includes(EXPLORE_FOLD) && !ui.menuEdit;
  const groups = groupedKinds(ui.menuEdit), tabs = tabsFor(groupedKinds().flatMap(g => g[1]).filter(k => !['ask', 'inbox', 'focus'].includes(k.id)).map(k => k.id), ['insights', 'search'].filter(r => !exploreHidden(hidden, r))).map(r => r === 'works' ? [r, 'grid', '작품'] : r === 'insights' ? [r, 'graph', '인사이트'] : r === 'search' ? [r, 'search', '검색'] : [r, KIND_ICON[r.slice(2)] || 'tag', TAB_NAME[r.slice(2)] || S.kinds.get(r.slice(2))?.name || '']);
  return <>
    <div className="app">
      <aside className="side glass">
        <div className="brand"><Mark /><b>결</b><span>{SAMPLE ? '샘플' : '기록 공간'}</span></div>
        {hasWork() ? <div className="space"><Seg value={ui.space} options={[['home', '개인'], ['work', '업무']]} onChange={s => { setSpace(s); go('today'); }} /></div> : null}
        <button className="quick" onClick={() => setUI({ cap: true })}><Ico k="plus" />빠른 입력<kbd>⌘K</kbd></button>
        <nav className="nav" aria-label="메뉴">
          {/* 오늘과 캘린더는 늘 보인다. 나머지는 찾아보기 묶음에 들어 접고 숨길 수 있다(사람과 장소, 온톨로지는 관련 기록이 있을 때만) */}
          {nb('today', 'today', '오늘')}
          {nb('calendar', 'cal', '캘린더')}
          {allTodoOn() ? nb('todos', 'todo', '모든 할 일') : null}
          {explore.length ? <div className="ng exg" {...(exFold ? { 'data-fold': '' } : {})}>
            {ui.menuEdit ? <div className="ngl med-g"><span>{EXPLORE_NAME}</span></div>
              : <button className="ngl" aria-expanded={!exFold} aria-label={`${EXPLORE_NAME} 묶음, ${explore.length}개`} onClick={() => toggleFold(EXPLORE_FOLD)}><Ico k="down" cls="i fa" />{EXPLORE_NAME}{exFold ? <span className="n">{explore.length}</span> : null}</button>}
            <div className="ngb">{explore.map(([r, icon, name]) => ui.menuEdit
              ? <div key={r} className="med-r" {...(exploreHidden(hidden, r) ? { 'data-off': '' } : {})}><Ico k={icon} /><span>{name}</span><ExploreHide route={r} name={name} /></div>
              : r === 'search' ? <button key={r} onClick={() => go('search')} {...(route === 'search' ? { 'aria-current': 'page' as const } : {})}><Ico k="search" />검색<kbd>⌘⇧K</kbd></button> : nb(r, icon, name))}</div></div> : null}
          {/* 묶음 이름을 누르면 접힌다. 접힌 묶음에서는 지금 열려 있는 화면의 항목만 남는다 */}
          {/* 묶음 머리와 종류 줄은 끌어서 순서를 바꾼다(MenuEdit.tsx). 메뉴 편집 중에는 줄마다 위아래 버튼과 숨기기 버튼이 나온다 */}
          {ui.menuEdit ? <p className="med-note">묶음과 종류를 끌어서 옮기거나 화살표 버튼으로 순서를 바꿉니다. 순서와 숨김 설정은 모든 기기에 적용됩니다.</p> : null}
          {/* 즐겨찾기: 별 버튼으로 넣은 기록 안의 표와 기록, 맨 아래 표 모아 보기. 둘 다 없으면 보이지 않는다(FavViews.tsx) */}
          <FavSide />
          {groups.map(([g, ks], gi) => { const fold = folded.includes(g) && !ui.menuEdit, gs = groups.map(x => x[0]), ids = ks.map(k => k.id); return <div key={g} className="ng" data-g={g} {...(fold ? { 'data-fold': '' } : {})}>
            {ui.menuEdit ? <div className="ngl med-g" onPointerDown={e => dragStart(e, 'group', g, g)}><span>{g}</span><UpDown name={`${g} 묶음`} first={gi === 0} last={gi === groups.length - 1} onMove={d => moveGroupBy(g, gs, d)} /></div>
              : <button className="ngl" aria-expanded={!fold} aria-label={`${g} 묶음, ${ks.length}가지 종류`} onClick={() => toggleFold(g)} onPointerDown={e => dragStart(e, 'group', g, g)}><Ico k="down" cls="i fa" />{g}{fold ? <span className="n">{ks.length}</span> : null}</button>}
            <div className="ngb">{g === '작품' && !ui.menuEdit ? nb('works', 'grid', '모아 보기') : null}{ks.map((k, i) => ui.menuEdit
              ? <div key={k.id} className="med-r" data-dk="kind" data-kid={k.id} data-g={g} {...(isHidden(k.id) ? { 'data-off': '' } : {})} onPointerDown={e => { if (!(e.target as HTMLElement).closest('button')) dragStart(e, 'kind', k.id, g); }}><Ico k={KIND_ICON[k.id] || 'tag'} /><span>{k.name}</span><UpDown name={k.name} first={i === 0} last={i === ks.length - 1} onMove={d => moveKindBy(k.id, ids, d)} /><HideButton k={k} /></div>
              : <button key={'k/' + k.id} data-dk="kind" data-kid={k.id} data-g={g} onClick={() => go('k/' + k.id)} onPointerDown={e => dragStart(e, 'kind', k.id, g)} {...(route === 'k/' + k.id ? { 'aria-current': 'page' as const } : {})}><Ico k={KIND_ICON[k.id] || 'tag'} />{k.name}{recsOf(k.id).length ? <span className="n">{recsOf(k.id).length}</span> : null}</button>)}</div></div>; })}
        </nav>
        {/* 새 종류와 설정은 메뉴가 길어도 늘 보이게 아래에 붙여 둔다. 메뉴 편집도 여기서 켜고 끈다 */}
        {/* 메뉴에서 꺼 둔 종류에 새 기록이 생기면 메뉴가 길어도 보이도록 아래 묶음 맨 위에 한 줄로 알린다(MenuEdit.tsx) */}
        <div className="nav nav-b">{ui.menuEdit ? null : <HiddenNewLine />}{ui.menuEdit ? <button className="med-done" onClick={() => setMenuEdit(false)}><Ico k="check" />완료</button> : <button className="med-on" onClick={() => setMenuEdit(true)}><Ico k="tune" />메뉴 편집</button>}<button onClick={() => setUI({ kindForm: true }, true)}><Ico k="plus" />새 종류</button>{nb('settings', 'gear', '설정')}<button className="gd-on" onClick={() => setUI({ guide: true })}><Ico k="book" />설명서</button></div>
        <div className="side-foot"><span className="lat" data-l={sync === 'ok' || sync === 'syncing' ? 'good' : sync === 'off' ? 'warn' : 'bad'}><i />{SAMPLE ? '샘플, 이 브라우저에만 저장됨' : SYNC_LABEL[sync]}</span><span className="lat" ref={lat}><i /><span>조작하면 반응 시간이 표시됩니다</span></span></div>
      </aside>
      <main className="main" id="main" ref={main}><Crash key={route}>{page}</Crash></main>
      <div className="tab">
        <div className="bar glass">{([['today', 'today', '오늘'], ...tabs, ['menu', 'menu', '더보기']]).map(([r, i, n]) => <button key={r} onClick={() => go(r)} {...(route === r ? { 'aria-current': 'page' as const } : {})}><Ico k={i} /><span>{n}</span></button>)}</div>
        <button className="add" onClick={() => setUI({ cap: true })} aria-label="빠른 입력"><Ico k="plus" /></button>
      </div>
    </div>
    {ui.open ? <Crash key={'s' + ui.open} what="기록 창" float onClose={() => setUI({ open: null }, true)}><Sheet /></Crash> : null}
    {ui.cap ? <Crash what="빠른 입력 창" float onClose={() => setUI({ cap: false })}><Capture /></Crash> : null}
    {ui.kindForm ? <KindForm /> : null}
    {ui.ingest ? <Crash what="자료 넣기 창" float onClose={() => setUI({ ingest: false })}><IngestSheet /></Crash> : null}
    {ui.guide ? <Guide /> : null}
    {ui.welcome ? <Welcome /> : null}
    <Drill />
    {ui.pick ? <PhotoPick /> : null}
    {toast ? <div className="toast glass" role="status" key={toast.id}><span>{toast.msg}</span>{toast.undo ? <button onClick={() => { hideToast(); undo(); }}>실행 취소</button> : null}</div> : null}
  </>;
}
