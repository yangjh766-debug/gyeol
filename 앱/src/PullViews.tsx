// 끌어오기의 화면(2026-12-01): 가계부 화면의 카드 문자 가져오기 한 줄, 빠른 입력 창의 메모 앱 버튼, 설정의 두 묶음(가계부의 카드 문자 가져오기, 자료의 메모 앱에서 가져오기).
// 읽는 일은 맥의 다리가 하고(도구/클로드다리.mjs), 기록으로 만드는 일은 서버가 한다(/api/pull/sms, /api/pull/notes). 화면은 버튼과 상태만 그린다.
// 샘플 판은 보관함을 읽지 않고 samples.ts의 지어낸 문자와 메모로 같은 계산(pull.ts)을 돌려 보여 준다. 문자와 메모의 내용은 클로드에게 보내지 않는다.
import { useEffect, useRef, useState } from 'react';
import { CATS, fmt, josa, today, uid, won } from './model';
import { bulkAdd, holidaySet, patchRec, pullOf, pushUndo, recsOf, removeWhere, S, saveSettings, setPull, showToast, useV } from './store';
import { NotesSet, prefsOf, SmsSender, SmsSet, smsSince, SPEND_RULE_MAX, SpendRule, spendRulesOf } from './prefs';
import { Select } from './inputs';
import { cleanNum, sameNum, SENDER_MAX } from './cardsms';
import { cleanFolder, NOTE_FOLDER } from './notesdb';
import { cleanList, RemindSet } from './remind';
import { notePlan, noteReport, PullState, smsPlan, smsReport, pullWhen } from './pull';
import { SAMPLE_NOTE_FOLDERS, SAMPLE_SENDERS, sampleNotes, sampleSms } from './samples';
import { authHeaders, useSync } from './sync';
import { post, useBusy } from './Desk';
import { shownIn } from './start';
import { withTemplate } from './schema';
import { go, Ico, isComposing, SAMPLE, Seg, Sw } from './ui';

const tzNow = () => -new Date().getTimezoneOffset();
const when = (at: number) => pullWhen(at, Date.now(), tzNow());
const getJson = async (path: string) => { const r = await fetch(path, { headers: authHeaders() }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || String(r.status)); return j; };
// 설정의 어느 묶음을 열지: 설정 화면이 그릴 때 한 번 읽고 비운다
export const settingsJump = { tab: '' };
const openSettings = (tab: string) => { settingsJump.tab = tab; go('settings'); };
const saveSms = (patch: Partial<SmsSet>) => { const p = prefsOf(S.settings); saveSettings({ connect: { ...p.connect, sms: { ...p.connect.sms, ...patch } } }); };
const saveNotes = (patch: Partial<NotesSet>) => { const p = prefsOf(S.settings); saveSettings({ connect: { ...p.connect, notes: { ...p.connect.notes, ...patch } } }); };
// 상태 한 줄: 마지막으로 확인한 때와 마지막으로 가져온 때, 건수. 실패했으면 그 까닭
function stateText(st: PullState | null, unit: string): string {
  if (!st) return '아직 가져온 적이 없습니다. 맥에서 결 앱을 켜 두면 10분마다 자동으로 확인합니다.';
  if (!st.ok) return `${when(st.at)}에 가져오지 못했습니다. ${st.text}`;
  return `마지막 확인: ${when(st.at)}. ${st.last ? `마지막으로 가져온 때는 ${when(st.last.at)}, ${unit} ${st.last.n.toLocaleString('ko-KR')}건` : `아직 가져온 ${unit}이 없습니다`}.`;
}

/* ---------- 지금 가져오기 ---------- */
// 샘플 판: 지어낸 문자로 같은 계획을 세워 이 브라우저에만 넣는다(실행 취소 한 번)
async function sampleSmsRun(): Promise<string> {
  const p = prefsOf(S.settings), now = Date.now(), cats = S.kinds.get('money')?.props.find(x => x.key === 'cat')?.options || CATS;
  const plan = smsPlan(sampleSms(today()), recsOf('money'), [...S.recs.values()].filter(r => r.deleted && r.kind === 'money'), cats, p.connect.sms.senders, { sinceMs: 0, rules: p.spendRules });
  const ids = plan.add.map(() => uid()); await bulkAdd(plan.add.map((a, i) => ({ id: ids[i], kind: 'money', title: a.title, body: a.body, props: a.props })), false);
  const set = new Set(ids); if (ids.length) pushUndo(() => { removeWhere(r => set.has(r.id), false); });
  const text = smsReport(plan.counts), old = pullOf('sms');
  setPull({ id: 'sms', at: now, ok: true, text, last: ids.length ? { at: now, n: ids.length, text } : old?.last || null, total: (old?.total || 0) + ids.length, updatedAt: now });
  return ids.length ? `예시 문자에서 지출 ${ids.length}건(${won(plan.sum)})을 가져왔습니다. ${text}` : `예시 문자: ${text}`;
}
async function sampleNotesRun(): Promise<string> {
  const p = prefsOf(S.settings), now = Date.now(), all = [...S.recs.values()], inbox = shownIn('inbox', p.hidden) && !S.kinds.get('inbox')?.hidden;
  const plan = notePlan(sampleNotes(now), all.filter(r => !r.deleted), all.filter(r => r.deleted), { now, inbox, holidays: holidaySet() });
  const ids: string[] = [], add = plan.add.filter(a => !a.draft.existing).map(a => { const k = S.kinds.get(a.draft.kind) || S.kinds.get('inbox')!, t = withTemplate(k, { title: a.draft.title, body: a.draft.body, props: a.draft.props }), id = uid(); ids.push(id); return { id, kind: k.id, title: a.draft.title, body: t.body || '', props: { ...t.props, anote: a.note, aline: a.line } }; });
  await bulkAdd(add, false); for (const a of plan.add) if (a.draft.existing) patchRec(a.draft.existing.id, { props: a.draft.props }, { undo: false });
  const set = new Set(ids); if (ids.length) pushUndo(() => { removeWhere(r => set.has(r.id), false); });
  const text = noteReport(plan.counts, id => S.kinds.get(id)?.name || id), old = pullOf('notes');
  setPull({ id: 'notes', at: now, ok: true, text, last: plan.counts.added ? { at: now, n: plan.counts.added, text } : old?.last || null, total: (old?.total || 0) + plan.counts.added, updatedAt: now });
  return plan.counts.added ? text.replace('메모 앱에서', '예시 메모에서') : `예시 메모: ${text}`;
}
const pullSms = async () => { if (SAMPLE) { showToast(await sampleSmsRun(), true); return; } const j = await post('/api/pull/sms', {}); showToast(j.added ? `카드 문자에서 지출 ${Number(j.added).toLocaleString('ko-KR')}건(${won(Number(j.sum) || 0)})을 가져왔습니다. ${j.text}` : String(j.text || '새로 가져올 카드 문자가 없습니다')); };
const pullNotes = async () => { if (SAMPLE) { showToast(await sampleNotesRun(), true); return; } const j = await post('/api/pull/notes', {}); showToast(String(j.text || '새로 가져올 메모가 없습니다')); };

/* ---------- 가계부 화면: 카드 문자 가져오기 한 줄 ---------- */
export function SmsLine() {
  useV();
  const sync = useSync(), s = prefsOf(S.settings).connect.sms, st = pullOf('sms'), [busy, run] = useBusy('pull-sms'), [tip, setTip] = useState(false), off = !SAMPLE && sync === 'off';
  if (!s.on) return <><button className="btn sm q" aria-expanded={tip} onClick={() => setTip(!tip)}>카드 문자 가져오기</button>
    {tip ? <span className="note-ex pl-st">카드 승인 문자를 읽어 해당 날짜의 지출을 가계부에 자동으로 추가합니다. 기본 설정은 꺼져 있습니다. <button className="pl-lk" onClick={() => openSettings('money')}>설정의 가계부에서 켜기</button></span> : null}</>;
  return <><button className="btn sm q" disabled={busy || off || !s.senders.length} onClick={() => run(pullSms)}>{busy ? '문자를 읽는 중' : '카드 문자 가져오기'}</button>
    <span className="note-ex pl-st" role="status">{off ? '맥에서 결 앱을 켜면 가져올 수 있습니다.' : !s.senders.length ? <>문자를 읽을 번호가 없습니다. <button className="pl-lk" onClick={() => openSettings('money')}>설정의 가계부에서 번호 추가</button></> : stateText(st, '지출')}</span></>;
}

/* ---------- 빠른 입력 창: 메모 앱에서 가져오기 버튼(설정에서 켰을 때만) ---------- */
export function NotesButton() {
  useV();
  const sync = useSync(), n = prefsOf(S.settings).connect.notes, [busy, run] = useBusy('pull-notes');
  if (!n.on || (!SAMPLE && sync === 'off')) return null;
  return <button className="tool" disabled={busy} onClick={() => run(pullNotes)}><Ico k="note" />{busy ? '메모를 읽는 중' : '메모 앱에서 가져오기'}</button>;
}

/* ---------- 설정 > 가계부: 카드 문자 가져오기 ---------- */
type Hit = { num: string; count: number; last?: number; name?: string; budget?: boolean };
export function SmsSettings() {
  useV();
  const sync = useSync(), p = prefsOf(S.settings), s = p.connect.sms, st = pullOf('sms'), [busy, run] = useBusy('pull-sms'), [finding, find] = useBusy('pull-find'), [hits, setHits] = useState<Hit[] | null>(null);
  const num = useRef<HTMLInputElement>(null), name = useRef<HTMLInputElement>(null), off = !SAMPLE && sync === 'off', T = today(), since = smsSince(s, p.monthStart, T);
  const put = (i: number, patch: Partial<SmsSender>) => saveSms({ senders: s.senders.map((x, k) => k === i ? { ...x, ...patch } : x) });
  const addNum = (raw: string, nm: string, budget = true): boolean => {
    const n = cleanNum(raw); if (!n) { showToast('번호는 숫자로 입력해 주세요. 예: 1555-0100'); return false; }
    if (s.senders.some(x => sameNum(x.num, n))) { showToast('이미 추가한 번호입니다'); return false; }
    if (s.senders.length >= SENDER_MAX) { showToast(`번호는 ${SENDER_MAX}개까지 추가할 수 있습니다`); return false; }
    saveSms({ senders: [...s.senders, { num: n, name: nm.replace(/\s+/g, ' ').trim().slice(0, 12), budget }] }); return true;
  };
  const add = () => { if (addNum(num.current?.value || '', name.current?.value || '')) { num.current!.value = ''; name.current!.value = ''; num.current!.focus(); } };
  const onKey = (e: React.KeyboardEvent) => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); add(); } };
  const lookup = () => find(async () => { const list: Hit[] = SAMPLE ? SAMPLE_SENDERS : (await getJson('/api/pull/senders')).list || []; setHits(list); if (!list.length) showToast('승인 문자를 5건 넘게 보낸 번호를 찾지 못했습니다'); });
  return <section className="pl"><div className="shead"><div><h2>카드 문자 가져오기</h2>
    <p>이 맥의 메시지 앱으로 받은 카드 승인 문자를 읽어 가계부에 지출로 추가합니다. 아래에 추가한 번호가 보낸 문자만 읽으며, 문자를 수정하거나 삭제하지 않습니다. 문자는 이 맥에서 정해진 규칙에 따라 처리하며 클로드에게 보내지 않습니다. 켜 두면 맥에서 결 앱을 켜 둔 동안 10분마다 확인합니다. 취소 문자가 오면 해당 문자로 만든 지출을 삭제하고, 원화가 아닌 해외 결제는 건너뜁니다. 기본 설정은 꺼져 있습니다.</p></div>
    <Sw on={s.on} label="카드 문자 가져오기" onChange={v => saveSms({ on: v, ...(v ? { onDay: T } : {}) })} /></div>
    {s.on ? <>
      {SAMPLE ? <p className="note-ex">샘플 버전에서는 문자 보관함을 읽지 않고, 가상의 예시 문자로 작동 방식만 보여 줍니다.</p> : off ? <p className="note-ex">맥에서 결 앱을 켜면 사용할 수 있습니다.</p> : null}
      <h3 className="ngh">문자를 읽을 번호</h3>
      {s.senders.length ? s.senders.map((x, i) => <div key={x.num} className="trow pl-r">
        <div className="o"><b>{x.name || '이름 없음'}</b><small>{x.num}</small></div>
        <div className="ctl"><input className="cin" key={x.name} defaultValue={x.name} placeholder="이름" aria-label={`${x.num} 이름`} onBlur={e => { const v = e.target.value.replace(/\s+/g, ' ').trim().slice(0, 12); if (v !== x.name) put(i, { name: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} />
          <label className="pl-sw"><span>예산에 포함</span><Sw on={x.budget} label={`${x.name || x.num} 예산에 포함`} onChange={v => put(i, { budget: v })} /></label>
          <button className="tool del" aria-label={`${x.name || x.num} 삭제`} onClick={() => { saveSms({ senders: s.senders.filter((_, k) => k !== i) }); showToast(`${josa(x.name || x.num, '을')} 삭제했습니다. 이미 가져온 지출은 삭제되지 않습니다`); }}><Ico k="x" /></button></div>
      </div>) : <p className="note-ex">아직 번호가 없습니다. 카드사의 문자 발신 번호를 추가해 주세요. 번호를 모르면 아래 버튼으로 찾을 수 있습니다.</p>}
      <div className="form pl-add"><input ref={num} type="text" inputMode="tel" placeholder="번호, 예: 1555-0100" aria-label="새 번호" onKeyDown={onKey} /><input ref={name} type="text" placeholder="이름, 예: 가나카드" aria-label="새 번호의 이름" onKeyDown={onKey} /><button className="btn p" onClick={add}>추가</button></div>
      <div className="btns pl-find"><button className="btn sm" disabled={finding || off} onClick={lookup}>{finding ? '찾는 중' : '카드사 번호 찾기'}</button><span className="note-ex">최근 1년 동안 승인 문자를 5건 넘게 보낸 번호와 건수만 보여 줍니다. 문자 내용은 보여 주지 않습니다.</span></div>
      {hits?.length ? <div className="pl-hits">{hits.map(h => { const have = s.senders.some(x => sameNum(x.num, h.num)); return <div key={h.num} className="trow"><div className="o"><b>{h.name ? `${h.name} ` : ''}{h.num}</b><small>승인 문자 {h.count.toLocaleString('ko-KR')}건{h.last ? `, 마지막 문자 ${when(h.last)}` : ''}</small></div>
        <div className="ctl">{have ? <span className="note-ex">추가됨</span> : <button className="btn sm" onClick={() => { if (addNum(h.num, h.name || '', h.budget !== false)) showToast('번호를 추가했습니다. 이름과 예산 포함 여부를 정해 주세요'); }}>추가</button>}</div></div>; })}</div> : null}
      <div className="trow"><div className="o"><b>가져올 범위</b><small>{fmt(since)}부터 받은 문자를 가져옵니다. 그 전에 받은 문자는 가져오지 않습니다</small></div><div className="ctl"><Seg value={s.from} label="가져올 범위" options={[['on', '켠 날부터'], ['month', '이번 달부터']]} onChange={v => saveSms({ from: v })} /></div></div>
      <div className="trow"><div className="o"><b>가져오기 상태</b><small role="status">{stateText(st, '지출')}</small></div><div className="ctl"><button className="btn sm" disabled={busy || off || !s.senders.length} onClick={() => run(pullSms)}>{busy ? '문자를 읽는 중' : '지금 가져오기'}</button></div></div>
      <p className="note-ex">「예산에 포함」을 끈 번호의 지출은 가계부 내역에 「예산 제외」로 표시됩니다. 이 지출은 가계부의 월 합계와 예산, 오늘 화면의 지출, 인사이트에서 제외됩니다. 날짜, 금액, 가맹점이 같은 지출이 이미 있으면 건너뜁니다.</p>
    </> : null}
  </section>;
}

/* ---------- 설정 > 가계부: 분류 규칙 ----------
   가맹점 이름에 이 말이 들어 있으면 이 분류로. 카드 문자와 카드 내역 파일로 들어오는 지출에 쓴다(cardfile.ts의 ruleFor). 클로드에게 요청해도 만들 수 있다(set_spend_rule) */
export function SpendRules() {
  useV();
  const rules = prefsOf(S.settings).spendRules, cats: string[] = S.kinds.get('money')?.props.find(x => x.key === 'cat')?.options || CATS, w = useRef<HTMLInputElement>(null), [cat, setCat] = useState('');
  const save = (list: SpendRule[]) => saveSettings({ spendRules: spendRulesOf(list) });
  const add = () => { const v = (w.current?.value || '').replace(/\s+/g, ' ').trim().slice(0, 20), c = cat || cats[0];
    if (v.length < 2) return showToast('가맹점 이름에 포함된 단어를 두 글자 이상 입력해 주세요');
    if (rules.length >= SPEND_RULE_MAX && !rules.some(r => r.w.toLowerCase() === v.toLowerCase())) return showToast(`분류 규칙은 ${SPEND_RULE_MAX}개까지 만들 수 있습니다`);
    save([...rules, { w: v, cat: c }]); if (w.current) w.current.value = ''; showToast(`가맹점 이름에 「${v}」가 포함되어 있으면 ${c} 분류로 등록합니다`); };
  return <section><h2>분류 규칙</h2><p>가맹점 이름에 지정한 단어가 포함되어 있으면 해당 분류로 등록합니다. 카드 문자와 카드 내역 파일로 추가되는 지출에 적용되며, 기존 지출은 변경하지 않습니다. 클로드에게 "CU는 앞으로 편의점으로 넣어 줘"처럼 요청해도 규칙이 만들어집니다.</p>
    {rules.length ? rules.map((r, i) => <div key={r.w} className="trow"><div className="o"><b>{r.w}</b><small>{r.cat} 분류{r.tags?.length ? `, 태그 ${r.tags.join(', ')}` : ''}</small></div>
      <div className="ctl"><button className="tool del" aria-label={`${r.w} 규칙 삭제`} onClick={() => { save(rules.filter((_, k) => k !== i)); showToast(`「${r.w}」 규칙을 삭제했습니다`); }}><Ico k="x" /></button></div></div>) : <p className="note-ex">아직 규칙이 없습니다.</p>}
    <div className="form pl-add"><input ref={w} type="text" placeholder="가맹점 이름에 포함된 단어, 예: CU" aria-label="가맹점 이름에 포함된 단어" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') add(); }} /><Select label="분류" value={cat || cats[0]} options={cats.map(c => [c, c] as [string, string])} onChange={v => setCat(v || '')} /><button className="btn p" onClick={add}>추가</button></div>
  </section>;
}

/* ---------- 설정 > 자료: 일정을 미리 알림으로 ---------- */
const saveRemind = (patch: Partial<RemindSet>) => { const p = prefsOf(S.settings); saveSettings({ connect: { ...p.connect, reminders: { ...p.connect.reminders, ...patch } } }); };
export function RemindSettings() {
  useV();
  const sync = useSync(), r = prefsOf(S.settings).connect.reminders, [busy, run] = useBusy('remind-sync'), off = sync === 'off', [msg, setMsg] = useState('');
  const send = async () => { try { const j = await post('/api/remind/sync', {}); setMsg(j.text || '보냈습니다'); showToast(j.text || '미리 알림으로 보냈습니다'); } catch (e: any) { setMsg(e?.message || '보내지 못했습니다'); showToast(e?.message || '미리 알림으로 보내지 못했습니다'); } };
  return <section><h2>일정을 미리 알림으로</h2><p>일정을 이 맥의 미리 알림 앱에 추가합니다. iCloud를 사용 중이면 아이폰의 미리 알림에도 표시됩니다. 오늘과 앞으로의 일정만 보내며, 제목, 날짜, 시간, 장소만 전달합니다. 일정의 시간을 수정하면 미리 알림도 수정하고, 일정을 삭제하면 미리 알림도 삭제합니다. 미리 알림 앱에서 수정한 내용은 결 앱에 반영되지 않습니다. 기본 설정은 꺼져 있습니다.</p>
    <div className="trow"><div className="o"><b>일정을 미리 알림으로 보내기</b><small>켜 두면 맥에서 결 앱을 실행하는 동안 10분마다 새 일정과 변경된 일정을 보냅니다. 처음 보낼 때 맥에서 미리 알림 사용을 허용할지 묻습니다</small></div><div className="ctl"><Sw on={r.on} label="일정을 미리 알림으로 보내기" onChange={v => saveRemind({ on: v })} /></div></div>
    {r.on ? <>
      <div className="trow"><div className="o"><b>알림 시각</b><small>시간이 정해진 일정은 시작 전에 알립니다. 종일 일정은 해당 날짜의 미리 알림으로 추가됩니다</small></div><div className="ctl"><Seg value={String(r.lead)} label="알림 시각" options={[['0', '정시'], ['10', '10분 전'], ['30', '30분 전'], ['60', '1시간 전']]} onChange={v => saveRemind({ lead: Number(v) })} /></div></div>
      <div className="trow"><div className="o"><b>추가할 목록</b><small>비워 두면 미리 알림의 기본 목록에 추가합니다. 없는 목록 이름을 입력하면 해당 이름으로 목록을 만듭니다</small></div><div className="ctl"><input className="cin" key={r.list} defaultValue={r.list} placeholder="기본 목록" aria-label="미리 알림 목록 이름" onBlur={e => { const v = cleanList(e.target.value); if (v !== r.list) saveRemind({ list: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></div></div>
      <div className="trow"><div className="o"><b>전송 상태</b><small role="status">{msg || (off ? '맥의 결 서버에 연결되어 있을 때 보낼 수 있습니다' : '새 일정은 10분 안에 자동으로 보냅니다. 바로 보내려면 버튼을 눌러 주세요')}</small></div><div className="ctl"><button className="btn sm" disabled={busy || off} onClick={() => run(send)}>{busy ? '보내는 중' : '지금 보내기'}</button></div></div>
    </> : null}
  </section>;
}

/* ---------- 설정 > 자료: 메모 앱에서 가져오기 ---------- */export function NotesSettings() {
  useV();
  const sync = useSync(), n = prefsOf(S.settings).connect.notes, st = pullOf('notes'), [busy, run] = useBusy('pull-notes'), off = !SAMPLE && sync === 'off';
  const [info, setInfo] = useState<{ folders: { name: string; count: number }[]; error?: string } | null>(null), [tick, again] = useState(0);
  useEffect(() => { if (!n.on || off) return; let live = true; setInfo(null);
    (SAMPLE ? Promise.resolve({ folders: SAMPLE_NOTE_FOLDERS }) : getJson('/api/pull/folders')).then(j => { if (live) setInfo({ folders: j.folders || [] }); }, e => { if (live) setInfo({ folders: [], error: e?.message || '메모 보관함을 확인하지 못했습니다' }); });
    return () => { live = false; }; }, [n.on, off, tick]);
  const mine = info?.folders.filter(f => f.name.toLowerCase() === n.folder.toLowerCase()) || [], cnt = mine.reduce((s, f) => s + f.count, 0);
  const check = !info ? '메모 보관함을 확인하는 중입니다.' : info.error ? info.error : mine.length ? `「${n.folder}」 폴더를 찾았습니다. 메모 ${cnt.toLocaleString('ko-KR')}건이 있습니다.` : `메모 앱에 「${n.folder}」 폴더가 없습니다. 아이폰이나 맥의 메모 앱에서 이 이름으로 폴더를 만들거나, 아래에서 기존 폴더를 선택해 주세요.`;
  const setFolder = (v: string) => { const f = cleanFolder(v) || NOTE_FOLDER; if (f !== n.folder) { saveNotes({ folder: f }); showToast(`「${f}」 폴더의 메모를 가져옵니다`); } };
  return <section className="pl"><div className="shead"><div><h2>메모 앱에서 가져오기</h2>
    <p>아이폰의 메모 앱에서 지정한 폴더에 적어 둔 메모를 결 앱으로 가져옵니다. 이 맥의 메모 보관함에서 해당 폴더의 메모만 읽으며, 메모를 수정하거나 삭제하지 않습니다. 잠긴 메모와 최근 삭제된 항목은 읽지 않고, 메모 내용은 클로드에게 보내지 않습니다. 켜 두면 맥에서 결 앱을 켜 둔 동안 10분마다 확인합니다. 기본 설정은 꺼져 있습니다.</p></div>
    <Sw on={n.on} label="메모 앱에서 가져오기" onChange={v => saveNotes({ on: v })} /></div>
    {n.on ? <>
      {SAMPLE ? <p className="note-ex">샘플 버전에서는 메모 보관함을 읽지 않고, 가상의 예시 메모로 작동 방식만 보여 줍니다.</p> : off ? <p className="note-ex">맥에서 결 앱을 켜면 사용할 수 있습니다.</p> : null}
      <div className="trow"><div className="o"><b>폴더 이름</b><small>이 폴더에 있는 메모만 읽습니다. 다른 폴더의 메모는 읽지 않습니다</small></div><div className="ctl"><input className="cin wide" type="text" key={n.folder} defaultValue={n.folder} placeholder={NOTE_FOLDER} aria-label="가져올 폴더 이름" onBlur={e => setFolder(e.target.value)} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></div></div>
      {off ? null : <div className="trow"><div className="o"><b>폴더 확인</b><small role="status">{check}</small>
        {info && !info.error && info.folders.length ? <div className="chips pl-f" role="group" aria-label="메모 앱의 폴더">{info.folders.map(f => <button key={f.name} className="chip" aria-pressed={f.name.toLowerCase() === n.folder.toLowerCase()} onClick={() => setFolder(f.name)}>{f.name} {f.count.toLocaleString('ko-KR')}</button>)}</div> : null}</div>
        <div className="ctl"><button className="btn sm" disabled={!info} onClick={() => again(x => x + 1)}>다시 확인</button></div></div>}
      <div className="trow"><div className="o"><b>가져오기 상태</b><small role="status">{stateText(st, '기록')}</small></div><div className="ctl"><button className="btn sm" disabled={busy || off} onClick={() => run(pullNotes)}>{busy ? '메모를 읽는 중' : '지금 가져오기'}</button></div></div>
      <p className="note-ex">한 줄 메모는 빠른 입력과 같은 규칙으로 분류합니다. 여러 줄 메모의 모든 줄에 금액이나 "할 일:" 같은 종류 표시가 있으면 각 줄을 한 건씩 저장합니다. 그렇지 않으면 첫 줄을 제목으로 해서 글 하나로 수신함에 저장합니다. 한 번 가져온 메모는 다시 가져오지 않습니다. 줄마다 저장한 메모에 줄을 추가하면 새 줄만 가져옵니다. 자동으로 확인할 때는 수정한 지 5분이 지난 메모만 가져옵니다. 빠른 입력 창에도 가져오기 버튼이 표시됩니다.</p>
    </> : null}
  </section>;
}
