// 표의 보기 설정(2026-12-01): 기록 안의 표를 표 말고도 칸반, 캘린더, 리스트, 갤러리로 보는 일의 계산.
// 쓸 수 있는 보기 고르기, 칸반을 나눌 칸과 캘린더의 날짜 칸의 기본값, 종류 정의에 두는 보기 설정(Kind.tv)의 읽기와 고치기,
// 기기에 둔 정렬과 필터가 말이나 클로드가 정한 설정을 따르는 일, 클로드 창구(set_view)의 대상 찾기와 값 검사를 맡는다.
// 화면과 떨어진 계산이라 logic.test.ts로 시험하고 서버도 함께 쓴다.
import { Filter, fmt, Kind, Prop, Rec, TableView, VIEW_LABEL, ViewId } from './model';
import { checkLens, WORD_VIEWS } from './lens';
import { okFilter, Sort } from './query';
import { ChildIndex, tablesOf } from './rectable';

// 기록 안의 표에서 고를 수 있는 보기의 차례
export const TV_VIEWS: ViewId[] = ['table', 'board', 'calendar', 'list', 'wall'];
// 칸반의 칸마다, 리스트와 갤러리에서 처음 그리는 카드 수(1만 줄짜리 표도 느려지지 않게). 더 보기는 같은 수만큼 더한다
export const BOARD_CAP = 40, CARD_FIRST = 30, CARD_MORE = 100;

export const boardProps = (k: Pick<Kind, 'props'>): Prop[] => k.props.filter(p => p.type === 'select' && p.key !== 'kind' && (p.options || []).length > 0);
export const dateProps = (k: Pick<Kind, 'props'>): Prop[] => k.props.filter(p => p.type === 'date');
// 칸반을 나눌 칸의 기본값: 상태가 있으면 상태, 없으면 첫 선택 칸
export const defaultBy = (k: Pick<Kind, 'props'>): string => { const s = boardProps(k); return (s.find(p => p.key === 'status') || s[0])?.key || ''; };
// 캘린더의 날짜 칸의 기본값: 키가 date인 칸, 없으면 첫 날짜 칸
export const defaultDate = (k: Pick<Kind, 'props'>): string => { const d = dateProps(k); return (d.find(p => p.key === 'date') || d[0])?.key || ''; };

// 그 표에서 쓸 수 있는 보기: 표와 리스트는 늘, 칸반은 선택 칸이 있을 때, 캘린더는 날짜 칸이 있을 때, 갤러리는 사진이나 표지가 있을 때
export function tableViews(k: Pick<Kind, 'props' | 'cover'>, photos: boolean): ViewId[] {
  return TV_VIEWS.filter(v => v === 'board' ? boardProps(k).length > 0 : v === 'calendar' ? dateProps(k).length > 0 : v === 'wall' ? photos || k.cover === 'poster' || k.cover === 'square' : true);
}

// 저장된 보기 설정을 그 표에 맞게 읽는다. 쓸 수 없는 보기는 표로, 없는 칸은 기본 칸으로 돌린다
export interface TvNow { v: ViewId; by: string; date: string }
export function tvOf(k: Kind, views: ViewId[], tv: Partial<TableView> | undefined = k.tv): TvNow {
  const v = tv?.v && views.includes(tv.v) ? tv.v : views.includes('table') ? 'table' : views[0] || 'table';
  const by = tv?.by && boardProps(k).some(p => p.key === tv.by) ? tv.by : defaultBy(k);
  const date = tv?.date && dateProps(k).some(p => p.key === tv.date) ? tv.date : defaultDate(k);
  return { v, by, date };
}

// 보기 설정을 고친 종류. 보기와 칸(v, by, date)을 주면 at을, 정렬과 필터와 그룹(lens)을 주면 lat을 그때로 찍는다.
// lens는 준 것으로 통째로 바꾼다(말로 "완료 안 된 것만"이라고 하면 앞서 말로 정한 정렬은 남기지 않는다)
export interface TvPatch { v?: ViewId; by?: string; date?: string; lens?: { filters?: Filter[]; sort?: Sort | null; group?: string } }
export function withTv(k: Kind, p: TvPatch, now: number): Kind {
  const o: TableView = k.tv ? { ...k.tv } : { v: 'table', at: 0 };
  if (p.v !== undefined || p.by !== undefined || p.date !== undefined) { if (p.v) o.v = p.v; if (p.by !== undefined) { if (p.by) o.by = p.by; else delete o.by; } if (p.date !== undefined) { if (p.date) o.date = p.date; else delete o.date; } o.at = now; }
  if (p.lens) { delete o.sort; delete o.filters; delete o.group; const l = p.lens; if (l.filters) o.filters = l.filters.filter(f => okFilter(f)); if (l.sort !== undefined) o.sort = l.sort; if (l.group !== undefined) o.group = l.group; o.lat = now; }
  return { ...k, tv: o };
}

// 기기에 둔 보는 방법(정렬, 필터, 그룹)이 종류의 보기 설정을 따르는 일. at은 기기가 마지막으로 따른 설정의 때다.
// 말이나 클로드가 정한 것(lat)이 그보다 늦으면 그 설정에 있는 것만 바꾸고, 기기에서 따로 고친 것은 다음 설정이 올 때까지 그대로 둔다.
// view, by, date는 있는 종류의 연결된 기록 보기처럼 보기를 기기에 두는 곳에서만 따른다(withView)
export interface DevState { sort: Sort; filters: Filter[]; group?: string; at?: number; view?: ViewId; by?: string; date?: string }
export function adoptTv<T extends DevState>(s: T, tv: TableView | undefined, def: Sort, withView = false): T {
  if (!tv) return s; const seen = s.at || 0, lat = tv.lat || 0, at = tv.at || 0;
  if (lat <= seen && (!withView || at <= seen)) return s;
  const n: T = { ...s, at: Math.max(seen, lat, withView ? at : 0) };
  if (lat > seen) { if (tv.filters) n.filters = tv.filters.filter(f => okFilter(f)); if (tv.sort !== undefined) n.sort = tv.sort || def; if (tv.group !== undefined) n.group = tv.group; }
  if (withView && at > seen) { n.view = tv.v; if (tv.by) n.by = tv.by; if (tv.date) n.date = tv.date; }
  return n;
}

// 해석한 보기를 보여 줄 한 줄의 앞머리: "칸반(상태별)", "캘린더(마감일 기준)"
export function viewText(v: ViewId, k: Pick<Kind, 'props'>, by?: string, date?: string): string {
  const bp = k.props.find(p => p.key === by), dp = k.props.find(p => p.key === date);
  return VIEW_LABEL[v] + (v === 'board' && bp ? `(${bp.name}별)` : v === 'calendar' && dp ? `(${dp.name} 기준)` : '');
}

// 기록 안의 표의 말로 만들기 입력 예시: 그 표의 칸으로 만든다(칸반, 캘린더, 금액 큰 순, 완료 안 된 것)
export function tableExamples(k: Pick<Kind, 'props'>, views: ViewId[]): string[] {
  const out: string[] = [], bp = boardProps(k).find(p => p.key === defaultBy(k)), dp = k.props.find(p => p.key === defaultDate(k));
  const num = k.props.find(p => p.type === 'number' && p.key !== 'no'), st = k.props.find(p => p.key === 'status' && p.type === 'select' && (p.options || []).length > 1);
  if (views.includes('board') && bp) out.push(`${bp.name}별 칸반으로 보여 줘`);
  if (views.includes('calendar') && dp) out.push(`${dp.name}로 캘린더`);
  if (num) out.push(`${num.name} 큰 순으로`);
  if (st) out.push(`${st.options![st.options!.length - 1]} 안 된 것만`);
  if (dp && out.length < 4) out.push('이번 달 것만 표로');
  return out.slice(0, 4);
}

// 칸반 카드와 리스트에 보일 값 몇 개: 날짜, 숫자, 선택(나누는 칸은 뺀다), 태그. 빈 값은 건너뛰고 셋까지
export function rowInfo(k: Pick<Kind, 'props'>, r: Rec, skip: string[] = []): string[] {
  const out: string[] = [];
  for (const p of k.props) {
    if (out.length >= 3) break; if (skip.includes(p.key) || p.key === 'no') continue; const v = r.props[p.key];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (p.type === 'date' && typeof v === 'string') out.push(fmt(v));
    else if (p.type === 'number' && Number.isFinite(Number(v))) out.push(`${p.name} ${Number(v).toLocaleString('ko-KR')}`);
    else if (p.type === 'select') out.push(String(v));
    else if (p.type === 'tags' && Array.isArray(v)) out.push(v.slice(0, 3).join(', '));
  }
  return out;
}

// 같은 칸 구성(표 종류)을 쓰는 기록의 수. 보기 설정은 이 기록들이 함께 쓴다
export function sharedCount(kindId: string, recs: Iterable<Rec>, ix: ChildIndex, alive: (id: string) => boolean): number {
  const s = new Set<string>();
  for (const [p, m] of ix) if (m.has(kindId) && alive(p)) s.add(p);
  for (const r of recs) if (!r.deleted && Array.isArray(r.props.tables) && r.props.tables.includes(kindId)) s.add(r.id);
  return s.size;
}

/* ---------- 클로드 창구의 set_view ---------- */
// 대상 찾기: parent를 주면 그 기록의 표 가운데 이름이나 id가 맞는 것(하나뿐이면 이름이 없어도 된다), 아니면 종류나 표의 이름이나 id.
// 같은 이름의 표가 여럿이면 parent를 달라고 알린다(표 종류마다 그 표를 쓰는 기록을 적는다)
export interface ViewTarget { kind: Kind; linked: boolean; parent?: Rec }
export function findViewTarget(a: { table?: string; parent?: string }, recs: Rec[], kinds: Map<string, Kind>, ix: ChildIndex): ViewTarget | { error: string } {
  const q = String(a.table || '').trim(), byId = (id: string) => recs.find(r => r.id === id && !r.deleted);
  if (a.parent) {
    const host = byId(String(a.parent)); if (!host) return { error: 'parent의 기록이 없습니다. id를 확인해 주세요.' };
    const list = tablesOf(host, ix, kinds); if (!list.length) return { error: `"${host.title || '제목 없음'}" 기록에는 표가 없습니다.` };
    const hit = q ? list.filter(e => e.id === q || e.kind.id === q || e.kind.name === q) : list.length === 1 ? list : [];
    if (hit.length !== 1) return { error: `${q ? `"${q}" 표를 찾지 못했습니다.` : '표가 여럿이라 table에 표 이름을 주어야 합니다.'} 이 기록의 표: ${list.map(e => `${e.kind.name}(${e.linked ? '연결된 기록 보기, ' : ''}id ${e.kind.id})`).join(', ')}` };
    return { kind: hit[0].kind, linked: hit[0].linked, parent: host };
  }
  if (!q) return { error: 'table에 종류나 표의 이름이나 id를 주세요. 기록 안의 표면 parent에 그 표가 든 기록의 id를 함께 줍니다.' };
  const live = [...kinds.values()].filter(k => !k.hidden && k.id !== 'stress' && k.id !== 'ask'), id = live.find(k => k.id === q);
  if (id) return { kind: id, linked: false };
  const named = live.filter(k => k.name === q);
  if (named.length === 1) return { kind: named[0], linked: false };
  if (named.length > 1) {
    const who = (kid: string) => [...ix].filter(([, m]) => m.has(kid)).map(([p]) => byId(p)).filter((r): r is Rec => !!r).map(r => `${r.title || '제목 없음'}(id ${r.id})`).slice(0, 5).join(', ');
    return { error: `"${q}" 이름의 표가 ${named.length}개 있습니다. parent에 그 표가 든 기록의 id를 주거나 table에 표 종류 id를 주세요. ${named.map(k => `표 종류 id ${k.id}: ${who(k.id) || '쓰는 기록 없음'}`).join(' / ')}` };
  }
  return { error: `"${q}" 종류나 표가 없습니다. list_kinds로 이름을 확인해 주세요.` };
}

// 그 대상에서 쓸 수 있는 보기: 기록 안의 표와 연결된 기록 보기는 tableViews, 종류 화면은 그 종류의 보기 가운데 말로 바꿀 수 있는 것
export function targetViews(t: { kind: Kind; linked: boolean }, photos: boolean): ViewId[] {
  return t.kind.sub || t.linked ? tableViews(t.kind, photos) : t.kind.views.filter(v => WORD_VIEWS.includes(v));
}

// set_view의 값 검사. 보기 이름, 나누는 칸, 날짜 칸은 그 표에 있는 것만, 정렬과 필터는 말로 만들기의 답 검사(checkLens)를 거친 것만 받는다.
// 하나라도 틀리면 바꾸지 않고 까닭을 돌려준다
export function checkSetView(a: any, t: { kind: Kind; linked: boolean }, views: ViewId[]): TvPatch | { error: string } {
  const k = t.kind, names = views.map(v => VIEW_LABEL[v]).join(', '), errs: string[] = [], patch: TvPatch = {};
  const vw = a?.view == null ? '' : String(a.view).trim();
  if (vw) { const v = views.find(x => VIEW_LABEL[x] === vw || x === vw); if (v) patch.v = v; else errs.push(`"${vw}" 보기는 이 표에서 쓸 수 없습니다. 쓸 수 있는 보기: ${names}${!boardProps(k).length && /칸반|board/.test(vw) ? '(칸반은 선택 칸이 있어야 합니다)' : !dateProps(k).length && /캘린더|calendar/.test(vw) ? '(캘린더는 날짜 칸이 있어야 합니다)' : ''}`); }
  const find = (n: any) => k.props.find(p => p.name === String(n).trim() || p.key === String(n).trim());
  if (a?.by) { const p = find(a.by); if (p && p.type === 'select' && p.key !== 'kind') patch.by = p.key; else errs.push(`칸반을 나눌 칸은 선택 칸이어야 합니다. 이 표의 선택 칸: ${boardProps(k).map(p => p.name).join(', ') || '없음'}`); }
  if (a?.date) { const p = find(a.date); if (p && p.type === 'date') patch.date = p.key; else errs.push(`캘린더의 날짜 칸은 날짜 칸이어야 합니다. 이 표의 날짜 칸: ${dateProps(k).map(p => p.name).join(', ') || '없음'}`); }
  const hasLens = a && (a.sort !== undefined || a.filters !== undefined);
  if (hasLens) {
    const fs = Array.isArray(a.filters) ? a.filters : [], srt = a.sort && typeof a.sort === 'object' ? a.sort : null;
    if (a.filters !== undefined && !Array.isArray(a.filters)) errs.push('filters는 목록으로 주세요.');
    if (!fs.length && !srt) patch.lens = { filters: [], sort: null };
    else {
      const c = checkLens({ 필터: fs, 정렬: srt ? { 속성: srt.속성 ?? srt.property ?? srt.prop, dir: srt.dir } : null }, { ...k, views: [] });
      if ('error' in c) errs.push(/^이해하지 못한 말: /.test(c.error) ? c.error.replace(/^이해하지 못한 말: /, '이 표에 맞지 않는 조건: ') + '. 속성 이름과 조건을 list_kinds로 확인해 주세요.' : c.error);
      else if (c.unknown.length) errs.push(`이 표에 맞지 않는 조건: ${c.unknown.join(', ')}. 속성 이름과 조건을 list_kinds로 확인해 주세요.`);
      else { if (srt && !c.sort) errs.push('정렬할 속성을 찾지 못했습니다.'); patch.lens = { filters: c.filters, sort: c.sort }; }
    }
  }
  if (errs.length) return { error: errs.join(' ') };
  if (patch.v === undefined && patch.by === undefined && patch.date === undefined && !patch.lens) return { error: `바꿀 것을 주세요: view(${names}), by(칸반을 나눌 선택 칸), date(캘린더의 날짜 칸), sort, filters 가운데 하나 이상.` };
  return patch;
}

// list_kinds와 set_view의 답에 적는 지금 보기 설정
export function tvBrief(k: Kind, views: ViewId[], perDevice: boolean): Record<string, any> {
  const n = tvOf(k, views), bp = k.props.find(p => p.key === n.by), dp = k.props.find(p => p.key === n.date);
  return { 지금: perDevice && !k.tv ? '기기마다 다름' : VIEW_LABEL[n.v], 쓸수있는보기: views.map(v => VIEW_LABEL[v]), ...(views.includes('board') && bp ? { 칸반나누는칸: bp.name } : {}), ...(views.includes('calendar') && dp ? { 캘린더날짜칸: dp.name } : {}) };
}
