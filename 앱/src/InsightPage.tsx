// 인사이트: 기록에서 읽히는 것과 그래서 할 일. 계산은 insights.ts가 하고, 여기서는 보여 주기만 한다.
// 막대와 근거 줄을 누르면 그 숫자를 이루는 기록이 그 자리에서 열리고(드릴다운), 가계부와 운동 카드는 시뮬레이션을 펼칠 수 있다.
import { useMemo, useState } from 'react';
import { today, won } from './model';
import { buildInsights, Insight } from './insights';
import { budgetFor, periodOf, prefsOf } from './prefs';
import { budgetModel, runModel } from './sim';
import { fixedMonth } from './fixed';
import { SimPanel } from './SimPanel';
import { plainText } from './md';
import { allRecs, holidaySet, mainRecs, recsOf, S, saveSettings, showToast, useV } from './store';
import { authHeaders, syncNow, useSync } from './sync';
import { Empty, go, Ico, openDrill, openRec, SAMPLE, setUI } from './ui';
import { recall, remember } from './device';
import { Method } from './inputs';

const TONE = { warn: '주의', info: '참고', good: '양호' };
let reviewing = false;
const simOpen = new Set<string>(recall<string[]>('sim-open', []).filter(x => typeof x === 'string')); // 펼쳐 둔 시뮬레이션은 다른 화면에 다녀오거나 새로 고쳐도 그대로 둔다(기기에 저장)

function Sim({ x }: { x: Insight }) {
  const v = useV(), T = today(), ms = prefsOf(S.settings).monthStart;
  const m = useMemo(() => x.sim === 'run' ? runModel(recsOf('workout'), { today: T }) : budgetModel(recsOf('money'), { today: T, monthStart: ms, budget: S.settings.budget, goal: S.settings.goal }), [v, T, x.sim, ms]);
  if (!m) return <p className="note-ex">시뮬레이션을 할 기록이 아직 부족합니다.</p>;
  if (m.id === 'run') return <SimPanel m={m} />;
  const goal = S.settings.goal && S.settings.goal.period === m.period ? S.settings.goal : null;
  return <SimPanel m={m} goal={goal} onSave={g => { saveSettings({ goal: g }); showToast(`${Number(g.period.slice(5))}월 목표를 ${won(g.total)}으로 저장했습니다. 가계부 예산에 반영됩니다.`); }} onClear={() => { saveSettings({ goal: null }); showToast('목표를 삭제했습니다. 기존에 설정한 월 예산을 다시 사용합니다.'); }} />;
}

export function Insights() {
  useV();
  const sync = useSync(), [, tick] = useState(0), T = today(), pf = prefsOf(S.settings), ms = pf.monthStart;
  const fm = pf.fixed.length ? fixedMonth(pf.fixed, recsOf('money'), periodOf(T, ms), ms, T) : null;
  const list = buildInsights(mainRecs(), S.kinds, { today: T, budget: budgetFor(S.settings, periodOf(T, ms)).amount, holidays: holidaySet(), monthStart: ms, waitDays: pf.work.waitDays, ...(fm ? { fixed: { paid: fm.paid, left: fm.left, leftN: fm.leftN } } : {}) });
  const report = recsOf('ask').filter(a => a.title.startsWith('돌아보기')).sort((x, y) => y.createdAt - x.createdAt)[0], off = SAMPLE || sync === 'off';
  const ask = async () => {
    if (reviewing) return; reviewing = true; tick(n => n + 1);
    try { const r = await fetch('/api/ask', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ auto: 'review' }) }); if (!r.ok) throw new Error(); const j = await r.json(); showToast(j.status === '대기' ? '클로드 연결이 꺼져 있어 요청을 대기 중으로 바꿨습니다' : '클로드가 돌아보기를 작성했습니다'); }
    catch { showToast('요청을 보내지 못했습니다. 서버가 켜져 있는지 확인해 주세요.'); }
    reviewing = false; tick(n => n + 1); syncNow();
  };
  const toggle = (id: string) => { simOpen.has(id) ? simOpen.delete(id) : simOpen.add(id); remember('sim-open', [...simOpen]); tick(n => n + 1); };
  return <>
    <div className="head"><div><h1>인사이트</h1><div className="sub">기록에서 찾은 인사이트 {list.length}건<Method k="bi" /></div></div></div>
    <div className="body">
      {list.length ? <div className="ins">{list.map(x => { const open = !!x.sim && simOpen.has(x.id), max = Math.max(1, ...(x.bars || []).map(b => b[1]));
        return <article key={x.id} className={'in' + (open ? ' wide' : '')} data-t={x.tone}>
        <div className="in-h"><span className="in-a">{x.area}</span><span className="in-t">{TONE[x.tone]}</span></div>
        <h3>{x.finding}</h3>
        {x.bars ? <div className="in-bars">{x.bars.map(([l, v], i) => { const d = x.barDrills?.[i], inner = <><span>{l}</span><div><i style={{ width: `${Math.round(v / max * 100)}%` }} /></div><b>{v >= 1000 ? Math.round(v).toLocaleString('ko-KR') : v}</b><small /></>;
          return d ? <button key={l} className="lbar dk" aria-label={`${l} ${v.toLocaleString('ko-KR')}, 포함된 기록 보기`} onClick={e => openDrill(d, e)}>{inner}</button> : <div key={l} className="lbar">{inner}</div>; })}</div> : null}
        <ul>{x.evidence.map((e, i) => { const d = x.drills?.[i]; return <li key={i}>{d ? <button className="dk ev" onClick={ev => openDrill(d, ev)}>{e}</button> : e}</li>; })}</ul>
        <p className="in-so"><b>제안</b>{x.soWhat}</p>
        <div className="btns">{x.route ? <button className="btn" onClick={() => go(x.route!)}>기록 보기</button> : null}
          {x.sim ? <button className="btn" aria-expanded={open} onClick={() => toggle(x.id)}><Ico k="tune" />{open ? '시뮬레이션 닫기' : '직접 조절해 보기'}</button> : null}</div>
        {open ? <Sim x={x} /> : null}
      </article>; })}</div> : <Empty title="아직 인사이트가 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>기록이 쌓이면 기록을 분석한 내용과 제안을 여기에 보여 줍니다. 가계부 3건, 할 일 1건, 일기 1건부터 분석을 시작합니다.</Empty>}
      <div className="sh-sec"><h3>클로드가 작성한 돌아보기</h3>
        {off ? <p className="note-ex">{SAMPLE ? '샘플에서는 사용할 수 없습니다. 맥에서 실행한 앱에서는 클로드가 한 달 기록을 읽고 달라진 점과 이번 주 할 일을 정리해 줍니다.' : '서버가 켜져 있을 때 쓸 수 있습니다.'}</p>
          : <div className="btns"><button className="btn p" disabled={reviewing} onClick={ask}>{reviewing ? '클로드가 읽는 중' : '클로드에게 돌아보기 요청'}</button></div>}
        {report ? <button className="askrow" onClick={() => openRec(report.id)}><b>{report.props.date} 돌아보기</b><span className="st" data-s={report.props.status}>{report.props.status}</span>{report.body ? <small>{plainText(report.body)}</small> : null}</button> : null}
      </div>
    </div>
  </>;
}
