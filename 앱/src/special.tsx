// 집안일과 가계부는 계산 규칙이 따로 있어 전용 보기를 둔다. 기록 자체는 다른 종류와 같은 구조다.
import { useMemo, useRef, useState } from 'react';
import { CATS, fmt, inBudget, NOB, NOB_OFF, parseD, Rec, today, toReview, uncat, wday, won } from './model';
import { SpendReview } from './ReviewViews';
import { addDays, advance, AdvanceMode, stackCount } from './chores';
import { guessCat } from './capture';
import { plainText } from './md';
import { addRec, batchEdit, holidaySet, patchRec, recsOf, S, saveSettings, showToast } from './store';
import { choreDone } from './stitch';
import { Ck, Empty, Ico, isComposing, openDrill, openRec, Seg, setUI, vt } from './ui';
import type { DrillSpec } from './drill';
import { Select } from './inputs';
import { MonthNav } from './views';
import { budgetFor, monthRange, periodOf, prefsOf, shiftPeriod } from './prefs';
import { CardImport, FixedBox, fixedNow } from './LedgerViews';
import { SmsLine } from './PullViews';

/* ---------- 집안일 ---------- */
const PRIO: Record<string, number> = { 높음: 0, 보통: 1, 낮음: 2 };
const byPrio = (a: Rec, b: Rec) => (PRIO[a.props.prio] ?? 1) - (PRIO[b.props.prio] ?? 1) || String(a.props.date).localeCompare(String(b.props.date));
const daysBetween = (a: string, b: string) => Math.round((parseD(b).getTime() - parseD(a).getTime()) / 86400000);
// 완료하면 그 집안일을 고른 오늘의 핵심과 일정표의 블록도 완료로 바꾼다(stitch.ts의 choreDone). 실행 취소 한 번으로 함께 돌아간다
export function choreAct(r: Rec, mode: AdvanceMode) {
  if (mode === 'skip') { const { message, ...props } = advance(r.props, mode, today(), holidaySet()); vt(() => patchRec(r.id, { props }, { undo: true })); showToast(`${r.title}: ${message}. 다음은 ${fmt(props.date)} ${wday(props.date!)}요일`, true); return; }
  const c = choreDone(r, recsOf('focus'), today(), holidaySet(), mode);
  vt(() => batchEdit(() => { patchRec(r.id, { props: c.chore }); for (const f of c.focus) patchRec(f.id, { props: f.props }); }));
  showToast(`${r.title}: ${c.message}${c.focus.length ? ', 오늘의 일정표에서도 완료로 표시했습니다' : ''}. 다음은 ${fmt(c.chore.date)} ${wday(c.chore.date)}요일`, true);
}
function ChoreCard({ r, state }: { r: Rec; state: 'late' | 'today' | 'issue' | 'done' | 'soon' }) {
  const [menu, setMenu] = useState(false), [hold, setHold] = useState(false), T = today(), stack = stackCount(r.props, T, holidaySet()), ref = useRef<HTMLInputElement>(null);
  const meta = [r.props.loc, r.props.freq === '직접 지정' ? `${r.props.every || 7}일마다` : r.props.freq, r.props.who, r.props.rest ? '휴일에만' : ''].filter(Boolean).join(', ');
  // 왼쪽의 네모를 누르면 완료(할 일 카드와 같은 모양). 밀린 날수와 다음 날짜는 이름 아래 한 줄에 붙인다
  // 오늘의 핵심이나 일정표에 놓은 집안일은 그 표시를 붙인다(시간대가 있으면 시간도)
  const fc = state === 'late' || state === 'today' ? recsOf('focus').find(f => f.props.ref === r.id && f.props.date === T) : undefined, plan = fc ? (fc.props.side ? '일정표' : '오늘의 핵심') + (fc.props.slot ? ` ${fc.props.slot}` : '') : '';
  const when = [state === 'late' ? `${daysBetween(r.props.date, T)}일 지남${stack > 1 ? `, ${stack}회 밀림` : ''}` : state === 'soon' ? `${fmt(r.props.date)} ${wday(r.props.date)}요일` : state === 'done' ? `다음은 ${fmt(r.props.date)}` : '', plan].filter(Boolean).join(', ');
  return <div className="ccard chc" data-st={state}>
    <div className="ctop">{state !== 'done' ? <Ck on={false} later label={`${r.title} 완료`} onToggle={() => choreAct(r, 'done')} /> : <span className="ck cdone" aria-label="오늘 완료"><span className="bx"><Ico k="check" /></span></span>}
      <button className="o" onClick={() => openRec(r.id)}><b>{r.props.prio === '높음' ? <i className="hi" aria-label="중요도 높음" /> : null}{r.title}</b><small>{when ? <span className="cwhen">{when}</span> : null}{meta}</small></button>
      {state !== 'done' ? <button className="nx" aria-label="더 보기" aria-expanded={menu} onClick={() => setMenu(!menu)}><Ico k="dots" /></button> : null}</div>
    {r.props.issue ? <div className="cwarn">보류: {r.props.issue}</div> : null}
    {r.body && state !== 'done' ? <div className="cnote">{plainText(r.body).split('\n')[0]}</div> : null}
    {menu ? <div className="cmenu">{stack > 1 ? <button className="btn sm" onClick={() => choreAct(r, 'doneAll')}>{stack}회 모두 완료</button> : null}<button className="btn sm" onClick={() => choreAct(r, 'skip')}>건너뛰기</button>
      {r.props.issue ? <button className="btn sm" onClick={() => patchRec(r.id, { props: { issue: null } }, { undo: true })}>보류 해제</button> : <button className="btn sm" onClick={() => setHold(!hold)}>보류</button>}
      <button className="btn sm" onClick={() => { patchRec(r.id, { props: { paused: true } }, { undo: true }); showToast(`${r.title}: 일시중지했습니다`, true); }}>일시중지</button></div> : null}
    {hold ? <div className="cmenu"><input ref={ref} className="cin" autoFocus placeholder="하지 못하는 이유, 예: 세제 주문 중" aria-label="보류 사유" onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter' && e.currentTarget.value.trim()) { patchRec(r.id, { props: { issue: e.currentTarget.value.trim() } }, { undo: true }); setHold(false); setMenu(false); } }} /></div> : null}
  </div>;
}
export function Chores({ recs }: { recs: Rec[] }) {
  const T = today(), act = recs.filter(r => !r.props.paused && r.props.date);
  const issue = act.filter(r => r.props.issue).sort(byPrio), late = act.filter(r => !r.props.issue && r.props.date < T).sort(byPrio), now = act.filter(r => !r.props.issue && r.props.date === T).sort(byPrio);
  const done = recs.filter(r => r.props.last === T), soon = act.filter(r => !r.props.issue && r.props.date > T && r.props.date <= addDays(T, 7) && r.props.last !== T).sort((a, b) => a.props.date.localeCompare(b.props.date)), paused = recs.filter(r => r.props.paused);
  const add = () => { const r = addRec('chore', { title: '', props: { freq: '매주', date: T, prio: '보통', loc: '기타', rest: false } }); setUI({ open: r.id }, true); };
  if (!recs.length) return <Empty title="집안일이 아직 없습니다" action="집안일 추가" icon="plus" onAction={add}>주기를 정해 두면 완료할 때마다 다음 날짜가 정해지고, 완료하지 못한 일은 쌓여서 표시됩니다.</Empty>;
  const col = (title: string, list: Rec[], state: 'late' | 'today' | 'issue' | 'done', none: string) => <div className={'kcol' + (list.length ? '' : ' none')} data-s={{ late: 'late', today: 'doing', issue: 'hold', done: 'done' }[state]}><h3><i />{title}<span>{list.length}</span></h3>{list.length ? list.map(r => <ChoreCard key={r.id} r={r} state={state} />) : <p className="cnote">{none}</p>}</div>;
  return <><div className="kbwrap"><div className="kb chb" style={{ '--n': 4 } as any}>{col('밀린 일', late, 'late', '밀린 일이 없습니다.')}{col('오늘 할 일', now, 'today', '오늘 예정된 일이 없습니다.')}{col('보류', issue, 'issue', '보류한 일이 없습니다.')}{col('오늘 마친 일', done, 'done', '아직 없습니다.')}</div></div>
    <div className="gh">앞으로 7일<span>{soon.length}</span></div><div className="soon">{soon.map(r => <ChoreCard key={r.id} r={r} state="soon" />)}</div>
    {paused.length ? <><div className="gh">일시중지<span>{paused.length}</span></div><div className="soon">{paused.map(r => <div key={r.id} className="ccard chc" data-st="paused"><div className="ctop"><button className="o" onClick={() => openRec(r.id)}><b>{r.title}</b><small>{r.props.loc}</small></button><button className="btn sm" onClick={() => patchRec(r.id, { props: { paused: false, date: T } }, { undo: true })}>다시 시작</button></div></div>)}</div></> : null}
    <button className="radd" onClick={add}><Ico k="plus" />집안일 추가</button>
    <p className="cal-leg">완료하면 그날을 기준으로 다음 날짜가 정해집니다. 여러 번 밀린 일은 완료할 때마다 한 번씩 줄어듭니다. 휴일에만 하는 일은 가장 가까운 주말이나 공휴일로 정해집니다.</p></>;
}

/* ---------- 가계부 ---------- */
// 금액은 숫자와 단위를 나눠 적는다(숫자는 명조 숫자로 크게, 단위는 작게)
const money = (n: number) => <>{Math.round(n).toLocaleString('ko-KR')}<i>원</i></>;
// 보고 있던 달: 다른 화면에 다녀와도 그대로 둔다(앱을 닫기 전까지). 이번 달을 보고 있었으면 기억하지 않아, 달이 바뀌면 새 달로 열린다
let ledgerYm: string | null = null;
export function Ledger({ recs }: { recs: Rec[] }) {
  // 한 달은 설정의 시작일을 따른다(시작일이 25일이면 12월은 11월 25일부터 12월 24일까지)
  const ms = prefsOf(S.settings).monthStart, nowYm = periodOf(today(), ms), [ym, setYm0] = useState(ledgerYm || nowYm), setYm = (v: string) => { ledgerYm = v === nowYm ? null : v; setYm0(v); }, [income, setIncome] = useState(false), [budgetEd, setBudgetEd] = useState(false);
  const tRef = useRef<HTMLInputElement>(null), aRef = useRef<HTMLInputElement>(null), [catPick, setCatPick] = useState(''), [card, setCard] = useState(false);
  const [from, to] = monthRange(ym, ms), [pfrom, pto] = monthRange(shiftPeriod(ym, -1), ms), inRange = (r: Rec, a: string, b: string) => !!r.props.date && r.props.date >= a && r.props.date <= b;
  const shift = (n: number) => setYm(shiftPeriod(ym, n)), catList: string[] = S.kinds.get('money')?.props.find(p => p.key === 'cat')?.options || CATS;
  // 예산에 넣지 않는 지출(숨은 값 nob: 카드 문자 가져오기에서 「예산에 포함」을 끈 번호의 지출)은 내역에는 보이되 월 합계, 예산, 분류별 지출, 날짜별 합계에서 뺀다
  const { M, spent, earned, prev, cats, days, off } = useMemo(() => {
    const M = recs.filter(r => inRange(r, from, to)), out = M.filter(inBudget), amt = (r: Rec) => Number(r.props.amount) || 0, offL = M.filter(r => r.props.flow !== '수입' && r.props[NOB]);
    const cm = new Map<string, number>(); for (const r of out) cm.set(r.props.cat || '기타', (cm.get(r.props.cat || '기타') || 0) + amt(r));
    const dm = new Map<string, Rec[]>(); for (const r of M) { const d = r.props.date; if (!dm.has(d)) dm.set(d, []); dm.get(d)!.push(r); }
    return { M, spent: out.reduce((s, r) => s + amt(r), 0), earned: M.filter(r => r.props.flow === '수입').reduce((s, r) => s + amt(r), 0),
      prev: recs.filter(r => inRange(r, pfrom, pto) && inBudget(r)).reduce((s, r) => s + amt(r), 0),
      cats: [...cm].sort((a, b) => b[1] - a[1]), days: [...dm].sort((a, b) => b[0].localeCompare(a[0])), off: { n: offL.length, sum: offL.reduce((s, r) => s + amt(r), 0) } };
  }, [recs, from, to, pfrom, pto]);
  // 예산: 시뮬레이션에서 저장한 목표가 이 달의 것이면 목표를 쓴다
  const { amount: budget, goal } = budgetFor(S.settings, ym), T = today(), cur = ym === nowYm, mn = `${Number(ym.slice(5))}월`;
  // 고정 지출(fixed.ts): 이번 달에 아직 나가지 않은 것은 예산의 남은 돈에서 미리 빼서 보여 준다
  const fm = useMemo(() => fixedNow(ym), [recs, ym, S.settings.fixed]);
  // 드릴다운: 요약 숫자, 분류 막대, 날짜별 합계를 누르면 그 숫자를 이루는 내역이 열린다
  const drill = (title: string, extra: DrillSpec['filters'] = [], a = from, b = to, more: Partial<DrillSpec> = {}): DrillSpec => ({ title, kind: 'money', sum: 'amount', filters: [...extra!, { key: 'date', op: 'in', value: `${a}..${b}` }], ...more }), OUT = { key: 'flow', op: 'not' as const, value: '수입' }, IN = [OUT, NOB_OFF];
  const add = () => {
    const title = tRef.current!.value.trim(), amount = Number(aRef.current!.value.replace(/[^\d.]/g, ''));
    if (!amount) { aRef.current!.focus(); return; }
    const cat = catPick || (income ? '그 밖의 수입' : guessCat(title));
    addRec('money', { title: title || (income ? '수입' : '지출'), props: { amount, flow: income ? '수입' : '지출', cat, pay: income ? '이체' : '카드', date: cur ? T : from } });
    showToast(`${income ? '수입' : '지출'} ${won(amount)}을 기록했습니다`, true);
    tRef.current!.value = ''; aRef.current!.value = ''; setCatPick(''); tRef.current!.focus();
  };
  const onKey = (e: React.KeyboardEvent) => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); add(); } };
  return <>
    <MonthNav ym={ym} onShift={shift} onNow={() => setYm(nowYm)} now={nowYm} note={ms > 1 ? `${fmt(from)}부터 ${fmt(to)}까지` : undefined} />
    <div className="lsum">
      <div className="big"><span>지출</span><button className="dk" aria-label={`${mn} 지출 ${won(spent)}, 분류별로 보기`} onClick={e => openDrill(drill(`${mn} 지출`, IN, from, to, { group: 'cat' }), e)}><b>{money(spent)}</b></button><small>{prev ? `지난달 ${won(prev)}` : '지난달 기록 없음'}</small>{off.n ? <button className="dk nob-s" aria-label={`예산에서 제외한 지출 ${off.n}건 ${won(off.sum)}, 내역 보기`} onClick={e => openDrill(drill(`${mn} 예산에서 제외한 지출`, [OUT, { key: NOB, op: 'on', value: '' }]), e)}>예산 제외 {off.n}건 {won(off.sum)}</button> : null}</div>
      <div><span>수입</span><button className="dk" aria-label={`${mn} 수입 ${won(earned)}, 내역 보기`} onClick={e => openDrill(drill(`${mn} 수입`, [{ key: 'flow', op: 'is', value: '수입' }]), e)}><b>{money(earned)}</b></button><small>차이 {won(earned - spent)}</small></div>
      <div><span>{goal ? '목표' : '예산'}</span>{budgetEd ? <input className="cin" autoFocus type="number" defaultValue={S.settings.budget ?? ''} placeholder="한 달 예산(원)" aria-label="한 달 예산" onBlur={e => { saveSettings({ budget: e.target.value ? Number(e.target.value) : null }); setBudgetEd(false); }} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        : <button onClick={() => setBudgetEd(true)} aria-label="한 달 예산 설정">{budget ? <b>{money(budget - spent)}</b> : <b className="set">설정</b>}</button>}<small>{budget ? `${won(budget)} 중 ${Math.round(spent / budget * 100)}% 사용${goal ? ', 시뮬레이션에서 저장한 목표' : ''}` : '한 달 예산을 정하면 남은 돈이 보입니다'}</small>{budget && fm?.left ? <small className="fix-b">남은 고정 지출 {won(fm.left)}을 빼면 {won(budget - spent - fm.left)}</small> : null}
        {budget ? <div className="meter"><i style={{ width: Math.min(100, spent / budget * 100) + '%' }} {...(spent > budget ? { 'data-over': '' } : {})} /></div> : null}
        {goal ? <button className="btn sm q gclr" onClick={() => { saveSettings({ goal: null }); showToast('목표를 삭제했습니다. 기존에 설정한 월 예산을 다시 사용합니다.'); }}>목표 삭제</button> : null}</div>
    </div>
    <div className="form ladd"><Seg value={income ? 'in' : 'out'} label="구분" options={[['out', '지출'], ['in', '수입']]} onChange={v => setIncome(v === 'in')} /><input ref={tRef} type="text" placeholder="내용, 예: 점심 국밥" aria-label="내용" onKeyDown={onKey} /><input ref={aRef} type="text" inputMode="numeric" placeholder="금액(원)" aria-label="금액" onKeyDown={onKey} style={{ flex: '0 1 130px' }} />
      <Select label="분류" value={catPick} none="자동 분류" options={catList} onChange={v => setCatPick(v || '')} /><button className="btn p" onClick={add}>추가</button></div>
    <div className="btns lmore"><button className="btn sm q" aria-expanded={card} onClick={() => setCard(!card)}>카드 내역 가져오기</button><SmsLine /></div>
    {card ? <CardImport onClose={() => setCard(false)} /> : null}
    <SpendReview start={false} limit={8} />
    <FixedBox ym={ym} fm={fm} />
    {!M.length ? <Empty title={`${mn} 내역이 없습니다`} action="내역 입력" icon="plus" onAction={() => tRef.current?.focus()}>위 칸에 내용과 금액을 입력하고 추가를 눌러 주세요. 빠른 입력에 "점심 9,000원"처럼 적어도 됩니다.</Empty> : <div className="lgrid">
      <section><div className="sec-t">분류별 지출</div>{cats.length ? cats.map(([c, v]) => <button key={c} className="lbar dk" aria-label={`${c} ${won(v)}, 내역 보기`} onClick={e => openDrill(drill(`${c} ${mn} 지출`, [{ key: 'cat', op: 'is', value: c }, ...IN]), e)}><span>{c}</span><div><i style={{ width: Math.max(2, v / cats[0][1] * 100) + '%' }} /></div><b>{won(v)}</b><small>{spent ? Math.round(v / spent * 100) : 0}%</small></button>) : <p className="cnote">지출이 없습니다.</p>}
        {goal && Object.keys(goal.cats).length ? <p className="cnote goal">{mn} 목표: {Object.entries(goal.cats).map(([c, g]) => { const now = cats.find(x => x[0] === c)?.[1] || 0; return `${c} ${won(g)}${now > g ? `(${won(now - g)} 초과)` : ''}`; }).join(', ')}</p> : null}</section>
      <section><div className="sec-t">날짜별</div>{days.map(([d, list]) => <div key={d} className="lday"><div className="lh"><b><em>{+d.slice(8)}</em>{wday(d)}요일</b><button className="dk" aria-label={`${fmt(d)} 지출 합계, 내역 보기`} onClick={e => openDrill(drill(`${fmt(d)} ${wday(d)}요일 지출`, IN, d, d), e)}>{won(list.filter(inBudget).reduce((s, r) => s + (Number(r.props.amount) || 0), 0))}</button></div>
        {list.map(r => <button key={r.id} className="lrow" onClick={() => openRec(r.id)}><span className="st" {...(toReview(r) ? { 'data-q': '' } : {})}>{uncat(r) ? '미분류' : r.props.cat || '기타'}{toReview(r) && !uncat(r) ? ' ?' : ''}</span><span className="lt">{r.title}{r.props.sms ? <i className="nob">문자</i> : r.props.imp ? <i className="nob">카드 내역</i> : null}{r.props[NOB] && r.props.flow !== '수입' ? <i className="nob">예산 제외</i> : null}</span><b {...(r.props.flow === '수입' ? { 'data-in': '' } : {})}>{r.props.flow === '수입' ? '+' : ''}{money(Number(r.props.amount) || 0)}</b></button>)}</div>)}</section></div>}
  </>;
}
