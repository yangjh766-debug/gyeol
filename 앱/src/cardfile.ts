// 카드 내역 파일 가져오기: 카드사와 은행에서 내려받은 내역 파일을 브라우저가 읽어 가계부 지출로 가져온다. 서버로 보내지 않는다.
// 읽는 파일: CSV와 TSV(UTF-8과 한글 EUC-KR), 엑셀 xlsx(zip 안의 XML을 zip.ts로 푼다), 은행이 흔히 주는 HTML 표로 된 xls. 옛 엑셀 형식(xls, OLE)은 읽지 못한다고 알린다.
// 칸 짐작: 머리글 줄을 찾아(앞에 제목 줄이 몇 줄 있어도) 날짜, 가맹점(제목), 금액, 취소 여부 칸을 짐작한다. 사용자가 화면에서 고친다.
// 가져오기 계획(cardPlan): 들어갈 지출, 이미 있어 건너뛸 것(같은 날짜, 같은 금액, 같은 가맹점), 취소와 환불(같은 파일의 원래 결제와 함께 뺀다), 금액이 0원이거나 없는 줄, 날짜를 읽지 못한 줄.
// 분류는 이미 쓰던 가맹점의 분류를 따르고, 처음 보는 가맹점은 빠른 입력의 규칙(capture.ts의 guessCat)으로 짐작한다. logic.test.ts로 시험한다. 화면은 LedgerViews.tsx
import { Rec, toReview } from './model';
import { parseAmount, parseCsv, parseDate } from './csv';
import { guessCat } from './capture';
import { isZip, readerOf, zipData, zipIndex } from './zip';

/* ---------- 파일을 줄과 칸으로 ---------- */
const ent = (s: string) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
// 글자 풀기: UTF-8로 읽어 깨진 글자가 있으면 EUC-KR로 다시 읽는다(엑셀이 저장한 한글 CSV)
export function decodeText(b: Uint8Array): string {
  let t = new TextDecoder('utf-8').decode(b).replace(/^﻿/, '');
  if (/\uFFFD/.test(t)) { try { t = new TextDecoder('euc-kr').decode(b); } catch { /* 이 환경이 EUC-KR을 모르면 그대로 둔다 */ } }
  return t;
}
// HTML 표(은행의 xls 가운데 많은 것이 이 모양이다)
export function htmlRows(html: string): string[][] {
  const rows: string[][] = [];
  for (const m of html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)) { const cells = [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map(c => ent(c[1].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim()); if (cells.some(Boolean)) rows.push(cells); }
  return rows;
}
// 엑셀의 날짜 서식: styles.xml의 cellXfs 차례(칸의 s)마다 날짜인지, 시각까지 있는지. 내장 서식 번호(14~17, 22, 27~36, 45~47, 50~58)와 사용자 서식(yyyy-mm-dd 따위)을 본다
const DATE_IDS = new Set([14, 15, 16, 17, 22, 27, 28, 29, 30, 31, 34, 35, 36, 50, 51, 52, 53, 54, 57, 58]), TIME_IDS = new Set([18, 19, 20, 21, 45, 46, 47, 32, 33, 55, 56]);
export function xlsxDateStyles(xml: string): ('date' | 'datetime' | null)[] {
  const fmts = new Map<number, string>(); for (const m of xml.matchAll(/<numFmt\b[^>]*numFmtId="(\d+)"[^>]*formatCode="([^"]*)"/g)) fmts.set(+m[1], ent(m[2]));
  const xfs = xml.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/)?.[1] || '';
  return [...xfs.matchAll(/<xf\b([^>]*?)\/?>/g)].map(m => {
    const id = +(m[1].match(/\bnumFmtId="(\d+)"/)?.[1] ?? 0);
    if (id === 22) return 'datetime'; if (DATE_IDS.has(id)) return 'date'; if (TIME_IDS.has(id)) return null;
    const code = (fmts.get(id) || '').replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, '');
    if (!code || !/[yd]/i.test(code)) return null;
    return /h|s/i.test(code) ? 'datetime' : 'date';
  });
}
// 엑셀의 날짜 일련번호를 YYYY-MM-DD(시각까지 있는 서식이면 YYYY-MM-DD HH:MM)로. 1900년 3월 이후(61 이상)만 바르다
export function excelDate(v: number, withTime: boolean): string {
  const ms = Date.UTC(1899, 11, 30) + Math.round(v * 1440) * 60000, iso = new Date(ms).toISOString();
  return withTime && Math.round(v * 1440) % 1440 ? `${iso.slice(0, 10)} ${iso.slice(11, 16)}` : iso.slice(0, 10);
}
const colNo = (ref: string) => { let n = 0; for (const ch of ref.replace(/\d+$/, '')) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
// xlsx: 첫 시트의 칸 값. 공유 문자열, 바로 적은 글자, 숫자를 읽는다. 날짜 서식(styles.xml)의 숫자 칸은 YYYY-MM-DD로 바꾼다(서식이 없는 날짜 숫자는 그대로 두고 parseDate가 읽는다)
export async function xlsxRows(b: Uint8Array): Promise<string[][]> {
  const read = readerOf(b), list = await zipIndex(b.length, read), dec = new TextDecoder(), get = async (n: string) => { const e = list.find(x => x.name === n); return e ? dec.decode(await zipData(e, read)) : null; };
  const shared = [...((await get('xl/sharedStrings.xml')) || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => ent([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(t => t[1]).join('')));
  const wb = (await get('xl/workbook.xml')) || '', rels = (await get('xl/_rels/workbook.xml.rels')) || '', rid = wb.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  const target = rid ? rels.match(new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`))?.[1] || rels.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`))?.[1] : null;
  const path = target ? (target.startsWith('/') ? target.slice(1) : 'xl/' + target.replace(/^\.\//, '')) : 'xl/worksheets/sheet1.xml', sheet = (await get(path)) || (await get('xl/worksheets/sheet1.xml'));
  if (!sheet) throw new Error('엑셀 파일에서 시트를 찾을 수 없습니다');
  const styles = xlsxDateStyles((await get('xl/styles.xml')) || '');
  const rows: string[][] = [];
  for (const m of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const c of m[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attr = c[1], inner = c[2] || '', ref = attr.match(/\br="([A-Z]+\d+)"/)?.[1], t = attr.match(/\bt="(\w+)"/)?.[1], v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? '';
      const st = Number(attr.match(/\bs="(\d+)"/)?.[1] ?? -1), df = (!t || t === 'n') && st >= 0 ? styles[st] : null; // 날짜 서식의 숫자 칸은 날짜로
      const val = t === 's' ? shared[Number(v)] ?? '' : t === 'inlineStr' ? ent([...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map(x => x[1]).join('')) : t === 'd' ? ent(v).slice(0, 10) : df && /^\d+(\.\d+)?$/.test(v) && +v >= 61 ? excelDate(+v, df === 'datetime') : ent(v);
      const i = ref ? colNo(ref) : row.length; while (row.length < i) row.push(''); row[i] = val.trim();
    }
    if (row.some(Boolean)) rows.push(row);
  }
  return rows;
}
// 파일 하나를 줄과 칸으로. 읽지 못하는 형식이면 까닭을 담은 오류를 던진다
export async function readRows(b: Uint8Array): Promise<string[][]> {
  if (isZip(b)) return xlsxRows(b);
  if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0) throw new Error('이전 엑셀 형식(xls)은 읽을 수 없습니다. 엑셀에서 열어 CSV나 xlsx로 다시 저장한 뒤 선택해 주세요');
  const t = decodeText(b);
  return /<table[\s>]/i.test(t) ? htmlRows(t) : parseCsv(t);
}

/* ---------- 칸 짐작 ---------- */
export interface CardMap { date: number; title: number; amount: number; cancel: number } // 칸 번호. -1은 없음
const hn = (s: string) => String(s || '').replace(/\([^)]*\)|\[[^\]]*\]/g, '').replace(/[\s:·_]/g, '').toLowerCase();
// 앞에 둔 것이 먼저 고른다(이용금액이 금액보다, 가맹점명이 내용보다)
const HEAD: Record<keyof CardMap, RegExp[]> = {
  date: [/^(이용일자|이용일시|이용일|사용일자|사용일시|사용일|승인일자|승인일시|승인일|거래일자|거래일시|거래일|매출일자|매출일)$/, /^(일자|날짜|일시|거래날짜|결제일|date)$/],
  title: [/^(가맹점명|가맹점|이용가맹점|이용처|사용처|상호명|상호|가맹점정보)$/, /^(적요|내용|거래내용|기재내용|거래처|받는분|보낸분|상대방|메모|merchant|description)$/],
  amount: [/^(이용금액|결제금액|승인금액|사용금액|매출금액|원화사용금액|원화이용금액|청구금액)$/, /^(출금액|출금금액|찾으신금액|지급금액|금액|amount)$/],
  cancel: [/^(취소여부|취소구분|취소|승인취소|매출취소)$/, /^(승인구분|거래구분|매출구분|구분|상태|결제상태|status)$/],
};
const NOT_AMOUNT = /잔액|입금|맡기신|할부|수수료|포인트|적립|이자|현지|달러|usd|외화|해외/;
function byHead(heads: string[]): { map: CardMap; score: number } {
  const map: CardMap = { date: -1, title: -1, amount: -1, cancel: -1 }, used = new Set<number>();
  for (const k of ['date', 'amount', 'title', 'cancel'] as (keyof CardMap)[]) for (const re of HEAD[k]) { if (map[k] >= 0) break; const i = heads.findIndex((h, j) => !used.has(j) && re.test(hn(h)) && !(k === 'amount' && NOT_AMOUNT.test(hn(h)))); if (i >= 0) { map[k] = i; used.add(i); } }
  return { map, score: (map.date >= 0 ? 2 : 0) + (map.amount >= 0 ? 2 : 0) + (map.title >= 0 ? 1 : 0) + (map.cancel >= 0 ? 0.5 : 0) };
}
// 값을 보고 짐작한다(머리글이 없거나 낯선 이름일 때): 날짜가 가장 많은 칸, 금액이 가장 많은 칸(날짜 칸이 아닌), 서로 다른 글이 가장 많은 칸
function byValues(rows: string[][], map: CardMap, year: number): CardMap {
  const n = Math.max(0, ...rows.map(r => r.length)), share = (i: number, f: (v: string) => boolean) => { const v = rows.map(r => (r[i] || '').trim()).filter(Boolean); return v.length ? v.filter(f).length / v.length : 0; };
  const out = { ...map }, taken = () => new Set(Object.values(out).filter(i => i >= 0));
  if (out.date < 0) { let best = -1, s = 0.6; for (let i = 0; i < n; i++) { const x = share(i, v => !!dateOf(v, year)); if (x > s && !taken().has(i)) { best = i; s = x; } } out.date = best; }
  if (out.amount < 0) { let best = -1, s = 0.6; for (let i = 0; i < n; i++) { if (taken().has(i)) continue; const x = share(i, v => parseAmount(v) != null && !/^\d{4}[-./]/.test(v)); if (x > s) { best = i; s = x; } } out.amount = best; }
  if (out.title < 0) { let best = -1, s = 0; for (let i = 0; i < n; i++) { if (taken().has(i)) continue; const v = rows.map(r => (r[i] || '').trim()).filter(x => x && parseAmount(x) == null && !dateOf(x, year)), d = new Set(v).size; if (d > s) { best = i; s = d; } } out.title = best; }
  return out;
}
// 머리글 줄 찾기: 앞의 30줄 가운데 날짜, 금액, 가맹점 머리글이 가장 많이 맞는 줄. 맞는 줄이 없으면 첫 줄을 머리글로 보고 값으로 짐작한다
export function guessMap(rows: string[][], year: number): { head: number; map: CardMap } {
  let head = -1, best: CardMap | null = null, top = 0;
  rows.slice(0, 30).forEach((r, i) => { const x = byHead(r); if (x.score > top && x.map.date >= 0 && x.map.amount >= 0) { top = x.score; head = i; best = x.map; } });
  if (head < 0) { const first = byHead(rows[0] || []); return { head: 0, map: byValues(rows.slice(1, 200), first.map, year) }; }
  return { head, map: byValues(rows.slice(head + 1, head + 200), best!, year) };
}

/* ---------- 줄 읽기와 가져오기 계획 ---------- */
// 날짜: csv.ts의 parseDate에 더해 시각이 붙은 엑셀 날짜 숫자(46000.5), "2026.11.30 14:20:11", 붙여 쓴 20261130
export function dateOf(raw: string, year: number): string | null {
  const s = String(raw || '').trim(); if (!s) return null;
  if (/^\d{5}\.\d+$/.test(s)) return parseDate(String(Math.floor(Number(s))), year);
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(?:\s.*)?$/); if (m) return parseDate(`${m[1]}-${m[2]}-${m[3]}`, year);
  return parseDate(s.replace(/\s+\d{1,2}:\d{2}(:\d{2})?.*$/, ''), year) || parseDate(s, year);
}
export interface CardRow { at: number; date: string | null; title: string; amount: number | null; cancel: boolean }
export const CANCEL = /취소|환불|반품|cancel|refund/i;
export function cardRows(rows: string[][], head: number, map: CardMap, year: number): CardRow[] {
  return rows.slice(head + 1).map((r, i): CardRow => {
    const title = (map.title >= 0 ? r[map.title] || '' : '').replace(/\s+/g, ' ').trim(), cv = map.cancel >= 0 ? (r[map.cancel] || '').trim() : '';
    const amount = map.amount >= 0 ? parseAmount((r[map.amount] || '').replace(/\s/g, '')) : null;
    return { at: head + 2 + i, date: map.date >= 0 ? dateOf(r[map.date] || '', year) : null, title: title.replace(/^[[(]\s*(승인)?취소\s*[\])]\s*/, ''), amount, cancel: CANCEL.test(cv) || /^(y|yes|o|○)$/i.test(cv) || /^[[(]\s*(승인)?취소\s*[\])]/.test(title) };
  }).filter(r => r.date || r.title || r.amount != null);
}
const norm = (s: string) => String(s || '').replace(/[\s()（）\[\]·.,_\-*/]/g, '').toLowerCase();
const key = (date: string, amount: number, title: string) => `${date}|${Math.round(amount)}|${norm(title)}`;
// 카드 문자 가져오기(pull.ts)도 같은 판단을 쓴다: 같은 지출의 열쇠, 가맹점 이름 맞추기, 분류 제안
export const shopNorm = norm, spendKey = key;
// 문자의 가맹점 이름은 뒤가 잘려 온다. 한쪽이 다른 쪽의 앞부분이면(두 글자 이상) 같은 가맹점으로 본다. 문자로 들어온 지출과 견줄 때만 쓴다
export const sameShop = (a: string, b: string): boolean => { const x = norm(a), y = norm(b); return x === y || (Math.min(x.length, y.length) >= 2 && (x.startsWith(y) || y.startsWith(x))); };
// 가맹점 기억(2026-12-01, 사용자 요청): 같은 가맹점의 지출 가운데 가장 최근에 고친 것의 분류, 태그, 제목. 카드 문자로 들어오는 지출이 이것을 따른다
// 문자로 들어온 지출은 제목을 고쳐도 문자에 적힌 가맹점(숨은 값 smsOf.t)으로 찾는다. 앱이 분류를 짐작만 하고 사용자가 아직 확인하지 않은 지출(model.ts의 toReview)은 기억으로 치지 않는다
export interface ShopMemo { cat: string; tags: string[]; title: string; at: number }
export function shopMemo(money: Rec[]): Map<string, ShopMemo> {
  const last = new Map<string, ShopMemo>();
  for (const r of money) if (!r.deleted && r.props.flow !== '수입' && !toReview(r)) {
    const raw = typeof r.props.smsOf?.t === 'string' && r.props.smsOf.t ? r.props.smsOf.t : r.title, at = r.updatedAt || 0;
    const m: ShopMemo = { cat: String(r.props.cat || ''), tags: Array.isArray(r.props.tags) ? r.props.tags.filter((x: unknown) => typeof x === 'string').slice(0, 10) : [], title: String(r.title || ''), at };
    for (const k of new Set([norm(raw), norm(r.title)])) { if (!k) continue; const o = last.get(k); if (!o || at > o.at) last.set(k, m); }
  }
  return last;
}
// 이미 쓰던 가맹점의 분류(가장 최근에 고친 것)
export function shopCats(money: Rec[]): Map<string, string> {
  const last = new Map<string, { cat: string; at: number }>();
  for (const r of money) if (!r.deleted && r.props.flow !== '수입' && r.props.cat && !toReview(r)) { const t = norm(r.title), o = last.get(t), at = r.updatedAt || 0; if (!o || at > o.at) last.set(t, { cat: String(r.props.cat), at }); }
  return new Map([...last].map(([k, v]) => [k, v.cat]));
}
// 사용자가 정한 분류 규칙(설정의 spendRules) 가운데 가맹점 이름에 그 말이 들어 있는 것. 여럿이면 긴 말이 먼저다
export interface CatRule { w: string; cat: string; tags?: string[] }
export function ruleFor(title: string, rules: CatRule[] = []): CatRule | undefined {
  const t = norm(title); return [...rules].filter(r => norm(r.w).length >= 2 && r.cat).sort((a, b) => norm(b.w).length - norm(a.w).length).find(r => t.includes(norm(r.w)));
}
// 분류 제안: 사용자가 정한 규칙이 먼저이고, 다음은 같은 가맹점에 쓰던 분류, 처음 보는 가맹점은 빠른 입력의 규칙으로 짐작한다(분류 선택지에 없는 짐작은 기타)
export function catFor(title: string, last: Map<string, string>, cats: string[], rules: CatRule[] = []): { cat: string; from: 'same' | 'guess' | 'rule' } {
  const ru = ruleFor(title, rules); if (ru) return { cat: ru.cat, from: 'rule' };
  const same = last.get(norm(title)), g = guessCat(title);
  return { cat: same ?? (cats.includes(g) || g === '기타' ? g : '기타'), from: same ? 'same' : 'guess' };
}
export interface CardAdd { row: CardRow; cat: string; from: 'same' | 'guess' | 'rule' }
export interface CardPlan { add: CardAdd[]; dup: CardRow[]; cancel: CardRow[]; paired: number; alone: number; zero: CardRow[]; bad: CardRow[]; sum: number; from: string | null; to: string | null }
// money: 지금 있는 가계부 기록. cats: 가계부의 분류 선택지(이미 쓰던 분류가 선택지에 없으면 그래도 그 분류를 쓴다)
export function cardPlan(rows: CardRow[], money: Rec[], cats: string[], rules: CatRule[] = []): CardPlan {
  const p: CardPlan = { add: [], dup: [], cancel: [], paired: 0, alone: 0, zero: [], bad: [], sum: 0, from: null, to: null };
  const ok: CardRow[] = [], minus: CardRow[] = [];
  for (const r of rows) {
    if (!r.date || !r.title || r.amount == null) { p.bad.push(r); continue; }
    if (r.amount === 0) { p.zero.push(r); continue; }
    (r.cancel || r.amount < 0 ? minus : ok).push(r);
  }
  // 취소와 환불: 같은 파일에서 가맹점과 금액이 같은 결제를 찾아 함께 뺀다(취소 줄보다 앞선 날짜의 것 가운데 가장 가까운 것)
  const gone = new Set<CardRow>();
  for (const c of minus) {
    const amt = Math.abs(c.amount!), m = ok.filter(o => !gone.has(o) && norm(o.title) === norm(c.title) && Math.abs(o.amount!) === amt && o.date! <= c.date!).sort((a, b) => b.date!.localeCompare(a.date!))[0];
    p.cancel.push(c); if (m) { gone.add(m); p.cancel.push(m); p.paired++; } else p.alone++;
  }
  // 이미 있는 지출: 같은 날짜, 같은 금액, 같은 가맹점. 같은 것이 둘이면 둘까지 건너뛴다(파일에 같은 결제가 두 번 있으면 있는 수만큼만 뺀다)
  // 카드 문자로 들어온 지출(숨은 값 sms)은 가맹점 이름이 잘려 있으므로 날짜와 금액이 같고 이름의 앞부분이 같으면 같은 지출로 본다
  const have = new Map<string, number>(), last = shopCats(money), bySms = new Map<string, string[]>();
  for (const r of money) { if (r.deleted) continue; const a = Number(r.props.amount) || 0, d = r.props.date;
    if (r.props.flow !== '수입' && typeof d === 'string' && a) { const k = key(d, a, r.title); have.set(k, (have.get(k) || 0) + 1); if (r.props.sms) { const dk = `${d}|${Math.round(a)}`; bySms.set(dk, [...(bySms.get(dk) || []), r.title]); } } }
  for (const r of ok) {
    if (gone.has(r)) continue;
    const k = key(r.date!, r.amount!, r.title), n = have.get(k) || 0, dk = `${r.date}|${Math.round(r.amount!)}`, sl = bySms.get(dk) || [], si = sl.findIndex(t => sameShop(t, r.title));
    if (n > 0) { have.set(k, n - 1); if (si >= 0 && norm(sl[si]) === norm(r.title)) sl.splice(si, 1); p.dup.push(r); continue; }
    if (si >= 0) { const hk = key(r.date!, r.amount!, sl[si]); have.set(hk, Math.max(0, (have.get(hk) || 0) - 1)); sl.splice(si, 1); p.dup.push(r); continue; }
    const c = catFor(r.title, last, cats, rules);
    p.add.push({ row: r, cat: c.cat, from: c.from });
    p.sum += r.amount!; if (!p.from || r.date! < p.from) p.from = r.date; if (!p.to || r.date! > p.to) p.to = r.date;
  }
  p.add.sort((a, b) => a.row.date!.localeCompare(b.row.date!) || a.row.at - b.row.at);
  return p;
}
// 가져올 지출 기록 하나. 숨은 값 imp: 가져온 묶음의 표시(같은 가져오기로 들어간 지출을 알아볼 때)
export const cardRec = (a: CardAdd, cat: string, pay: string, imp: string) => ({ kind: 'money', title: a.row.title.slice(0, 80), props: { amount: a.row.amount, flow: '지출', cat, pay, date: a.row.date, tags: [], imp, ...(a.from === 'guess' && cat === '기타' ? { catq: '기타' } : {}) } }); // catq: 분류를 맞히지 못한 지출(model.ts의 CATQ)
