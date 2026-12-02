// 할 일, 업무, 프로젝트의 기록 창에 그 일로 클로드와 한 작업 기록을 보인다(계산과 창구는 worklog.ts). 관계 색인(숨은 값 wtasks)에서 꺼낸다
import { useMemo } from 'react';
import { fmt, Rec } from './model';
import { allRecs, relationsNow, useV } from './store';
import { TASK_KINDS, WORK_KIND } from './worklog';
import { openRec } from './ui';

export function workLogsOf(rec: Rec): Rec[] {
  const ix = relationsNow(), out: Rec[] = [];
  for (const [type, id] of ix.back.get(rec.id) || []) { const r = type === 'h:wtasks' ? ix.byId.get(id) : undefined; if (r && r.kind === WORK_KIND && !r.deleted && !out.includes(r)) out.push(r); }
  return out.sort((x, y) => String(y.props.date || '').localeCompare(String(x.props.date || '')) || y.updatedAt - x.updatedAt);
}
export function WorkBox({ rec, before }: { rec: Rec; before: () => void }) {
  useV(); const list = useMemo(() => TASK_KINDS.includes(rec.kind) ? workLogsOf(rec) : [], [rec, allRecs()]);
  if (!list.length) return null;
  return <div className="quiz-q rbox mbox">
    <div className="sec-t">클로드와 한 작업 {list.length}건</div>
    <div>{list.map(w => <div key={w.id} className="trow"><button className="o" onClick={() => { before(); openRec(w.id); }}><b>{w.title}</b>
      <small>{[w.props.date ? fmt(w.props.date) : '', w.props.dir ? `${w.props.dir} 폴더` : '', w.props.gist].filter(Boolean).join(', ')}</small></button></div>)}</div>
  </div>;
}
