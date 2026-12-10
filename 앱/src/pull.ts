// 끌어오기(2026-12-01): 이 맥의 문자 보관함과 메모 보관함에서 다리가 읽어 온 것을 어떤 기록으로 만들지 정하는 계산.
// 읽는 일과 해석은 cardsms.ts(카드 승인 문자)와 notesdb.ts(메모 앱)에 있고, 여기서는 이미 있는 기록과 견주어 넣을 것과 건너뛸 것을 고른다.
// 서버(worker.ts의 /api/pull/sms, /api/pull/notes)가 쓰고, 샘플 판은 지어낸 문자와 메모로 같은 계산을 돌려 보여 준다. logic.test.ts로 시험한다.
// 문자와 메모의 내용은 클로드에게 보내지 않는다. 모두 규칙으로만 한다.
import { CATQ, NOB, Rec } from './model';
import { CardSms, parseCardSms, RawSms, sameNum } from './cardsms';
import { RawNote } from './notesdb';
import { CatRule, catFor, ruleFor, sameShop, shopCats, shopMemo, shopNorm, spendKey } from './cardfile';
import { Draft, SAID_KINDS, shortDraft, shortKey } from './capture';
import { callDraft, looksLikeCall } from './calls';
import { inboxDraft, looksLikeDiary } from './inbox';
import type { SmsSender } from './prefs';

/* ---------- 카드 승인 문자를 가계부 지출로 ----------
   숨은 값: sms(문자의 열쇠. 같은 문자를 두 번 넣지 않는다), smsOf({ n: 보낸 번호, t: 문자에 적힌 가맹점 }. 취소 문자의 원래 지출을 찾을 때 본다. 사용자가 제목을 고쳐도 찾는다), nob(예산에 넣지 않는 번호의 지출),
   smsX(취소 문자의 열쇠. 취소로 지운 원래 지출에 적어 같은 취소 문자를 다시 처리하지 않는다).
   취소 문자: 그 번호의 문자로 만든 지출 가운데 금액과 가맹점이 같고 취소보다 앞선 것을 찾아 지운다(지운 표시를 남긴다. 가계부의 모든 합계에서 빠진다). 못 찾으면 아무것도 만들지 않는다.
   이미 있는 지출: 날짜, 금액, 가맹점이 같은 지출이 있으면 건너뛴다(cardfile.ts의 카드 내역 가져오기와 같은 열쇠. 문자의 가맹점 이름은 뒤가 잘려 오므로 앞부분이 같아도 같다고 본다) */
export const SMS_BACK_MS = 3 * 86400000; // 지난번에 본 문자보다 이만큼 앞에서부터 다시 읽는다(늦게 도착한 문자와 취소 문자의 짝)
export interface SmsAdd { key: string; at: number; title: string; body: string; props: Record<string, any> }
export interface SmsCounts { read: number; added: number; known: number; same: number; canceled: number; pairs: number; missed: number; foreign: number; failed: number; other: number }
export interface SmsPlan { add: SmsAdd[]; del: { id: string; key: string }[]; counts: SmsCounts; sum: number; last: number }
// msgs: 다리가 읽은 문자, money와 gone: 지금 있는 가계부 기록과 지운 가계부 기록, cats: 분류 선택지, senders: 설정의 번호 목록
// sinceMs: 이보다 앞서 받은 문자는 보지 않는다. seen: 지난번까지 본 문자의 마지막 때(건수는 그 뒤에 받은 문자만 센다. 0이면 모두)
export function smsPlan(msgs: RawSms[], money: Rec[], gone: Rec[], cats: string[], senders: SmsSender[], o: { sinceMs: number; seen?: number; tz?: number; rules?: CatRule[] }): SmsPlan {
  const tz = o.tz ?? 540, seen = o.seen || 0, c: SmsCounts = { read: 0, added: 0, known: 0, same: 0, canceled: 0, pairs: 0, missed: 0, foreign: 0, failed: 0, other: 0 };
  const known = new Set<string>(); for (const r of [...money, ...gone]) { if (typeof r.props?.sms === 'string') known.add(r.props.sms); if (typeof r.props?.smsX === 'string') known.add(r.props.smsX); }
  const senderOf = (num: string) => senders.find(s => sameNum(s.num, num));
  type Pay = { m: RawSms; p: Extract<CardSms, { ok: true }>; s: SmsSender };
  const pays: Pay[] = [], del: { id: string; key: string }[] = [], taken = new Set<string>(); let last = seen;
  const live = money.filter(r => !r.deleted && r.props.flow !== '수입');
  for (const m of [...msgs].sort((a, b) => a.at - b.at)) {
    const s = senderOf(m.num); if (!s || m.at < o.sinceMs) continue; // 설정에 없는 번호와 기준일 전의 문자는 보지 않는다
    const fresh = m.at > seen; if (fresh) c.read++; if (m.at > last) last = m.at;
    const p = parseCardSms(m.text, m.at, tz);
    if (!p.ok) { if (fresh) { if (p.why === 'foreign') c.foreign++; else if (p.why === 'unread') c.failed++; else c.other++; } continue; }
    if (known.has(m.key)) { if (fresh) c.known++; continue; }
    if (p.kind === 'pay') { pays.push({ m, p, s }); continue; }
    // 취소: 먼저 이번에 함께 읽은 승인 문자에서, 없으면 문자로 만든 지출에서 원래 결제를 찾는다(같은 번호, 같은 금액, 같은 가맹점, 취소보다 앞선 것 가운데 가장 가까운 것)
    const i = pays.map((x, k) => ({ x, k })).filter(({ x }) => sameNum(x.m.num, m.num) && x.p.amount === p.amount && shopNorm(x.p.title) === shopNorm(p.title) && x.m.at <= m.at).pop()?.k;
    if (i != null) { pays.splice(i, 1); if (fresh) c.pairs++; continue; }
    const orig = live.filter(r => typeof r.props.sms === 'string' && !taken.has(r.id) && sameNum(String(r.props.smsOf?.n || ''), m.num) && Math.round(Number(r.props.amount)) === p.amount && shopNorm(String(r.props.smsOf?.t ?? r.title)) === shopNorm(p.title) && String(r.props.date || '') <= p.date)
      .sort((a, b) => String(a.props.date).localeCompare(String(b.props.date)) || a.createdAt - b.createdAt).pop();
    if (orig) { taken.add(orig.id); del.push({ id: orig.id, key: m.key }); c.canceled++; } else if (fresh) c.missed++;
  }
  // 이미 있는 지출: 문자로 만든 것이 아닌 지출과 날짜, 금액, 가맹점이 같으면 건너뛴다. 같은 것이 둘이면 둘까지(있는 수만큼만 뺀다)
  const pool = live.filter(r => typeof r.props.sms !== 'string' && typeof r.props.date === 'string' && Number(r.props.amount)), used = new Set<string>(), lastCat = shopCats(money), memo = shopMemo(money), add: SmsAdd[] = []; let sum = 0;
  for (const { m, p, s } of pays) {
    const title = p.title || '카드 결제', k = spendKey(p.date, p.amount, title);
    const hit = pool.find(r => !used.has(r.id) && spendKey(r.props.date, Number(r.props.amount), r.title) === k) || pool.find(r => !used.has(r.id) && r.props.date === p.date && Math.round(Number(r.props.amount)) === p.amount && sameShop(r.title, title));
    if (hit) { used.add(hit.id); if (m.at > seen) c.same++; continue; }
    // 같은 가맹점의 지출을 전에 고쳐 두었으면 그 분류, 태그, 제목을 따른다(cardfile.ts의 shopMemo)
    const from = [s.name || '카드', p.time, p.plan].filter(Boolean).join(', '), was = memo.get(shopNorm(title)), ru = ruleFor(title, o.rules), cf = ru ? { cat: ru.cat, from: 'rule' as const } : was?.cat ? { cat: was.cat, from: 'same' as const } : catFor(title, lastCat, cats);
    add.push({ key: m.key, at: m.at, title: was?.title || title, body: `카드 문자에서 가져옴(${from})`, props: { amount: p.amount, flow: '지출', cat: cf.cat, pay: '카드', date: p.date, tags: ru?.tags?.length ? [...ru.tags] : was ? [...was.tags] : [], sms: m.key, smsOf: { n: s.num, t: p.title }, ...(cf.from === 'guess' ? { [CATQ]: cf.cat } : {}), ...(s.budget ? {} : { [NOB]: true }) } });
    sum += p.amount;
  }
  c.added = add.length;
  return { add, del, counts: c, sum, last };
}
// 가져온 결과를 한 문장으로(알림과 가계부 화면의 한 줄). 숫자가 0인 것은 적지 않는다
export function smsReport(c: Partial<SmsCounts>): string {
  const n = (k: keyof SmsCounts) => Number(c[k]) || 0, parts = [
    n('added') ? `지출 ${n('added')}건 추가` : '', n('canceled') ? `취소 ${n('canceled')}건 반영(지출 삭제)` : '', n('pairs') ? `승인과 취소가 함께 온 ${n('pairs')}건 제외` : '', n('same') ? `이미 있는 지출 ${n('same')}건 건너뜀` : '',
    n('foreign') ? `해외 통화 결제 ${n('foreign')}건 건너뜀` : '', n('missed') ? `원래 지출을 찾지 못한 취소 ${n('missed')}건` : '', n('failed') ? `읽지 못한 문자 ${n('failed')}건` : ''].filter(Boolean);
  return parts.length ? parts.join(', ') : '새로 가져올 카드 문자가 없습니다';
}

/* ---------- 메모 앱의 메모를 기록으로 ----------
   한 줄 메모는 아이폰 단축어의 한 줄과 같은 해석(capture.ts의 shortDraft)으로 넣는다.
   여러 줄 메모는 둘로 나눈다. 모든 줄이 금액이나 종류 앞말(할 일:, 메모:, 약속: 따위)이나 주소로 종류가 분명하면 줄마다 한 건으로 넣고,
   한 줄이라도 그렇지 않으면 글 하나로 넣는다(첫 줄이 제목, 나머지가 본문. 첫 줄이 메모:, 할 일:, 회의:, 약속:으로 시작하면 그 종류, 일기처럼 보이면 일기, 아니면 수신함).
   글 하나로 넣을 때 금액이 든 첫 줄을 가계부로 보내지 않는 것은, 아래 줄의 다른 금액이 본문에 묻혀 가계부가 틀리는 일을 막으려는 것이다.
   숨은 값: anote(메모의 id), aline(줄의 열쇠. 글 하나로 넣은 메모는 '*'), amore(이미 있는 기록을 고친 때의 [메모 id, 줄의 열쇠] 목록).
   고쳐진 메모: 줄마다 넣은 메모는 새로 생긴 줄만 가져온다(고친 줄은 새 줄로 본다). 글 하나로 넣은 메모는 다시 가져오지 않는다.
   쓰는 중인 메모를 반쯤 가져가지 않게, 자동으로 끌어올 때는 마지막으로 고친 지 NOTE_QUIET_MS가 지난 메모만 본다 */
export const NOTE_QUIET_MS = 5 * 60 * 1000;
export const NOTE_ADD_MAX = 200; // 한 번에 만드는 기록 수
export const NOTE_LINE_MAX = 200; // 한 줄 입력처럼 읽는 줄의 길이. 이보다 긴 줄이 있으면 글 하나로 넣는다(제목이 한없이 길어지지 않게)
const DOC = '*';
export const lineKey = (line: string): string => shortKey({ text: line, url: '', title: '' });
const dayOf = (at: number, tz: number): string => new Date(at + tz * 60000).toISOString().slice(0, 10);
export interface NoteAdd { note: string; line: string; draft: Draft }
export interface NoteCounts { notes: number; added: number; known: number; waiting: number; kinds: Record<string, number> }
export interface NotePlan { add: NoteAdd[]; counts: NoteCounts }
type DraftOpts = { inbox?: boolean; work?: boolean; projects?: string[]; holidays?: Set<string> };
// 메모마다 이미 가져온 줄의 열쇠와 개수(지운 기록도 센다: 지운 것을 다시 넣지 않는다)
export function noteMemory(recs: Rec[]): Map<string, Map<string, number>> {
  const mem = new Map<string, Map<string, number>>(), put = (id: unknown, line: unknown) => { if (typeof id !== 'string' || typeof line !== 'string') return; const m = mem.get(id) || new Map<string, number>(); m.set(line, (m.get(line) || 0) + 1); mem.set(id, m); };
  for (const r of recs) { if (r.props?.anote) put(r.props.anote, r.props.aline); for (const x of Array.isArray(r.props?.amore) ? r.props.amore : []) if (Array.isArray(x)) put(x[0], x[1]); }
  return mem;
}
const clear = (d: Draft): boolean => SAID_KINDS.includes(d.kind) || d.kind === 'clip';
// 글 하나로: 첫 줄이 제목, 나머지가 본문
function docDraft(lines: string[], text: string, recs: Rec[], day: string, o: DraftOpts): Draft {
  const first = shortDraft({ text: lines[0], url: '', title: '' }, recs, day, o), rest = lines.slice(1).join('\n');
  if (lines[0].length <= NOTE_LINE_MAX && ['note', 'todo', 'meeting', 'event', 'chore', 'wtask'].includes(first.kind) && !first.existing) return { ...first, body: [first.body.trim(), rest].filter(Boolean).join('\n\n'), note: '여러 줄 메모를 글 하나로 저장합니다' };
  if (looksLikeDiary(text)) return { kind: 'diary', title: lines[0].split(/[,.]/)[0].slice(0, 24), body: text, props: { date: day, tags: [] }, note: '일기로 저장합니다' };
  // 제목은 첫 줄. 첫 줄이 길면 앞의 마디만 제목으로 하고 본문에 전체를 둔다
  const title = lines[0].length <= 60 ? lines[0] : inboxDraft(lines[0], day).title, body = title === lines[0] ? rest : text;
  if (o.inbox === false) return { kind: 'note', title, body, props: { stage: '임시', date: day, tags: [] }, note: '임시 메모로 저장합니다' };
  return { kind: 'inbox', title, body, props: { date: day, tags: [] }, note: '종류를 알 수 없어 수신함에 저장합니다' };
}
// notes: 다리가 읽은 메모, recs와 gone: 지금 있는 기록과 지운 기록. now와 quiet: 자동으로 끌어올 때 쓰는 중인 메모를 미루는 기준(quiet가 0이면 모두)
export function notePlan(notes: RawNote[], recs: Rec[], gone: Rec[], o: DraftOpts & { now: number; quiet?: number; tz?: number }): NotePlan {
  const tz = o.tz ?? 540, mem = noteMemory([...recs, ...gone]), add: NoteAdd[] = [], c: NoteCounts = { notes: notes.length, added: 0, known: 0, waiting: 0, kinds: {} };
  for (const n of [...notes].sort((a, b) => a.mod - b.mod)) {
    if (add.length >= NOTE_ADD_MAX) break;
    const lines = n.text.split('\n').map(l => l.trim()).filter(Boolean); if (!lines.length) continue;
    const have = mem.get(n.id), day = dayOf(n.mod, tz), before = add.length;
    if (o.quiet && o.now - n.mod < o.quiet) { c.waiting++; continue; }
    // 통화 요약(에이닷에서 공유한 글): 줄마다 나누지 않고 글 하나를 회의록으로 넣는다
    if (looksLikeCall(n.text)) { if (have) c.known++; else add.push({ note: n.id, line: DOC, draft: callDraft(n.text, day) }); continue; }
    const drafts = lines.map(l => shortDraft({ text: l, url: '', title: '' }, recs, day, o));
    if (lines.every(l => l.length <= NOTE_LINE_MAX) && (lines.length === 1 || drafts.every(clear))) {
      if (have?.has(DOC)) { c.known++; continue; }
      const left = new Map(have || []);
      lines.forEach((l, i) => { const k = lineKey(l), x = left.get(k) || 0; if (x > 0) { left.set(k, x - 1); return; } if (add.length < NOTE_ADD_MAX) add.push({ note: n.id, line: k, draft: drafts[i] }); });
    } else if (!have) add.push({ note: n.id, line: DOC, draft: docDraft(lines, lines.join('\n'), recs, day, o) });
    if (add.length === before) c.known++;
  }
  for (const a of add) c.kinds[a.draft.kind] = (c.kinds[a.draft.kind] || 0) + 1;
  c.added = add.length;
  return { add, counts: c };
}
// 가져온 결과를 한 문장으로. names: 종류 id마다의 이름
export function noteReport(c: Partial<NoteCounts>, names: (id: string) => string): string {
  const kinds = Object.entries(c.kinds || {}).filter(([, n]) => n > 0).map(([k, n]) => `${names(k)} ${n}건`).join(', '), added = Number(c.added) || 0, waiting = Number(c.waiting) || 0;
  if (!added) return waiting ? `방금 수정한 메모 ${waiting}건은 다음에 가져옵니다` : '새로 가져올 메모가 없습니다';
  return `메모 앱에서 ${added}건을 가져왔습니다(${kinds})${waiting ? `. 방금 수정한 메모 ${waiting}건은 다음에 가져옵니다` : ''}`;
}

/* ---------- 끌어오기의 상태 ----------
   서버가 가져올 때마다 적는 문서(docs의 pull, id는 sms와 notes). 기기는 동기화로 받아 가계부 화면과 설정에 보인다. 문자와 메모의 내용은 들어 있지 않다.
   at: 마지막으로 확인한 때, ok와 text: 그때의 결과 한 문장(실패면 까닭), last: 마지막으로 기록이 달라진 때와 건수, total: 지금까지 넣은 건수 */
export interface PullState { id: 'sms' | 'notes'; at: number; ok: boolean; text: string; last: { at: number; n: number; text: string } | null; total: number; updatedAt: number }
export function pullStateOf(d: unknown): PullState | null {
  const x = d as any; if (!x || (x.id !== 'sms' && x.id !== 'notes') || !Number.isFinite(Number(x.at))) return null;
  const l = x.last && Number.isFinite(Number(x.last.at)) ? { at: Number(x.last.at), n: Math.max(0, Math.round(Number(x.last.n) || 0)), text: String(x.last.text || '').slice(0, 300) } : null;
  return { id: x.id, at: Number(x.at), ok: x.ok === true, text: String(x.text || '').slice(0, 300), last: l, total: Math.max(0, Math.round(Number(x.total) || 0)), updatedAt: Number(x.updatedAt) || Number(x.at) };
}
// 때를 화면에 적는 말: 오늘이면 「오늘 14:20」, 아니면 「12월 1일 14:20」. tz는 UTC보다 앞선 분
export function pullWhen(at: number, now: number, tz = 540): string {
  const d = new Date(at + tz * 60000), t = new Date(now + tz * 60000), hm = d.toISOString().slice(11, 16);
  return d.toISOString().slice(0, 10) === t.toISOString().slice(0, 10) ? `오늘 ${hm}` : `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${hm}`;
}
