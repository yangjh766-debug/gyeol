// 기록에서 읽히는 것(발견)과 그래서 할 일을 뽑는다. 화면과 떨어진 순수한 계산이라 logic.test.ts로 시험한다.
// 원칙: 숫자만 늘어놓지 않는다. 발견 하나마다 근거와 "그래서"(다음 행동)를 붙이고, 근거가 모자라면 내지 않는다.
import { inBudget, isDone, Kind, NOB_OFF, Rec, won, josa } from './model';
import { addDays, stackCount } from './chores';
import { expiry, inStock } from './cook';
import { monthRange, periodOf, shiftPeriod } from './prefs';
import type { DrillSpec } from './drill';
import { linkIndex, orphanNotes, sourceStats, STALE_DAYS } from './zettel';
import { focusRate, focusTimes, minText } from './focus';
import { WAIT, WAIT_DAYS, waitingList } from './workday';
import { REVISIT_MIN_FORGOT, REVISIT_MIN_WEEK, revisitStats } from './revisit';

// drills와 barDrills: 근거 줄과 막대를 눌렀을 때 그 숫자를 이루는 기록을 여는 조건(같은 차례로 맞춘다). sim: 그 자리에서 펼치는 시뮬레이션
export interface Insight { id: string; area: string; tone: 'good' | 'warn' | 'info'; finding: string; evidence: string[]; soWhat: string; bars?: [string, number][]; route?: string; drills?: (DrillSpec | null)[]; barDrills?: (DrillSpec | null)[]; sim?: 'budget' | 'run' }
const n = (v: any) => Number(v) || 0;
const sum = (l: Rec[]) => l.reduce((s, r) => s + n(r.props.amount), 0);
const md = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
const WD = ['일', '월', '화', '수', '목', '금', '토'];

// fixed: 이번 달 고정 지출(fixed.ts의 fixedMonth). 이미 나간 것(paid)은 매일 쓰는 속도에서 빼고, 아직 나가지 않은 것(left)은 월말 예상에 그대로 더한다
export function buildInsights(all: Rec[], kinds: Map<string, Kind>, o: { today: string; budget?: number | null; holidays: Set<string>; monthStart?: number; waitDays?: number; fixed?: { paid: number; left: number; leftN: number } }): Insight[] {
  const T = o.today, Y = Number(T.slice(0, 4)), M = Number(T.slice(5, 7)), day = Number(T.slice(8)), ym = T.slice(0, 7), out: Insight[] = [];
  const recs = all.filter(r => !r.deleted && r.kind !== 'stress'), by = (k: string) => recs.filter(r => r.kind === k);
  // 가계부의 한 달은 설정의 시작일을 따른다. 시작일이 1일이면 달력의 달과 같다
  const ms = o.monthStart || 1, label = periodOf(T, ms), [from0, to0] = monthRange(label, ms), gap = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const elapsed = gap(from0, T) + 1, dim = gap(from0, to0) + 1, upto = ms === 1 ? `${day}일` : md(T), nth = ms === 1 ? `${day}일` : `${elapsed}일째`;

  // 가계부: 예산 속도, 지출이 몰린 곳, 지난달 같은 기간과 견주기
  const spend = by('money').filter(r => inBudget(r) && r.props.date), cur = spend.filter(r => r.props.date >= from0 && r.props.date <= to0);
  const catSum = (l: Rec[]) => { const m = new Map<string, number>(); for (const r of l) m.set(r.props.cat || '기타', (m.get(r.props.cat || '기타') || 0) + n(r.props.amount)); return m; };
  const out0 = { key: 'flow', op: 'not' as const, value: '수입' }, spent = (title: string, a: string, b: string, cat?: string): DrillSpec => ({ title, kind: 'money', sum: 'amount', ...(cat ? {} : { group: 'cat' }), filters: [...(cat ? [{ key: 'cat', op: 'is' as const, value: cat }] : []), out0, NOB_OFF, { key: 'date', op: 'in' as const, value: `${a}..${b}` }] });
  if (cur.length >= 3) {
    const total = sum(cur), cats = [...catSum(cur).entries()].sort((a, b) => b[1] - a[1]), [topCat, topAmt] = cats[0], topN = cur.filter(r => (r.props.cat || '기타') === topCat).length;
    if (o.budget) {
      // 고정 지출은 하루 속도로 늘리지 않는다: 나간 것은 그대로, 남은 것은 월말에 더한다
      const fx = o.fixed, fPaid = Math.min(fx?.paid || 0, total), fLeft = fx?.left || 0;
      const proj = Math.round((total - fPaid) / elapsed * dim + fPaid + fLeft), over = proj - o.budget, left = dim - elapsed;
      out.push({ id: 'pace', area: '가계부', tone: over > 0 ? 'warn' : 'good', route: 'k/money', sim: 'budget', drills: [spent('이번 달 지출', from0, T)],
        finding: over > 0 ? `이대로면 이번 달 지출이 예산을 ${won(over)} 초과합니다` : `이대로면 이번 달 예산이 ${won(-over)} 남습니다`,
        evidence: [`${upto}까지 지출 ${won(total)}`, ...(fLeft ? [`아직 지출하지 않은 고정 지출 ${fx!.leftN}건 ${won(fLeft)}`] : []), `월말 예상 지출 ${won(proj)}`, `예산 ${won(o.budget)}`],
        soWhat: over > 0 ? (left > 0 ? `남은 ${left}일 동안 ${fLeft ? '고정 지출을 빼고 ' : ''}하루 ${won(Math.max(0, Math.floor((o.budget - total - fLeft) / left)))} 이내로 쓰면 예산을 지킬 수 있습니다.` : '다음 달 예산을 이번 달 실제 지출에 맞춰 조정해 보세요.') : '지금처럼 쓰면 됩니다. 남는 돈을 저축할지 다음 달로 넘길지 미리 정해 두세요.' });
    }
    out.push({ id: 'cat', area: '가계부', tone: 'info', route: 'k/money', bars: cats.slice(0, 5), ...(o.budget ? {} : { sim: 'budget' as const }), barDrills: cats.slice(0, 5).map(([c]) => spent(`${c} 이번 달 지출`, from0, to0, c)), drills: [spent(`${topCat} 이번 달 지출`, from0, to0, topCat), spent('이번 달 지출', from0, to0)],
      finding: `이번 달 지출의 ${Math.round(topAmt / total * 100)}%가 ${topCat}입니다`,
      evidence: [`${topCat} ${topN}건, 건당 평균 ${won(topAmt / topN)}`, `이번 달 총지출 ${won(total)}`],
      soWhat: topN >= 3 ? `지출을 줄이려면 ${topCat}부터 살펴보세요. 한 번만 줄여도 ${won(topAmt / topN)} 정도 절약할 수 있습니다.` : `${topCat}은 지출 건수는 적지만 금액이 큽니다. 이번 달 지출에서 가장 큰 비중을 차지했습니다.` });
    const [pf] = monthRange(shiftPeriod(label, -1), ms), pe = addDays(pf, elapsed - 1), prev = spend.filter(r => r.props.date >= pf && r.props.date <= pe && r.props.date < from0);
    if (prev.length >= 3) {
      const pt = sum(prev), diff = total - pt, pc = catSum(prev), moves = cats.map(([c, v]) => [c, v - (pc.get(c) || 0)] as [string, number]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));
      if (pt > 0 && Math.abs(diff) / pt >= 0.1) out.push({ id: 'mom', area: '가계부', tone: diff > 0 ? 'warn' : 'good', route: 'k/money', drills: [spent('이번 달 지출', from0, T), spent('지난달 같은 기간 지출', pf, pe < from0 ? pe : addDays(from0, -1)), spent(`${moves[0][0]} 이번 달 지출`, from0, T, moves[0][0])],
        finding: `지난달 같은 기간보다 지출이 ${Math.abs(Math.round(diff / pt * 100))}% ${diff > 0 ? '늘었습니다' : '줄었습니다'}`,
        evidence: [`이번 달 ${nth}까지 ${won(total)}`, `지난달 ${nth}까지 ${won(pt)}`, `변동이 가장 큰 분류: ${moves[0][0]} ${moves[0][1] > 0 ? '+' : '-'}${won(Math.abs(moves[0][1]))}`],
        soWhat: diff > 0 ? `${moves[0][0]} 지출이 늘어난 이유를 내역에서 확인해 보세요. 일회성 지출이면 괜찮지만, 반복되는 지출이면 예산을 조정해야 합니다.` : `${moves[0][0]} 지출이 가장 많이 줄었습니다. 계획한 절약이라면 이 금액을 기준으로 다음 달 예산을 정해도 좋습니다.` });
    }
  }

  // 할 일: 지난 기한, 중요하지만 긴급하지 않은 일, 칸의 쏠림
  const tk = kinds.get('todo'), open = by('todo').filter(r => !isDone(tk, r)), left = { key: 'status', op: 'not' as const, value: '@done' }, ck = (key: string, on: boolean) => ({ key, op: on ? 'on' as const : 'off' as const, value: '' });
  const all3 = <T,>(n: number, x: T): T[] => Array.from({ length: Math.min(4, n) }, () => x);
  if (open.length) {
    const late = open.filter(r => r.props.date && r.props.date < T).sort((a, b) => a.props.date.localeCompare(b.props.date));
    if (late.length) out.push({ id: 'late', area: '할 일', tone: 'warn', route: 'k/todo', drills: all3(late.length, { title: '기한이 지난 할 일', kind: 'todo', sort: { key: 'date', dir: 1 }, filters: [{ key: 'date', op: 'in', value: '@past' }, left] }), finding: `기한이 지난 할 일이 ${late.length}건 있습니다`, evidence: late.slice(0, 3).map(r => `${r.title} (기한 ${md(r.props.date)})`),
      soWhat: '오늘 처리하기 어려운 일은 기한을 다시 정하거나 삭제하세요. 기한이 지난 일이 쌓이면 목록 전체를 믿고 쓰기 어려워집니다.' });
    const q1 = open.filter(r => r.props.imp && r.props.urg), q2 = open.filter(r => r.props.imp && !r.props.urg), q3 = open.filter(r => !r.props.imp && r.props.urg), q4 = open.filter(r => !r.props.imp && !r.props.urg), noDate = q2.filter(r => !r.props.date);
    if (q2.length && noDate.length) out.push({ id: 'q2', area: '할 일', tone: 'warn', route: 'k/todo', drills: all3(noDate.length, { title: '기한이 없는 중요한 일', kind: 'todo', filters: [ck('imp', true), ck('urg', false), { key: 'date', op: 'none', value: '' }, left] }), finding: `중요하지만 긴급하지 않은 일 ${q2.length}건 중 ${noDate.length}건에 기한이 없습니다`, evidence: noDate.slice(0, 3).map(r => r.title),
      soWhat: '기한이 없는 중요한 일은 긴급해질 때까지 미뤄지기 쉽습니다. 이번 주 일정에 하나씩 넣어 두세요.' });
    if (open.length >= 4) {
      const bars: [string, number][] = [['즉시 실행', q1.length], ['계획 수립', q2.length], ['위임', q3.length], ['제거', q4.length]], urgent = q1.length + q3.length;
      out.push({ id: 'mix', area: '할 일', tone: urgent > open.length / 2 ? 'warn' : 'info', route: 'k/todo', bars, barDrills: ([[true, true], [true, false], [false, true], [false, false]] as [boolean, boolean][]).map(([i, u], n) => ({ title: `${bars[n][0]} 칸의 할 일`, kind: 'todo', filters: [ck('imp', i), ck('urg', u), left] })), finding: urgent > open.length / 2 ? `남은 할 일 ${open.length}건 중 ${urgent}건이 긴급한 일입니다` : `남은 할 일 ${open.length}건 중 긴급한 일은 ${urgent}건입니다`, evidence: [`중요한 일 ${q1.length + q2.length}건`, `제거 대상 ${q4.length}건`],
        soWhat: urgent > open.length / 2 ? '긴급한 일이 절반을 넘으면 계획한 일이 밀립니다. 다른 사람에게 맡길 수 있는 일부터 맡기거나 빨리 처리해 부담을 줄이세요.' : q4.length ? `제거 칸의 ${q4.length}건은 삭제해도 되는지 확인해 보세요. 목록이 줄면 중요한 일에 집중하기 쉽습니다.` : '긴급한 일이 많지 않습니다. 계획 수립 칸의 일을 진행하기 좋은 시기입니다.' });
    }
  }

  // 집안일: 밀린 일
  const chores = by('chore').filter(r => !r.props.paused && r.props.date && r.props.date < T).map(r => [r, stackCount(r.props, T, o.holidays)] as [Rec, number]).filter(x => x[1] >= 1).sort((a, b) => a[0].props.date.localeCompare(b[0].props.date));
  if (chores.length) out.push({ id: 'chore', area: '집안일', tone: chores.length >= 3 ? 'warn' : 'info', route: 'k/chore', drills: all3(chores.length, { title: '밀린 집안일', ids: chores.map(x => x[0].id), route: 'k/chore' }), finding: `밀린 집안일이 ${chores.length}건 있습니다`, evidence: chores.slice(0, 3).map(([r, s]) => `${r.title} (${md(r.props.date)} 예정${s > 1 ? `, ${s}회 밀림` : ''})`),
    soWhat: chores.some(x => x[1] > 1) ? '여러 번 밀린 일은 주기가 생활 패턴과 맞지 않을 수 있습니다. 주기를 늘리거나 휴일에만 하도록 바꿔 보세요.' : '가장 오래 밀린 일 하나만 오늘 해도 부담이 줄어듭니다.' });

  // 작품: 올해 본 것과 취향, 담아만 둔 것
  const works = recs.filter(r => ['movie', 'book', 'music'].includes(r.kind)), doneY = works.filter(r => isDone(kinds.get(r.kind), r) && String(r.props.date || '').startsWith(String(Y))), rated = doneY.filter(r => r.props.rating != null);
  if (rated.length >= 3) {
    const avg = rated.reduce((s, r) => s + n(r.props.rating), 0) / rated.length, best = rated.filter(r => n(r.props.rating) >= 4.5).sort((a, b) => n(b.props.rating) - n(a.props.rating));
    const tags = new Map<string, number[]>(); for (const r of rated) for (const t of (r.props.tags || []) as string[]) if (t !== '클로드') tags.set(t, [...(tags.get(t) || []), n(r.props.rating)]);
    const fav = [...tags.entries()].filter(x => x[1].length >= 2).map(([t, v]) => [t, v.reduce((a, b) => a + b, 0) / v.length] as [string, number]).sort((a, b) => b[1] - a[1])[0];
    const kn = (k: string) => doneY.filter(r => r.kind === k).length;
    out.push({ id: 'works', area: '작품', tone: 'info', route: 'works', bars: [['영화', kn('movie')], ['책', kn('book')], ['음악', kn('music')]], barDrills: ['movie', 'book', 'music'].map(k => ({ title: `올해 감상한 ${kinds.get(k)?.name || ''}`, kind: k, sort: { key: 'rating', dir: -1 as const }, filters: [{ key: 'date', op: 'in' as const, value: String(Y) }, { key: 'status', op: 'is' as const, value: '@done' }] })), drills: [best.length ? { title: '올해 별점 4.5 이상', ids: best.map(r => r.id), group: 'kind' } : null],
      finding: `올해 감상한 작품은 ${doneY.length}편, 평균 별점은 ${avg.toFixed(1)}점입니다`, evidence: [best.length ? `별점 4.5 이상: ${best.slice(0, 3).map(r => r.title).join(', ')}` : '별점 4.5 이상인 작품이 없습니다', ...(fav ? [`별점이 높은 태그: ${fav[0]} (평균 ${fav[1].toFixed(1)})`] : [])],
      soWhat: avg >= 4.2 ? '평균 별점이 높습니다. 취향에 맞는 작품을 잘 고르고 있다는 뜻이지만, 익숙한 장르만 보고 있을 수도 있습니다. 평소 보지 않던 장르의 작품도 한 편 골라 보세요.' : best.length ? `${best[0].title}을 만든 사람의 다른 작품이나 같은 태그의 작품을 감상 예정에 추가해 두면 다음에 고르기 쉽습니다.` : '별점이 낮았던 작품의 공통점을 메모해 두면 다음에 고를 때 참고할 수 있습니다.' });
  }
  const waiting = works.filter(r => !isDone(kinds.get(r.kind), r) && r.props.status === kinds.get(r.kind)?.props.find(p => p.key === 'status')?.options?.[0]);
  if (waiting.length >= 2) out.push({ id: 'wait', area: '작품', tone: 'info', route: 'works', drills: all3(Math.min(4, waiting.length) + 1, { title: '감상 예정인 작품', ids: waiting.map(r => r.id), group: 'kind', route: 'works' }), finding: `감상 예정인 작품이 ${waiting.length}편 있습니다`, evidence: waiting.slice(0, 4).map(r => r.title),
    soWhat: '감상 예정에만 넣어 두면 줄어들지 않습니다. 이번 주에 감상할 작품 하나를 정하고 날짜를 넣어 두세요.' });

  // 일기: 최근 30일의 기록 습관
  const from = addDays(T, -29), days = new Set(by('diary').map(r => r.props.date as string).filter(d => d && d >= from && d <= T));
  if (by('diary').length) {
    const wd = new Map<number, number>(); for (const d of days) { const w = new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8))).getDay(); wd.set(w, (wd.get(w) || 0) + 1); }
    const topW = [...wd.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ id: 'diary', area: '일기', tone: days.size >= 12 ? 'good' : 'info', route: 'k/diary', drills: [{ title: '최근 30일간 쓴 일기', kind: 'diary', filters: [{ key: 'date', op: 'in', value: '@last:30' }] }], finding: `최근 30일 중 ${days.size}일은 일기를 썼습니다`, evidence: topW ? [`일기를 가장 많이 쓴 요일: ${WD[topW[0]]}요일 (${topW[1]}회)`] : ['최근 30일 동안 쓴 일기가 없습니다'],
      soWhat: days.size >= 12 ? '사흘에 한 번 이상 쓰고 있습니다. 한 달 치 일기를 다시 읽으면서 자주 나오는 단어를 찾아보면 요즘 관심사를 알 수 있습니다.' : '빠른 입력에 한 줄만 적어도 일기로 저장됩니다. 클로드가 써 준 초안을 고쳐서 쓰는 방법도 있습니다.' });
  }

  // 여행: 올해 다녀온 곳
  const trips = by('trip').filter(r => r.props.date && r.props.date <= T), tripsY = trips.filter(r => String(r.props.date).startsWith(String(Y)));
  if (tripsY.length) {
    const lastT = [...trips].sort((a, b) => String(b.props.end || b.props.date).localeCompare(String(a.props.end || a.props.date)))[0], since = Math.round((new Date(T).getTime() - new Date(lastT.props.end || lastT.props.date).getTime()) / 86400000);
    const places = [...new Set(tripsY.map(r => r.props.place || r.title))], nations = new Set(tripsY.map(r => r.props.country).filter(Boolean)), cost = tripsY.reduce((s, r) => s + n(r.props.amount), 0);
    out.push({ id: 'trip', area: '여행', tone: 'info', route: 'k/trip', drills: [{ title: '올해 다녀온 여행', kind: 'trip', sum: 'amount', sort: { key: 'date', dir: -1 }, filters: [{ key: 'date', op: 'in', value: `${Y}-01-01..${T}` }] }], finding: `올해 여행을 ${tripsY.length}번 다녀왔습니다`,
      evidence: [`여행지: ${places.slice(0, 5).join(', ')}`, ...(nations.size > 1 ? [`방문한 나라 ${nations.size}곳`] : []), ...(cost ? [`여행 경비 합계 ${won(cost)}`] : []), `마지막 여행: ${since}일 전 (${lastT.props.place || lastT.title})`],
      soWhat: since >= 90 ? '마지막 여행을 다녀온 지 석 달이 넘었습니다. 가고 싶은 곳을 여행 예정에 추가해 두면 계획을 세우기 쉽습니다.' : '여행마다 사진과 한줄평을 추가해 두면 나중에 다시 보기 좋습니다.' });
  }

  // 운동: 최근 4주간 달리기를 이전 4주와 견준다
  const runs = by('workout').filter(r => r.props.type === '달리기' && r.props.date), w4 = addDays(T, -27), w8 = addDays(T, -55);
  const recent = runs.filter(r => r.props.date >= w4 && r.props.date <= T), before = runs.filter(r => r.props.date >= w8 && r.props.date < w4), kmOf = (l: Rec[]) => l.reduce((s, r) => s + n(r.props.km), 0);
  if (recent.length + before.length >= 3) {
    const a = kmOf(recent), b = kmOf(before), paceOf = (l: Rec[]) => { const k = kmOf(l), m = l.reduce((s, r) => s + n(r.props.min), 0); return k > 0 ? m / k : 0; }, pa = paceOf(recent), pb = paceOf(before), fmtP = (x: number) => `${Math.floor(x)}분 ${String(Math.round((x % 1) * 60)).padStart(2, '0')}초`;
    const last = [...runs].sort((x, y) => String(y.props.date).localeCompare(String(x.props.date)))[0], gap = Math.round((new Date(T).getTime() - new Date(last.props.date).getTime()) / 86400000);
    out.push({ id: 'run', area: '운동', tone: a >= b && recent.length ? 'good' : 'warn', route: 'k/workout', sim: 'run', barDrills: [[w4, T], [w8, addDays(w4, -1)]].map(([x, y], i) => ({ title: i ? '이전 4주의 달리기' : '최근 4주간 달리기', kind: 'workout', sum: 'km', sort: { key: 'date', dir: -1 as const }, filters: [{ key: 'type', op: 'is' as const, value: '달리기' }, { key: 'date', op: 'in' as const, value: `${x}..${y}` }] })), bars: [['최근 4주', Math.round(a * 10) / 10], ['이전 4주', Math.round(b * 10) / 10]],
      finding: recent.length ? `최근 4주 동안 ${recent.length}번, 총 ${a.toFixed(1)}km를 달렸습니다` : `최근 4주 동안 달리기 기록이 없습니다`, evidence: [`이전 4주: ${before.length}번, ${b.toFixed(1)}km`, ...(pa && pb ? [`평균 페이스: ${fmtP(pa)} (이전 4주 ${fmtP(pb)})`] : []), `마지막 달리기: ${gap}일 전`],
      soWhat: !recent.length || gap >= 10 ? '오랫동안 쉬었습니다. 거리를 줄이더라도 이번 주에 한 번 달려 보세요.' : b > 0 && a > b * 1.3 ? '달린 거리가 30% 넘게 늘었습니다. 부상을 예방하려면 일주일에 10% 정도씩 거리를 늘리는 것이 좋다고 알려져 있습니다.' : a < b ? '달린 거리가 줄었습니다. 횟수가 줄었는지, 한 번에 달린 거리가 줄었는지 표에서 확인해 보세요.' : '꾸준히 달리고 있습니다. 지금처럼 달리면서 일주일에 한 번은 길게 달려 보세요.' });
  }

  // 하루 한 문제: 얼마나 풀었고 어디서 틀리는가
  const solved = by('quiz').filter(r => r.props.status && r.props.status !== '풀기 전'), right = solved.filter(r => r.props.status === '맞음');
  if (solved.length >= 2) {
    const types = new Map<string, [number, number]>(); for (const r of solved) { const t = types.get(r.props.type || '기타') || [0, 0]; t[0]++; if (r.props.status === '맞음') t[1]++; types.set(r.props.type || '기타', t); }
    const weak = [...types.entries()].filter(x => x[1][0] > x[1][1]).sort((a, b) => (a[1][1] / a[1][0]) - (b[1][1] / b[1][0]))[0], misses = solved.map(r => r.props.miss as string).filter(Boolean);
    out.push({ id: 'quiz', area: '하루 한 문제', tone: right.length / solved.length >= 0.7 ? 'good' : 'info', route: 'k/quiz', bars: [...types.entries()].map(([t, v]) => [t, v[0]] as [string, number]), barDrills: [...types.keys()].map(t => ({ title: `${t} 문제`, kind: 'quiz', group: 'status', filters: [{ key: 'type', op: 'is' as const, value: t }, { key: 'status', op: 'not' as const, value: '풀기 전' }] })),
      finding: `푼 문제 ${solved.length}개 중 ${right.length}개를 맞혔습니다`, evidence: [...(weak ? [`정답률이 낮은 분야: ${weak[0]} (${weak[1][0]}개 중 ${weak[1][1]}개 정답)`] : []), ...(misses.length ? [`기록해 둔 놓친 점: ${misses.slice(0, 2).join(' / ')}`] : ['놓친 점을 기록한 문제가 없습니다'])],
      soWhat: !misses.length ? '틀린 문제마다 놓친 점을 하나씩 적어 두세요. 다음에 비슷한 문제를 풀 때 도움이 됩니다.' : weak ? `${weak[0]} 문제를 풀기 전에 기록해 둔 놓친 점을 먼저 읽어 보세요. 같은 실수를 반복하는지 확인할 수 있습니다.` : '틀린 문제가 없습니다. 난이도를 높여 보세요.' });
  }

  // 지식: 태그 없는 메모
  const notes = [...by('note'), ...by('clip')], bare = notes.filter(r => !(r.props.tags || []).length);
  if (notes.length >= 3 && bare.length >= 2) out.push({ id: 'tags', area: '지식', tone: 'info', route: 'tags', drills: all3(bare.length, { title: '태그가 없는 메모와 스크랩', ids: bare.map(r => r.id), group: 'kind' }), finding: `메모와 스크랩 ${notes.length}건 중 ${bare.length}건에 태그가 없습니다`, evidence: bare.slice(0, 3).map(r => r.title),
    soWhat: '태그가 없으면 나중에 주제별로 모아 보기 어렵습니다. 기록을 열고 클로드에게 태그 추천을 요청해 보세요.' });

  // 제텔카스텐: 어디에도 연결되지 않은 영구 메모와 오래된 임시 메모(고아 메모)
  let lix: ReturnType<typeof linkIndex> | null = null; const links = () => lix ??= linkIndex(recs); // 연결 색인은 필요할 때 한 번만 만든다
  const zk = by('note');
  if (zk.length >= 3) {
    const o = orphanNotes(zk, links(), T), n1 = o.perm.length, n2 = o.stale.length;
    if (n1 + n2 > 0) {
      const d1: DrillSpec = { title: '연결되지 않은 영구 메모', ids: o.perm.map(r => r.id), route: 'k/note', note: '다른 기록과 서로 연결되지 않은 영구 메모입니다.' }, d2: DrillSpec = { title: `${STALE_DAYS}일이 지난 임시 메모`, ids: o.stale.map(r => r.id), route: 'k/note', note: '영구 메모로 다듬거나 다른 메모에 합치거나 삭제해야 하는 메모입니다.' };
      out.push({ id: 'orphan', area: '제텔카스텐', tone: n1 + n2 >= 3 ? 'warn' : 'info', route: 'k/note', bars: [['영구 메모', n1], ['임시 메모', n2]], barDrills: [n1 ? d1 : null, n2 ? d2 : null],
        finding: n1 && n2 ? `연결되지 않은 영구 메모가 ${n1}건, ${STALE_DAYS}일이 지난 임시 메모가 ${n2}건 있습니다` : n1 ? `어디에도 연결되지 않은 영구 메모가 ${n1}건 있습니다` : `${STALE_DAYS}일이 넘도록 정리하지 않은 임시 메모가 ${n2}건 있습니다`,
        evidence: [...o.perm.slice(0, 2).map(r => `${r.title} (영구 메모, 연결 없음)`), ...o.stale.slice(0, 2).map(r => `${r.title} (임시 메모, ${md(String(r.props.date || T))}에 작성)`)], drills: [...o.perm.slice(0, 2).map(() => d1), ...o.stale.slice(0, 2).map(() => d2)],
        soWhat: n1 ? '영구 메모를 다른 메모와 연결하면 다시 읽게 됩니다. 메모를 열어 본문에 관련된 기록의 [[제목]]을 입력하거나, 클로드에게 관련된 메모를 찾아 달라고 요청해 보세요.' : '오래된 임시 메모는 메모 화면의 ‘임시 메모 정리하기’에서 하나씩 영구 메모로 다듬거나 삭제하세요.' });
    }
  }

  // 출처: 스크랩과 자료실 가운데 메모로 옮긴 것. 세 건 넘게 모였고 아직 옮기지 않은 것이 있을 때만 낸다
  if (kinds.has('note') && !kinds.get('note')!.hidden) {
    const src = sourceStats(recs, links()).filter(x => x.total >= 3 && x.left.length > 0 && !kinds.get(x.kind)?.hidden), nm = (k: string) => kinds.get(k)?.name || k;
    if (src.length) {
      const top = src[0], dOf = (x: typeof top): DrillSpec => ({ title: `메모로 옮기지 않은 ${nm(x.kind)}`, ids: x.left.map(r => r.id), route: 'k/' + x.kind, note: '기록을 열어 이 기록으로 메모 만들기를 누르면 출처가 연결된 문헌 메모를 만들 수 있습니다.' });
      out.push({ id: 'sources', area: '지식', tone: 'info', route: 'k/' + top.kind, bars: src.flatMap(x => [[`${nm(x.kind)}: 옮김`, x.moved], [`${nm(x.kind)}: 옮기지 않음`, x.left.length]] as [string, number][]), barDrills: src.flatMap(x => [null, dOf(x)]),
        finding: src.map(x => `${nm(x.kind)} ${x.total}건 중 ${x.moved}건을 메모로 옮겼습니다`).join('. '), evidence: top.left.slice(0, 3).map(r => `${r.title} (메모로 옮기지 않음)`), drills: top.left.slice(0, 3).map(() => dOf(top)),
        soWhat: '글을 모아 두기만 하면 다시 읽지 않게 됩니다. 기록을 열어 이 기록으로 메모 만들기를 누르고, 얻은 내용을 내 말로 한두 줄 적어 보세요.' });
    }
  }

  // 다시 보기: 최근 7일에 본 수와 결과, 자주 잊는 기록. 근거가 모자라면(본 수가 적고 자주 잊는 기록도 적으면) 내지 않는다
  const rs = revisitStats(recs, T), enough = rs.week >= REVISIT_MIN_WEEK, forgot = rs.forgot.length >= REVISIT_MIN_FORGOT ? rs.forgot : [];
  if (enough || forgot.length) {
    const g = rs.grades, pct = rs.week ? Math.round(g.good / rs.week * 100) : 0;
    const fd: DrillSpec = { title: '자주 잊는 기록', ids: forgot.map(x => x.rec.id), group: 'kind', note: '다시 보기에서 ‘잊음’을 두 번 이상 선택한 기록입니다.' }, gd = (title: string, l: string[]): DrillSpec | null => l.length ? { title, ids: l, group: 'kind' } : null;
    out.push({ id: 'revisit', area: '다시 보기', tone: forgot.length ? 'warn' : pct >= 70 ? 'good' : 'info',
      ...(enough ? { bars: [['기억남', g.good], ['가물가물', g.hard], ['잊음', g.again]] as [string, number][], barDrills: [gd('최근 7일에 기억난 기록', rs.ids.good), gd('최근 7일에 가물가물했던 기록', rs.ids.hard), gd('최근 7일에 잊은 기록', rs.ids.again)] } : {}),
      finding: enough ? `최근 7일 동안 다시 보기 ${rs.week}건 중 ${g.good}건(${pct}%)을 기억했습니다` : `다시 보기에서 자주 잊는 기록이 ${forgot.length}건 있습니다`,
      evidence: [...(enough ? [`다시 본 날 ${rs.days}일, 잊은 기록 ${g.again}건`] : []), ...forgot.slice(0, 3).map(x => `${x.rec.title || '제목 없음'} (잊음 ${x.n}번)`)],
      drills: [...(enough ? [gd('최근 7일에 다시 본 기록', rs.seen)] : []), ...forgot.slice(0, 3).map(() => fd)],
      soWhat: forgot.length ? '자주 잊는 기록은 내 말로 한 줄 요약을 추가하거나 다른 메모와 [[제목]]으로 연결해 보세요. 내용을 떠올리는 데 도움이 됩니다.' : pct >= 70 ? '지금 간격이 잘 맞습니다. 하루 한도 안에서 계속해 보세요.' : '가물가물한 기록이 많으면 하루 한도를 줄여 한 건씩 천천히 떠올려 보세요.' });
  }

  // 핵심 3가지: 최근 2주의 완료율, 예상한 시간과 실제로 쓴 시간
  const fc = by('focus'), fr = focusRate(fc, T), inDays = (a: string, b: string) => ({ key: 'date', op: 'in' as const, value: `${a}..${b}` });
  if (fr) {
    const pct = Math.round(fr.done / fr.total * 100), miss = fr.total - fr.done;
    out.push({ id: 'focus-rate', area: '핵심 3가지', tone: pct >= 70 ? 'good' : pct < 50 ? 'warn' : 'info', route: 'k/focus', bars: [['완료', fr.done], ['미완료', miss]],
      barDrills: [{ title: '끝낸 핵심 업무', kind: 'focus', filters: [inDays(fr.from, fr.to), { key: 'status', op: 'is', value: '@done' }] }, miss ? { title: '못 끝낸 핵심 업무', kind: 'focus', filters: [inDays(fr.from, fr.to), left] } : null],
      finding: `최근 2주 동안 핵심 업무 ${fr.total}건 중 ${fr.done}건을 끝냈습니다 (완료율 ${pct}%)`, evidence: [`계획을 세운 날 ${fr.days}일`, ...(fr.whys.length ? [`자주 적은 못 끝낸 이유: ${fr.whys.slice(0, 2).map(w => w[0]).join(' / ')}`] : miss ? ['못 끝낸 이유를 적은 기록이 없습니다'] : [])], drills: [{ title: '최근 2주의 핵심 업무', kind: 'focus', group: 'status', filters: [inDays(fr.from, fr.to)] }, miss && fr.whys.length ? { title: '못 끝낸 핵심 업무', kind: 'focus', filters: [inDays(fr.from, fr.to), left] } : null],
      soWhat: pct >= 70 ? '세 가지 중 대부분을 끝내고 있습니다. 지금처럼 하루에 세 개를 넘지 않게 고르세요.' : fr.whys.length ? `가장 자주 적은 못 끝낸 이유는 "${fr.whys[0][0]}"입니다. 같은 이유가 반복되면 일을 더 작게 나누거나 예상 시간을 늘려 보세요.` : '못 끝낸 날에는 하루 마무리에서 이유를 한 줄 적어 두세요. 이유가 쌓이면 계획을 방해하는 일이 무엇인지 알 수 있습니다.' });
  }
  const ft = focusTimes(fc), ftAll = ft[0];
  if (ftAll && ftAll.n >= 4) {
    // 예상보다 가장 오래 걸리는 묶음(태그나 프로젝트)을 찾는다. 없으면 전체로 말한다
    const worst = ft.slice(1).filter(g => g.ratio >= 1.25).sort((a, b) => b.ratio - a.ratio)[0], g = worst || ftAll, over = Math.round((g.ratio - 1) * 100), name = g.by === 'all' ? '핵심 업무' : g.by === 'tag' ? `${g.name} 태그가 붙은 일` : `${g.name} 프로젝트에 속한 일`;
    const base = [{ key: 'status', op: 'is' as const, value: '@done' }, { key: 'spent', op: 'gte' as const, value: '1' }, { key: 'est', op: 'gte' as const, value: '1' }], dOf = (x: typeof g): DrillSpec => ({ title: x.by === 'all' ? '시간을 잰 핵심 업무' : `${x.name}: 시간을 잰 핵심 업무`, kind: 'focus', sum: 'spent', filters: [...base, ...(x.by === 'tag' ? [{ key: 'tags', op: 'has' as const, value: x.name }] : x.by === 'proj' ? [{ key: 'proj', op: 'has' as const, value: x.name }] : [])] });
    const groups = ft.slice(1).sort((a, b) => b.ratio - a.ratio).slice(0, 4);
    out.push({ id: 'focus-time', area: '핵심 3가지', tone: over >= 25 ? 'warn' : Math.abs(over) < 10 ? 'good' : 'info', route: 'k/focus', ...(groups.length ? { bars: groups.map(x => [x.name, Math.round(x.ratio * 100)] as [string, number]), barDrills: groups.map(dOf) } : {}),
      finding: over >= 10 ? `${josa(name, '은')} 예상보다 평균 ${over}% 오래 걸립니다` : over <= -10 ? `${josa(name, '은')} 예상보다 평균 ${-over}% 빨리 끝납니다` : `${josa(name, '은')} 예상한 시간과 거의 비슷하게 걸립니다`,
      evidence: [`${g.n}건의 예상 시간 ${minText(g.est)}, 실제 걸린 시간 ${minText(g.spent)}`, ...(g !== ftAll ? [`전체 ${ftAll.n}건의 예상 시간 ${minText(ftAll.est)}, 실제 걸린 시간 ${minText(ftAll.spent)}`] : []), ...(groups.length ? ['막대는 예상 시간을 100으로 했을 때 실제 걸린 시간을 나타냅니다'] : [])], drills: [dOf(g), ...(g !== ftAll ? [dOf(ftAll)] : [])],
      soWhat: over >= 25 && g.next > g.usual ? `다음에는 ${minText(g.usual)} 대신 ${minText(g.next)}을 잡으세요. 이런 일에 가장 자주 예상한 시간은 ${minText(g.usual)}이지만 실제로는 그보다 오래 걸렸습니다.` : over <= -25 && g.next < g.usual ? `시간을 넉넉하게 잡고 있습니다. ${minText(g.usual)} 대신 ${minText(g.next)}을 잡으면 남는 시간에 다른 일을 할 수 있습니다.`
        : over >= 10 ? '조금 더 걸리는 편입니다. 일정이 빠듯한 날에는 핵심 업무 사이에 여유를 두세요.' : over <= -10 ? '조금 빨리 끝나는 편입니다. 지금 기준대로 잡아도 무리가 없습니다.' : '예상이 잘 맞습니다. 지금 기준대로 시간을 잡으면 됩니다.' });
  }

  // 업무: 회신을 기준 일수(설정, 기본 3일)보다 오래 기다리는 업무. 요청한 날을 적은 것만 근거로 쓴다(만든 날로 짐작한 것은 내지 않는다)
  const wk = kinds.get('wtask'), lim = o.waitDays || WAIT_DAYS, waits = wk && !wk.hidden ? waitingList(by('wtask'), T, lim).filter(w => w.over && !w.guess) : [];
  if (waits.length) {
    const top = waits[0], whoOf = (r: Rec) => String(r.props.waitWho || '').trim() || '상대 미정', cnt = new Map<string, number>(); for (const w of waits) cnt.set(whoOf(w.rec), (cnt.get(whoOf(w.rec)) || 0) + 1);
    const drill: DrillSpec = { title: `회신을 ${lim}일 넘게 기다리고 있는 업무`, ids: waits.map(w => w.rec.id), route: 'k/wtask', note: `상태가 ${WAIT}이고 요청한 지 ${lim}일이 지난 업무입니다.` }, many = [...cnt].sort((a, b) => b[1] - a[1]);
    out.push({ id: 'wait', area: '업무', tone: 'warn', route: 'k/wtask', ...(many.length >= 2 ? { bars: many.slice(0, 5), barDrills: many.slice(0, 5).map(([w]) => ({ ...drill, title: `${w}의 회신을 기다리는 업무`, ids: waits.filter(x => whoOf(x.rec) === w).map(x => x.rec.id) })) } : {}),
      finding: `회신을 ${lim}일 넘게 기다리고 있는 업무가 ${waits.length}건 있습니다`, evidence: waits.slice(0, 3).map(w => `${w.rec.title}: ${whoOf(w.rec)}, ${md(w.since)}에 요청, ${w.days}일째`), drills: waits.slice(0, 3).map(() => drill),
      soWhat: `가장 오래 기다린 "${top.rec.title}"(${top.days}일째)부터 다시 요청하세요. 업무를 열어 다시 요청함을 누르면 요청한 날이 오늘로 바뀌고 본문에 기록이 남습니다.${waits.length >= 3 ? ' 같은 상대에게 여러 건의 회신을 기다리고 있다면 한 번에 묶어 요청하는 편이 빠릅니다.' : ''}` });
  }

  // 요리: 유통기한이 임박한 재료, 버린 재료의 비율, 자주 해 먹는 요리와 점수 높은 요리
  const foods = by('food'), near = foods.filter(inStock).map(r => [r, expiry(r.props.date, T)] as const).filter(x => ['over', 'today', 'soon'].includes(x[1].tone)).sort((a, b) => a[1].days! - b[1].days!);
  if (near.length) {
    const over = near.filter(x => x[1].tone === 'over').length, est = near.filter(x => x[0].props.est).length;
    out.push({ id: 'expire', area: '요리', tone: 'warn', route: 'k/food', drills: Array.from({ length: Math.min(4, near.length) }, () => ({ title: '유통기한이 임박했거나 지난 재료', ids: near.map(x => x[0].id), route: 'k/food' })), finding: over ? `유통기한이 지난 재료가 ${over}개${near.length > over ? `, 사흘 안에 끝나는 재료가 ${near.length - over}개` : ''} 있습니다` : `3일 안에 유통기한이 지나는 재료가 ${near.length}개 있습니다`,
      evidence: [...near.slice(0, 4).map(([r, e]) => `${r.title} (${e.label}${r.props.est ? ', 추정' : ''})`), ...(est ? [`${est}개는 분류별 평균 보관일로 계산한 추정 날짜입니다`] : [])],
      soWhat: over ? '유통기한이 지난 재료는 상태를 확인하고 버릴지 정해 주세요. 버린 재료는 재료 화면에서 버림으로 바꿔 주세요. 유통기한이 임박해 남은 재료는 오늘 저녁 메뉴에 먼저 추천합니다.' : '이 재료를 오늘 저녁 메뉴에 먼저 추천합니다. 오늘 집에서 먹지 않는다면 냉동할 수 있는 재료는 냉동해 두세요.' });
  }
  const ended = foods.filter(r => r.props.state === '다 씀' || r.props.state === '버림'), tossed = ended.filter(r => r.props.state === '버림');
  if (ended.length >= 4) {
    const pct = Math.round(tossed.length / ended.length * 100), cm = new Map<string, number>(); for (const r of tossed) cm.set(r.props.cat || '기타', (cm.get(r.props.cat || '기타') || 0) + 1);
    const top = [...cm.entries()].sort((a, b) => b[1] - a[1])[0];
    out.push({ id: 'waste', area: '요리', tone: pct >= 25 ? 'warn' : tossed.length ? 'info' : 'good', route: 'k/food', drills: [{ title: tossed.length ? '버린 재료' : '다 쓴 재료', kind: 'food', filters: [{ key: 'state', op: 'is', value: tossed.length ? '버림' : '다 씀' }], ...(tossed.length ? { group: 'cat' } : {}) }], finding: tossed.length ? `다 쓰거나 버린 재료 ${ended.length}개 중 ${tossed.length}개(${pct}%)를 버렸습니다` : `재료 ${ended.length}개를 버리지 않고 모두 썼습니다`,
      evidence: tossed.length ? [`버린 재료: ${tossed.slice(0, 5).map(r => r.title).join(', ')}`, ...(top && top[1] >= 2 ? [`가장 많이 버린 재료의 분류: ${top[0]} (${top[1]}개)`] : [])] : [`다 사용한 재료 ${ended.length}개`],
      soWhat: !tossed.length ? '지금처럼 유통기한이 임박한 재료부터 쓰면 됩니다.' : top && top[1] >= 2 ? `${josa(top[0], '은')} 한 번에 사는 양을 줄이거나, 사 온 날 바로 손질해 냉동해 두세요.` : '버린 재료가 다시 장보기 목록에 올라오면 작은 포장으로 사 보세요.' });
  }
  const recipes = by('recipe'), times = (r: Rec) => ((r.props.cooked as string[]) || []).length, cookedAll = recipes.reduce((s, r) => s + times(r), 0);
  if (recipes.length >= 2 && cookedAll >= 3) {
    const often = [...recipes].filter(r => times(r) > 0).sort((a, b) => times(b) - times(a)), best = recipes.filter(r => r.props.rating != null).sort((a, b) => n(b.props.rating) - n(a.props.rating)), never = recipes.filter(r => !times(r));
    out.push({ id: 'cook', area: '요리', tone: 'info', route: 'k/recipe', finding: `가장 자주 해 먹은 요리는 ${often[0].title}입니다 (${times(often[0])}번)`,
      evidence: [`자주 해 먹은 요리: ${often.slice(0, 3).map(r => `${r.title} ${times(r)}번`).join(', ')}`, ...(best.length ? [`맛 점수가 높은 요리: ${best.slice(0, 3).map(r => `${r.title} ${r.props.rating}점`).join(', ')}`] : []), ...(never.length ? [`아직 만들지 않은 레시피 ${never.length}개`] : [])],
      soWhat: best.length && times(best[0]) === 0 ? `${best[0].title}은 점수가 높은데 아직 해 먹은 기록이 없습니다. 이번 주 저녁으로 정해 보세요.` : never.length ? `저장만 해 둔 레시피가 ${never.length}개 있습니다. 재료가 겹치는 것부터 오늘 저녁으로 정해 보세요.` : '자주 해 먹는 요리의 재료는 떨어지기 전에 장보기 목록에 넣어 두면 편합니다.' });
  }

  const rank = { warn: 0, info: 1, good: 2 };
  return out.sort((a, b) => rank[a.tone] - rank[b.tone]);
}
