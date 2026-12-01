// 기록 안의 표의 화면: 기록 창의 표 묶음(표 추가, 표마다 표 보기), 줄의 기록 창 위쪽의 돌아가는 길.
// 계산은 rectable.ts, 저장과 실행 취소는 store.ts(addTable, dropTable, addRow, moveTable)가 맡는다. 표는 종류 화면의 표(views.tsx의 Table)를 inline으로 다시 쓰고,
// 칸 추가와 칸 메뉴(이름, 유형, 숨기기, 차례, 선택지), 필터, 정렬, 합계 줄, 여러 줄 고치기, CSV 가져오기와 다운로드도 종류 화면의 부품을 그대로 쓴다.
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Filter, Formula, josa, Kind, Rec, relIds, Rollup, TableView, TITLE, today, VIEW_LABEL, ViewId } from './model';
import { applyFilters, filterLabel, okFilter, orGroup, REL_KEY, Sort, sortRecs } from './query';
import { allCols, ColState, colStateOf, emptyCols, orderCols, showCol } from './columns';
import { anyChecks } from './progress';
import { Board, CalendarView, ListView, newProps, QuickAdd, Table, Wall } from './views';
import { adoptTv, boardProps, CARD_FIRST, CARD_MORE, dateProps, DevState, rowInfo, sharedCount, tableExamples, tableViews, tvOf, TvPatch, withTv } from './tview';
import { checkLens, lensParts, ParsedLens, parseLens } from './lens';
import { authHeaders, useSync } from './sync';
import { Select } from './inputs';
import { FilterForm, openKindWith, PropForm } from './KindPage';
import { BulkBar, CsvImport, downloadCsv, KindMore, MoreItem } from './KindTools';
import { addRec, addRow, addTable, allRecs, childrenNow, dateEnv, dropTable, editKind, kindList, moveTable, relationsNow, rollupsOf, rowsOf, S, showToast, useV } from './store';
import { relationsOf } from './relations';
import { linkedRows, linkProp, newTableKind, PARENT, parentOf, TABLE_TPLS, TableEntry, tableIds, tablesOf, tableSort, tplFor } from './rectable';
import { go, Ico, isComposing, openRec, SAMPLE, Seg, setUI } from './ui';
import { Pop } from './inputs';
import { withTemplate } from './schema';
import { prefsOf, sortByOrder } from './prefs';
import { shownIn } from './start';
import { KNOW_KINDS } from './knowledge';
import type { Fav } from './prefs';
import { FavStar, isFav, toggleFavNow } from './FavViews';
import { IngestPanel } from './IngestViews';

const NO_RU: Rollup[] = [], NO_FX: Formula[] = [];
// 기록 창 안에서 처음 그리는 줄 수와 더 보기 한 번에 더하는 줄 수(1,000줄짜리 표가 든 기록 창도 느려지지 않게)
const FIRST = 30, MORE = 100;

/* ---------- 표마다의 보는 방법 ----------
   정렬, 필터, 그룹, 칸 설정(숨김, 순서, 합계 줄)은 기기에 둔다(jachwi-rtab-표 종류 id, 종류 화면과 같은 기준).
   보기(표, 칸반, 캘린더, 리스트, 갤러리)와 칸반을 나누는 칸, 캘린더의 날짜 칸은 표 종류의 보기 설정(Kind.tv)에 두어 다른 기기에서도 같게 보인다.
   말로 만들기나 클로드(set_view)가 정한 정렬과 필터는 표 종류에도 적히고(tv.lat), 기기는 마지막으로 따른 때(at)보다 늦은 것을 한 번 따른다(tview.ts의 adoptTv).
   있는 종류의 연결된 기록 보기(lk:종류 id)는 그 종류의 종류 화면과 따로라 보기도 기기에 둔다(view, by, date). 클로드가 그 종류의 보기를 정하면 한 번 따른다 */
interface TState extends DevState { cs: ColState }
const tmem = new Map<string, TState>(), LDEF: Sort = { key: 'date', dir: -1 };
function writeT(key: string, n: TState) {
  tmem.set(key, n);
  try { localStorage.setItem('jachwi-rtab-' + key, JSON.stringify({ sort: n.sort, filters: n.filters, ...(n.group ? { group: n.group } : {}), ...(n.at ? { at: n.at } : {}), ...(n.view ? { view: n.view, by: n.by, date: n.date } : {}), ...(emptyCols(n.cs) ? {} : { cs: n.cs }) })); } catch { /* 기억하지 못해도 동작에는 지장이 없다 */ }
}
function readTState(key: string, def: Sort, tv?: TableView, withView = false): TState {
  let s = tmem.get(key);
  if (!s) {
    let j: any = null; try { j = JSON.parse(localStorage.getItem('jachwi-rtab-' + key) || 'null'); } catch { /* 저장소를 못 쓰면 기본값으로 */ }
    s = { sort: j?.sort && typeof j.sort.key === 'string' && (j.sort.dir === 1 || j.sort.dir === -1) ? j.sort : def, filters: Array.isArray(j?.filters) ? j.filters.filter((f: any) => okFilter(f)) : [], cs: colStateOf(j?.cs),
      group: typeof j?.group === 'string' ? j.group : '', at: Number(j?.at) || 0, ...(typeof j?.view === 'string' ? { view: j.view, ...(typeof j.by === 'string' ? { by: j.by } : {}), ...(typeof j.date === 'string' ? { date: j.date } : {}) } : {}) };
    tmem.set(key, s);
  }
  const n = adoptTv(s, tv, def, withView); if (n !== s) { writeT(key, n); s = n; } // 다른 기기나 클로드가 말로 정한 정렬과 필터를 한 번 따른다
  return s;
}
function useTState(key: string, def: Sort, tv: TableView | undefined, withView: boolean): [TState, (p: Partial<TState>) => void] {
  const [, force] = useState(0), s = readTState(key, def, tv, withView);
  const set = (p: Partial<TState>) => { writeT(key, { ...tmem.get(key)!, ...p }); force(x => x + 1); };
  return [s, set];
}

// 크게 보기: 그 표의 종류 화면을 부모로 걸러 연다. 표의 필터, 정렬, 그룹, 칸 설정을 그대로 가져간다(기록 창의 표, 즐겨찾기, 표 모아 보기가 함께 쓴다).
// 보기는 기록 안의 표면 표 종류의 보기 설정을 종류 화면이 그대로 읽고, 있는 종류의 기록 보기면 기기에 둔 보기를 가져간다
export function openBig(kindId: string, parent: string, linked = false) {
  const k = S.kinds.get(kindId); if (!k) return;
  const st = readTState((linked ? 'lk:' : '') + kindId, linked ? LDEF : tableSort(k), k.tv, linked);
  openKindWith(kindId, { filters: [linked ? { key: REL_KEY, op: 'has', value: parent } : { key: PARENT, op: 'is', value: parent }, ...st.filters], ...(st.sort.key ? { sort: st.sort } : {}), view: linked ? st.view || 'table' : 'table', ...(linked && st.by ? { boardBy: st.by } : {}), group: st.group || '', cs: st.cs });
  setUI({ open: null }); go('k/' + kindId);
}

// 줄의 기록 창에서 부모로 돌아갈 때 그 표가 보이도록 자리를 기억한다
let jumpTo: string | null = null;

/* ---------- 기록 창의 표 묶음 ---------- */
// 표 추가와 자료로 표 만들기 버튼은 기록 창 아래 버튼 줄(사진 추가와 같은 줄, Sheet.tsx)에 있고, 창과 자료 넣기 칸은 표 묶음 자리에 열린다. 둘 사이는 이 작은 상태로 잇는다
let rtUi: { id: string; mode: '' | 'add' | 'data'; anchor: HTMLElement | null } = { id: '', mode: '', anchor: null };
const rtSubs = new Set<() => void>();
const setRt = (p: Partial<typeof rtUi>) => { rtUi = { ...rtUi, ...p }; rtSubs.forEach(f => f()); };
const useRt = () => useSyncExternalStore(f => { rtSubs.add(f); return () => { rtSubs.delete(f); }; }, () => rtUi);
const tablesOk = (rec: Rec) => { const k = S.kinds.get(rec.kind); return !!k && !k.sub && rec.kind !== 'ask' && rec.kind !== 'stress'; }; // 줄 안에는 표를 두지 않는다
export function RecTableButtons({ rec }: { rec: Rec }) {
  const st = useRt(), on = st.id === rec.id;
  if (!tablesOk(rec)) return null;
  return <>
    <button type="button" className="btn rt-add" aria-expanded={on && st.mode === 'add'} onClick={e => setRt(on && st.mode === 'add' ? { mode: '' } : { id: rec.id, mode: 'add', anchor: e.currentTarget })}><Ico k="table" />표 추가</button>
    <button type="button" className="btn rt-ing" aria-expanded={on && st.mode === 'data'} onClick={() => setRt(on && st.mode === 'data' ? { mode: '' } : { id: rec.id, mode: 'data', anchor: null })}><Ico k="put" />자료로 표 만들기</button>
  </>;
}
export function RecTables({ rec, before }: { rec: Rec; before: () => void }) {
  const v = useV(), st = useRt(), kind = S.kinds.get(rec.kind);
  const list = tablesOf(rec, childrenNow(), S.kinds), linked = list.some(e => e.linked);
  // 있는 종류의 기록 보기: 관계 색인이 아는 이 기록의 관계(그런 표가 있을 때만 꺼낸다)
  const rels = useMemo(() => linked ? relationsOf(relationsNow(), rec.id) : [], [v, rec.id, linked]);
  useEffect(() => { if (!jumpTo) return; const id = jumpTo; jumpTo = null; requestAnimationFrame(() => document.getElementById('rt-' + id)?.scrollIntoView({ block: 'center' })); }, [rec.id]);
  useEffect(() => () => { if (rtUi.id === rec.id) setRt({ id: '', mode: '', anchor: null }); }, [rec.id]); // 다른 기록으로 가면 닫는다
  if (!kind || !tablesOk(rec)) return null;
  const on = st.id === rec.id, adding = on && st.mode === 'add' && !!st.anchor?.isConnected, ing = on && st.mode === 'data';
  const close = () => { const a = st.anchor; setRt({ mode: '' }); a?.focus(); }, scroll = (id: string) => requestAnimationFrame(() => document.getElementById('rt-' + id)?.scrollIntoView({ block: 'nearest' }));
  if (!list.length && !ing && !adding) return null;
  return <div className="rtabs">
    {list.map((e, i) => <Block key={e.id} rec={rec} e={e} at={i} count={list.length} before={before}
      rows={e.linked ? linkedRows(rels, id => S.recs.get(id), e.kind.id) : rowsOf(rec.id, e.kind.id)} />)}
    {/* 자료로 표 만들기: 표 파일이나 글을 넣으면 칸과 유형을 알아서 정해 이 기록 안의 표로 만든다(IngestViews.tsx) */}
    {ing ? <IngestPanel key={rec.id} ctx={{ at: 'host', parent: rec.id }} onClose={() => { setRt({ mode: '' }); (document.querySelector('.sheet .rt-ing') as HTMLElement | null)?.focus(); }} onDone={scroll} /> : null}
    {adding ? <Pop anchor={st.anchor!} onClose={() => setRt({ mode: '' })} cls="menu colm rtp" title="표 추가"><AddPanel rec={rec} onData={() => setRt({ mode: 'data', anchor: null })} onClose={close} onDone={id => { setRt({ mode: '' }); scroll(id); }} /></Pop> : null}
  </div>;
}

/* ---------- 표 추가 창: 새 표(본보기), 같은 칸으로 표 추가, 있는 종류의 기록 보기 ---------- */
function AddPanel({ rec, onDone, onClose, onData }: { rec: Rec; onDone: (id: string) => void; onClose: () => void; onData: () => void }) {
  const have = new Set(tableIds(rec)), [mode, setMode] = useState<'new' | 'same' | 'link'>('new'), [tpl, setTpl] = useState(tplFor(rec.kind)), name = useRef<HTMLInputElement>(null);
  // 같은 칸으로: 다른 기록에서 쓰는 표 종류(이 기록에 이미 있는 것은 뺀다)와 쓰는 기록의 수
  const same = useMemo(() => {
    const used = new Map<string, Set<string>>(), put = (k: string, p: string) => { let s = used.get(k); if (!s) used.set(k, s = new Set()); s.add(p); };
    for (const r of allRecs()) for (const t of tableIds(r)) if (!t.startsWith('@')) put(t, r.id);
    for (const [p, m] of childrenNow()) if (S.recs.get(p) && !S.recs.get(p)!.deleted) for (const k of m.keys()) put(k, p);
    return [...used].map(([id, ps]) => ({ k: S.kinds.get(id), n: ps.size })).filter((x): x is { k: Kind; n: number } => !!x.k?.sub && !x.k.hidden && !have.has(x.k.id)).sort((a, b) => b.n - a.n);
  }, []);
  // 있는 종류의 기록 보기: 메뉴에 보이는 종류 가운데 이 기록과 연결된 기록이 있거나, 이 기록과 이어 새 기록을 만들 수 있는 종류.
  // 프로젝트 기록에서는 메모, 스크랩, 자료실, 책을 뺀다(프로젝트 화면의 지식과 연결된 기록이 이미 묶어 보여 준다)
  const link = useMemo(() => {
    const rs = relationsOf(relationsNow(), rec.id), n = new Map<string, Set<string>>(), hidden = prefsOf(S.settings).hidden;
    for (const x of rs) { const r = S.recs.get(x.id); if (!r || r.deleted) continue; let s = n.get(r.kind); if (!s) n.set(r.kind, s = new Set()); s.add(r.id); }
    return sortByOrder(kindList().filter(k => !k.hidden && !k.sub && shownIn(k.id, hidden) && !['ask', 'stress', 'inbox', 'focus'].includes(k.id) && !have.has('@' + k.id) && !(rec.kind === 'wproject' && KNOW_KINDS.includes(k.id)) && ((n.get(k.id)?.size || 0) > 0 || !!linkProp(k, rec))), prefsOf(S.settings).order)
      .map(k => ({ k, n: n.get(k.id)?.size || 0, can: !!linkProp(k, rec) }));
  }, []);
  const t = TABLE_TPLS.find(x => x.id === tpl) || TABLE_TPLS[0], box = useRef<HTMLDivElement>(null);
  useEffect(() => { (box.current?.querySelector('button, input') as HTMLElement | null)?.focus({ preventScroll: true }); }, []); // 창 안으로 초점을 옮겨 Esc가 기록 창을 닫지 않게 한다
  const make = () => { const nm = (name.current?.value || '').trim() || (t.props.length ? t.name : '표'), k = newTableKind(nm, t.props); if (addTable(rec.id, k.id, k)) { showToast(`${josa(nm, '을')} 추가했습니다. 칸을 눌러 바로 입력할 수 있습니다`, true); onDone(k.id); } };
  const reuse = (k: Kind) => { if (addTable(rec.id, k.id)) { showToast(`${k.name} 표를 같은 칸 구성으로 추가했습니다`, true); onDone(k.id); } };
  const view = (k: Kind) => { if (addTable(rec.id, '@' + k.id)) { showToast(`${k.name} 중 이 기록과 연결된 기록을 표로 보여 줍니다`, true); onDone('@' + k.id); } };
  return <div ref={box} className="cm pe rtadd" role="dialog" aria-label="표 추가" onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
    {same.length || link.length ? <Seg value={mode} label="표 추가 방법" options={[['new', '새 표'], ...(same.length ? [['same', '같은 칸 구성으로'] as ['same', string]] : []), ...(link.length ? [['link', '기존 종류'] as ['link', string]] : [])]} onChange={setMode} /> : null}
    {mode === 'new' ? <>
      <div className="rt-tpls" role="radiogroup" aria-label="본보기">{TABLE_TPLS.map(x => <button key={x.id} type="button" role="radio" className="rt-tpl" aria-checked={tpl === x.id} onClick={() => setTpl(x.id)}><b>{x.name}</b><small>{x.note}</small></button>)}</div>
      <label className="pe-r"><span>이름</span><input ref={name} key={tpl} className="pin cm-n" type="text" defaultValue={t.props.length ? t.name : ''} placeholder="표 이름, 예: 회차별 자료" aria-label="표 이름" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); make(); } }} /></label>
      <div className="pe-b"><button type="button" className="btn p sm" onClick={make}>표 추가</button></div>
      <button type="button" className="lk rt-data" onClick={onData}><b><Ico k="put" />자료로 만들기</b><span>CSV, 엑셀, 글을 넣으면 칸과 유형을 알아서 정합니다</span></button></>
      : mode === 'same' ? <div className="rt-list">{same.map(x => <button key={x.k.id} type="button" className="lk" onClick={() => reuse(x.k)}><b>{x.k.name}</b><span>칸 {x.k.props.length}개, 기록 {x.n}건에서 사용</span></button>)}
        <p className="note-ex">칸 구성은 함께 사용하고 줄은 기록마다 따로 표시됩니다. 한 곳에서 칸을 바꾸면 다른 기록의 표에도 반영됩니다.</p></div>
      : <div className="rt-list">{link.map(x => <button key={x.k.id} type="button" className="lk" onClick={() => view(x.k)}><b>{x.k.name}</b><span>{x.n ? `연결된 기록 ${x.n}건` : '아직 연결된 기록 없음'}{x.can ? ', 여기서 새로 추가할 수 있음' : ''}</span></button>)}
        <p className="note-ex">관계 속성, 본문의 [[제목]] 연결처럼 이 기록과 연결된 기록만 표로 보여 줍니다. 표에서 빼도 기록은 삭제되지 않습니다.</p></div>}
  </div>;
}

/* ---------- 표 하나 ---------- */
// 보기마다의 작은 그림(더보기 메뉴)
const VICON: Partial<Record<ViewId, string>> = { table: 'table', board: 'grid', calendar: 'cal', list: 'menu', wall: 'photo' };
function Block({ rec, e, rows, at, count, before }: { rec: Rec; e: TableEntry; rows: Rec[]; at: number; count: number; before: () => void }) {
  const k = e.kind, key = (e.linked ? 'lk:' : '') + k.id, [st, set] = useTState(key, e.linked ? LDEF : tableSort(k), k.tv, e.linked);
  const [limit, setLimit] = useState(FIRST), [pin, setPin] = useState<Set<string>>(() => new Set()), [sel, setSel] = useState<Set<string> | null>(null), [fk, setFk] = useState('title'), [panel, setPanel] = useState<'' | 'filter' | 'prop' | 'csv' | 'name' | 'del' | 'ing' | 'words'>('');
  const props = k.props, all = useMemo(() => [TITLE, ...props], [props]), rollups = k.rollups || NO_RU, formulas = k.formulas || NO_FX;
  const chk = useMemo(() => anyChecks(rows), [rows]), every = useMemo(() => allCols(props, rollups, formulas, chk), [props, rollups, formulas, chk]), csKey = JSON.stringify(st.cs), shown = useMemo(() => orderCols(every, st.cs), [every, csKey]);
  // 보기: 이 표에서 쓸 수 있는 보기(칸반은 선택 칸, 캘린더는 날짜 칸, 갤러리는 사진이 있을 때)와 지금 보기, 칸반을 나누는 칸, 캘린더의 날짜 칸
  const photos = useMemo(() => rows.some(r => r.photos.length > 0), [rows]), views = useMemo(() => tableViews(k, photos), [props, k.cover, photos]);
  const now = tvOf(k, views, e.linked ? { v: st.view, by: st.by, date: st.date } : k.tv), view = now.v, selects = boardProps(k), dates = dateProps(k), byProp = selects.find(p => p.key === now.by);
  const ru = (rollups.length || formulas.length) && view === 'table' ? rollupsOf(k.id) : null, fKey = JSON.stringify(st.filters);
  const groupBy = st.group ? props.find(p => p.key === st.group && ['select', 'rating', 'date', 'check'].includes(p.type)) : undefined;
  const recs = useMemo(() => {
    const f = applyFilters(rows, st.filters, { ...dateEnv(k.id), props: all }), key = st.sort.key;
    if (!key) return st.sort.dir === 1 ? f : [...f].reverse(); // 만든 차례
    if (key.startsWith('ru:')) { const kk = key.slice(3), m = rollupsOf(k.id); return sortRecs(f, st.sort, all, r => m?.get(r.id)?.[kk]); }
    if (all.find(p => p.key === key)?.type === 'rel') return sortRecs(f, st.sort, all, r => relIds(r.props[key]).map(id => S.recs.get(id)?.title || '').join(', '));
    return sortRecs(f, st.sort, all);
  }, [rows, st.sort.key, st.sort.dir, fKey, all]);
  const onSort = (key: string, dir?: 1 | -1) => set({ sort: dir ? { key, dir } : st.sort.key === key ? { key, dir: (st.sort.dir * -1) as 1 | -1 } : { key, dir: 1 } });
  // 새 줄: 부모가 저절로 이어진다. 회차 칸이 있으면 다음 회차를 미리 적는다. 있는 종류의 기록 보기는 이 기록과 이을 칸이 분명할 때만 둔다(rectable.ts의 linkProp)
  const lp = e.linked ? linkProp(k, rec) : null;
  // 방금 만든 줄은 정렬 때문에 처음 몇 줄 밖으로 밀려도 보이게 둔다(pin)
  const keep = (r: Rec) => { setPin(s => new Set(s).add(r.id)); return r; };
  const nextNo = () => props.some(p => p.key === 'no' && p.type === 'number') ? Math.max(0, ...rows.map(r => Number(r.props.no) || 0)) + 1 : null;
  const onNew = !e.linked ? () => { const no = nextNo(); return keep(addRow(k.id, rec.id, no ? { props: { no } } : {})); }
    : lp ? () => keep(addRec(k.id, withTemplate(k, { props: { ...newProps(k), [lp.key]: lp.value } }))) : null;
  // 칸반의 칸, 캘린더의 날짜, 리스트의 끝에서 제목 한 줄로 새 줄을 만든다(그 칸이나 날짜의 값이 들어간다)
  const addTitled = !e.linked ? (title: string, extra: Record<string, any>) => { const no = nextNo(); keep(addRow(k.id, rec.id, { title, props: { ...(no ? { no } : {}), ...extra } })); }
    : lp ? (title: string, extra: Record<string, any>) => { keep(addRec(k.id, withTemplate(k, { title, props: { ...newProps(k), [lp.key]: lp.value, ...extra } }))); } : null;
  const unit = e.linked ? '건' : '줄', hidden = every.filter(c => st.cs.hide?.includes(c.id));
  const big = () => { before(); openBig(k.id, rec.id, e.linked); };
  // 즐겨찾기: 기록 안의 표만(있는 종류의 기록 보기는 넣지 않는다)
  const fav: Fav | null = e.linked ? null : { t: 'table', kind: k.id, parent: rec.id }, faved = !!fav && isFav(fav);
  const host = S.kinds.get(rec.kind), nums = props.filter(p => p.type === 'number' && p.key !== 'no').slice(0, 3);
  const hasSum = (fn: 'count' | 'sum', of?: string) => (host?.rollups || []).some(d => d.from === k.id && 'prop' in d.link && d.link.prop === PARENT && d.fn === fn && (d.of || '') === (of || ''));
  const addSum = (fn: 'count' | 'sum', of?: string) => { if (!host) return; const pn = props.find(p => p.key === of)?.name || '', d: Rollup = { key: 'ru' + Date.now().toString(36), name: (fn === 'count' ? `${k.name} 줄 수` : `${k.name} ${pn} 합계`).slice(0, 24), from: k.id, link: { prop: PARENT }, fn, ...(of ? { of } : {}) };
    editKind(host.id, x => ({ ...x, rollups: [...(x.rollups || []), d] }), `${host.name} 기록의 속성에 ${josa(d.name, '을')} 표시합니다. ${host.name} 표 보기에서 계산 칸으로도 볼 수 있습니다`); };
  // 보기 설정 바꾸기. 기록 안의 표는 표 종류에 적어 다른 기기와 같은 칸 구성을 쓰는 기록이 함께 쓰고(실행 취소 한 번), 있는 종류의 기록 보기는 이 기기에만 둔다.
  // dev: 말로 정한 정렬과 필터. 이 기기에는 바로 넣고, 실행 취소하면 함께 되돌린다
  const shared = e.linked ? 1 : sharedCount(k.id, allRecs(), childrenNow(), id => !!S.recs.get(id) && !S.recs.get(id)!.deleted);
  const setTv = (p: TvPatch, msg: string, dev?: Partial<TState>) => {
    if (e.linked) { set({ ...(p.v ? { view: p.v } : {}), ...(p.by ? { by: p.by } : {}), ...(p.date ? { date: p.date } : {}), ...dev }); if (dev || p.v) showToast(msg); return; }
    const t = Date.now(), prev = { ...tmem.get(key)! };
    if (dev) set({ ...dev, at: t });
    editKind(k.id, x => withTv(x, p, t), msg + (shared > 1 ? ` 같은 칸 구성을 쓰는 기록 ${shared}건에도 적용됩니다` : ''), dev ? () => writeT(key, prev) : undefined);
  };
  const pickView = (v: ViewId) => { if (v !== view) setTv({ v }, `보기를 ${josa(VIEW_LABEL[v], '으로')} 바꿨습니다.`); };
  const pickBy = (b: string) => { if (b !== now.by) setTv({ v: 'board', by: b }, `${props.find(p => p.key === b)?.name || ''} 칸을 기준으로 칸반을 나눕니다.`); };
  const pickDate = (d: string) => { if (d !== now.date) setTv({ v: 'calendar', date: d }, `캘린더의 날짜 기준으로 ${josa(props.find(p => p.key === d)?.name || '', '을')} 사용합니다.`); };
  // 말로 만들기: 해석한 보기, 칸, 필터, 정렬을 한 번에 적용한다
  const applyWords = (l: ParsedLens) => {
    const lens = l.filters.length || l.sort || l.group ? { ...(l.filters.length ? { filters: l.filters } : {}), ...(l.sort ? { sort: l.sort } : {}), ...(l.group ? { group: l.group } : {}) } : undefined;
    const p: TvPatch = { ...(l.view ? { v: l.view } : {}), ...(l.by ? { by: l.by } : {}), ...(l.date ? { date: l.date } : {}), ...(lens ? { lens } : {}) };
    setTv(p, `${lensParts(l, props, x => S.kinds.get(x)?.name, x => S.recs.get(x)?.title).join(', ')} 보기를 적용했습니다.`, lens ? { ...(lens.filters ? { filters: lens.filters } : {}), ...(lens.sort ? { sort: lens.sort } : {}), ...(lens.group ? { group: lens.group } : {}) } : undefined);
  };
  const vhead = shared > 1 ? `기록 ${shared}건이 함께 쓰는 보기` : '보기';
  const viewItems: MoreItem[] = [
    ...views.map((v, i) => ({ label: VIEW_LABEL[v], icon: VICON[v] || 'grid', on: v === view, run: () => pickView(v), ...(i === 0 ? { head: vhead } : {}) })),
    ...(view === 'board' && selects.length > 1 ? selects.map(p => ({ label: `칸반 기준: ${p.name}`, icon: 'grid', on: p.key === now.by, run: () => pickBy(p.key) })) : []),
    ...(view === 'calendar' && dates.length > 1 ? dates.map(p => ({ label: `날짜 칸: ${p.name}`, icon: 'cal', on: p.key === now.date, run: () => pickDate(p.key) })) : []),
    { label: '말로 만들기', icon: 'say', run: () => setPanel('words') },
  ];
  const tools: MoreItem[] = [
    ...(recs.length && view === 'table' ? [{ label: sel ? '여러 줄 선택 끝내기' : '여러 줄 선택', icon: 'check', run: () => setSel(sel ? null : new Set()) }] : []),
    ...(recs.length ? [{ label: 'CSV 다운로드', icon: 'down', run: () => downloadCsv(k, k.name, recs, shown, rollupsOf(k.id)) }] : []),
    ...(!e.linked ? [{ label: '자료로 줄 추가', icon: 'put', run: () => setPanel('ing') }, { label: 'CSV 가져오기', icon: 'up', run: () => setPanel('csv') }] : []),
    ...(hidden.length && view === 'table' ? [{ label: `숨긴 칸 ${hidden.length}개 다시 보기`, icon: 'eye', run: () => set({ cs: { ...st.cs, hide: [] } }) }] : []),
    ...(!e.linked ? [{ label: '표 이름 바꾸기', icon: 'tune', run: () => setPanel('name') }] : []),
    ...(!e.linked && host && !hasSum('count') ? [{ label: '기록 속성에 줄 수 표시', icon: 'plus', run: () => addSum('count') }] : []),
    ...(!e.linked && host ? nums.filter(p => !hasSum('sum', p.key)).map(p => ({ label: `기록 속성에 ${p.name} 합계 표시`, icon: 'plus', run: () => addSum('sum', p.key) })) : []),
    ...(at > 0 ? [{ label: '위로 이동', icon: 'up', run: () => moveTable(rec.id, e.id, -1) }] : []),
    ...(at < count - 1 ? [{ label: '아래로 이동', icon: 'down', run: () => moveTable(rec.id, e.id, 1) }] : []),
    { label: e.linked ? '표에서 빼기' : '표 삭제', icon: 'trash', run: () => rows.length && !e.linked ? setPanel('del') : drop() },
  ];
  const more: MoreItem[] = [
    { label: '크게 보기', icon: 'table', run: big },
    ...(fav ? [{ label: faved ? '즐겨찾기에서 제거' : '즐겨찾기에 추가', icon: faved ? 'starf' : 'star', run: () => toggleFavNow(fav, k.name) }] : []),
    ...viewItems, ...tools.map((x, i) => i === 0 ? { ...x, head: '표' } : x),
  ];
  const drop = () => { const n = dropTable(rec.id, e.id); setPanel(''); showToast(e.linked ? `${k.name} 표를 뺐습니다. 기록은 삭제되지 않았습니다` : n ? `${k.name} 표와 줄 ${n.toLocaleString('ko-KR')}줄을 삭제했습니다` : `${k.name} 표를 삭제했습니다`, true); };
  const rename = (v: string) => { const t = v.trim().slice(0, 24); setPanel(''); if (t && t !== k.name) editKind(k.id, x => ({ ...x, name: t }), `표 이름을 ${josa(t, '으로')} 바꿨습니다`); };
  const empty = rows.length ? <p className="note-ex rtb-e">조건에 맞는 {unit}이 없습니다. <button type="button" className="btn sm q" onClick={() => set({ filters: [] })}>필터 지우기</button></p>
    : <p className="note-ex rtb-e">{e.linked ? `이 기록과 연결된 ${k.name} 기록이 없습니다.${lp ? ` ${josa(`새 ${k.name}`, '을')} 누르면 ${lp.name} 칸에 이 기록이 들어간 채로 만들어집니다.` : ''}` : '아직 줄이 없습니다. 새 줄을 눌러 바로 입력할 수 있습니다.'}</p>;
  const info = useCallback((r: Rec) => rowInfo(k, r, [now.by]), [props, now.by]), listInfo = useCallback((r: Rec) => rowInfo(k, r), [props]);
  const newLabel = e.linked ? `새 ${k.name}` : '새 줄', addEnd = addTitled ? <QuickAdd label={newLabel} onAdd={t => addTitled(t, {})} /> : null;
  return <section className={'rtb' + (e.linked ? ' rtl' : '')} id={'rt-' + e.id} data-view={view} aria-label={`표 ${k.name}`} onKeyDown={ev => { if (ev.key === 'Escape' && !isComposing(ev) && (sel || panel)) { ev.stopPropagation(); setSel(null); setPanel(''); } }}>
    <div className="rtb-h"><Ico k="table" /><b className="rtb-t">{k.name}</b><span className="rtb-n">{e.linked ? `연결된 기록 ${rows.length.toLocaleString('ko-KR')}건` : `${rows.length.toLocaleString('ko-KR')}줄`}{recs.length !== rows.length ? `, 조건에 맞는 ${recs.length.toLocaleString('ko-KR')}${unit}` : ''}</span>
      {views.length > 1 ? <div className="rtv"><Seg value={view} label={`${k.name} 표의 보기`} options={views.map(v => [v, VIEW_LABEL[v]] as [ViewId, string])} onChange={pickView} /></div> : null}
      <div className="rtb-x">
        {view === 'board' && selects.length > 1 ? <Select cls="tool" prefix="칸 기준" label="칸반을 나눌 기준" value={now.by} options={selects.map(p => [p.key, p.name] as [string, string])} onChange={v => v && pickBy(v)} /> : null}
        {view === 'calendar' && dates.length > 1 ? <Select cls="tool" prefix="날짜 칸" label="캘린더의 날짜 칸" value={now.date} options={dates.map(p => [p.key, p.name] as [string, string])} onChange={v => v && pickDate(v)} /> : null}
        <button type="button" className="tool" aria-expanded={panel === 'filter'} onClick={() => setPanel(panel === 'filter' ? '' : 'filter')}>필터</button>
        {st.filters.map((f, i) => <button key={i} type="button" className="fchip" title="필터 삭제" onClick={() => set({ filters: st.filters.filter((_, j) => j !== i) })}>{filterLabel(f, all, x => S.kinds.get(x)?.name, x => S.recs.get(x)?.title)}<Ico k="x" /></button>)}
        {groupBy && (view === 'table' || view === 'list') ? <button type="button" className="fchip" title="그룹 해제" onClick={() => set({ group: '' })}>{groupBy.name}별 그룹<Ico k="x" /></button> : null}
        <button type="button" className="tool rtw" aria-label="말로 만들기" title="말로 만들기" aria-expanded={panel === 'words'} onClick={() => setPanel(panel === 'words' ? '' : 'words')}><Ico k="say" /></button>
        {fav ? <FavStar fav={fav} name={`${k.name} 표`} /> : null}<KindMore items={more} /></div></div>
    {panel === 'words' ? <TableWords k={k} views={views} linked={e.linked} onApply={applyWords} onClose={() => setPanel('')} /> : null}
    {panel === 'filter' ? <FilterForm all={all} fk={fk} setFk={setFk} canOr={st.filters.length > 0} onAdd={(f, or) => { const fs = st.filters; set({ filters: or && fs.length ? [...fs.slice(0, -1), orGroup([fs[fs.length - 1], f])] : [...fs, f] }); setPanel(''); }} onClose={() => setPanel('')} /> : null}
    {panel === 'prop' ? <PropForm kind={k} hidden={hidden} onShow={id => set({ cs: showCol(st.cs, id) })} onClose={() => setPanel('')} /> : null}
    {panel === 'csv' ? <CsvImport kind={k} fixed={{ [PARENT]: rec.id }} onClose={() => setPanel('')} /> : null}
    {panel === 'ing' ? <IngestPanel ctx={{ at: 'into', kind: k.id, parent: rec.id }} onClose={() => setPanel('')} /> : null}
    {panel === 'name' ? <div className="form"><input autoFocus className="pin" type="text" defaultValue={k.name} aria-label="표 이름" onBlur={ev => rename(ev.target.value)} onKeyDown={ev => { if (!isComposing(ev) && ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }} />{(() => { const n = sharedBy(k.id); return n > 1 ? <span className="note-ex">이 표의 칸 구성을 기록 {n}건이 함께 씁니다. 이름도 함께 바뀝니다.</span> : null; })()}</div> : null}
    {panel === 'del' ? <div className="form rtb-del"><span className="note-ex">{k.name} 표와 줄 {rows.length.toLocaleString('ko-KR')}줄을 삭제합니다. 실행 취소로 되돌릴 수 있습니다.</span><button type="button" className="btn p sm" onClick={drop}>삭제</button><button type="button" className="btn sm" onClick={() => setPanel('')}>취소</button></div> : null}
    {view === 'table' ? <Table inline recs={recs} cols={shown} every={every} kind={k} groupBy={groupBy} sort={st.sort} onSort={onSort} onAddProp={() => setPanel(panel === 'prop' ? '' : 'prop')} ru={ru}
      filters={e.linked ? undefined : [{ key: PARENT, op: 'is', value: rec.id }, ...st.filters]} empty={empty} cs={st.cs} onCols={cs => set({ cs })} sel={sel} onSel={setSel}
      limit={limit} pin={pin} onMore={() => setLimit(l => l + MORE)} {...(onNew ? { onNew } : { noNew: true })} newLabel={newLabel} unit={unit} />
      // 칸반과 캘린더는 줄이 없어도 칸과 날짜를 그려 그 자리에서 새 줄을 추가할 수 있게 한다(필터로 모두 걸렀으면 안내를 함께 보인다)
      : view === 'board' ? <>{rows.length && !recs.length ? empty : null}<Board inline recs={recs} by={byProp} info={info} unit={unit} {...(addTitled && byProp ? { onNew: (v: string | null, t: string) => addTitled(t, v == null ? {} : { [byProp.key]: v }) } : {})} /></>
      : view === 'calendar' ? <>{rows.length && !recs.length ? empty : null}<CalendarView inline recs={recs} kind={k} dateKey={now.date} memKey={`rt:${key}:${rec.id}`} unit={unit} {...(addTitled ? { onNew: (d: string, t: string) => addTitled(t, { [now.date]: d }) } : {})} /></>
      : !recs.length ? <>{empty}{addEnd}</>
      : view === 'wall' ? <><Wall recs={recs} limit={limit} onMore={() => setLimit(l => l + CARD_MORE)} unit={unit} />{addEnd}</>
      : <><ListView recs={recs} groupBy={groupBy} limit={limit} onMore={() => setLimit(l => l + CARD_MORE)} info={listInfo} unit={unit} />{addEnd}</>}
    {sel && view === 'table' ? <BulkBar kind={k} sel={sel} recs={recs} onSel={setSel} /> : null}
  </section>;
}

/* ---------- 기록 안의 표의 말로 만들기 ----------
   "상태별 칸반으로 보여 줘", "날짜로 캘린더", "금액 큰 순으로", "완료 안 된 것만", "이번 달 것만 표로"처럼 적으면 기기 안의 규칙(lens.ts의 parseLens)이 먼저 해석하고
   해석한 결과(보기, 나누는 칸, 필터, 정렬)를 한 줄로 보여 준 뒤 적용한다. 규칙이 못 알아들은 말만 서버(/api/parse)를 거쳐 클로드에게 넘긴다.
   클로드에게는 그 표의 칸 이름과 유형과 선택지, 쓸 수 있는 보기만 주고(기록의 값은 주지 않는다) 받은 답은 checkLens로 다시 검사한다 */
function TableWords({ k, views, linked, onApply, onClose }: { k: Kind; views: ViewId[]; linked: boolean; onApply: (l: ParsedLens) => void; onClose: () => void }) {
  const sync = useSync(), [q, setQ] = useState(''), [ai, setAi] = useState<{ q: string; lens?: ParsedLens; error?: string } | null>(null), [busy, setBusy] = useState(false), ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const like = useMemo(() => ({ id: k.id, name: k.name, props: k.props, views }), [k, views]), T = today();
  const rule = useMemo(() => q.trim() ? parseLens(q, like, { today: T }) : null, [q, like, T]);
  const fromAi = ai?.q === q ? ai : null, lens = fromAi?.lens || rule, off = SAMPLE || sync === 'off';
  const needAi = !!q.trim() && !fromAi && !rule?.viewNo && (!rule || rule.unknown.length > 0);
  const parts = lens ? lensParts(lens, k.props, x => S.kinds.get(x)?.name, x => S.recs.get(x)?.title) : [];
  const exs = useMemo(() => tableExamples(k, views), [k, views]);
  const apply = () => { if (!lens || lens.viewNo || (!parts.length)) return; onApply(lens); onClose(); };
  const ask = async () => { if (busy || !q.trim()) return; setBusy(true); const asked = q;
    try { const r = await fetch('/api/parse', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ what: 'lens', text: asked, kind: k.id, views, linked }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) setAi({ q: asked, error: j.error || '클로드의 해석을 받지 못했습니다. 서버가 켜져 있고 클로드에 연결되어 있는지 확인해 주세요.' });
      else if (j.raw) { const c = checkLens(j.raw, like); setAi('error' in c ? { q: asked, error: c.error } : { q: asked, lens: c }); } // 서버가 검사한 것을 화면에서도 한 번 더 검사한다
      else setAi({ q: asked, error: j.error || '해석하지 못했습니다' });
    } catch { setAi({ q: asked, error: '요청을 보내지 못했습니다. 서버가 켜져 있는지 확인해 주세요.' }); }
    setBusy(false); };
  const no = lens?.viewNo, noWhy = no === 'board' ? '선택 칸이 있어야 칸반으로 나눌 수 있습니다' : no === 'calendar' ? '날짜 칸이 있어야 캘린더로 볼 수 있습니다' : no === 'wall' ? '사진이 있는 줄이 있어야 갤러리로 볼 수 있습니다' : '';
  return <div className="form col words rtwd">
    <input ref={ref} className="kin" type="text" autoComplete="off" value={q} aria-label="말로 만들기" placeholder={`예: ${exs[0] || '이번 달 것만 표로'}`} onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); if (lens && !lens.viewNo && !needAi) apply(); else if (needAi && !off) ask(); else if (lens && !lens.viewNo) apply(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } }} />
    {!q.trim() ? <div className="wex"><span className="note-ex">보기, 필터, 정렬을 말로 입력하면 해석한 결과를 먼저 보여 줍니다. 눌러서 입력</span>{exs.map(x => <button key={x} type="button" className="tool" onClick={() => { setQ(x); ref.current?.focus(); }}>{x}</button>)}</div> : null}
    {q.trim() ? <div className="kpv wpv" aria-live="polite">
      {no ? <span className="note-ex">{VIEW_LABEL[no]} 보기는 이 표에서 사용할 수 없습니다. {noWhy}.</span>
        : lens && parts.length ? <><b>해석</b><span className="wline">{parts.join(', ')}</span>{lens.unknown.length ? <span className="wun">알아듣지 못한 말: {lens.unknown.join(', ')}</span> : null}</>
        : <span className="note-ex">{fromAi?.error || '아직 이해하지 못했습니다. "상태별 칸반으로", "금액 큰 순으로", "완료 안 된 것만"처럼 입력해 보세요.'}</span>}
      {fromAi?.lens ? <span className="note-ex">클로드가 해석했습니다.</span> : null}</div> : null}
    {q.trim() ? <div className="btns">
      {lens && !no && parts.length ? <button type="button" className="btn p" onClick={apply}>적용</button> : null}
      {needAi ? (off ? <span className="note-ex">{SAMPLE ? '샘플에서는 정해진 규칙으로 해석할 수 있는 말만 사용할 수 있습니다. 맥에서 실행한 앱에서는 해석하지 못한 말을 클로드가 해석합니다.' : '서버가 켜져 있으면 해석하지 못한 말을 클로드가 해석합니다.'}</span>
        : <button type="button" className="btn" disabled={busy} onClick={ask}>{busy ? '클로드가 해석하고 있습니다' : '클로드에게 해석 요청'}</button>) : null}
      <button type="button" className="btn q" onClick={onClose}>닫기</button></div> : null}
  </div>;
}
// 이 표 종류를 쓰는 기록의 수(이름을 바꾸면 함께 바뀐다는 안내)
function sharedBy(kindId: string): number { let n = 0; for (const [p, m] of childrenNow()) if (m.has(kindId) && S.recs.get(p) && !S.recs.get(p)!.deleted) n++; for (const r of allRecs()) if (tableIds(r).includes(kindId) && !childrenNow().get(r.id)?.has(kindId)) n++; return n; }

/* ---------- 줄의 기록 창: 부모로 돌아가는 길 ---------- */
export function RowTrail({ rec, before }: { rec: Rec; before: () => void }) {
  const k = S.kinds.get(rec.kind); if (!k?.sub) return null;
  const p = parentOf(rec), h = p ? S.recs.get(p) : undefined;
  return <div className="rtrail">{h && !h.deleted ? <button type="button" className="btn sm" onClick={() => { before(); jumpTo = rec.kind; openRec(h.id); }}><Ico k="left" />{h.title || '제목 없음'}</button> : <span className="note-ex">이 줄이 속한 기록을 찾을 수 없습니다</span>}<span className="note-ex">{k.name} 표의 줄</span></div>;
}
