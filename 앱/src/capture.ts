// 빠른 입력 해석. 지금은 규칙으로 알아듣고, 클로드를 붙이면 이 자리를 클로드가 맡는다.
import { callDraft, looksLikeCall } from './calls';
import { Kind, Prop, PropType, Rec, WORKS, josa } from './model';
import { foodProps, parseAmount, parseIngredients } from './cook';
import { inboxDraft, looksLikeDiary } from './inbox';
import { WAIT } from './workday';
import { tiroUrlIn } from './transcript';
import { clipType } from './knowledge';
import { parseRepeat } from './repeat';
import { fmt, wday } from './model';
import { eventDraft } from './event';

const NUM: Record<string, number> = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5 };
export const norm = (s: string): string => String(s).replace(/[\s:：·,.\-]/g, '').toLowerCase();
export interface Draft { kind: string; title: string; body: string; props: Record<string, any>; existing?: Rec; note: string }

// inbox: 종류를 확신하지 못한 글을 수신함에 넣을지. 수신함을 메뉴에서 꺼 두었으면 예전처럼 일기로 넣는다
// work: 업무 공간이 있어 "회신 대기:"를 업무로 받을지, projects: 업무 공간의 프로젝트 제목(쉼표 뒤의 말이 프로젝트 이름이면 프로젝트 칸에 넣는다)
// holidays: 반복 할 일의 평일과 휴일 미루기에 쓰는 휴일
export function parseCapture(raw: string, recs: Rec[], today: string, o: { inbox?: boolean; work?: boolean; projects?: string[]; holidays?: Set<string> } = {}): Draft | null {
  let t = raw.trim(); if (!t) return null;
  // 통화(2026-12-10): "통화: 김가나, 견적서 수정본을 금요일까지 받기로 함"이나 에이닷에서 공유한 통화 요약 글은 회의록에 통화 기록으로 넣는다(calls.ts)
  if (looksLikeCall(raw)) return callDraft(raw, today);
  // "회신 대기: 감사 자료 요청, A회계법인": 회신을 기다리는 업무. 쉼표 뒤의 말은 기다리는 상대이고, 프로젝트 이름과 같으면 프로젝트로 넣는다. 요청한 날은 오늘이다
  const wm = o.work ? t.match(/^회신\s*대기\s*[:：]\s*/) : null;
  if (wm) {
    const parts = t.slice(wm[0].length).split(/\s*,\s*/).map(x => x.trim()).filter(Boolean), title = parts[0] || ''; if (!title) return null;
    let proj: string | null = null, who: string | null = null;
    for (const x of parts.slice(1)) { const pj = (o.projects || []).find(p => norm(p) === norm(x)); if (pj && !proj) proj = pj; else if (!who) who = x.slice(0, 40); }
    return { kind: 'wtask', title, body: '', props: { imp: false, urg: false, status: WAIT, proj, who: '외부', waitWho: who, asked: today, date: null, tags: [] }, note: `회신 대기로 업무에 추가합니다${who ? `. 기다리는 상대: ${who}` : ''}${proj ? `, 프로젝트: ${proj}` : ''}. 요청한 날은 오늘입니다` };
  }
  // 일정: "약속: 금요일 7시 지호와 저녁", "일정: 12월 5일 14시 치과", "미팅: 내일 오후 3시 A회계법인". 날짜와 시간은 event.ts의 parseWhen이 읽는다(못 읽으면 오늘, 시간 없음).
  // "미팅:"은 날짜나 시간이 있을 때만 일정이고, 없으면 예전처럼 회의록이다
  const em = t.match(/^(약속|일정|미팅)\s*[:：]\s*/);
  if (em) { const e = eventDraft(t.slice(em[0].length).trim(), today); if (em[1] !== '미팅' || e.when.from != null || e.when.dateFound) return { kind: 'event', title: e.title, body: '', props: e.props, note: e.note }; }
  let rating: number | null = null, kind = 'diary', status: string | null = null, m: RegExpMatchArray | null, forced: string | null = null;
  const cut = (re: RegExp) => { const x = t.match(re); if (x) t = t.replace(x[0], ' '); return x; };
  // 금액이 있으면 가계부로 본다: 9000원, 4,500원, 3만원, 1만 2천원
  let amount: number | null = null;
  if ((m = cut(/(\d+)\s*만\s*(\d+)\s*천\s*원/))) amount = +m[1] * 10000 + +m[2] * 1000;
  else if ((m = cut(/(\d[\d,]*(?:\.\d+)?)\s*(만\s*원|천\s*원|원)/))) amount = Math.round(parseFloat(m[1].replace(/,/g, '')) * (m[2].startsWith('만') ? 10000 : m[2].startsWith('천') ? 1000 : 1));
  if (amount != null) {
    const income = !!cut(/수입|입금|환급/) || /월급|급여|상여|용돈 받/.test(t);
    const pay = cut(/현금/) ? '현금' : cut(/이체|송금/) ? '이체' : (cut(/카드/), '카드');
    const title = t.replace(/\s+/g, ' ').trim().replace(/[,.]$/, '').trim() || (income ? '수입' : '지출');
    const cat = income ? (/월급|급여|상여/.test(title) ? '월급' : '그 밖의 수입') : guessCat(title);
    return { kind: 'money', title, body: '', props: { amount, flow: income ? '수입' : '지출', cat, pay: income ? '이체' : pay, date: today, tags: [] }, note: `가계부에 ${income ? '수입' : '지출'} ${amount.toLocaleString('ko-KR')}원을 ${josa(cat, '으로')} 분류해 기록합니다` };
  }
  // 반복 할 일: "매주 월요일 주간 보고", "할 일: 매월 25일 카드값 확인", "평일 아침 스트레칭". 첫 기한은 오늘부터의 첫 반복 날짜다(repeat.ts)
  { const body = t.replace(/^(해야\s*)?할\s*일\s*[:：]\s*/, ''), rp = !looksLikeDiary(t) ? parseRepeat(body, today, o.holidays) : null;
    if (rp) { const title = rp.title.replace(/([,\s]*(긴급|급함|급해|중요))+\s*$/, '').trim() || rp.title;
      return { kind: 'todo', title, body: '', props: { imp: /중요/.test(raw), urg: /긴급|급함|급해/.test(raw), status: '할 일', date: rp.date, tags: [], ...rp.props }, note: `반복 할 일로 추가합니다. ${rp.label}, 첫 기한은 ${fmt(rp.date)} ${wday(rp.date)}요일입니다. 완료하면 다음 할 일이 추가됩니다` }; } }
  if ((m = cut(/별\s*(다섯|넷|네|셋|세|둘|두|하나|한|[1-5])\s*개?\s*(반)?/))) rating = (NUM[m[1]] || +m[1]) + (m[2] ? 0.5 : 0);
  else if ((m = cut(/([0-5](?:\.5)?)\s*점/))) rating = +m[1];
  if (rating != null) rating = Math.min(5, rating);
  if (cut(/^(회의|미팅)\s*[:：]?\s*/)) kind = 'meeting';
  else if (cut(/^메모\s*[:：]?\s*/)) kind = 'note';
  else if (cut(/^(해야\s*)?할\s*일\s*[:：]?\s*/)) kind = 'todo';
  else if (cut(/^집안일\s*[:：]?\s*/)) kind = 'chore';
  else if (cut(/^(장보기|살\s*것)\s*[:：]\s*/)) kind = 'shop';
  else if (cut(/^재료\s*[:：]\s*/)) kind = 'food';
  else if (cut(/^레시피\s*[:：]\s*/)) kind = 'recipe';
  else if (cut(/^(책|도서)\s*[:：]\s*/)) forced = 'book';
  else if (cut(/^영화\s*[:：]\s*/)) forced = 'movie';
  else if (cut(/^(음악|노래|앨범|음반)\s*[:：]\s*/)) forced = 'music';
  else if (/^https?:\/\//.test(t)) kind = 'clip';
  else if (cut(/보기\s*시작(했다|함)?|보는\s*중|보고\s*있(다|음)?/)) { kind = 'movie'; status = '진행 중'; }
  else if (cut(/볼\s*영화|보고\s*싶다/)) { kind = 'movie'; status = '예정'; }
  else if (cut(/(다시\s*)?(봤다|봤음|봤어|봄(?=\s|$))/)) { kind = 'movie'; status = '완료'; }
  else if (cut(/읽기\s*시작(했다|함)?|읽는\s*중|읽고\s*있(다|음)?/)) { kind = 'book'; status = '진행 중'; }
  else if (cut(/읽을\s*책|읽고\s*싶다/)) { kind = 'book'; status = '예정'; }
  else if (cut(/(다\s*)?(읽었다|읽었음|읽음|완독)/)) { kind = 'book'; status = '완료'; }
  else if (cut(/듣기\s*시작(했다|함)?|듣는\s*중|듣고\s*있(다|음)?/)) { kind = 'music'; status = '진행 중'; }
  else if (cut(/들었다|들었음|들음/)) { kind = 'music'; status = '완료'; }
  // "책: 제목 읽기 시작"처럼 종류를 앞에 적은 경우. 상태를 나타내는 말이 있으면 떼어 내고 상태로 쓴다
  if (forced) { kind = forced; status = cut(/(읽기|보기|듣기)?\s*시작(했다|했음|함)?\s*$|(읽|보|듣)는\s*중|(읽|보|듣)고\s*있(다|음)?/) ? '진행 중' : cut(/(다\s*)?(읽었다|읽었음|읽음|완독|봤다|봤음|들었다|들었음|들음)|완료\s*$/) ? '완료' : cut(/(읽을|볼|들을)\s*예정|(읽|보|듣)고\s*싶(다|음)?|예정\s*$/) ? '예정' : null; }
  let title = t.replace(/\s+/g, ' ').trim().replace(/[을를]$/, '').replace(/[,.]$/, '').trim();
  const flags = { imp: /중요/.test(raw), urg: /긴급|급함|급해/.test(raw) };
  if (kind === 'todo') title = title.replace(/([,\s]*(긴급|급함|급해|중요))+\s*$/, '').trim();
  const k = norm(title);
  const existing = k ? recs.find(r => WORKS.includes(r.kind) && norm(r.title) === k) : undefined;
  if (kind === 'diary' && existing) kind = existing.kind;
  if (kind === 'diary' && rating != null) kind = 'movie';
  const text = raw.trim();
  // 일기처럼 보이는 글만 일기로 넣고, 어느 종류인지 알 수 없는 글은 수신함에 넣는다(판단 기준은 inbox.ts의 looksLikeDiary)
  if (kind === 'diary' && (o.inbox === false || looksLikeDiary(text))) return { kind, title: text.split(/[,.]/)[0].slice(0, 24), body: text, props: { date: today, tags: [] }, note: '오늘 날짜로 일기를 씁니다' };
  if (kind === 'diary') return { kind: 'inbox', ...inboxDraft(text, today), note: '종류를 알 수 없어 수신함에 넣습니다. 수신함에서 일기, 할 일, 메모로 옮길 수 있습니다' };
  // "회의: tiro 공유 링크": 회의록을 만들고 링크에서 녹취를 가져온다(가져오기는 화면이 서버에 요청한다)
  if (kind === 'meeting') { const link = tiroUrlIn(title); if (link) return { kind, title: 'tiro 회의록', body: '', props: { date: today, people: [], tags: [], link }, note: '회의록을 만들고 링크에서 녹취를 가져와 정리합니다' }; }
  if (kind === 'meeting') { const parts = title.split(/\s*,\s*/); const dec = parts.slice(1).map(x => x.replace(/^결정\s*[:：]?\s*/, '')).filter(Boolean);
    return { kind, title: parts[0] || '새 회의', body: dec.length ? '## 결정\n' + dec.map(d => `- ${d}`).join('\n') + '\n\n## 할 일\n\n## 메모\n' : '## 결정\n\n## 할 일\n\n## 메모\n', props: { date: today, people: [], tags: [] }, note: dec.length ? `결정 ${dec.length}건을 하나씩 적습니다` : '쉼표로 구분해 적으면 각각의 결정으로 나눕니다' }; }
  // 링크: 스크랩으로 넣고, 주소로 유형을 짐작할 수 있으면 함께 적는다(유튜브는 영상, arxiv는 논문 따위. knowledge.ts의 clipType)
  if (kind === 'clip') { const host = title.replace(/^https?:\/\/(www\.)?/, '').split('/')[0], type = clipType(title); return { kind, title: host + (type === '영상' ? '에서 가져온 영상' : '에서 가져온 글'), body: text, props: { src: title, ...(type ? { type } : {}), date: today, tags: [] }, note: `${type ? `유형을 ${josa(type, '으로')} 짐작했습니다. ` : ''}주소만 저장합니다. 본문 가져오기와 요약은 클로드를 연결한 뒤에 사용할 수 있습니다` }; }
  if (!title) return null;
  if (kind === 'note') return { kind, title, body: '', props: { stage: '임시', date: today, tags: [] }, note: '임시 메모로 저장합니다' };
  // 요리: 장보기와 재료는 "두부 2모"처럼 이름과 수량을 함께 적는다
  if (kind === 'shop' || kind === 'food') { const [i] = parseIngredients(title); if (!i) return null; const a = parseAmount(i.amount);
    return kind === 'shop' ? { kind, title: i.name, body: '', props: { qty: i.amount || null, done: false, src: null, date: today }, note: '장보기에 추가합니다' }
      : { kind, title: i.name, body: '', props: foodProps(i.name, { qty: a ? a.n : null, unit: a ? a.unit || null : null }, today), note: '재료에 추가합니다. 유통기한은 평균 보관일로 계산한 추정이고, 재료를 열어 고칠 수 있습니다' }; }
  if (kind === 'recipe') return { kind, title, body: '', props: { ing: null, src: null, min: null, serves: null, rating: null, date: null, tags: [] }, note: '레시피에 추가합니다. 재료와 조리 순서는 레시피를 열어 입력합니다' };
  { const tm = raw.match(/^(.{1,20}?)\s*(으로|로|에)?\s*여행/); if (tm && !/^(할 일|메모|회의|집안일)/.test(raw)) { const place = tm[1].replace(/^(지난주|이번 주|주말에|어제|오늘)\s*/, '').trim(); return { kind: 'trip', title: `${place} 여행`, body: raw.trim(), props: { place, country: null, date: today, end: null, people: [], rating: null, amount: null, tags: [] }, note: '여행에 추가합니다. 날짜와 동행은 여행을 열어 적습니다' }; } }
  if (kind === 'todo') return { kind, title, body: '', props: { imp: flags.imp, urg: flags.urg, status: '할 일', date: null, tags: [] }, note: '할 일에 추가합니다. 중요, 긴급이라고 적으면 매트릭스 위치가 정해집니다' };
  if (kind === 'chore') return { kind, title, body: '', props: { freq: '매주', rest: false, date: today, prio: '보통', loc: '기타' }, note: '매주 하는 집안일로 추가합니다. 주기와 위치는 집안일을 열어 바꿉니다' };
  // 영화, 책, 음악
  if (!status) status = rating != null ? '완료' : '예정';
  if (existing) { const props: Record<string, any> = { status }; if (rating != null) props.rating = rating; if (status === '완료' && !existing.props.date) props.date = today;
    return { kind: existing.kind, title: existing.title, body: '', props, existing, note: '이미 있는 기록을 고칩니다' }; }
  return { kind, title, body: '', props: { by: '', year: null, rating, status, date: status === '완료' ? today : null, tags: [] }, note: '만든 사람과 연도는 기록을 열어 적습니다. 클로드를 연결하면 자동으로 입력됩니다' };
}

/* ---------- 아이폰 단축어로 받은 한 줄(server/worker.ts의 /api/capture) ----------
   받는 것은 글(text)과 선택으로 주소(url), 제목(title)뿐이다. 서버는 받은 주소를 열어 보지 않고 글자로만 적는다.
   종류 나누기는 빠른 입력과 같은 parseCapture를 쓰고, 알 수 없거나 판단이 애매한 것은 수신함에 넣는다 */
export const SHORT_MAX = { text: 1000, title: 200, url: 2000, body: 16384 };
export const SHORT_DUP_MS = 2 * 60 * 1000; // 같은 내용이 이 시간 안에 다시 오면(단축어를 두 번 누름) 한 번만 넣는다
export interface ShortIn { text: string; url: string; title: string }
const URL_IN = /https?:\/\/[^\s<>"'`]+/i;
// 글 안에 주소가 있어도 그 종류로 두는 것: 금액(가계부)과 앞에 종류를 밝힌 글
export const SAID_KINDS = ['money', 'todo', 'note', 'chore', 'shop', 'food', 'recipe', 'meeting', 'wtask', 'event'];
// 받은 값 검사. 글자만 받고, 길이를 넘으면 거절한다(status는 서버가 돌려줄 응답 번호)
export function shortInput(a: unknown): ShortIn | { error: string; status: number } {
  const o = typeof a === 'string' ? { text: a } : a && typeof a === 'object' && !Array.isArray(a) ? a as Record<string, unknown> : null;
  if (!o) return { error: '보낸 내용을 읽지 못했습니다. 본문을 JSON으로 보내 주세요.', status: 400 };
  const str = (v: unknown) => typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '';
  const text = str(o.text), title = str(o.title).replace(/\s+/g, ' '), url = str(o.url);
  if (text.length > SHORT_MAX.text) return { error: `글이 너무 깁니다. ${SHORT_MAX.text.toLocaleString('ko-KR')}자까지 입력할 수 있습니다.`, status: 413 };
  if (title.length > SHORT_MAX.title) return { error: `제목이 너무 깁니다. ${SHORT_MAX.title}자까지 입력할 수 있습니다.`, status: 413 };
  if (url.length > SHORT_MAX.url) return { error: `주소가 너무 깁니다. ${SHORT_MAX.url.toLocaleString('ko-KR')}자까지 입력할 수 있습니다.`, status: 413 };
  if (url && !/^https?:\/\/[^\s/?#]+[^\s]*$/i.test(url)) return { error: '주소는 http://나 https://로 시작해야 합니다.', status: 400 };
  if (!text && !url) return { error: '보낸 글이 비어 있습니다.', status: 400 };
  return { text: text === url ? '' : text, url, title };
}
// 같은 내용인지 알아보는 열쇠(빈칸과 대소문자는 가리지 않는다). 기록의 숨은 값 cap에 적는다
export function shortKey(i: ShortIn): string {
  const s = i.text.replace(/\s+/g, ' ').trim().toLowerCase() + '\u0001' + i.url + '\u0001' + i.title.toLowerCase();
  let h = 0x811c9dc5; for (let k = 0; k < s.length; k++) { h ^= s.charCodeAt(k); h = Math.imul(h, 0x01000193); }
  return 'c' + (h >>> 0).toString(36) + s.length.toString(36);
}
// 주소는 스크랩으로. 주소는 적기만 하고 유형은 주소의 모양으로만 짐작한다(knowledge.ts의 clipType)
function clipDraft(url: string, title: string, comment: string, today: string): Draft {
  const host = url.replace(/^https?:\/\/(www\.)?/i, '').split(/[/?#]/)[0], type = clipType(url);
  return { kind: 'clip', title: (title || host + (type === '영상' ? '에서 가져온 영상' : '에서 가져온 글')).slice(0, 120), body: comment, props: { src: url, ...(type ? { type } : {}), date: today, tags: [] }, note: '주소를 스크랩에 저장합니다' };
}
export function shortDraft(i: ShortIn, recs: Rec[], today: string, o: { inbox?: boolean; work?: boolean; projects?: string[]; holidays?: Set<string> } = {}): Draft {
  if (looksLikeCall(i.text)) return callDraft(i.text, today); // 공유로 받은 통화 요약은 줄을 그대로 두고 회의록으로
  const text = i.text.replace(/\s*\n\s*/g, ' ').trim();
  // 주소를 따로 보냈으면(사파리의 공유) 스크랩. 함께 보낸 글은 본문에 둔다
  if (i.url) { const rest = text.replace(i.url, ' ').replace(/\s+/g, ' ').trim(); return clipDraft(i.url, i.title || rest, rest, today); }
  const d = parseCapture(text, recs, today, o), m = text.match(URL_IN), inbox = (): Draft => ({ kind: 'inbox', ...inboxDraft(text, today), note: '종류를 알 수 없어 수신함에 저장합니다' });
  // "회의: tiro 링크"는 앱에서는 링크의 녹취를 가져오지만, 서버는 받은 주소를 열지 않으므로 수신함에 둔다
  if (d && d.kind === 'meeting' && d.props.link) return inbox();
  // 글 안에 주소가 있으면 스크랩. 금액이나 "할 일:"처럼 종류를 밝힌 글만 그 종류로 둔다("이 글 읽었다 주소"가 책으로 가지 않게)
  if (m && !(d && SAID_KINDS.includes(d.kind))) { const rest = text.replace(m[0], ' ').replace(/\s+/g, ' ').trim(); return clipDraft(m[0], i.title || rest, rest, today); }
  return d || inbox();
}
// 단축어의 알림에 보일 한 문장. hidden: 메뉴에서 꺼 둔 종류에 넣었을 때
export function shortReply(d: Draft, kindName: string, o: { hidden?: boolean } = {}): string {
  const t = d.title.length > 40 ? d.title.slice(0, 40) + '…' : d.title;
  const s = d.existing ? `${kindName}의 "${t}" 기록을 수정했습니다${d.props.status ? `. 상태: ${d.props.status}` : ''}.`
    : d.kind === 'inbox' ? `수신함에 저장했습니다: ${t}. 결 앱의 수신함에서 종류를 정해 주세요.`
    : d.kind === 'money' ? `가계부에 ${d.props.flow} ${Number(d.props.amount).toLocaleString('ko-KR')}원을 기록했습니다: ${t}, ${d.props.cat}.`
    : d.kind === 'todo' && d.props.rep ? `할 일에 반복 할 일로 등록했습니다: ${t}. 첫 기한은 ${d.props.date}입니다.`
    : `${kindName}에 저장했습니다: ${t}.`;
  return s + (o.hidden ? ` ${josa(kindName, '은')} 메뉴에서 꺼 둔 종류라 메뉴의 "숨긴 종류에 새 기록"과 검색에서 볼 수 있습니다.` : '');
}
// 단축어의 URL 칸에 적을 주소. 이 맥에서 연 주소(127.0.0.1, localhost)는 아이폰에서 닿지 않으므로 local로 알린다
export function captureAddress(origin: string): { url: string; local: boolean } {
  let host = ''; try { host = new URL(origin).hostname; } catch { /* 주소가 아니면 그대로 */ }
  return { url: origin.replace(/\/+$/, '') + '/api/capture', local: !host || host === 'localhost' || host === '[::1]' || host === '::1' || /^127\./.test(host) };
}

const CAT_WORDS: [string, RegExp][] = [['카페', /커피|카페|라떼|아메리카노|디저트|빵/], ['장보기', /장보기|마트|시장|반찬|과일/], ['식비', /점심|저녁|아침|밥|식사|외식|배달|치킨|국밥|김밥|회식|술/], ['교통', /택시|버스|지하철|기차|주유|주차|교통|톨게이트/],
  ['문화', /영화|책|공연|전시|콘서트|티켓|게임/], ['구독', /구독|넷플릭스|유튜브|멜론|스포티파이|아이클라우드|클로드/], ['건강', /병원|약국|약값|진료|헬스|운동|필라테스/], ['주거', /월세|관리비|전기|가스|수도|인터넷|통신/],
  ['쇼핑', /옷|신발|쇼핑|화장품|가방|쿠팡|택배/], ['경조사', /축의|조의|선물|경조/], ['생활', /세제|휴지|생활|세탁|미용실|머리|다이소/]];
export const guessCat = (s: string): string => (CAT_WORDS.find(([, re]) => re.test(s)) || ['기타'])[0];

// 새 종류: "전시 기록 만들어 줘, 장소와 동행과 별점 넣어서"
function ptype(n: string): { type: PropType; key?: string; options?: string[] } {
  if (/별점|평점/.test(n)) return { type: 'rating', key: 'rating' };
  if (/날짜|일자/.test(n)) return { type: 'date', key: 'date' };
  if (/태그/.test(n)) return { type: 'tags', key: 'tags' };
  if (/가격대/.test(n)) return { type: 'select', options: ['저렴', '보통', '비쌈'] };
  if (/상태|단계|진행/.test(n)) return { type: 'select', key: 'status', options: ['예정', '진행 중', '완료'] };
  if (/여부|갈지|했는지|완료/.test(n)) return { type: 'check' };
  if (/가격|금액|비용|시간|거리|쪽수|횟수|무게|점수|개수|연도/.test(n)) return { type: 'number' };
  return { type: 'text' };
}
// 편하게 적은 말에서 속성을 알아듣는다: "어디 갔는지"는 장소, "누구랑"은 동행. 앞에 있는 것이 먼저 맞는다
const PHRASES: [RegExp, Prop][] = [
  [/가격대/, { key: 'range', name: '가격대', type: 'select', options: ['저렴', '보통', '비쌈'] }],
  [/다시\s*(갈|볼|할|올)|재방문|또\s*갈/, { key: 'again', name: '다시 갈지', type: 'check' }],
  [/어디|장소|위치|갔던\s*곳/, { key: 'place', name: '장소', type: 'text' }],
  [/누구|동행|같이\s*간|함께\s*간/, { key: 'people', name: '동행', type: 'tags' }],
  [/별점|평점|어땠|좋았는지|평가|몇\s*점/, { key: 'rating', name: '별점', type: 'rating' }],
  [/얼마|가격|금액|비용|입장료|쓴\s*돈/, { key: 'amount', name: '금액', type: 'number' }],
  [/한\s*줄|감상|느낌|소감|후기/, { key: 'line', name: '한 줄 평', type: 'text' }],
  [/작가|화가|감독|저자|만든\s*사람/, { key: 'by', name: '만든 사람', type: 'text' }],
  [/상태|진행|단계/, { key: 'status', name: '상태', type: 'select', options: ['예정', '진행 중', '완료'] }],
  [/링크|주소|사이트|예매/, { key: 'src', name: '주소', type: 'text' }],
  [/언제|날짜|일자/, { key: 'date', name: '날짜', type: 'date' }],
  [/태그/, { key: 'tags', name: '태그', type: 'tags' }],
];
// 대충 말했을 때 종류 이름을 보고 채워 주는 기본 속성
const T = (names: string): Prop[] => names.split(',').map(n => PHRASES.find(([re]) => re.test(n))?.[1] || { key: 'c' + n, name: n, ...ptype(n) } as Prop);
const TEMPLATES: [RegExp, () => Prop[]][] = [
  [/전시|미술|박물관|갤러리/, () => T('장소,작가,동행,별점,한 줄 평')], [/공연|콘서트|뮤지컬|연극|페스티벌/, () => T('장소,출연,동행,별점,금액')],
  [/맛집|식당|카페|빵집|술집/, () => T('동네,가격대,별점,다시 갈지,동행')], [/여행|나들이|캠핑|등산/, () => T('장소,동행,기간,금액,별점')],
  [/와인|위스키|술|커피|차$/, () => T('종류,산지,가격,별점,한 줄 평')], [/게임/, () => T('플랫폼,상태,별점')], [/드라마|애니|예능|유튜브|팟캐스트/, () => T('만든 사람,상태,별점')],
  [/강의|공부|수업|자격증|스터디/, () => T('과목,상태,시간(분)')], [/물건|소비|구매|위시|쇼핑/, () => T('가격,상태,주소')], [/사람|인맥|연락/, () => T('소속,만난 곳,한 줄 평')],
];
const VAGUE = /그런|알아서|등등|기타|적당히|뭐|같은\s*거|이것저것/;
export function parseKind(raw: string): { name: string; props: Prop[] } | null {
  const t = raw.trim(); if (!t) return null;
  // 이름: "만들어 줘" 같은 부탁 말 앞까지, 없으면 첫 쉼표나 마침표 앞까지
  const ask = t.search(/\s*(을|를)?\s*(좀\s*)?(만들어|추가해|생성해|하나\s*만들)/), cut = ask >= 0 ? ask : (i => i < 0 ? t.length : i)(t.search(/[,，.]/));
  let name = t.slice(0, cut).replace(/\s*(을|를)$/, '').replace(/\s*(기록|목록|노트|일지|리스트)(장)?$/, '').trim();
  if (!name || name.length > 14) name = (t.match(/^[가-힣A-Za-z0-9]{1,10}/) || [''])[0].replace(/(기록|목록|노트|일지)$/, '');
  if (!name) return null;
  const rest = (ask >= 0 ? t.slice(ask).replace(/^\s*(을|를)?\s*(좀\s*)?(만들어\s*주세요|만들어\s*줘|만들어줘|만들어|추가해\s*줘|추가해줘|추가해|생성해\s*줘|생성해|하나\s*만들어\s*줘)/, '') : t.slice(cut)).replace(/^[\s,，.]+/, '');
  const props: Prop[] = [], used = new Set<string>(), put = (p: Prop) => { if (used.has(p.key) || props.some(x => x.name === p.name)) return; used.add(p.key); props.push(p); };
  let explicit = 0;
  for (const tok0 of rest.split(/\s*[,，.]\s*|(?:이랑|랑|하고|와|과)\s+|\s+(?:그리고|및)\s+/)) {
    const tok = tok0.replace(/\s*(을|를|도|까지)?\s*(넣어서|넣어\s*줘|넣어줘|넣고|넣어|포함해서|포함|있으면\s*좋겠어|적게|기록하게)?\s*\.?$/, '').trim(); if (!tok) continue;
    const hit = PHRASES.find(([re]) => re.test(tok));
    if (hit) { put(hit[1]); explicit++; continue; }
    // 짧은 이름꼴만 그대로 속성 이름으로 쓴다. 문장 조각은 버린다
    if (tok.length <= 8 && !VAGUE.test(tok) && !/(지|줘|요|다|거|것|게|서)$/.test(tok) && tok.split(/\s+/).length <= 2) { const y = ptype(tok); put({ key: y.key && !used.has(y.key) ? y.key : 'c' + props.length + Date.now().toString(36).slice(-3), name: tok, type: y.type, ...(y.options ? { options: y.options } : {}) }); explicit++; }
  }
  // 속성을 거의 말하지 않았거나 "그런 것까지"처럼 맡겼으면 종류에 맞는 기본 속성을 채운다
  if (explicit < 2 || VAGUE.test(rest)) for (const p of (TEMPLATES.find(([re]) => re.test(name))?.[1]() || (explicit ? [] : T('별점,한 줄 평')))) put(p);
  if (!used.has('date')) props.push({ key: 'date', name: '날짜', type: 'date' });
  if (!used.has('tags')) props.push({ key: 'tags', name: '태그', type: 'tags' });
  return { name, props };
}
export function kindFromParse(id: string, parsed: { name: string; props: Prop[] }): Kind {
  const hasSelect = parsed.props.some(p => p.type === 'select'), checks = parsed.props.filter(p => p.type === 'check').length;
  const views: Kind['views'] = ['table', 'wall'];
  if (hasSelect) views.push('board'); if (checks >= 2) views.push('quad'); views.push('calendar');
  return { id, name: parsed.name, group: '내 종류', props: parsed.props, cover: 'poster', views, updatedAt: Date.now() };
}
