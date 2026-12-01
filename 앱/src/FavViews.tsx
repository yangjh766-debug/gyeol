// 즐겨찾기와 표 모아 보기의 화면. 계산은 fav.ts, 저장은 store.ts의 saveFavs(동기화되는 설정의 favs)와 favsNow, tablesNow.
// 별 버튼(FavStar): 기록 안의 표의 머리, 기록 창의 위쪽, 크게 보기의 머리, 표 모아 보기의 줄.
// 보이는 곳: 옆 막대의 즐겨찾기 묶음(FavSide: 맨 위 항목 아래, 접고 펼 수 있음, 없으면 묶음이 보이지 않음)과 아이폰의 더보기 맨 위(FavMore).
// 메뉴 편집 상태에서는 위아래 버튼과 제거 버튼(MenuEdit.tsx의 UpDown을 다시 쓴다). 끌어서 옮기기는 넣지 않았다.
import { useMemo, useState } from 'react';
import { josa, Rec } from './model';
import { Fav } from './prefs';
import { FAV_CAP, FavItem, favShown, findTables, hasFav, moveFav, TableRow, toggleFav } from './fav';
import { favsNow, S, saveFavs, showToast, tablesNow, useV } from './store';
import { prefsOf } from './prefs';
import { Empty, go, Ico, KIND_ICON, openRec, useRoute, useUI } from './ui';
import { toggleFold, useDevice } from './device';
import { UpDown } from './MenuEdit';
import { openBig } from './RecTableViews';

// 옆 막대에서 접어 둔 묶음의 이름(device.ts의 folded에 종류 묶음과 함께 적는다. 종류 묶음에는 이 이름이 없다)
const FAV_G = '즐겨찾기';
export const isFav = (f: Fav): boolean => hasFav(prefsOf(S.settings).favs, f);
export function toggleFavNow(f: Fav, name: string) {
  const was = isFav(f); saveFavs(l => toggleFav(l, f));
  showToast(was ? `${josa(name, '을')} 즐겨찾기에서 제거했습니다` : `${josa(name, '을')} 즐겨찾기에 추가했습니다`);
}
const moveFavNow = (key: string, dir: 1 | -1) => saveFavs(l => moveFav(l, key, dir));
export const openFav = (it: FavItem) => it.fav.t === 'table' ? openBig(it.fav.kind, it.fav.parent) : openRec(it.fav.id);
const favIcon = (it: FavItem) => it.fav.t === 'table' || it.kind.sub ? 'table' : KIND_ICON[it.kind.id] || 'tag';

/* ---------- 별 버튼 ---------- */
export function FavStar({ fav, name, cls = '' }: { fav: Fav; name: string; cls?: string }) {
  useV(); const on = isFav(fav);
  return <button type="button" className={'favb ' + cls} aria-pressed={on} aria-label={`${name} 즐겨찾기${on ? '에서 제거' : '에 추가'}`} title={on ? '즐겨찾기에서 제거' : '즐겨찾기에 추가'} onClick={() => toggleFavNow(fav, name)}><Ico k={on ? 'starf' : 'star'} /></button>;
}

/* ---------- 옆 막대의 즐겨찾기 묶음 ---------- */
// 묶음 맨 아래의 「표 모아 보기」는 즐겨찾기가 없어도 표가 하나라도 있으면 보인다. 표도 즐겨찾기도 없으면 묶음이 보이지 않는다
export function FavSide() {
  useV(); const edit = useUI().menuEdit, route = useRoute(), fold = useDevice().folded.includes(FAV_G) && !edit, [all, setAll] = useState(false);
  const items = favsNow(), tn = tablesNow().length;
  if (edit ? !items.length : !items.length && !tn) return null;
  const list = edit ? items : favShown(items, all), rest = items.length - list.length;
  return <div className="ng fvg" {...(fold ? { 'data-fold': '' } : {})}>
    {edit ? <div className="ngl med-g"><span>즐겨찾기</span></div>
      : <button className="ngl" aria-expanded={!fold} aria-label={`즐겨찾기 묶음, ${items.length}개`} onClick={() => toggleFold(FAV_G)}><Ico k="down" cls="i fa" />즐겨찾기{fold && items.length ? <span className="n">{items.length}</span> : null}</button>}
    <div className="ngb">
      {list.map((it, i) => edit
        ? <div key={it.key} className="med-r fv-r" title={`${it.name}, ${it.note}`}><Ico k={favIcon(it)} /><span className="fv-t"><span>{it.name}</span><small>{it.note}</small></span><UpDown name={it.name} first={i === 0} last={i === list.length - 1} onMove={d => moveFavNow(it.key, d)} />
          <button className="med-i" aria-label={`${it.name} 즐겨찾기에서 제거`} title="즐겨찾기에서 제거" onClick={() => toggleFavNow(it.fav, it.name)}><Ico k="minus" /></button></div>
        : <button key={it.key} className="fv" title={`${it.name}, ${it.note}`} onClick={() => openFav(it)}><Ico k={favIcon(it)} /><span className="fv-t"><span>{it.name}</span><small>{it.note}</small></span></button>)}
      {rest > 0 ? <button className="fv-all" onClick={() => setAll(true)}><Ico k="down" />모두 보기<span className="n">{items.length.toLocaleString('ko-KR')}</span></button> : null}
      {all && items.length > FAV_CAP && !edit ? <button className="fv-all" onClick={() => setAll(false)}><Ico k="up" />처음 {favShown(items, false).length}개만 보기</button> : null}
      {tn && !edit ? <button className="fv-tb" onClick={() => go('tables')} {...(route === 'tables' ? { 'aria-current': 'page' as const } : {})}><Ico k="table" />표 모아 보기<span className="n">{tn.toLocaleString('ko-KR')}</span></button> : null}
    </div>
  </div>;
}

/* ---------- 아이폰의 더보기 맨 위 ---------- */
export function FavMore() {
  useV(); const edit = useUI().menuEdit, [all, setAll] = useState(false);
  const items = favsNow(), tn = tablesNow().length;
  if (edit ? !items.length : !items.length && !tn) return null;
  const list = edit ? items : favShown(items, all), rest = items.length - list.length;
  return <div className="fvm">
    <div className="gh">즐겨찾기{items.length ? <span>{items.length.toLocaleString('ko-KR')}개</span> : null}</div>
    <div className="mgrid">
      {list.map((it, i) => edit
        ? <div key={it.key} className="mrow med-m" style={{ '--th': 75 } as any}><span className="mi"><Ico k={favIcon(it)} /></span><span className="fv-t"><b>{it.name}</b><small>{it.note}</small></span><UpDown name={it.name} first={i === 0} last={i === list.length - 1} onMove={d => moveFavNow(it.key, d)} />
          <button className="med-i" aria-label={`${it.name} 즐겨찾기에서 제거`} title="즐겨찾기에서 제거" onClick={() => toggleFavNow(it.fav, it.name)}><Ico k="minus" /></button></div>
        : <button key={it.key} className="mrow fvm-r" style={{ '--th': 75 } as any} onClick={() => openFav(it)}><span className="mi"><Ico k={favIcon(it)} /></span><span className="fv-t"><b>{it.name}</b><small>{it.note}</small></span><Ico k="right" cls="i chev" /></button>)}
      {rest > 0 ? <button className="mrow" style={{ '--th': 75 } as any} onClick={() => setAll(true)}><span className="mi"><Ico k="down" /></span><b>모두 보기</b><span>{items.length.toLocaleString('ko-KR')}개</span></button> : null}
      {tn && !edit ? <button className="mrow fvm-tb" style={{ '--th': 205 } as any} onClick={() => go('tables')}><span className="mi"><Ico k="table" /></span><b>표 모아 보기</b><span>{tn.toLocaleString('ko-KR')}개</span><Ico k="right" cls="i chev" /></button> : null}
    </div>
  </div>;
}

/* ---------- 표 모아 보기(#tables) ---------- */
// 모든 기록 안의 표를 마지막으로 고친 차례로. 표 이름을 누르면 크게 보기로, 기록 이름을 누르면 그 기록 창으로 간다
// 검색어는 모듈 변수로 앱을 닫기 전까지만 둔다(보고 있던 자리)
let tq = '';
const ago = (t: number): string => { const d = new Date(t), n = new Date(), same = (a: Date, b: Date) => a.toDateString() === b.toDateString(), y = new Date(n); y.setDate(n.getDate() - 1);
  return same(d, n) ? `오늘 ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}` : same(d, y) ? '어제' : d.getFullYear() === n.getFullYear() ? `${d.getMonth() + 1}월 ${d.getDate()}일` : `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일`; };
export function TablesPage() {
  useV(); const [q, setQ] = useState(tq), list = tablesNow(), shown = useMemo(() => findTables(list, q), [list, q]);
  const host = (r: Rec) => S.kinds.get(r.kind)?.name || '';
  return <>
    <div className="head hfit" style={{ '--fit': '980px' } as any}><div><h1>표 모아 보기</h1><div className="sub">기록 안의 표 {list.length.toLocaleString('ko-KR')}개{shown.length !== list.length ? `, 검색된 표 ${shown.length.toLocaleString('ko-KR')}개` : ''}</div></div></div>
    <div className="body tbls">
      {list.length ? <label className="sin"><Ico k="search" /><input id="tables-in" type="text" autoComplete="off" defaultValue={tq} placeholder="표 이름이나 기록 제목으로 검색" aria-label="표 검색" onChange={e => { tq = e.target.value; setQ(tq); }} /></label> : null}
      {!list.length ? <Empty title="기록 안의 표가 아직 없습니다" action="자료실로" onAction={() => go('k/artifact')}>기록 창 아래에서 표 추가를 누르면 해당 기록에 표가 추가됩니다. 만든 표는 모두 여기에 모입니다.</Empty>
        : !shown.length ? <Empty title="검색 결과가 없습니다" action="검색어 지우기" onAction={() => { tq = ''; setQ(''); const i = document.getElementById('tables-in') as HTMLInputElement | null; if (i) { i.value = ''; i.focus(); } }}>표 이름이나 표가 들어 있는 기록의 제목으로 검색합니다.</Empty>
        : <div className="tbl-l" role="list">
          <div className="tbl-h" aria-hidden="true"><span>표</span><span>표가 들어 있는 기록</span><span>줄 수</span><span>마지막 수정 시간</span><span /></div>
          {shown.map(t => <TableItem key={t.key} t={t} host={host(t.parent)} />)}
        </div>}
    </div>
  </>;
}
function TableItem({ t, host }: { t: TableRow; host: string }) {
  const title = t.parent.title || '제목 없음';
  return <div className="tbl-i" role="listitem" data-k={t.kind.id}>
    <button className="tbl-o" onClick={() => openBig(t.kind.id, t.parent.id, t.linked)} aria-label={`${t.kind.name} 표 크게 보기, ${title}`}><Ico k="table" /><b>{t.kind.name}</b></button>
    <button className="tbl-p" onClick={() => openRec(t.parent.id)} aria-label={`${title} 기록 창 열기`}><small>{host}</small><span>{title}</span></button>
    <span className="tbl-n">{t.linked ? '연결된 기록 보기' : `${t.rows.toLocaleString('ko-KR')}줄`}</span>
    <span className="tbl-a">{ago(t.at)}</span>
    {t.linked ? <span className="tbl-x" /> : <FavStar fav={{ t: 'table', kind: t.kind.id, parent: t.parent.id }} name={`${t.kind.name} 표`} cls="tbl-x" />}
  </div>;
}
