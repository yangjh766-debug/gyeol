// 기록 하나를 여는 창. 속성과 본문을 고치고, 사진을 붙이고, 연결과 옵시디언 형태를 본다.
import { recall, remember } from './device';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, isDone, josa, Kind, linkTitles, Prop, Rec, relIds, today, toMarkdown, wday } from './model';
import { suggest } from './auto';
import { plainText } from './md';
import { Editor } from './Editor';
import { stackCount } from './chores';
import { addPhoto, allRecs, delRec, editKind, holidaySet, kindList, moveRec, patchRec, recsOf, renameWithToast, rollupsOf, rowsOf, S, showToast, sugCtx, useV } from './store';
import { RecTableButtons, RecTables, RowTrail } from './RecTableViews';
import { PARENT, tableIds } from './rectable';
import { sugOnSave } from './relfill';
import { SugBox } from './RelFillViews';
import { addPropTo, newKey } from './schema';
import { TYPE_LABEL } from './model';
import { prefsOf, sortByOrder } from './prefs';
import { rollText, rollupDrill } from './rollup';
import { authHeaders, syncNow, useSync } from './sync';
import { Ck, Ico, isComposing, openDrill, openRec, Pic, SAMPLE, Seg, setUI, SheetCover, tintHue, useDragClose, useUI } from './ui';
import { PhotoViewer, Shot } from './PhotoViewer';
import { RepeatEdit, SheetChecks } from './ExecViews';
import { setProp } from './views';
import { DateField, Pop, RelField, Select } from './inputs';
import { PropPanel } from './ColMenu';
import { fxText, FxVal } from './formula';
import { choreAct } from './special';
import { QuizQuestion, QuizSolution } from './Desk';
import { DinnerActions, RecipeBox } from './CookViews';
import { LitButton, Mentions, MiniMap, TidyBand } from './ZettelViews';
import { NOTE_JOBS, stageOf } from './zettel';
import { MergeButton } from './LinkViews';
import { MeetingBox } from './IntakeViews';
import { PackBox, ProjectBox, WaitBox } from './WorkViews';
import { ParaEdit, PlaceEdit } from './ParaViews';
import { RevisitButton } from './RevisitViews';
import { PickButton } from './PhotoPick';
import { openPerson, RelationPanel } from './RelationViews';
import { KNOW_KINDS } from './knowledge';
import { MakeTodo, TracePanel, TripBox } from './StitchViews';
import { TODO_FROM } from './stitch';
import { FavStar } from './FavViews';
import { SendButton } from './GcalViews';
import { DocBox } from './DocViews';
import { WorkBox } from './WorkLogViews';
import { RefsBox } from './InboundViews';
import { JournalButton } from './JournalViews';
import { sendable } from './calendar';
// 비어 있으면 접어 두는 지식 종류의 공통 속성
const KNOW_FOLD = ['type', 'by', 'status', 'prio', 'gist'];

// 이 기록을 두고 클로드에게 일을 시키는 칸. 요청은 "클로드 요청" 기록으로 남고, 클로드의 보고가 그 본문에 적힌다.
const asking = new Set<string>(), askSubs = new Set<() => void>(), askBump = () => askSubs.forEach(f => f());
function useAsking(id: string) { const [, t] = useState(0); useEffect(() => { const f = () => t(n => n + 1); askSubs.add(f); return () => { askSubs.delete(f); }; }, []); return asking.has(id); }
// auto: 서버가 지시문을 정해 둔 일의 이름(메모의 연결 제안과 다듬기). 화면에는 버튼의 말이 요청 제목으로 남는다
async function askAbout(rec: Rec, text: string, auto?: string) {
  text = text.trim(); if (!text || asking.has(rec.id)) return;
  asking.add(rec.id); askBump();
  try {
    const r = await fetch('/api/ask', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ text, target: rec.id, ...(auto ? { auto } : {}) }) });
    if (!r.ok) throw new Error(String(r.status));
    const j = await r.json();
    showToast(j.status === '완료' ? '클로드: ' + String(j.text).slice(0, 80) : j.status === '대기' ? '클로드 연결이 꺼져 있어 요청을 대기 중으로 바꿨습니다' : '클로드가 확인을 요청했습니다. 아래 보고를 확인해 주세요.');
  } catch { showToast('요청을 보내지 못했습니다. 서버가 켜져 있는지 확인해 주세요.'); }
  asking.delete(rec.id); askBump(); syncNow();
}
// 표지 추가 옆의 단추: 클로드가 표지 그림을 찾아 붙인다
function AutoCover({ rec }: { rec: Rec }) {
  const sync = useSync(), busy = useAsking(rec.id);
  return <button className="btn" disabled={busy} onClick={() => SAMPLE || sync === 'off' ? showToast('샘플에서는 표지를 가져올 수 없습니다. 맥에서 실행한 앱에서 클로드가 표지를 찾아 추가합니다.') : askAbout(rec, '표지 추가')}><Ico k="search" />{busy ? '표지를 찾는 중' : '표지 자동 추가'}</button>;
}
function AskBox({ rec, cover }: { rec: Rec; cover: boolean }) {
  const sync = useSync(), input = useRef<HTMLInputElement>(null), busy = useAsking(rec.id);
  const mine = recsOf('ask').filter(a => a.props.targetId === rec.id).sort((x, y) => y.createdAt - x.createdAt).slice(0, 4);
  const off = SAMPLE || sync === 'off';
  const send = (text: string, auto?: string) => { if (off || !text.trim()) return; if (input.current) input.current.value = ''; askAbout(rec, text, auto); };
  // 메모에는 제텔카스텐의 두 가지 일을 먼저 둔다: 관련된 메모를 찾아 연결을 제안받기, 영구 메모로 다듬기
  const jobs = rec.kind === 'note' ? Object.entries(NOTE_JOBS) : [], eg = jobs.length ? jobs[0][1] : cover ? '표지 추가' : '태그 추천';
  const chips = rec.kind === 'quiz' ? ['내 풀이에서 가장 약한 근거 하나만 짚어 줘', ...(rec.props.sol ? [] : ['해설 써 줘'])] : [...(cover ? ['표지 추가'] : []), ...(jobs.length ? [] : ['빈 속성 채우기']), '태그 추천'];
  return <div className="sh-sec ask"><h3>클로드에게 요청</h3>
    {off ? <p className="note-ex">{SAMPLE ? (jobs.length ? `샘플에서는 사용할 수 없습니다. 맥에서 앱을 실행하면 ${jobs.map(j => `"${j[1]}"`).join(', ')}를 클로드에게 요청하고 결과를 확인할 수 있습니다.` : `샘플에서는 사용할 수 없습니다. 맥에서 앱을 실행하면 여기에 "${eg}"처럼 적어 클로드에게 요청하고 결과를 확인할 수 있습니다.`) : '서버가 켜져 있을 때 쓸 수 있습니다.'}</p> : <>
      <div className="form"><input ref={input} type="text" placeholder={cover ? '예: 표지 추가, 감독과 연도 채워 줘' : '예: 태그 추천, 빈 속성 채워 줘'} aria-label="클로드에게 요청" disabled={busy} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') send(e.currentTarget.value); }} /><button className="btn p" disabled={busy} onClick={() => send(input.current?.value || '')}>{busy ? '처리 중' : '요청'}</button></div>
      <div className="chips">{jobs.map(([a, c]) => <button key={a} className="tool" disabled={busy} onClick={() => send(c, a)}>{c}</button>)}{chips.map(c => <button key={c} className="tool" disabled={busy} onClick={() => send(c)}>{c}</button>)}</div>
      {busy ? <p className="note-ex">클로드가 처리하고 있습니다. 길면 1분쯤 걸립니다. 창을 닫아도 계속됩니다.</p> : null}</>}
    {mine.map(a => <button key={a.id} className="askrow" onClick={() => openRec(a.id)}><b>{a.title}</b><span className="st" data-s={a.props.status}>{a.props.status}</span>{a.body ? <small>{plainText(a.body)}</small> : null}</button>)}
  </div>;
}

// 태그와 만난 사람: 알약 모양으로 보여 주고 그 자리에서 더하고 뺀다. 글에서 자동으로 붙은 것은 점선으로 표시하고, 빼면 다시 붙이지 않는다
function TagChips({ rec, p }: { rec: Rec; p: Prop }) {
  const list: string[] = rec.props[p.key] || [], auto = new Set<string>(rec.props.auto || []), person = p.key === 'people';
  const set = (next: string[], removed?: string) => patchRec(rec.id, { props: { [p.key]: next, ...(removed && auto.has(removed) ? { noAuto: [...new Set([...(rec.props.noAuto || []), removed])], auto: [...auto].filter(x => x !== removed) } : {}) } });
  const add = (raw: string) => { const xs = raw.split(/\s*,\s*/).map(x => x.trim()).filter(x => x && !list.includes(x)); if (xs.length) set([...list, ...xs]); };
  return <dd className="tgs">{list.map(t => <span key={t} className={'tg' + (person ? ' ps' : '') + (auto.has(t) ? ' au' : '')} style={{ '--th': tintHue(t) } as any} title={auto.has(t) ? '글을 보고 자동으로 추가했습니다' : undefined}>{person ? <button className="tgp" title="이 사람이 나온 기록 보기" onClick={() => openPerson(t)}><i>{t[0]}</i>{t}</button> : t}<button aria-label={`${t} 삭제`} onClick={() => set(list.filter(x => x !== t), t)}>×</button></span>)}
    <input className="tgin" type="text" placeholder={list.length ? '추가' : person ? '이름을 적고 Enter' : '태그를 적고 Enter'} aria-label={p.name + ' 추가'}
      onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(e.currentTarget.value); e.currentTarget.value = ''; } else if (e.key === 'Backspace' && !e.currentTarget.value && list.length) set(list.slice(0, -1), list[list.length - 1]); }}
      onBlur={e => { add(e.target.value); e.target.value = ''; }} /></dd>;
}
// 본문을 저장할 때 글에서 태그와 만난 사람을 뽑아 붙인다. 사용자가 뺀 것(noAuto)은 다시 붙이지 않는다
function autoFill(r: Rec, body: string): Record<string, any> {
  const k = S.kinds.get(r.kind), hasT = !!k?.props.some(p => p.key === 'tags'), hasP = !!k?.props.some(p => p.key === 'people' && p.type === 'tags');
  if ((!hasT && !hasP) || body.trim().length < 6 || r.kind === 'ask' || r.kind === 'recipe' || S.settings.autoTag === false) return {}; // 설정에서 끄면 붙이지 않는다
  const vt = new Set<string>(), vp = new Set<string>(); for (const x of allRecs()) { for (const t of (x.props.tags || []) as string[]) vt.add(t); if (Array.isArray(x.props.people)) for (const n of x.props.people as string[]) vp.add(n); }
  const s = suggest(r.title + '\n' + plainText(body), { tags: [...vt], people: [...vp] }), no = new Set<string>(r.props.noAuto || []), auto = new Set<string>(r.props.auto || []), out: Record<string, any> = {};
  for (const [key, found, ok] of [['tags', s.tags, hasT], ['people', s.people, hasP]] as [string, string[], boolean][]) { if (!ok) continue; const cur: string[] = r.props[key] || [], add = found.filter(x => !cur.includes(x) && !no.has(x)); if (add.length) { out[key] = [...cur, ...add]; add.forEach(x => auto.add(x)); } }
  if (Object.keys(out).length) out.auto = [...auto];
  return out;
}
// 본문을 저장할 때 붙일 값: 태그와 만난 사람(autoFill), 그리고 설정의 자동화에서 관계 제안을 켰으면 규칙으로 찾은 제안(결재함에 올라간다)
function saveProps(r: Rec, body: string): Record<string, any> {
  const a = autoFill(r, body); if (S.settings.auto?.relSug !== true) return a;
  const sug = sugOnSave({ ...r, body, props: { ...r.props, ...a } }, sugCtx()); return sug ? { ...a, sug } : a;
}
// 날짜 머리: 일력처럼 날은 크게, 달과 요일은 작게. 일요일과 공휴일은 붉게 적는다
function DateMast({ d }: { d: string }) { return <div className={'mast' + (holidaySet().has(d) || wday(d) === '일' ? ' red' : '')}><b>{Number(d.slice(8))}</b><span>{Number(d.slice(5, 7))}월 {wday(d)}요일<small>{d.slice(0, 4)}</small></span></div>; }

function PropEditor({ rec, p }: { rec: Rec; p: Prop }) {
  const v = rec.props[p.key];
  // PARA: 네 칸 단추와 짐작한 제안, 속한 곳은 이름을 직접 입력하거나 후보에서 고른다(ParaViews.tsx)
  if (p.key === 'para' && p.type === 'select') return <ParaEdit rec={rec} />;
  if (p.key === 'paraIn') return <PlaceEdit rec={rec} />;
  // 반복 할 일: 반복 고르기와 요일, 날짜, 휴일 미루기(ExecViews.tsx)
  if (p.key === 'rep' && rec.kind === 'todo' && p.type === 'select') return <RepeatEdit rec={rec} />;
  if (p.type === 'rating') return <dd className="rate">{[1, 2, 3, 4, 5].map(i => <button key={i} className={v >= i ? 'on' : v >= i - 0.5 ? 'half' : ''} aria-label={`별 ${i}개`} onClick={() => setProp(rec, p.key, v === i ? i - 0.5 : i)}>★</button>)}<span className="note-ex">{v != null ? v : '아직 없음'}</span></dd>;
  // 선택지에 없는 값(회의 정리가 넣은 담당 이름 따위)은 단추 묶음에 보이지 않으므로 선택 상자로 보여 준다
  if (p.type === 'select') return (p.options || []).length <= 4 && !p.from && (p.options || []).join('').length <= 16 && (v == null || v === '' || (p.options || []).includes(v))
    ? <dd><Seg value={v ?? p.def ?? null} label={p.name} options={(p.options || []).map(o => [o, o] as [string, string])} onChange={o => setProp(rec, p.key, v === o && p.key !== 'status' ? null : o)} /></dd>
    : <dd><Select cls="pin" value={v} options={p.options || []} label={p.name} none="정하지 않음" onChange={nv => setProp(rec, p.key, nv)} /></dd>;
  if (p.type === 'check') return <dd><Ck on={!!v} label={p.name} onToggle={() => setProp(rec, p.key, !v)} /></dd>;
  if (p.type === 'tags') return <TagChips rec={rec} p={p} />;
  if (p.type === 'date') return <dd><DateField cls="pin" value={v} label={p.name} onChange={nv => setProp(rec, p.key, nv)} /></dd>;
  // 관계: 가리키는 기록을 알약으로 보여 주고(누르면 그 기록을 연다), 선택 상자로 찾아 넣는다
  if (p.type === 'rel') { const ids = relIds(v).filter(id => S.recs.get(id) && !S.recs.get(id)!.deleted);
    return <dd className="tgs rels">{ids.map(id => <span key={id} className="tg rl"><button className="tgp" title="이 기록 열기" onClick={() => openRec(id)}>{S.recs.get(id)!.title || '제목 없음'}</button><button aria-label={`${S.recs.get(id)!.title} 연결 해제`} onClick={() => setProp(rec, p.key, ids.filter(x => x !== id))}>×</button></span>)}
      <RelField cls="tgin relin" value={ids} to={p.to || ''} many={p.many} label={p.name} fixed={!ids.length ? `${S.kinds.get(p.to || '')?.name || '기록'} 선택` : p.many ? '추가' : '바꾸기'} onChange={nv => setProp(rec, p.key, nv)} /></dd>; }
  const num = p.type === 'number', shown = v == null ? '' : num && p.key !== 'year' && Number.isFinite(Number(v)) ? Number(v).toLocaleString('ko-KR') : String(v), link = typeof v === 'string' && /^https?:\/\//.test(v);
  const save = (raw: string) => { const t = raw.trim(), n = Number(t.replace(/,/g, '')), nv = num ? (t === '' || !Number.isFinite(n) ? null : n) : (t || null); if (JSON.stringify(nv) !== JSON.stringify(v ?? null)) setProp(rec, p.key, nv); };
  // 한 줄에 다 들어가지 않는 글은 여러 줄 칸으로 보여 준다(잘린 채로 두지 않는다)
  if (!num && !link && shown.length > 24) return <dd className="long"><textarea className="pin" key={p.key + ':' + shown} defaultValue={shown} rows={Math.min(5, Math.ceil(shown.length / 26))} placeholder="비어 있음" aria-label={p.name} onBlur={e => save(e.target.value.replace(/\n+/g, ' '))} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} /></dd>;
  return <dd className={link ? 'haslink' : undefined}>{link ? <a className="btn sm" href={v} target="_blank" rel="noopener">열기</a> : null}<input className={'pin' + (num ? ' num' : '')} key={p.key + ':' + shown} type="text" {...(num ? { inputMode: 'decimal' as const } : {})} defaultValue={shown} placeholder="비어 있음" aria-label={p.name}
    onBlur={e => save(e.target.value)}
    onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></dd>;
}

export function Sheet() {
  useV();
  const ui = useUI(), rec = ui.open ? S.recs.get(ui.open) : undefined, [md, setMd] = useState(false), [busy, setBusy] = useState(false), [more, setMore] = useState(false), [trace, setTrace] = useState(false), [view, setView] = useState<{ r: string; i: number } | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null), timer = useRef<any>(null), file = useRef<HTMLInputElement>(null);
  const drag = useDragClose(() => { const t = bodyRef.current, r = ui.open ? S.recs.get(ui.open) : undefined; clearTimeout(timer.current); if (t && r && t.value !== r.body) patchRec(r.id, { body: t.value, props: saveProps(r, t.value) }); setUI({ open: null }, true); });
  useEffect(() => { setMd(false); setMore(false); setTrace(false); }, [ui.open]);
  // 본문의 [[제목]]이 가리키는 기록(편집기가 연결을 눌러 열 수 있게). 이 기록을 연결한 기록과 다른 관계는 아래 관계 칸(RelationPanel)이 관계 색인에서 꺼낸다
  const links = useMemo(() => {
    if (!rec) return { out: [] as Rec[] };
    const all = allRecs(), titles = linkTitles(rec.body);
    return { out: titles.map(t => all.find(r => r.title === t && r.id !== rec.id)).filter(Boolean) as Rec[] };
  }, [rec?.id, rec?.body, rec?.title, ui.open]);
  // 전체 화면(2026-12-05, 사용자 요청: 글을 쓸 때 넓게): 종류마다 기기에 기억한다(메모는 넓게, 할 일은 창으로 같은 식). 넓은 화면에서만 쓴다
  const [fullMap, setFullMap] = useState<Record<string, boolean>>(() => recall<Record<string, boolean>>('sheet-full', {}));
  if (!rec || rec.deleted) return null;
  const full = !!fullMap[rec.kind], setFull = (on: boolean) => { const m = { ...fullMap, [rec.kind]: on }; remember('sheet-full', m); setFullMap(m); };
  const kind = S.kinds.get(rec.kind), cover = kind && (kind.cover === 'poster' || kind.cover === 'square'), close = () => { flush(); setUI({ open: null }, true); };
  const flush = () => { clearTimeout(timer.current); const t = bodyRef.current; if (t && t.value !== rec.body) patchRec(rec.id, { body: t.value, props: saveProps(rec, t.value) }); };
  const onBody = () => { clearTimeout(timer.current); timer.current = setTimeout(flush, 500); };
  const addFiles = async (fs: FileList | null) => {
    if (!fs || !fs.length) return; setBusy(true);
    try { const ids: string[] = []; for (const f of Array.from(fs)) ids.push(await addPhoto(f)); patchRec(rec.id, { photos: cover ? [...ids.slice(0, 1), ...rec.photos.slice(1)] : [...rec.photos, ...ids] }); }
    catch { showToast('사진을 추가하지 못했습니다. 다른 사진으로 다시 해 보세요.'); }
    setBusy(false); if (file.current) file.current.value = '';
  };
  const shots = cover ? rec.photos.slice(1) : rec.photos;
  const ru = kind?.rollups?.length || kind?.formulas?.length ? rollupsOf(rec.kind)?.get(rec.id) : undefined;
  const isChore = rec.kind === 'chore', stack = isChore ? stackCount(rec.props, today(), holidaySet()) : 0, hist: { date: string; count?: number }[] = rec.props.history || [];
  // 지식 종류의 공통 속성(유형, 저자와 매체, 읽기 상태, 중요도, 한 줄 요약)은 비어 있으면 접어 두어 기록 창이 길어지지 않게 한다
  const plist = (kind?.props || []).filter(p => !(isChore && p.key === 'every' && rec.props.freq !== '직접 지정') && !(rec.kind === 'recipe' && p.key === 'ing') && !(p.key === 'paraIn' && !rec.props.para));
  const folded = more || !KNOW_KINDS.includes(rec.kind) ? [] : plist.filter(p => KNOW_FOLD.includes(p.key) && (rec.props[p.key] == null || rec.props[p.key] === ''));
  // 다른 종류로 옮기기: 빠른 입력이 종류를 잘못 알아봤을 때 쓴다. 메뉴에 보이는 같은 공간의 종류로만 옮긴다
  const nav = prefsOf(S.settings), targets = kind?.sub || rec.kind === 'file' ? [] : sortByOrder(kindList().filter(k => k.id !== rec.kind && !k.hidden && !k.sub && !nav.hidden.includes(k.id) && !['ask', 'stress', 'inbox', 'focus', 'file'].includes(k.id) && k.space === kind?.space), nav.order);
  const moveTo = (to: string | null) => { const k = to ? S.kinds.get(to) : undefined; if (!k) return; flush(); const from = kind?.name || '', m = moveRec(rec.id, k.id); if (!m) return;
    showToast(`${from}에서 ${josa(k.name, '으로')} 옮겼습니다${m.lost.length ? `. 옮기지 못한 속성: ${m.lost.join(', ')}` : ''}`, true); };
  return <>
    <div className="scrim" onClick={close} />
    <div className="sheet" role="dialog" aria-modal="true" aria-label="기록" key={rec.id} data-k={rec.kind} {...(full ? { 'data-full': '' } : {})} style={{ '--h': tintHue(String(rec.props.date || rec.title || rec.id)) } as any}>
      <i className="grab" aria-hidden="true" {...drag} /><button className="x" onClick={close} aria-label="닫기"><Ico k="x" /></button><FavStar fav={{ t: 'rec', id: rec.id }} name={rec.title || '제목 없음'} cls="x shfav" /><button className="x shfull" onClick={() => setFull(!full)} aria-pressed={full} aria-label={full ? '원래 크기로 보기' : '전체 화면으로 보기'} title={full ? '원래 크기로 보기' : '전체 화면으로 보기'}><Ico k={full ? 'small' : 'full'} /></button>
      <div className={'sh-top ' + (cover ? '' : 'np')}>{cover ? <SheetCover rec={rec} kind={kind} /> : null}<div>
        <RowTrail rec={rec} before={flush} />
        {rec.kind === 'diary' && rec.props.date ? <DateMast d={rec.props.date} /> : null}
        <div className="kind">{kind?.name}{isDone(kind, rec) ? ', 완료' : ''}</div>
        <input className="stitle" key={rec.kind + ':' + rec.title} defaultValue={rec.title} autoFocus={!rec.title} placeholder="제목" aria-label="제목" onBlur={e => { const t = e.target.value.trim() || '제목 없음'; if (t !== rec.title) renameWithToast(rec.id, t); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} />
        <SheetChecks rec={rec} />
        <dl className="props">{rec.kind === 'event' && [...S.kinds.values()].some(k => k.space === 'work' && !k.hidden) ? [<dt key="spt">구분</dt>, <dd key="sp"><Seg value={rec.space === 'work' ? 'work' : 'home'} label="구분" options={[['home', '개인'], ['work', '업무']]} onChange={v => { if (v !== (rec.space === 'work' ? 'work' : 'home')) patchRec(rec.id, { space: v as 'home' | 'work' }, { undo: true }); }} /></dd>] : null}{plist.filter(p => !folded.includes(p)).map(p => [<dt key={p.key + 't'}>{kind ? <PropName kind={kind} p={p} /> : p.name}</dt>, <PropEditor key={p.key} rec={rec} p={p} />])}
          {/* 계산 칸: 다른 종류의 기록을 모아 낸 값. 누르면 창을 닫고 그 기록들의 목록을 연다 */}
          {(kind?.rollups || []).filter(d => !('prop' in d.link && d.link.prop === PARENT && S.kinds.get(d.from)?.sub) || tableIds(rec).includes(d.from) || rowsOf(rec.id, d.from).length).map(d => { const t = rollText(d, ru?.[d.key] ?? null, S.kinds); return [<dt key={d.key + 't'}>{d.name}</dt>, <dd key={d.key}><button className="rub dk" aria-label={`${d.name} ${t || '없음'}, 포함된 기록 보기`} onClick={() => { flush(); const spec = rollupDrill(d, rec, S.kinds, recsOf); setUI({ open: null }); openDrill(spec, null); }}>{t || '없음'}<Ico k="right" /></button></dd>]; })}
          {/* 수식 칸: 같은 기록의 값으로 계산한 칸 */}
          {(kind?.formulas || []).map(f => [<dt key={f.key + 't'}>{f.name}</dt>, <dd key={f.key} className="fxv">{fxText((ru?.[f.key] ?? null) as FxVal) || '없음'}</dd>])}</dl>
        {folded.length ? <button type="button" className="padd2 pfold" title={folded.map(p => p.name).join(', ')} onClick={() => setMore(true)}><Ico k="down" />빈 속성 {folded.length}개 보기</button> : null}
        {kind && !['ask', 'stress'].includes(kind.id) ? <AddPropLink kind={kind} /> : null}
        {isChore ? <div className="btns" style={{ marginTop: 14 }}><button className="btn p" onClick={() => choreAct(rec, 'done')}>완료</button>{stack > 1 ? <button className="btn" onClick={() => choreAct(rec, 'doneAll')}>{stack}회 모두 완료</button> : null}<button className="btn" onClick={() => choreAct(rec, 'skip')}>건너뛰기</button></div> : null}
      </div></div>
      {/* 표지가 있는 종류(여행 따위)는 첫 사진이 표지이고, 사진 앱에서 가져온 나머지 사진은 아래에 보인다 */}
      {shots.length ? <div className="shots" data-n={Math.min(shots.length, 3)}>{shots.map((id, i) => <Shot key={id} id={id} onOpen={() => setView({ r: rec.id, i })} onRemove={() => patchRec(rec.id, { photos: rec.photos.filter(x => x !== id) }, { undo: true })} />)}</div> : null}
      {view && view.r === rec.id && shots[view.i] ? <PhotoViewer ids={shots} at={view.i} onClose={() => setView(null)} /> : null}
      <TidyBand rec={rec} before={flush} />
      {rec.kind === 'quiz' ? <QuizQuestion rec={rec} /> : null}
      {rec.kind === 'recipe' ? <RecipeBox rec={rec} /> : null}
      {rec.kind === 'meeting' ? <MeetingBox rec={rec} before={flush} /> : null}
      {rec.kind === 'wtask' ? <WaitBox rec={rec} /> : null}
      {rec.kind === 'wproject' ? <ProjectBox rec={rec} before={flush} /> : null}
      <RefsBox rec={rec} />
      {rec.kind === 'wpack' ? <PackBox rec={rec} /> : null}
      {rec.kind === 'trip' ? <TripBox rec={rec} before={flush} /> : null}
      <DocBox rec={rec} />
      <WorkBox rec={rec} before={flush} />
      {rec.kind === 'dinner' && rec.props.date === today() && rec.props.state === '추천' ? <div className="quiz-q dn"><DinnerActions d={rec} /></div> : null}
      <Editor rec={rec} taRef={bodyRef} linked={links.out} onInput={onBody} onLeave={flush} onLink={x => { flush(); openRec(x.id); }}
        placeholder={rec.kind === 'quiz' ? '내 답과 이유를 적습니다. 막히면 확실히 아는 것과 추측하는 것을 한 줄씩 써 봅니다.' : rec.kind === 'meeting' ? '결정, 할 일, 메모를 적습니다.' : rec.kind === 'wpack' ? '항목을 목록으로 적습니다. 한 줄에 "- 항목 이름, 기준일에서 며칠 뒤, 담당" 순서로 적습니다.' : rec.kind === 'recipe' || rec.kind === 'dinner' ? '조리 순서를 입력합니다. 줄 맨 앞에 1. 을 입력하면 번호 목록이 됩니다.' : '여기에 적습니다. [[제목]]처럼 적으면 다른 기록과 연결됩니다.'} />
      <RecTables rec={rec} before={flush} />
      <div className="btns"><button className="btn" onClick={() => file.current?.click()} disabled={busy}><Ico k="photo" />{busy ? '붙이는 중' : cover ? (rec.photos.length ? '표지 변경' : '표지 추가') : '사진 추가'}</button>
        <input ref={file} type="file" accept="image/*" multiple={!cover} hidden onChange={e => addFiles(e.target.files)} />
        <JournalButton rec={rec} before={flush} />
        <PickButton rec={rec} before={flush} />
        {cover && !rec.photos.length ? <AutoCover rec={rec} /> : null}
        {cover && rec.photos.length ? <button className="btn" onClick={() => patchRec(rec.id, { photos: rec.photos.slice(1) }, { undo: true })}>표지 삭제</button> : null}
        {/* 기록 안의 표: 표 추가 창과 자료 넣기 칸은 위의 표 묶음 자리에 열린다(RecTableViews.tsx) */}
        <RecTableButtons rec={rec} />
        {TODO_FROM.includes(rec.kind) ? <MakeTodo rec={rec} body={() => bodyRef.current?.value ?? rec.body} before={flush} /> : null}
        {rec.kind === 'diary' ? <button className="btn" aria-expanded={trace} onClick={() => setTrace(!trace)}><Ico k="aim" />그날의 발자취 넣기</button> : null}
        {/* 구글 캘린더로 보내기: 설정에서 켰고 날짜가 있는 기록에만(GcalViews.tsx). 이미 보냈으면 구글 캘린더에서 열기 */}
        {sendable(rec) ? <SendButton rec={rec} before={flush} /> : null}
        <LitButton rec={rec} before={flush} />
        {/* 다른 메모에 합치기: 임시 메모는 위의 정리 띠에 있으므로 다른 단계의 메모에만 둔다 */}
        {rec.kind === 'note' && stageOf(rec) !== '임시' ? <MergeButton rec={rec} before={flush} after={id => openRec(id)} /> : null}
        <RevisitButton rec={rec} />
        {rec.kind === 'focus' && rec.props.ref && S.recs.get(rec.props.ref) && !S.recs.get(rec.props.ref)!.deleted ? <button className="btn" onClick={() => { flush(); openRec(rec.props.ref); }}>고른 할 일 열기</button> : null}
        {!['ask', 'stress', 'focus'].includes(rec.kind) && targets.length ? <Select cls="btn mv" value="" hint="다른 종류로 옮기기" label="다른 종류로 옮기기" options={targets.map(k => [k.id, k.name] as [string, string])} onChange={moveTo} /> : null}
        <button className="btn" onClick={() => { const id = rec.id, t = rec.title; setUI({ open: null }, true); const n = delRec(id); showToast(`${josa(t || '기록', '을')} 삭제했습니다${n ? `. 기록 안의 표의 줄 ${n.toLocaleString('ko-KR')}줄도 함께 삭제했습니다` : ''}`, true); }}><Ico k="trash" />삭제</button></div>
      {trace && rec.kind === 'diary' ? <TracePanel rec={rec} body={() => bodyRef.current?.value ?? rec.body} set={b => { if (bodyRef.current) bodyRef.current.value = b; }} before={flush} close={() => setTrace(false)} /> : null}
      {rec.kind === 'quiz' ? <QuizSolution rec={rec} /> : null}
      {rec.kind !== 'ask' && rec.kind !== 'stress' ? <AskBox rec={rec} cover={!!cover} /> : null}
      {isChore && hist.length ? <div className="sh-sec"><h3>마친 기록 {hist.reduce((s, h) => s + (h.count || 1), 0)}회{rec.props.skipped ? `, 건너뜀 ${rec.props.skipped}회` : ''}</h3><p className="note-ex">{hist.slice(0, 12).map(h => `${fmt(h.date)} ${wday(h.date)}${h.count ? ` ${h.count}회` : ''}`).join(', ')}{hist.length > 12 ? ' 외' : ''}</p></div> : null}
      <MiniMap rec={rec} before={flush} />
      <SugBox rec={rec} before={flush} />
      <RelationPanel rec={rec} before={flush} />
      <Mentions rec={rec} before={flush} set={body => { if (bodyRef.current) bodyRef.current.value = body; }} />
      <div className="sh-sec"><details className="md" open={md} onToggle={e => setMd((e.target as HTMLDetailsElement).open)}><summary>옵시디언으로 보내면 이렇게 저장됩니다</summary>{md ? <><pre>{toMarkdown({ ...rec, body: bodyRef.current?.value ?? rec.body }, kind, id => S.recs.get(id)?.title)}</pre>
        <div className="btns" style={{ marginTop: 10 }}><button className="btn" onClick={() => navigator.clipboard?.writeText(toMarkdown(rec, kind, id => S.recs.get(id)?.title)).then(() => showToast('마크다운을 복사했습니다'), () => showToast('복사하지 못했습니다. 글을 직접 선택해 복사해 주세요.'))}>마크다운 복사</button></div></> : null}</details></div>
    </div>
  </>;
}

// 기록 창의 속성 이름: 누르면 그 자리에서 속성 편집 창(이름, 유형, 선택지, 관계, 순서, 삭제)이 뜬다
function PropName({ kind, p }: { kind: Kind; p: Prop }) {
  const [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null);
  return <><button ref={btn} type="button" className="pnm" aria-haspopup="dialog" aria-expanded={open} title="속성 편집" onClick={() => setOpen(!open)}>{p.name}</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={() => { setOpen(false); btn.current?.focus(); }} cls="menu colm" title={`${p.name} 편집`}><div className="cm" role="dialog" aria-label={`${p.name} 편집`} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); setOpen(false); btn.current?.focus(); } }}>
      <PropPanel kind={kind} col={{ id: p.key, name: p.name, type: p.type, p }} where="sheet" onDone={() => setOpen(false)} /></div></Pop> : null}</>;
}
// 기록 창에서 속성 추가: 이름과 유형만 정하는 짧은 창. 관계와 수식은 표의 + 버튼에서 만든다
function AddPropLink({ kind }: { kind: Kind }) {
  const [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null), n = useRef<HTMLInputElement>(null), [type, setType] = useState<Prop['type']>('text');
  const add = () => { const name = n.current?.value.trim() || ''; if (!name) { n.current?.focus(); return; }
    const key = newKey(kind), p: Prop = { key, name, type, ...(type === 'select' ? { options: ['예정', '진행 중', '완료'] } : {}) };
    if (editKind(kind.id, k => addPropTo(k, p), `${kind.name}에 ${name} 속성을 추가했습니다`)) setOpen(false); };
  return <><button ref={btn} type="button" className="padd2" onClick={() => setOpen(!open)} aria-expanded={open}><Ico k="plus" />속성 추가</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={() => setOpen(false)} cls="menu colm" title="속성 추가"><div className="cm pe">
      <label className="pe-r"><span>이름</span><input ref={n} autoFocus className="pin cm-n" type="text" placeholder="속성 이름" aria-label="속성 이름" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') add(); }} /></label>
      <div className="pe-r"><span>유형</span><Select value={type} label="유형" options={(['text', 'number', 'select', 'date', 'check', 'tags', 'rating'] as Prop['type'][]).map(t => [t, TYPE_LABEL[t]] as [string, string])} onChange={v => setType((v || 'text') as Prop['type'])} /></div>
      <div className="pe-b"><button type="button" className="btn p sm" onClick={add}>추가</button></div></div></Pop> : null}</>;
}
