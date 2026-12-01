// 섬을 줄기에 잇기: 따로 떨어져 있던 기능(집안일, 운동, 장보기, 여행, 지식, 메모, 달력 일정, 일기)을
// 하루를 운영하는 흐름(오늘 화면, 핵심 3가지, 하루 일정표, 결재함)과 서로에게 잇는 계산. 새 화면을 늘리지 않고 이미 있는 화면에 연결을 넣는다.
// 1. 집안일과 운동을 핵심 3가지와 하루 일정표로(후보, 완료를 함께 바꾸기, 운동 기록과 블록 짝짓기)
// 2. 장보기 완료를 가계부 지출로(지출 기록, 같은 날 같은 금액의 중복)
// 3. 여행 경비(기간 지출에서 뺀 지출과 분류별 금액)
// 4. 프로젝트에 지식 모으기(속한 곳이 그 프로젝트인 지식과 관계로 이어진 기록)
// 5. 메모에서 할 일 만들기(고를 줄과 할 일 제목)
// 6. 달력 일정에서 회의록 만들기(같은 일정을 알아보는 키와 회의록의 값)
// 7. 일기에 그날의 발자취 넣기(앱 안의 규칙으로만 계산한다. 클로드를 부르지 않는다)
// 화면과 떨어져 있어 logic.test.ts로 시험한다. 화면은 FocusCard.tsx, DayPlan.tsx, special.tsx, CookViews.tsx, StitchViews.tsx가 그린다.
import { isDone, Kind, Rec, won } from './model';
import { advance, AdvanceMode, stackCount } from './chores';
import { focusDone, parseSlot } from './focus';
import { CalEvent, hm, slotText } from './plan';
import { NOT_NAMES, RelIndex, relationsOf } from './relations';
import { PARA_KINDS, placeOf } from './para';
import { skipOf } from './rollup';

const arr = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [];
const dayDiff = (a: string, b: string) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
const PRIO: Record<string, number> = { 높음: 0, 보통: 1, 낮음: 2 };

/* ---------- 1. 집안일과 운동을 핵심 3가지와 하루 일정표로 ---------- */
// 핵심 3가지 종류의 기록 가운데 일정표에만 놓은 일(핵심으로 세지 않는다)은 숨은 값 side가 참이다. 어디서 온 일인지는 숨은 값 src('chore', 'workout')에 적고,
// 집안일은 ref에 집안일 id를, 운동은 wk에 종목을 둔다. 운동 기록과 짝이 지어지면 ref에 운동 기록의 id를 적는다
export const CHORE_EST = 30, WORKOUT_EST = 30;
export const isSide = (r: Rec): boolean => r.props.side === true;
export interface ChoreCand { rec: Rec; why: string; late: boolean }
// 핵심이나 일정표에 놓을 수 있는 집안일: 오늘 할 일과 밀린 일. 일시중지, 보류, 오늘 이미 마친 것, 오늘 이미 고른 것은 뺀다. 중요도, 날짜(오래 밀린 것부터) 차례
export function choreCands(chores: Rec[], today: string, holidays: Set<string>, picked: Rec[] = []): ChoreCand[] {
  const used = new Set(picked.filter(r => !r.deleted && r.props.date === today).map(r => r.props.ref).filter(Boolean));
  return chores.filter(r => !r.deleted && r.title && !r.props.paused && !r.props.issue && typeof r.props.date === 'string' && r.props.date && r.props.date <= today && r.props.last !== today && !used.has(r.id))
    .map(r => { const late = r.props.date < today, n = late ? stackCount(r.props, today, holidays) : 1; return { rec: r, late, why: late ? `밀린 집안일, ${dayDiff(r.props.date, today)}일 지남${n > 1 ? `, ${n}회 밀림` : ''}` : '오늘 할 집안일' }; })
    .sort((a, b) => (PRIO[a.rec.props.prio] ?? 1) - (PRIO[b.rec.props.prio] ?? 1) || String(a.rec.props.date).localeCompare(String(b.rec.props.date)) || a.rec.createdAt - b.rec.createdAt);
}
// 집안일을 핵심(side 없음)이나 일정표의 블록(side)으로 놓을 때의 속성
export function choreFocusProps(chore: Rec, today: string, side: boolean, est = CHORE_EST): Record<string, any> {
  return { date: today, est, spent: null, status: '예정', slot: null, proj: null, why: null, tags: [], ref: chore.id, src: 'chore', ...(side ? { side: true } : {}) };
}
// 집안일을 마쳤을 때 함께 바꿀 값. 집안일은 주기에 따라 다음 날짜로(chores.ts의 advance), 그 집안일을 고른 그날의 핵심과 블록은 완료로.
// 핵심과 블록에는 마치기 전 집안일의 날짜를 숨은 값 was에 적어 둔다(핵심에서 완료를 취소할 때 집안일을 되돌린다)
export function choreDone(chore: Rec, focus: Rec[], today: string, holidays: Set<string>, mode: Exclude<AdvanceMode, 'skip'> = 'done'): { chore: Record<string, any>; message: string; focus: { id: string; props: Record<string, any> }[] } {
  const { message, ...props } = advance(chore.props, mode, today, holidays), was = { date: chore.props.date ?? null, last: chore.props.last ?? null };
  return { chore: props, message, focus: focus.filter(f => !f.deleted && f.props.ref === chore.id && f.props.date === today && !focusDone(f) && f.props.status !== '미완료').map(f => ({ id: f.id, props: { status: '완료', was } })) };
}
// 핵심이나 블록에서 완료를 취소할 때 집안일을 마치기 전으로 되돌리는 값. 그날 마친 기록이 맨 앞에 없으면(그 뒤에 또 고쳤으면) 되돌리지 않는다
export function choreUndo(chore: Rec, f: Rec, today: string): Record<string, any> | null {
  const was = f.props.was, h = Array.isArray(chore.props.history) ? chore.props.history : [];
  if (!was || typeof was !== 'object' || chore.props.last !== today || h[0]?.date !== today) return null;
  return { date: was.date ?? null, last: was.last ?? null, history: h.slice(1) };
}
// 다른 곳(다른 기기, 클로드)에서 집안일을 마쳐 핵심과 어긋났을 때: 그날 마친 집안일을 고른 핵심과 블록
export const choreDoneElsewhere = (items: Rec[], get: (id: string) => Rec | undefined): Rec[] =>
  items.filter(f => { const c = f.props.ref ? get(f.props.ref) : undefined; return !!c && !c.deleted && c.kind === 'chore' && !focusDone(f) && f.props.status !== '미완료' && c.props.last === f.props.date; });

// 운동 블록: 일정표에만 놓는 블록이다. 종목은 고르지 않으면 최근에 한 운동의 종목
export function workoutBlockProps(today: string, type: string | null, est = WORKOUT_EST): Record<string, any> {
  return { date: today, est, spent: null, status: '예정', slot: null, proj: null, why: null, tags: [], src: 'workout', side: true, wk: type || null };
}
export const lastWorkoutType = (workouts: Rec[]): string | null => { let best: Rec | null = null; for (const w of workouts) if (!w.deleted && w.props.type && w.props.date && (!best || String(w.props.date) > String(best.props.date))) best = w; return best ? String(best.props.type) : null; };
// 그날 운동 기록이 생긴 운동 블록: 아직 짝이 없는 블록과, 어느 블록과도 잇지 않은 그날의 운동 기록을 시간 차례로 하나씩 짝짓는다
export function workoutPairs(blocks: Rec[], workouts: Rec[], date: string): { id: string; ref: string }[] {
  const start = (r: Rec) => parseSlot(String(r.props.slot || ''))?.from ?? 9999;
  const bs = blocks.filter(b => !b.deleted && b.props.src === 'workout' && b.props.date === date && !focusDone(b) && b.props.status !== '미완료' && !b.props.ref).sort((a, b) => start(a) - start(b) || a.createdAt - b.createdAt);
  const used = new Set(blocks.filter(b => !b.deleted).map(b => b.props.ref).filter(Boolean));
  const ws = workouts.filter(w => !w.deleted && w.props.date === date && !used.has(w.id)).sort((a, b) => String(a.props.start || '').localeCompare(String(b.props.start || '')) || a.createdAt - b.createdAt);
  return bs.slice(0, ws.length).map((b, i) => ({ id: b.id, ref: ws[i].id }));
}
// 운동 기록의 시작 시각에 붙일 시간대(분 단위 차이, 한국은 540): "+09:00"
export const tzText = (offsetMin: number): string => { const s = offsetMin < 0 ? '-' : '+', a = Math.abs(offsetMin); return `${s}${String(Math.floor(a / 60)).padStart(2, '0')}:${String(a % 60).padStart(2, '0')}`; };
// 블록의 완료 단추로 만드는 운동 기록: 종목은 블록에 정한 것(없으면 기타), 시간(분)과 시작 시각은 블록에서 가져온다. 숨은 값 plan에 블록의 id를 적는다
export function workoutFromBlock(b: Rec, tz = '+09:00'): { title: string; props: Record<string, any> } {
  const s = parseSlot(String(b.props.slot || '')), min = s ? s.to - s.from : Number(b.props.est) || WORKOUT_EST, type = String(b.props.wk || '기타');
  return { title: `${type} ${min}분`, props: { type, km: null, min, pace: null, bpm: null, kcal: null, date: b.props.date, tags: [], ...(s ? { start: `${b.props.date}T${hm(s.from)}:00${tz}` } : {}), plan: b.id } };
}

/* ---------- 2. 장보기 완료를 가계부 지출로 ---------- */
// 장보기를 마칠 때 적은 금액으로 만드는 지출. 숨은 값 buy에 장본 재료(재료 기록)의 id를 둔다. 본문에는 산 것의 이름을 적는다
export const SHOP_CAT = '장보기';
export function shopExpense(amount: number, items: Rec[], foodIds: string[], today: string): { title: string; body: string; props: Record<string, any> } {
  const names = items.map(r => r.title).filter(Boolean);
  return { title: '장보기', body: names.length ? `구매한 항목: ${names.join(', ')}` : '', props: { amount: Math.round(amount), flow: '지출', cat: SHOP_CAT, pay: '카드', date: today, tags: [], ...(foodIds.length ? { buy: foodIds } : {}) } };
}
// 같은 날 같은 금액의 장보기 지출이 이미 있는지(영수증을 두 번 적지 않게)
export const shopDup = (money: Rec[], amount: number, today: string): Rec | undefined => money.find(r => !r.deleted && r.props.date === today && r.props.flow !== '수입' && r.props.cat === SHOP_CAT && Number(r.props.amount) === Math.round(amount));
// 금액 칸의 글: "32,000", "3만 2천원"까지는 받지 않고 숫자만 읽는다. 0이나 읽을 수 없으면 null
export const amountOf = (raw: string): number | null => { const n = Number(String(raw || '').replace(/[^\d.]/g, '')); return Number.isFinite(n) && n > 0 ? Math.round(n) : null; };

/* ---------- 3. 여행 경비 ---------- */
// 여행 기간에 든 지출은 관계 색인의 기간 지출(계산 칸이 기간으로 잇는 관계)에서 꺼낸다. 여행과 상관없는 지출은 여행의 숨은 값 skip({ ids, cats })으로 뺀다.
// 같은 값을 rollup.ts의 기간 계산 칸도 읽어 표의 경비 칸에 뺀 금액이 반영된다
export interface TripSpend { total: number; recs: Rec[]; cats: { cat: string; sum: number; recs: Rec[] }[]; out: Rec[]; outSum: number; outIds: string[]; outCats: string[]; all: Rec[] }
const amt = (r: Rec) => Number(r.props.amount) || 0;
export function tripSpend(trip: Rec, ix: RelIndex): TripSpend {
  const types = new Set(ix.periods.filter(p => p.host === trip.kind && p.src === 'money').map(p => p.type)), seen = new Set<string>(), all: Rec[] = [];
  for (const x of relationsOf(ix, trip.id)) { if (x.dir !== 'out' || !types.has(x.type) || seen.has(x.id)) continue; seen.add(x.id); const r = ix.byId.get(x.id); if (r && r.kind === 'money' && r.props.flow !== '수입') all.push(r); }
  all.sort((a, b) => String(a.props.date).localeCompare(String(b.props.date)) || b.createdAt - a.createdAt);
  const sk = skipOf(trip), outIds = sk ? [...sk.ids] : [], outCats = sk ? [...sk.cats] : [];
  const isOut = (r: Rec) => !!sk && (sk.ids.has(r.id) || sk.cats.has(String(r.props.cat || '기타')));
  const recs = all.filter(r => !isOut(r)), out = all.filter(isOut), m = new Map<string, Rec[]>();
  for (const r of recs) { const c = String(r.props.cat || '기타'); let a = m.get(c); if (!a) m.set(c, a = []); a.push(r); }
  const cats = [...m].map(([cat, rs]) => ({ cat, sum: rs.reduce((s, r) => s + amt(r), 0), recs: rs })).sort((a, b) => b.sum - a.sum || a.cat.localeCompare(b.cat, 'ko'));
  return { total: recs.reduce((s, r) => s + amt(r), 0), recs, cats, out, outSum: out.reduce((s, r) => s + amt(r), 0), outIds, outCats, all };
}
// 빼기와 되돌리기: 여행의 숨은 값 skip에 적을 새 값. 비면 null(값을 지운다)
export function tripSkip(trip: Rec, o: { id?: string; cat?: string; back?: boolean }): { ids: string[]; cats: string[] } | null {
  const sk = skipOf(trip), ids = new Set(sk ? sk.ids : []), cats = new Set(sk ? sk.cats : []);
  if (o.id) o.back ? ids.delete(o.id) : ids.add(o.id);
  if (o.cat) o.back ? cats.delete(o.cat) : cats.add(o.cat);
  return ids.size || cats.size ? { ids: [...ids], cats: [...cats] } : null;
}

/* ---------- 4. 프로젝트에 지식 모으기 ---------- */
// 프로젝트 하나에 모이는 기록: PARA의 속한 곳이 그 프로젝트 이름인 메모, 스크랩, 자료실, 책과, 그 프로젝트 기록과 관계로 이어진 기록. 종류별로 묶는다.
// skipKinds: 화면이 이미 따로 보여 주는 종류(프로젝트 화면의 업무, 결정 기록, 회의록)
const NOT_KNOW = new Set(['ask', 'stress', 'focus', 'inbox']);
export interface KnowGroup { kind: string; recs: Rec[] }
export function projectKnow(name: string, proj: Rec | null, recs: Rec[], ix: RelIndex | null, skipKinds: string[] = []): KnowGroup[] {
  const m = new Map<string, Rec[]>(), seen = new Set<string>(), t = name.trim();
  const put = (r: Rec | undefined) => { if (!r || r.deleted || seen.has(r.id) || NOT_KNOW.has(r.kind) || skipKinds.includes(r.kind) || (proj && r.id === proj.id)) return; seen.add(r.id); let a = m.get(r.kind); if (!a) m.set(r.kind, a = []); a.push(r); };
  if (t) for (const r of recs) if (PARA_KINDS.includes(r.kind) && placeOf(r) === t) put(r);
  if (proj && ix) for (const x of relationsOf(ix, proj.id)) put(ix.byId.get(x.id));
  const newest = (a: Rec, b: Rec) => String(b.props.date || '').localeCompare(String(a.props.date || '')) || b.createdAt - a.createdAt;
  const at = (k: string) => { const i = PARA_KINDS.indexOf(k); return i < 0 ? PARA_KINDS.length : i; };
  return [...m].map(([kind, rs]) => ({ kind, recs: rs.sort(newest) })).sort((a, b) => at(a.kind) - at(b.kind) || b.recs.length - a.recs.length || a.kind.localeCompare(b.kind));
}

/* ---------- 5. 메모에서 할 일 만들기 ---------- */
export const TODO_FROM = ['note', 'meeting', 'diary'];
// 할 일 제목으로 쓸 글: 목록 기호, 체크 상자, 번호, 제목 기호, 굵게, [[ ]]를 떼고 한 줄로. 80자까지
export function todoTitle(raw: string): string {
  const t = String(raw || '').split('\n').map(l => l.replace(/^\s*(?:[-*+]\s+)?(?:\[[ xX]\]\s*|[☐☑✓]\s*)?(?:\d+[.)]\s+)?(?:#{1,6}\s+)?(?:>\s*)?/, '')).join(' ');
  return t.replace(/\*\*/g, '').replace(/\[\[([^\]]+)\]\]/g, '$1').replace(/\s+/g, ' ').trim().slice(0, 80);
}
// 본문에서 고를 줄: 체크하지 않은 체크 목록, 글머리와 번호 목록, 그 밖의 글 줄 차례. 제목 줄, 인용, 구분선, 끝낸 체크 목록은 뺀다. 같은 글은 한 번만
export function todoLines(body: string, max = 8): string[] {
  const out: string[] = [], seen = new Set<string>(), score = (l: string) => /^\s*[-*+]\s+\[ \]/.test(l) || /^\s*☐/.test(l) ? 0 : /^\s*(?:[-*+]|\d+[.)])\s+/.test(l) ? 1 : 2;
  const lines = String(body || '').split('\n').filter(l => l.trim() && !/^\s*#{1,6}\s/.test(l) && !/^\s*>/.test(l) && !/^\s*(?:-{3,}|\*{3,})\s*$/.test(l) && !/^\s*[-*+]\s+\[[xX]\]/.test(l) && !/^\s*☑/.test(l));
  for (const l of lines.map((l, i) => ({ l, i, s: score(l) })).sort((a, b) => a.s - b.s || a.i - b.i)) { const t = todoTitle(l.l); if (t.length < 2 || seen.has(t)) continue; seen.add(t); out.push(t); if (out.length >= max) break; }
  return out;
}

/* ---------- 6. 달력 일정에서 회의록 만들기 ---------- */
// 같은 일정을 알아보는 키(숨은 값 cal): 날짜, 시간, 제목. 달력에는 아무것도 쓰지 않는다
export const calKey = (date: string, e: CalEvent): string => `${date} ${slotText(e.from, e.to)} ${e.title}`;
export const meetingOfEvent = (meetings: Rec[], key: string): Rec | undefined => meetings.find(r => !r.deleted && r.props.cal === key);
export function meetingFromEvent(e: CalEvent, date: string): { title: string; body: string; props: Record<string, any> } {
  const people = [...new Set((e.people || []).map(x => String(x).trim()).filter(Boolean))].slice(0, 20);
  return { title: e.title || '회의', body: `시간: ${slotText(e.from, e.to)}\n\n`, props: { date, people, tags: [], cal: calKey(date, e) } };
}

/* ---------- 7. 일기에 그날의 발자취 넣기 ---------- */
// 그날 마친 핵심과 할 일, 지출 합계와 큰 지출, 만난 사람, 본 작품, 운동, 쓴 메모, 마친 집안일을 짧은 목록으로. 줄마다 근거가 된 기록의 id를 함께 돌려준다(화면이 열 수 있게)
export const TRACE_HEAD = '## 그날의 발자취';
export interface TraceLine { key: string; label: string; text: string; ids: string[] }
const BIG = 10000, LIST = 5;
const names = (xs: string[]) => xs.length > LIST ? `${xs.slice(0, LIST).join(', ')} 외 ${xs.length - LIST}건` : xs.join(', ');
// dayOf: 기록을 만든 때(밀리초)를 그 기기의 날짜로. self: 발자취를 넣을 일기(만난 사람은 그 일기의 칸도 읽는다)
export function dayTrace(date: string, recs: Rec[], kinds: Map<string, Kind>, dayOf: (ms: number) => string, self?: Rec): TraceLine[] {
  const live = recs.filter(r => !r.deleted), on = (r: Rec) => r.props.date === date, out: TraceLine[] = [];
  // 마친 일: 그날의 핵심(일정표에만 놓은 일은 빼고)과, 그날 완료로 바꾼 할 일과 업무(핵심으로 이미 센 것은 뺀다)
  const fc = live.filter(r => r.kind === 'focus' && on(r) && !isSide(r) && focusDone(r)), refs = new Set(fc.map(r => r.props.ref).filter(Boolean));
  const tasks = live.filter(r => (r.kind === 'todo' || r.kind === 'wtask') && isDone(kinds.get(r.kind), r) && dayOf(r.updatedAt) === date && !refs.has(r.id));
  const done = [...fc, ...tasks]; if (done.length) out.push({ key: 'done', label: '완료한 일', text: names(done.map(r => r.title || '제목 없음')), ids: done.map(r => r.id) });
  const spend = live.filter(r => r.kind === 'money' && on(r) && r.props.flow !== '수입').sort((a, b) => amt(b) - amt(a));
  if (spend.length) { const total = spend.reduce((s, r) => s + amt(r), 0), big = spend.length > 1 ? spend.filter(r => amt(r) >= BIG).slice(0, 2) : []; // 한 건뿐이면 큰 지출을 따로 적지 않는다
    out.push({ key: 'money', label: '지출', text: `${won(total)}${spend.length > 1 ? `, ${spend.length}건` : ''}${big.length ? ` (큰 지출: ${big.map(r => `${r.title || '지출'} ${won(amt(r))}`).join(', ')})` : ''}`, ids: spend.map(r => r.id) }); }
  // 만난 사람: 그날의 일기와 회의록의 사람 칸. 나와 클로드 같은 이름은 뺀다
  const met = new Map<string, string[]>();
  for (const r of [...live.filter(r => (r.kind === 'diary' || r.kind === 'meeting') && on(r)), ...(self && !live.some(x => x.id === self.id) ? [self] : [])]) for (const n of arr(r.props.people)) { const t = n.trim(); if (!t || NOT_NAMES.has(t)) continue; let a = met.get(t); if (!a) met.set(t, a = []); if (r.id !== self?.id) a.push(r.id); }
  if (met.size) out.push({ key: 'people', label: '만난 사람', text: names([...met.keys()]), ids: [...new Set([...met.values()].flat())] });
  const works = live.filter(r => (r.kind === 'movie' || r.kind === 'book' || r.kind === 'music') && on(r));
  if (works.length) out.push({ key: 'works', label: '본 작품', text: names(works.map(r => `${r.title}(${kinds.get(r.kind)?.name || r.kind})`)), ids: works.map(r => r.id) });
  const wo = live.filter(r => r.kind === 'workout' && on(r));
  if (wo.length) out.push({ key: 'workout', label: '운동', text: names(wo.map(r => [r.props.type || r.title || '운동', Number(r.props.km) > 0 ? `${Number(r.props.km)}km` : '', Number(r.props.min) > 0 ? `${Math.round(Number(r.props.min))}분` : ''].filter(Boolean).join(' '))), ids: wo.map(r => r.id) });
  const notes = live.filter(r => r.kind === 'note' && (on(r) || (!r.props.date && dayOf(r.createdAt) === date)));
  if (notes.length) out.push({ key: 'note', label: '작성한 메모', text: names(notes.map(r => r.title || '제목 없음')), ids: notes.map(r => r.id) });
  const chores = live.filter(r => r.kind === 'chore' && Array.isArray(r.props.history) && r.props.history.some((h: any) => h?.date === date));
  if (chores.length) out.push({ key: 'chore', label: '완료한 집안일', text: names(chores.map(r => r.title)), ids: chores.map(r => r.id) });
  return out;
}
export const traceText = (lines: TraceLine[]): string => `${TRACE_HEAD}\n${lines.map(l => `- ${l.label}: ${l.text}`).join('\n')}`;
const HEAD_RE = /^##\s+그날의 발자취\s*$/m;
export const hasTrace = (body: string): boolean => HEAD_RE.test(String(body || ''));
// 본문에 넣은 결과. 이미 넣은 곳이 있으면 그 묶음(다음 제목 줄 앞까지)을 바꿔 넣고, 없으면 끝에 붙인다
export function putTrace(body: string, lines: TraceLine[]): string {
  const b = String(body || ''), t = traceText(lines), m = b.match(HEAD_RE);
  if (!m || m.index == null) return b.trim() ? `${b.replace(/\s+$/, '')}\n\n${t}\n` : `${t}\n`;
  const start = m.index, rest = b.slice(start + m[0].length), next = rest.search(/^#{1,6}\s/m);
  return b.slice(0, start) + t + (next < 0 ? '\n' : '\n\n' + rest.slice(next));
}
