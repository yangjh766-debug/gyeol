// 업무 공간의 계산: 업무 종류 정의를 새 판에 맞추기, 회신 대기, 오늘 화면의 업무 카드, 프로젝트 화면의 색인, 반복 업무 묶음.
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 서버(/api/work/pack, /api/auto/due)와 인사이트도 함께 쓴다. 화면은 WorkViews.tsx가 그린다.
import { fmt, isDone, Kind, Rec, ymd } from './model';
import { addDays } from './chores';
import type { LinkIndex } from './zettel';

export const WAIT = '회신 대기', WAIT_DAYS = 3;
const isDate = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
const gap = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const byDate = (a: Rec, b: Rec) => String(a.props.date || '9').localeCompare(String(b.props.date || '9')) || a.createdAt - b.createdAt;

/* ---------- 업무 종류 정의를 새 판에 맞추기 ----------
   업무 공간의 종류는 기본 종류가 아니라 만든 사람의 기록으로 저장되어 있다. 새 판에서 생긴 속성(기다리는 상대, 요청한 날)과 상태(회신 대기)를 채워 주되,
   사용자가 바꾼 것(속성 이름, 선택지, 순서, 보기, 숨김, 직접 더한 속성, 계산 칸)은 그대로 둔다. 바뀐 것이 없으면 받은 객체를 그대로 돌려준다 */
export function upgradeWorkKind(k: Kind, def: Kind | undefined): Kind {
  if (!def || !Array.isArray(k.props)) return k;
  let props = k.props, changed = false;
  for (let i = 0; i < def.props.length; i++) {
    const d = def.props[i]; if (props.some(p => p.key === d.key) || k.gone?.includes(d.key)) continue; // 사용자가 지운 속성은 다시 채우지 않는다
    // 정의에서 바로 앞에 있던 속성 뒤에 넣는다. 앞의 것을 하나도 찾지 못하면 끝에 붙인다
    let at = -1; for (let j = i - 1; j >= 0 && at < 0; j--) at = props.findIndex(p => p.key === def.props[j].key);
    props = at < 0 ? [...props, d] : [...props.slice(0, at + 1), d, ...props.slice(at + 1)]; changed = true;
  }
  // 업무의 상태에 회신 대기가 없으면 완료(마지막 선택지) 바로 앞에 넣는다. 완료가 마지막이어야 완료 판단이 그대로 통한다
  if (k.id === 'wtask') props = props.map(p => { if (p.key !== 'status' || p.type !== 'select' || !p.options?.length || p.options.includes(WAIT)) return p; changed = true; return { ...p, options: [...p.options.slice(0, -1), WAIT, p.options[p.options.length - 1]] }; });
  const rollups = k.rollups === undefined && def.rollups ? def.rollups : k.rollups; if (rollups !== k.rollups) changed = true;
  return changed ? { ...k, props, ...(rollups ? { rollups } : {}) } : k;
}

/* ---------- 회신 대기 ---------- */
// 며칠째 기다리는지. 요청한 날(asked)이 없으면 만든 날로 세고 추정(guess)으로 표시한다
export function waitInfo(r: Rec, today: string): { days: number; since: string; guess: boolean } {
  const since = isDate(r.props.asked) ? r.props.asked : ymd(new Date(r.createdAt));
  return { days: Math.max(0, gap(since, today)), since, guess: !isDate(r.props.asked) };
}
export interface Wait { rec: Rec; days: number; since: string; guess: boolean; over: boolean }
// 회신 대기인 업무. 기준 일수(limit)를 넘긴 것이 먼저, 그다음은 오래 기다린 순서
export function waitingList(tasks: Rec[], today: string, limit = WAIT_DAYS): Wait[] {
  return tasks.filter(r => !r.deleted && r.props.status === WAIT).map(r => { const w = waitInfo(r, today); return { rec: r, ...w, over: w.days > limit }; })
    .sort((a, b) => Number(b.over) - Number(a.over) || b.days - a.days || a.rec.title.localeCompare(b.rec.title));
}
export const waitText = (w: Wait): string => `${w.days ? `${w.days}일째` : '오늘 요청'}${w.guess ? ', 요청한 날 없음' : ''}`;
// 본문 끝의 "회신 기록" 목록에 한 줄을 덧붙인다(없으면 만든다). 사용자가 쓴 글은 건드리지 않는다
export function logLine(body: string, line: string, head = '## 회신 기록'): string {
  const lines = body.replace(/\s+$/, '').split('\n'), at = lines.findIndex(l => l.trim() === head);
  if (at < 0) return `${lines.join('\n')}${body.trim() ? '\n\n' : ''}${head}\n- ${line}\n`;
  let end = at + 1; while (end < lines.length && !/^#{1,3}\s/.test(lines[end])) end++;
  let last = end; while (last > at + 1 && !lines[last - 1].trim()) last--;
  lines.splice(last, 0, `- ${line}`); return lines.join('\n') + '\n';
}
// 다시 요청함: 요청한 날을 오늘로 바꾸고 본문에 한 줄 남긴다
export function askAgainPatch(r: Rec, today: string): { body: string; props: Record<string, any> } {
  const who = String(r.props.waitWho || '').trim();
  return { body: logLine(r.body, `${fmt(today)} 다시 요청함${who ? ` (${who})` : ''}`), props: { asked: today, status: WAIT } };
}
// 회신 받음: 상태를 진행 중으로 돌리고, 며칠 만에 받았는지 본문에 남긴다. 상태 선택지에 진행 중이 없으면 첫 선택지로 돌린다
export function replyPatch(r: Rec, today: string, options: string[] = []): { body: string; props: Record<string, any> } {
  const w = waitInfo(r, today), back = options.includes('진행 중') || !options.length ? '진행 중' : options[0];
  return { body: logLine(r.body, `${fmt(today)} 회신 받음${w.guess ? '' : `, ${w.days}일 걸림`}`), props: { status: back } };
}
// 상태를 회신 대기로 바꿀 때 함께 적을 값: 요청한 날을 오늘로
export const statusExtras = (r: Rec, key: string, v: unknown, today: string): Record<string, any> =>
  r.kind === 'wtask' && key === 'status' && v === WAIT && r.props.status !== WAIT ? { asked: today } : {};

/* ---------- 오늘 화면의 업무 ---------- */
// due: 기한이 오늘이거나 지난 업무, week: 이번 주 안(내일부터 주의 끝까지)에 기한이 오는 업무. 회신 대기와 완료한 업무는 뺀다
export function workToday(tasks: Rec[], kind: Kind | undefined, today: string, weekEnd: string): { due: Rec[]; week: Rec[] } {
  const open = tasks.filter(r => !r.deleted && !isDone(kind, r) && r.props.status !== WAIT && isDate(r.props.date));
  return { due: open.filter(r => r.props.date <= today).sort(byDate), week: open.filter(r => r.props.date > today && r.props.date <= weekEnd).sort(byDate) };
}
export const dueText = (d: string, today: string): string => d < today ? `기한 ${gap(d, today)}일 지남` : d === today ? '오늘까지' : `${fmt(d)}까지`;

/* ---------- 프로젝트의 색인 ----------
   판마다 한 번 만들어 프로젝트 화면과 오늘 화면이 함께 쓴다(store.ts의 projectsNow). 업무와 결정 기록은 프로젝트 칸(제목)으로,
   회의록은 [[프로젝트 제목]] 연결(연결 색인의 back)과, 그 프로젝트의 업무와 결정 기록을 만든 회의록(숨은 값 meet)으로 잇는다 */
export interface ProjIx { tasks: Map<string, Rec[]>; decisions: Map<string, Rec[]>; meetings: Map<string, Rec[]> }
export function projectIndex(recs: Rec[], links: LinkIndex | null): ProjIx {
  const tasks = new Map<string, Rec[]>(), decisions = new Map<string, Rec[]>(), meetings = new Map<string, Rec[]>(), projs: Rec[] = [], meets = new Map<string, Rec>();
  const put = (m: Map<string, Rec[]>, k: string, r: Rec) => { let a = m.get(k); if (!a) m.set(k, a = []); a.push(r); };
  for (const r of recs) {
    if (r.deleted) continue;
    if (r.kind === 'wtask' && r.props.proj) put(tasks, String(r.props.proj), r);
    else if (r.kind === 'wdecision' && r.props.proj) put(decisions, String(r.props.proj), r);
    else if (r.kind === 'wproject' && r.title) projs.push(r);
    else if (r.kind === 'meeting') meets.set(r.id, r);
  }
  for (const p of projs) {
    const ids = new Set<string>();
    for (const id of links?.back.get(p.id) || []) if (meets.has(id)) ids.add(id);
    for (const r of [...(tasks.get(p.title) || []), ...(decisions.get(p.title) || [])]) if (r.props.meet && meets.has(r.props.meet)) ids.add(r.props.meet);
    if (ids.size) meetings.set(p.title, [...ids].map(id => meets.get(id)!).sort((a, b) => String(b.props.date || '').localeCompare(String(a.props.date || '')) || b.createdAt - a.createdAt));
  }
  for (const a of decisions.values()) a.sort((x, y) => String(y.props.date || '').localeCompare(String(x.props.date || '')) || y.createdAt - x.createdAt);
  return { tasks, decisions, meetings };
}
export interface ProjView { statuses: [string, Rec[]][]; open: Rec[]; done: Rec[]; waits: Wait[]; next: { date: string; recs: Rec[] } | null; decisions: Rec[]; meetings: Rec[] }
// 프로젝트 하나의 모습: 상태별 업무(상태 선택지 차례, 비어 있으면 정하지 않음), 회신 대기, 다음 마감(끝나지 않은 업무 가운데 가장 이른 기한), 결정 기록, 회의록
export function projectView(p: Rec, ix: ProjIx, taskKind: Kind | undefined, today: string, limit = WAIT_DAYS): ProjView {
  const list = ix.tasks.get(p.title) || [], opts = taskKind?.props.find(x => x.key === 'status')?.options || [], m = new Map<string, Rec[]>();
  for (const r of list) { const s = r.props.status && opts.includes(r.props.status) ? r.props.status : '정하지 않음'; if (!m.has(s)) m.set(s, []); m.get(s)!.push(r); }
  const statuses = [...opts, '정하지 않음'].filter(s => m.has(s)).map(s => [s, m.get(s)!.sort(byDate)] as [string, Rec[]]);
  const done = list.filter(r => isDone(taskKind, r)), open = list.filter(r => !isDone(taskKind, r)).sort(byDate), dated = open.filter(r => isDate(r.props.date));
  const first = dated[0]?.props.date as string | undefined;
  return { statuses, open, done, waits: waitingList(list, today, limit), next: first ? { date: first, recs: dated.filter(r => r.props.date === first) } : null, decisions: ix.decisions.get(p.title) || [], meetings: ix.meetings.get(p.title) || [] };
}

/* ---------- 반복 업무 묶음 ----------
   묶음 하나가 "반복 업무" 종류의 기록 하나다. 항목은 본문의 목록 줄로 적는다: "- 항목 이름, 3일, 담당"(기준일에서 며칠 뒤가 기한인지, 담당은 비워도 된다).
   기준일은 매월이면 그 달 1일, 매주면 그 주의 첫날이다. 실행하면 그 기간의 업무가 한 번에 생기고, 만든 업무에는 숨은 값 pack(묶음 id), period(기간), item(항목 이름)이 붙는다.
   같은 묶음을 같은 기간에 다시 실행하면 아직 없는 항목만 만든다(지운 것도 다시 만들지 않는다) */
export interface PackItem { name: string; days: number; who: string | null }
export function parsePackItems(body: string): PackItem[] {
  const out: PackItem[] = [];
  for (const raw of String(body || '').split('\n')) {
    const m = raw.trim().match(/^(?:[-*+]\s+(?:\[[ xX]\]\s+)?|\d+[.)]\s+)(.+)$/); if (!m) continue;
    const parts = m[1].split(/\s*[,|，]\s*/).map(x => x.replace(/\*\*/g, '').trim()).filter(Boolean); if (!parts.length) continue;
    let days = 0, who: string | null = null;
    for (const x of parts.slice(1)) { const d = x.match(/^(?:기준일\s*)?(?:[dD]\s*)?\+?\s*(\d{1,3})\s*일?(?:\s*(?:뒤|후))?$/); if (d) days = Math.min(365, Number(d[1])); else if (/^(기준일|당일)$/.test(x)) days = 0; else if (!who) who = x.slice(0, 20); }
    const name = parts[0].slice(0, 80); if (!out.some(o => o.name === name)) out.push({ name, days, who });
  }
  return out.slice(0, 40);
}
export interface PackPeriod { key: string; base: string; label: string; start: string }
// 지금의 기간: key는 같은 기간인지 가리는 값(M2026-11, W2026-11-23), base는 기준일, label은 업무 제목에 붙는 이름(대상 기간이 지난 기간이면 앞 기간의 이름)
export function packPeriod(cycle: string, today: string, weekStart: number, of?: string): PackPeriod {
  const prev = of === '지난 기간';
  if (cycle === '매주') {
    const dow = new Date(today + 'T00:00:00Z').getUTCDay(), base = addDays(today, -((dow - (weekStart === 1 ? 1 : 0) + 7) % 7)), t = prev ? addDays(base, -7) : base;
    return { key: 'W' + base, base, label: `${Number(t.slice(5, 7))}월 ${Number(t.slice(8))}일 주`, start: '이번 주 시작' };
  }
  const base = today.slice(0, 7) + '-01', t = prev ? addDays(base, -1) : base;
  return { key: 'M' + today.slice(0, 7), base, label: `${Number(t.slice(5, 7))}월`, start: '이번 달 시작' };
}
export interface PackPlan { period: PackPeriod; items: PackItem[]; add: { kind: string; title: string; body: string; props: Record<string, any> }[]; had: Rec[] }
// 실행할 때 만들 업무. tasks는 업무 종류의 기록 전부(지운 것 포함)
export function packPlan(pack: Rec, today: string, weekStart: number, tasks: Rec[]): PackPlan {
  const period = packPeriod(pack.props.cycle, today, weekStart, pack.props.of), items = parsePackItems(pack.body), mine = tasks.filter(r => r.props.pack === pack.id && r.props.period === period.key);
  const add = items.filter(it => !mine.some(r => r.props.item === it.name)).map(it => ({ kind: 'wtask', title: `${it.name} (${period.label})`, body: pack.title ? `반복 업무: [[${pack.title}]]` : '',
    props: { imp: false, urg: false, status: '대기', proj: pack.props.proj || null, who: it.who, date: addDays(period.base, it.days), tags: [...((pack.props.tags as string[]) || [])], pack: pack.id, period: period.key, item: it.name } }));
  return { period, items, add, had: mine.filter(r => !r.deleted) };
}
export const packProgress = (had: Rec[], taskKind: Kind | undefined): { total: number; done: number } => ({ total: had.length, done: had.filter(r => isDone(taskKind, r)).length });
// 자동으로 시작할 묶음: 묶음에서 자동 시작을 체크했고, 항목이 있고, 오늘이 기준일부터 사흘 안이며(맥이 꺼져 있던 날을 넘겨받는다), 이 기간에 아직 한 번도 실행하지 않은 것
export const PACK_WINDOW = 3;
export function packsDue(packs: Rec[], tasks: Rec[], today: string, weekStart: number): Rec[] {
  return packs.filter(p => {
    if (p.deleted || !p.props.auto) return false;
    const plan = packPlan(p, today, weekStart, tasks), age = gap(plan.period.base, today);
    return plan.items.length > 0 && age >= 0 && age < PACK_WINDOW && !tasks.some(r => r.props.pack === p.id && r.props.period === plan.period.key);
  });
}
