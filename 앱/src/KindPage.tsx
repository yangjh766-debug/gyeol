// 종류 하나를 여는 화면. 보기 고르기, 저장된 보기(알약), 말로 보기와 계산 칸 만들기, 필터, 그룹, 속성 추가를 맡는다.
import { upcoming } from './event';
import { useEffect, useMemo, useRef, useState } from 'react';
import { recall, remember } from './device';
import { Filter, fmt, Formula, josa, Kind, KIND_PROP, Op, Prop, PropType, Rec, relIds, Rollup, TITLE, today, TYPE_LABEL, VIEW_LABEL, ViewId, wday, WORKS } from './model';
import { applyFilters, CHK_OPS, filterLabel, okFilter, OPS, orGroup, REL_KEY, REL_PROP, Sort, sortRecs } from './query';
import { anyChecks, CHK_KEY, CHK_PROP } from './progress';
import { allCols, Aux, Col, ColState, colStateOf, emptyCols, orderCols, PAR_COL, pruneCols, showCol, TBL_COL } from './columns';
import { PARENT, parentOf } from './rectable';
import { looksLikeFormula, parseFormula, exprText } from './formula';
import { addPropTo, newKey, withTemplate } from './schema';
import { BulkBar, CsvImport, downloadCsv, KindMore, MoreItem, TplPanel } from './KindTools';
import { IngestPanel } from './IngestViews';
import { autoLenses, checkLens, Lens, lensExamples, lensParts, ParsedLens, parseLens, sameLens } from './lens';
import { RES_CANT, RES_KEY } from './askres';
import { looksLikeRollup, ParsedRollups, parseRollups, rollupText } from './rollup';
import { addRec, addRow, allRecs, childrenNow, rowsOf, dateEnv, editKind, kindList, knowNow, recsOf, relLook, removeWhere, rollupsOf, rowTotal, S, saveKind, saveSettings, showToast, useV } from './store';
import { KNOW_HIDE, KNOW_ID, KNOW_LENSES, KNOW_NAME, knowEditable, knowPatch, knowProps, ownKey } from './knowledge';
import { prefsOf } from './prefs';
import { authHeaders, useSync } from './sync';
import { inStock } from './cook';
import { Pantry, ShopList } from './CookViews';
import { Empty, go, Ico, isComposing, openRec, SAMPLE, Seg, setUI, useNarrow, vt } from './ui';
import { Board, CalendarView, CellOf, ListView, newProps, PhotoView, Quad, Table, Wall } from './views';
import { boardProps, dateProps, rowInfo, tableViews, tvOf, withTv } from './tview';
import { DateField, Method, Pop, Select } from './inputs';
import { Chores, Ledger } from './special';
import { LinkMap, ZettelIntro } from './ZettelViews';
import { DocMap, DocsLine } from './DocViews';
import { settingsJump } from './PullViews';
import { ObsidianPanel } from './ImportViews';
import { CardImport } from './LedgerViews';
import { WeekView } from './WeekPlan';
import { TrayBody } from './InboxList';
import { SpendReview } from './ReviewViews';
import { HandwritingAdd } from './IntakeViews';
import { ARCHIVE, hasPara, isArchived } from './para';
import { ParaSwitch } from './ParaViews';
import { FavStar } from './FavViews';

// 내가 만든 종류를 지운다. 한 번 더 눌러야 지워지고, 그 종류의 기록도 함께 지운다
function KindDelete({ kind, n }: { kind: Kind; n: number }) {
  const [sure, setSure] = useState(false);
  return <button className={'tool kdel' + (sure ? ' sure' : '')} onBlur={() => setSure(false)} onClick={async () => { if (!sure) { setSure(true); return; } const mine = new Set(recsOf(kind.id).map(r => r.id)); await removeWhere(r => r.kind === kind.id || (!!S.kinds.get(r.kind)?.sub && mine.has(parentOf(r) || ''))); /* 이 종류의 기록 안에 든 표의 줄도 함께 지운다 */ saveKind({ ...kind, hidden: true, updatedAt: Date.now() }); go('today'); showToast(`${kind.name} 종류를 삭제했습니다`); }}>{sure ? (n ? `기록 ${n}건과 함께 삭제` : '한 번 더 누르면 삭제') : '종류 삭제'}</button>;
}

// cs: 표의 칸 설정(숨김, 순서, 합계 줄의 계산). 보는 방법이라 기기에 저장한다
// tvAt: 이 기기가 마지막으로 따른 종류의 보기 설정(Kind.tv)의 때. 클로드나 말로 정한 보기가 그보다 늦으면 한 번 따른다
interface State { view: ViewId; filters: Filter[]; sort: Sort; group: string; boardBy: string; cs: ColState; tvAt?: number }
const DEF: Sort = { key: 'date', dir: -1 };
const mem = new Map<string, State>();
// 설정에서 기본 보기를 바꾸면 기억해 둔 보기를 버리고 새 설정으로 다시 연다
export const resetViews = () => mem.clear();
// 필터, 정렬, 그룹은 기기에 저장해 다른 화면에 다녀오거나 새로 고쳐도 그대로 둔다
const savedState = (id: string): Partial<State> | null => { try { const j = JSON.parse(localStorage.getItem('jachwi-kindstate-' + id) || 'null'); return j && typeof j === 'object' ? j : null; } catch { return null; } };
const keepState = (id: string, s: State) => { try { localStorage.setItem('jachwi-kindstate-' + id, JSON.stringify({ filters: s.filters, sort: s.sort, group: s.group, boardBy: s.boardBy, ...(s.tvAt ? { tvAt: s.tvAt } : {}), ...(emptyCols(s.cs) ? {} : { cs: s.cs }) })); } catch { /* 저장하지 못해도 동작에는 지장이 없다 */ } };
const savedView = (id: string): ViewId | null => { try { return localStorage.getItem('jachwi-view-' + id) as ViewId | null; } catch { return null; } };
// 다른 화면에서 조건을 걸어 종류 화면을 연다(드릴다운의 "이 조건으로 표 보기", 다른 종류에 만든 계산 칸 보러 가기)
export function openKindWith(id: string, p: { filters?: Filter[]; sort?: Sort; group?: string; view?: ViewId; cs?: ColState; boardBy?: string }) {
  const k = S.kinds.get(id), views = k?.views || ['table'], view = p.view && views.includes(p.view) ? p.view : views.includes('table') ? 'table' : views[0];
  const st: State = { view, filters: p.filters || [], sort: p.sort || DEF, group: p.group || '', boardBy: p.boardBy || mem.get(id)?.boardBy || '', cs: p.cs || mem.get(id)?.cs || colStateOf(savedState(id)?.cs), tvAt: Math.max(k?.tv?.at || 0, k?.tv?.lat || 0) };
  mem.set(id, st); keepState(id, st);
}
const OWN: ViewId[] = ['chores', 'ledger', 'pantry', 'shop', 'tray', 'week'];
// 지식 표의 칸: 계산한 값은 고칠 수 없고, 그 종류에 없는 속성은 비운다. 자료실의 유형은 형식 칸을, 책의 읽기 상태는 지식 표의 선택지(읽을 것, 읽는 중, 읽음)를 쓴다
// 기록 안의 표의 칸: 표의 줄 수(부모 기록의 표)와 줄이 속한 기록(표 종류 화면). 늘 같은 함수를 넘긴다(표의 줄이 다시 그려지지 않게)
export const tableAux: Aux = (r, c) => c.type === 'tbl' ? rowTotal(r.id) || null : c.type === 'par' ? (x => x && !x.deleted ? x.title || '제목 없음' : null)(S.recs.get(parentOf(r) || '')) : null;
const knowCell: CellOf = (rec, c) => { if (c.p?.ro) return 'ro'; const own = S.kinds.get(rec.kind)?.props.find(x => x.key === ownKey(rec.kind, c.id)); return !own ? null : c.id === 'status' && rec.kind === 'book' ? c.p! : own; };
// 빈 목록은 늘 같은 것을 쓴다(그릴 때마다 새 배열을 넘기면 표의 줄이 모두 다시 그려진다)
const NO_ROLLUPS: Rollup[] = [], NO_LENSES: Lens[] = [], NO_FX: Formula[] = [];
// 기록이 하나도 없는 종류에서 보여 줄 안내와 버튼 이름. 여기에 없는 종류는 같은 기본 문구를 쓴다
const HINT: Record<string, string> = {
  diary: '오늘 있었던 일을 적고 사진을 추가할 수 있습니다. 사진을 추가한 날은 캘린더에 사진이 표시됩니다.',
  todo: '할 일을 적고 중요와 긴급을 체크하면 매트릭스의 네 칸에 나뉘어 표시됩니다.',
  recipe: '요리 이름과 재료, 조리 순서를 적어 두면 오늘 저녁 메뉴를 고를 때 활용할 수 있습니다.',
  dinner: '오늘 저녁 메뉴를 정하면 여기에 기록이 쌓입니다. 먹은 메뉴를 직접 적어도 됩니다.',
  quiz: '오늘 화면에서 오늘의 문제를 받으면 여기에 문제가 쌓입니다. 문제를 직접 적어 둘 수도 있습니다.',
  trip: '여행지와 날짜를 적어 두면 그 기간에 쓴 돈을 함께 계산합니다.',
  ask: '기록을 열어 클로드에게 요청하면 요청과 보고 내용이 여기에 쌓입니다.',
  note: '떠오른 생각을 임시 메모로 적어 두세요. 본문에 [[제목]]을 입력하면 다른 기록과 연결되고, 제텔카스텐 방식으로 생각을 발전시킬 수 있습니다.',
  focus: '오늘 화면의 오늘의 핵심 3가지에서 일을 고르면 매일의 계획과 실제로 쓴 시간이 여기에 쌓입니다.',
};
// 관계 조건의 조회: 관계 조건이 있는 필터를 실제로 거를 때 처음 관계 색인을 만든다(판마다 한 번)
const LAZY_REL = { of: (id: string) => relLook().of(id) };
const ADD: Record<string, string> = { note: '새 메모', diary: '오늘 일기 쓰기', todo: '할 일 추가', recipe: '새 레시피', dinner: '먹은 저녁 메뉴 추가' };

export function KindPage({ id }: { id: string }) {
  useV();
  // 여러 종류를 모아 보는 화면: 작품(영화, 책, 음악)과 지식 표(메모, 스크랩, 자료실, 책)
  const know = id === KNOW_ID, agg = id === 'works' || know, kind = agg ? null : S.kinds.get(id) ?? null, sub = !!kind?.sub; // sub: 기록 안의 표의 종류(크게 보기)
  // 기록 안의 표의 크게 보기는 기록 창의 표와 같은 보기(tview.ts의 tableViews)를 고르고, 지금 보기는 표 종류의 보기 설정(Kind.tv)을 따른다
  const subPhotos = useMemo(() => sub ? recsOf(id).some(r => r.photos.length > 0) : false, [sub, id, kind]);
  const views: ViewId[] = know ? ['table'] : agg ? ['wall', 'table', 'board', 'calendar'] : sub ? tableViews(kind!, subPhotos) : kind?.views ?? ['table'];
  const [, force] = useState(0), narrow = useNarrow(), fbtn = useRef<HTMLButtonElement>(null), [fform, setFform] = useState(false), [pform, setPform] = useState(false), [words, setWords] = useState(false), [hand, setHand] = useState(false), [fk, setFk] = useState('title'), [panel, setPanel] = useState<'' | 'csv' | 'tpl' | 'obs' | 'card' | 'ing'>(''), [sel, setSel] = useState<Set<string> | null>(null);
  // 아이폰 폭의 필터 창을 열면 창으로 초점을 옮긴다(Esc로 닫을 수 있게)
  useEffect(() => { if (fform && narrow) (document.querySelector('.fsh-b') as HTMLElement | null)?.focus({ preventScroll: true }); }, [fform, narrow]);
  let st = mem.get(id);
  if (!st) { const fixed = prefsOf(S.settings).views[id] as ViewId | undefined, v = fixed && views.includes(fixed) ? fixed : savedView(id); const old0 = savedState(id);
    // 클로드 요청은 처음 한 번 완료된 요청을 숨기는 필터를 건다(2026-12-01 밤, 사용자 요청: 쌓이기만 한다. 지우지 않고 숨긴다). 필터를 지우면 지난 요청이 다시 보이고, 그 뒤에는 사용자가 정한 대로 둔다
    const old = id === 'ask' && !recall('ask-hide-done', false) ? { ...(old0 || {}), filters: [...(Array.isArray(old0?.filters) ? old0!.filters!.filter(f => !(f.key === 'status' && f.value === '@done')) : []), { key: 'status', op: 'not', value: '@done' } as Filter] } : old0;
    if (id === 'ask') remember('ask-hide-done', true);
    st = { view: v && views.includes(v) ? v : views[0], filters: Array.isArray(old?.filters) ? old!.filters!.filter(f => okFilter(f)) : [], cs: know && !old?.cs ? { hide: KNOW_HIDE } : colStateOf(old?.cs), sort: old?.sort && typeof old.sort.key === 'string' ? old.sort : DEF, group: typeof old?.group === 'string' ? old.group : '', boardBy: typeof old?.boardBy === 'string' ? old.boardBy : '' }; mem.set(id, st); }
  if (!views.includes(st.view)) st.view = views[0];
  // 종류의 보기 설정: 기록 안의 표는 그대로 따르고, 다른 종류는 클로드나 말로 정한 보기가 이 기기가 따른 때보다 늦으면 한 번 따른다(보기, 칸반 기준, 필터, 정렬, 그룹)
  const tv = kind?.tv, tvNow = sub && kind ? tvOf(kind, views) : null;
  if (tvNow) { st.view = tvNow.v; st.boardBy = tvNow.by; }
  else if (tv && !agg && Math.max(tv.at || 0, tv.lat || 0) > (st.tvAt || 0)) {
    const seen = st.tvAt || 0;
    if ((tv.at || 0) > seen && views.includes(tv.v)) { st.view = tv.v; if (tv.by) st.boardBy = tv.by; try { localStorage.setItem('jachwi-view-' + id, tv.v); } catch { /* 기억하지 못해도 동작에는 지장이 없다 */ } }
    if ((tv.lat || 0) > seen) { if (tv.filters) st.filters = tv.filters.filter(f => okFilter(f)); if (tv.sort !== undefined) st.sort = tv.sort || DEF; if (tv.group !== undefined) st.group = tv.group; }
    st.tvAt = Math.max(tv.at || 0, tv.lat || 0); keepState(id, st);
  }
  // 기록 안의 표의 크게 보기에서 보기를 바꾸면 표 종류의 보기 설정에 적는다(기록 창의 표와 다른 기기에도 같게 보인다. 실행 취소 한 번)
  const setSubTv = (p: { v?: ViewId; by?: string }) => { if (kind) editKind(kind.id, x => withTv(x, p, Date.now()), p.v ? `보기를 ${josa(VIEW_LABEL[p.v], '으로')} 바꿨습니다.` : '칸반을 나누는 기준을 바꿨습니다.'); };
  const upd = (p: Partial<State>, animate = false) => { const f = () => { Object.assign(st!, p); keepState(id, st!); force(x => x + 1); }; animate ? vt(f) : f(); if (p.view) { try { localStorage.setItem('jachwi-view-' + id, p.view); } catch { /* 기억하지 못해도 동작에는 지장이 없다 */ } } };
  // 기록 안의 표의 크게 보기: 부모로 걸렀으면 그 기록의 줄만 센다(필터를 지우면 모든 기록의 줄이 보인다)
  const pid0 = kind?.sub ? (st.filters.find(f => f.key === PARENT && f.op === 'is')?.value || '') : '';
  const base0: Rec[] = know ? knowNow() : agg ? WORKS.flatMap(k => recsOf(k)) : pid0 ? rowsOf(pid0, id) : recsOf(id);
  // 보관(PARA)으로 옮긴 기록은 평소 목록에서 뺀다. PARA로 필터를 걸었을 때만 보인다(PARA 화면의 보관 칸과 검색에서는 늘 보인다)
  const paraF = st.filters.some(f => f.key === 'para'), withPara = agg || hasPara(kind ?? undefined);
  const { base, archived } = useMemo(() => { if (paraF || !withPara) return { base: base0, archived: 0 }; const b = base0.filter(r => !isArchived(r)); return { base: b.length === base0.length ? base0 : b, archived: base0.length - b.length }; }, [base0, paraF, withPara]);
  const kv = know ? kindList().map(k => k.updatedAt).join() : '';
  const props: Prop[] = useMemo(() => know ? knowProps(S.kinds) : agg ? [KIND_PROP, ...S.kinds.get('movie')!.props.filter(p => p.key !== 'year')] : kind?.props ?? [], [agg, kind, kv]);
  const all = [TITLE, ...props], T = today(), env = { ...dateEnv(id), props: all, rel: LAZY_REL }; // 관계 조건은 걸었을 때만 관계 색인을 만든다
  const rollups: Rollup[] = kind?.rollups || NO_ROLLUPS, formulas: Formula[] = kind?.formulas || NO_FX, ru = (rollups.length || formulas.length) && st.view === 'table' ? rollupsOf(id) : null;
  // 표의 칸: 모든 칸(계산 칸, 수식 칸, 속성)과 이 보기에서 보일 칸
  // 기록 안의 표: 표 종류 화면에서 부모로 거르지 않았으면 줄이 속한 기록 칸을, 표가 든 기록이 있는 종류에는 표의 줄 수 칸을 둔다
  const pid = pid0, cix = childrenNow();
  const tblOn = useMemo(() => !sub && !agg && [...cix.keys()].some(k => S.recs.get(k)?.kind === id), [cix, id, sub, agg]);
  const extra: Col[] = useMemo(() => sub && !pid ? [PAR_COL] : tblOn ? [TBL_COL] : [], [sub, pid, tblOn]);
  const chk = useMemo(() => anyChecks(base0), [base0]), every = useMemo(() => allCols(props, rollups, formulas, chk, extra), [props, rollups, formulas, chk, extra]), csKey = JSON.stringify(st.cs), shown = useMemo(() => orderCols(every, st!.cs), [every, csKey]);
  const titleOf = (rid: string) => { const r = S.recs.get(rid); return r && !r.deleted ? r.title || '제목 없음' : undefined; };
  const recs = useMemo(() => {
    let f = applyFilters(base, st!.filters, env);
    if (id === 'food' && st!.view === 'calendar') f = f.filter(inStock); // 유통기한 캘린더에는 지금 있는 재료만 보인다
    if (id === 'event' && st!.view === 'list' && st!.sort.key === 'date' && st!.sort.dir === -1) return upcoming(f, T); // 일정 리스트의 기본 순서: 다가오는 일정이 위에(지난 일정은 그 뒤에 최근 것부터)
    if (st!.view === 'wall' && st!.sort.key === 'date' && st!.sort.dir === -1) { // 표지 벽의 기본 순서: 진행 중, 마친 것(최근순), 담아 둔 것
      const ord = (r: Rec) => { const o = S.kinds.get(r.kind)?.props.find(p => p.key === 'status')?.options, i = o ? o.indexOf(r.props.status) : -1; return !o || i < 0 ? 1 : i === o.length - 1 ? 1 : i === 0 ? 2 : 0; };
      return [...f].sort((a, b) => ord(a) - ord(b) || String(b.props.date || '').localeCompare(String(a.props.date || '')) || b.createdAt - a.createdAt);
    }
    if (st!.sort.key.startsWith('ru:')) { const m = rollupsOf(id), key = st!.sort.key.slice(3); return sortRecs(f, st!.sort, all, r => m?.get(r.id)?.[key]); } // 계산 칸과 수식 칸으로 정렬
    if (st!.sort.key === PAR_COL.id || st!.sort.key === TBL_COL.id) { const c = st!.sort.key === PAR_COL.id ? PAR_COL : TBL_COL; return sortRecs(f, st!.sort, all, r => tableAux(r, c)); } // 기록 안의 표의 칸으로 정렬
    const sp = all.find(p => p.key === st!.sort.key); if (sp?.type === 'rel') { const k2 = sp.key; return sortRecs(f, st!.sort, all, r => relIds(r.props[k2]).map(titleOf).filter(Boolean).join(', ')); } // 관계는 가리키는 기록의 제목으로 정렬
    return sortRecs(f, st!.sort, all);
  }, [base, st.filters.length, st.sort.key, st.sort.dir, st.view, JSON.stringify(st.filters), T, st.sort.key.startsWith('ru:') ? ru : null]);
  // 보기: 속성 유형을 보고 알아서 만든 것과 내가 저장한 것
  const like = useMemo(() => ({ id, name: know ? KNOW_NAME : agg ? '작품' : kind?.name || '', props, views }), [id, kind, props]);
  const saved: Lens[] = prefsOf(S.settings).lenses[id] || NO_LENSES, lenses = useMemo(() => [...(know ? KNOW_LENSES : autoLenses(like)), ...saved], [like, saved]);
  const counts = useMemo(() => base.length <= 3000 ? lenses.map(l => applyFilters(base, l.filters, env).length) : null, [base, lenses, T]); // 기록이 아주 많으면 개수는 세지 않는다(칸을 고칠 때마다 다시 세게 된다)
  if (!agg && (!kind || kind.hidden)) return <><div className="head"><div><h1>종류를 찾을 수 없음</h1></div></div><div className="body"><Empty title="해당 종류를 찾을 수 없습니다" action="오늘 화면으로" onAction={() => go('today')}>삭제된 종류이거나 주소가 바뀌었습니다.</Empty></div></>;

  const selects = sub && kind ? boardProps(kind) : props.filter(p => p.type === 'select' && p.key !== 'kind'), board = st.view === 'board';
  const boardBy = selects.find(p => p.key === st!.boardBy) || selects.find(p => p.key === 'status') || selects[0];
  const groupable = props.filter(p => ['select', 'rating', 'date', 'check'].includes(p.type)), groupBy = st.view === 'table' || st.view === 'wall' || st.view === 'list' ? groupable.find(p => p.key === st!.group) : undefined;
  const special = ['chores', 'ledger', 'quad', 'photo', 'calendar', 'pantry', 'shop', 'graph', 'tray', 'week', 'fmap'].includes(st.view), own = OWN.includes(st.view);
  const onSort = (k: string, dir?: 1 | -1) => upd({ sort: dir ? { key: k, dir } : st!.sort.key === k ? { key: k, dir: (st!.sort.dir * -1) as 1 | -1 } : { key: k, dir: ['title', 'kind', 'status', 'by'].includes(k) ? 1 : -1 } });
  const flabel = (f: Filter) => filterLabel(f, all, k => S.kinds.get(k)?.name, titleOf);
  const name = know ? '지식 표' : agg ? '작품' : kind!.name, unit = sub ? '줄' : '건', host = pid ? S.recs.get(pid) : undefined;
  // 지식 표의 여러 줄 고치기: 계산 칸과 종류를 뺀 공통 속성을 바꾸고, 그 종류에 없는 속성이나 선택지에 없는 값은 건너뛴다
  const knowKind: Kind | null = know ? { id: KNOW_ID, name: KNOW_NAME, group: '', props: knowEditable(props), cover: 'none', views: ['table'], updatedAt: 0 } : null;
  // 보기를 고르면 필터, 정렬, 그룹이 한 번에 바뀐다. 전용 화면(가계부의 달마다 같은)에서는 표로 옮긴다
  // 말로 만들기가 보기 이름(칸반으로, 캘린더로)과 칸반을 나누는 칸을 읽었으면 그 보기로 바꾼다
  const applyLens = (l: { filters: Filter[]; sort?: Sort | null; group?: string; view?: ViewId; cols?: ColState; by?: string }) => { const view = l.view && views.includes(l.view) ? l.view : own && views.includes('table') ? 'table' : st!.view; upd({ filters: l.filters, sort: l.sort || DEF, group: l.group || '', view, ...(l.by ? { boardBy: l.by } : {}), ...(l.cols ? { cs: colStateOf(l.cols) } : {}) }, true); };
  const now = { filters: st.filters, sort: st.sort, group: st.group }, on = (l: Lens) => sameLens(l, now, DEF), isAll = !st.filters.length && !st.group && st.sort.key === DEF.key && st.sort.dir === DEF.dir;
  // 빈 상태: 기록이 하나도 없으면 무엇을 하면 되는지와 첫 기록을 만드는 버튼을, 조건에 걸러져 없으면 조건을 푸는 버튼을 보여 준다
  const addNew = () => { if (!kind) return; const r = addRec(kind.id, withTemplate(kind, kind.id === 'diary' ? { title: `${fmt(T)} ${wday(T)}요일`, props: { date: T } } : { props: newProps(kind) })); setUI({ open: r.id }, true); };
  const emptyEl = recs.length ? null
    : sub && pid && !recs.length && !st.filters.some(f => f.key !== PARENT) ? <Empty title="아직 추가된 줄이 없습니다" action="새 줄" icon="plus" onAction={() => { const r = addRow(id, pid); setUI({ open: r.id }, true); }}>새 줄을 누르면 {host?.title || '이 기록'}의 표에 줄이 생깁니다. 칸을 눌러 바로 입력할 수 있습니다.</Empty>
    : base.length ? <Empty title="조건에 맞는 기록이 없습니다" action="전체 보기" onAction={() => upd({ filters: [], sort: DEF, group: '' }, true)}>필터나 보기 방식을 바꾸면 기록이 다시 표시됩니다.</Empty>
    : know ? <Empty title="지식 기록이 아직 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>메모, 스크랩, 자료실, 책을 작성하면 한 표에 모아 유형, 읽기 상태, 중요도, 연결 수로 필터링하고 정렬할 수 있습니다. 빠른 입력에 링크를 붙여 넣으면 스크랩으로 저장됩니다.</Empty>
    : agg ? <Empty title="작품 기록이 아직 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>빠른 입력에 "오펜하이머 봤다 별 넷 반"처럼 적으면 영화, 책, 음악으로 분류하고 별점과 날짜까지 입력합니다.</Empty>
    : id === 'ask' ? <Empty title="아직 클로드에게 요청한 내용이 없습니다">{HINT.ask}</Empty>
    : id === 'worklog' ? <Empty title="작업 기록이 아직 없습니다" action="설정 열기" icon="gear" onAction={() => { settingsJump.tab = 'data'; go('settings'); }}>다른 폴더에서 Claude Code로 작업한 뒤 「결에 작업 기록 남겨 줘」라고 하면 한 일, 작업 방법, 다룬 파일, 결정한 내용, 남은 일이 여기에 저장됩니다. 먼저 설정의 자료에 있는 Claude Code 작업 기록에서 연결해 주세요.</Empty>
    : id === 'file' ? <Empty title="파일 기록이 아직 없습니다" action="설정 열기" icon="gear" onAction={() => { settingsJump.tab = 'data'; go('settings'); }}>설정의 자료에서 폴더의 문서 추가를 켜고 폴더를 추가한 뒤 지금 스캔을 누르면, 그 폴더의 문서가 파일 기록으로 추가되어 다른 기록과 연결됩니다.</Empty>
    : <Empty title={`${name} 기록이 아직 없습니다`} action={ADD[id] || '새 기록'} icon="plus" onAction={addNew}>{HINT[id] || '새 기록을 누르면 바로 적을 수 있습니다. 빠른 입력에 한 줄로 적어도 됩니다.'}</Empty>;
  // 이 화면이 따르는 방법의 이름(매트릭스 보기, 메모, 수신함)
  const method = st.view === 'quad' ? 'eisenhower' as const : id === 'note' ? 'zettel' as const : id === 'inbox' ? 'gtdIn' as const : null;
  const lzOn = id !== 'ask' && id !== 'stress' && id !== 'inbox' && !sub, barOn = !own || id === 'inbox';
  // 클로드 요청: 도구가 없어 하지 못한 요청(결과가 할 수 없음, askres.ts)만 모아 보는 버튼. 완료로 닫힌 요청이라 완료를 숨기는 필터 대신 이 조건 하나만 건다. 다시 누르면 완료를 숨긴 처음 모습으로 돌아간다
  const cantN = id === 'ask' ? base.reduce((n, r) => n + (r.props[RES_KEY] === RES_CANT ? 1 : 0), 0) : 0, cantOn = id === 'ask' && !!st && st.filters.length === 1 && st.filters[0].key === RES_KEY && st.filters[0].value === RES_CANT;
  const groupSel = !board && !special && groupable.length ? <Select cls="tool" prefix="그룹" label="그룹" value={st.group} none="없음" options={groupable.map(p => [p.key, p.name] as [string, string])} onChange={v => { upd({ group: v || '' }, true); if (narrow) setFform(false); }} /> : null;
  const filterForm = <FilterForm all={[...all, REL_PROP, ...(chk ? [CHK_PROP] : [])]} relOpts={() => relCandidates(base)} fk={fk} setFk={setFk} canOr={st.filters.length > 0} onAdd={(f, or) => { const fs = st!.filters; upd({ filters: or && fs.length ? [...fs.slice(0, -1), orGroup([fs[fs.length - 1], f])] : [...fs, f] }, true); setFform(false); }} onClose={() => setFform(false)} />;
  // 더보기 메뉴: 평소에는 숨어 있는 표의 도구
  const table = st.view === 'table', hiddenN = (st.cs.hide || []).filter(h => every.some(c => c.id === h)).length;
  const more: MoreItem[] = [
    ...(table && (kind || know) && recs.length ? [{ label: sel ? '여러 줄 선택 끝내기' : '여러 줄 선택', icon: 'check', run: () => setSel(sel ? null : new Set()) }] : []),
    ...(recs.length ? [{ label: 'CSV 다운로드', icon: 'down', run: () => downloadCsv(kind, name, recs, shown, rollupsOf(id), tableAux) }] : []),
    ...(kind && (!sub || pid) && !['ask', 'stress', 'focus', 'file'].includes(kind.id) ? [{ label: '자료로 줄 추가', icon: 'put', run: () => { setPanel('ing'); setFform(false); setWords(false); } }] : []),
    ...(kind && (!sub || pid) && kind.id !== 'file' ? [{ label: 'CSV 가져오기', icon: 'up', run: () => { setPanel('csv'); setFform(false); setWords(false); } }] : []),
    ...(id === 'note' ? [{ label: '옵시디언에서 가져오기', icon: 'up', run: () => { setPanel('obs'); setFform(false); setWords(false); } }] : []),
    ...(id === 'money' ? [{ label: '카드 내역 가져오기', icon: 'up', run: () => { setPanel('card'); setFform(false); setWords(false); } }] : []),
    ...(kind && !sub && !['ask', 'inbox', 'stress', 'file'].includes(kind.id) ? [{ label: kind.tpl ? '템플릿 편집' : '템플릿 만들기', icon: 'note', run: () => { setPanel('tpl'); setFform(false); setWords(false); } }] : []),
    ...(hiddenN ? [{ label: `숨긴 칸 ${hiddenN}개 다시 보기`, icon: 'eye', run: () => upd({ cs: { ...st!.cs, hide: [] } }) }] : []),
  ];
  const handBtn = <button className="tool" aria-expanded={hand} onClick={() => { setHand(!hand); setFform(false); setWords(false); }}><Ico k="photo" />손글씨 사진 올리기</button>;
  const dropLens = (l: Lens) => { saveSettings({ lenses: { ...prefsOf(S.settings).lenses, [id]: saved.filter(x => x.id !== l.id) } }); showToast(`${l.name} 보기를 삭제했습니다`); };

  return <>
    <div className="head"><div><h1>{name}</h1><div className="sub">{sub ? (host ? `${host.title || '제목 없음'}의 표, ` : '기록 안의 표, ') : ''}{base.length.toLocaleString('ko-KR')}{unit}{recs.length !== base.length ? `, 조건에 맞는 ${recs.length.toLocaleString('ko-KR')}${unit}` : ''}{method ? <Method k={method} /> : null}</div></div>
      {sub ? <div className="tools">{views.length > 1 ? <Seg value={st.view} label="보기" options={views.map(v => [v, VIEW_LABEL[v]])} onChange={v => { if (v !== st.view) setSubTv({ v }); }} /> : null}{host && !host.deleted ? <FavStar fav={{ t: 'table', kind: id, parent: host.id }} name={`${name} 표`} cls="btn sm" /> : null}{host && !host.deleted ? <button className="btn sm" onClick={() => openRec(host.id)}><Ico k="left" />{host.title || '제목 없음'} 열기</button> : null}</div> : know ? <div className="tools"><ParaSwitch on="know" /></div> : views.length > 1 ? <div className="tools"><Seg value={st.view} options={views.map(v => [v, v === 'ledger' ? '달마다' : VIEW_LABEL[v]])} onChange={v => upd({ view: v }, true)} /></div> : null}</div>
    <div className="body">
      {id === 'note' ? <ZettelIntro /> : null}
      {id === 'file' ? <DocsLine /> : null}
      {/* 도구 줄 하나: 왼쪽은 보기 알약, 오른쪽은 필터와 그룹. 아이폰 폭에서는 한 줄로 이어 옆으로 넘기고, 그룹은 필터 창 안으로 들어간다 */}
      {lzOn || barOn ? <div className="ktools">
        {lzOn ? <div className="lz" role="group" aria-label="보기">
          <button className="chip" aria-pressed={isAll} onClick={() => upd({ filters: [], sort: DEF, group: '' }, true)}>전체</button>
          {lenses.map((l, i) => <span key={l.id} className="lzi"><button className="chip" aria-pressed={on(l)} onClick={() => applyLens(l)}>{l.name}{counts ? <span className="cn">{counts[i].toLocaleString('ko-KR')}</span> : null}</button>
            {!l.auto && on(l) ? <button className="lzx" aria-label={`${l.name} 보기 삭제`} title="보기 삭제" onClick={() => dropLens(l)}><Ico k="x" /></button> : null}</span>)}
          <button className="tool" aria-expanded={words} onClick={() => { setWords(!words); setFform(false); setPform(false); }}><Ico k="say" />말로 만들기</button>
        </div> : null}
        {/* 수신함의 분류 보기에는 필터 줄이 없으므로 손글씨 사진 올리기 버튼만 둔다 */}
        {own && id === 'inbox' ? <div className="bar">{handBtn}</div> : null}
        {!own ? <div className="bar">
          <button ref={fbtn} className="tool" aria-expanded={fform} onClick={() => { setFform(!fform); setWords(false); setHand(false); }}>필터</button>
          {id === 'inbox' ? handBtn : null}
          {archived && (!agg || know) ? <button className="tool" onClick={() => upd({ filters: [...st!.filters, { key: 'para', op: 'is', value: ARCHIVE }] }, true)}>보관한 기록 {archived.toLocaleString('ko-KR')}건 보기</button> : null}
          {cantN || cantOn ? <button className={'tool' + (cantOn ? ' on' : '')} aria-pressed={cantOn} onClick={() => upd({ filters: cantOn ? [{ key: 'status', op: 'not', value: '@done' }] : [{ key: RES_KEY, op: 'is', value: RES_CANT }] }, true)}>할 수 없음 {cantN.toLocaleString('ko-KR')}건 보기</button> : null}
          {board && selects.length > 1 ? <Select cls="tool" prefix="칸 기준" label="칸 기준" value={boardBy?.key} options={selects.map(p => [p.key, p.name] as [string, string])} onChange={v => sub ? v && setSubTv({ by: v }) : upd({ boardBy: v || '' }, true)} /> : null}
          {!narrow && groupSel}
          <KindMore items={more} />
          {kind && !kind.builtin && kind.space !== 'work' && !sub ? <KindDelete kind={kind} n={base.length} /> : null}
          {st.filters.map((f, i) => <button key={i} className="fchip" title="필터 삭제" onClick={() => upd({ filters: st!.filters.filter((_, j) => j !== i) }, true)}>{flabel(f)}<Ico k="x" /></button>)}
        </div> : null}
      </div> : null}
      {words ? <Words like={like} kind={kind} base={base} now={now} cols={kind ? pruneCols(st.cs, kind) : know ? st.cs : {}} view={st.view} onApply={l => { applyLens(l); }} onClose={() => setWords(false)} pageId={id} /> : null}
      {panel === 'csv' && kind ? <CsvImport kind={kind} fixed={pid ? { [PARENT]: pid } : undefined} onClose={() => setPanel('')} /> : null}
      {panel === 'ing' && kind ? <IngestPanel ctx={{ at: 'into', kind: kind.id, ...(pid ? { parent: pid } : {}) }} onClose={() => setPanel('')} /> : null}
      {panel === 'tpl' && kind ? <TplPanel kind={kind} onClose={() => setPanel('')} /> : null}
      {panel === 'obs' && id === 'note' ? <ObsidianPanel onClose={() => setPanel('')} /> : null}
      {panel === 'card' && id === 'money' ? <CardImport onClose={() => setPanel('')} /> : null}
      {fform && narrow && fbtn.current ? <Pop anchor={fbtn.current} onClose={() => setFform(false)} cls="fsh" title="필터와 그룹"><div className="fsh-b" tabIndex={-1} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.stopPropagation(); setFform(false); fbtn.current?.focus(); } }}>{filterForm}{groupSel ? <div className="fsh-g">{groupSel}</div> : null}</div></Pop>
        : fform ? filterForm : null}
      {pform && kind ? <PropForm kind={kind} hidden={every.filter(c => st!.cs.hide?.includes(c.id))} onShow={cid => upd({ cs: showCol(st!.cs, cid) })} onClose={() => setPform(false)} /> : null}
      {hand && id === 'inbox' ? <HandwritingAdd /> : null}
      {st.view === 'table' ? <Table recs={recs} cols={shown} every={every} kind={kind} groupBy={groupBy} sort={st.sort} onSort={onSort} onAddProp={kind ? () => { setPform(!pform); setWords(false); } : undefined} ru={ru} filters={st.filters} empty={emptyEl} cs={st.cs} onCols={cs => upd({ cs })} sel={kind || know ? sel : null} onSel={setSel} {...(know ? { cellOf: knowCell } : {})} {...(extra.length ? { aux: tableAux } : {})}
        {...(sub ? { unit: '줄', newLabel: '새 줄', ...(pid ? { onNew: () => addRow(id, pid) } : { noNew: true }) } : id === 'file' ? { noNew: true } : {})} />
        : emptyEl && !own && (!board || boardBy) && !(sub && pid && (board || st.view === 'calendar') && !base.length) ? emptyEl
        : st.view === 'wall' ? <Wall recs={recs} groupBy={groupBy} />
        : st.view === 'board' ? <Board recs={recs} by={boardBy} {...(sub ? { unit: '줄', info: (r: Rec) => rowInfo(kind!, r, [boardBy?.key || '']), ...(pid && boardBy ? { onNew: (v: string | null, t: string) => { addRow(id, pid, { title: t, props: v == null ? {} : { [boardBy.key]: v } }); } } : {}) } : {})} />
        : st.view === 'quad' && kind ? <Quad recs={recs} kind={kind} />
        : st.view === 'calendar' ? <CalendarView recs={recs} kind={kind} {...(tvNow ? { dateKey: tvNow.date, unit: '줄', ...(pid ? { onNew: (d: string, t: string) => { addRow(id, pid, { title: t, props: { [tvNow.date]: d } }); } } : {}) } : tv?.date && kind && dateProps(kind).some(p => p.key === tv.date) ? { dateKey: tv.date } : {})} />
        : st.view === 'photo' ? <PhotoView recs={recs} />
        : st.view === 'chores' ? <Chores recs={recs} />
        : st.view === 'ledger' ? <Ledger recs={recs} />
        : st.view === 'pantry' ? <Pantry recs={recs} />
        : st.view === 'shop' ? <ShopList recs={recs} />
        : st.view === 'graph' ? <LinkMap recs={recs} home={id} />
        : st.view === 'fmap' ? <DocMap recs={recs} />
        : st.view === 'tray' ? <><SpendReview limit={8} /><TrayBody /></>
        : st.view === 'week' ? <WeekView recs={base} />
        : <ListView recs={recs} groupBy={groupBy} {...(sub && kind ? { info: (r: Rec) => rowInfo(kind, r), unit: '줄' } : {})} />}
      {st.view === 'table' && recs.length ? <p className="cal-leg">{know ? '메모, 스크랩, 자료실, 책을 한 표에 모았습니다. 연결 수, 받은 연결 수, 메모로 옮김, 다시 보기, 추가한 날은 기록과 관계를 바탕으로 계산하므로 직접 수정할 수 없습니다. 자료실의 유형 칸에는 형식이, 책의 읽기 상태 칸에는 상태가 표시됩니다. ' : ''}칸을 누르면 바로 편집할 수 있습니다.{props.some(p => p.type === 'rating') ? ' 별점은 누른 위치에 따라 매겨집니다.' : ''}{kind ? ' 표 오른쪽 위의 + 버튼으로 속성을 추가할 수 있습니다. 속성 이름 옆 화살표로 속성을 편집하거나 합계를 표시하고 칸을 숨길 수 있습니다. 속성 이름을 끌어 순서를 바꿀 수 있습니다.' : ''}{rollups.length ? ' 계산 칸의 숫자를 누르면 해당 숫자에 포함된 기록을 볼 수 있습니다.' : ''}</p> : null}
      {sel && kind && st.view === 'table' ? <BulkBar kind={kind} sel={sel} recs={recs} onSel={setSel} /> : null}
      {sel && knowKind && st.view === 'table' ? <BulkBar kind={knowKind} sel={sel} recs={recs} onSel={setSel} patchOf={(r, key, v) => knowPatch(r, S.kinds.get(r.kind), key, v)} /> : null}
      {(st.view === 'wall' || st.view === 'list' || st.view === 'photo' || st.view === 'quad') && kind && !emptyEl && id !== 'ask' && id !== 'focus' && id !== 'file' && !sub ? (kind.id === 'recipe' || kind.id === 'dinner'
        ? <button className="radd" onClick={() => { const r = addRec(kind.id, withTemplate(kind, kind.id === 'dinner' ? { props: { date: today(), state: '완료' } } : {})); setUI({ open: r.id }, true); }}><Ico k="plus" />{kind.id === 'recipe' ? '새 레시피' : '먹은 저녁 메뉴 추가'}</button>
        : <button className="radd" onClick={() => setUI({ cap: true })}><Ico k="plus" />빠른 입력으로 추가</button>) : null}
    </div>
  </>;
}

/* ---------- 말로 만들기: 보기(필터, 정렬, 그룹)와 계산 칸 ----------
   적는 동안 기기 안에서 규칙으로 바로 알아듣고 해석한 결과를 먼저 보여 준다. 규칙이 못 알아들은 말은 서버가 켜져 있을 때 클로드에게 넘겨 해석만 받는다. */
type Like = { id: string; name: string; props: Prop[]; views: ViewId[] };
const sig = (d: Rollup) => JSON.stringify([d.from, d.link, d.fn, d.of || '', d.where || []]);
function Words({ like, kind, base, now, view, onApply, onClose, pageId, cols }: { like: Like; kind: Kind | null; base: Rec[]; now: { filters: Filter[]; sort: Sort; group: string }; view: ViewId; onApply: (l: { filters: Filter[]; sort?: Sort | null; group?: string; view?: ViewId; by?: string }) => void; onClose: () => void; pageId: string; cols?: ColState }) {
  const sync = useSync(), [q, setQ] = useState(''), [nm, setNm] = useState(''), [ai, setAi] = useState<{ q: string; lens?: ParsedLens; roll?: ParsedRollups; error?: string } | null>(null), [busy, setBusy] = useState(false), ref = useRef<HTMLInputElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  // 이미 쓴 태그와 이름: "민준이랑 간 여행"처럼 값만 말해도 알아듣게 한다
  const values = useMemo(() => { const out: Record<string, string[]> = {}; for (const p of like.props) if (p.type === 'tags') { const s = new Set<string>(); for (const r of base) { for (const x of (r.props[p.key] || []) as string[]) s.add(x); if (s.size > 300) break; } out[p.key] = [...s]; } return out; }, [base, like]);
  const kinds = kindList(), T = today();
  // "11월 결산과 이어진 할 일"처럼 기록의 제목으로 관계 조건을 걸 때 찾을 기록(클로드 요청과 속도 시험 기록은 뺀다)
  const titled = useMemo(() => allRecs().filter(r => r.kind !== 'ask' && r.kind !== 'stress' && r.title.trim().length >= 2), [base]);
  // 수식 칸: "금액 곱하기 1.1"처럼 계산하는 말이면 먼저 수식으로 알아듣는다
  const fx = useMemo(() => { if (!kind || !q.trim() || !looksLikeFormula(q)) return null; const f = parseFormula(q, kind); return 'error' in f ? null : f; }, [q, kind]);
  const roll0 = useMemo(() => !fx && kind && q.trim() ? parseRollups(q, kind, kinds) : null, [q, kind, fx]), lens0 = useMemo(() => !fx && !roll0 && q.trim() ? parseLens(q, like, { today: T, values, recs: titled }) : null, [q, like, roll0, values, fx, titled]);
  const fromAi = ai?.q === q ? ai : null, roll = fromAi?.roll || (roll0 && !('error' in roll0) ? roll0 : null), rollErr = fromAi?.error || (roll0 && 'error' in roll0 ? roll0.error : ''), lens = fromAi?.lens || lens0;
  const parts = lens ? lensParts(lens, like.props, k => S.kinds.get(k)?.name, rid => S.recs.get(rid)?.title) : [], off = SAMPLE || sync === 'off';
  const needAi = !fx && !!q.trim() && !fromAi && !lens0?.viewNo && (roll0 ? 'error' in roll0 : !lens0 || lens0.unknown.length > 0);
  const addFx = () => { if (!fx || !kind) return; if (editKind(kind.id, k => ({ ...k, formulas: [...(k.formulas || []), { key: newKey(k), name: fx.name, expr: fx.expr }] }), `${kind.name}에 수식 칸 ${josa(fx.name, '을')} 추가했습니다`)) { setQ(''); onClose(); if (view !== 'table') onApply({ ...now, view: 'table' }); } };
  const dropFx = (f: Formula) => { if (kind) editKind(kind.id, k => ({ ...k, formulas: (k.formulas || []).filter(x => x.key !== f.key) }), `수식 칸 ${josa(f.name, '을')} 삭제했습니다`); };
  const lists = prefsOf(S.settings).lenses, saved: Lens[] = lists[pageId] || [];
  const save = () => { if (!lens) return; const vw = lens.view || view, name = (nm.trim() || lens.name || '새 보기').slice(0, 24), l: Lens = { id: 'u' + Date.now().toString(36), name, filters: lens.filters, sort: lens.sort, ...(lens.group ? { group: lens.group } : {}), ...(['table', 'wall', 'list', 'board', 'calendar'].includes(vw) ? { view: vw } : {}), ...(cols && vw === 'table' && Object.keys(cols).length ? { cols } : {}) };
    saveSettings({ lenses: { ...lists, [pageId]: [...saved.filter(x => x.name !== name), l] } }); onApply(l); showToast(`${name} 보기를 저장했습니다`); setQ(''); setNm(''); onClose(); };
  const addRoll = () => { if (!roll) return; const host = S.kinds.get(roll.host.id) || roll.host, have = new Set((host.rollups || []).map(sig)), fresh = roll.defs.filter(d => !have.has(sig(d)));
    if (!fresh.length) { showToast('같은 계산 칸이 이미 있습니다'); return; }
    saveKind({ ...host, rollups: [...(host.rollups || []), ...fresh.map(d => ({ ...d, key: (host.rollups || []).some(x => x.key === d.key) ? d.key + Date.now().toString(36).slice(-3) : d.key }))] });
    showToast(`${host.name}에 계산 칸 ${josa(fresh.map(d => d.name).join(', '), '을')} 추가했습니다`); setQ(''); onClose();
    if (host.id !== pageId || view !== 'table') { openKindWith(host.id, { view: 'table' }); if (host.id !== pageId) go('k/' + host.id); else onApply({ ...now, view: 'table' }); } };
  const askClaude = async () => { if (busy || !q.trim()) return; setBusy(true); const asked = q;
    try { const r = await fetch('/api/parse', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ what: kind && looksLikeRollup(asked, kind, kinds) ? 'rollup' : 'lens', text: asked, kind: pageId, values }) }), j = await r.json().catch(() => ({}));
      if (!r.ok) setAi({ q: asked, error: j.error || '클로드의 해석을 받지 못했습니다. 서버가 켜져 있고 클로드에 연결되어 있는지 확인해 주세요.' });
      else if (j.raw) { const c = checkLens(j.raw, like); setAi('error' in c ? { q: asked, error: c.error } : { q: asked, lens: c }); } // 서버가 검사한 것을 화면에서도 한 번 더 검사한다
      else if (j.rollups) { const host = S.kinds.get(j.rollups.host); setAi(host ? { q: asked, roll: { host, defs: j.rollups.defs } } : { q: asked, error: '칸을 만들 종류를 찾지 못했습니다' }); }
      else setAi({ q: asked, error: j.error || '해석하지 못했습니다' });
    } catch { setAi({ q: asked, error: '요청을 보내지 못했습니다. 서버가 켜져 있는지 확인해 주세요.' }); }
    setBusy(false); };
  const dropRoll = (d: Rollup) => { if (!kind) return; saveKind({ ...kind, rollups: (kind.rollups || []).filter(x => x.key !== d.key) }); showToast(`계산 칸 ${josa(d.name, '을')} 삭제했습니다`); };
  const exs = useMemo(() => { const src = kinds.find(k => !k.hidden && k.props.some(p => p.from === like.id || (p.type === 'rel' && p.to === like.id))); const num = like.props.find(p => p.type === 'number' && p.key !== 'year'); return [...lensExamples(like, values), ...(src ? [`${like.name}마다 남은 ${src.name} 수`] : like.id === 'trip' ? ['여행마다 그 기간의 지출 합계'] : []), ...(num && kind ? [`${num.name.replace(/\([^)]*\)/g, '')} 곱하기 1.1`] : [])].slice(0, 4); }, [like, values]);
  return <div className="form col words">
    <input ref={ref} className="kin" type="text" autoComplete="off" value={q} aria-label="말로 만들기" placeholder={`예: ${exs[0] || '올해 것만 최신순으로'}`} onChange={e => setQ(e.target.value)}
      onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); if (fx) addFx(); else if (roll) addRoll(); else if (lens && !lens.viewNo) { onApply({ ...lens, sort: lens.sort }); onClose(); } else if (needAi && !off) askClaude(); } else if (e.key === 'Escape') { e.stopPropagation(); onClose(); } }} />
    {!q.trim() ? <div className="wex"><span className="note-ex">보기나 계산 칸을 말로 입력하면 만들기 전에 해석한 결과를 보여 줍니다. 눌러서 입력</span>{exs.map(x => <button key={x} className="tool" onClick={() => { setQ(x); ref.current?.focus(); }}>{x}</button>)}</div> : null}
    {q.trim() ? <div className="kpv wpv" aria-live="polite">
      {fx && kind ? <><b>{kind.name}의 수식 칸</b><span className="pchip">{fx.name}<small>{exprText(fx.expr, kind.props)}</small></span></>
        : roll ? <><b>{roll.host.name}의 계산 칸</b>{roll.defs.map(d => <span key={d.key} className="pchip">{d.name}<small>{rollupText(d, roll.host, S.kinds)}</small></span>)}</>
        : lens?.viewNo ? <span className="note-ex">{VIEW_LABEL[lens.viewNo]} 보기는 이 종류에서 사용할 수 없습니다.</span>
        : lens ? <><b>보기</b>{parts.map(x => <span key={x} className="pchip">{x}</span>)}{lens.unknown.length ? <span className="wun">알아듣지 못한 말: {lens.unknown.join(', ')}</span> : null}</>
        : <span className="note-ex">{rollErr || '아직 이해하지 못했습니다. "올해", "별점 높은 순", "상태별로"처럼 속성 이름과 조건을 입력해 보세요.'}</span>}
      {fromAi && !fromAi.error ? <span className="note-ex">클로드가 해석했습니다.</span> : null}</div> : null}
    {q.trim() ? <div className="btns">
      {fx ? <button className="btn p" onClick={addFx}>수식 칸 추가</button> : roll ? <button className="btn p" onClick={addRoll}>계산 칸 추가</button> : lens && !lens.viewNo ? <>
        <button className="btn p" onClick={() => { onApply({ ...lens }); onClose(); }}>적용</button>
        <input className="cin wnm" type="text" key={lens.name} defaultValue={lens.name} aria-label="보기 이름" placeholder="보기 이름" onChange={e => setNm(e.target.value)} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') save(); }} />
        <button className="btn" onClick={save}>보기로 저장</button></> : null}
      {needAi ? (off ? <span className="note-ex">{SAMPLE ? '샘플에서는 정해진 규칙으로 해석할 수 있는 말만 사용할 수 있습니다. 맥에서 실행한 앱에서는 해석하지 못한 말을 클로드가 해석합니다.' : '서버가 켜져 있으면 해석하지 못한 말을 클로드가 해석합니다.'}</span>
        : <button className="btn" disabled={busy} onClick={askClaude}>{busy ? '클로드가 해석하고 있습니다' : '클로드에게 해석 요청'}</button>) : null}
      <button className="btn q" onClick={onClose}>닫기</button></div> : null}
    {saved.length || kind?.rollups?.length || kind?.formulas?.length ? <div className="wex">
      {saved.length ? <><span className="note-ex">저장한 보기</span>{saved.map(l => <span key={l.id} className="tg">{l.name}<button aria-label={`${l.name} 보기 삭제`} onClick={() => saveSettings({ lenses: { ...lists, [pageId]: saved.filter(x => x.id !== l.id) } })}>×</button></span>)}</> : null}
      {kind?.rollups?.length ? <><span className="note-ex">계산 칸</span>{kind.rollups.map(d => <span key={d.key} className="tg" title={rollupText(d, kind, S.kinds)}>{d.name}<button aria-label={`계산 칸 ${d.name} 삭제`} onClick={() => dropRoll(d)}>×</button></span>)}</> : null}
      {kind?.formulas?.length ? <><span className="note-ex">수식 칸</span>{kind.formulas.map(f => <span key={f.key} className="tg" title={exprText(f.expr, kind.props)}>{f.name}<button aria-label={`수식 칸 ${f.name} 삭제`} onClick={() => dropFx(f)}>×</button></span>)}</> : null}</div> : null}
  </div>;
}

// 필터 하나를 더한다. 걸린 필터가 있으면 그리고와 또는을 고를 수 있고, 또는을 고르면 마지막 조건과 묶는다(한 단계까지)
// 관계 조건(어느 기록과 이어진 것)에서 고를 기록: 이 표의 기록과 많이 이어진 기록부터 300건
function relCandidates(base: Rec[]): [string, string][] {
  const look = relLook(), cnt = new Map<string, number>(); for (const r of base.slice(0, 5000)) for (const id of look.of(r.id) || []) cnt.set(id, (cnt.get(id) || 0) + 1);
  return [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 300).map(([id, n]) => { const r = S.recs.get(id); return [id, `${r?.title || '제목 없음'} (${S.kinds.get(r?.kind || '')?.name || '기록'}, ${n}건)`] as [string, string]; });
}
const REL_OPS: [Op, string][] = [['has', '연결된 기록'], ['any', '있음'], ['none', '없음']];
export function FilterForm({ all, fk, setFk, onAdd, onClose, canOr, relOpts }: { all: Prop[]; fk: string; setFk: (k: string) => void; onAdd: (f: Filter, or: boolean) => void; onClose: () => void; canOr?: boolean; relOpts?: () => [string, string][] }) {
  const p = all.find(x => x.key === fk) || all[0], isKind = p.key === 'kind', isRel = p.key === REL_KEY, ops = isKind ? OPS.select : isRel ? REL_OPS : p.key === CHK_KEY ? CHK_OPS : OPS[p.type];
  const vRef = useRef<HTMLInputElement>(null), [or, setOr] = useState(false);
  const relList = useMemo(() => isRel ? relOpts?.() || [] : [], [isRel]);
  const opts = isKind ? (p.options?.length ? p.options : WORKS).map(k => [k, S.kinds.get(k)?.name || k] as [string, string]) : isRel ? relList : p.type === 'rel' ? recsOf(p.to || '').slice(0, 300).map(r => [r.id, r.title || '제목 없음'] as [string, string]) : (p.options || []).map(o => [o, o] as [string, string]);
  // 고른 값과 조건은 속성마다 따로 기억한다(속성을 바꾸면 그 속성의 첫 값으로 돌아간다)
  const [pick, setPick] = useState<Record<string, string>>({}), val = pick['v:' + p.key] ?? (p.type === 'select' || p.type === 'rel' ? opts[0]?.[0] ?? '' : ''), op = (pick['o:' + p.key] ?? ops[0][0]) as Op;
  const bare = p.type === 'check' || op === 'any' || op === 'none';
  const add = () => {
    const v = bare ? '' : p.type === 'select' || p.type === 'date' || p.type === 'rel' ? val : String(vRef.current?.value ?? '').trim();
    if (!bare && v === '') { vRef.current?.focus(); return; }
    onAdd({ key: p.key, op, value: v }, or && !!canOr);
  };
  return <div className="form">{canOr ? <Seg value={or ? 'or' : 'and'} label="앞의 조건과 연결하는 방법" options={[['and', '그리고'], ['or', '또는']]} onChange={v => setOr(v === 'or')} /> : null}<Select label="속성" value={p.key} options={all.map(x => [x.key, x.name] as [string, string])} onChange={v => setFk(v || all[0].key)} />
    {bare ? null : p.type === 'select' || p.type === 'rel' ? <Select label="값" value={val} options={opts} onChange={v => setPick({ ...pick, ['v:' + p.key]: v || '' })} />
      : p.type === 'date' ? <DateField label="값" value={val || null} empty="날짜 고르기" clear={false} onChange={v => setPick({ ...pick, ['v:' + p.key]: v || '' })} />
      : <input ref={vRef} key={p.key} aria-label="값" placeholder="값" type={p.type === 'number' || p.type === 'rating' ? 'number' : 'text'} {...(p.type === 'rating' ? { min: 0, max: 5, step: 0.5, defaultValue: 4 } : {})} onKeyDown={e => { if (e.key === 'Enter' && !(e.nativeEvent as any).isComposing) add(); }} />}
    <Select label="조건" value={op} options={ops.map(o => [o[0], o[1]] as [string, string])} onChange={v => setPick({ ...pick, ['o:' + p.key]: v || ops[0][0] })} />
    <button className="btn p" onClick={add}>추가</button><button className="btn" onClick={onClose}>닫기</button></div>;
}
// 속성 추가. 관계는 이을 종류와 개수와 반대쪽 이름을, 수식은 식을 함께 정한다. 표에서 숨긴 칸은 여기서 다시 보이게 한다
type NewType = PropType | 'fx';
export function PropForm({ kind, onClose, hidden = [], onShow }: { kind: Kind; onClose: () => void; hidden?: { id: string; name: string }[]; onShow?: (id: string) => void }) {
  const n = useRef<HTMLInputElement>(null), o = useRef<HTMLInputElement>(null), b = useRef<HTMLInputElement>(null), [type, setType] = useState<NewType>('text'), [to, setTo] = useState(''), [many, setMany] = useState(true);
  const targets = kindList().filter(k => !k.hidden && !k.sub && k.id !== 'stress' && k.id !== 'ask').map(k => [k.id, k.name] as [string, string]);
  const add = () => {
    const name = n.current!.value.trim(); if (!name) { n.current!.focus(); return; }
    if (type === 'fx') { const f = parseFormula(o.current?.value || '', kind); if ('error' in f) { showToast(f.error); o.current?.focus(); return; }
      if (!editKind(kind.id, k => k.props.some(p => p.name === name) || (k.formulas || []).some(x => x.name === name) ? { error: '같은 이름의 칸이 이미 있습니다' } : { ...k, formulas: [...(k.formulas || []), { key: newKey(k), name: name.slice(0, 24), expr: f.expr }] }, `${kind.name}에 수식 칸 ${josa(name, '을')} 추가했습니다`)) return;
      onClose(); return; }
    const p: Prop = { key: type === 'rating' && !kind.props.some(x => x.key === 'rating') && !kind.gone?.includes('rating') ? 'rating' : newKey(kind), name, type };
    if (type === 'select') { const list = (o.current?.value || '').split(/\s*,\s*/).map(s => s.trim()).filter(Boolean); p.options = list.length ? list : ['예정', '진행 중', '완료']; }
    if (type === 'rel') { if (!to) { showToast('연결할 종류를 선택해 주세요'); return; } p.to = to; if (many) p.many = true; const back = b.current?.value.trim(); if (back) p.back = back.slice(0, 24); }
    if (!editKind(kind.id, k => addPropTo(k, p), `${kind.name}에 ${name} 속성을 추가했습니다`)) return;
    onClose(); requestAnimationFrame(() => { const x = document.getElementById('tbx'); if (x) x.scrollLeft = x.scrollWidth; });
  };
  const types: [NewType, string][] = [...(Object.keys(TYPE_LABEL) as PropType[]).map(x => [x, TYPE_LABEL[x]] as [NewType, string]), ['fx', '수식']];
  return <div className="form wrapf"><input ref={n} type="text" autoFocus aria-label="속성 이름" placeholder={type === 'rel' ? '속성 이름, 예: 관련 책' : type === 'fx' ? '칸 이름, 예: 부가세 포함' : '속성 이름, 예: 같이 본 사람'} /><Select label="유형" value={type} options={types} onChange={v => setType((v || 'text') as NewType)} />
    {type === 'select' ? <input ref={o} type="text" aria-label="선택지" placeholder="선택지 입력, 쉼표로 구분" /> : null}
    {type === 'fx' ? <input ref={o} type="text" aria-label="식" placeholder={`수식 입력, 예: ${kind.props.find(p => p.type === 'number')?.name || '금액'} * 1.1`} /> : null}
    {type === 'rel' ? <><Select label="연결할 종류" value={to || null} hint="연결할 종류 선택" options={targets} onChange={v => setTo(v || '')} /><Seg value={many ? 'm' : 'o'} label="연결할 기록 수" options={[['o', '하나'], ['m', '여럿']]} onChange={v => setMany(v === 'm')} /><input ref={b} type="text" aria-label="반대쪽 이름" placeholder={`반대쪽 이름, 예: ${kind.name}`} /></> : null}
    <button className="btn p" onClick={add}>{type === 'fx' ? '수식 칸 추가' : '속성 추가'}</button><button className="btn" onClick={onClose}>닫기</button>
    {hidden.length ? <div className="wex"><span className="note-ex">숨긴 칸</span>{hidden.map(c => <button key={c.id} className="tool" onClick={() => onShow?.(c.id)}><Ico k="eye" />{c.name}</button>)}</div> : null}</div>;
}
