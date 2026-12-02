// 반복 할 일: 할 일에 반복(매일, 평일, 매주 정한 요일, 매월 정한 날짜, 매년)을 정해 두면 완료할 때 다음 날짜의 할 일이 하나 생긴다.
// 집안일의 advance와 같은 생각이다. 앞으로의 기록을 미리 만들어 두지 않고, 완료하는 순간 다음 하나만 만든다.
// 값: 선택 속성 rep(반복)와 숨은 값 repOn(매주는 요일 번호 목록 0~6, 매월은 날짜 1~31(31은 그달의 말일), 매년은 "MM-DD"), repShift(휴일이면 다음 평일로), repNext(완료해서 만든 다음 할 일의 id).
// 공휴일은 설정의 휴일(store.ts의 holidaySet)을 받는다. 여기에는 계산만 두고 logic.test.ts로 시험한다. 화면과 서버(update_record)가 함께 쓴다.
import { Kind, parseD, Rec, REPEATS } from './model';
import { addDays, isRest } from './chores';

export { REPEATS };
export const WD = '일월화수목금토';
export interface RepRule { rep: string; days: number[]; mday: number; md: string; shift: boolean }
const pad = (n: number) => String(n).padStart(2, '0');

// 기록의 값에서 반복 규칙을 읽는다. 빠진 값은 기준 날짜(기한, 없으면 오늘)에서 채운다
export function repOf(props: Record<string, any>, base: string): RepRule | null {
  const rep = String(props.rep || ''); if (!REPEATS.includes(rep)) return null;
  const d = parseD(base), on = props.repOn;
  const days = rep === '매주' ? [...new Set((Array.isArray(on) ? on : []).map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : [];
  const mday = rep === '매월' && Number.isInteger(Number(on)) && Number(on) >= 1 && Number(on) <= 31 ? Number(on) : d.getDate();
  const md = rep === '매년' && typeof on === 'string' && /^\d{2}-\d{2}$/.test(on) ? on : `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return { rep, days: rep === '매주' && !days.length ? [d.getDay()] : days, mday, md, shift: props.repShift === true && rep !== '평일' && rep !== '매일' };
}
const lastDay = (y: number, m: number) => new Date(y, m, 0).getDate();
// 그날이 규칙의 날인가(휴일 미루기 전)
export function baseOn(r: RepRule, day: string, holidays: Set<string>): boolean {
  const d = parseD(day);
  switch (r.rep) {
    case '매일': return true;
    case '평일': return !isRest(day, holidays);
    case '매주': return r.days.includes(d.getDay());
    case '매월': return d.getDate() === Math.min(r.mday, lastDay(d.getFullYear(), d.getMonth() + 1));
    case '매년': { const [m, dd] = r.md.split('-').map(Number); return d.getMonth() + 1 === m && d.getDate() === Math.min(dd, lastDay(d.getFullYear(), m)); }
  }
  return false;
}
// 휴일이면 다음 평일로 미룬다(주말과 설정의 휴일)
const toWork = (day: string, holidays: Set<string>) => { let d = day; for (let i = 0; i < 31 && isRest(d, holidays); i++) d = addDays(d, 1); return d; };
// after 뒤(같은 날은 빼고)의 첫 반복 날짜. 휴일 미루기를 켰으면 미룬 날짜로 본다(미룬 날이 after 뒤면 그 회차다)
export function nextAfter(r: RepRule, after: string, holidays: Set<string>): string | null {
  let d = r.shift ? addDays(after, -14) : addDays(after, 1);
  for (let i = 0; i < 800; i++, d = addDays(d, 1)) { if (!baseOn(r, d, holidays)) continue; const e = r.shift ? toWork(d, holidays) : d; if (e > after) return e; }
  return null;
}
// from부터(같은 날 포함)의 첫 반복 날짜: 반복을 처음 정할 때와 빠른 입력이 기한으로 쓴다
export const firstFrom = (r: RepRule, from: string, holidays: Set<string>): string | null => nextAfter(r, addDays(from, -1), holidays);

// 화면에 적는 말: "매주 월, 수요일", "매월 25일", "매월 말일", "매년 3월 2일", "평일". 휴일 미루기를 켰으면 뒤에 붙인다
export function repText(props: Record<string, any>, base: string): string {
  const r = repOf(props, base); if (!r) return '';
  const t = r.rep === '매주' ? `매주 ${r.days.map(n => WD[n]).join(', ')}요일` : r.rep === '매월' ? (r.mday >= 31 ? '매월 말일' : `매월 ${r.mday}일`) : r.rep === '매년' ? `매년 ${Number(r.md.slice(0, 2))}월 ${Number(r.md.slice(3))}일` : r.rep;
  return r.shift ? `${t}, 휴일이면 다음 평일` : t;
}
// 반복을 처음 정하거나 바꿀 때 함께 적을 값: 규칙의 빠진 부분을 기준 날짜로 채워 적는다(다음 회차가 미뤄진 날짜를 기준으로 삼지 않게)
export function repPatch(rep: string | null, props: Record<string, any>, base: string): Record<string, any> {
  if (!rep || !REPEATS.includes(rep)) return { rep: null, repOn: null, repShift: null };
  const r = repOf({ ...props, rep, repOn: rep === props.rep ? props.repOn : null }, base)!;
  return { rep, repOn: rep === '매주' ? r.days : rep === '매월' ? r.mday : rep === '매년' ? r.md : null };
}

/* ---------- 완료하면 다음 할 일 ---------- */
const doneOpt = (k: Kind | undefined) => k?.props.find(p => p.key === 'status' && p.type === 'select')?.options?.slice(-1)[0];
const firstOpt = (k: Kind | undefined) => k?.props.find(p => p.key === 'status' && p.type === 'select')?.options?.[0];
// 다음 할 일의 본문: 체크 목록은 모두 체크하지 않은 상태로 되돌린다(매주 보고의 점검표가 다시 빈 칸으로 시작한다)
export const resetChecks = (body: string): string => body.replace(/^([ \t]*[-*+][ \t]+)\[[xX]\]/gm, '$1[ ]');
// 다음 할 일로 가져가지 않는 숨은 값: 완료와 이어진 값, 다른 기록과의 짝(회의록, 원래 기록, 관계 제안)
const DROP = ['repNext', 'meet', 'fromRec', 'sug', 'sugNo', 'auto', 'noAuto', 'pick', 'by', 'gcal', 'swept', 'tagSug', 'tagNo', 'doneAt']; // gcal: 구글 캘린더로 보낸 표시는 다음 할 일에 가져가지 않는다
export interface Follow { add?: { title: string; body: string; props: Record<string, any> }; date?: string; drop?: true }
// 기록 하나가 o에서 n으로 바뀔 때 할 일: 완료로 바뀌었고 아직 다음 할 일이 없으면 만들고(add), 완료를 되돌렸고 다음 할 일을 아직 건드리지 않았으면 지운다(drop).
// next: 이 기록이 전에 만든 다음 할 일(지웠거나 없으면 null). 다음 날짜는 기한과 오늘 중 늦은 날의 뒤에서 찾는다(밀린 일을 늦게 끝내도 지난 날짜로 만들지 않는다)
export function repeatFollow(o: Rec, n: Rec, k: Kind | undefined, today: string, holidays: Set<string>, next: Rec | null): Follow | null {
  if (n.deleted || !k || !n.props.rep) return null;
  const last = doneOpt(k); if (!last) return null;
  const was = o.props.status === last, now = n.props.status === last;
  if (!was && now) {
    if (next) return null;
    const due = typeof o.props.date === 'string' && o.props.date ? o.props.date : today, from = due > today ? due : today;
    const r = repOf(n.props, due); if (!r) return null;
    const date = nextAfter(r, from, holidays); if (!date) return null;
    const props: Record<string, any> = {};
    for (const [key, v] of Object.entries(n.props)) if (!DROP.includes(key)) props[key] = v;
    Object.assign(props, { status: firstOpt(k) || null, date, repOn: r.rep === '매주' ? r.days : r.rep === '매월' ? r.mday : r.rep === '매년' ? r.md : null });
    return { add: { title: n.title, body: resetChecks(n.body), props }, date };
  }
  if (was && !now && next && next.updatedAt === next.createdAt && next.props.status !== last) return { drop: true };
  return null;
}
export const nextNote = (title: string, date: string): string => `${title}: 다음 할 일을 ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일 ${WD[parseD(date).getDay()]}요일로 추가했습니다`;

/* ---------- 빠른 입력: "매주 월요일 주간 보고", "매월 25일 카드값 확인", "평일 아침 스트레칭" ---------- */
const DAYS_RE = '[월화수목금토일](?:요일)?';
export function parseRepeat(text: string, today: string, holidays: Set<string> = new Set()): { title: string; props: Record<string, any>; date: string; label: string } | null {
  const t = text.trim(); let m: RegExpMatchArray | null, props: Record<string, any> | null = null, rest = '';
  const T = parseD(today);
  if ((m = t.match(/^매일\s*,?\s+(.+)$/))) { props = { rep: '매일' }; rest = m[1]; }
  else if ((m = t.match(/^(?:평일마다|매\s*평일|평일)\s*,?\s+(.+)$/))) { props = { rep: '평일' }; rest = m[1]; }
  else if ((m = t.match(new RegExp(`^매주\\s*((?:${DAYS_RE}\\s*(?:,|，|와|과|및|하고)?\\s*)+)\\s*(?:마다)?\\s*,?\\s+(.+)$`)))) { const days = [...new Set([...m[1].replace(/요일/g, '').matchAll(/[월화수목금토일]/g)].map(x => WD.indexOf(x[0])))].sort(); props = { rep: '매주', repOn: days }; rest = m[2]; }
  else if ((m = t.match(/^매주\s*,?\s+(.+)$/))) { props = { rep: '매주', repOn: [T.getDay()] }; rest = m[1]; }
  else if ((m = t.match(/^(?:매월|매달)\s*(\d{1,2})\s*일\s*(?:마다)?\s*,?\s+(.+)$/)) && +m[1] >= 1 && +m[1] <= 31) { props = { rep: '매월', repOn: +m[1] }; rest = m[2]; }
  else if ((m = t.match(/^(?:매월|매달)\s*(?:말일|마지막\s*날)\s*(?:마다)?\s*,?\s+(.+)$/))) { props = { rep: '매월', repOn: 31 }; rest = m[1]; }
  else if ((m = t.match(/^(?:매월|매달)\s*,?\s+(.+)$/))) { props = { rep: '매월', repOn: T.getDate() }; rest = m[1]; }
  else if ((m = t.match(/^(?:매년|매해)\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일\s*,?\s+(.+)$/)) && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= lastDay(2024, +m[1])) { props = { rep: '매년', repOn: `${pad(+m[1])}-${pad(+m[2])}` }; rest = m[3]; }
  else if ((m = t.match(/^(?:매년|매해)\s*,?\s+(.+)$/))) { props = { rep: '매년', repOn: today.slice(5) }; rest = m[1]; }
  if (!props) return null;
  const title = rest.replace(/^(에|마다)\s+/, '').replace(/\s+/g, ' ').trim().replace(/[,.]$/, '').trim(); if (!title) return null;
  const r = repOf(props, today)!, date = firstFrom(r, today, holidays) || today;
  return { title, props, date, label: repText(props, today) };
}
