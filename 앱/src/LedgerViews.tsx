// 가계부 화면의 두 가지: 카드 내역 파일 가져오기(계산은 cardfile.ts)와 고정 지출(계산은 fixed.ts).
// 카드 내역은 브라우저가 파일을 읽어 미리 보여 주고, 누를 때만 지출로 넣으며 실행 취소 한 번으로 지운다(옵시디언 가져오기와 같은 방식). 서버로 파일을 보내지 않는다.
// 고정 지출은 설정(동기화)에 두고, 그 달의 예정과 실제 지출의 짝을 보여 준다. 지출 기록은 「지출로 기록」을 누를 때만 만든다.
import { useMemo, useRef, useState } from 'react';
import { CATS, fmt, josa, today, uid, wday, won } from './model';
import { addRec, bulkAdd, pushUndo, recsOf, removeWhere, S, saveSettings, showToast, useV } from './store';
import { CardMap, cardPlan, cardRec, cardRows, guessMap, readRows } from './cardfile';
import { dayText, fixedExpense, FixMonth, fixedMonth, parseWords } from './fixed';
import { FixedCost, periodOf, prefsOf } from './prefs';
import { Ico, isComposing, openRec, Seg } from './ui';
import { Select } from './inputs';

const MAX = 20 * 1024 * 1024; // 내역 파일이 이보다 크면 읽지 않는다
const catList = (): string[] => S.kinds.get('money')?.props.find(p => p.key === 'cat')?.options || CATS;
const short = (d: string | null) => d ? `${Number(d.slice(5, 7))}.${Number(d.slice(8))}` : '';

/* ---------- 카드 내역 가져오기 ---------- */
export function CardImport({ onClose }: { onClose?: () => void }) {
  useV();
  const inp = useRef<HTMLInputElement>(null), [file, setFile] = useState<{ name: string; rows: string[][] } | null>(null), [head, setHead] = useState(0), [map, setMap] = useState<CardMap | null>(null);
  const [pay, setPay] = useState<'카드' | '이체' | '현금'>('카드'), [cats, setCats] = useState<Record<number, string>>({}), [busy, setBusy] = useState(false), [all, setAll] = useState(false), year = Number(today().slice(0, 4));
  const read = async (f: File | undefined) => {
    if (!f) return; setBusy(true);
    try {
      if (f.size > MAX) throw new Error('파일이 20MB보다 커서 읽을 수 없습니다. 기간을 나눠 다운로드해 주세요');
      const rows = await readRows(new Uint8Array(await f.arrayBuffer())); if (rows.length < 2) throw new Error('파일에서 내역을 찾지 못했습니다. 카드사나 은행에서 다운로드한 CSV나 엑셀 파일을 선택해 주세요');
      const g = guessMap(rows, year); setFile({ name: f.name, rows }); setHead(g.head); setMap(g.map); setCats({}); setAll(false);
    } catch (e: any) { showToast(e?.message || '파일을 읽지 못했습니다. 다시 선택해 주세요'); }
    setBusy(false); if (inp.current) inp.current.value = '';
  };
  const money = recsOf('money'), cl = catList();
  const plan = useMemo(() => file && map ? cardPlan(cardRows(file.rows, head, map, year), money, cl, prefsOf(S.settings).spendRules) : null, [file, head, map, money, S.settings]);
  const heads = file ? file.rows[head] || [] : [], colOpts: [string, string][] = [['-1', '없음'], ...heads.map((h, i) => [String(i), h || `${i + 1}번째 칸`] as [string, string])];
  const sample = (i: number) => i < 0 || !file ? '' : file.rows.slice(head + 1, head + 4).map(r => r[i]).filter(Boolean).join(', ');
  const setCol = (k: keyof CardMap, v: string | null) => setMap(m => m && ({ ...m, [k]: Number(v ?? -1) }));
  const run = async () => {
    if (!plan?.add.length || busy) return; setBusy(true);
    const ids: string[] = [], imp = 'c' + Date.now().toString(36);
    await bulkAdd(plan.add.map(a => { const id = uid(); ids.push(id); return { id, ...cardRec(a, cats[a.row.at] || a.cat, pay, imp) }; }));
    const set = new Set(ids); pushUndo(() => { removeWhere(r => set.has(r.id)); });
    showToast(`카드 내역에서 지출 ${ids.length.toLocaleString('ko-KR')}건(${won(plan.sum)})을 가져왔습니다`, true); setFile(null); setBusy(false); onClose?.();
  };
  const COLS: [keyof CardMap, string][] = [['date', '날짜'], ['title', '가맹점(제목)'], ['amount', '금액'], ['cancel', '취소 여부']];
  const list = plan ? (all ? plan.add : plan.add.slice(0, 40)) : [];
  return <div className="form col csvi cimp">
    <div className="csvh"><b>카드 내역 가져오기</b><span className="note-ex">카드사나 은행에서 다운로드한 내역 파일(CSV, xlsx)을 선택하면 지출로 가져옵니다. 파일은 이 브라우저에서만 읽고 서버로 보내지 않습니다.</span></div>
    <input ref={inp} type="file" accept=".csv,.tsv,.txt,.xlsx,.xls,text/csv" hidden onChange={e => read(e.target.files?.[0])} />
    <div className="btns"><button className="btn" disabled={busy} onClick={() => inp.current?.click()}>{file ? '다른 파일 선택' : '파일 선택'}</button>{onClose && !file ? <button className="btn q" onClick={onClose}>닫기</button> : null}{busy && !file ? <span className="note-ex">파일을 읽는 중입니다.</span> : null}</div>
    {file && map && plan ? <>
      <div className="csvh"><b>{file.name}</b><span className="note-ex">칸을 자동으로 선택했습니다. 맞지 않으면 바꿔 주세요.</span></div>
      <div className="csvm cimp-m" role="table" aria-label="칸 선택">
        <div className="csvr" role="row"><span className="csvn" role="cell"><b>머리글 줄</b><small>{heads.filter(Boolean).slice(0, 4).join(', ')}</small></span><span role="cell"><Select value={String(head)} label="머리글 줄" options={file.rows.slice(0, 30).map((r, i) => [String(i), `${i + 1}번째 줄: ${r.filter(Boolean).slice(0, 3).join(', ').slice(0, 30)}`] as [string, string])} onChange={v => setHead(Number(v) || 0)} /></span><span role="cell" /></div>
        {COLS.map(([k, n]) => <div key={k} className="csvr" role="row"><span className="csvn" role="cell"><b>{n}</b><small>{sample(map[k]) || '비어 있음'}</small></span><span role="cell"><Select value={String(map[k])} label={`${n} 칸`} options={colOpts} onChange={v => setCol(k, v)} /></span><span role="cell" /></div>)}
      </div>
      <div className="btns"><span className="note-ex">수단</span><Seg value={pay} label="수단" options={[['카드', '카드'], ['이체', '이체'], ['현금', '현금']]} onChange={v => setPay(v)} /></div>
      <div className="oimp-s" role="group" aria-label="가져오기 미리 보기">
        <div><b>{plan.add.length.toLocaleString('ko-KR')}건</b><span>가져올 지출{plan.add.length ? `, ${won(plan.sum)}` : ''}</span></div>
        <div><b>{plan.dup.length.toLocaleString('ko-KR')}건</b><span>이미 있어 건너뜀</span></div>
        <div><b>{plan.cancel.length.toLocaleString('ko-KR')}건</b><span>취소 또는 환불이라 가져오지 않음</span></div>
        {plan.zero.length ? <div><b>{plan.zero.length.toLocaleString('ko-KR')}건</b><span>금액이 0원이라 건너뜀</span></div> : null}
        {plan.bad.length ? <div><b>{plan.bad.length.toLocaleString('ko-KR')}건</b><span>날짜나 금액을 읽지 못해 건너뜀</span></div> : null}
      </div>
      <p className="note-ex">{plan.from ? `${fmt(plan.from)}부터 ${fmt(plan.to)}까지의 지출입니다. ` : ''}날짜, 금액, 가맹점이 모두 같은 지출이 이미 있으면 건너뜁니다. 취소 표시가 있거나 금액이 음수인 줄은 가져오지 않고, 같은 파일에서 가맹점과 금액이 같은 원래 결제를 찾으면 그 결제도 함께 뺍니다{plan.cancel.length ? (plan.alone ? `(취소 ${plan.paired + plan.alone}건 중 ${plan.paired ? `${plan.paired}건은 원래 결제와 함께 뺐고, ` : ''}${plan.alone}건의 원래 결제는 이 파일에 없습니다)` : `(취소 ${plan.paired}건은 모두 원래 결제와 함께 제외했습니다)`) : ''}. 분류는 같은 가맹점에 쓰던 분류를 따르고, 처음 보는 가맹점은 이름으로 짐작합니다.</p>
      {plan.add.length ? <ul className="oimp-l cimp-l" aria-label="가져올 지출">{list.map(a => <li key={a.row.at}><span className="cimp-d">{short(a.row.date)}</span><b>{a.row.title}</b><span className="cimp-a">{won(a.row.amount!)}</span>
        <Select cls="tool" value={cats[a.row.at] || a.cat} label={`${a.row.title} 분류`} options={[...new Set([...cl, a.cat])]} onChange={v => v && setCats(c => ({ ...c, [a.row.at]: v }))} />{a.from === 'same' && !cats[a.row.at] ? <small className="cimp-s">기존 분류</small> : null}</li>)}
        {plan.add.length > list.length ? <li><button className="radd" onClick={() => setAll(true)}>나머지 {(plan.add.length - list.length).toLocaleString('ko-KR')}건 보기</button></li> : null}</ul> : null}
      {plan.dup.length ? <p className="note-ex">이미 있어 건너뛸 지출: {plan.dup.slice(0, 6).map(r => `${short(r.date)} ${r.title} ${won(r.amount!)}`).join(', ')}{plan.dup.length > 6 ? ` 외 ${plan.dup.length - 6}건` : ''}</p> : null}
      {plan.cancel.length ? <p className="note-ex">가져오지 않는 취소와 환불: {[...plan.cancel].sort((a, b) => String(a.date).localeCompare(String(b.date))).slice(0, 6).map(r => `${short(r.date)} ${r.title} ${won(Math.abs(r.amount!))}`).join(', ')}{plan.cancel.length > 6 ? ` 외 ${plan.cancel.length - 6}건` : ''}</p> : null}
      <div className="btns"><button className="btn p" disabled={busy || !plan.add.length} onClick={run}>{plan.add.length ? `지출 ${plan.add.length.toLocaleString('ko-KR')}건 가져오기` : '가져올 지출이 없습니다'}</button><button className="btn" disabled={busy} onClick={() => { setFile(null); onClose?.(); }}>취소</button></div>
    </> : null}
  </div>;
}

/* ---------- 고정 지출 ---------- */
const newFixed = (): FixedCost => ({ id: 'f' + Date.now().toString(36), name: '', amount: 0, day: 25, cat: '주거' });
function saveFixed(list: FixedCost[], msg?: string) { saveSettings({ fixed: list }); if (msg) showToast(msg); }
// 이번 달(가계부의 한 달) 고정 지출의 계산. 가계부 화면의 예산 칸도 함께 쓴다
export const fixedNow = (ym: string): FixMonth | null => { const p = prefsOf(S.settings); return p.fixed.length ? fixedMonth(p.fixed, recsOf('money'), ym, p.monthStart, today()) : null; };
export function FixedBox({ ym, fm }: { ym: string; fm: FixMonth | null }) {
  const p = prefsOf(S.settings), T = today(), nowYm = periodOf(T, p.monthStart), [edit, setEdit] = useState(false), canRecord = ym <= nowYm;
  const record = (f: FixedCost, date: string) => { const x = fixedExpense(f, date, T); addRec('money', x); showToast(`${f.name} ${won(f.amount)}을 ${fmt(x.props.date)} 지출로 기록했습니다`, true); };
  if (!p.fixed.length && !edit) return <section className="fixb"><div className="sec-t">고정 지출</div><p className="cnote">월세, 관리비, 구독료처럼 매달 나가는 지출을 등록하면 이번 달에 남은 고정 지출을 알려 주고 예산 계산에 반영합니다. 지출 기록은 직접 눌러야 만들어집니다.</p><div className="btns"><button className="btn sm" onClick={() => setEdit(true)}><Ico k="plus" />고정 지출 등록</button></div></section>;
  return <section className="fixb">
    <div className="sec-t">고정 지출<button className="btn sm q" aria-expanded={edit} onClick={() => setEdit(!edit)}>{edit ? '편집 끝내기' : '편집'}</button></div>
    {fm ? <p className="fix-sum"><b>{fm.leftN ? `${fm.rows.length}건 중 ${fm.leftN}건 남음` : `${fm.rows.length}건 모두 지출 완료`}</b>{fm.leftN ? <span>남은 금액 {won(fm.left)}</span> : null}<span>한 달 합계 {won(fm.total)}</span></p> : null}
    {fm ? <div className="fix-l">{fm.rows.map(x => <div key={x.f.id} className="fixr" data-s={x.state}>
      <span className="fix-d">{Number(x.date.slice(5, 7))}.{Number(x.date.slice(8))}<small>{wday(x.date)}</small></span>
      <span className="fix-n"><b>{x.f.name}</b><small>{x.f.cat}, 매월 {dayText(x.f.day)}{x.state === 'late' ? ', 날짜 지남' : ''}</small></span>
      <span className="fix-a">{won(x.f.amount)}</span>
      {x.paid ? <button className="btn sm q fix-p" aria-label={`${x.f.name} 지출 내역 열기`} onClick={() => openRec(x.paid!.id)}><Ico k="check" />지출 완료{Number(x.paid.props.amount) !== x.f.amount ? ` ${won(Number(x.paid.props.amount) || 0)}` : ''}</button>
        : canRecord ? <button className="btn sm" aria-label={`${x.f.name} 지출로 기록`} onClick={() => record(x.f, x.date)}>지출로 기록</button> : <span className="fix-w">예정</span>}
    </div>)}</div> : null}
    {edit ? <FixedEdit /> : <p className="cnote">가져온 카드 내역이나 직접 입력한 지출의 가맹점 이름에 고정 지출 이름이 들어 있으면 지출한 것으로 봅니다.</p>}
  </section>;
}
function FixedEdit() {
  const list = prefsOf(S.settings).fixed, cl = catList(), [draft, setDraft] = useState<FixedCost>(newFixed), n = useRef<HTMLInputElement>(null), a = useRef<HTMLInputElement>(null), w = useRef<HTMLInputElement>(null);
  const put = (id: string, patch: Partial<FixedCost>) => saveFixed(list.map(f => f.id === id ? { ...f, ...patch } : f));
  const add = () => {
    const name = n.current?.value.trim() || '', amount = Math.round(Number((a.current?.value || '').replace(/[^\d]/g, '')));
    if (!name) { n.current?.focus(); return; } if (!(amount > 0)) { a.current?.focus(); return; }
    const words = parseWords(w.current?.value || ''); saveFixed([...list, { ...draft, name, amount, ...(words.length ? { words } : {}) }], `${josa(name, '을')} 고정 지출에 추가했습니다`);
    if (n.current) n.current.value = ''; if (a.current) a.current.value = ''; if (w.current) w.current.value = ''; setDraft(newFixed()); n.current?.focus();
  };
  const days: [string, string][] = Array.from({ length: 31 }, (_, i) => [String(i + 1), dayText(i + 1)]);
  const onKey = (e: React.KeyboardEvent) => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); add(); } };
  return <div className="fix-e">
    {list.map(f => <div key={f.id} className="fix-er">
      <input className="cin" defaultValue={f.name} aria-label="이름" placeholder="이름" onBlur={e => { const v = e.target.value.trim(); if (v && v !== f.name) put(f.id, { name: v }); }} />
      <input className="cin num" defaultValue={f.amount.toLocaleString('ko-KR')} inputMode="numeric" aria-label={`${f.name} 금액`} placeholder="금액" onBlur={e => { const v = Math.round(Number(e.target.value.replace(/[^\d]/g, ''))); if (v > 0 && v !== f.amount) put(f.id, { amount: v }); }} />
      <Select cls="tool" prefix="매월" value={String(f.day)} label={`${f.name} 나가는 날`} options={days} onChange={v => v && put(f.id, { day: Number(v) })} />
      <Select cls="tool" value={f.cat} label={`${f.name} 분류`} options={[...new Set([...cl, f.cat])]} onChange={v => v && put(f.id, { cat: v })} />
      <input className="cin" defaultValue={(f.words || []).join(', ')} aria-label={`${f.name} 가맹점 이름에 포함된 단어`} placeholder="가맹점 이름에 포함된 단어" onBlur={e => { const v = parseWords(e.target.value); if (v.join() !== (f.words || []).join()) put(f.id, { words: v.length ? v : undefined }); }} />
      <button className="tool del" aria-label={`${f.name} 삭제`} onClick={() => saveFixed(list.filter(x => x.id !== f.id), `${josa(f.name, '을')} 고정 지출에서 삭제했습니다`)}><Ico k="x" /></button>
    </div>)}
    <div className="fix-er fix-new">
      <input ref={n} className="cin" placeholder="이름, 예: 월세" aria-label="새 고정 지출 이름" onKeyDown={onKey} />
      <input ref={a} className="cin num" inputMode="numeric" placeholder="금액(원)" aria-label="새 고정 지출 금액" onKeyDown={onKey} />
      <Select cls="tool" prefix="매월" value={String(draft.day)} label="새 고정 지출이 나가는 날" options={days} onChange={v => v && setDraft(d => ({ ...d, day: Number(v) }))} />
      <Select cls="tool" value={draft.cat} label="새 고정 지출 분류" options={cl} onChange={v => v && setDraft(d => ({ ...d, cat: v }))} />
      <input ref={w} className="cin" placeholder="가맹점 이름에 포함된 단어(쉼표로 구분)" aria-label="새 고정 지출의 가맹점 이름에 포함된 단어" onKeyDown={onKey} />
      <button className="btn sm p" onClick={add}>추가</button>
    </div>
    <p className="cnote">이름이나 입력한 단어가 지출의 가맹점 이름에 들어 있고 금액이 비슷하면 지출한 것으로 봅니다. 고정 지출은 모든 기기에 동기화됩니다.</p>
  </div>;
}
