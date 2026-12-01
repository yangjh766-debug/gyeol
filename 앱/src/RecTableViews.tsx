// 기록 안의 표의 화면: 기록 창의 표 묶음(표 추가, 표마다 표 보기), 줄의 기록 창 위쪽의 돌아가는 길.
// 계산은 rectable.ts, 저장과 실행 취소는 store.ts(addTable, dropTable, addRow, moveTable)가 맡는다. 표는 종류 화면의 표(views.tsx의 Table)를 inline으로 다시 쓰고,
// 칸 추가와 칸 메뉴(이름, 유형, 숨기기, 차례, 선택지), 필터, 정렬, 합계 줄, 여러 줄 고치기, CSV 가져오기와 다운로드도 종류 화면의 부품을 그대로 쓴다.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Filter, Formula, josa, Kind, Rec, relIds, Rollup, TITLE } from './model';
import { applyFilters, filterLabel, okFilter, orGroup, REL_KEY, Sort, sortRecs } from './query';
import { allCols, ColState, colStateOf, emptyCols, orderCols, showCol } from './columns';
import { anyChecks } from './progress';
import { newProps, Table } from './views';
import { FilterForm, openKindWith, PropForm } from './KindPage';
import { BulkBar, CsvImport, downloadCsv, KindMore, MoreItem } from './KindTools';
import { addRec, addRow, addTable, allRecs, childrenNow, dateEnv, dropTable, editKind, kindList, moveTable, relationsNow, rollupsOf, rowsOf, S, showToast, useV } from './store';
import { relationsOf } from './relations';
import { linkedRows, linkProp, newTableKind, PARENT, parentOf, TABLE_TPLS, TableEntry, tableIds, tablesOf, tableSort, tplFor } from './rectable';
import { go, Ico, isComposing, openRec, Seg, setUI } from './ui';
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

/* ---------- 표마다의 보는 방법(정렬, 필터, 칸 설정). 기기에 둔다(종류 화면과 같은 기준) ---------- */
interface TState { sort: Sort; filters: Filter[]; cs: ColState }
const tmem = new Map<string, TState>();
function readTState(key: string, def: Sort): TState {
  let s = tmem.get(key);
  if (!s) {
    let j: any = null; try { j = JSON.parse(localStorage.getItem('jachwi-rtab-' + key) || 'null'); } catch { /* 저장소를 못 쓰면 기본값으로 */ }
    s = { sort: j?.sort && typeof j.sort.key === 'string' && (j.sort.dir === 1 || j.sort.dir === -1) ? j.sort : def, filters: Array.isArray(j?.filters) ? j.filters.filter((f: any) => okFilter(f)) : [], cs: colStateOf(j?.cs) };
    tmem.set(key, s);
  }
  return s;
}
function useTState(key: string, def: Sort): [TState, (p: Partial<TState>) => void] {
  const [, force] = useState(0), s = readTState(key, def);
  const set = (p: Partial<TState>) => { const n = { ...tmem.get(key)!, ...p }; tmem.set(key, n); try { localStorage.setItem('jachwi-rtab-' + key, JSON.stringify({ sort: n.sort, filters: n.filters, ...(emptyCols(n.cs) ? {} : { cs: n.cs }) })); } catch { /* 기억하지 못해도 동작에는 지장이 없다 */ } force(x => x + 1); };
  return [s, set];
}

// 크게 보기: 그 표의 종류 화면을 부모로 걸러 연다. 표의 필터, 정렬, 칸 설정을 그대로 가져간다(기록 창의 표, 즐겨찾기, 표 모아 보기가 함께 쓴다)
export function openBig(kindId: string, parent: string, linked = false) {
  const k = S.kinds.get(kindId); if (!k) return;
  const st = readTState((linked ? 'lk:' : '') + kindId, linked ? { key: 'date', dir: -1 } : tableSort(k));
  openKindWith(kindId, { filters: [linked ? { key: REL_KEY, op: 'has', value: parent } : { key: PARENT, op: 'is', value: parent }, ...st.filters], ...(st.sort.key ? { sort: st.sort } : {}), view: 'table', cs: st.cs });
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
function Block({ rec, e, rows, at, count, before }: { rec: Rec; e: TableEntry; rows: Rec[]; at: number; count: number; before: () => void }) {
  const k = e.kind, [st, set] = useTState((e.linked ? 'lk:' : '') + k.id, e.linked ? { key: 'date', dir: -1 } : tableSort(k));
  const [limit, setLimit] = useState(FIRST), [pin, setPin] = useState<Set<string>>(() => new Set()), [sel, setSel] = useState<Set<string> | null>(null), [fk, setFk] = useState('title'), [panel, setPanel] = useState<'' | 'filter' | 'prop' | 'csv' | 'name' | 'del' | 'ing'>('');
  const props = k.props, all = useMemo(() => [TITLE, ...props], [props]), rollups = k.rollups || NO_RU, formulas = k.formulas || NO_FX;
  const chk = useMemo(() => anyChecks(rows), [rows]), every = useMemo(() => allCols(props, rollups, formulas, chk), [props, rollups, formulas, chk]), csKey = JSON.stringify(st.cs), shown = useMemo(() => orderCols(every, st.cs), [every, csKey]);
  const ru = rollups.length || formulas.length ? rollupsOf(k.id) : null, fKey = JSON.stringify(st.filters);
  const recs = useMemo(() => {
    const f = applyFilters(rows, st.filters, { ...dateEnv(k.id), props: all }), key = st.sort.key;
    if (!key) return st.sort.dir === 1 ? f : [...f].reverse(); // 만든 차례
    if (key.startsWith('ru:')) { const kk = key.slice(3); return sortRecs(f, st.sort, all, r => ru?.get(r.id)?.[kk]); }
    if (all.find(p => p.key === key)?.type === 'rel') return sortRecs(f, st.sort, all, r => relIds(r.props[key]).map(id => S.recs.get(id)?.title || '').join(', '));
    return sortRecs(f, st.sort, all);
  }, [rows, st.sort.key, st.sort.dir, fKey, all, ru]);
  const onSort = (key: string, dir?: 1 | -1) => set({ sort: dir ? { key, dir } : st.sort.key === key ? { key, dir: (st.sort.dir * -1) as 1 | -1 } : { key, dir: 1 } });
  // 새 줄: 부모가 저절로 이어진다. 회차 칸이 있으면 다음 회차를 미리 적는다. 있는 종류의 기록 보기는 이 기록과 이을 칸이 분명할 때만 둔다(rectable.ts의 linkProp)
  const lp = e.linked ? linkProp(k, rec) : null;
  // 방금 만든 줄은 정렬 때문에 처음 몇 줄 밖으로 밀려도 보이게 둔다(pin)
  const keep = (r: Rec) => { setPin(s => new Set(s).add(r.id)); return r; };
  const onNew = !e.linked ? () => { const no = props.some(p => p.key === 'no' && p.type === 'number') ? Math.max(0, ...rows.map(r => Number(r.props.no) || 0)) + 1 : null; return keep(addRow(k.id, rec.id, no ? { props: { no } } : {})); }
    : lp ? () => keep(addRec(k.id, withTemplate(k, { props: { ...newProps(k), [lp.key]: lp.value } }))) : null;
  const unit = e.linked ? '건' : '줄', hidden = every.filter(c => st.cs.hide?.includes(c.id));
  const big = () => { before(); openBig(k.id, rec.id, e.linked); };
  // 즐겨찾기: 기록 안의 표만(있는 종류의 기록 보기는 넣지 않는다)
  const fav: Fav | null = e.linked ? null : { t: 'table', kind: k.id, parent: rec.id }, faved = !!fav && isFav(fav);
  const host = S.kinds.get(rec.kind), nums = props.filter(p => p.type === 'number' && p.key !== 'no').slice(0, 3);
  const hasSum = (fn: 'count' | 'sum', of?: string) => (host?.rollups || []).some(d => d.from === k.id && 'prop' in d.link && d.link.prop === PARENT && d.fn === fn && (d.of || '') === (of || ''));
  const addSum = (fn: 'count' | 'sum', of?: string) => { if (!host) return; const pn = props.find(p => p.key === of)?.name || '', d: Rollup = { key: 'ru' + Date.now().toString(36), name: (fn === 'count' ? `${k.name} 줄 수` : `${k.name} ${pn} 합계`).slice(0, 24), from: k.id, link: { prop: PARENT }, fn, ...(of ? { of } : {}) };
    editKind(host.id, x => ({ ...x, rollups: [...(x.rollups || []), d] }), `${host.name} 기록의 속성에 ${josa(d.name, '을')} 표시합니다. ${host.name} 표 보기에서 계산 칸으로도 볼 수 있습니다`); };
  const more: MoreItem[] = [
    { label: '크게 보기', icon: 'table', run: big },
    ...(fav ? [{ label: faved ? '즐겨찾기에서 제거' : '즐겨찾기에 추가', icon: faved ? 'starf' : 'star', run: () => toggleFavNow(fav, k.name) }] : []),
    ...(recs.length ? [{ label: sel ? '여러 줄 선택 끝내기' : '여러 줄 선택', icon: 'check', run: () => setSel(sel ? null : new Set()) }] : []),
    ...(recs.length ? [{ label: 'CSV 다운로드', icon: 'down', run: () => downloadCsv(k, k.name, recs, shown, ru) }] : []),
    ...(!e.linked ? [{ label: '자료로 줄 추가', icon: 'put', run: () => setPanel('ing') }, { label: 'CSV 가져오기', icon: 'up', run: () => setPanel('csv') }] : []),
    ...(hidden.length ? [{ label: `숨긴 칸 ${hidden.length}개 다시 보기`, icon: 'eye', run: () => set({ cs: { ...st.cs, hide: [] } }) }] : []),
    ...(!e.linked ? [{ label: '표 이름 바꾸기', icon: 'tune', run: () => setPanel('name') }] : []),
    ...(!e.linked && host && !hasSum('count') ? [{ label: '기록 속성에 줄 수 표시', icon: 'plus', run: () => addSum('count') }] : []),
    ...(!e.linked && host ? nums.filter(p => !hasSum('sum', p.key)).map(p => ({ label: `기록 속성에 ${p.name} 합계 표시`, icon: 'plus', run: () => addSum('sum', p.key) })) : []),
    ...(at > 0 ? [{ label: '위로 이동', icon: 'up', run: () => moveTable(rec.id, e.id, -1) }] : []),
    ...(at < count - 1 ? [{ label: '아래로 이동', icon: 'down', run: () => moveTable(rec.id, e.id, 1) }] : []),
    { label: e.linked ? '표에서 빼기' : '표 삭제', icon: 'trash', run: () => rows.length && !e.linked ? setPanel('del') : drop() },
  ];
  const drop = () => { const n = dropTable(rec.id, e.id); setPanel(''); showToast(e.linked ? `${k.name} 표를 뺐습니다. 기록은 삭제되지 않았습니다` : n ? `${k.name} 표와 줄 ${n.toLocaleString('ko-KR')}줄을 삭제했습니다` : `${k.name} 표를 삭제했습니다`, true); };
  const rename = (v: string) => { const t = v.trim().slice(0, 24); setPanel(''); if (t && t !== k.name) editKind(k.id, x => ({ ...x, name: t }), `표 이름을 ${josa(t, '으로')} 바꿨습니다`); };
  const empty = rows.length ? <p className="note-ex rtb-e">조건에 맞는 {unit}이 없습니다. <button type="button" className="btn sm q" onClick={() => set({ filters: [] })}>필터 지우기</button></p>
    : <p className="note-ex rtb-e">{e.linked ? `이 기록과 연결된 ${k.name} 기록이 없습니다.${lp ? ` ${josa(`새 ${k.name}`, '을')} 누르면 ${lp.name} 칸에 이 기록이 들어간 채로 만들어집니다.` : ''}` : '아직 줄이 없습니다. 새 줄을 눌러 바로 입력할 수 있습니다.'}</p>;
  return <section className={'rtb' + (e.linked ? ' rtl' : '')} id={'rt-' + e.id} aria-label={`표 ${k.name}`} onKeyDown={ev => { if (ev.key === 'Escape' && !isComposing(ev) && (sel || panel)) { ev.stopPropagation(); setSel(null); setPanel(''); } }}>
    <div className="rtb-h"><Ico k="table" /><b className="rtb-t">{k.name}</b><span className="rtb-n">{e.linked ? `연결된 기록 ${rows.length.toLocaleString('ko-KR')}건` : `${rows.length.toLocaleString('ko-KR')}줄`}{recs.length !== rows.length ? `, 조건에 맞는 ${recs.length.toLocaleString('ko-KR')}${unit}` : ''}</span>
      <div className="rtb-x"><button type="button" className="tool" aria-expanded={panel === 'filter'} onClick={() => setPanel(panel === 'filter' ? '' : 'filter')}>필터</button>
        {st.filters.map((f, i) => <button key={i} type="button" className="fchip" title="필터 삭제" onClick={() => set({ filters: st.filters.filter((_, j) => j !== i) })}>{filterLabel(f, all, x => S.kinds.get(x)?.name, x => S.recs.get(x)?.title)}<Ico k="x" /></button>)}
        {fav ? <FavStar fav={fav} name={`${k.name} 표`} /> : null}<KindMore items={more} /></div></div>
    {panel === 'filter' ? <FilterForm all={all} fk={fk} setFk={setFk} canOr={st.filters.length > 0} onAdd={(f, or) => { const fs = st.filters; set({ filters: or && fs.length ? [...fs.slice(0, -1), orGroup([fs[fs.length - 1], f])] : [...fs, f] }); setPanel(''); }} onClose={() => setPanel('')} /> : null}
    {panel === 'prop' ? <PropForm kind={k} hidden={hidden} onShow={id => set({ cs: showCol(st.cs, id) })} onClose={() => setPanel('')} /> : null}
    {panel === 'csv' ? <CsvImport kind={k} fixed={{ [PARENT]: rec.id }} onClose={() => setPanel('')} /> : null}
    {panel === 'ing' ? <IngestPanel ctx={{ at: 'into', kind: k.id, parent: rec.id }} onClose={() => setPanel('')} /> : null}
    {panel === 'name' ? <div className="form"><input autoFocus className="pin" type="text" defaultValue={k.name} aria-label="표 이름" onBlur={ev => rename(ev.target.value)} onKeyDown={ev => { if (!isComposing(ev) && ev.key === 'Enter') { ev.preventDefault(); ev.currentTarget.blur(); } }} />{(() => { const n = sharedBy(k.id); return n > 1 ? <span className="note-ex">이 표의 칸 구성을 기록 {n}건이 함께 씁니다. 이름도 함께 바뀝니다.</span> : null; })()}</div> : null}
    {panel === 'del' ? <div className="form rtb-del"><span className="note-ex">{k.name} 표와 줄 {rows.length.toLocaleString('ko-KR')}줄을 삭제합니다. 실행 취소로 되돌릴 수 있습니다.</span><button type="button" className="btn p sm" onClick={drop}>삭제</button><button type="button" className="btn sm" onClick={() => setPanel('')}>취소</button></div> : null}
    <Table inline recs={recs} cols={shown} every={every} kind={k} sort={st.sort} onSort={onSort} onAddProp={() => setPanel(panel === 'prop' ? '' : 'prop')} ru={ru}
      filters={e.linked ? undefined : [{ key: PARENT, op: 'is', value: rec.id }, ...st.filters]} empty={empty} cs={st.cs} onCols={cs => set({ cs })} sel={sel} onSel={setSel}
      limit={limit} pin={pin} onMore={() => setLimit(l => l + MORE)} {...(onNew ? { onNew } : { noNew: true })} newLabel={e.linked ? `새 ${k.name}` : '새 줄'} unit={unit} />
    {sel ? <BulkBar kind={k} sel={sel} recs={recs} onSel={setSel} /> : null}
  </section>;
}
// 이 표 종류를 쓰는 기록의 수(이름을 바꾸면 함께 바뀐다는 안내)
function sharedBy(kindId: string): number { let n = 0; for (const [p, m] of childrenNow()) if (m.has(kindId) && S.recs.get(p) && !S.recs.get(p)!.deleted) n++; for (const r of allRecs()) if (tableIds(r).includes(kindId) && !childrenNow().get(r.id)?.has(kindId)) n++; return n; }

/* ---------- 줄의 기록 창: 부모로 돌아가는 길 ---------- */
export function RowTrail({ rec, before }: { rec: Rec; before: () => void }) {
  const k = S.kinds.get(rec.kind); if (!k?.sub) return null;
  const p = parentOf(rec), h = p ? S.recs.get(p) : undefined;
  return <div className="rtrail">{h && !h.deleted ? <button type="button" className="btn sm" onClick={() => { before(); jumpTo = rec.kind; openRec(h.id); }}><Ico k="left" />{h.title || '제목 없음'}</button> : <span className="note-ex">이 줄이 속한 기록을 찾을 수 없습니다</span>}<span className="note-ex">{k.name} 표의 줄</span></div>;
}
