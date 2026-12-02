// 주기 정리의 화면(2026-12-02): 결재함의 태그 제안 묶음(TagReview)과 설정 > 자동화의 주기 정리(SweepSettings).
// 계산은 sweep.ts에 있고, 기록을 읽는 일은 서버(/api/sweep)가 한다. 화면은 제안을 보여 주고 승인과 거절만 기록에 적는다(실행 취소 한 번).
// 결재함에 올라오는 것이 많아지면 보지 않게 되므로 태그 제안은 기록마다 카드로 올리지 않고 묶음 한 줄로 접어 둔다(확인할 지출 ReviewViews.tsx와 같은 틀 .rvw).
// 샘플 판은 클로드를 부르지 않고 samples.ts에 지어 넣은 태그 제안이 결재함에 어떻게 보이는지만 보여 준다.
import { useMemo, useState, useSyncExternalStore } from 'react';
import { fmt, today } from './model';
import { allRecs, batchEdit, patchRec, relationsNow, S, saveSettings, showToast, sweepNow, tagInbox, useV } from './store';
import { hourLabel, menuHidden, prefsOf, SweepSet, WEEKDAYS } from './prefs';
import { slotKey, SWEEP_BATCH, SWEEP_RUNS, sweepQueue, sweepReport, tagApprove, tagReject } from './sweep';
import { pullWhen } from './pull';
import { syncNow, useSync } from './sync';
import { post } from './Desk';
import { Select } from './inputs';
import { Ico, openRec, SAMPLE, Sw, tintHue } from './ui';

const n0 = (x: number) => x.toLocaleString('ko-KR');

/* ---------- 결재함: 태그 제안 ---------- */
export const tagReviewCount = (): number => tagInbox().length;
// 승인: 태그를 붙인다. tags를 주지 않으면 그 기록의 제안 전부. 여러 기록을 한 번에 해도 실행 취소 한 번으로 돌아간다
function approve(list: { id: string; tags?: string[] }[]) {
  let recs = 0, n = 0, one = '';
  batchEdit(() => { for (const x of list) { const r = S.recs.get(x.id); if (!r) continue; const a = tagApprove(r, S.kinds.get(r.kind), x.tags); if (!a) continue; patchRec(r.id, { props: a.props }); recs++; n += a.take.length; one = a.take[0]; } });
  showToast(!n ? '이미 추가되어 변경된 내용이 없습니다' : n === 1 ? `${one} 태그를 추가했습니다` : recs === 1 ? `태그 ${n}개를 추가했습니다` : `기록 ${n0(recs)}건에 태그 ${n0(n)}개를 추가했습니다`, n > 0);
}
function reject(id: string, tag: string) {
  const r = S.recs.get(id); if (!r) return;
  batchEdit(() => patchRec(id, { props: tagReject(r, [tag]) }));
  showToast(`${tag} 태그 제안을 거절했습니다. 이 기록에는 다시 제안하지 않습니다`, true);
}
export function TagReview({ limit = 8, start = false }: { limit?: number; start?: boolean }) {
  useV();
  const list = tagInbox(), [open, setOpen] = useState(start), [all, setAll] = useState(false);
  if (!list.length) return null;
  const shown = all ? list : list.slice(0, limit);
  return <div className="rvw tsg">
    <div className="rvw-h"><button className="dk" aria-expanded={open} onClick={() => setOpen(!open)}>태그 제안 {n0(list.length)}건</button><span>주기 정리에서 클로드가 제안한 태그입니다. 승인한 태그만 기록에 추가되고, 거절한 태그는 그 기록에 다시 제안하지 않습니다.</span>
      {open ? <button className="btn sm q" onClick={() => approve(list.map(x => ({ id: x.rec.id })))}>모두 승인</button> : null}</div>
    {open ? <>{shown.map(({ rec, tags }) => { const title = rec.title || '제목 없음'; return <div key={rec.id} className="rvw-r tsg-r">
      <button className="rvw-t" onClick={() => openRec(rec.id)} aria-label={`${title} 열기`}><b>{title}</b><small>{[S.kinds.get(rec.kind)?.name, typeof rec.props.date === 'string' && rec.props.date ? fmt(rec.props.date) : ''].filter(Boolean).join(', ')}</small></button>
      <span className="tsg-l">{tags.map(t => <span key={t} className="tg au" style={{ '--th': tintHue(t) } as any}>{t}<button aria-label={`${t} 태그 승인`} title="승인" onClick={() => approve([{ id: rec.id, tags: [t] }])}><Ico k="check" /></button><button aria-label={`${t} 태그 거절`} title="거절" onClick={() => reject(rec.id, t)}><Ico k="x" /></button></span>)}</span>
      {tags.length > 1 ? <button className="btn sm" aria-label={`${title}의 태그 제안 모두 승인`} onClick={() => approve([{ id: rec.id }])}>승인</button> : null}</div>; })}
      {list.length > shown.length ? <button className="btn sm q" onClick={() => setAll(true)}>나머지 {n0(list.length - shown.length)}건 보기</button> : null}</> : null}
  </div>;
}

/* ---------- 지금 정리의 진행 ----------
   설정 화면을 떠나도 이어지게 모듈에 둔다. 서버는 한 번 부를 때 한 묶음(열 건)을 읽으므로 설정의 한 번에 읽을 건수까지 이어서 부른다. 멈추기는 지금 부른 묶음이 끝난 뒤에 멈춘다 */
interface Run { on: boolean; done: number; total: number; stop: boolean }
let run: Run = { on: false, done: 0, total: 0, stop: false };
const rsubs = new Set<() => void>(), setRun = (p: Partial<Run>) => { run = { ...run, ...p }; rsubs.forEach(f => f()); };
const useRun = () => useSyncExternalStore(f => { rsubs.add(f); return () => { rsubs.delete(f); }; }, () => run);
const SAMPLE_NOTE = '샘플 버전에서는 클로드를 사용하지 않습니다. 결재함의 태그 제안은 가상의 예시입니다';
// 지금 읽을 기록의 수: 서버와 같은 계산으로 센다(관계 색인은 store.ts가 판마다 한 번 만든 것을 쓴다)
const leftNow = (): number => { const p = prefsOf(S.settings); return sweepQueue(allRecs(), S.kinds, relationsNow(), { off: id => menuHidden(p, id) }).length; };
export async function runSweep() {
  if (SAMPLE) { showToast(SAMPLE_NOTE); return; }
  if (run.on) return; const per = prefsOf(S.settings).sweep.per, sum = { read: 0, tags: 0, rels: 0 }, skip: string[] = [];
  setRun({ on: true, done: 0, total: Math.min(per, leftNow()) || per, stop: false });
  try {
    await syncNow(); // 방금 쓴 글이 서버에 가 있게 한다
    while (sum.read < per && !run.stop) {
      const j = await post('/api/sweep', { skip, first: !skip.length, room: Math.min(SWEEP_BATCH, per - sum.read) }), ids: string[] = Array.isArray(j.ids) ? j.ids : [];
      if (!ids.length) break;
      skip.push(...ids); sum.read += Number(j.read) || 0; sum.tags += Number(j.tags) || 0; sum.rels += Number(j.rels) || 0;
      setRun({ done: sum.read, total: Math.max(sum.read, Math.min(per, sum.read + (Number(j.left) || 0))) }); syncNow();
      if (!j.left) break;
    }
    showToast(sweepReport(sum) + (run.stop && sum.read ? '. 멈췄습니다' : ''));
  } catch (e: any) { const m = e?.message && !/^\d+$/.test(e.message) ? e.message : '요청을 보내지 못했습니다. 서버가 켜져 있는지 확인해 주세요.'; showToast(sum.read ? `${sweepReport(sum)}. 이후에 중단됐습니다: ${m}` : m); }
  setRun({ on: false }); syncNow();
}

/* ---------- 설정 > 자동화: 주기 정리 ---------- */
export function SweepSettings() {
  const v = useV(), sync = useSync(), r = useRun(), p = prefsOf(S.settings), set = p.sweep, st = sweepNow(), off = !SAMPLE && sync === 'off';
  // 켜거나 요일과 시각을 바꾸면 그때(since)를 적는다. 그 뒤에 처음 오는 예정 시각부터 돈다
  const save = (patch: Partial<SweepSet>, arm = false) => saveSettings({ sweep: { ...set, ...patch, ...(arm ? { since: slotKey(today(), new Date().getHours()) } : {}) } });
  const left = useMemo(() => SAMPLE ? 0 : leftNow(), [v]);
  const last = st?.at ? `마지막 정리 시각은 ${pullWhen(st.at, Date.now(), -new Date().getTimezoneOffset())}${st.auto ? '(자동)' : ''}입니다. ${st.ok ? st.text : `정리하지 못했습니다: ${st.text}`}` : '아직 정리한 적이 없습니다';
  const status = r.on ? `클로드가 읽는 중 ${n0(r.done)}/${n0(r.total)}건` : SAMPLE ? `${SAMPLE_NOTE}.` : off ? '맥에서 결 앱을 켜면 사용할 수 있습니다.' : `읽을 기록 ${n0(left)}건. ${last}.${set.on ? ` 다음 자동 실행은 ${WEEKDAYS[set.dow]}요일 ${hourLabel(set.hour)} 이후입니다.` : ''}`;
  return <section><div className="shead"><div><h2>주기 정리</h2>
    <p>클로드가 일주일에 한 번 태그가 없거나 다른 기록과 연결되지 않은 기록을 읽고 태그와 관계를 제안합니다. 제안은 바로 적용하지 않고 결재함에 올리며, 승인한 것만 기록에 반영합니다. 한 번 읽은 기록은 내용이 바뀌기 전에는 다시 읽지 않고, 거절한 제안은 다시 올리지 않습니다. 기록의 제목과 본문 앞부분을 클로드에게 보내며 구독 사용량을 사용합니다. 기본 설정은 꺼짐입니다.</p></div>
    <Sw on={set.on} label="주기 정리" onChange={x => save({ on: x }, x)} /></div>
    <div className="trow"><div className="o"><b>요일</b></div><div className="ctl"><Select label="주기 정리 요일" value={String(set.dow)} options={WEEKDAYS.map((w, i) => [String(i), w + '요일'] as [string, string])} onChange={x => save({ dow: Number(x) || 0 }, true)} /></div></div>
    <div className="trow"><div className="o"><b>실행 시각</b><small>맥에서 결 앱이 꺼져 있었다면 다시 켠 뒤에 주기 정리를 실행합니다</small></div><div className="ctl"><Select label="주기 정리 실행 시각" value={String(set.hour)} options={Array.from({ length: 24 }, (_, h) => [String(h), hourLabel(h)] as [string, string])} onChange={x => save({ hour: Number(x) || 0 }, true)} /></div></div>
    <div className="trow"><div className="o"><b>한 번에 읽을 건수</b><small>오래 읽지 않은 기록부터 읽습니다. 클로드를 한 번 호출할 때 {SWEEP_BATCH}건씩 묶어 보냅니다</small></div><div className="ctl"><Select label="주기 정리에서 한 번에 읽을 건수" value={String(set.per)} options={[...new Set([...SWEEP_RUNS, set.per])].sort((a, b) => a - b).map(x => [String(x), `${x}건`] as [string, string])} onChange={x => save({ per: Number(x) || 30 })} /></div></div>
    <div className="trow"><div className="o"><b>상태</b><small role="status">{status}</small></div>
      <div className="ctl">{r.on ? <button className="btn sm" disabled={r.stop} onClick={() => setRun({ stop: true })}>멈추기</button> : <button className="btn sm" disabled={off || (!SAMPLE && !left)} onClick={runSweep}>지금 정리</button>}</div></div>
    <p className="note-ex">읽지 않는 기록: 가계부, 수신함, 핵심 3가지, 클로드 요청, 파일, 기록 안의 표의 줄, 보관한 기록, 메뉴에서 숨긴 종류, 제목과 본문이 아주 짧은 기록. 관계 제안은 일기, 회의록, 메모, 여행처럼 사람과 장소를 적는 종류에서만 찾습니다.</p>
  </section>;
}
