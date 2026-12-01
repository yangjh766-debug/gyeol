// 보기: 필터와 정렬과 그룹을 묶어 이름을 붙인 것. 속성 유형을 보고 알아서 만드는 보기, 말로 적은 것을 규칙으로 알아듣는 일,
// 규칙이 못 알아들은 말을 클로드에게 넘길 때의 지시문과 답 검사를 맡는다. 화면과 떨어진 계산이라 logic.test.ts로 시험하고 서버도 함께 쓴다.
import { Filter, Kind, Op, Prop, TITLE, VIEW_LABEL, ViewId } from './model';
import { doneOption, filterLabel, isPeriod, orGroup, PERIODS, REL_KEY, Sort, sortLabel } from './query';
import type { ColState } from './columns';

// cols: 표의 칸 설정(숨김, 순서, 합계 줄의 계산). 저장한 보기에 함께 담는다
export interface Lens { id: string; name: string; filters: Filter[]; sort?: Sort | null; group?: string; view?: ViewId; auto?: boolean; cols?: ColState }
type KindLike = Pick<Kind, 'id' | 'name' | 'props'> & { views?: ViewId[] };

const bare = (n: string) => n.replace(/\([^)]*\)/g, '').trim(); // "거리(km)"는 "거리"
// 받침에 따라 고르는 조사: josa('여행', '을', '를')은 '여행을'
export const josa = (w: string, a: string, b: string): string => { const c = w.charCodeAt(w.length - 1) - 0xac00; return w + (c >= 0 && c < 11172 ? (c % 28 ? a : b) : /[0-9]$/.test(w) ? (/[013678]$/.test(w) ? a : b) : b); };
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const statusOf = (k: KindLike) => k.props.find(p => p.key === 'status' && p.type === 'select' && (p.options || []).length > 1);
const dateOf = (k: KindLike) => k.props.find(p => p.key === 'date' && p.type === 'date') || k.props.find(p => p.type === 'date');
const isDue = (p?: Prop) => !!p && /기한|마감|예정|까지|유통/.test(p.name);
const amountOf = (k: KindLike) => k.props.find(p => p.type === 'number' && (p.key === 'amount' || /금액|가격|비용|경비/.test(p.name)));
const ratingOf = (k: KindLike) => k.props.find(p => p.type === 'rating');
// 완료한 것을 가리키는 말: 영화는 본 것, 책은 읽은 것
const DONE_WORD: Record<string, string> = { movie: '본 것', book: '읽은 것', music: '들은 것', works: '감상한 것', quiz: '푼 것' };

/* ---------- 알아서 만드는 보기 ----------
   속성 유형만 보고 만든다: 기한이 있으면 이번 주와 지남, 상태가 있으면 올해 마친 것과 상태별, 날짜가 있으면 이번 달과 올해, 별점이 있으면 높은 것, 금액이 있으면 큰 순.
   사용자가 만든 종류에도 같은 규칙이 적용된다. 날짜는 "올해" 같은 상대 기간으로 적어 해가 바뀌어도 맞는다. */
export function autoLenses(k: KindLike): Lens[] {
  const out: Lens[] = [], st = statusOf(k), date = dateOf(k), rating = ratingOf(k), amount = amountOf(k), done = doneOption(st), own = ['chores', 'ledger', 'pantry', 'shop'].includes(k.views?.[0] || '');
  const put = (id: string, name: string, filters: Filter[], sort?: Sort, group?: string) => { if (out.length < 6 && !out.some(x => x.name === name)) out.push({ id: 'a:' + id, name, filters, sort: sort || null, ...(group ? { group } : {}), ...(own ? { view: 'table' as ViewId } : {}), auto: true }); };
  // 재료는 지금 있는 것만 센다(다 쓰거나 버린 재료의 유통기한은 지나도 챙길 일이 아니다)
  const open: Filter[] = st ? [{ key: 'status', op: 'not', value: '@done' }] : k.id === 'food' ? [{ key: 'state', op: 'is', value: '있음' }] : [];
  if (date && isDue(date)) {
    put('week', `이번 주 ${date.name}`, [{ key: date.key, op: 'in', value: '@week' }, ...open], { key: date.key, dir: 1 });
    put('late', `${date.name} 지남`, [{ key: date.key, op: 'in', value: '@past' }, ...open], { key: date.key, dir: 1 });
  }
  const flow = k.props.find(p => p.type === 'select' && (p.options || []).includes('지출') && (p.options || []).includes('수입'));
  if (amount && date) put('big', flow ? '이번 달 큰 지출' : `이번 달 ${amount.name} 큰 순`, [{ key: date.key, op: 'in', value: '@month' }, ...(flow ? [{ key: flow.key, op: 'is' as Op, value: '지출' }] : [])], { key: amount.key, dir: -1 });
  else if (amount) put('big', `${amount.name} 큰 순`, [], { key: amount.key, dir: -1 });
  if (date && !isDue(date)) {
    if (st && done) put('year', `올해 ${DONE_WORD[k.id] || done}${rating ? `(${rating.name} 높은 순)` : ''}`, [{ key: date.key, op: 'in', value: '@year' }, { key: 'status', op: 'is', value: '@done' }], rating ? { key: rating.key, dir: -1 } : { key: date.key, dir: -1 });
    else { if (!amount) put('month', '이번 달', [{ key: date.key, op: 'in', value: '@month' }], { key: date.key, dir: -1 }); put('year', rating ? `올해(${rating.name} 높은 순)` : '올해', [{ key: date.key, op: 'in', value: '@year' }], rating ? { key: rating.key, dir: -1 } : { key: date.key, dir: -1 }); }
  }
  // 상태: 마지막(완료)을 뺀 선택지를 두 개까지
  if (st) for (const o of (st.options || []).slice(0, -1).slice(isDue(date) ? 1 : 0, 2)) put('st:' + o, o, [{ key: 'status', op: 'is', value: o }], date ? { key: date.key, dir: isDue(date) ? 1 : -1 } : undefined);
  if (rating) put('top', `${rating.name} 4.5 이상`, [{ key: rating.key, op: 'gte', value: '4.5' }], { key: rating.key, dir: -1 });
  // 메모의 단계: 단계마다 하나씩(임시, 문헌, 영구, 구조). 단계가 비어 있는 메모는 임시로 센다
  const stage = k.props.find(p => p.key === 'stage' && p.type === 'select' && p.def != null);
  if (stage) { out.length = 0; for (const o of stage.options || []) put('stage:' + o, `${o} 메모`, [{ key: 'stage', op: 'is', value: o }], date ? { key: date.key, dir: -1 } : undefined); }
  const check = !k.views?.includes('quad') ? k.props.find(p => p.type === 'check') : undefined;
  if (check) put('ck:' + check.key, check.name, [{ key: check.key, op: 'on', value: '' }]);
  return out;
}
// 저장한 보기와 지금 화면의 조건이 같은지
export const sameLens = (a: { filters: Filter[]; sort?: Sort | null; group?: string }, b: { filters: Filter[]; sort?: Sort | null; group?: string }, def: Sort): boolean =>
  JSON.stringify(a.filters) === JSON.stringify(b.filters) && JSON.stringify(a.sort || def) === JSON.stringify(b.sort || def) && (a.group || '') === (b.group || '');
// 보기의 조건을 화면에 적는 말
// view, by, date가 있으면(말로 정한 보기) 맨 앞에 "칸반(상태별)", "캘린더(마감일 기준)"처럼 적는다
export function lensParts(l: { filters: Filter[]; sort?: Sort | null; group?: string; view?: ViewId; by?: string; date?: string }, props: Prop[], kindName?: (id: string) => string | undefined, recTitle?: (id: string) => string | undefined): string[] {
  const all = [TITLE, ...props], g = props.find(p => p.key === l.group), by = props.find(p => p.key === l.by), dt = props.find(p => p.key === l.date);
  const vw = l.view ? VIEW_LABEL[l.view] + (l.view === 'board' && by ? `(${by.name}별)` : l.view === 'calendar' && dt ? `(${dt.name} 기준)` : '') : by ? `칸반 기준: ${by.name}` : dt ? `캘린더 날짜 칸: ${dt.name}` : '';
  return [...(vw ? [vw] : []), ...l.filters.map(f => filterLabel(f, all, kindName, recTitle)), ...(l.sort ? [sortLabel(l.sort, all)] : []), ...(g ? [`${g.name}별 그룹`] : [])].filter(Boolean);
}

/* ---------- 말로 보기 만들기 ----------
   "올해 본 영화만 별점 높은 순으로", "기한 지난 것만", "동행이 민준인 여행을 최근 순으로"처럼 적은 말을 규칙으로 알아듣는다.
   알아들은 자리는 글에서 지워 나가고, 끝까지 남은 말은 못 알아들은 것(unknown)으로 돌려준다. */
// view, by, date: 말에 보기 이름이 있을 때(칸반, 캘린더, 리스트 따위)의 보기와 칸반을 나누는 칸과 캘린더의 날짜 칸. viewNo: 말한 보기를 이 표에서 쓸 수 없을 때 그 보기
export interface ParsedLens { filters: Filter[]; sort: Sort | null; group: string; name: string; unknown: string[]; view?: ViewId; by?: string; date?: string; viewNo?: ViewId }
// 말로 바꿀 수 있는 보기(전용 화면은 뺀다)
export const WORD_VIEWS: ViewId[] = ['table', 'board', 'calendar', 'list', 'wall', 'quad'];
// 보기 이름. 표, 리스트, 목록은 "표로", "목록으로", "리스트 보기"처럼 로나 보기가 붙을 때만 보기로 본다(발표, 항목 목록 같은 말과 헷갈리지 않게).
// 끝말(으로 보여 줘)을 떼기 전에 이런 말을 "표뷰"처럼 한 낱말로 바꿔 둔다(LIST_TABLE)
const VIEW_RE: [ViewId, string][] = [
  ['board', '칸반(?:\\s*보드)?'], ['calendar', '캘린더|달력'], ['wall', '갤러리'], ['quad', '매트릭스|사분면'],
  ['list', '(?:^|\\s)(?:리스트|목록)뷰'], ['table', '(?:^|\\s)표뷰'],
];
const LIST_TABLE = /(^|\s)(표|리스트|목록)\s*(?:(?:보기|뷰|형태|형식)\s*(?:으로|로)?|으로|로)(?![가-힣])/g;
const VIEW_TAIL = '(?:\\s*(?:보기|뷰|형태|형식|화면))?(?:으로|로|에서|을|를|이|가|은|는|에)?(?![가-힣])';
const NUMW: Record<string, number> = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5 };
const NUM = '(\\d[\\d,]*(?:\\.\\d+)?|다섯|넷|네|셋|세|둘|두|하나|한)';
const DESC = '높은|큰|많은|비싼|긴|늦은|최근|최신|새로운|내림차', ASC = '낮은|작은|적은|싼|짧은|빠른|이른|오래된|옛날|오름차|가나다';
const GE = '이상|넘는|넘은|넘게|초과|부터|보다\\s*(?:큰|높은|많은|비싼)', LE = '이하|미만|까지|안\\s*되는|보다\\s*(?:작은|낮은|적은|싼)';
const TAIL = /\s*(으로|로)?\s*(정렬(해서|해|하고)?|정리(해서|해)?)?\s*(보여\s*줘|보여줘|보여\s*주세요|볼래|보고\s*싶어|보기|만들어\s*줘|만들어줘|만들어|해\s*줘|해줘|찾아\s*줘|찾아줘|줘)?\s*$/;
// 종류 이름처럼 쓰이는 말
const KIND_WORD: Record<string, string> = { works: '작품', money: '지출\\s*내역|내역', todo: '할\\s*일', wtask: '업무', diary: '일기' };

/* 또는: "중요하거나 긴급한 할 일", "분류가 카페 또는 식비인 이번 달 지출", "예정이거나 진행 중인 것".
   말을 또는에서 나눠 조각마다 알아듣고, 모든 조각에 같은 속성의 조건이 있으면 그 조건끼리, 없으면 조각마다 하나뿐인 조건끼리 또는으로 묶는다.
   기간과 완료 여부처럼 범위를 정하는 조건, 묶지 않은 나머지 조건은 그리고로 둔다. 한 조각에 묶을 조건이 둘 이상이면 알아듣지 못한 말로 남긴다(한 단계까지만 묶는다) */
const OR_WORD = /또는|혹은|거나(?![가-힣])/;
// recs: "11월 결산과 이어진 할 일"처럼 기록의 제목으로 관계 조건을 걸 때 찾을 기록(id와 제목)
export function parseLens(raw: string, k: KindLike, o: { today: string; values?: Record<string, string[]>; recs?: { id: string; title: string }[] }): ParsedLens | null {
  if (!OR_WORD.test(raw)) return parseOne(raw, k, o);
  const marked = (' ' + raw + ' ').replace(/(\S+?)하거나(?![가-힣])/g, '$1한 \u0001').replace(/(\S+?)이거나(?![가-힣])/g, '$1인 \u0001').replace(/(\S+?)거나(?![가-힣])/g, '$1 \u0001').replace(/\s+(?:또는|혹은)\s+/g, ' \u0001 ');
  const pieces = marked.split('\u0001').map(x => x.trim()).filter(Boolean); if (pieces.length < 2) return parseOne(raw, k, o);
  const ps = pieces.map(x => parseOne(x, k, o)), whole = parseOne(raw.replace(new RegExp(OR_WORD.source, 'g'), ' '), k, o);
  const fail = (): ParsedLens | null => whole ? { ...whole, unknown: [...whole.unknown, '또는'] } : null;
  if (ps.some(p => !p || !p.filters.length)) return fail();
  const scope = (f: Filter) => f.op === 'in' || f.value === '@done', parts = ps.map(p => p!.filters.filter(f => !scope(f)));
  const common = parts[0].map(f => f.key).find(key => parts.every(fs => fs.some(f => f.key === key)));
  const branches = common ? parts.map(fs => fs.filter(f => f.key === common)) : parts, extra = common ? parts.flatMap(fs => fs.filter(f => f.key !== common)) : [];
  if (branches.some(b => b.length !== 1)) return fail();
  const filters: Filter[] = [], seen = new Set<string>(), push = (f: Filter) => { const id = JSON.stringify(f); if (!seen.has(id)) { seen.add(id); filters.push(f); } };
  [...ps.flatMap(p => p!.filters.filter(scope)), ...extra].forEach(push); push(orGroup(branches.map(b => b[0])));
  const vw = whole ? { ...(whole.view ? { view: whole.view } : {}), ...(whole.by ? { by: whole.by } : {}), ...(whole.date ? { date: whole.date } : {}), ...(whole.viewNo ? { viewNo: whole.viewNo } : {}) } : {};
  return { filters, sort: ps.find(p => p!.sort)?.sort || null, group: ps.find(p => p!.group)?.group || '', name: raw.trim().replace(/[.!?]+$/, '').replace(TAIL, '').trim().slice(0, 24), unknown: [...new Set(ps.flatMap(p => p!.unknown))], ...vw };
}
function parseOne(raw: string, k: KindLike, o: { today: string; values?: Record<string, string[]>; recs?: { id: string; title: string }[] }): ParsedLens | null {
  const raw0 = raw, vs = (k.views || []).filter(v => WORD_VIEWS.includes(v)); if (vs.length) raw = raw.replace(LIST_TABLE, '$1$2뷰 ');
  let t = ' ' + raw.trim().replace(/[!?~·]+/g, ' ').replace(/([^\d])[.,]+/g, '$1 ').replace(/[.,]+(?=[^\d]|$)/g, ' ').replace(TAIL, '') + ' '; // 4.5와 9,000의 점과 쉼표는 남긴다
  if (!t.trim()) return null;
  const props = k.props, st = statusOf(k), date = dateOf(k), rating = ratingOf(k), amount = amountOf(k), Y = Number(o.today.slice(0, 4));
  const filters: Filter[] = [], add = (key: string, op: Op, value = '') => { if (!filters.some(x => x.key === key && x.op === op && x.value === value)) filters.push({ key, op, value }); };
  let sort: Sort | null = null, group = '';
  const cut = (re: RegExp) => { const m = t.match(re); if (m) t = t.slice(0, m.index!) + ' ' + t.slice(m.index! + m[0].length); return m; };
  const num = (s: string, unit = '') => { const n = NUMW[s] ?? Number(s.replace(/,/g, '')); return n * (unit.startsWith('만') ? 10000 : unit.startsWith('천') ? 1000 : 1); };
  // 속성을 부르는 말들: 이름 그대로, 괄호를 뺀 이름, 유형에 따른 다른 이름
  const names = (p: Prop): string[] => [...new Set([p.name, bare(p.name), ...(p.type === 'rating' ? ['별점', '평점'] : []), ...(p === amount ? ['금액', '가격', '비용'] : []), ...(p === date ? ['날짜'] : []), ...(p.key === 'title' ? ['제목', '이름'] : [])])].filter(Boolean).sort((a, b) => b.length - a.length);
  const alt = (p: Prop) => names(p).map(esc).join('|');
  const all = [TITLE, ...props.filter(p => p.key !== 'kind')];
  const END = '(?:\\s*(?:상태|중))?(?:인|한|된|이고|하고|이며)?(?:\\s*(?:것|거))?(?:만|들|도|은|는|이|가|을|를|과|와|의|으로|로)?(?![가-힣])', NOT = '(?:(?:이|가)?\\s*(?:아닌|말고|빼고|제외(?:하고|한)?)|\\s*안\\s*(?:된|한)|\\s*(?:되|하)지\\s*않은)(?![가-힣])';

  // 보기: "칸반으로", "상태별 칸반", "날짜로 캘린더", "리스트로". 그 종류에서 쓸 수 있는 보기(k.views)만 받고, 쓸 수 없는 보기는 viewNo로 알린다.
  // 칸반은 나눌 선택 칸("상태별", "담당 기준으로"), 캘린더는 쓸 날짜 칸("마감일로", "날짜 기준")을 함께 읽는다
  let view: ViewId | undefined, viewNo: ViewId | undefined, by = '', dk = '';
  if (vs.length) for (const [v, head] of VIEW_RE) { if (!cut(new RegExp(`(?:${head})${VIEW_TAIL}`))) continue; if (vs.includes(v)) view = v; else viewNo = v; break; }
  if (view === 'board') for (const p of props.filter(x => x.type === 'select' && x.key !== 'kind')) if (cut(new RegExp(`(?:${alt(p)})\\s*(?:별로?|기준(?:으로)?|(?:으로|로)\\s*(?:나눈|나눠서?|나누어서?))(?![가-힣])`))) { by = p.key; break; }
  if (view === 'calendar') for (const p of props.filter(x => x.type === 'date')) if (cut(new RegExp(`(?:${alt(p)})\\s*(?:별로?|기준(?:으로)?|으로|로)(?![가-힣])`))) { dk = p.key; break; }

  // 0. 관계: "11월 결산과 이어진", "관계가 없는 것". 제목이 날짜나 선택지로 읽히지 않게 가장 먼저 본다. 제목은 관계 말 바로 앞에 붙은 가장 긴 것을 고른다
  { const m = t.match(/\s*(?:과|와|에)\s*(?:이어진|연결된|관련된|관계된|속한)(?:\s*(?:것|거))?(?:만|들)?(?![가-힣])/);
    if (m && o.recs?.length) { const before = t.slice(0, m.index!).trimEnd(); let best: { id: string; title: string } | null = null;
      for (const r of o.recs) { const ti = r.title.trim(); if (ti.length >= 2 && before.endsWith(ti) && !/[가-힣A-Za-z0-9]/.test(before[before.length - ti.length - 1] || '') && (!best || ti.length > best.title.trim().length)) best = r; }
      if (best) { const at = before.length - best.title.trim().length; t = t.slice(0, at) + ' ' + t.slice(m.index! + m[0].length); add(REL_KEY, 'has', best.id); } }
    if (cut(/관계(?:가|는)?\s*(?:있는|이어진)(?:\s*(?:것|거))?(?:만|들)?(?![가-힣])/)) add(REL_KEY, 'any');
    else if (cut(/관계(?:가|는)?\s*(?:없는)(?:\s*(?:것|거))?(?:만|들)?(?![가-힣])/)) add(REL_KEY, 'none'); }
  // 1. 정렬: "별점 높은 순", "최신순", "가나다순", "비싼 것부터"
  const ORDER = '(?:순서|순|것부터|거부터|차순)(?:으로|대로)?';
  for (const p of all) { if (sort) break;
    const m = cut(new RegExp(`(?:${alt(p)})\\s*(?:이|가)?\\s*(${DESC}|${ASC})?\\s*${ORDER}`));
    if (m) sort = { key: p.key, dir: m[1] ? (new RegExp(`^(${DESC})$`).test(m[1]) ? -1 : 1) : p.type === 'number' || p.type === 'rating' || p.type === 'date' ? -1 : 1 }; }
  if (!sort) { const m = cut(new RegExp(`(${DESC}|${ASC})\\s*${ORDER}`));
    if (m) { const desc = new RegExp(`^(${DESC})$`).test(m[1]), w = m[1];
      const p = /최근|최신|새로운|오래된|옛날|늦은|이른|빠른/.test(w) ? date : /가나다/.test(w) ? TITLE : /큰|작은|많은|적은|비싼|싼/.test(w) ? amount || props.find(x => x.type === 'number') || rating : rating || amount || props.find(x => x.type === 'number');
      if (p) sort = { key: p.key, dir: desc ? -1 : 1 }; else t += ` ${m[0]} `; } }
  // 2. 그룹: "상태별로", "분류별", "월별"
  for (const p of props.filter(x => ['select', 'rating', 'date', 'check'].includes(x.type) || x.key === 'kind')) { if (group) break; if (cut(new RegExp(`(?:${alt(p)})\\s*(?:별로?|(?:으로|로)\\s*(?:묶어서?|그룹(?:으로)?|나눠서?|모아서?))(?:\\s*(?:묶어서?|그룹(?:으로)?|나눠서?|모아서?))?(?![가-힣])`))) group = p.key; }
  if (!group && date && cut(/(월|달)\s*별로?(?![가-힣])/)) group = date.key;

  // 3. 속성 이름을 짚어 말한 조건: "동행이 민준인", "별점 4.5 이상", "기한이 없는", "제목에 결심이 들어간"
  const PER: [RegExp, (m: RegExpMatchArray) => string][] = [
    [/(\d{4})\s*년\s*(\d{1,2})\s*월/, m => `${m[1]}-${m[2].padStart(2, '0')}`], [/(\d{4})\s*년도?/, m => m[1]],
    [/(?:올해|금년)\s*(\d{1,2})\s*월/, m => `${Y}-${m[1].padStart(2, '0')}`], [/(?:작년|지난\s*해)\s*(\d{1,2})\s*월/, m => `${Y - 1}-${m[1].padStart(2, '0')}`],
    [/올해|금년|이번\s*해/, () => '@year'], [/작년|지난\s*해|전년/, () => '@lastyear'],
    [/이번\s*달|이달|금월/, () => '@month'], [/지난\s*달|저번\s*달|전월/, () => '@lastmonth'], [/다음\s*달|내달/, () => '@nextmonth'],
    [/이번\s*주|금주/, () => '@week'], [/지난\s*주|저번\s*주/, () => '@lastweek'], [/다음\s*주|내주/, () => '@nextweek'],
    [/최근\s*(\d+)\s*(일|주|개월|달|년)/, m => `@last:${Number(m[1]) * (m[2] === '주' ? 7 : m[2] === '일' ? 1 : m[2] === '년' ? 365 : 30)}`],
    [/(?:앞으로\s*)?(\d+)\s*(일|주)\s*(?:안|이내)|앞으로\s*(\d+)\s*(일|주)/, m => `@next:${Number(m[1] || m[3]) * ((m[2] || m[4]) === '주' ? 7 : 1)}`],
    [/(\d{1,2})\s*월달?(?!\s*\d)/, m => Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${Y}-${m[1].padStart(2, '0')}` : ''],
    [/오늘/, () => '@today'], [/어제/, () => '@yesterday'], [/내일/, () => '@tomorrow'],
  ];
  const period = (src: string): [string, string] | null => { for (const [re, f] of PER) { const m = src.match(re); if (m) { const v = f(m); if (v) return [v, m[0]]; } } return null; };
  for (const p of all) {
    const N = `(?:${alt(p)})\\s*(?:이|가|은|는|에|을|를)?\\s*`;
    if (cut(new RegExp(`${N}(?:없는|비어\\s*있는|안\\s*(?:매긴|적은|정한|붙인)|미정인?|빈)(?:\\s*(?:것|거))?`))) { add(p.key, p.type === 'check' ? 'off' : 'none'); continue; }
    if (p.type === 'rel') { if (cut(new RegExp(`${N}(?:있는|이어진|연결된)(?:\\s*(?:것|거))?`))) add(p.key, 'any'); continue; } // 관계는 값이 기록 id라서 있음과 없음만 말로 건다
    if (p.type === 'number' || p.type === 'rating') {
      let m = cut(new RegExp(`${N}${NUM}\\s*(만|천)?\\s*(?:점|개|원|회|번|분|km|kg|쪽)?\\s*(반)?\\s*(${GE}|${LE})`));
      if (m) { const strict = /넘|초과|미만|보다|안\s*되는/.test(m[4]), ge = new RegExp(`^(${GE})$`).test(m[4]), n = num(m[1], m[2]) + (m[3] ? 0.5 : 0); add(p.key, ge ? 'gte' : 'lte', String(p.type === 'rating' && strict ? n + (ge ? 0.5 : -0.5) : n)); continue; }
      m = cut(new RegExp(`${N}${NUM}\\s*(만|천)?\\s*(?:점|개|원)\\s*(반)?\\s*(?:짜리|인|준|매긴)?`));
      if (m) { const n = num(m[1], m[2]) + (m[3] ? 0.5 : 0); add(p.key, 'gte', String(n)); add(p.key, 'lte', String(n)); continue; }
      if (cut(new RegExp(`${N}(?:있는|매긴|적은)(?:\\s*(?:것|거))?`))) { add(p.key, 'any'); continue; }
      // "별점 높은 것만"처럼 순을 붙이지 않은 말은 정렬로 받는다
      m = !sort ? cut(new RegExp(`${N}(${DESC}|${ASC})(?:\\s*(?:것|거))?`)) : null; if (m) sort = { key: p.key, dir: new RegExp(`^(${DESC})$`).test(m[1]) ? -1 : 1 };
    } else if (p.type === 'date') {
      const m = t.match(new RegExp(`${N}([^\\s].{0,10})`)), per = m ? period(m[1]) : null;
      if (m && per && m[1].trimStart().startsWith(per[1])) { t = t.replace(m[0].slice(0, m[0].indexOf(per[1]) + per[1].length), ' '); add(p.key, 'in', per[0]); continue; }
      if (cut(new RegExp(`${N}(?:지난|넘긴|지나간)(?:\\s*(?:것|거))?`))) { add(p.key, 'in', '@past'); if (st && isDue(p)) add('status', 'not', '@done'); continue; }
      if (cut(new RegExp(`${N}(?:있는|정한|잡힌)(?:\\s*(?:것|거))?`))) add(p.key, 'any');
    } else if (p.type === 'check') {
      if (cut(new RegExp(`${N}(?:하지\\s*않은|아닌|안\\s*(?:한|된|하는)|말고|빼고|제외(?:하고|한)?)`))) add(p.key, 'off');
    } else {
      // 선택, 태그, 글자: "동행이 민준인", "분류가 카페가 아닌", "제목에 결심이 들어간". 아는 값(선택지, 이미 쓴 태그와 이름)을 먼저 맞춰 본다
      const known = [...(p.type === 'select' ? p.options || [] : o.values?.[p.key] || [])].sort((a, b) => b.length - a.length); let hit = false;
      for (const x of known) {
        if (p.type === 'select' && cut(new RegExp(`${N}${esc(x)}${NOT}`))) { add(p.key, 'not', x); hit = true; break; }
        if (cut(new RegExp(`${N}${esc(x)}${END}`))) { add(p.key, p.type === 'select' ? 'is' : 'has', x); hit = true; break; }
      }
      if (hit) continue;
      const m = cut(new RegExp(`${N}(\\S+?)(?:이|가)?\\s*(?:들어간|들어가는|들어\\s*있는|포함(?:된|한|하는)?)(?![가-힣])`)) || cut(new RegExp(`${N}(\\S+?)(?:인|이고|이며|이면서|이랑|랑)(?:\\s*(?:것|거))?(?![가-힣])`));
      if (m) { const v = m[1].replace(/^['"“‘]|['"”’]$/g, ''); add(p.key, p.type === 'select' ? 'is' : 'has', v); }
    }
  }
  { const m = cut(/['"“‘]([^'"”’]+)['"”’]/); if (m) add('title', 'has', m[1]); }

  // 4. 마치지 않은 것: "남은", "미완료", "아직 안 본"
  if (st && cut(/미완료|안\s*끝난|끝나지\s*않은|아직\s*안\s*(?:한|본|읽은|들은|끝난|푼)|안\s*(?:본|읽은|들은|푼)|남아\s*있는|남은|진행\s*중이거나\s*\S+/)) add('status', 'not', '@done');
  // 5. 종류 이름은 조건이 아니다("영화만", "여행을")
  const kn = [esc(k.name), esc(bare(k.name)), ...(KIND_WORD[k.id] ? [KIND_WORD[k.id]] : [])].join('|');
  for (let i = 0; i < 3 && cut(new RegExp(`(^|[^가-힣])(?:${kn})(?:들)?(?:만|을|를|은|는|이|가|도|의|에서|에|중에서?|중|으로|로)?(?![가-힣])`)); i++);
  // 6. 선택지 이름: "예정", "완료한 것만", "카페 말고". 긴 이름부터 맞춰 "11월 결산" 같은 값이 날짜로 읽히지 않게 한다
  const opts = props.filter(p => p.type === 'select' && p.key !== 'kind').flatMap(p => (p.options || []).map(x => [p, x] as [Prop, string])).filter(x => x[1].length >= 2).sort((a, b) => b[1].length - a[1].length);
  for (const [p, x] of opts) {
    if (filters.some(f => f.key === p.key && (f.op === 'is' || (f.op === 'not' && f.value !== '@done')))) continue;
    if (cut(new RegExp(`(^|[^가-힣])${esc(x)}${NOT}`))) add(p.key, 'not', x);
    else if (cut(new RegExp(`(^|[^가-힣])${esc(x)}${END}`))) add(p.key, 'is', x);
  }
  // 7. 기간: 날짜 속성 하나에 건다
  if (date) { const per = period(t); if (per) { t = t.replace(per[1], ' '); add(date.key, 'in', per[0]); } }
  // 8. 기한이 지난 것, 날짜가 없는 것
  if (date && isDue(date) && cut(/(?:지난|넘긴|지나간|밀린|늦은)\s*(?:것|거|일)?(?:만|들)?(?![가-힣])/)) { add(date.key, 'in', '@past'); if (st) add('status', 'not', '@done'); }
  if (date && cut(/최근에?(?![가-힣])/)) add(date.key, 'in', '@last:30');
  // 9. 마친 것: "본", "읽은", "다녀온"
  { const m = cut(/(^|\s)(?:다\s*)?(본|읽은|들은|마친|끝낸|끝난|완료|푼|해\s*본|다녀온|가\s*본)(?:\s*(?:것|거))?(?:만|들|을|를|은|는)?(?=\s|$)/); if (m && st && !filters.some(f => f.key === 'status')) add('status', 'is', '@done'); }
  // 10. 속성 이름 없이 단위로 말한 숫자: "4.5점 이상", "별 넷 반 이상", "3만원 넘는"
  if (rating) { const m = cut(new RegExp(`(?:별\\s*)?${NUM}\\s*(?:점|개)?\\s*(반)?\\s*(${GE}|${LE})`)) ; const r = m && !/원|만|천/.test(m[0]) ? m : null;
    if (r) { const ge = new RegExp(`^(${GE})$`).test(r[3]), strict = /넘|초과|미만|보다|안\s*되는/.test(r[3]), n = num(r[1]) + (r[2] ? 0.5 : 0); add(rating.key, ge ? 'gte' : 'lte', String(strict ? n + (ge ? 0.5 : -0.5) : n)); } else if (m) t += ` ${m[0]} `; }
  if (amount) { const m = cut(new RegExp(`${NUM}\\s*(만|천)?\\s*원?\\s*(${GE}|${LE})`)); if (m) add(amount.key, new RegExp(`^(${GE})$`).test(m[3]) ? 'gte' : 'lte', String(num(m[1], m[2]))); }
  for (const p of props.filter(x => x.type === 'number' && /\(([^)]+)\)/.test(x.name))) { const u = p.name.match(/\(([^)]+)\)/)![1], m = cut(new RegExp(`${NUM}\\s*${esc(u)}\\s*(${GE}|${LE})`)); if (m) add(p.key, new RegExp(`^(${GE})$`).test(m[2]) ? 'gte' : 'lte', String(num(m[1]))); }
  // 11. 체크 속성과 알고 있는 태그, 사람 이름
  for (const p of props.filter(x => x.type === 'check')) { if (filters.some(f => f.key === p.key)) continue; if (cut(new RegExp(`(^|[^가-힣])(?:${alt(p)})(?:한|인|된|하는|이고|하고)?(?:\\s*(?:것|거|일))?(?:만|들|도)?(?![가-힣])`))) add(p.key, 'on'); }
  { const m = cut(/#(\S+)/), tp = props.find(p => p.key === 'tags'); if (m && tp) add(tp.key, 'has', m[1]); else if (m) t += ` ${m[0]} `; }
  for (const p of props.filter(x => x.type === 'tags')) for (const v of [...(o.values?.[p.key] || [])].sort((a, b) => b.length - a.length)) {
    if (v.length < 2 || filters.some(f => f.key === p.key && f.value === v)) continue;
    if (cut(new RegExp(`(^|[^가-힣A-Za-z0-9])${esc(v)}(?:\\s*태그)?(?:이랑|랑|와|과|하고|이가|가|이|도|만|인)?(?:\\s*(?:같이|함께))?(?:\\s*(?:간|본|먹은|만난|한|다녀온|갔던))?(?![가-힣A-Za-z0-9])`))) add(p.key, 'has', v);
  }
  // 12. "큰 지출", "비싼 것"처럼 순을 붙이지 않은 말
  if (!sort && amount && cut(/(큰|비싼|많이\s*쓴)\s*(?:지출|것|거|금액)?(?:만|들)?(?![가-힣])/)) sort = { key: amount.key, dir: -1 };

  // 남은 말에서 조사와 군말을 걷어 낸다
  const unknown = t.split(/\s+/).map(w => w.replace(/^(그리고|중에서?|중|모두|전부|전체|좀|그냥|내가|나는|그)$/, '').replace(/^(것|거|일|기록|목록|리스트|순서|순|정렬|필터|보기|조건)?(들)?(만|을|를|은|는|이|가|의|에서|에|도|으로|로|인|한)?$/, '')).filter(Boolean);
  // 칸반과 캘린더에는 그룹이 없다: "상태별로 칸반"의 상태별은 나누는 칸, "마감일별 캘린더"의 마감일은 날짜 칸으로 읽는다
  if ((view === 'board' || view === 'calendar') && group) { const gp = props.find(p => p.key === group); if (view === 'board' && !by && gp?.type === 'select') by = group; if (view === 'calendar' && !dk && gp?.type === 'date') dk = group; group = ''; }
  if (!filters.length && !sort && !group && !view && !viewNo) return null;
  return { filters, sort, group, name: raw0.trim().replace(/[.!?]+$/, '').replace(TAIL, '').trim().slice(0, 24), unknown, ...(view ? { view } : {}), ...(by ? { by } : {}), ...(dk ? { date: dk } : {}), ...(viewNo ? { viewNo } : {}) };
}

// 종류에 맞춰 보여 주는 입력 예시
export function lensExamples(k: KindLike, values: Record<string, string[]> = {}): string[] {
  const out: string[] = [], st = statusOf(k), date = dateOf(k), rating = ratingOf(k), amount = amountOf(k), done = DONE_WORD[k.id]?.replace(' 것', '');
  if (date && isDue(date)) out.push(`${date.name} 지난 것만`);
  if (date && !isDue(date) && rating) out.push(st && done ? `올해 ${done} ${k.name}만 ${rating.name} 높은 순으로` : `올해 ${k.name}만 ${rating.name} 높은 순으로`);
  else if (rating) out.push(`${rating.name} 4점 이상만`);
  const people = k.props.find(p => p.type === 'tags' && p.key !== 'tags'), who = people && values[people.key]?.[0];
  if (people && who) out.push(`${josa(people.name, '이', '가')} ${who}인 ${josa(k.name, '을', '를')} 최근 순으로`);
  if (amount && date) out.push(`이번 달 5만원 이상 ${amount.name === '금액' ? '지출' : amount.name}`);
  const sel = k.props.find(p => p.type === 'select' && p.key !== 'status' && p.key !== 'kind' && (p.options || []).length > 1);
  if (sel) out.push(`${sel.name}별로 묶어서`);
  if (st && out.length < 3) out.push(`${st.options![0]}만`);
  return out.slice(0, 3);
}

/* ---------- 규칙이 못 알아들은 말을 클로드에게 넘길 때 ----------
   클로드는 도구 없이 해석 결과(JSON)만 돌려주고, 서버가 아래 checkLens로 검사한 것만 화면에 보낸다. 기록은 읽지도 고치지도 않는다. */
export function lensPrompt(text: string, k: KindLike, today: string, values: Record<string, string[]> = {}): string {
  const props = [TITLE, ...k.props].map(p => `- ${p.name} (${p.type}${p.options?.length ? `, 선택지: ${p.options.slice(0, 40).join(' / ')}` : ''}${values[p.key]?.length ? `, 쓰인 값: ${values[p.key].slice(0, 30).join(' / ')}` : ''})`).join('\n');
  // 보기를 고를 수 있는 표(기록 안의 표, 보기가 여럿인 종류)에서는 보기 이름과 칸반을 나누는 칸, 캘린더의 날짜 칸도 해석하게 한다
  const vs = (k.views || []).filter(v => WORD_VIEWS.includes(v)), withView = vs.length > 1;
  const viewLine = withView ? `\n보기를 바꾸라는 말(칸반으로, 캘린더로 따위)이 있으면 "보기"에 다음 가운데 하나를 적고, 없으면 ""로 둔다: ${vs.map(v => VIEW_LABEL[v]).join(', ')}. 칸반을 어느 칸으로 나눌지 말했으면 "나누는칸"에 select 속성 이름 하나를, 캘린더에 쓸 날짜 칸을 말했으면 "날짜칸"에 date 속성 이름 하나를 적는다. 보기를 바꾸는 말은 필터나 그룹으로 옮기지 않는다. 쓸 수 없는 보기는 "못알아들음"에 적는다.` : '';
  return `개인 기록 앱의 "${k.name}" 표에 걸 보기를 만든다. 사용자가 적은 말을 필터, 정렬, 그룹으로 해석해 JSON 하나만 출력한다. 도구를 쓰지 않는다. 오늘은 ${today}이다.
속성(이름, 유형):
${props}
필터의 조건(op)은 유형마다 다르다. text와 tags: has(포함). number와 rating: gte(이상), lte(이하). select: is(같음), not(다름). date: in(기간). check: on, off. 어느 유형이든 none(비어 있음), any(값 있음).
date의 값은 다음 가운데 하나다: ${PERIODS.map(p => `${p[0]}(${p[1]})`).join(', ')}, @last:30(최근 30일), @next:7(앞으로 7일), 2026(그 해), 2026-11(그 달), 2026-11-01..2026-11-30(범위).
select에서 "완료한 것"은 값 "@done"(마지막 선택지), "남은 것"은 not과 "@done"으로 적는다. rel(다른 기록을 가리키는 관계)에는 none과 any만 쓴다.
필터는 모두 맞아야 한다(그리고). 조건 가운데 하나만 맞아도 되는 것은 필터 목록에 {"또는": [필터, 필터]}로 묶어 넣는다. 또는 안에 또는을 다시 넣지 않는다.
정렬의 dir은 큰 것과 최근 것이 먼저면 -1, 작은 것과 오래된 것이 먼저면 1이다. 그룹은 select, rating, date, check 유형의 속성 이름 하나다.
속성 이름은 위 목록의 것만 쓴다. 해석할 수 없는 말은 지어내지 말고 "못알아들음"에 그대로 적는다.${viewLine}
출력 모양: {"이름": "보기 이름(20자 이내)", "필터": [{"속성": "속성 이름", "조건": "op", "값": "값"}, {"또는": [{"속성": "속성 이름", "조건": "op", "값": "값"}]}], "정렬": {"속성": "속성 이름", "dir": -1} 또는 null, "그룹": "속성 이름" 또는 "",${withView ? ' "보기": "", "나누는칸": "", "날짜칸": "",' : ''} "못알아들음": []}
사용자가 적은 말: ${text.slice(0, 300)}`;
}
const OPS_OF: Record<string, Op[]> = { text: ['has'], tags: ['has'], number: ['gte', 'lte'], rating: ['gte', 'lte'], select: ['is', 'not'], date: ['in'], check: ['on', 'off'], rel: [] };
export function checkLens(a: any, k: KindLike): ParsedLens | { error: string } {
  if (!a || typeof a !== 'object') return { error: '해석한 내용을 읽지 못했습니다' };
  const all = [TITLE, ...k.props], find = (n: any) => all.find(p => p.name === n || p.key === n || bare(p.name) === n), filters: Filter[] = [], unknown: string[] = (Array.isArray(a.못알아들음) ? a.못알아들음 : []).map(String).filter(Boolean).slice(0, 6);
  const one = (f: any): Filter | null => {
    const p = find(f?.속성), op = String(f?.조건 || '') as Op, v = f?.값 == null ? '' : String(f.값);
    if (!p || !([...OPS_OF[p.type] || [], 'none', 'any'] as Op[]).includes(op)) { unknown.push(`${f?.속성 ?? ''} ${v}`.trim()); return null; }
    if (op === 'in' && !isPeriod(v)) { unknown.push(`${p.name} ${v}`); return null; }
    if ((op === 'gte' || op === 'lte') && !Number.isFinite(Number(v))) { unknown.push(`${p.name} ${v}`); return null; }
    if ((op === 'is' || op === 'not') && v !== '@done' && p.options?.length && !p.options.includes(v)) { unknown.push(`${p.name} ${v}`); return null; }
    if ((op === 'has' || op === 'is' || op === 'not') && !v) return null;
    return { key: p.key, op, value: ['on', 'off', 'none', 'any'].includes(op) ? '' : v };
  };
  for (const f of (Array.isArray(a.필터) ? a.필터 : []).slice(0, 8)) {
    if (Array.isArray(f?.또는)) { const subs = f.또는.slice(0, 6).filter((x: any) => !Array.isArray(x?.또는)).map(one).filter((x: Filter | null): x is Filter => !!x); if (subs.length) filters.push(orGroup(subs)); continue; } // 한 단계까지만 묶는다
    const x = one(f); if (x) filters.push(x);
  }
  const sp = find(a.정렬?.속성), sort: Sort | null = sp ? { key: sp.key, dir: Number(a.정렬.dir) > 0 ? 1 : -1 } : null, gp = find(a.그룹);
  let group = gp && ['select', 'rating', 'date', 'check'].includes(gp.type) ? gp.key : '';
  // 보기: 그 표에서 쓸 수 있는 보기(k.views)의 이름만 받는다. 나누는 칸은 선택 속성, 날짜 칸은 날짜 속성만
  const vs = (k.views || []).filter(v => WORD_VIEWS.includes(v)), vw = a.보기 == null ? '' : String(a.보기).trim(), view = vw ? vs.find(v => VIEW_LABEL[v] === vw || v === vw) : undefined;
  if (vw && !view) unknown.push(`보기 ${vw}`);
  const bp = a.나누는칸 ? find(a.나누는칸) : undefined, by = bp?.type === 'select' && bp.key !== 'kind' ? bp.key : '', dp = a.날짜칸 ? find(a.날짜칸) : undefined, date = dp?.type === 'date' ? dp.key : '';
  if (a.나누는칸 && !by) unknown.push(`나누는 칸 ${a.나누는칸}`); if (a.날짜칸 && !date) unknown.push(`날짜 칸 ${a.날짜칸}`);
  if (view === 'board' || view === 'calendar') group = '';
  if (!filters.length && !sort && !group && !view && !by && !date) return { error: unknown.length ? `이해하지 못한 말: ${unknown.join(', ')}` : '보기를 만들 조건을 찾지 못했습니다' };
  return { filters, sort, group, name: String(a.이름 || '').trim().slice(0, 24), unknown, ...(view ? { view } : {}), ...(by ? { by } : {}), ...(date ? { date } : {}) };
}
