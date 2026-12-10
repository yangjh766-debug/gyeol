// 설정 화면. 다섯 묶음(화면, 기록, 자동화, 가계부, 자료)으로 나눈다.
// 화면 모양(모양, 밝기, 글자 크기, 강조색, 처음 화면)은 이 기기에만 저장하고(device.ts), 나머지는 동기화되는 설정에 저장한다(prefs.ts가 값을 해석한다).
import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { CATS, fmt, josa, Kind, today, VIEW_LABEL, ViewId } from './model';
import { importLegacy } from './chores';
import { legacyShopping } from './cook';
import { DIARY_LEN, hourLabel, KEEP_DAYS, menuHidden, menuPatch, moveGroup, moveInOrder, prefsOf, QUIZ_LEVELS, QUIZ_TYPES, sortByOrder, WEEKDAYS } from './prefs';
import { ACCENTS, accentOf, FONTS, LOOKS, setDevice, THEMES, useDevice } from './device';
import * as db from './db';
import { allRecs, applyRemote, bulkAdd, dropLocalKind, kindList, photoData, recsOf, removeWhere, restorePhoto, S, saveKind, saveNav, saveSettings, showToast, useV } from './store';
import { getToken, lastSync, setToken, syncNow, useSync } from './sync';
import { go, Ico, isComposing, openDrill, SAMPLE, Seg, setUI, Sw, UI } from './ui';
import { parseRule, RULE_CAPS, RULE_EXAMPLES, RULE_MAX, ruleCap, rulesOf, ruleText, toggleRule } from './rules';
import { shownIn } from './start';
import { Select } from './inputs';
import { workKinds, workSamples } from './work';
import { captureAddress } from './capture';
import { SAMPLE_TABLE, sampleRecs, stressRecs } from './samples';
import { groupOf, hasWork } from './pages';
import { resetViews } from './KindPage';
import { loadDay } from './PhotoPick';
import { cannotSave } from './KindTools';
import { ObsidianImport } from './ImportViews';
import { backupDoc, photoIds, photoPath, RECS_FILE } from './backup';
import { readBackupZip } from './restore';
import { ZipEntry, zipData, ZipWriter } from './zip';
import { NotesSettings, RemindSettings, settingsJump, SmsSettings, SpendRules } from './PullViews';
import { ClaudeLink, WorkLink } from './ClaudeLink';
import { InboundSettings } from './InboundViews';
import pkg from '../package.json';
const APP_VERSION: string = pkg.version;
import { DocsSettings } from './DocViews';
import { SweepSettings } from './SweepViews';

const TABS: [string, string][] = [['look', '화면'], ['rec', '기록'], ['auto', '자동화'], ['money', '가계부'], ['data', '자료']];
let tab = 'look'; // 다른 화면에 다녀와도 보던 묶음을 기억한다
const Row = ({ name, desc, children }: { name: string; desc?: ReactNode; children?: ReactNode }) => <div className="trow"><div className="o"><b>{name}</b>{desc ? <small>{desc}</small> : null}</div>{children ? <div className="ctl">{children}</div> : null}</div>;
// 켜고 끄는 스위치는 ui.tsx의 Sw(캘린더 화면의 구글 캘린더 창과 함께 쓴다)
const Hour = ({ value, label, onChange }: { value: number; label: string; onChange: (h: number) => void }) => <Select label={label} value={String(value)} options={Array.from({ length: 24 }, (_, h) => [String(h), hourLabel(h)] as [string, string])} onChange={v => onChange(Number(v))} />;
const Picks = ({ label, options, on, onToggle }: { label: string; options: [string, string][]; on: (v: string) => boolean; onToggle: (v: string) => void }) => <div className="chips" role="group" aria-label={label}>{options.map(([v, n]) => <button key={v} className="chip" aria-pressed={on(v)} onClick={() => onToggle(v)}>{n}</button>)}</div>;
const homeKinds = () => kindList().filter(k => !k.hidden && !k.sub && k.id !== 'stress' && k.space !== 'work');

/* ---------- 화면 ---------- */
function Look() {
  // 메뉴와 같은 차례로 늘어놓는다: 묶음의 차례, 그 안에서는 정해 둔 순서
  const d = useDevice(), p = prefsOf(S.settings), sorted = sortByOrder(homeKinds(), p.order), ks = p.groups.flatMap(g => sorted.filter(k => groupOf(k) === g)), ids = ks.map(k => k.id), gs = p.groups.filter(g => ks.some(k => groupOf(k) === g));
  const hide = (id: string, off: boolean) => saveNav(menuPatch(p, id, !off));
  const move = (id: string, dir: 1 | -1) => saveNav({ order: moveInOrder(ids, id, dir, (a, b) => groupOf(S.kinds.get(a)) === groupOf(S.kinds.get(b))) });
  const edge = (k: Kind, dir: 1 | -1) => moveInOrder(ids, k.id, dir, (a, b) => groupOf(S.kinds.get(a)) === groupOf(S.kinds.get(b))) === ids;
  return <>
    <section><h2>화면 모양</h2><p>이 기기에만 저장됩니다. 맥과 아이폰에서 다르게 쓸 수 있습니다.</p>
      <Row name="모양" desc="깔끔은 흰 바탕에 고딕 글꼴, 한지는 따뜻한 바탕에 명조 제목입니다"><Seg value={d.look} label="모양" options={LOOKS} onChange={v => setDevice({ look: v })} /></Row>
      <Row name="밝기"><Seg value={d.theme} label="밝기" options={THEMES} onChange={v => setDevice({ theme: v })} /></Row>
      <Row name="글자 크기"><Seg value={d.font} label="글자 크기" options={FONTS} onChange={v => setDevice({ font: v })} /></Row>
      <Row name="강조색" desc="오늘 날짜, 체크, 선택한 항목에 사용하는 색입니다"><div className="swatches" role="group" aria-label="강조색">{ACCENTS.map(([v, n]) => <button key={v} className="swatch" data-a={v} aria-pressed={accentOf(d) === v} aria-label={n} title={n} onClick={() => setDevice({ accent: v })}><i /><span>{n}</span></button>)}</div></Row>
      <Row name="시작 화면" desc="앱을 열었을 때 먼저 보이는 화면입니다"><Select label="시작 화면" value={d.home} options={[['today', '오늘'], ['insights', '인사이트'], ...ks.filter(k => !p.hidden.includes(k.id)).map(k => ['k/' + k.id, k.name] as [string, string])]} onChange={v => setDevice({ home: v || 'today' })} /></Row>
    </section>
    <section><h2>메뉴</h2><p>왼쪽 메뉴와 더보기에 표시할 종류와 그 순서, 묶음 순서를 정할 수 있습니다. 왼쪽 메뉴에서 묶음 이름이나 종류를 끌어서 옮기거나 메뉴 편집을 눌러 바꿀 수도 있습니다. 숨긴 종류의 기록은 삭제되지 않으며, 여기서 다시 표시할 수 있습니다. 숨긴 종류의 카드는 오늘 화면에도 표시되지 않습니다. 모든 기기에 적용됩니다.</p>
      <div className="btns"><button className="btn" onClick={() => setUI({ welcome: 'edit' }, true)}>기록할 항목 다시 선택</button></div>
      <h3 className="ngh">묶음 순서</h3>
      {gs.map((g, i) => <div key={g} className="trow"><div className="o"><b>{g}</b><small>{ks.filter(k => groupOf(k) === g).map(k => k.name).join(', ')}</small></div>
        <div className="ctl"><button className="btn rnd" aria-label={`${g} 묶음 위로 이동`} disabled={i === 0} onClick={() => saveNav({ groups: moveGroup(p.groups, gs, g, -1) })}><Ico k="up" /></button><button className="btn rnd" aria-label={`${g} 묶음 아래로 이동`} disabled={i === gs.length - 1} onClick={() => saveNav({ groups: moveGroup(p.groups, gs, g, 1) })}><Ico k="down" /></button></div></div>)}
      <h3 className="ngh">묶음 안의 종류</h3>
      {ks.map((k, i) => <div key={k.id} className="trow nrow">{i === 0 || groupOf(ks[i - 1]) !== groupOf(k) ? <span className="ngl">{groupOf(k)}</span> : null}<div className="o"><b>{k.name}</b></div>
        <div className="ctl"><button className="btn rnd" aria-label={`${k.name} 위로`} disabled={edge(k, -1)} onClick={() => move(k.id, -1)}><Ico k="up" /></button><button className="btn rnd" aria-label={`${k.name} 아래로`} disabled={edge(k, 1)} onClick={() => move(k.id, 1)}><Ico k="down" /></button>
          <Sw on={!menuHidden(p, k.id)} label={`${k.name} 보이기`} onChange={v => hide(k.id, !v)} /></div></div>)}
    </section></>;
}

/* ---------- 사진 앱 연결 확인 ----------
   켜 두었을 때 보관함을 실제로 읽을 수 있는지 한 번 확인해 보여 준다. 터미널에 권한이 없으면 다리가 알려 준 안내를 그대로 보여 준다 */
function PhotoCheck() {
  const sync = useSync(), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null), [n, again] = useState(0);
  useEffect(() => { if (SAMPLE || sync === 'off') return; let live = true; setMsg(null);
    loadDay(today(), today(), true).then(r => { if (live) setMsg('list' in r ? { ok: true, text: `사진 보관함에 접근할 수 있습니다. 오늘 찍은 사진은 ${r.list.length}장입니다.` } : { ok: false, text: r.error }); }); return () => { live = false; }; }, [n, sync === 'off']);
  if (SAMPLE) return <p className="note-ex">샘플 버전에서는 사진 앱에 연결하지 않고 예시 그림으로 화면만 보여 줍니다.</p>;
  if (sync === 'off') return <p className="note-ex">맥에서 결 앱을 켜면 사용할 수 있습니다.</p>;
  return <div className="trow"><div className="o"><b>연결 상태</b><small role="status">{msg ? msg.text : '사진 보관함을 확인하는 중입니다.'}</small></div><div className="ctl"><button className="btn sm" disabled={!msg} onClick={() => again(x => x + 1)}>다시 확인</button></div></div>;
}

/* ---------- 기록 ---------- */
function Records({ run }: { run: (label: string, f: () => Promise<string>) => void }) {
  const p = prefsOf(S.settings), ks = sortByOrder(kindList().filter(k => !k.hidden && !k.sub && k.id !== 'stress' && k.views.length > 1), p.order);
  const setView = (id: string, v: string | null) => { const views = { ...p.views }; if (v) views[id] = v; else delete views[id]; saveSettings({ views }); resetViews(); };
  return <>
    <section><h2>기록</h2>
      <Row name="한 주의 시작" desc="캘린더와 날짜 선택 화면에서 한 주가 시작되는 요일입니다"><Seg value={String(p.weekStart)} label="한 주의 시작" options={[['0', '일요일'], ['1', '월요일']]} onChange={v => saveSettings({ weekStart: Number(v) })} /></Row>
      <Row name="태그와 만난 사람 자동 추가" desc="일기나 메모를 쓰면 글에 나온 태그와 이름을 자동으로 추가합니다. 기능을 끄면 직접 추가한 것만 남습니다"><Sw on={p.autoTag} label="태그와 만난 사람 자동 추가" onChange={v => saveSettings({ autoTag: v })} /></Row>
    </section>
    <section><h2>사진 앱</h2><p>이 맥의 사진 앱 보관함에서 일기와 여행 기록으로 사진을 가져옵니다. 아이폰에서 찍은 사진도 iCloud 사진을 통해 이 맥에 저장되어 있으면 가져올 수 있습니다. 결 앱은 보관함을 읽기만 하며, 가려진 항목과 최근 삭제된 항목의 사진은 보여 주지 않습니다.</p>
      <Row name="사진 앱 연결" desc="켜면 일기와 여행 기록 창에 사진 앱에서 가져오기 버튼이 표시되고, 오늘 화면의 일기 카드에 오늘 찍은 사진 수가 표시됩니다. 일기 초안을 작성할 때는 오늘 찍은 사진 수와 시간대만 참고하며, 사진은 클로드에게 보내지 않습니다"><Sw on={p.connect.photos} label="사진 앱 연결" onChange={v => saveSettings({ connect: { ...p.connect, photos: v } })} /></Row>
      {p.connect.photos ? <PhotoCheck /> : null}</section>
    <section><h2>다시 보기</h2><p>저장한 기록을 1, 3, 7, 14, 30, 60일처럼 간격을 점점 늘려 가며 오늘 화면의 다시 보기 카드에 보여 줍니다. 기록 창에서 다시 보기에 추가한 기록과 아래에서 설정을 켠 기록이 대상이며, 보관한 기록은 제외됩니다.</p>
      <Row name="영구 메모" desc="영구 메모를 모두 다시 보기에 추가합니다"><Sw on={p.revisit.perm} label="영구 메모 다시 보기" onChange={v => saveSettings({ revisit: { ...(S.settings.revisit || {}), perm: v } })} /></Row>
      <Row name="틀리거나 놓친 하루 한 문제" desc="결과가 틀림이나 부분 정답인 문제를 추가합니다. 해설을 가리고 문제부터 보여 줍니다"><Sw on={p.revisit.quiz} label="틀리거나 놓친 문제 다시 보기" onChange={v => saveSettings({ revisit: { ...(S.settings.revisit || {}), quiz: v } })} /></Row>
      <Row name="하루 한도" desc="하루에 다시 볼 기록 수입니다. 한도를 넘는 기록은 다음 날로 넘깁니다"><Select label="하루 한도" value={String(p.revisit.limit)} options={[...new Set([3, 5, 7, 10, 15, 20, p.revisit.limit])].sort((a, b) => a - b).map(n => [String(n), `${n}건`] as [string, string])} onChange={v => saveSettings({ revisit: { ...(S.settings.revisit || {}), limit: Number(v) || 5 } })} /></Row>
    </section>
    <section><h2>종류별 기본 보기</h2><p>종류를 열 때 처음 표시할 보기입니다. 정하지 않으면 이 기기에서 마지막으로 본 보기로 열립니다.</p>
      <div className="vgrid">{ks.map(k => <div key={k.id} className="trow"><div className="o"><b>{k.name}</b></div><div className="ctl"><Select label={`${k.name} 기본 보기`} value={k.views.includes(p.views[k.id] as ViewId) ? p.views[k.id] : ''} none="마지막으로 본 보기" options={k.views.map(v => [v, v === 'ledger' ? '달마다' : VIEW_LABEL[v]] as [string, string])} onChange={v => setView(k.id, v)} /></div></div>)}</div>
    </section>
    <section><h2>업무 공간</h2><p>프로젝트, 회사, 업무, 결정 기록 종류를 만들고 왼쪽 위에서 개인과 업무를 바꿔 볼 수 있게 합니다. 업무의 프로젝트와 회사 칸은 그 종류에 적은 기록 제목에서 고릅니다. {hasWork() ? '업무 공간이 만들어졌습니다.' : '아직 만들지 않았습니다.'}</p>
      <div className="btns"><button className="btn" disabled={hasWork()} onClick={() => run('만드는 중', async () => { for (const k of workKinds()) saveKind(k); const c = await bulkAdd(workSamples(today()).map(x => ({ ...x, sample: true }))); return `업무 공간을 만들고 예시 ${c}건을 추가했습니다. 왼쪽 위에서 업무로 바꿔 보세요.`; })}>업무 공간 만들기(예시 포함)</button></div>
      {hasWork() ? <Row name="회신 대기 기준" desc="회신을 설정한 일수보다 오래 기다린 업무는 업무 공간의 오늘 화면 상단과 인사이트에 표시됩니다"><Select label="회신 대기 기준" value={String(p.work.waitDays)} options={[...new Set([1, 2, 3, 4, 5, 7, 10, 14, p.work.waitDays])].sort((a, b) => a - b).map(n => [String(n), `${n}일`] as [string, string])} onChange={v => saveSettings({ work: { ...(S.settings.work || {}), waitDays: Number(v) || 3 } })} /></Row> : null}</section>
    <section><h2>휴일</h2><p>공휴일 {S.settings.holidays.length}일이 들어 있습니다(2026년과 2027년). 휴일에만 하는 집안일의 날짜를 잡는 데 씁니다. 2028년부터는 더해야 합니다.</p></section></>;
}

/* ---------- 자동화의 규칙: 말로 적으면 조건과 할 일로 나눠 보여 주고 저장한다 ----------
   조건의 해석은 기기 안에서 규칙으로 한다(rules.ts의 parseRule). 실행은 서버가 지금 할 규칙을 판단하고 다리가 맡으며, 결과는 클로드 요청에 보고로 쌓인다 */
function Rules() {
  const v = useV(), s = S.settings, kinds = kindList().filter(k => !k.hidden && !k.sub), rules = rulesOf(s), cap = ruleCap(s), [q, setQ] = useState(''), T = today();
  const titled = useMemo(() => allRecs().filter(r => r.kind !== 'ask' && r.kind !== 'stress' && r.title.trim().length >= 2), [v]), parsed = q.trim() ? parseRule(q, kinds, titled) : null, ok = parsed && !('error' in parsed) ? parsed : null, pv = ok ? ruleText(ok, S.kinds) : null;
  const runs = recsOf('ask').filter(a => a.props.rule), ranToday = runs.filter(a => a.props.date === T).length, mine = rules.filter(r => !r.builtin);
  const add = () => { if (!ok) return; const name = q.trim().replace(/\s+/g, ' ').slice(0, 120);
    if (mine.length >= RULE_MAX) { showToast(`규칙은 ${RULE_MAX}개까지 만들 수 있습니다`); return; } if (mine.some(r => r.name === name)) { showToast('같은 규칙이 이미 있습니다'); return; }
    saveSettings({ rules: [...(s.rules || []), { id: 'r' + Date.now().toString(36), name, when: ok.when, job: ok.job, on: true, at: Date.now(), ...(ok.scope ? { scope: ok.scope } : {}), ...(ok.act ? { act: ok.act } : {}) }] }); setQ(''); showToast('규칙을 추가했습니다. 지금부터 추가하거나 바꾸는 기록에 적용됩니다.'); };
  return <section><h2>규칙</h2><p>어떤 조건에서 무엇을 할지 적으면 규칙이 됩니다. 조건이 맞으면 클로드가 실행하고, 결과는 클로드 요청에 보고로 기록됩니다. 같은 기록에 같은 규칙은 한 번만 실행됩니다.</p>
    <div className="form col words">
      <input className="kin" type="text" autoComplete="off" value={q} aria-label="규칙 만들기" placeholder={`예: ${RULE_EXAMPLES[1]}`} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); add(); } else if (e.key === 'Escape') setQ(''); }} />
      {!q.trim() ? <div className="wex"><span className="note-ex">조건을 먼저 적고 이어서 할 일을 적습니다. 저장하기 전에 해석한 결과를 보여 줍니다. 눌러서 입력</span>{RULE_EXAMPLES.map(x => <button key={x} className="tool" onClick={() => setQ(x)}>{x}</button>)}</div> : null}
      {q.trim() ? <div className="kpv wpv" aria-live="polite">{pv ? <><b>규칙</b><span className="pchip">언제: {pv.when}</span>{pv.target ? <span className="pchip">대상: {pv.target}</span> : null}<span className="pchip">무엇을: {pv.what}</span>{pv.how ? <span className="pchip">실행: {pv.how}</span> : null}</> : <span className="wun">{parsed && 'error' in parsed ? parsed.error : ''}</span>}</div> : null}
      {q.trim() ? <div className="btns"><button className="btn p" disabled={!ok} onClick={add}>규칙 추가</button><button className="btn q" onClick={() => setQ('')}>지우기</button></div> : null}
    </div>
    {rules.map(r => { const t = ruleText(r, S.kinds), mineRuns = runs.filter(a => a.props.rule === r.id).sort((x, y) => y.createdAt - x.createdAt), last = mineRuns[0];
      return <div key={r.id} className="trow rrow"><div className="o"><b>{r.builtin ? '회의 정리' : r.name}</b><small>언제: {t.when}</small>{t.target ? <small>대상: {t.target}</small> : null}<small>무엇을: {t.what}</small>{t.how ? <small>실행: {t.how}</small> : null}{last ? <small>최근 실행: {fmt(last.props.date)}, {last.props.status}</small> : null}</div>
        <div className="ctl">{mineRuns.length ? <button className="btn sm q" aria-label={`실행 기록 ${mineRuns.length}건 보기`} onClick={e => openDrill({ title: '규칙 실행 기록', ids: mineRuns.map(a => a.id), note: r.builtin ? '회의 정리' : r.name }, e)}>실행 기록 {mineRuns.length}건</button> : null}
          {r.builtin ? null : <button className="btn rnd" aria-label={`규칙 삭제: ${r.name}`} onClick={() => { saveSettings({ rules: (s.rules || []).filter(x => x.id !== r.id) }); showToast('규칙을 삭제했습니다'); }}><Ico k="trash" /></button>}
          <Sw on={r.on} label={r.builtin ? '회의 정리 자동 실행' : `규칙 사용: ${r.name}`} onChange={v => saveSettings({ rules: toggleRule(s.rules, r.id, v, Date.now()) })} /></div></div>; })}
    <Row name="하루 실행 한도" desc={`규칙이 하루에 실행될 수 있는 횟수입니다. 한도를 넘으면 다음 날 이어서 실행합니다. 오늘은 ${ranToday}번 실행했습니다`}><Select label="하루 실행 한도" value={String(cap)} options={[...new Set([...RULE_CAPS, cap])].sort((a, b) => a - b).map(n => [String(n), `${n}회`] as [string, string])} onChange={v => saveSettings({ ruleCap: Number(v) || 30 })} /></Row>
  </section>;
}

/* ---------- 자동화 ---------- */
function Auto() {
  const s = S.settings, p = prefsOf(s), on = (k: string) => s.auto?.[k] !== false, avoid = useRef<HTMLInputElement>(null);
  const setOn = (k: string, v: boolean) => saveSettings({ auto: { ...(s.auto || {}), [k]: v } }), setTime = (k: string, h: number) => saveSettings({ times: { ...(s.times || {}), [k]: h } });
  const setQuiz = (q: Partial<typeof p.quiz>) => saveSettings({ quiz: { ...p.quiz, ...q } }), setCook = (c: Partial<typeof p.cook>) => saveSettings({ cook: { ...p.cook, ...c } });
  const toggle = <T,>(list: T[], v: T) => list.includes(v) ? list.filter(x => x !== v) : [...list, v];
  const head = (k: string, name: string, desc: string) => <div className="shead"><div><h2>{name}</h2><p>{desc}</p></div><Sw on={on(k)} label={name} onChange={v => setOn(k, v)} /></div>;
  return <>
    <section><p>맥에서 결 앱과 클로드 다리가 켜져 있을 때 정해진 시각 이후에 자동으로 실행됩니다. 다리는 10분마다 할 일이 있는지 확인합니다. 클로드를 부르는 일은 이 맥의 Claude Code 구독 사용량을 씁니다. 쓸 것만 켜 두세요.{SAMPLE ? ' 샘플에서는 설정만 바꿔 볼 수 있으며, 실행되지는 않습니다.' : ''}</p></section>
    <section>{head('quiz', '하루 한 문제', '오늘의 문제가 없으면 문제를 하나 만듭니다.')}
      <Row name="실행 시각"><Hour label="하루 한 문제 실행 시각" value={p.times.quiz} onChange={h => setTime('quiz', h)} /></Row>
      <Row name="난이도"><Seg value={p.quiz.level} label="난이도" options={QUIZ_LEVELS.map(l => [l, l] as [string, string])} onChange={v => setQuiz({ level: v })} /></Row>
      <Row name="분야" desc="선택한 분야 중 최근에 덜 나온 분야에서 문제를 냅니다. 분야를 하나 이상 선택해야 합니다"><Picks label="분야" options={QUIZ_TYPES.map(t => [t, t] as [string, string])} on={v => p.quiz.types.includes(v)} onToggle={v => { const n = toggle(p.quiz.types, v); if (n.length) setQuiz({ types: QUIZ_TYPES.filter(t => n.includes(t)) }); else showToast('분야를 하나 이상 선택해 주세요'); }} /></Row></section>
    {shownIn('focus', p.hidden) ? <section>{head('focus', '오늘의 핵심 3가지 제안', '오늘 고른 핵심이 없으면 클로드가 기한, 중요도와 어제 못 끝낸 일을 보고 세 개를 제안해 오늘 화면의 카드에 추가합니다. 카드에서 바꾸거나 뺄 수 있습니다.')}
      <Row name="실행 시각"><Hour label="오늘의 핵심 3가지 제안 실행 시각" value={p.times.focus} onChange={h => setTime('focus', h)} /></Row>
      <Row name="하루 근무 시간" desc="핵심 3가지에 할당한 시간을 빼고 남는 여유 시간을 계산할 때 사용합니다"><Select label="하루 근무 시간" value={String(p.focus.hours)} options={[4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => [String(n), `${n}시간`] as [string, string])} onChange={v => saveSettings({ focus: { hours: Number(v) || 8 } })} /></Row></section> : null}
    <section>{head('dinner', '오늘 저녁 추천', '오늘 저녁 메뉴가 없으면 재료와 레시피, 최근에 먹은 메뉴를 보고 하나를 정하고, 사야 할 재료를 장보기에 추가합니다.')}
      <Row name="실행 시각"><Hour label="오늘 저녁 추천 실행 시각" value={p.times.dinner} onChange={h => setTime('dinner', h)} /></Row>
      <Row name="인원수" desc="선택한 인원에 맞춰 분량을 조절합니다"><Select label="인원수" value={String(p.cook.serves)} options={[1, 2, 3, 4, 5, 6].map(n => [String(n), `${n}인분`] as [string, string])} onChange={v => setCook({ serves: Number(v) || 2 })} /></Row>
      <Row name="추천받을 요일" desc="집에서 저녁을 먹는 요일만 켜 둡니다"><Picks label="추천받을 요일" options={WEEKDAYS.map((w, i) => [String(i), w] as [string, string])} on={v => p.cook.days.includes(Number(v))} onToggle={v => setCook({ days: toggle(p.cook.days, Number(v)).sort() })} /></Row>
      <Row name="못 먹는 음식" desc="쉼표로 구분해 입력합니다. 입력한 음식이 들어가는 메뉴는 추천하지 않습니다"><input ref={avoid} className="cin wide" type="text" key={p.cook.avoid} defaultValue={p.cook.avoid} placeholder="예: 오이, 고수" aria-label="못 먹는 음식" onBlur={e => { const v = e.target.value.trim(); if (v !== p.cook.avoid) setCook({ avoid: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></Row></section>
    <section>{head('diary', '일기 초안', '그날 일기가 없으면 발자취를 모아 초안을 씁니다. 사실만 쓰고, 발자취가 거의 없으면 쓰지 않습니다.')}
      <Row name="실행 시각"><Hour label="일기 초안 실행 시각" value={p.times.diary} onChange={h => setTime('diary', h)} /></Row>
      <Row name="초안 길이" desc={DIARY_LEN[p.diaryLen][1]}><Seg value={p.diaryLen} label="초안 길이" options={Object.entries(DIARY_LEN).map(([k, v]) => [k, v[0]] as [string, string])} onChange={v => saveSettings({ diaryLen: v })} /></Row></section>
    <section><h2>달력과 메일</h2><p>이 맥의 클로드 계정에 구글 캘린더와 지메일이 연결되어 있으면 일기 초안과 돌아보기를 쓸 때 참고합니다. 달력의 일정은 하루 일정표와 캘린더 화면에 표시합니다. 클로드는 읽기만 할 수 있고 메일을 보내지 못합니다. 아래에서 구글 캘린더로 보내기를 켠 경우 사용자가 보내기를 누른 일정만 만듭니다. 다른 요청에는 사용하지 않습니다.</p>
      <Row name="달력의 일정" desc="일정의 제목, 시간, 장소를 참고합니다. 켜면 오늘의 핵심 3가지에 있는 하루 일정표와 캘린더 화면에도 일정이 표시됩니다"><Sw on={p.connect.calendar} label="달력의 일정 사용" onChange={v => saveSettings({ connect: { ...p.connect, calendar: v } })} /></Row>
      <Row name="구글 캘린더로 보내기" desc="날짜가 있는 기록으로 구글 캘린더에 일정을 만듭니다. 보낼 때마다 확인을 받고, 일정을 만들기만 합니다. 이미 있는 일정을 수정하거나 삭제하지 않습니다. 제목, 날짜, 시간, 장소만 보내고 본문은 보내지 않습니다"><Sw on={p.connect.calendarWrite} label="구글 캘린더로 보내기" onChange={v => saveSettings({ connect: { ...p.connect, calendarWrite: v } })} /></Row>
      <Row name="받은 메일" desc="제목과 보낸 사람만 참고합니다. 본문은 읽지 않고 기록에 옮겨 적지 않습니다"><Sw on={p.connect.mail} label="받은 메일 사용" onChange={v => saveSettings({ connect: { ...p.connect, mail: v } })} /></Row>
      {p.connect.calendar || p.connect.mail ? <p className="note-ex">연결되어 있지 않거나 읽을 수 없으면 결 앱의 기록만으로 작성하고, 그 사실을 보고에 적습니다.</p> : null}</section>
    <InboundSettings />
    <section>{head('review', '주간 돌아보기', '한 달 기록을 읽고 변화 세 가지와 이번 주 할 일 세 가지를 정리합니다.')}
      <Row name="요일"><Select label="돌아보기 요일" value={String(p.times.reviewDow)} options={WEEKDAYS.map((w, i) => [String(i), w + '요일'] as [string, string])} onChange={v => setTime('reviewDow', Number(v))} /></Row>
      <Row name="실행 시각"><Hour label="주간 돌아보기 실행 시각" value={p.times.review} onChange={h => setTime('review', h)} /></Row></section>
    {hasWork() ? <section><div className="shead"><div><h2>반복 업무 자동 시작</h2><p>반복 업무 묶음에서 자동 시작을 선택한 묶음은 기준일(매월이면 1일, 매주면 그 주의 첫날)에 자동으로 시작해 해당 기간의 업무를 만듭니다. 맥이 꺼져 있었다면 기준일부터 3일 안에 시작합니다. 이미 시작한 기간의 업무는 다시 만들지 않습니다. 기본 설정은 꺼짐입니다.</p></div><Sw on={s.auto?.pack === true} label="반복 업무 자동 시작" onChange={v => setOn('pack', v)} /></div>
      <Row name="실행 시각"><Hour label="반복 업무 자동 시작 실행 시각" value={p.times.pack} onChange={h => setTime('pack', h)} /></Row>
      <Row name="자동 시작을 선택한 묶음" desc={recsOf('wpack').filter(r => r.props.auto).map(r => r.title).join(', ') || '아직 없습니다. 반복 업무에서 묶음을 열어 자동 시작을 선택해 주세요'} /></section> : null}
    <section><div className="shead"><div><h2>입력 다듬기</h2><p>빠른 입력이나 단축어로 기록을 추가하면 클로드가 제목을 짧게 정리하고 사람, 장소, 시간, 태그 같은 속성을 채웁니다. 입력한 글에 있는 내용만 넣고, 다듬은 뒤에는 실행 취소로 되돌릴 수 있습니다. 가계부와 수신함은 다듬지 않습니다. 입력할 때마다 이 맥의 Claude Code 구독 사용량을 조금 사용합니다. 기본 설정은 꺼져 있습니다.</p></div><Sw on={s.auto?.tidy === true} label="입력 다듬기" onChange={v => setOn('tidy', v)} /></div></section>
    <section><div className="shead"><div><h2>관계 제안</h2><p>기록을 저장할 때 본문에 나온 아는 이름(사람 기록과 장소 기록, 이름 칸에 쓴 적 있는 이름, 회사와 프로젝트)이 해당 기록의 칸이나 관계에 없으면 결재함에 추가하도록 제안합니다. 이 기기의 규칙으로 확인하며 클로드는 사용하지 않습니다. 처음 보는 이름과 약속은 기록 창의 버튼을 누를 때만 클로드로 찾습니다. 기본 설정은 꺼짐입니다.</p></div><Sw on={s.auto?.relSug === true} label="관계 제안" onChange={v => setOn('relSug', v)} /></div></section>
    <SweepSettings />
    <Rules />
    <section>{head('backup', '자동 백업', `하루에 한 번 모든 기록을 결 폴더 안의 백업 폴더에 파일로 저장합니다. 사진 포함 여부, iCloud Drive 복사, 보관 기간은 자료에서 설정합니다. 현재 ${p.backupKeep}일 치를 보관합니다.`)}</section></>;
}

/* ---------- 가계부 ---------- */
function Money() {
  const p = prefsOf(S.settings), k = S.kinds.get('money')!, cp = k.props.find(x => x.key === 'cat')!, cats = cp.options || CATS, input = useRef<HTMLInputElement>(null);
  const setCats = (list: string[]) => saveKind({ ...k, props: k.props.map(x => x.key === 'cat' ? { ...x, options: list } : x) });
  const used = (c: string) => recsOf('money').filter(r => r.props.cat === c).length;
  const add = () => { const v = input.current!.value.trim(); if (!v) return; if (cats.includes(v)) { showToast('같은 이름의 분류가 이미 있습니다'); return; } setCats([...cats, v]); input.current!.value = ''; };
  return <>
    <section><h2>가계부</h2>
      <Row name="월 예산" desc="월 예산을 설정하면 가계부에서 남은 돈을, 인사이트에서 예산 사용 속도를 볼 수 있습니다. 비워 두면 예산을 설정하지 않고 사용합니다"><input className="cin wide num" type="text" inputMode="numeric" key={String(S.settings.budget)} defaultValue={S.settings.budget ? S.settings.budget.toLocaleString('ko-KR') : ''} placeholder="예: 1,500,000" aria-label="월 예산(원)"
        onBlur={e => { const n = Number(e.target.value.replace(/[^\d]/g, '')) || null; if (n !== (S.settings.budget || null)) saveSettings({ budget: n }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></Row>
      <Row name="한 달의 시작일" desc={p.monthStart === 1 ? '달력의 한 달과 같습니다. 월급날에 맞추려면 시작일을 변경합니다' : `매달 ${p.monthStart}일부터 다음 달 ${p.monthStart - 1}일까지를 한 달로 계산합니다`}><Select label="한 달의 시작일" value={String(p.monthStart)} options={Array.from({ length: 28 }, (_, i) => [String(i + 1), `${i + 1}일`] as [string, string])} onChange={v => saveSettings({ monthStart: Number(v) || 1 })} /></Row>
    </section>
    <section><h2>분류</h2><p>가계부의 분류 목록입니다. 분류를 삭제해도 해당 분류로 기록한 내역은 그대로 남습니다.</p>
      <div className="tgs cats">{cats.map(c => <span key={c} className="tg" style={{ '--th': 82 } as any}>{c}{used(c) ? <i className="cn">{used(c)}</i> : null}<button aria-label={`${c} 삭제`} onClick={() => { if (cats.length <= 1) return; setCats(cats.filter(x => x !== c)); showToast(`분류 ${josa(c, '을')} 삭제했습니다${used(c) ? `. 내역 ${used(c)}건은 그대로 남습니다` : ''}`); }}>×</button></span>)}</div>
      <div className="form"><input ref={input} type="text" placeholder="새 분류, 예: 반려동물" aria-label="새 분류" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') add(); }} /><button className="btn p" onClick={add}>추가</button><button className="btn" onClick={() => { setCats(CATS); showToast('분류를 기본값으로 되돌렸습니다'); }}>기본값으로</button></div>
    </section>
    <SpendRules />
    <SmsSettings /></>;
}

/* ---------- 아이폰에서 바로 적기(아이폰 단축어) ----------
   아이폰의 단축어 앱으로 결 서버의 /api/capture에 한 줄을 보내는 단축어를 손으로 만드는 순서를 보여 준다. 서명된 단축어 파일은 만들지 않는다.
   주소는 지금 앱을 연 주소를 바탕으로 하고, 비밀번호는 화면에 그대로 보이지 않게 가리고 복사만 한다. 샘플 판에서는 값 없이 순서만 보인다.
   서버를 집 안 네트워크에 여는 일은 사용자가 비밀번호를 정하고 결 열기 (아이폰도 함께)로 직접 한다(이 화면은 열지 않는다) */
// 복사: 아이폰에서 http 주소로 연 화면은 보안 연결이 아니어서 navigator.clipboard가 없으므로 숨은 입력 칸을 거쳐 복사한다
async function copyText(text: string): Promise<boolean> {
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; } } catch { /* 아래 길로 */ }
  const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); Object.assign(t.style, { position: 'fixed', top: '0', left: '0', opacity: '0' }); document.body.appendChild(t); t.select(); t.setSelectionRange(0, text.length);
  let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; } t.remove(); return ok;
}
const SC_STEPS: [string, string][] = [
  ['새 단축어', '아이폰의 단축어 앱을 열고 오른쪽 위의 +를 눌러 새 단축어를 만듭니다. 이름은 "결에 적기"처럼 정합니다.'],
  ['입력할 글 받기', '"입력 요청" 동작을 추가하고 질문에 "무엇을 적을까요?"를 입력합니다. 사파리의 공유 버튼에서도 쓰려면 7단계에서 공유 시트를 켠 뒤, 글 대신 "단축어 입력"을 보내고 입력이 없을 때는 입력을 요청하도록 설정합니다.'],
  ['보낼 곳', '"URL 콘텐츠 가져오기" 동작을 추가하고 URL 칸에 아래의 주소를 붙여 넣습니다.'],
  ['방식과 헤더', '같은 동작을 펼쳐 방식을 POST로 바꿉니다. 헤더에 Authorization을 추가하고 값에 아래의 헤더 값을 붙여 넣습니다.'],
  ['본문', '요청 본문을 JSON으로 두고 텍스트 항목을 추가합니다. 키는 text, 값은 2단계의 "제공된 입력"(공유 시트에서는 "단축어 입력")입니다.'],
  ['결과 알림', '"알림 표시" 동작을 추가하고 내용에 "URL의 콘텐츠"를 넣습니다. 결 앱이 내용을 어디에 저장했는지 한 문장으로 알려 줍니다.'],
  ['홈 화면과 공유 시트', '단축어 설정에서 "홈 화면에 추가"로 아이콘을 만들고, "공유 시트에서 보기"를 켜면 사파리의 공유 버튼에서 바로 보낼 수 있습니다.'],
];
function ShortcutGuide() {
  const sync = useSync(), tok = getToken(), addr = captureAddress(location.origin), noPw = tok === 'dev';
  const copy = async (text: string, what: string) => showToast(await copyText(text) ? `${josa(what, '을')} 복사했습니다` : '복사하지 못했습니다. 값을 길게 눌러 직접 복사해 주세요.');
  const val = (name: string, shown: string, copyValue: string | null, desc?: string) => <div className="trow shc-v"><div className="o"><b>{name}</b><code>{shown}</code>{desc ? <small>{desc}</small> : null}</div>
    {copyValue != null ? <div className="ctl"><button className="btn sm" aria-label={`${name} 복사`} onClick={() => copy(copyValue, name)}><Ico k="clip" />복사</button></div> : null}</div>;
  return <section className="shc"><h2>아이폰에서 바로 적기</h2>
    <p>아이폰의 단축어 앱으로 결 앱을 열지 않고 한 줄을 보냅니다. 홈 화면의 단축어 아이콘을 누르거나, 사파리의 공유 버튼으로 보고 있는 글의 주소를 보냅니다. 받은 글은 빠른 입력과 같은 규칙으로 분류합니다. 금액이 있으면 가계부, "할 일:"로 시작하면 할 일, 주소는 스크랩, 종류를 알 수 없는 글은 수신함에 저장하고 어디에 저장했는지 알림으로 알려 줍니다. 같은 내용을 2분 안에 다시 보내면 한 번만 저장합니다.</p>
    <p className="note-ex shc-w">맥이 켜져 있고 같은 와이파이에 연결되어 있을 때 보낼 수 있습니다. 연결되지 않으면 단축어가 실패를 알립니다. 아이폰에서 연결하려면 맥에서 결 열기 (아이폰도 함께)로 결 앱을 켜 두어야 하며, 비밀번호를 정하고 직접 실행해야 합니다.</p>
    <ol className="shc-steps">{SC_STEPS.map(([t, d], i) => <li key={t}><span className="shc-n">{i + 1}</span><div><b>{t}</b><span>{d}</span></div></li>)}</ol>
    <h3 className="ngh">단축어에 넣을 값</h3>
    {SAMPLE ? <p className="note-ex">샘플에서는 주소와 비밀번호를 보여 주지 않습니다. 맥에서 실행한 결 앱의 설정에서 같은 위치에 실제 값이 표시됩니다.</p> : <>
      {val('URL', addr.url, addr.url, addr.local ? '지금은 이 맥에서 접속한 주소라 아이폰에서는 접속할 수 없습니다. 아이폰 사파리로 결 앱을 열고 이 화면에서 복사하거나, 결 열기 (아이폰도 함께) 창에 나온 주소 뒤에 /api/capture를 붙여 입력합니다.' : '현재 결 앱에 접속한 주소입니다.')}
      {val('헤더 이름', 'Authorization', 'Authorization')}
      {noPw ? val('헤더 값', 'Bearer 설정한 비밀번호', null, '이 기기에는 아직 비밀번호를 입력하지 않았습니다. 위의 동기화에서 결 열기 (아이폰도 함께)로 정한 비밀번호를 입력하면 여기서 복사할 수 있습니다.')
        : val('헤더 값', 'Bearer ●●●●●●●●', 'Bearer ' + tok, sync === 'locked' ? '이 기기에 입력한 비밀번호가 서버의 비밀번호와 맞지 않습니다. 위의 동기화에서 비밀번호를 먼저 수정해 주세요.' : '이 기기에 입력한 비밀번호입니다. 화면에는 표시하지 않고 복사만 할 수 있습니다.')}
      {val('본문의 키', 'text', 'text', '값은 단축어의 "제공된 입력"이나 "단축어 입력"입니다. 주소와 제목을 따로 보내려면 키 url과 title을 추가합니다. 결 서버는 받은 주소를 열어 보지 않고 스크랩에 저장하기만 합니다.')}</>}
    <p className="note-ex">결 앱을 열 수도 있습니다. 결 앱 주소 뒤에 ?q=적을 글을 붙여 열면 빠른 입력 창에 해당 글이 입력됩니다.</p>
  </section>;
}

/* ---------- 자료 ---------- */
function download(name: string, text: string) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
const SYNC_TEXT: Record<string, string> = { off: '서버가 없어 이 기기에만 저장하고 있습니다.', ok: '서버와 동기화되어 있습니다.', syncing: '서버와 동기화 중입니다.', offline: '서버에 연결할 수 없습니다. 연결되면 이어서 동기화합니다.', locked: '비밀번호가 맞지 않아 동기화하지 못하고 있습니다.' };
function Data({ run, busy }: { run: (label: string, f: () => Promise<string>) => void; busy: string }) {
  const sync = useSync(), backup = useRef<HTMLInputElement>(null), legacy = useRef<HTMLInputElement>(null), tok = useRef<HTMLInputElement>(null), p = prefsOf(S.settings);
  const samples = allRecs().filter(r => r.sample && r.kind !== 'stress').length, stress = recsOf('stress').length;
  const exportAll = () => { if (cannotSave()) return; download(`결_백업_${today()}.json`, JSON.stringify(backupDoc(S.settings, kindList(), [...S.recs.values()]))); showToast('모든 기록을 파일로 내보냈습니다. 사진은 포함되지 않습니다.'); };
  // 사진 포함 내보내기: 기록.json과 사진을 압축하지 않은 zip 하나로(backup.ts). 이 기기에 없는 사진은 서버에서 받는다
  const exportPhotos = () => { if (cannotSave()) return; run('사진을 포함한 백업을 만드는 중', async () => {
    const recs = [...S.recs.values()], ids = photoIds(recs), parts: Blob[] = [], z = new ZipWriter(b => { parts.push(new Blob([b as BlobPart])); }); let n = 0, miss = 0;
    await z.add(RECS_FILE, new TextEncoder().encode(JSON.stringify(backupDoc(S.settings, kindList(), recs, ids.length))));
    for (const id of ids) { const b = await photoData(id); if (!b) { miss++; continue; } await z.add(photoPath(id, 'full'), new Uint8Array(await b.full.arrayBuffer())); await z.add(photoPath(id, 'thumb'), new Uint8Array(await b.thumb.arrayBuffer())); n++; }
    await z.finish(); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(parts, { type: 'application/zip' })); a.download = `결_사진포함_${today()}.zip`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    return `기록과 사진 ${n.toLocaleString('ko-KR')}장을 파일 하나로 내보냈습니다${miss ? `. 사진 ${miss}장은 이 기기와 서버에서 찾지 못해 넣지 못했습니다` : ''}`; }); };
  const importAll = (f: File) => run('가져오는 중', async () => {
    const zip = /\.zip$/i.test(f.name), z = zip ? await readBackupZip(f.size, async (a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer())) : null;
    const j = z ? z.doc : JSON.parse(await f.text()); if (j.app !== 'jachwi') throw new Error('결 앱에서 내보낸 파일이 아닙니다');
    const c = await applyRemote([...j.kinds.map((k: any) => ({ type: 'kind' as const, id: k.id, doc: k })), ...j.recs.map((r: any) => ({ type: 'rec' as const, id: r.id, doc: r }))]);
    for (const r of j.recs) await db.put('dirty', 1, 'rec:' + r.id);
    // 사진: 이 기기에 없는 것만 넣고 서버로 올린다
    let ph = 0; if (z) for (const [id, x] of z.photos) { if (!x.full) continue; const read = async (e: ZipEntry) => new Blob([(await zipData(e, async (a, b) => new Uint8Array(await f.slice(a, b).arrayBuffer()))) as BlobPart], { type: 'image/jpeg' }); const full = await read(x.full); if (await restorePhoto(id, full, x.thumb ? await read(x.thumb) : full)) ph++; }
    syncNow();
    return `파일에서 ${c}건을 가져왔습니다${z ? `. 사진 ${ph.toLocaleString('ko-KR')}장을 새로 넣었습니다` : ''}. 이 기기에 더 최근에 수정한 기록이 있으면 해당 기록을 유지합니다.`;
  });
  const importOld = (f: File) => run('가져오는 중', async () => {
    const r = importLegacy(JSON.parse(await f.text())), shop = legacyShopping(r.shopping, today()); if (!r.chores.length && !shop.length) throw new Error('집안일 매니저 백업에서 가져올 내용을 찾지 못했습니다');
    const k = S.kinds.get('chore')!, merge = (key: string, add: string[]) => k.props.map(x => x.key === key ? { ...x, options: [...new Set([...(x.options || []), ...add.filter(Boolean)])] } : x);
    if (r.chores.length) saveKind({ ...k, props: merge('who', r.members).map(x => x.key === 'loc' ? { ...x, options: [...new Set([...(x.options || []), ...r.locations.filter(Boolean)])] } : x) });
    if (r.holidays.length) saveSettings({ holidays: [...new Map([...S.settings.holidays, ...r.holidays]).entries()].sort() as [string, string][] });
    const have = new Set(recsOf('shop').map(x => x.title)), fresh = shop.filter(x => !have.has(x.title));
    await bulkAdd([...r.chores.map(c => ({ kind: 'chore', ...c })), ...fresh.map(x => ({ kind: 'shop', ...x }))]);
    return `집안일 ${r.chores.length}건${shop.length ? `, 구매 목록 ${fresh.length}건을 장보기로` : ''} 가져왔습니다.`;
  });
  return <>
    {SAMPLE ? <><section><h2>샘플 버전</h2><p>샘플 버전은 서버 없이 사용할 수 있습니다. 기록은 이 브라우저에만 저장되고, 동기화와 내보내기는 쓸 수 없습니다.</p></section><ShortcutGuide /><NotesSettings /><DocsSettings /></> : <>
      <ClaudeLink copy={async (text, what) => showToast(await copyText(text) ? `${josa(what, '을')} 복사했습니다` : '복사하지 못했습니다. 명령을 길게 눌러 직접 복사해 주세요.')} />
      <WorkLink copy={async (text, what) => showToast(await copyText(text) ? `${josa(what, '을')} 복사했습니다` : '복사하지 못했습니다. 명령을 길게 눌러 직접 복사해 주세요.')} />
      <section><h2>동기화</h2><p>{SYNC_TEXT[sync]}{sync === 'ok' && lastSync() ? ` 마지막 동기화는 ${new Date(lastSync()).toLocaleTimeString('ko-KR')}입니다.` : ''}</p>
        <div className="form"><input ref={tok} type="password" defaultValue={getToken() === 'dev' ? '' : getToken()} placeholder="서버 비밀번호(맥에서만 쓸 때는 비워 둡니다)" aria-label="서버 비밀번호" /><button className="btn" onClick={() => { setToken(tok.current!.value.trim() || 'dev'); showToast('비밀번호를 변경하고 다시 동기화합니다'); }}>비밀번호 저장</button><button className="btn" onClick={() => syncNow()}>지금 동기화</button></div></section>
      <ShortcutGuide />
      <NotesSettings /><RemindSettings /><DocsSettings />
      <section><h2>모든 기록 내보내기</h2><p>모든 기록과 종류, 설정을 하나의 파일로 다운로드합니다. 사진을 포함해 내보내면 사진까지 zip 파일 하나에 담습니다. 가져올 때는 더 최근에 수정한 내용을 유지하고, 사진은 이 기기에 없는 것만 추가합니다.</p>
        <div className="btns"><button className="btn p" onClick={exportAll}>내보내기</button><button className="btn" onClick={exportPhotos} disabled={!!busy}>사진을 포함해 내보내기</button><button className="btn" onClick={() => backup.current?.click()} disabled={!!busy}>파일에서 가져오기</button><input ref={backup} type="file" accept="application/json,.json,application/zip,.zip" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importAll(f); e.target.value = ''; }} /></div>
        <Row name="자동 백업에 사진 포함" desc="켜면 맥에서 사진을 포함한 자동 백업 zip 파일을 만듭니다. 사진이 많으면 파일이 커집니다"><Sw on={p.backup.photos} label="자동 백업에 사진 포함" onChange={v => saveSettings({ backup: { ...p.backup, photos: v } })} /></Row>
        <Row name="iCloud Drive에 백업 복사" desc="켜면 맥에서 자동 백업 파일을 다 만든 뒤 그 파일만 iCloud Drive의 결 백업 폴더에 복사합니다. 기록 저장소는 옮기지 않으며, 이 맥에서 iCloud Drive가 켜져 있어야 합니다"><Sw on={p.backup.icloud} label="iCloud Drive에 백업 복사" onChange={v => saveSettings({ backup: { ...p.backup, icloud: v } })} /></Row>
        <Row name="자동 백업 보관 기간" desc="맥의 결 폴더 안 백업 폴더에 날짜별로 파일이 저장되며, 보관 기간이 지난 파일은 삭제됩니다. 자동 백업은 자동화에서 켜거나 끌 수 있습니다"><Select label="자동 백업 보관 기간" value={String(p.backupKeep)} options={[...new Set([...KEEP_DAYS, p.backupKeep])].sort((a, b) => a - b).map(n => [String(n), `${n}일`] as [string, string])} onChange={v => saveSettings({ backupKeep: Number(v) || 14 })} /></Row></section></>}
    <section><h2>집안일 매니저 가져오기</h2><p>집안일 매니저의 설정에서 "백업 내보내기"로 받은 파일을 선택하면 할 일, 주기, 담당, 다음 예정일, 완료 기록은 집안일로, 구매 목록은 장보기로 가져옵니다.</p>
      <div className="btns"><button className="btn" onClick={() => legacy.current?.click()} disabled={!!busy}>파일 선택</button><input ref={legacy} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) importOld(f); e.target.value = ''; }} /></div></section>
    <section><h2>옵시디언에서 가져오기</h2><p>옵시디언 보관함에서 마크다운 파일을 여러 개 선택하거나 폴더를 통째로 선택하면 메모로 가져옵니다. 파일은 이 브라우저에서만 읽고, 가져오기 전에 몇 건을 가져오고 몇 건을 건너뛰는지 보여 줍니다. 결 앱에서 내보낸 파일을 다시 가져와도 같은 기록은 두 번 가져오지 않습니다.</p>
      <ObsidianImport /></section>
    <section><h2>샘플 데이터</h2><p>화면을 가늠해 볼 수 있는 샘플 기록입니다. 샘플에는 표시가 붙어 있어 내가 쓴 기록과 섞여도 한 번에 삭제할 수 있습니다. 지금 샘플 {samples}건이 들어 있습니다.</p>
      <div className="btns"><button className="btn" disabled={!!busy || samples > 0} onClick={() => run('추가 중', async () => { if (!S.kinds.has(SAMPLE_TABLE.id)) saveKind({ ...SAMPLE_TABLE }); return `샘플 ${await bulkAdd(sampleRecs())}건을 추가했습니다`; })}>샘플 추가</button><button className="btn" disabled={!!busy || !samples} onClick={() => run('삭제 중', async () => `샘플 ${await removeWhere(r => !!r.sample && r.kind !== 'stress')}건을 삭제했습니다`)}>샘플 삭제</button></div></section>
    <section><h2>속도 테스트</h2><p>기록 1만 건을 이 기기에만 넣어 표 스크롤과 정렬이 버티는지 봅니다. 서버로 보내지 않고, 지우면 흔적이 남지 않습니다. 지금 테스트 기록 {stress.toLocaleString('ko-KR')}건이 있습니다.</p>
      <div className="btns"><button className="btn" disabled={!!busy || stress > 0} onClick={() => run('추가 중', async () => { const m = S.kinds.get('movie')!; saveKind({ id: 'stress', name: '속도 테스트', group: '내 종류', cover: 'poster', views: ['table'], props: m.props, updatedAt: 0 }, false); const c = await bulkAdd(stressRecs(), false); go('k/stress'); return `테스트 기록 ${c.toLocaleString('ko-KR')}건을 추가했습니다`; })}>1만 건 추가</button>
        <button className="btn" disabled={!!busy || !stress} onClick={() => run('삭제 중', async () => { const c = await removeWhere(r => r.kind === 'stress', false); dropLocalKind('stress'); return `테스트 기록 ${c.toLocaleString('ko-KR')}건을 삭제했습니다`; })}>테스트 기록 삭제</button></div></section></>;
}

export function Settings() {
  useV();
  const [, force] = useState(0), [busy, setBusy] = useState(''), n = allRecs().length;
  if (settingsJump.tab) { tab = settingsJump.tab; settingsJump.tab = ''; } // 가계부 화면의 「설정의 가계부에서 켜기」처럼 다른 화면이 고른 묶음으로 연다
  const run = async (label: string, f: () => Promise<string>) => { setBusy(label); try { showToast(await f()); } catch (e: any) { showToast('완료하지 못했습니다: ' + (e?.message || e)); } setBusy(''); };
  return <><div className="head hfit" style={{ '--fit': '760px' } as any}><div><h1>설정</h1><div className="sub">기록 {n.toLocaleString('ko-KR')}건, 결 {APP_VERSION}</div></div>
    <div className="tools"><Seg value={tab} label="설정 모음" options={TABS} onChange={v => { tab = v; force(x => x + 1); document.getElementById('main')?.scrollTo(0, 0); }} /></div></div>
    <div className="body set" data-space={UI.space}>
      {tab === 'look' ? <Look /> : tab === 'rec' ? <Records run={run} /> : tab === 'auto' ? <Auto /> : tab === 'money' ? <Money /> : <Data run={run} busy={busy} />}
      {busy ? <p className="note-ex">{busy}</p> : null}
    </div></>;
}
