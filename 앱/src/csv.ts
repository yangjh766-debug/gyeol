// CSV 가져오기와 내보내기의 계산. 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 화면은 KindTools.tsx가 그린다.
// 내보내기: 엑셀에서 한글이 깨지지 않게 맨 앞에 BOM을 붙이고 줄은 CRLF로 끝낸다. 지금 보이는 칸만, 보이는 값으로 적는다.
// 하루 한 문제의 문제(q), 정답(ans), 해설(sol)은 속성이 아닌 숨은 값이라 내보내지 않는다(키가 같아도 뺀다).
// 가져오기: 머리글을 속성에 맞춰 보고, 맞는 속성이 없으면 새 속성으로 만들지 건너뛸지 고른다. 날짜와 금액의 흔한 표기를 알아듣는다.
import { Kind, Prop, PropType } from './model';
import { newKey } from './schema';

/* ---------- CSV 글 ---------- */
const cell = (s: string) => /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
// 엑셀이 수식으로 읽을 수 있는 값(=, +, -, @로 시작)은 앞에 작은따옴표를 붙여 글자로 둔다(숫자는 그대로)
const safe = (s: string) => /^[=+\-@]/.test(s) && !/^[-+]?\d[\d,]*(\.\d+)?$/.test(s) ? "'" + s : s;
export const toCsv = (rows: string[][]): string => '﻿' + rows.map(r => r.map(x => cell(safe(x ?? ''))).join(',')).join('\r\n') + '\r\n';
// 쉼표나 탭으로 나눈 글을 줄과 칸으로. 따옴표 안의 쉼표와 줄바꿈, 두 겹 따옴표를 처리한다. 첫 줄에 탭만 있으면 탭으로 나눈다
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, ''), first = s.split(/\r?\n/, 1)[0] || '', sep = first.includes('\t') && !first.includes(',') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows: string[][] = []; let row: string[] = [], cur = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"' && cur === '') q = true;
    else if (c === sep) { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && s[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some(x => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some(x => x.trim())) rows.push(row);
  return rows.map(r => r.map(x => x.trim()));
}

/* ---------- 값 읽기 ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
const okDay = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate();
// 날짜의 흔한 표기: 2026-11-30, 2026.11.30, 2026. 11. 30., 2026/11/30, 2026년 11월 30일, 26.11.30, 11/30/2026, 11월 30일(올해), 엑셀의 날짜 숫자(45000 따위), 2026-11-30 14:20
export function parseDate(raw: string, year: number): string | null {
  const s = raw.trim().replace(/\s*\([일월화수목금토]\)\s*$/, '').replace(/\s+\d{1,2}:\d{2}(:\d{2})?\s*(AM|PM|오전|오후)?$/i, '').replace(/^(오전|오후)\s.*$/, '');
  let m = s.match(/^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*[.일]?$/);
  if (m) return okDay(+m[1], +m[2], +m[3]) ? `${m[1]}-${pad(+m[2])}-${pad(+m[3])}` : null;
  m = s.match(/^(\d{2})[./-](\d{1,2})[./-](\d{1,2})\.?$/); if (m) { const y = 2000 + +m[1]; return okDay(y, +m[2], +m[3]) ? `${y}-${pad(+m[2])}-${pad(+m[3])}` : null; }
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); if (m) return okDay(+m[3], +m[1], +m[2]) ? `${m[3]}-${pad(+m[1])}-${pad(+m[2])}` : null;
  m = s.match(/^(\d{1,2})\s*월\s*(\d{1,2})\s*일$/); if (m) return okDay(year, +m[1], +m[2]) ? `${year}-${pad(+m[1])}-${pad(+m[2])}` : null;
  m = s.match(/^(\d{5})(\.0+)?$/); if (m && +m[1] >= 20000 && +m[1] <= 80000) return new Date(Date.UTC(1899, 11, 30) + +m[1] * 86400000).toISOString().slice(0, 10);
  return null;
}
// 금액과 숫자의 흔한 표기: 12,000원, ₩12,000, $1,234.5, -3,000, (3,000), 1.2만, 3만 5천원, 12000.50, 50%
export function parseAmount(raw: string): number | null {
  let s = raw.trim().replace(/\s+/g, ''); if (!s) return null;
  let neg = false; if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); } if (/^[-−]/.test(s)) { neg = true; s = s.slice(1); }
  s = s.replace(/^[₩$€¥£]|원$|KRW$|%$/gi, '').replace(/^[₩$€¥£]/, '');
  const unit = s.match(/^(?:(\d+(?:\.\d+)?)억)?(?:(\d+(?:\.\d+)?)만)?(?:(\d+(?:\.\d+)?)천)?(\d+)?$/);
  if (unit && /[억만천]/.test(s)) { const n = (+(unit[1] || 0)) * 1e8 + (+(unit[2] || 0)) * 1e4 + (+(unit[3] || 0)) * 1e3 + (+(unit[4] || 0)); return neg ? -n : n; }
  if (!/^\d{1,3}(,\d{3})+(\.\d+)?$|^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, '')); return Number.isFinite(n) ? (neg ? -n : n) : null;
}
// 한국에서 흔한 O와 X 표기를 따른다(O는 체크, X는 체크하지 않음)
export const YES = /^(예|네|o|○|●|y|yes|true|1|v|✓|✔|☑|체크|완료)$/i, NO =/^(아니요|아니오|아니|x|✕|n|no|false|0|-|☐)?$/i;
export const parseCheck = (raw: string): boolean => YES.test(raw.trim());
export const splitTags = (raw: string) => [...new Set(raw.split(/\s*[,;|]\s*|\s+#/).map(x => x.replace(/^#/, '').trim()).filter(Boolean))];

// 칸의 값들을 보고 유형을 짐작한다(새 속성으로 만들 때)
export function guessType(values: string[], year: number): PropType {
  const v = values.map(x => x.trim()).filter(Boolean); if (!v.length) return 'text';
  const share = (f: (x: string) => boolean) => v.filter(f).length / v.length;
  if (share(x => parseDate(x, year) != null) >= 0.8) return 'date';
  if (share(x => YES.test(x) || NO.test(x)) === 1 && new Set(v.map(x => x.toLowerCase())).size <= 4) return 'check';
  if (share(x => parseAmount(x) != null) >= 0.8) return 'number';
  if (share(x => /[,;|]/.test(x)) >= 0.3) return 'tags';
  const distinct = new Set(v); if (distinct.size <= 12 && v.length >= distinct.size * 2 && [...distinct].every(x => x.length <= 20)) return 'select';
  return 'text';
}

/* ---------- 머리글 맞추기 ---------- */
// to: title(제목), body(본문), skip(건너뛰기), new(새 속성), 그 밖에는 속성 키
export interface MapTo { to: string; type?: PropType }
const norm = (s: string) => s.replace(/\([^)]*\)/g, '').replace(/\s+/g, '').toLowerCase();
const ALIAS: [RegExp, string][] = [[/^(제목|이름|title|name|항목|내용요약)$/, 'title'], [/^(본문|내용|메모|body|note|notes|설명|description)$/, 'body']];
const PROP_ALIAS: [RegExp, (p: Prop) => boolean][] = [[/^(날짜|일자|date|일시|거래일|사용일|이용일|결제일|승인일)$/, p => p.key === 'date'], [/^(금액|가격|amount|price|비용|이용금액|결제금액)$/, p => p.key === 'amount'], [/^(태그|tags?|키워드)$/, p => p.key === 'tags'], [/^(상태|status)$/, p => p.key === 'status'], [/^(분류|카테고리|category)$/, p => p.key === 'cat']];
// rows를 주면 제목으로 맞은 칸이 없을 때 처음 나오는 글자 칸(새 속성 후보 가운데 날짜, 숫자, 체크가 아닌 것)을 제목으로 둔다
export function matchHeaders(headers: string[], k: Kind, rows?: string[][], year = new Date().getFullYear()): MapTo[] {
  const out = match(headers, k);
  if (rows?.length && !out.some(m => m.to === 'title')) { const i = out.findIndex((m, j) => m.to === 'new' && ['text', 'select'].includes(guessType(rows.map(r => r[j] || ''), year))); if (i >= 0) out[i] = { to: 'title' }; }
  return out;
}
function match(headers: string[], k: Kind): MapTo[] {
  const used = new Set<string>();
  return headers.map(h => {
    const n = norm(h), take = (to: string): MapTo | null => used.has(to) ? null : (used.add(to), { to });
    if (!n) return { to: 'skip' };
    const p = k.props.find(x => norm(x.name) === n || x.key.toLowerCase() === n) || PROP_ALIAS.find(a => a[0].test(n)) && k.props.find(PROP_ALIAS.find(a => a[0].test(n))![1]);
    if (p) { const r = take(p.key); if (r) return r; }
    const a = ALIAS.find(x => x[0].test(n)); if (a) { const r = take(a[1]); if (r) return r; }
    return { to: 'new' };
  });
}

/* ---------- 가져오기 계획 ---------- */
export interface ImportPlan { recs: { title: string; body: string; props: Record<string, any> }[]; newProps: Prop[]; newOptions: Record<string, string[]>; skipped: number; unmatched: number }
// rows: 머리글을 뺀 줄. relTitle: 관계 속성의 값(제목)을 그 종류의 기록 id로 바꾼다(없으면 그 값은 넣지 않고 unmatched에 센다)
export function importPlan(headers: string[], rows: string[][], map: MapTo[], k: Kind, year: number, relId?: (kind: string, title: string) => string | undefined): ImportPlan {
  const newProps: Prop[] = [], cols: (Prop | 'title' | 'body' | null)[] = []; let probe: Kind = k;
  map.forEach((m, i) => {
    if (m.to === 'skip') { cols.push(null); return; }
    if (m.to === 'title' || m.to === 'body') { cols.push(m.to); return; }
    if (m.to === 'new') {
      const type = m.type || guessType(rows.map(r => r[i] || ''), year), name0 = (headers[i] || '속성').trim().slice(0, 24) || '속성';
      let name = name0, n = 2; while (probe.props.some(p => p.name === name) || ['제목', '종류', '본문'].includes(name)) name = `${name0.slice(0, 20)} ${n++}`;
      const p: Prop = { key: newKey(probe, Date.now() + i), name, type };
      if (type === 'select') p.options = [...new Set(rows.map(r => (r[i] || '').trim()).filter(Boolean))].slice(0, 40);
      newProps.push(p); probe = { ...probe, props: [...probe.props, p] }; cols.push(p); return;
    }
    cols.push(k.props.find(p => p.key === m.to) || null);
  });
  const newOptions: Record<string, string[]> = {}, out: ImportPlan['recs'] = []; let skipped = 0, unmatched = 0;
  for (const r of rows) {
    let title = '', body = ''; const props: Record<string, any> = {};
    cols.forEach((c, i) => {
      const raw = (r[i] ?? '').trim(); if (!c || !raw) return;
      if (c === 'title') { title = raw.slice(0, 300); return; } if (c === 'body') { body = raw; return; }
      switch (c.type) {
        case 'number': { const n = parseAmount(raw); if (n != null) props[c.key] = n; break; }
        case 'rating': { const n = parseAmount(raw) ?? ((raw.match(/★/g) || []).length || null); if (n != null) props[c.key] = Math.max(0, Math.min(5, Math.round(n * 2) / 2)); break; }
        case 'date': { const d = parseDate(raw, year); if (d) props[c.key] = d; break; }
        case 'check': props[c.key] = parseCheck(raw); break;
        case 'tags': props[c.key] = splitTags(raw); break;
        case 'rel': { const ids = splitTags(raw).map(t => relId?.(c.to || '', t)); unmatched += ids.filter(x => !x).length; const ok = ids.filter((x): x is string => !!x); if (ok.length) props[c.key] = c.many ? ok : ok.slice(0, 1); break; }
        case 'select': { props[c.key] = raw; if (!c.from && !(c.options || []).includes(raw) && !newProps.includes(c)) { const l = newOptions[c.key] ||= []; if (!l.includes(raw)) l.push(raw); } break; }
        default: props[c.key] = raw;
      }
    });
    if (!title && !body && !Object.keys(props).length) { skipped++; continue; }
    out.push({ title: title || '제목 없음', body, props });
  }
  return { recs: out, newProps, newOptions, skipped, unmatched };
}

/* ---------- 내보내기 ---------- */
export const HIDDEN_EXPORT: Record<string, string[]> = { quiz: ['q', 'ans', 'sol'] };
// cols: 지금 보이는 칸(제목 다음에 오는 차례). cellText: 칸의 값을 보이는 글로(관계는 제목, 계산 칸은 계산한 값)
export function exportRows<R extends { kind: string }>(recs: R[], kindId: string, cols: { id: string; name: string }[], cellText: (r: R, colId: string) => string, title: (r: R) => string): string[][] {
  const hide = HIDDEN_EXPORT[kindId] || [], use = cols.filter(c => !hide.includes(c.id));
  return [['제목', ...use.map(c => c.name)], ...recs.map(r => [title(r), ...use.map(c => cellText(r, c.id))])];
}
// 내보낼 때 속성 값 하나를 글로
export function propText(p: Prop, v: any, recTitle?: (id: string) => string | undefined): string {
  if (v == null || v === '') return '';
  if (p.type === 'tags') return Array.isArray(v) ? v.join(', ') : String(v);
  if (p.type === 'check') return v ? '예' : '';
  if (p.type === 'rel') return (Array.isArray(v) ? v : [v]).map(id => recTitle?.(String(id)) || '').filter(Boolean).join(', ');
  return String(v);
}
