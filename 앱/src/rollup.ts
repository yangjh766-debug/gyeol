// 롤업(계산 칸): 다른 종류의 기록을 모아 개수, 합계, 평균, 최소, 최대, 완료율을 낸다. 화면과 떨어진 계산이라 logic.test.ts로 시험한다.
// 잇는 방법은 둘이다. 그 종류의 속성 값이 이 기록의 제목과 같은 것(업무의 프로젝트 칸), 그 종류의 날짜가 이 기록의 기간 안에 드는 것(여행 기간의 지출).
// 1만 건에서도 표가 느려지지 않도록 모을 기록을 한 번만 훑어 찾아보기 표를 만들고, 기록마다 그 표에서 값을 꺼낸다.
import { Filter, fmt, Kind, Op, Prop, Rec, RollFn, Rollup } from './model';
import { applyFilters, DateEnv, doneOption, filterLabel, val } from './query';
import { josa } from './lens';
import type { DrillSpec } from './drill';

export type RollVal = number | string | null;
export const FN_LABEL: Record<RollFn, string> = { count: '개수', sum: '합계', avg: '평균', min: '최소', max: '최대', rate: '완료율' };
const byProp = (l: Rollup['link']): l is { prop: string } => 'prop' in l;
// 마친 것으로 치는 값: 상태의 마지막 선택지, 상태가 없으면 "완료"라는 선택지가 있는 선택 속성
export function donePair(k: Kind | undefined): [string, string] | null {
  const st = k?.props.find(p => p.key === 'status' && p.type === 'select'); if (st && doneOption(st)) return ['status', doneOption(st)!];
  const p = k?.props.find(x => x.type === 'select' && (x.options || []).includes('완료')); return p ? [p.key, '완료'] : null;
}
interface Acc { n: number; cnt: number; sum: number; min: any; max: any; done: number }
const acc = (): Acc => ({ n: 0, cnt: 0, sum: 0, min: null, max: null, done: 0 });
// 기간으로 잇는 계산 칸에서 뺄 기록: 기간을 가진 기록(여행)의 숨은 값 skip. ids는 뺄 기록, cats는 뺄 분류(모을 기록의 cat 칸). 둘 다 비면 null(stitch.ts의 여행 경비)
export interface Skip { ids: Set<string>; cats: Set<string> }
export function skipOf(h: Rec): Skip | null {
  const v = h.props.skip; if (!v || typeof v !== 'object') return null;
  const ids = new Set<string>((Array.isArray(v.ids) ? v.ids : []).filter((x: unknown) => typeof x === 'string')), cats = new Set<string>((Array.isArray(v.cats) ? v.cats : []).filter((x: unknown) => typeof x === 'string'));
  return ids.size || cats.size ? { ids, cats } : null;
}
const skipped = (sk: Skip, r: Rec) => sk.ids.has(r.id) || sk.cats.has(String(r.props.cat || '기타'));
const out = (a: Acc | undefined, fn: RollFn): RollVal => fn === 'count' ? a?.n ?? 0 : fn === 'sum' ? a?.sum ?? 0 : !a ? null : fn === 'avg' ? (a.cnt ? a.sum / a.cnt : null) : fn === 'min' ? a.min : fn === 'max' ? a.max : a.n ? a.done / a.n : null;

export function computeRollups(hosts: Rec[], defs: Rollup[], src: (kind: string) => Rec[], kinds: Map<string, Kind>, env: DateEnv): Map<string, Record<string, RollVal>> {
  const res = new Map<string, Record<string, RollVal>>(); for (const h of hosts) res.set(h.id, {});
  for (const d of defs) {
    const k = kinds.get(d.from), list = applyFilters(src(d.from), d.where || [], { ...env, props: k?.props || [] }), dp = donePair(k), of = d.of || '';
    const isNum = !of || ['number', 'rating'].includes(k?.props.find(p => p.key === of)?.type || 'number');
    const take = (a: Acc, r: Rec) => { a.n++; if (dp && r.props[dp[0]] === dp[1]) a.done++; if (!of) return; const v = r.props[of]; if (v == null || v === '') return; const x = isNum ? Number(v) : v; if (isNum && !Number.isFinite(x)) return; a.cnt++; if (isNum) a.sum += x; if (a.min == null || x < a.min) a.min = x; if (a.max == null || x > a.max) a.max = x; };
    if (byProp(d.link)) {
      const key = d.link.prop, idx = new Map<string, Acc>(), at = (t: string) => { let a = idx.get(t); if (!a) idx.set(t, a = acc()); return a; };
      for (const r of list) { const v = val(r, key); if (Array.isArray(v)) { for (const x of v) take(at(String(x)), r); } else if (v != null && v !== '') take(at(String(v)), r); }
      // 관계 속성으로 이을 때는 값이 기록 id라서 제목 대신 id로 찾는다
      const rel = k?.props.find(p => p.key === key)?.type === 'rel' || (key === 'parent' && !!k?.sub); // 기록 안의 표의 줄은 숨은 값 parent에 부모의 id를 담는다(rectable.ts)
      for (const h of hosts) res.get(h.id)![d.key] = rel ? out(idx.get(h.id), d.fn) : h.title ? out(idx.get(h.title), d.fn) : out(undefined, d.fn);
    } else {
      // 기간으로 잇기: 날짜순으로 늘어놓고 처음과 끝의 자리를 둘로 나눠 찾는다. 개수와 합계는 미리 더해 둔 값의 차로 낸다
      const { start, end, date } = d.link, sorted = list.filter(r => r.props[date]).sort((a, b) => a.props[date] < b.props[date] ? -1 : a.props[date] > b.props[date] ? 1 : 0), n = sorted.length;
      const dates = sorted.map(r => r.props[date] as string), pre: Acc[] = [acc()]; for (let i = 0; i < n; i++) { const a = { ...pre[i] }; take(a, sorted[i]); pre.push(a); }
      const lower = (x: string) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] < x) lo = m + 1; else hi = m; } return lo; }, upper = (x: string) => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; if (dates[m] <= x) lo = m + 1; else hi = m; } return lo; };
      for (const h of hosts) {
        const s = h.props[start], e = h.props[end] || s; if (!s) { res.get(h.id)![d.key] = null; continue; }
        const i = lower(s), j = upper(e < s ? s : e), sk = skipOf(h);
        // 뺄 기록이 있는 기록만 하나씩 다시 더한다(나머지는 미리 더해 둔 값의 차)
        if (sk) { const a = acc(); for (let x = i; x < j; x++) if (!skipped(sk, sorted[x])) take(a, sorted[x]); res.get(h.id)![d.key] = out(a.n ? a : undefined, d.fn); continue; }
        const a = acc(); a.n = pre[j].n - pre[i].n; a.cnt = pre[j].cnt - pre[i].cnt; a.sum = pre[j].sum - pre[i].sum; a.done = pre[j].done - pre[i].done;
        if (d.fn === 'min' || d.fn === 'max') for (let x = i; x < j; x++) { const v = sorted[x].props[of]; if (v == null || v === '') continue; const y = isNum ? Number(v) : v; if (a.min == null || y < a.min) a.min = y; if (a.max == null || y > a.max) a.max = y; }
        res.get(h.id)![d.key] = out(a.n ? a : undefined, d.fn);
      }
    }
  }
  return res;
}
// 표와 기록 창에 적는 값
export function rollText(d: Rollup, v: RollVal, kinds: Map<string, Kind>): string {
  if (v == null) return '';
  if (d.fn === 'rate') return `${Math.round(Number(v) * 100)}%`;
  if (typeof v === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(v) ? fmt(v) : v;
  const rating = kinds.get(d.from)?.props.find(p => p.key === d.of)?.type === 'rating';
  return d.fn === 'avg' || rating ? (Math.round(v * 10) / 10).toLocaleString('ko-KR') : Math.round(v).toLocaleString('ko-KR');
}
// 이 칸의 숫자를 이루는 기록들을 여는 조건(드릴다운)
// 기간으로 잇는 칸에서 뺀 기록이 있으면(skip) 뺀 분류는 필터로 더하고, 하나씩 뺀 기록은 src(모을 종류의 기록)를 받아 id 목록으로 준다
export function rollupDrill(d: Rollup, host: Rec, kinds: Map<string, Kind>, src?: (kind: string) => Rec[]): DrillSpec {
  const k = kinds.get(d.from), lt = byProp(d.link) ? k?.props.find(p => p.key === (d.link as { prop: string }).prop)?.type : undefined;
  const par = byProp(d.link) && d.link.prop === 'parent' && !!k?.sub;
  const link: Filter = par ? { key: 'parent', op: 'is', value: host.id } : byProp(d.link) ? { key: d.link.prop, op: lt === 'tags' || lt === 'rel' ? 'has' : 'is', value: lt === 'rel' ? host.id : host.title } : { key: d.link.date, op: 'in', value: `${host.props[d.link.start] || '9999-99-99'}..${host.props[d.link.end] || host.props[d.link.start] || ''}` };
  const dp = donePair(k), sk = byProp(d.link) ? null : skipOf(host), filters: Filter[] = [link, ...(d.where || []), ...(sk ? [...sk.cats].map(c => ({ key: 'cat', op: 'not' as Op, value: c })) : [])];
  const ids = sk?.ids.size && src ? applyFilters(src(d.from), filters, { today: '', props: k?.props || [] }).filter(r => !sk.ids.has(r.id)).map(r => r.id) : undefined;
  return { title: `${host.title || '제목 없음'}, ${d.name}`, kind: d.from, filters, ...(ids ? { ids } : {}), ...(d.of ? { sum: d.of, sort: { key: d.of, dir: -1 as const } } : {}), ...(d.fn === 'rate' && dp ? { group: dp[0] } : {}) };
}
// 계산 칸이 하는 일을 한 문장으로: "업무에서 프로젝트 칸이 같은 기록 가운데 상태: 완료 제외인 것의 개수"
export function rollupText(d: Rollup, host: Pick<Kind, 'name' | 'props'>, kinds: Map<string, Kind>): string {
  const k = kinds.get(d.from), props = k?.props || [], pn = (key: string, of: Prop[] = props) => of.find(p => p.key === key)?.name || key;
  if (byProp(d.link) && d.link.prop === 'parent' && k?.sub) return `이 기록 안의 표 ${k.name}의 ${d.of && d.fn !== 'count' && d.fn !== 'rate' ? pn(d.of) + ' ' : '줄 '}${FN_LABEL[d.fn]}`;
  const link = byProp(d.link) ? `${pn(d.link.prop)} 칸이 이 ${host.name}인 기록` : `${pn(d.link.date)}가 이 ${host.name}의 ${pn(d.link.start, host.props)}부터 ${pn(d.link.end, host.props)}까지인 기록`;
  const where = (d.where || []).map(f => filterLabel(f, props)).filter(Boolean).join(', ');
  return `${k?.name || d.from}에서 ${link}${where ? `(${where})` : ''}의 ${d.of && d.fn !== 'count' && d.fn !== 'rate' ? pn(d.of) + ' ' : ''}${FN_LABEL[d.fn]}`;
}

/* ---------- 말로 계산 칸 만들기 ----------
   "프로젝트마다 남은 업무 수 보여 줘", "여행마다 그 기간의 지출 합계", "레시피마다 해 먹은 횟수"처럼 적은 말을 알아듣는다.
   "X마다"의 X가 칸이 생길 종류이고, 뒤에 나오는 다른 종류가 모을 기록이다. X를 적지 않으면 지금 보고 있는 종류에 만든다. */
export interface ParsedRollups { host: Kind; defs: Rollup[] }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// 종류를 부르는 다른 말과 그 말에 딸린 조건: "지출"은 가계부의 지출, "해 먹은"은 요리를 마친 저녁 메뉴
const ALIAS: [string, RegExp, Filter[]][] = [['money', /지출|쓴\s*돈|쓴\s*금액/, [{ key: 'flow', op: 'not', value: '수입' }]], ['money', /수입|번\s*돈/, [{ key: 'flow', op: 'is', value: '수입' }]], ['money', /가계부/, []],
  ['dinner', /해\s*먹은|만들어\s*먹은|요리한/, [{ key: 'state', op: 'is', value: '완료' }]], ['dinner', /저녁/, []], ['workout', /운동한?|달린|달리기/, []]];
const FN: [RollFn, RegExp][] = [['rate', /완료율|진행률|달성률|끝낸\s*비율|완료\s*비율/], ['avg', /평균/], ['sum', /합계|총합|총액|합산|총\s*금액|총|다\s*더한|더한\s*값/], ['min', /최소|최저|가장\s*(?:적은|낮은|작은|이른|빠른|싼)|제일\s*(?:적은|낮은|작은|이른|빠른|싼)/], ['max', /최대|최고|가장\s*(?:많은|높은|큰|늦은|비싼|최근)|제일\s*(?:많은|높은|큰|늦은|비싼)/], ['count', /개수|갯수|건수|횟수|몇\s*(?:개|건|번|회)|수(?![가-힣])|번(?![가-힣])/]];
const REQ = /\s*(을|를)?\s*(칸|열)?\s*(으로|로)?\s*(보여\s*줘|보여줘|보여\s*주세요|알려\s*줘|알려줘|만들어\s*줘|만들어줘|만들어|추가해\s*줘|추가해줘|추가|넣어\s*줘|넣어줘|계산해\s*줘|계산해줘|계산|줘)?\s*$/;
export const looksLikeRollup = (text: string, cur: Kind, kinds: Kind[]): boolean => /마다/.test(text) || (FN.some(f => f[1].test(text)) && (kinds.some(k => k.id !== cur.id && !k.hidden && k.id !== 'stress' && text.includes(k.name)) || ALIAS.some(a => a[0] !== cur.id && a[1].test(text))));

export function parseRollups(raw: string, cur: Kind, kinds: Kind[]): ParsedRollups | { error: string } | null {
  let t = raw.trim().replace(/[.!?]+$/, '').replace(REQ, '').trim();
  const live = kinds.filter(k => !k.hidden && k.id !== 'ask' && k.id !== 'stress').sort((a, b) => b.name.length - a.name.length);
  if (!looksLikeRollup(t, cur, live)) return null;
  // 칸이 생길 종류
  let host = cur; const hm = t.match(/^(.*?)\s*(마다|별로|별)(?![가-힣])\s*/);
  if (hm) { const k = live.find(x => x.name === hm[1].trim() || x.name.replace(/\s/g, '') === hm[1].replace(/\s/g, '')); if (k) { host = k; t = t.slice(hm[0].length); } else if (hm[2] === '마다') return { error: `"${hm[1].trim()}" 종류를 찾지 못했습니다. 종류 이름을 그대로 적어 주세요. 예: ${cur.name}마다` }; }
  const pieces = (() => { const parts = t.replace(/([가-힣])(?:와|과|하고)\s+/g, '$1\n').split(/\s*,\s*|\n|\s+(?:그리고|및)\s+/).map(x => x.trim()).filter(Boolean); return parts.length > 1 && parts.every(x => FN.some(f => f[1].test(x))) ? parts : [t]; })();
  const defs: Rollup[] = []; let prev: Kind | undefined, prevWhere: Filter[] = [];
  for (const piece of pieces) {
    let s = ' ' + piece + ' '; const where: Filter[] = [], addW = (f: Filter) => { if (!where.some(x => x.key === f.key)) where.push(f); };
    // 모을 종류: 이름이 그대로 나온 것, 다른 말로 부른 것, 앞 조각에서 말한 것, 이 종류를 가리키는 속성이 있는 하나뿐인 종류
    let src = live.find(k => k.id !== host.id && s.includes(k.name));
    if (src) s = s.replace(src.name, ' '); else { const a = ALIAS.find(x => x[0] !== host.id && x[1].test(s) && live.some(k => k.id === x[0])); if (a) { src = live.find(k => k.id === a[0]); a[2].forEach(addW); if (a[2].length) s = s.replace(a[1], ' '); } }
    if (!src && prev) { src = prev; prevWhere.filter(f => f.value !== '@done' && !FN[0][1].test(s)).forEach(addW); }
    if (!src) { const linked = live.filter(k => k.props.some(p => p.from === host.id || (p.type === 'rel' && p.to === host.id))); if (linked.length === 1) src = linked[0]; }
    if (!src) return { error: `어떤 종류의 기록을 모을지 적어 주세요. 예: ${host.name}마다 ${live.find(k => k.props.some(p => p.from === host.id))?.name || '가계부'} 수` };
    // 잇는 방법
    const lp = src.props.find(p => p.from === host.id || (p.type === 'rel' && p.to === host.id)) || src.props.find(p => (p.type === 'select' || p.type === 'text') && p.name === host.name), hd = host.props.filter(p => p.type === 'date'), sd = src.props.find(p => p.key === 'date' && p.type === 'date') || src.props.find(p => p.type === 'date');
    const range = /기간|동안|사이/.test(s); if (range) s = s.replace(/(그|이)?\s*(여행\s*)?(기간|동안|사이)(의|에|에\s*쓴)?/, ' ');
    let link: Rollup['link'];
    if (lp && !range) link = { prop: lp.key };
    else if (sd && hd.length >= 2) link = { start: (hd.find(p => p.key === 'date') || hd[0]).key, end: (hd.find(p => p.key === 'end') || hd.find(p => p.key !== 'date') || hd[1]).key, date: sd.key };
    else if (sd && hd.length === 1 && range) link = { start: hd[0].key, end: hd[0].key, date: sd.key };
    else if (lp) link = { prop: lp.key };
    else return { error: `${src.name}에 ${josa(host.name, '을', '를')} 가리키는 속성이 없어 연결할 수 없습니다. ${src.name}에 ${host.name} 속성을 먼저 추가해 주세요.` };
    // 계산 방법과 계산할 속성
    const fn = (FN.find(f => f[1].test(s)) || ['count'])[0] as RollFn; s = s.replace(FN.find(f => f[0] === fn)![1], ' ');
    let of: string | undefined;
    if (fn !== 'count' && fn !== 'rate') {
      const ok = (p: Prop) => p.type === 'number' || p.type === 'rating' || ((fn === 'min' || fn === 'max') && p.type === 'date'), named = src.props.filter(ok).sort((a, b) => b.name.length - a.name.length).find(p => s.includes(p.name) || s.includes(p.name.replace(/\([^)]*\)/, '')));
      const p = named || src.props.find(x => ok(x) && (x.key === 'amount' || /금액|가격|비용/.test(x.name))) || (src.props.filter(ok).length === 1 ? src.props.find(ok) : undefined);
      if (!p) return { error: `${src.name}의 어떤 숫자를 계산할지 적어 주세요. 예: ${src.props.filter(ok).slice(0, 3).map(x => x.name).join(', ') || '숫자 속성이 없습니다'}` };
      of = p.key; s = s.replace(p.name, ' ').replace(p.name.replace(/\([^)]*\)/, ''), ' ');
    }
    if (fn === 'rate' && !donePair(src)) return { error: `${src.name}에는 상태 속성이 없어 완료율을 계산할 수 없습니다.` };
    // 조건: 남은 것, 마친 것, 선택지 이름
    const dp = donePair(src);
    if (dp && fn !== 'rate' && /남은|남아\s*있는|미완료|안\s*끝난|끝나지\s*않은|진행\s*중이거나/.test(s)) { addW({ key: dp[0], op: 'not', value: dp[0] === 'status' ? '@done' : dp[1] }); s = s.replace(/남은|남아\s*있는|미완료|안\s*끝난|끝나지\s*않은/, ' '); }
    else if (dp && fn !== 'rate' && /완료한|완료된|끝난|끝낸|마친/.test(s)) { addW({ key: dp[0], op: 'is', value: dp[0] === 'status' ? '@done' : dp[1] }); s = s.replace(/완료한|완료된|끝난|끝낸|마친/, ' '); }
    for (const p of src.props.filter(x => x.type === 'select' && !x.from)) for (const o of [...(p.options || [])].sort((a, b) => b.length - a.length)) if (o.length >= 2 && !where.some(f => f.key === p.key) && new RegExp(`(^|[^가-힣])${esc(o)}(?:인|한|된|중인)?(?![가-힣])`).test(s)) { where.push({ key: p.key, op: 'is' as Op, value: o }); s = s.replace(o, ' '); }
    const name = piece.replace(REQ, '').replace(/^(그|이)\s+/, '').replace(/기간의\s*/, '기간 ').replace(/\s+/g, ' ').trim().slice(0, 16) || `${src.name} ${FN_LABEL[fn]}`;
    defs.push({ key: 'ru' + Math.abs(hash(`${host.id}|${src.id}|${JSON.stringify(link)}|${fn}|${of || ''}|${JSON.stringify(where)}`)).toString(36), name, from: src.id, link, fn, ...(of ? { of } : {}), ...(where.length ? { where } : {}) });
    prev = src; prevWhere = where;
  }
  return { host, defs };
}
const hash = (s: string) => { let h = 7; for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0; return h; };

/* ---------- 규칙이 못 알아들은 말을 클로드에게 넘길 때: 지시문과 답 검사 ---------- */
export function rollupPrompt(text: string, cur: Kind, kinds: Kind[]): string {
  const live = kinds.filter(k => !k.hidden && k.id !== 'ask' && k.id !== 'stress');
  return `개인 기록 앱의 표에 "다른 종류의 기록을 모아서 계산하는 칸"을 만든다. 사용자가 적은 말을 해석해 JSON 하나만 출력한다. 도구를 쓰지 않는다.
종류와 속성(이름, 유형, "→ 종류"는 그 종류의 기록 제목을 값으로 갖는 속성):
${live.map(k => `- ${k.name}: ${k.props.map(p => `${p.name}(${p.type}${p.from || (p.type === 'rel' && p.to) ? ` → ${kinds.find(x => x.id === (p.from || p.to))?.name || p.from || p.to}` : ''}${p.type === 'select' && !p.from && p.options?.length ? `: ${p.options.slice(0, 12).join('/')}` : ''})`).join(', ')}`).join('\n')}
지금 보고 있는 종류는 "${cur.name}"이다. 사용자가 "X마다"라고 적으면 칸이 생길 종류는 X이고, 적지 않으면 지금 보고 있는 종류다.
잇는 방법은 둘 가운데 하나다. "속성": 모을 종류의 속성 값이 칸이 생길 종류의 기록 제목과 같은 것. "기간": 모을 종류의 날짜가 칸이 생길 종류의 시작 날짜와 끝 날짜 사이인 것.
계산은 count(개수), sum(합계), avg(평균), min(최소), max(최대), rate(완료율) 가운데 하나다. sum, avg, min, max에는 계산할 속성을 적는다.
조건은 모을 기록을 좁힌다. select 속성에 is나 not으로 건다. 마친 것은 값 "@done", 남은 것은 not과 "@done"으로 적는다.
속성과 종류 이름은 위 목록의 것만 쓴다. 해석할 수 없으면 {"오류": "이유"}만 출력한다.
출력 모양: {"칸이생길종류": "종류 이름", "칸": [{"이름": "칸 이름(12자 이내)", "모을종류": "종류 이름", "잇기": {"속성": "모을 종류의 속성 이름"} 또는 {"시작": "칸이 생길 종류의 날짜 속성", "끝": "칸이 생길 종류의 날짜 속성", "날짜": "모을 종류의 날짜 속성"}, "계산": "count", "계산할속성": "속성 이름 또는 빈 글", "조건": [{"속성": "속성 이름", "조건": "is", "값": "값"}]}]}
사용자가 적은 말: ${text.slice(0, 300)}`;
}
export function checkRollups(a: any, kinds: Kind[]): ParsedRollups | { error: string } {
  if (!a || typeof a !== 'object') return { error: '해석한 내용을 읽지 못했습니다' };
  if (a.오류) return { error: String(a.오류).slice(0, 200) };
  const kind = (n: any) => kinds.find(k => !k.hidden && (k.name === n || k.id === n)), prop = (k: Kind, n: any) => k.props.find(p => p.name === n || p.key === n), host = kind(a.칸이생길종류);
  if (!host) return { error: '칸을 만들 종류를 찾지 못했습니다' };
  const defs: Rollup[] = [];
  for (const c of (Array.isArray(a.칸) ? a.칸 : []).slice(0, 4)) {
    const src = kind(c?.모을종류), fn = String(c?.계산 || '') as RollFn; if (!src || !(fn in FN_LABEL)) return { error: '모을 종류나 계산 방법을 확인하지 못했습니다' };
    let link: Rollup['link'];
    if (c.잇기?.속성) { const p = prop(src, c.잇기.속성); if (!p) return { error: `${src.name}에 "${c.잇기.속성}" 속성이 없습니다` }; link = { prop: p.key }; }
    else { const s = prop(host, c.잇기?.시작), e = prop(host, c.잇기?.끝) || s, d = prop(src, c.잇기?.날짜); if (!s || !e || !d || s.type !== 'date' || e.type !== 'date' || d.type !== 'date') return { error: '기간을 연결할 날짜 속성을 찾지 못했습니다' }; link = { start: s.key, end: e.key, date: d.key }; }
    const ofp = c.계산할속성 ? prop(src, c.계산할속성) : undefined;
    if (['sum', 'avg', 'min', 'max'].includes(fn) && (!ofp || !(['number', 'rating'].includes(ofp.type) || (ofp.type === 'date' && (fn === 'min' || fn === 'max'))))) return { error: `${src.name}에서 계산할 숫자를 확인하지 못했습니다` };
    if (fn === 'rate' && !donePair(src)) return { error: `${src.name}에는 상태 속성이 없어 완료율을 계산할 수 없습니다` };
    const where: Filter[] = []; for (const f of (Array.isArray(c.조건) ? c.조건 : []).slice(0, 4)) { const p = prop(src, f?.속성), op = String(f?.조건 || ''), v = String(f?.값 ?? ''); if (p?.type === 'select' && (op === 'is' || op === 'not') && (v === '@done' || (p.options || []).includes(v))) where.push({ key: p.key, op: op as Op, value: v }); }
    const of = ['sum', 'avg', 'min', 'max'].includes(fn) ? ofp!.key : undefined;
    defs.push({ key: 'ru' + Math.abs(hash(`${host.id}|${src.id}|${JSON.stringify(link)}|${fn}|${of || ''}|${JSON.stringify(where)}`)).toString(36), name: String(c.이름 || `${src.name} ${FN_LABEL[fn]}`).trim().slice(0, 16), from: src.id, link, fn, ...(of ? { of } : {}), ...(where.length ? { where } : {}) });
  }
  return defs.length ? { host, defs } : { error: '만들 칸을 찾지 못했습니다' };
}
