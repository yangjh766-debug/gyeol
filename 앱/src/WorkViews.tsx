// 업무 공간의 화면: 오늘 화면의 업무 카드(틀은 pages.tsx의 카드 목록이 그리고 여기서는 내용만), 회신 대기의 버튼, 기록 창의 프로젝트 화면과 반복 업무 묶음.
// 계산은 workday.ts에 있다. 프로젝트의 숫자는 새로 세지 않고 계산 칸(rollupsOf)과 프로젝트 색인(projectsNow)에서 꺼낸다. 숫자를 누르면 그 숫자를 이루는 기록이 열린다(openDrill)
import { ReactNode } from 'react';
import { Filter, fmt, isDone, josa, Rec, Rollup, today, wday } from './model';
import { addDays } from './chores';
import { addRec, batchEdit, dateEnv, patchRec, projectsNow, recsOf, rollupsOf, S, showToast, useV } from './store';
import { hourLabel, prefsOf } from './prefs';
import { periodRange } from './query';
import { rollText, rollupDrill } from './rollup';
import { askAgainPatch, dueText, packPlan, packProgress, projectView, replyPatch, WAIT, Wait, waitingList, waitText, workToday } from './workday';
import { CLOSE_PACK, WEEKLY_PACK } from './work';
import type { DrillSpec } from './drill';
import { Ck, Empty, openDrill, openRec, vt } from './ui';
import { KnowGroups, projectKnowOf } from './StitchViews';

const tk = () => S.kinds.get('wtask');
const lastOpt = () => tk()?.props.find(p => p.key === 'status')?.options?.slice(-1)[0] || '완료';
const notWait: Filter = { key: 'status', op: 'not', value: WAIT }, notDone: Filter = { key: 'status', op: 'not', value: '@done' };

/* ---------- 오늘 화면의 업무 ---------- */
export function workState() {
  const T = today(), p = prefsOf(S.settings), weekEnd = periodRange('@week', dateEnv())[1], tasks = recsOf('wtask'), { due, week } = workToday(tasks, tk(), T, weekEnd);
  const waits = waitingList(tasks, T, p.work.waitDays), pk = S.kinds.get('wproject'), projects = recsOf('wproject').filter(r => !isDone(pk, r));
  const packs = recsOf('wpack').map(r => ({ rec: r, plan: packPlan(r, T, p.weekStart, tasks) }));
  return { T, weekEnd, due, week, waits, over: waits.filter(w => w.over), limit: p.work.waitDays, projects, packs };
}
export type WorkState = ReturnType<typeof workState>;
export const dueDrill = (T: string): DrillSpec => ({ title: '오늘 할 업무', kind: 'wtask', filters: [{ key: 'date', op: 'in', value: '..' + T }, notDone, notWait], sort: { key: 'date', dir: 1 }, note: '기한이 오늘이거나 지난 업무입니다. 회신을 기다리는 업무와 완료한 업무는 제외했습니다.' });
export const weekDrill = (T: string, end: string): DrillSpec => ({ title: '이번 주 마감', kind: 'wtask', filters: [{ key: 'date', op: 'in', value: `${addDays(T, 1)}..${end}` }, notDone, notWait], sort: { key: 'date', dir: 1 } });
export const waitDrill = (): DrillSpec => ({ title: '회신 대기', kind: 'wtask', filters: [{ key: 'status', op: 'is', value: WAIT }], sort: { key: 'asked', dir: 1 } });
export const overDrill = (s: WorkState): DrillSpec => ({ title: `회신을 ${s.limit}일 넘게 기다리는 업무`, ids: s.over.map(w => w.rec.id), route: 'k/wtask', note: `요청한 날부터 ${s.limit}일이 지났습니다. 기준 일수는 설정의 기록 메뉴에서 바꿀 수 있습니다.` });
export const projDrill = (): DrillSpec => ({ title: '진행 중인 프로젝트', kind: 'wproject', filters: [notDone], sort: { key: 'date', dir: 1 } });

const complete = (r: Rec) => { vt(() => patchRec(r.id, { props: { status: lastOpt() } }, { undo: true })); showToast(`${r.title}: 완료`, true); };
const more = (n: number, shown: number, label: string, spec: DrillSpec) => n > shown ? <button className="radd" onClick={e => openDrill(spec, e)}>{label} {n}건 모두 보기</button> : null;
const TaskRow = ({ r, note }: { r: Rec; note: string }) => <div className="trow"><Ck on={false} later label="완료로 표시" onToggle={() => complete(r)} /><button className="o" onClick={() => openRec(r.id)}><b>{r.title}</b><small>{note}</small></button></div>;

export function DueBody({ s }: { s: WorkState }) {
  if (!s.due.length) return <div className="from">{recsOf('wtask').length ? '오늘까지 해야 하는 업무가 없습니다.' : '업무에 기한을 입력하면 기한이 오늘이거나 지난 업무가 여기에 표시됩니다.'}</div>;
  return <>{s.due.slice(0, 6).map(r => <TaskRow key={r.id} r={r} note={[dueText(r.props.date, s.T), r.props.proj, r.props.who].filter(Boolean).join(', ')} />)}{more(s.due.length, 6, '업무', dueDrill(s.T))}</>;
}
export function WeekBody({ s }: { s: WorkState }) {
  if (!s.week.length) return <div className="from">이번 주가 기한인 업무가 없습니다.</div>;
  return <>{s.week.slice(0, 6).map(r => <TaskRow key={r.id} r={r} note={[`${wday(r.props.date)}요일, ${fmt(r.props.date)}까지`, r.props.proj].filter(Boolean).join(', ')} />)}{more(s.week.length, 6, '업무', weekDrill(s.T, s.weekEnd))}</>;
}

// 회신 대기의 두 버튼. 다시 요청함은 요청한 날을 오늘로 바꾸고 본문에 한 줄 남기며, 회신 받음은 상태를 진행 중으로 돌린다
export function WaitButtons({ r }: { r: Rec }) {
  const T = today(), opts = tk()?.props.find(p => p.key === 'status')?.options || [];
  return <span className="wbtn"><button className="btn sm" onClick={() => { const x = askAgainPatch(r, T); patchRec(r.id, x, { undo: true }); showToast(`${r.title}: 다시 요청했습니다. ${fmt(T)}부터 다시 셉니다`, true); }}>다시 요청함</button>
    <button className="btn sm" onClick={() => { const x = replyPatch(r, T, opts); vt(() => patchRec(r.id, x, { undo: true })); showToast(`${r.title}: 회신을 받았습니다. ${x.props.status}으로 바꿨습니다`, true); }}>회신 받음</button></span>;
}
const WaitRow = ({ w }: { w: Wait }) => <div className="trow wrow" {...(w.over ? { 'data-over': '' } : {})}><button className="o" onClick={() => openRec(w.rec.id)}><b>{w.rec.title}</b><small>{[w.rec.props.waitWho || '상대 미정', waitText(w), w.rec.props.proj].filter(Boolean).join(', ')}</small></button><WaitButtons r={w.rec} /></div>;
export function WaitBody({ s }: { s: WorkState }) {
  if (!s.waits.length) return <div className="from">회신을 기다리는 업무가 없습니다. 빠른 입력에 "회신 대기: 감사 자료 요청, A회계법인"처럼 입력하면 회신을 기다리는 상대와 요청한 날이 함께 기록됩니다.</div>;
  return <>{s.over.length ? <div className="from">{s.limit}일 넘게 기다린 업무를 위에 두었습니다. <button className="dk wnum" aria-label={`${s.limit}일 넘게 기다린 업무 ${s.over.length}건, 목록 보기`} onClick={e => openDrill(overDrill(s), e)}>{s.over.length}건 보기</button></div> : null}
    {s.waits.slice(0, 5).map(w => <WaitRow key={w.rec.id} w={w} />)}{more(s.waits.length, 5, '회신 대기', waitDrill())}</>;
}

// 진행 중인 프로젝트: 진행률(계산 칸)과 다음 마감(프로젝트 색인)
const rateDef = (): Rollup | undefined => S.kinds.get('wproject')?.rollups?.find(d => d.fn === 'rate' && d.from === 'wtask');
function Rate({ p, d }: { p: Rec; d: Rollup }) {
  const v = rollupsOf('wproject')?.get(p.id)?.[d.key] ?? null, t = rollText(d, v, S.kinds);
  return <button className="dk prate" aria-label={`${p.title} ${d.name} ${t || '없음'}, 업무 보기`} onClick={e => openDrill(rollupDrill(d, p, S.kinds), e)}><span>{t || '업무 없음'}</span><i className="wbar" style={{ '--p': v == null ? 0 : Number(v) } as any} /></button>;
}
export function ProjBody({ s }: { s: WorkState }) {
  const ix = projectsNow(), d = rateDef(), T = s.T;
  if (!s.projects.length) return <div className="from">진행 중인 프로젝트가 없습니다.</div>;
  return <>{s.projects.slice(0, 5).map(p => { const v = projectView(p, ix, tk(), T, s.limit), nx = v.next;
    return <div key={p.id} className="trow prow"><button className="o" onClick={() => openRec(p.id)}><b>{p.title}</b><small>{nx ? `다음 마감 ${dueText(nx.date, T)}: ${nx.recs[0].title}${nx.recs.length > 1 ? ` 외 ${nx.recs.length - 1}건` : ''}` : p.props.date ? `프로젝트 마감 ${fmt(p.props.date)}` : '기한이 있는 업무 없음'}</small></button>{d ? <Rate p={p} d={d} /> : null}</div>; })}
    {more(s.projects.length, 5, '프로젝트', projDrill())}</>;
}

// 오늘과 최근 이레의 회의록과 결정 기록
export function meetState(T: string) {
  const from = addDays(T, -7), day = (r: Rec) => String(r.props.date || '');
  const meets = recsOf('meeting').filter(r => day(r) >= from && day(r) <= T).sort((a, b) => day(b).localeCompare(day(a)) || b.createdAt - a.createdAt);
  const decs = recsOf('wdecision').filter(r => day(r) >= from && day(r) <= T).sort((a, b) => day(b).localeCompare(day(a)) || b.createdAt - a.createdAt);
  return { meets, decs, today: meets.filter(r => day(r) === T).length, from };
}
export function MeetBody({ T }: { T: string }) {
  const m = meetState(T), row = (r: Rec, kind: string) => <button key={r.id} className="lk" onClick={() => openRec(r.id)}><b>{r.title || '제목 없음'}</b><span>{[kind, r.props.date === T ? '오늘' : fmt(r.props.date)].join(', ')}</span></button>;
  if (!m.meets.length && !m.decs.length) return <div className="from">최근 7일 동안 작성한 회의록과 결정 기록이 없습니다.</div>;
  return <>{m.meets.slice(0, 4).map(r => row(r, '회의록'))}{m.decs.slice(0, 4).map(r => row(r, '결정'))}
    <div className="btns">{m.meets.length ? <button className="btn sm q" onClick={e => openDrill({ title: '최근 7일간의 회의록', kind: 'meeting', filters: [{ key: 'date', op: 'in', value: `${m.from}..${T}` }] }, e)}>회의록 {m.meets.length}건</button> : null}
      {m.decs.length ? <button className="btn sm q" onClick={e => openDrill({ title: '최근 7일간의 결정 기록', kind: 'wdecision', filters: [{ key: 'date', op: 'in', value: `${m.from}..${T}` }] }, e)}>결정 기록 {m.decs.length}건</button> : null}</div></>;
}

/* ---------- 반복 업무 묶음 ---------- */
// 묶음을 이번 기간으로 실행한다. 이미 만든 항목은 다시 만들지 않는다. 실행 취소 한 번으로 모두 지워진다
export function startPack(pack: Rec): number {
  const plan = packPlan(pack, today(), prefsOf(S.settings).weekStart, [...S.recs.values()].filter(r => r.kind === 'wtask'));
  if (!plan.items.length) { showToast('본문에 항목을 목록으로 적어 주세요. 예: - 매출 마감, 2일, 팀'); return 0; }
  if (!plan.add.length) { showToast(`${plan.period.label}의 업무가 이미 모두 추가되어 있습니다`); return 0; }
  batchEdit(() => { for (const x of plan.add) addRec(x.kind, { title: x.title, body: x.body, props: x.props }); });
  showToast(`${pack.title}: ${plan.period.label} 업무 ${plan.add.length}건을 추가했습니다`, true); return plan.add.length;
}
const runDrill = (pack: Rec, plan: ReturnType<typeof packPlan>): DrillSpec => ({ title: `${pack.title}, ${plan.period.label}`, ids: [...plan.had].sort((a, b) => String(a.props.date).localeCompare(String(b.props.date))).map(r => r.id), route: 'k/wtask' });
function PackLine({ pack, plan }: { pack: Rec; plan: ReturnType<typeof packPlan> }) {
  const pr = packProgress(plan.had, tk()), started = plan.had.length > 0;
  return <div className="trow prow"><button className="o" onClick={() => openRec(pack.id)}><b>{pack.title || '제목 없음'}</b><small>{[pack.props.cycle || '매월', `${plan.period.label} 업무`, started ? `${pr.total}건 중 ${pr.done}건 완료` : '아직 시작하지 않음'].join(', ')}</small></button>
    {started ? <button className="dk prate" aria-label={`${pack.title} 진행률, 업무 보기`} onClick={e => openDrill(runDrill(pack, plan), e)}><span>{Math.round(pr.done / pr.total * 100)}%</span><i className="wbar" style={{ '--p': pr.done / pr.total } as any} /></button>
      : <button className="btn sm" disabled={!plan.items.length} onClick={() => startPack(pack)}>{plan.period.start}</button>}</div>;
}
export const packNow = (s: WorkState): boolean => s.packs.some(x => x.plan.items.length > 0 && !x.plan.had.length);
export function PackBody({ s }: { s: WorkState }) {
  const addSamples = () => { batchEdit(() => { addRec('wpack', { title: '월 결산', body: CLOSE_PACK, props: { cycle: '매월', of: '지난 기간', auto: false, tags: ['결산'] } }); addRec('wpack', { title: '주간 보고', body: WEEKLY_PACK, props: { cycle: '매주', of: '지난 기간', auto: false, tags: [] } }); }); showToast('반복 업무 예시 두 가지를 추가했습니다. 묶음을 열어 항목을 수정할 수 있습니다.', true); };
  const blank = () => { const r = addRec('wpack', { title: '새 반복 업무', body: '- 첫 번째 항목, 0일, 나\n- 두 번째 항목, 2일, 팀\n', props: { cycle: '매월', of: '이번 기간', auto: false, tags: [] } }); openRec(r.id); };
  if (!s.packs.length) return <><div className="from">월 결산처럼 매번 하는 같은 업무를 묶어 두면 버튼 하나로 해당 기간의 업무를 한 번에 만들고 진행률을 확인할 수 있습니다.</div><div className="btns"><button className="btn" onClick={addSamples}>예시 묶음 추가</button><button className="btn q" onClick={blank}>새 묶음</button></div></>;
  return <>{s.packs.map(x => <PackLine key={x.rec.id} pack={x.rec} plan={x.plan} />)}</>;
}

/* ---------- 기록 창: 업무의 회신 대기 ---------- */
export function WaitBox({ rec }: { rec: Rec }) {
  useV();
  if (rec.kind !== 'wtask' || rec.props.status !== WAIT) return null;
  const w = waitingList([rec], today(), prefsOf(S.settings).work.waitDays)[0];
  return <div className="quiz-q rbox wbox" {...(w.over ? { 'data-over': '' } : {})}><div className="sec-t">회신 대기</div>
    <div className="from">{w.rec.props.waitWho ? `${w.rec.props.waitWho}의 회신을 ` : '회신을 '}{w.guess ? `기다리고 있습니다. 요청한 날이 입력되지 않아 만든 날(${fmt(w.since)})부터 셉니다. ${w.days}일째입니다.` : `${fmt(w.since)}부터 ${w.days}일째 기다리고 있습니다.`}{w.over ? ` 기준인 ${prefsOf(S.settings).work.waitDays}일을 넘어 오늘 화면 상단에 표시됩니다.` : ''}</div>
    <div className="btns"><WaitButtons r={rec} /></div></div>;
}

/* ---------- 기록 창: 프로젝트 화면 ---------- */
function Group({ title, n, spec, children }: { title: string; n: number; spec: DrillSpec | null; children?: ReactNode }) {
  return <div className="pgrp"><div className="pgh"><b>{title}</b>{spec ? <button className="dk wnum" aria-label={`${title} ${n}건, 목록 보기`} onClick={e => openDrill(spec, e)}>{n}건</button> : <span>{n}건</span>}</div>{children}</div>;
}
export function ProjectBox({ rec, before }: { rec: Rec; before: () => void }) {
  useV();
  const T = today(), lim = prefsOf(S.settings).work.waitDays, v = projectView(rec, projectsNow(), tk(), T, lim), d = rateDef(), ru = rollupsOf('wproject')?.get(rec.id);
  const open = (id: string) => { before(); openRec(id); }, byProj: Filter = { key: 'proj', op: 'is', value: rec.title }, total = v.open.length + v.done.length;
  const list = (rs: Rec[], max = 5) => <>{rs.slice(0, max).map(r => <button key={r.id} className="lk" onClick={() => open(r.id)}><b>{r.title || '제목 없음'}</b><span>{[r.props.date ? (r.kind === 'wtask' ? dueText(r.props.date, T) : fmt(r.props.date)) : '', r.kind === 'wtask' ? r.props.who : ''].filter(Boolean).join(', ')}</span></button>)}{rs.length > max ? <p className="note-ex">외 {rs.length - max}건</p> : null}</>;
  if (!rec.title) return null;
  return <div className="quiz-q rbox pbox">
    <div className="sec-t">프로젝트 한눈에 보기</div>
    <div className="wstat">
      {d ? <span><button className="dk" aria-label={`진행률 ${rollText(d, ru?.[d.key] ?? null, S.kinds) || '없음'}, 업무 보기`} onClick={e => openDrill(rollupDrill(d, rec, S.kinds), e)}><b>{rollText(d, ru?.[d.key] ?? null, S.kinds) || '없음'}</b>진행률</button><i className="wbar" style={{ '--p': Number(ru?.[d.key] ?? 0) } as any} /></span> : null}
      <span><button className="dk" aria-label={`남은 업무 ${v.open.length}건, 목록 보기`} onClick={e => openDrill({ title: `${rec.title}, 남은 업무`, kind: 'wtask', filters: [byProj, notDone], sort: { key: 'date', dir: 1 } }, e)}><b>{v.open.length}<i>건</i></b>남은 업무</button></span>
      <span><button className="dk" aria-label={`회신 대기 ${v.waits.length}건, 목록 보기`} onClick={e => openDrill({ title: `${rec.title}, 회신 대기`, kind: 'wtask', filters: [byProj, { key: 'status', op: 'is', value: WAIT }] }, e)}><b>{v.waits.length}<i>건</i></b>회신 대기</button></span>
      <span>{v.next ? <button className="dk" aria-label={`다음 마감 ${fmt(v.next.date)}, 업무 보기`} onClick={e => openDrill({ title: `${rec.title}, 다음 마감`, kind: 'wtask', filters: [byProj, notDone, { key: 'date', op: 'in', value: v.next!.date }] }, e)}><b>{fmt(v.next.date)}</b>다음 마감</button> : <><b>{rec.props.date ? fmt(rec.props.date) : '없음'}</b>{rec.props.date ? '프로젝트 마감' : '다음 마감'}</>}</span>
    </div>
    {v.next ? <div className="from">다음 마감: {v.next.recs.map(r => r.title).join(', ')} ({dueText(v.next.date, T)})</div> : null}
    {total ? <Group title="상태별 업무" n={total} spec={{ title: `${rec.title}의 업무`, kind: 'wtask', filters: [byProj], group: 'status' }}>
      {v.statuses.map(([st, rs]) => <details key={st} className="pst" open={st !== lastOpt() && st !== WAIT}><summary><span>{st}</span><button className="dk wnum" aria-label={`${st} ${rs.length}건, 목록 보기`} onClick={e => { e.preventDefault(); openDrill({ title: `${rec.title}, ${st}`, kind: 'wtask', filters: st === '정하지 않음' ? [byProj, { key: 'status', op: 'none', value: '' }] : [byProj, { key: 'status', op: 'is', value: st }] }, e); }}>{rs.length}건</button></summary>{list(rs, 6)}</details>)}</Group>
      : <Empty title="이 프로젝트에 업무가 없습니다">업무를 열어 프로젝트 칸에서 {josa(rec.title, '을')} 고르면 여기에 모입니다.</Empty>}
    {v.waits.length ? <Group title="회신 대기" n={v.waits.length} spec={null}>{v.waits.map(w => <WaitRow key={w.rec.id} w={w} />)}</Group> : null}
    {v.meetings.length ? <Group title="회의록" n={v.meetings.length} spec={{ title: `${rec.title}의 회의록`, ids: v.meetings.map(r => r.id), route: 'k/meeting', note: `본문에 [[${rec.title}]]로 연결했거나 이 프로젝트의 업무와 결정 기록을 만든 회의록입니다.` }}>{list(v.meetings, 4)}</Group> : null}
    {v.decisions.length ? <Group title="결정 기록" n={v.decisions.length} spec={{ title: `${rec.title}의 결정 기록`, kind: 'wdecision', filters: [byProj] }}>{list(v.decisions, 4)}</Group> : null}
    <KnowGroups name={rec.title} groups={projectKnowOf(rec)} open={open} before={before} />
  </div>;
}

/* ---------- 기록 창: 반복 업무 묶음 ---------- */
export function PackBox({ rec }: { rec: Rec }) {
  useV();
  const T = today(), p = prefsOf(S.settings), plan = packPlan(rec, T, p.weekStart, [...S.recs.values()].filter(r => r.kind === 'wtask')), pr = packProgress(plan.had, tk()), past = recsOf('wtask').filter(r => r.props.pack === rec.id && r.props.period !== plan.period.key);
  const periods = [...new Set(past.map(r => String(r.props.period)))].sort().reverse().slice(0, 3);
  return <div className="quiz-q rbox pkbox"><div className="sec-t">반복 업무 묶음</div>
    {plan.items.length ? <div className="pitems">{plan.items.map(it => <div key={it.name} className="pitem"><b>{it.name}</b><span>{it.days ? `기준일 ${it.days}일 뒤` : '기준일'}{it.who ? `, ${it.who}` : ''}</span></div>)}</div>
      : <div className="from">본문에 항목을 목록으로 적어 주세요. 한 줄에 "항목 이름, 기준일에서 며칠 뒤, 담당" 순서로 적습니다. 예: - 매출 마감과 매출채권 대사, 2일, 팀</div>}
    <div className="from">기준일은 {rec.props.cycle === '매주' ? `그 주의 첫날(이번 주는 ${fmt(plan.period.base)})` : `그 달 1일(이번 달은 ${fmt(plan.period.base)})`}입니다. 만든 업무의 제목 끝에 "{plan.period.label}"이 붙습니다{rec.props.of === '지난 기간' ? '(대상 기간이 이미 지남)' : ''}.</div>
    {plan.had.length ? <div className="wstat"><span><button className="dk" aria-label={`${plan.period.label} 진행률, 업무 보기`} onClick={e => openDrill(runDrill(rec, plan), e)}><b>{Math.round(pr.done / pr.total * 100)}%</b>{plan.period.label} 진행률</button><i className="wbar" style={{ '--p': pr.done / pr.total } as any} /></span><span><b>{pr.done}<i>/{pr.total}</i></b>완료</span></div> : null}
    {plan.add.length ? <div className="btns"><button className="btn p" onClick={() => startPack(rec)}>{plan.had.length ? `새 항목 ${plan.add.length}건 추가` : plan.period.start}</button></div> : null}
    <p className="note-ex">{plan.had.length ? '같은 기간에 다시 실행해도 이미 만든 업무는 중복해서 만들지 않습니다. 항목을 추가하면 추가한 항목만 업무로 만듭니다.' : '누르면 이 기간의 업무를 한 번에 만듭니다. 다시 눌러도 중복해서 만들지 않습니다.'}
      {rec.props.auto ? (S.settings.auto?.pack === true ? ` 자동 시작이 켜져 있어 기준일부터 3일 안에 ${hourLabel(p.times.pack)} 이후 자동으로 시작합니다.` : ' 자동 시작을 선택했지만 설정의 자동화 메뉴에서 반복 업무 자동 시작이 꺼져 있습니다.') : ''}</p>
    {periods.length ? <div className="btns">{periods.map(k => { const rs = past.filter(r => r.props.period === k), done = rs.filter(r => isDone(tk(), r)).length; return <button key={k} className="btn sm q" onClick={e => openDrill({ title: `${rec.title}, 이전 실행`, ids: rs.map(r => r.id), route: 'k/wtask' }, e)}>{k.startsWith('W') ? `${fmt(k.slice(1))} 주` : `${Number(k.slice(6))}월`}: {rs.length}건 중 {done}건 완료</button>; })}</div> : null}
  </div>;
}
