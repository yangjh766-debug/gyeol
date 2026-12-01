// 수식 칸: 같은 기록의 숫자와 날짜 속성으로 계산하는 칸. 정해진 연산만 해석하고, 글을 코드로 실행하지 않는다.
// 저장하는 식은 속성을 {키}로 적는다(이름을 바꿔도 식이 그대로 통한다). 화면에는 {키} 대신 속성 이름을 보여 준다.
// 연산: 더하기, 빼기, 곱하기, 나누기, 괄호, 비교(> < >= <= = !=), 일수(시작, 끝), 만약(조건, 참일 때, 거짓일 때), 반올림(값, 자리), 절댓값(값), 오늘().
// 날짜에서 날짜를 빼면 일수, 날짜에 숫자를 더하면 그만큼 뒤의 날짜다. 비어 있는 값이 섞이면 결과도 비운다(만약의 조건은 거짓으로 본다).
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 값은 store.ts의 rollupsOf가 계산 칸과 함께 판마다 한 번 계산해 모아 둔다.
import { fmt, Formula, Kind, Prop, Rec } from './model';

type Node = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; k: string } | { t: 'bin'; op: string; a: Node; b: Node } | { t: 'neg'; a: Node } | { t: 'fn'; f: string; args: Node[] };
export type FxVal = number | string | boolean | null;
const FNS: Record<string, [string, number, number]> = { days: ['일수', 2, 2], if: ['만약', 3, 3], round: ['반올림', 1, 2], abs: ['절댓값', 1, 1], today: ['오늘', 0, 0] };
const FN_OF: Record<string, string> = Object.fromEntries(Object.entries(FNS).flatMap(([k, v]) => [[k, k], [v[0], k]]));

/* ---------- 식 읽기 ---------- */
type Tok = { t: 'num' | 'str' | 'ref' | 'op' | 'id' | '(' | ')' | ','; v: string };
function lex(src: string): Tok[] | string {
  const out: Tok[] = []; let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) { i++; continue; }
    // 1,000의 쉼표는 숫자의 일부, 1, 2의 쉼표는 값의 나눔
    if (/[0-9.]/.test(c)) { const m = src.slice(i).match(/^\d{1,3}(,\d{3})+(\.\d+)?(?!\d)|^\d+(\.\d+)?|^\.\d+/); if (!m) return '숫자를 인식하지 못했습니다'; out.push({ t: 'num', v: m[0].replace(/,/g, '') }); i += m[0].length; continue; }
    if (c === '{') { const j = src.indexOf('}', i); if (j < 0) return '속성 이름이 닫히지 않았습니다'; out.push({ t: 'ref', v: src.slice(i + 1, j) }); i = j + 1; continue; }
    if (c === '"' || c === '“') { const j = src.slice(i + 1).search(/["”]/); if (j < 0) return '따옴표가 닫히지 않았습니다'; out.push({ t: 'str', v: src.slice(i + 1, i + 1 + j) }); i += j + 2; continue; }
    const two = src.slice(i, i + 2); if (['>=', '<=', '!=', '=='].includes(two)) { out.push({ t: 'op', v: two === '==' ? '=' : two }); i += 2; continue; }
    if ('+-*/<>='.includes(c)) { out.push({ t: 'op', v: c }); i++; continue; }
    if (c === '(' || c === ')' || c === ',') { out.push({ t: c, v: c }); i++; continue; }
    const m = src.slice(i).match(/^[A-Za-z가-힣_]+/); if (m) { out.push({ t: 'id', v: m[0] }); i += m[0].length; continue; }
    return `${c}는 쓸 수 없는 기호입니다`;
  }
  return out;
}
export function parseExpr(src: string): Node | { error: string } {
  const toks = lex(src); if (typeof toks === 'string') return { error: toks };
  let i = 0; const peek = () => toks[i], eat = () => toks[i++];
  const fail = (m: string): never => { throw new Error(m); };
  const primary = (): Node => {
    const t = eat(); if (!t) fail('수식이 끝나지 않았습니다');
    if (t.t === 'num') return { t: 'num', v: Number(t.v) };
    if (t.t === 'str') return { t: 'str', v: t.v };
    if (t.t === 'ref') return { t: 'ref', k: t.v };
    if (t.t === '(') { const e = cmp(); if (eat()?.t !== ')') fail('괄호가 닫히지 않았습니다'); return e; }
    if (t.t === 'op' && t.v === '-') return { t: 'neg', a: primary() };
    if (t.t === 'id') {
      const f = FN_OF[t.v]; if (!f) fail(`${t.v}는 알 수 없는 이름입니다`);
      const args: Node[] = []; if (peek()?.t === '(') { eat(); if (peek()?.t !== ')') { args.push(cmp()); while (peek()?.t === ',') { eat(); args.push(cmp()); } } if (eat()?.t !== ')') fail('괄호가 닫히지 않았습니다'); }
      const [name, lo, hi] = FNS[f]; if (args.length < lo || args.length > hi) fail(`${name}에 입력한 값의 개수가 맞지 않습니다`);
      return { t: 'fn', f, args };
    }
    return fail('수식을 인식하지 못했습니다');
  };
  const mul = (): Node => { let a = primary(); while (peek()?.t === 'op' && (peek().v === '*' || peek().v === '/')) { const op = eat().v; a = { t: 'bin', op, a, b: primary() }; } return a; };
  const add = (): Node => { let a = mul(); while (peek()?.t === 'op' && (peek().v === '+' || peek().v === '-')) { const op = eat().v; a = { t: 'bin', op, a, b: mul() }; } return a; };
  const cmp = (): Node => { const a = add(); const t = peek(); if (t?.t === 'op' && ['<', '>', '<=', '>=', '=', '!='].includes(t.v)) { eat(); return { t: 'bin', op: t.v, a, b: add() }; } return a; };
  try { const n = cmp(); if (i < toks.length) return { error: '수식의 뒷부분을 해석하지 못했습니다' }; return n; } catch (e) { return { error: (e as Error).message }; }
}

/* ---------- 계산 ---------- */
const DAY = 86400000, isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const dnum = (s: string) => Math.round(Date.parse(s + 'T00:00:00Z') / DAY), dstr = (n: number) => new Date(n * DAY).toISOString().slice(0, 10);
const numOf = (v: unknown): number | null => typeof v === 'number' ? (Number.isFinite(v) ? v : null) : typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'string' && v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : null;
function ev(n: Node, r: Rec, today: string): FxVal {
  switch (n.t) {
    case 'num': return n.v; case 'str': return n.v;
    case 'ref': { const v = r.props[n.k]; if (v == null || v === '') return null; if (isDay(v)) return v; if (typeof v === 'boolean') return v; const x = numOf(v); return x ?? (typeof v === 'string' ? v : null); }
    case 'neg': { const a = numOf(ev(n.a, r, today)); return a == null ? null : -a; }
    case 'fn': {
      if (n.f === 'today') return today;
      if (n.f === 'if') { const c = ev(n.args[0], r, today); return ev(c != null && c !== false && c !== 0 && c !== '' ? n.args[1] : n.args[2], r, today); }
      if (n.f === 'days') { const a = ev(n.args[0], r, today), b = ev(n.args[1], r, today); return isDay(a) && isDay(b) ? dnum(b) - dnum(a) : null; }
      const a = numOf(ev(n.args[0], r, today)); if (a == null) return null;
      if (n.f === 'abs') return Math.abs(a);
      const d = n.args[1] ? numOf(ev(n.args[1], r, today)) ?? 0 : 0, m = 10 ** Math.max(0, Math.min(6, Math.round(d))); return Math.round(a * m) / m;
    }
    case 'bin': {
      const a = ev(n.a, r, today), b = ev(n.b, r, today); if (a == null || b == null) return null;
      if (['<', '>', '<=', '>=', '=', '!='].includes(n.op)) { const x = isDay(a) ? dnum(a) : numOf(a) ?? a, y = isDay(b) ? dnum(b) : numOf(b) ?? b; switch (n.op) { case '<': return x < y; case '>': return x > y; case '<=': return x <= y; case '>=': return x >= y; case '=': return x === y; default: return x !== y; } }
      if (isDay(a) && isDay(b)) return n.op === '-' ? dnum(a) - dnum(b) : null;
      if (isDay(a) && (n.op === '+' || n.op === '-')) { const y = numOf(b); return y == null ? null : dstr(dnum(a) + (n.op === '+' ? y : -y)); }
      const x = numOf(a), y = numOf(b); if (x == null || y == null) return null;
      switch (n.op) { case '+': return x + y; case '-': return x - y; case '*': return x * y; default: return y === 0 ? null : x / y; }
    }
  }
}
export function evalFormula(expr: string, r: Rec, today: string): FxVal {
  const n = parseExpr(expr); return 'error' in n ? null : ev(n, r, today);
}
// 종류의 수식 칸을 기록마다 계산한다. 식은 한 번만 읽는다
export function computeFormulas(recs: Rec[], fs: Formula[], today: string, into = new Map<string, Record<string, any>>()): Map<string, Record<string, any>> {
  const ns = fs.map(f => [f.key, parseExpr(f.expr)] as const);
  for (const r of recs) { let o = into.get(r.id); if (!o) into.set(r.id, o = {}); for (const [k, n] of ns) { const v = 'error' in n ? null : ev(n, r, today); o[k] = typeof v === 'number' && !Number.isFinite(v) ? null : v; } }
  return into;
}
// 표와 기록 창에 적는 값
export function fxText(v: FxVal): string {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? '예' : '아니요';
  if (typeof v === 'number') return (Math.round(v * 100) / 100).toLocaleString('ko-KR');
  return isDay(v) ? fmt(v) : v;
}
// 저장한 식을 사람이 읽는 식으로: {amount} * 1.1 은 금액 * 1.1
export function exprText(expr: string, props: Prop[]): string {
  const name = (k: string) => props.find(p => p.key === k)?.name;
  return expr.replace(/\{([^}]+)\}/g, (_, k) => { const n = name(k); return n ? (/[\s+\-*/()<>=,]/.test(n) ? `[${n}]` : n) : '(삭제된 속성)'; }).replace(/\b(days|if|round|abs|today)\b/g, f => FNS[f][0]);
}

/* ---------- 말로 수식 만들기 ---------- */
// "금액 곱하기 1.1", "종료일 - 시작일", "시작일부터 종료일까지 며칠", "금액이 10000보다 크면 비쌈 아니면 보통"
const WORD_OPS: [RegExp, string][] = [[/\s*곱하기\s*/g, ' * '], [/\s*나누기\s*/g, ' / '], [/\s*더하기\s*/g, ' + '], [/\s*빼기\s*/g, ' - '], [/×/g, ' * '], [/÷/g, ' / '], [/(\d)\s*[xX]\s*(\d)/g, '$1 * $2']];
export const looksLikeFormula = (text: string): boolean => /곱하기|나누기|더하기|빼기|[×÷*/]|일수|며칠|만약|반올림|[A-Za-z가-힣)\]]\s*[+-]\s*[0-9A-Za-z가-힣([]/.test(text) && !/마다/.test(text);
const NUMERIC: Prop['type'][] = ['number', 'rating', 'date', 'check'];
export function parseFormula(raw: string, k: Pick<Kind, 'props'> & Partial<Pick<Kind, 'formulas'>>): { name: string; expr: string } | { error: string } {
  let t = raw.trim().replace(/[.!?]+$/, '').replace(/\s*(을|를)?\s*(칸|열)?\s*(으로|로)?\s*(보여\s*줘|만들어\s*줘|만들어|추가해\s*줘|추가|계산해\s*줘|계산|줘)$/, '').trim();
  if (!t) return { error: '식을 입력해 주세요' };
  const props = [...k.props].filter(p => NUMERIC.includes(p.type) || p.type === 'text' || p.type === 'select').sort((a, b) => b.name.length - a.name.length);
  // 속성 이름을 {키}로 바꾼다. 대괄호로 감싼 이름을 먼저, 그다음 긴 이름부터
  t = t.replace(/\[([^\]]+)\]/g, (m, n) => { const p = k.props.find(x => x.name === n.trim()); return p ? `{${p.key}}` : m; });
  for (const p of props) { const bare = p.name.replace(/\([^)]*\)/g, '').trim(); for (const n of [...new Set([p.name, bare])].filter(Boolean)) t = t.split(n).join(`{${p.key}}`); }
  // 문장 모양: "A부터 B까지 며칠", "A와 B 사이 일수"
  t = t.replace(/(\{[^}]+\}|오늘)\s*(?:부터|에서)\s*(\{[^}]+\}|오늘)\s*까지\s*(?:며칠|일수|날짜\s*수)/, 'days($1, $2)').replace(/(\{[^}]+\}|오늘)\s*(?:와|과|하고)\s*(\{[^}]+\}|오늘)\s*(?:사이(?:의)?)\s*(?:며칠|일수)/, 'days($1, $2)');
  t = t.replace(/(\{[^}]+\})\s*(?:이|가)?\s*(\d[\d,.]*)\s*(?:보다\s*(?:크면|많으면|높으면)|이상이면|넘으면)\s*(\S+)\s*아니면\s*(\S+)/, (_, a, n, x, y) => `if(${a} ${/이상/.test(_) ? '>=' : '>'} ${n}, "${x}", "${y}")`)
    .replace(/(\{[^}]+\})\s*(?:이|가)?\s*(\d[\d,.]*)\s*(?:보다\s*(?:작으면|적으면|낮으면)|이하이면|미만이면)\s*(\S+)\s*아니면\s*(\S+)/, (_, a, n, x, y) => `if(${a} ${/이하/.test(_) ? '<=' : '<'} ${n}, "${x}", "${y}")`);
  t = t.replace(/(^|[^가-힣])오늘(?![가-힣(])/g, '$1today()');
  for (const [re, to] of WORD_OPS) t = t.replace(re, to);
  t = t.replace(/(\{[^}]+\}|\))\s*(?:의|에)?\s*(\d+(?:\.\d+)?)\s*%/g, '$1 * $2 / 100').replace(/(?<=[\d)}])\s*(?:원|일|점|개)(?![가-힣])/g, '');
  const n = parseExpr(t); if ('error' in n) return { error: `식을 이해하지 못했습니다. ${n.error}` };
  const refs = [...t.matchAll(/\{([^}]+)\}/g)].map(m => m[1]); if (!refs.length) return { error: '계산에 사용할 속성 이름을 입력해 주세요. 예: 금액 곱하기 1.1' };
  if (refs.some(r => !k.props.some(p => p.key === r))) return { error: '존재하지 않는 속성이 포함되어 있습니다' };
  const name0 = raw.trim().replace(/\s+/g, ' ').slice(0, 16), taken = new Set([...k.props.map(p => p.name), ...(k.formulas || []).map(f => f.name)]);
  let name = name0, i = 2; while (taken.has(name)) name = `${name0.slice(0, 13)} ${i++}`;
  return { name, expr: t.replace(/\s+/g, ' ').trim() };
}
