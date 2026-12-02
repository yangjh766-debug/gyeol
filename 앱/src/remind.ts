// 일정을 맥의 미리 알림 앱으로 보내기(2026-12-01 밤, 사용자 요청: 일정이 아이폰의 미리 알림에 뜨게).
// 맥의 미리 알림에 넣으면 iCloud가 아이폰으로 옮긴다. 결 앱에서 미리 알림 쪽으로만 가는 한 방향이다(미리 알림에서 고친 것은 결 앱에 돌아오지 않는다).
// 설정(connect.reminders)을 켰을 때만, 오늘과 앞날의 일정만 보낸다. 제목, 날짜, 시간, 장소만 넘기고 본문과 다른 속성은 넘기지 않는다.
// 다리가 osascript로 미리 알림 앱에 만든다. 값은 스크립트 글에 끼워 넣지 않고 인자로만 넘긴다(제목 안의 글이 명령으로 읽히지 않게).
// 이 앱이 만든 미리 알림(기록의 숨은 값 rem에 적어 둔 id)만 고치고 지운다. 사용자가 만든 미리 알림은 건드리지 않는다.
// 화면, 서버, 다리(node)가 함께 쓰고 다른 파일을 불러오지 않는다. 시험한다.

export const REMIND_LEADS = [0, 10, 30, 60];          // 시작 몇 분 전에 알릴지
export const REMIND_BATCH = 20;                        // 한 번에 보내는 일정 수
export interface RemindSet { on: boolean; list: string; lead: number }
export function remindOf(raw: unknown): RemindSet {
  const r = (raw && typeof raw === 'object' ? raw : {}) as any, lead = Number(r.lead);
  return { on: r.on === true, list: cleanList(r.list), lead: REMIND_LEADS.includes(lead) ? lead : 30 };
}
// 목록 이름: 빈 값이면 미리 알림의 기본 목록. 30자까지, 줄바꿈과 따옴표는 뺀다
export function cleanList(v: unknown): string { return typeof v === 'string' ? v.replace(/[\r\n"\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30) : ''; }

export interface RemindIn { title: string; day: string; from: string; place: string; lead: number; list: string; id: string }
const DAY = /^\d{4}-\d{2}-\d{2}$/, HM = /^([01]\d|2[0-3]):[0-5]\d$/;
// 넘길 값 검사: 제목 1~100자, 날짜 YYYY-MM-DD, 시간은 HH:MM이거나 빈 값(종일), 장소 100자까지. 넘치면 자르지 않고 거절한다(구글 캘린더로 보내기와 같은 기준)
export function cleanRemind(v: unknown): RemindIn | { error: string } {
  const o = (v && typeof v === 'object' ? v : {}) as any, s = (x: unknown) => typeof x === 'string' ? x.replace(/\s+/g, ' ').trim() : '';
  const title = s(o.title), day = s(o.day), from = s(o.from), place = s(o.place), lead = Number(o.lead), id = s(o.id);
  if (!title || title.length > 100) return { error: '제목은 1자에서 100자까지 보낼 수 있습니다.' };
  if (!DAY.test(day) || Number.isNaN(Date.parse(day + 'T00:00:00Z'))) return { error: '날짜 형식이 올바르지 않습니다.' };
  if (from && !HM.test(from)) return { error: '시간 형식이 올바르지 않습니다.' };
  if (place.length > 100) return { error: '장소는 100자까지 보낼 수 있습니다.' };
  if (id.length > 200 || /[\r\n]/.test(id)) return { error: '미리 알림 id의 형식이 올바르지 않습니다.' };
  return { title, day, from, place, lead: REMIND_LEADS.includes(lead) ? lead : 30, list: cleanList(o.list), id };
}
// 일정 기록에서 넘길 값: 시간대(slot)는 "14:00~15:00"이나 "14:00" 모양이고 앞의 시각만 쓴다
export function remindFrom(rec: { title?: string; props?: Record<string, any> }, set: RemindSet): RemindIn | { error: string } {
  const p = rec.props || {}, slot = typeof p.slot === 'string' ? p.slot : '', from = (slot.match(/^\s*(\d{1,2}):(\d{2})/) || []).slice(1, 3);
  return cleanRemind({ title: rec.title, day: p.date, from: from.length === 2 ? `${from[0].padStart(2, '0')}:${from[1]}` : '', place: typeof p.place === 'string' ? p.place.slice(0, 100) : '', lead: set.lead, list: set.list, id: typeof p.rem?.id === 'string' ? p.rem.id : '' });
}
// 보낸 내용의 열쇠: 이것이 달라지면 다시 보낸다(제목, 날짜, 시간, 장소, 알림 시각, 목록)
export const remindKey = (r: RemindIn): string => [r.title, r.day, r.from, r.place, r.lead, r.list].join('|');

export interface RemindRec { id: string; kind: string; title: string; deleted?: boolean; props: Record<string, any> }
export interface RemindPlan { put: { rec: RemindRec; r: RemindIn; key: string }[]; del: { rec: RemindRec; id: string }[]; skip: number }
// 지금 보낼 것: 오늘과 앞날의 일정 가운데 아직 보내지 않았거나 보낸 뒤 달라진 것, 그리고 보낸 뒤 지운 일정(미리 알림에서도 지운다). 한 번에 REMIND_BATCH건까지
export function remindPlan(recs: RemindRec[], set: RemindSet, today: string): RemindPlan {
  const plan: RemindPlan = { put: [], del: [], skip: 0 };
  for (const rec of recs) {
    if (rec.kind !== 'event') continue;
    const rem = rec.props?.rem;
    if (rec.deleted) { if (typeof rem?.id === 'string' && rem.id && !rem.gone) plan.del.push({ rec, id: rem.id }); continue; }
    if (typeof rec.props?.date !== 'string' || rec.props.date < today) continue;
    const r = remindFrom(rec, set); if ('error' in r) { plan.skip++; continue; }
    const key = remindKey(r); if (rem?.key === key && !rem.gone) continue;
    plan.put.push({ rec, r, key });
  }
  plan.put.sort((a, b) => a.r.day.localeCompare(b.r.day) || a.r.from.localeCompare(b.r.from));
  plan.put = plan.put.slice(0, REMIND_BATCH); plan.del = plan.del.slice(0, REMIND_BATCH);
  return plan;
}
// 결과 한 문장
export function remindReport(c: { put?: number; del?: number; failed?: number }): string {
  const parts = [c.put ? `미리 알림 ${c.put}건을 보냈습니다` : '', c.del ? `삭제한 일정의 미리 알림 ${c.del}건을 삭제했습니다` : '', c.failed ? `${c.failed}건은 보내지 못했습니다` : ''].filter(Boolean);
  return parts.length ? parts.join(', ') : '새로 보낼 일정이 없습니다';
}

// osascript에 넘길 인자. 스크립트는 REMIND_SCRIPT 하나이고 값은 모두 인자다
export function remindArgs(r: RemindIn): string[] {
  const [y, m, d] = r.day.split('-').map(Number), secs = r.from ? Number(r.from.slice(0, 2)) * 3600 + Number(r.from.slice(3)) * 60 : -1;
  return ['put', r.id, r.title, String(y), String(m), String(d), String(secs), String(r.lead), r.place, r.list];
}
export const remindDelArgs = (id: string): string[] => ['del', id];
export const REMIND_SCRIPT = `on run argv
  set mode to item 1 of argv
  tell application "Reminders"
    if mode is "del" then
      try
        delete (first reminder whose id is (item 2 of argv))
      end try
      return "ok"
    end if
    set theId to item 2 of argv
    set theTitle to item 3 of argv
    set y to (item 4 of argv) as integer
    set mo to (item 5 of argv) as integer
    set d to (item 6 of argv) as integer
    set secs to (item 7 of argv) as integer
    set lead to (item 8 of argv) as integer
    set theNote to item 9 of argv
    set listName to item 10 of argv
    set theDate to current date
    set day of theDate to 1
    set year of theDate to y
    set month of theDate to mo
    set day of theDate to d
    if secs < 0 then
      set time of theDate to 0
    else
      set time of theDate to secs
    end if
    if listName is "" then
      set theList to default list
    else
      if not (exists list listName) then make new list with properties {name:listName}
      set theList to list listName
    end if
    set r to missing value
    if theId is not "" then
      try
        set r to first reminder whose id is theId
      end try
    end if
    if r is missing value then
      set r to make new reminder at end of reminders of theList with properties {name:theTitle}
    else
      set name of r to theTitle
    end if
    set body of r to theNote
    if secs < 0 then
      set allday due date of r to theDate
    else
      set due date of r to theDate
      set remind me date of r to (theDate - lead * 60)
    end if
    return id of r
  end tell
end run`;
