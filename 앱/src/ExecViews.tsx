// 실행 깊이의 작은 화면 부품: 기록 창의 반복 칸(계산은 repeat.ts)과 체크 목록 진행률 줄(계산은 progress.ts).
import { fmt, josa, Rec, today, wday } from './model';
import { firstFrom, nextAfter, REPEATS, repOf, repPatch, repText, WD } from './repeat';
import { holidaySet, patchRec, showToast } from './store';
import { checksOf } from './progress';
import { Ck } from './ui';
import { Select } from './inputs';

// 기록 창의 반복 칸: 반복 고르기, 매주의 요일, 매월의 날짜, 휴일이면 다음 평일로. 완료하면 생길 다음 할 일의 날짜를 미리 보여 준다
export function RepeatEdit({ rec }: { rec: Rec }) {
  const T = today(), base = typeof rec.props.date === 'string' && rec.props.date ? rec.props.date : T, r = repOf(rec.props, base), hol = holidaySet();
  const set = (props: Record<string, any>, msg?: string) => { patchRec(rec.id, { props }, { undo: true }); if (msg) showToast(msg, true); };
  const pick = (v: string | null) => {
    const p = repPatch(v, rec.props, base);
    // 기한이 없으면 오늘부터의 첫 반복 날짜를 기한으로 정한다
    const first = v && !rec.props.date ? firstFrom(repOf({ ...rec.props, ...p }, T)!, T, hol) : null;
    set({ ...p, ...(first ? { date: first } : {}) }, v ? `반복을 ${josa(repText({ ...rec.props, ...p }, base), '으로')} 설정했습니다${first ? `. 기한은 ${fmt(first)}입니다` : ''}` : '반복을 해제했습니다');
  };
  const toggleDay = (n: number) => { if (!r) return; const days = r.days.includes(n) ? r.days.filter(x => x !== n) : [...r.days, n].sort(); if (days.length) set({ repOn: days }); };
  const done = rec.props.status === '완료', next = r && !done ? nextAfter(r, base > T ? base : T, hol) : null;
  return <dd className="rep">
    <Select cls="pin" value={rec.props.rep ?? null} options={REPEATS} none="반복 안 함" label="반복" onChange={pick} />
    {r?.rep === '매주' ? <span className="rep-d" role="group" aria-label="반복할 요일">{[1, 2, 3, 4, 5, 6, 0].map(n => <button key={n} type="button" aria-pressed={r.days.includes(n)} aria-label={`${WD[n]}요일`} onClick={() => toggleDay(n)}>{WD[n]}</button>)}</span> : null}
    {r?.rep === '매월' ? <Select cls="tool" prefix="매월" value={String(r.mday)} label="반복할 날짜" options={Array.from({ length: 31 }, (_, i) => [String(i + 1), i === 30 ? '말일' : `${i + 1}일`] as [string, string])} onChange={v => v && set({ repOn: Number(v) })} /> : null}
    {r && r.rep !== '매일' && r.rep !== '평일' ? <label className="rep-s"><Ck on={r.shift} label="휴일이면 다음 평일로" onToggle={() => set({ repShift: !r.shift || null })} />휴일이면 다음 평일로</label> : null}
    {r ? <small className="rep-n">{done ? (rec.props.repNext ? '할 일을 완료하고 다음 할 일을 추가했습니다' : '완료한 반복 할 일입니다') : next ? `완료하면 ${fmt(next)} ${wday(next)}요일 할 일이 추가됩니다` : ''}</small> : null}
  </dd>;
}
// 기록 창의 체크 목록 진행률: "체크 목록 3/5"와 막대. 본문을 저장할 때마다 다시 센다
export function SheetChecks({ rec }: { rec: Rec }) {
  const c = checksOf(rec); if (!c) return null;
  return <div className="sh-chk" role="img" aria-label={`체크 목록 ${c.total}개 중 ${c.done}개 완료`} {...(c.done === c.total ? { 'data-all': '' } : {})}><span>체크 목록</span><i style={{ '--v': c.done / c.total } as any} /><b>{c.done}/{c.total}</b></div>;
}
