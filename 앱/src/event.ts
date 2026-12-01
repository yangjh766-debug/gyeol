// 일정 종류(event, 2026-12-01): 약속, 미팅, 예약처럼 정해진 때에 있는 일. 여기에는 계산만 두고 logic.test.ts로 시험한다.
// 빠른 입력의 말(「약속: 금요일 7시 지호와 저녁」)에서 날짜와 시간 읽기(parseWhen, eventDraft), 새 일정의 값(eventProps),
// 구글 캘린더 일정을 내 일정으로 가져올 때의 값과 같은 일정 알아보기(fromGcal, importedOf), 그날의 일정을 일정표의 고정 블록으로(eventSpans), 다가오는 차례(upcoming).
import { Rec } from './model';
import { addDays } from './chores';
import { parseSlot } from './focus';
import { CalEvent, slotText } from './plan';
import { calKey } from './stitch';
import { suggest } from './auto';

export const EVENT = 'event';
const WD = '일월화수목금토';
const pad = (n: number) => String(n).padStart(2, '0');
const dnum = (s: string) => Date.parse(s + 'T00:00:00Z') / 86400000;
const okDay = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();
const mk = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

// 글에서 날짜와 시간을 읽는다. 읽은 말은 글에서 떼어 rest로 돌려준다. 못 읽은 것은 지어내지 않는다(날짜는 오늘, 시간은 없음).
// 날짜: 2026-12-05, 12월 5일, 12/5, 오늘, 내일(낼), 모레, 글피, N일 뒤, (이번 주|다음 주) 금요일, 5일
// 시간: 14:00, 오후 3시, 저녁 7시 30분, 7시 반, 정오, 10시~11시 30분. 오후, 저녁, 밤은 12시간을 더하고, 시간 앞뒤에 오후나 저녁 같은 말이 없고 글 어딘가에 저녁이나 밤이 있으면 저녁으로 본다. 끝이 없으면 한 시간
export interface When { date: string; from: number | null; to: number | null; rest: string; dateFound: boolean }
export function parseWhen(text: string, today: string): When {
  let t = ` ${text} `, date: string | null = null, from: number | null = null, to: number | null = null;
  const take = (re: RegExp): RegExpMatchArray | null => { const m = t.match(re); if (m) t = t.slice(0, m.index!) + ' ' + t.slice(m.index! + m[0].length); return m; };
  const ty = Number(today.slice(0, 4)), tm = Number(today.slice(5, 7)), td = Number(today.slice(8, 10));
  let m: RegExpMatchArray | null;
  if ((m = take(/(\d{4})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})일?/)) && okDay(+m[1], +m[2], +m[3])) date = mk(+m[1], +m[2], +m[3]);
  else if ((m = take(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/)) || (m = take(/(?<![\d:])(\d{1,2})\/(\d{1,2})(?![\d/])/))) {
    const mo = +m[1], d = +m[2]; if (okDay(ty, mo, d)) { let y = ty; if (dnum(mk(ty, mo, d)) < dnum(today) - 60) y++; date = mk(y, mo, d); } // 두 달 넘게 지난 날이면 내년으로
  }
  else if ((m = take(/(오늘|내일|낼|모레|글피)/))) date = addDays(today, { 오늘: 0, 내일: 1, 낼: 1, 모레: 2, 글피: 3 }[m[1]]!);
  else if ((m = take(/(\d{1,2})\s*일\s*(?:뒤|후)/))) date = addDays(today, +m[1]);
  else if ((m = take(/(이번\s*주|다음\s*주|담주|다다음\s*주)?\s*([월화수목금토일])요일/))) {
    const want = WD.indexOf(m[2]), w = new Date(today + 'T00:00:00').getDay(), mon = addDays(today, -((w + 6) % 7)); // 이번 주와 다음 주는 월요일부터 센다
    if (!m[1]) date = addDays(today, (want - w + 7) % 7);
    else { const wk = /다다음/.test(m[1]) ? 2 : /다음|담/.test(m[1]) ? 1 : 0; date = addDays(mon, wk * 7 + (want + 6) % 7); }
  }
  else if ((m = take(/(?<![\d.])(\d{1,2})\s*일(?![가-힣])/)) && +m[1] >= 1 && +m[1] <= 31) { let y = ty, mo = tm; if (+m[1] < td) { mo++; if (mo > 12) { mo = 1; y++; } } if (okDay(y, mo, +m[1])) date = mk(y, mo, +m[1]); }
  // 시간
  const late = /저녁|밤/.test(text);
  const hourOf = (mer: string | undefined, h: number, min: number): number | null => {
    if (h > 24 || min > 59) return null; let x = h;
    if (mer && /오후|저녁|밤/.test(mer) && h < 12) x += 12; else if (mer === '낮' && h <= 6) x += 12; else if (mer && /오전|아침|새벽/.test(mer) && h === 12) x = 0;
    else if (!mer && late && h >= 5 && h < 12) x += 12;
    return x * 60 + min <= 1440 ? x * 60 + min : null;
  };
  const one = '(오전|오후|아침|낮|저녁|밤|새벽)?\\s*(\\d{1,2})(?::(\\d{2})|\\s*시\\s*(?:(\\d{1,2})\\s*분|(반))?)';
  const val = (mm: RegExpMatchArray, i: number) => hourOf(mm[i], +mm[i + 1], mm[i + 2] ? +mm[i + 2] : mm[i + 3] ? +mm[i + 3] : mm[i + 4] ? 30 : 0);
  if ((m = take(new RegExp(one + '\\s*(?:~|-|–|부터)\\s*' + one + '\\s*(?:까지)?')))) { from = val(m, 1); to = val(m, 6); if (from != null && to != null && to <= from && to + 720 <= 1440 && !m[6]) to += 720; }
  else if ((m = take(new RegExp(one)))) { if (m[3] || /시/.test(m[0])) from = val(m, 1); }
  else if (take(/정오/)) from = 720;
  if (from != null && (to == null || to <= from)) to = Math.min(1440, from + 60);
  if (from != null && to != null && to <= from) { from = null; to = null; }
  const rest = t.replace(/\s*(에|쯤|경)\s+(?=\S)/g, ' ').replace(/\s+/g, ' ').replace(/^[\s,]+|[\s,]+$/g, '').replace(/^(에|쯤)\s+/, '').trim();
  return { date: date || today, from, to, rest, dateFound: !!date };
}
// 빠른 입력의 일정: 앞말(약속, 일정, 미팅)을 뗀 글. 날짜와 시간을 읽고, 남은 글이 제목이다. 「~와/과/랑」 앞의 이름은 만난 사람으로(auto.ts의 규칙)
export function eventDraft(text: string, today: string): { title: string; props: Record<string, any>; note: string; when: When } {
  const w = parseWhen(text, today), title = w.rest.slice(0, 120) || '새 일정', people = suggest(w.rest, { tags: [], people: [] }).people.slice(0, 10);
  const d = new Date(w.date + 'T00:00:00'), dt = `${d.getMonth() + 1}월 ${d.getDate()}일 ${WD[d.getDay()]}요일`;
  return { title, props: eventProps({ date: w.date, from: w.from, to: w.to, people }), when: w,
    note: `일정에 추가합니다. ${dt}${w.from != null ? ` ${slotText(w.from, w.to!)}` : ', 시간은 정하지 않았습니다'}${w.dateFound ? '' : '(날짜를 인식하지 못해 오늘로 설정합니다)'}${people.length ? `. 만난 사람: ${people.join(', ')}` : ''}` };
}
// 새 일정의 값: 날짜, 시간(slot, 종일이면 null), 장소, 만난 사람, 태그
export function eventProps(o: { date: string; from?: number | null; to?: number | null; place?: string | null; people?: string[] }): Record<string, any> {
  const slot = o.from != null && o.to != null && o.to > o.from ? slotText(o.from, o.to) : null;
  return { date: o.date, slot, place: o.place?.trim() ? o.place.trim().slice(0, 100) : null, people: [...new Set((o.people || []).map(x => x.trim()).filter(Boolean))].slice(0, 20), tags: [] };
}
// 사람 이름 칸에 적은 글을 이름 목록으로(쉼표나 「와, 과, 랑」으로 나눈다)
export const peopleText = (s: string): string[] => [...new Set(s.split(/\s*(?:,|，|\s와\s|\s과\s|\s랑\s)\s*/).map(x => x.trim()).filter(Boolean))].slice(0, 20);

// 구글 캘린더 일정을 내 일정으로 가져오기: 누를 때만 일정 기록 하나를 만든다. 숨은 값 cal(calKey)로 같은 일정을 두 번 만들지 않는다. 종일 일정은 시간 없이
export const allDayKey = (date: string, title: string): string => `${date} 종일 ${title}`;
export function fromGcal(date: string, e: CalEvent | null, title: string): { title: string; props: Record<string, any> } {
  return { title: (e?.title || title || '일정').slice(0, 120), props: { ...eventProps({ date, from: e ? e.from : null, to: e ? e.to : null, place: e?.place || null, people: e?.people || [] }), cal: e ? calKey(date, e) : allDayKey(date, title) } };
}
export const importedOf = (events: Rec[], key: string): Rec | undefined => events.find(r => !r.deleted && r.props.cal === key);

// 그날의 일정 가운데 시간이 있는 것을 일정표의 고정 블록으로(rid에 기록 id, 블록 id는 'ev:기록 id'). space를 주면 그 공간의 일정만
export function eventSpans(events: Rec[], date: string, space?: 'home' | 'work'): CalEvent[] {
  const out: CalEvent[] = [];
  for (const r of events) { if (r.deleted || r.props.date !== date || (space && (r.space === 'work' ? 'work' : 'home') !== space)) continue; const s = parseSlot(String(r.props.slot || '')); if (s) out.push({ rid: r.id, title: r.title || '일정', from: s.from, to: s.to }); }
  return out.sort((a, b) => a.from - b.from);
}
// 다가오는 차례: 오늘과 앞날의 일정이 먼저(날짜와 시작 시각 순), 지난 일정은 그 뒤에 최근 것부터
export function upcoming(recs: Rec[], today: string): Rec[] {
  const start = (r: Rec) => parseSlot(String(r.props.slot || ''))?.from ?? -1, d = (r: Rec) => String(r.props.date || '');
  const next = recs.filter(r => d(r) >= today).sort((a, b) => d(a).localeCompare(d(b)) || start(a) - start(b)), past = recs.filter(r => d(r) < today).sort((a, b) => d(b).localeCompare(d(a)) || start(b) - start(a));
  return [...next, ...past];
}
