// 카드 승인 문자: 이 맥의 문자 보관함(~/Library/Messages/chat.db)에서 설정에 적은 번호의 문자만 읽어 가계부 지출로 가져올 때 쓰는 계산.
// 앞부분은 다리(도구/클로드다리.mjs)가 보관함을 읽을 때 쓰는 것(번호 검사, sqlite3 질의, 본문 덩어리에서 글자 꺼내기), 뒷부분은 문자 한 건을 규칙으로 해석하는 것이다.
// 다리가 node로 이 파일을 바로 불러오므로 다른 파일을 불러오지 않고, 지울 수 있는 형 표기만 쓴다. 화면과 서버(worker.ts)도 함께 쓰고 logic.test.ts로 시험한다.
// 지키는 것: 보관함은 읽기만 한다(sqlite3 -readonly, mode=ro). 질의에 들어가는 값은 검사한 번호와 계산한 정수뿐이다. 문자의 내용은 클로드에게 보내지 않고 여기의 규칙으로만 해석한다.

export const MAC_EPOCH = 978307200;   // 보관함의 시각은 2001-01-01(UTC)부터 센다(문자는 나노초)
export const SMS_MAX = 400;           // 한 번에 읽는 문자 수
export const SMS_TEXT_MAX = 600;      // 문자 한 건에서 쓰는 글자 수(승인 문자는 100자 안팎이다. 광고는 앞부분만 본다)
export const SENDER_MAX = 10;         // 설정에 둘 수 있는 번호 수

/* ---------- 번호 ---------- */
// 전화번호: 빈칸, 붙임표, 괄호를 떼고 숫자 3~15자리(앞의 +는 그대로). 맞지 않으면 null
export function cleanNum(v: unknown): string | null {
  const s = typeof v === 'string' ? v.replace(/[\s\-().]/g, '') : '';
  return /^\+?\d{3,15}$/.test(s) ? s : null;
}
// 보관함에 적혀 있을 수 있는 같은 번호의 모양들. 대표번호 1555-0100은 보관함에 +8215550100으로 들어 있다
export function numForms(num: string): string[] {
  const n = cleanNum(num); if (!n) return [];
  const out = [n];
  if (n.startsWith('+82')) { const local = n.slice(3); out.push(local, '0' + local); }
  else if (!n.startsWith('+')) out.push('+82' + (n.startsWith('0') ? n.slice(1) : n), ...(n.startsWith('0') ? [n.slice(1)] : []));
  return [...new Set(out.filter(x => /^\+?\d{3,15}$/.test(x)))];
}
// 두 번호가 같은 번호인지(모양이 달라도)
export const sameNum = (a: string, b: string): boolean => { const x = numForms(a), y = new Set(numForms(b)); return x.some(f => y.has(f)); };

/* ---------- 보관함 질의 ---------- */
// 유닉스 밀리초를 보관함의 나노초 글자로(자바스크립트 숫자로는 정확히 담지 못해 글자로 잇는다)
const macNs = (ms: number): string => `${Math.max(0, Math.floor(ms / 1000) - MAC_EPOCH)}000000000`;
const inList = (nums: string[]): string => { const all = [...new Set(nums.flatMap(numForms))].slice(0, SENDER_MAX * 3); if (!all.length) throw new Error('번호가 없습니다'); return all.map(x => `'${x}'`).join(', '); };
// 그 번호들이 보낸 문자를 fromMs부터 오래된 순으로. 글자 칸(text)이 비어 있을 때만 본문 덩어리(attributedBody)를 16진 글자로 받는다
export function smsQuery(nums: string[], fromMs: number, limit = SMS_MAX): string {
  const n = Math.max(1, Math.min(SMS_MAX, Math.floor(Number(limit)) || SMS_MAX)), from = Number(fromMs); if (!Number.isFinite(from)) throw new Error('시각이 맞지 않습니다');
  return `SELECT m.guid AS g, h.id AS n, m.date / 1000000 AS d, m.text AS t, CASE WHEN m.text IS NULL OR m.text = '' THEN hex(m.attributedBody) END AS b FROM message m JOIN handle h ON h.ROWID = m.handle_id WHERE h.id IN (${inList(nums)}) AND m.is_from_me = 0 AND m.date >= ${macNs(from)} ORDER BY m.date, m.ROWID LIMIT ${n};`;
}
// 카드사로 보이는 번호 찾기: 최근 fromMs부터 '승인'과 '원'이 든 문자를 다섯 건 넘게 보낸 번호와 건수만 돌려준다(문자의 내용은 돌려주지 않는다)
// 글자 칸이 비어 있는 문자는 본문 덩어리의 바이트에서 찾는다(X'EC8AB9EC9DB8'은 '승인', X'EC9B90'은 '원'의 UTF-8)
export function senderQuery(fromMs: number): string {
  const from = Number(fromMs); if (!Number.isFinite(from)) throw new Error('시각이 맞지 않습니다');
  return `SELECT h.id AS n, COUNT(*) AS c, MAX(m.date) / 1000000 AS d FROM message m JOIN handle h ON h.ROWID = m.handle_id WHERE m.is_from_me = 0 AND m.date >= ${macNs(from)} AND ((instr(COALESCE(m.text, ''), '승인') > 0 AND instr(COALESCE(m.text, ''), '원') > 0) OR (instr(COALESCE(m.attributedBody, X''), X'EC8AB9EC9DB8') > 0 AND instr(COALESCE(m.attributedBody, X''), X'EC9B90') > 0)) GROUP BY h.id HAVING COUNT(*) >= 5 ORDER BY c DESC LIMIT 12;`;
}

/* ---------- 본문 덩어리에서 글자 꺼내기 ----------
   문자 앱은 본문을 typedstream(NSArchiver)으로 묶은 NSAttributedString으로 둔다. 글자는 NSString(또는 NSMutableString) 클래스 이름 뒤의
   '+'(0x2B) 표시 다음에 길이와 UTF-8 바이트로 들어 있다. 길이는 0x80보다 작으면 그 한 바이트, 0x81이면 다음 두 바이트, 0x82면 다음 네 바이트다(작은 자리부터) */
export function hexBytes(hex: unknown): Uint8Array {
  const s = typeof hex === 'string' && hex.length % 2 === 0 && /^[0-9a-fA-F]*$/.test(hex) ? hex : '', out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return out;
}
const find = (b: Uint8Array, word: string, from = 0): number => { outer: for (let i = from; i <= b.length - word.length; i++) { for (let k = 0; k < word.length; k++) if (b[i + k] !== word.charCodeAt(k)) continue outer; return i; } return -1; };
export function typedText(b: Uint8Array): string | null {
  // 클래스 이름은 NSMutableString, NSString 차례로 이어 적히기도 한다(글자는 마지막 이름인 NSString 뒤에 온다). NSString이 없을 때만 NSMutableString 뒤를 본다
  const a = find(b, 'NSString'), m = a < 0 ? find(b, 'NSMutableString') : -1, at = a >= 0 ? a : m; if (at < 0) return null;
  const end = at + (a >= 0 ? 8 : 15); let i = -1;
  for (let k = end; k < Math.min(b.length, end + 12); k++) if (b[k] === 0x2b) { i = k + 1; break; }
  if (i < 0 || i >= b.length) return null;
  let n = b[i++];
  if (n === 0x81) { if (i + 2 > b.length) return null; n = b[i] | (b[i + 1] << 8); i += 2; }
  else if (n === 0x82) { if (i + 4 > b.length) return null; n = (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; i += 4; }
  else if (n >= 0x80) return null;
  if (i + n > b.length) return null;
  return new TextDecoder('utf-8').decode(b.subarray(i, i + n));
}

// 보관함에서 읽은 문자 한 건. key는 문자의 guid(같은 문자를 알아보는 열쇠), at은 받은 때(유닉스 밀리초)
export interface RawSms { key: string; num: string; at: number; text: string }
const GUID = /^[0-9A-Za-z:_-]{8,80}$/;
// sqlite3가 준 줄을 문자로 바꾼다. 모양이 이상한 줄은 버리고, 글자를 꺼내지 못한 문자는 blank로 센다
export function rowsToSms(rows: unknown): { list: RawSms[]; blank: number } {
  const list: RawSms[] = []; let blank = 0;
  for (const r of Array.isArray(rows) ? rows as any[] : []) {
    const key = typeof r?.g === 'string' && GUID.test(r.g) ? r.g : '', num = cleanNum(r?.n), d = Number(r?.d); if (!key || !num || !Number.isFinite(d)) continue;
    const text = typeof r.t === 'string' && r.t ? r.t : typeof r.b === 'string' && r.b ? typedText(hexBytes(r.b)) : null;
    if (!text) { blank++; continue; }
    list.push({ key, num, at: Math.round(d + MAC_EPOCH * 1000), text: text.slice(0, SMS_TEXT_MAX) });
  }
  return { list, blank };
}
// 다리의 답을 서버가 받을 때 한 번 더 모양을 본다
export function cleanSmsList(v: unknown): RawSms[] {
  return (Array.isArray(v) ? v as any[] : []).flatMap(x => { const num = cleanNum(x?.num); return typeof x?.key === 'string' && GUID.test(x.key) && num && Number.isFinite(Number(x.at)) && typeof x.text === 'string' && x.text ? [{ key: x.key, num, at: Number(x.at), text: x.text.slice(0, SMS_TEXT_MAX) }] : []; }).slice(0, SMS_MAX);
}
// 찾은 번호 목록(번호, 건수, 마지막으로 받은 때)
export interface SmsSenderHit { num: string; count: number; last: number }
export function rowsToSenders(rows: unknown): SmsSenderHit[] {
  return (Array.isArray(rows) ? rows as any[] : []).flatMap(r => { const num = cleanNum(r?.n), c = Number(r?.c), d = Number(r?.d); return num && c > 0 ? [{ num, count: Math.round(c), last: Number.isFinite(d) ? Math.round(d + MAC_EPOCH * 1000) : 0 }] : []; });
}

/* ---------- 문자 한 건 해석 ----------
   실제 문자의 모양(2026-12-01에 카드사 두 곳의 실제 문자로 확인)을 규칙으로 읽는다. 카드사 이름에 기대지 않고 순서로 읽는다:
   머리(카드 이름과 끝자리) 승인이나 취소, 이름, 금액과 「원」, 일시불이나 N개월, 월/일 시:분, 가맹점, 누적 금액.
     [Web발신] 가나카드(1234)승인 김*수 12,300원(일시불)12/01 14:22 동네빵집 누적1,234,500원
     [Web발신] 다라1*2*승인 김*수 4,500원 일시불 12/01 09:05 모퉁이커피 누적56,700원
     [Web발신] 가나카드(1234)취소 김*수 12,300원(일시불)12/01 15:10 동네빵집 누적1,222,200원
     [Web발신] 가나(1234)해외승인 김*수 12.50 달러 (US)12/01 03:11 SAMPLE SHOP 누적1,234,500원   (원화가 아니라 건너뛴다)
     [Web발신] 가나카드(1234)승인 김*수님 통신요금 자동납부 55,000원 정상 승인   (날짜가 없으면 받은 때를 쓴다)
   광고와 안내 문자, 승인 거절은 카드 승인 문자가 아닌 것으로 센다 */
export type CardSms =
  | { ok: true; kind: 'pay' | 'cancel'; amount: number; title: string; date: string; time: string; plan: string }
  | { ok: false; why: 'notcard' | 'foreign' | 'declined' | 'zero' | 'unread' };
const HEAD_MAX = 40; // 승인이나 취소라는 말은 문자의 앞머리에 있다. 뒤쪽의 말(광고 본문의 「승인」)은 보지 않는다
const TAIL = /(누적|누계|잔액|잔여\s?한도|잔여|한도)/, FOREIGN = /(달러|유로|엔|위안|파운드|USD|US\$|JPY|EUR|CNY|GBP|HKD|SGD|THB|VND|TWD|AUD|CAD|CHF)/;
const p2 = (n: number) => String(n).padStart(2, '0');
// 받은 때(유닉스 밀리초)의 그 지역 날짜와 시각. tz는 UTC보다 앞선 분(한국 540)
const localOf = (at: number, tz: number) => { const d = new Date(at + tz * 60000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), date: d.toISOString().slice(0, 10), time: d.toISOString().slice(11, 16) }; };
const realDay = (y: number, m: number, d: number): boolean => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d; };
export function parseCardSms(raw: string, at: number, tz = 540): CardSms {
  const t = String(raw || '').replace(/\[Web발신\]/g, ' ').replace(/[\r\n\t\u00a0]+/g, ' ').replace(/ {2,}/g, ' ').trim();
  if (!t || /^\(?광고\)?/.test(t)) return { ok: false, why: 'notcard' };
  const km = t.slice(0, HEAD_MAX).match(/(해외\s?)?(승인\s?취소|승인\s?거절|취소|승인|거절)/); if (!km) return { ok: false, why: 'notcard' };
  if (/거절/.test(km[2])) return { ok: false, why: 'declined' };
  const kind: 'pay' | 'cancel' = /취소/.test(km[2]) ? 'cancel' : 'pay', abroad = !!km[1], rest = t.slice(km.index! + km[0].length);
  // 금액: 「원」이 붙은 첫 숫자. 누적, 잔액, 한도 뒤의 숫자는 금액이 아니다
  let am: RegExpExecArray | null = null; const re = /(\d[\d,]*)\s?원/g;
  for (let x = re.exec(rest); x; x = re.exec(rest)) { if (!new RegExp(TAIL.source + '\\s?$').test(rest.slice(Math.max(0, x.index - 8), x.index))) { am = x; break; } }
  if (!am) return { ok: false, why: abroad || FOREIGN.test(rest) ? 'foreign' : 'unread' };
  const amount = Number(am[1].replace(/,/g, '')); if (!Number.isFinite(amount)) return { ok: false, why: 'unread' };
  if (amount === 0) return { ok: false, why: 'zero' };
  const after = rest.slice(am.index + am[0].length), pm = after.slice(0, 14).match(/일시불|(\d{1,2})\s?개월|할부/), plan = pm ? (pm[1] ? `${Number(pm[1])}개월` : pm[0]) : '';
  // 날짜와 시각: 월/일 시:분. 해는 받은 때의 해이고, 받은 때보다 이틀 넘게 앞서면 지난해로 본다(12월 31일 결제 문자가 1월 1일에 온 때)
  const now = localOf(at, tz), dm = after.match(/(\d{1,2})\/(\d{1,2})(?:\s?(\d{1,2}):(\d{2}))?/);
  let date = now.date, time = now.time, tail = after;
  if (dm) {
    const mo = Number(dm[1]), dd = Number(dm[2]); let y = now.y;
    if (mo >= 1 && mo <= 12 && dd >= 1 && dd <= 31) {
      if (Date.UTC(y, mo - 1, dd) - Date.UTC(now.y, now.m - 1, now.d) > 2 * 86400000) y--;
      if (realDay(y, mo, dd)) { date = `${y}-${p2(mo)}-${p2(dd)}`; time = dm[3] != null && Number(dm[3]) < 24 && Number(dm[4]) < 60 ? `${p2(Number(dm[3]))}:${dm[4]}` : ''; }
    }
    tail = after.slice(dm.index! + dm[0].length);
  }
  // 가맹점: 날짜와 시각 뒤부터 누적 금액 앞까지. 날짜가 없는 문자는 이름과 금액 사이의 말
  const cut = (s: string) => { const i = s.search(TAIL); return (i < 0 ? s : s.slice(0, i)).replace(/정상\s?(승인|취소)\s*$/, '').replace(/\s+/g, ' ').replace(/^[\s)\]]+|[\s(_\-[]+$/g, '').trim(); };
  let title = cut(tail);
  if (!title && !dm) { const before = rest.slice(0, am.index), nm = before.match(/\S*\*\S*(?:\s?님)?\s+(.+)$/); if (nm) title = cut(nm[1]); }
  return { ok: true, kind, amount, title: title.slice(0, 80), date, time, plan };
}
