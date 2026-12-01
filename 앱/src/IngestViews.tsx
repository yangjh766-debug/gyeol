// 자료 넣기 화면: 파일이나 붙여 넣은 글을 받아 규칙으로 바로 계획을 세워 미리 보여 주고, 다리가 켜져 있으면 클로드에게 요약만 보내 계획을 다듬는다.
// 넣을 곳, 칸 이름, 유형, 선택지, 제목 칸, 넣지 않을 칸을 고칠 수 있고, 승인해야 만든다(store.ts의 ingestApply, 실행 취소 한 번). 계산은 ingest.ts
// 들어오는 길: 빠른 입력(자료 넣기 버튼, 끌어다 놓기, 여러 줄 붙여 넣기)과 화면 전체에 끌어다 놓기는 IngestSheet, 기록 창의 표 추가와 더보기의 자료로 줄 추가는 IngestPanel을 그 자리에 연다
import { useEffect, useMemo, useRef, useState } from 'react';
import { josa, Kind, PropType, today, TYPE_LABEL, uid } from './model';
import { buildTable, checkTable, hostTitleOf, checkText, ColGuess, ColPlan, Ctx, fromText, guessCols, ING, ING_KEY, Item, itemRec, PASTE_NAME, Plan, readInput, relIdOf, relShareOf, rulePlan, sameOrigin, sampleRows, Src, summaryOf, TablePlan, targetKind, TextPlan, textRule, titleIndex, Where, withWhere } from './ingest';
import { childrenNow, ingestApply, kindList, mainRecs, recsOf, rowsOf, S, showToast, useV } from './store';
import { tablesOf } from './rectable';
import { CHANGEABLE } from './schema';
import { propText } from './csv';
import { plainText } from './md';
import { menuHidden, prefsOf, sortByOrder } from './prefs';
import { authHeaders, useSync } from './sync';
import { Select } from './inputs';
import { Ck, go, Ico, isComposing, openRec, SAMPLE, Seg, setUI, useDragClose } from './ui';
import { HandwritingAdd } from './IntakeViews';

/* ---------- 여는 길 ---------- */
export interface IngestInput { file?: File; files?: File[]; text?: string }
let pending: IngestInput | null = null;
// 빠른 입력과 화면 전체에 끌어다 놓기에서 자료 넣기 창을 연다
export function openIngest(input: IngestInput = {}) { pending = input; setUI({ cap: false, ingest: true }); }
export const hasFiles = (e: DragEvent | React.DragEvent) => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');

export function IngestSheet() {
  const [input] = useState(() => { const p = pending; pending = null; return p || {}; });
  const close = () => setUI({ ingest: false }, true), drag = useDragClose(close);
  return <>
    <div className="scrim ings" onClick={close} />
    <div className="sheet ingsh" role="dialog" aria-modal="true" aria-label="자료 넣기" onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e) && !document.querySelector('.pop')) { e.stopPropagation(); close(); } }}>
      <i className="grab" aria-hidden="true" {...drag} /><button className="x" onClick={close} aria-label="닫기"><Ico k="x" /></button>
      <div className="kind">자료 넣기</div><h2>자료를 알맞은 곳에 넣습니다</h2>
      <IngestPanel ctx={{ at: 'cap' }} input={input} onClose={close} />
    </div>
  </>;
}

/* ---------- 자료 넣기 창 ---------- */
type Ai = { s: 'off' | 'sample' | 'wait' | 'done' | 'fail'; note?: string; fixes?: string[]; next?: Plan };
const TYPES = CHANGEABLE.map(t => [t, TYPE_LABEL[t]] as [string, string]);
export function IngestPanel({ ctx, input, onClose, onDone }: { ctx: Ctx; input?: IngestInput; onClose: () => void; onDone?: (kindId: string) => void }) {
  useV();
  const sync = useSync(), year = Number(today().slice(0, 4));
  const [src, setSrc] = useState<Src | null>(null), [cols, setCols] = useState<ColGuess[]>([]), [plan, setPlan0] = useState<Plan | null>(null), [alt, setAlt] = useState<TextPlan | null>(null), [pv, setPv] = useState(0);
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [photos, setPhotos] = useState<File[] | null>(null), [ai, setAi] = useState<Ai>({ s: 'off' }), [paste, setPaste] = useState(false), [over, setOver] = useState(false), [opts, setOpts] = useState(-1);
  // touched: 칸이나 이름을 고쳤다(늦게 온 클로드의 제안으로 덮어쓰지 않는다). whereSet: 넣을 곳만 바꿨다(클로드의 칸 제안은 받고 넣을 곳은 사용자가 고른 대로 둔다)
  const touched = useRef(false), whereSet = useRef<Where | null>(null), askN = useRef(0), inp = useRef<HTMLInputElement>(null), area = useRef<HTMLTextAreaElement>(null), box = useRef<HTMLDivElement>(null);
  const ix = useMemo(() => titleIndex(mainRecs(), S.kinds), []);
  const host = ctx.parent ? S.recs.get(ctx.parent) : undefined;
  const hostTables = useMemo(() => host ? tablesOf(host, childrenNow(), S.kinds).filter(e => !e.linked).map(e => e.kind.id) : [], [host?.id]);
  const okKind = (id: string) => targetKind(S.kinds.get(id));
  // 빠른 입력에서 표 자료의 기본 넣을 곳: 자료실이 메뉴에 보이면 자료실의 새 기록 안의 표. 꺼 두었거나 지웠으면 새 종류
  const defHost = ctx.at === 'cap' && okKind('artifact') && !menuHidden(prefsOf(S.settings), 'artifact') ? 'artifact' : undefined;
  const alive = (id: string) => { const r = S.recs.get(id); return !!r && !r.deleted; };
  // 고치면 클로드의 계획이 늦게 와도 덮어쓰지 않는다(바꾸기 버튼으로 고른다)
  const edit = (p: Plan) => { touched.current = true; setPlan0(p); };
  const replace = (p: Plan) => { setPlan0(p); setPv(v => v + 1); };

  const start = (s: Src) => {
    setErr(''); setPhotos(null); touched.current = false; whereSet.current = null; setOpts(-1);
    let r: Plan, cs: ColGuess[] = [];
    if (s.t === 'table') { cs = guessCols(s, year, ix); r = rulePlan(s, cs, ctx, S.kinds, sameOrigin(s.name, S.kinds.values(), ctx.at === 'host' ? hostTables : undefined, alive), defHost); }
    else r = textRule(s, okKind);
    setSrc(s); setCols(cs); replace(r); setAlt(r.t === 'text' && r.mode === 'split' ? { ...r, mode: 'one', items: [r.items[r.items.length - 1]] } : null);
    ask(s, cs, r);
  };
  const ask = async (s: Src, cs: ColGuess[], r: Plan) => {
    const my = ++askN.current;
    if (SAMPLE) { setAi({ s: 'sample' }); return; }
    if (sync === 'off') { setAi({ s: 'off' }); return; }
    setAi({ s: 'wait' });
    try {
      const res = await fetch('/api/ingest/plan', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ sum: summaryOf(s, cs, ctx) }), signal: AbortSignal.timeout(170000) });
      const j = await res.json().catch(() => ({}));
      if (my !== askN.current) return;
      if (!res.ok) throw new Error(j.error || '클로드의 제안을 받지 못했습니다');
      // 서버가 검사한 답을 원본 전체를 두고 한 번 더 검사한다(관계는 표본 500줄로)
      const c = s.t === 'table' ? checkTable(j.raw, { heads: s.heads, cols: cs, kinds: S.kinds, ctx, hostTables, rule: r as TablePlan, relShare: (i, k) => relShareOf(sampleRows(s.rows, 500).map(x => x[i] || ''), cs[i]?.many, k, ix) })
        : checkText(j.raw, s, S.kinds, okKind, r as TextPlan);
      if ('error' in c) throw new Error(c.error);
      if (touched.current) { setAi({ s: 'done', fixes: c.fixes, next: c.plan }); return; }
      // 넣을 곳만 바꿨으면 클로드의 칸 이름과 유형은 받고 넣을 곳은 사용자가 고른 대로 둔다
      const w = whereSet.current, cp = w && c.plan.t === 'table' && s.t === 'table' ? withWhere(c.plan, w, s.heads, S.kinds, cs) : c.plan;
      take(cp, r); setAi({ s: 'done', fixes: c.fixes });
    } catch (e: any) { if (my === askN.current) setAi({ s: 'fail', note: e?.name === 'TimeoutError' ? '클로드가 제때 답하지 않았습니다' : String(e?.message || e) }); }
  };
  // 클로드의 계획을 쓴다. 글은 다른 방식(하나로, 나누기)의 계획을 남겨 두어 바꿔 볼 수 있게 한다
  const take = (p: Plan, r: Plan | null = plan) => {
    if (p.t === 'text' && r?.t === 'text' && r.mode !== p.mode) setAlt(r);
    else if (p.t === 'text' && alt && alt.mode === p.mode) setAlt(null);
    replace(p); touched.current = false;
  };

  const load = async (f: File) => {
    setBusy(true); setErr('');
    try {
      if (f.size > ING.bytes) throw new Error('파일이 20MB보다 커서 읽을 수 없습니다. 나눠서 넣어 주세요');
      const r = await readInput(f.name, f.type, new Uint8Array(await f.arrayBuffer()), ctx, year);
      if ('photo' in r) { if (ctx.at === 'cap') { setPhotos([f]); setSrc(null); setPlan0(null); } else setErr('사진은 빠른 입력의 손글씨 사진 올리기로 읽습니다'); }
      else if ('error' in r) setErr(r.error);
      else start(r);
    } catch (e: any) { setErr(String(e?.message || '파일을 읽지 못했습니다')); }
    setBusy(false); if (inp.current) inp.current.value = '';
  };
  const loadFiles = (fs: File[]) => {
    if (!fs.length) return;
    const pics = fs.filter(f => /^image\//.test(f.type));
    if (ctx.at === 'cap' && pics.length === fs.length) { setPhotos(pics); setSrc(null); setPlan0(null); return; }
    if (fs.length > 1) showToast('파일은 한 번에 하나씩 넣어 주세요. 첫 번째 파일만 읽습니다');
    load(fs[0]);
  };
  const loadText = (t: string) => { const r = fromText(PASTE_NAME, t, ctx, year); if ('error' in r) setErr(r.error); else { setPaste(false); start(r); } };
  useEffect(() => {
    if (input?.files?.length) loadFiles(input.files); else if (input?.file) loadFiles([input.file]); else if (input?.text) loadText(input.text);
    (box.current?.querySelector('button, input, textarea') as HTMLElement | null)?.focus({ preventScroll: true });
  }, []);
  const drop = (e: React.DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); setOver(false); loadFiles(Array.from(e.dataTransfer.files)); };
  const dragOver = (e: React.DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); e.stopPropagation(); setOver(true); };
  const reset = () => { askN.current++; setSrc(null); setPlan0(null); setAi({ s: 'off' }); setErr(''); setPhotos(null); };

  /* ---------- 넣기 ---------- */
  const run = async () => {
    if (!src || !plan || busy) return; setBusy(true);
    const at = Date.now(), origin = { f: src.name, at };
    try {
      if (plan.t === 'table' && src.t === 'table') {
        const w = plan.where, existing = w.t === 'kind' ? (w.parent ? rowsOf(w.parent, w.kind) : recsOf(w.kind)) : [];
        const b = buildTable(src, plan, S.kinds, year, { relId: relIdOf(ix), existing, hostId: uid() });
        if ('error' in b) { showToast(b.error); return; }
        if (!b.recs.length) { showToast(b.dup ? `이미 있는 ${b.kind.sub ? '줄' : '기록'}만 있어 추가할 내용이 없습니다` : '추가할 줄이 없습니다'); return; }
        const kind: Kind = b.isNew ? { ...b.kind, origin: { file: src.name, at, map: b.srcMap, ...(b.host ? { host: b.host.id } : {}) } } : b.kind, unit = kind.sub ? '줄' : '건', n = b.recs.length.toLocaleString('ko-KR');
        // 새 기록 안의 표: 그 기록(표 목록에 이 표)을 줄과 함께 만든다
        const hostRec = b.host ? [{ id: b.host.id, kind: b.host.kind, title: b.host.title, body: '', props: { tables: [kind.id], [ING_KEY]: origin } }] : [];
        await ingestApply({ kinds: b.isNew || b.changed ? [kind] : [], recs: [...hostRec, ...b.recs.map(r => ({ kind: kind.id, title: r.title, body: r.body, props: { ...r.props, [ING_KEY]: origin } }))], ...(b.parent && !b.host ? { parent: { id: b.parent, entry: kind.id } } : {}) });
        const tail = `${b.dup ? `. 이미 있는 ${b.dup.toLocaleString('ko-KR')}${unit}은 건너뛰었습니다` : ''}${b.unmatched ? `. 관계로 잇지 못한 값 ${b.unmatched}개는 넣지 않았습니다` : ''}`;
        showToast(b.host ? `${S.kinds.get(b.host.kind)?.name || '기록'}에 ${josa(b.host.title, '을')} 만들고 그 안의 표에 ${n}줄을 추가했습니다${tail}` : b.isNew ? (kind.sub ? `${josa(kind.name, '을')} 표로 만들고 ${n}줄을 추가했습니다${tail}` : `새 종류 ${josa(kind.name, '을')} 만들고 ${n}건을 추가했습니다${tail}`) : `${kind.name}에 ${n}${unit}을 추가했습니다${tail}`, true);
        if (b.host) { setUI({ ingest: false }); go('k/' + b.host.kind); openRec(b.host.id); } // 표가 안에 든 새 기록의 기록 창을 연다
        else if (!b.parent) { setUI({ ingest: false }); go('k/' + kind.id); }
        else if (ctx.at === 'cap') { setUI({ ingest: false }); openRec(b.parent); } // 같은 파일로 만든 기록의 표에 더했으면 그 기록 창
        onDone?.(kind.id); onClose();
      } else if (plan.t === 'text') {
        const items = plan.items.filter(x => x.on && x.title.trim() && okKind(x.kind)); if (!items.length) { showToast('추가할 기록을 하나 이상 선택해 주세요'); return; }
        const ids = await ingestApply({ recs: items.map(it => itemRec(it, origin)) });
        const by = new Map<string, number>(); for (const it of items) by.set(it.kind, (by.get(it.kind) || 0) + 1);
        showToast(`${[...by].map(([k, c]) => `${S.kinds.get(k)?.name || k} ${c}건`).join(', ')}을 추가했습니다`, true);
        setUI({ ingest: false }); go('k/' + items[items.length - 1].kind); if (items.length === 1) openRec(ids[0]);
        onClose();
      }
    } finally { setBusy(false); }
  };

  /* ---------- 고치기 ---------- */
  const tp = plan?.t === 'table' ? plan : null, ts = src?.t === 'table' ? src : null;
  const setCol = (i: number, p: Partial<ColPlan>) => { if (!tp) return; edit({ ...tp, cols: tp.cols.map(c => c.i === i ? { ...c, ...p } : c) }); };
  const whereKey = (w: Where) => w.t === 'newKind' ? 'newKind' : w.t === 'newSub' ? 'newSub' : w.t === 'newHost' ? 'newHost' : (w.parent ? 'sub:' : 'kind:') + w.kind;
  // 새 기록을 만들 종류: 지금 고른 것, 없으면 기본(자료실), 그것도 없으면 넣을 수 있는 첫 종류
  const hostKinds = sortByOrder(kindList().filter(k => targetKind(k) && k.id !== 'inbox'), prefsOf(S.settings).order);
  const hk = tp?.where.t === 'newHost' ? tp.where.kind : defHost || hostKinds[0]?.id || '';
  // 같은 파일로 만든 기록 안의 표(빠른 입력에서 다시 넣을 때)
  const againSub = tp?.where.t === 'kind' && tp.where.parent && !hostTables.includes(tp.where.kind) ? { kind: tp.where.kind, parent: tp.where.parent } : null;
  const whereOpts = useMemo((): [string, string][] => [
    ...(ctx.at === 'host' ? [['newSub', '이 기록 안의 새 표'] as [string, string]] : []),
    ...(ctx.at === 'cap' && hk ? [['newHost', `${S.kinds.get(hk)?.name}의 새 기록 안에 표로`] as [string, string]] : []), ['newKind', '새 종류'],
    ...(againSub ? [['sub:' + againSub.kind, `${S.recs.get(againSub.parent)?.title || '기록'}의 ${S.kinds.get(againSub.kind)?.name || '표'} 표에 추가`] as [string, string]] : []),
    ...hostTables.map(id => ['sub:' + id, `${S.kinds.get(id)?.name || '표'} 표에 추가`] as [string, string]),
    ...sortByOrder(kindList().filter(targetKind), prefsOf(S.settings).order).map(k => ['kind:' + k.id, `${k.name}에 추가`] as [string, string]),
  ], [hostTables, hk, againSub?.kind]);
  const setWhere = (v: string | null) => {
    if (!tp || !ts || !v) return;
    const w: Where = v === 'newKind' ? { t: 'newKind' } : v === 'newSub' ? { t: 'newSub', parent: ctx.parent! } : v === 'newHost' ? { t: 'newHost', kind: hk, title: tp.where.t === 'newHost' ? tp.where.title : hostTitleOf(ts.name) }
      : v.startsWith('sub:') ? { t: 'kind', kind: v.slice(4), parent: ctx.parent || (againSub?.kind === v.slice(4) ? againSub.parent : undefined) } : { t: 'kind', kind: v.slice(5) };
    // 넣을 곳만 바꾸는 것은 칸을 고친 것으로 보지 않는다(늦게 온 클로드의 칸 제안을 그대로 받는다)
    whereSet.current = w; setPlan0(withWhere({ ...tp, cols: tp.cols.map(c => { const { map: _m, ...x } = c; return x; }) }, w, ts.heads, S.kinds, cols)); setPv(x => x + 1);
  };
  const setHost = (p: { kind?: string; title?: string }) => { if (!tp || tp.where.t !== 'newHost') return; const w: Where = { ...tp.where, ...p }; whereSet.current = w; setPlan0({ ...tp, where: w }); };
  const target = tp?.where.t === 'kind' ? S.kinds.get(tp.where.kind) : undefined;
  // 미리 보기: 앞의 다섯 줄만 계획대로 채워 본다. 있는 곳에 넣을 때는 이미 있는 줄을 세려고 모두 채워 본다
  const pre = useMemo(() => tp && ts ? buildTable(ts, tp, S.kinds, year, { relId: relIdOf(ix), limit: 5 }) : null, [tp, ts]);
  const full = useMemo(() => tp && ts && tp.where.t === 'kind' ? buildTable(ts, tp, S.kinds, year, { relId: relIdOf(ix), existing: tp.where.parent ? rowsOf(tp.where.parent, tp.where.kind) : recsOf(tp.where.kind) }) : null, [tp, ts]);
  const sentNote = !src ? '' : src.t === 'table' ? `머리글과 앞 ${Math.min(ING.send, src.rows.length)}줄, 각 칸의 값 예시만 클로드에게 보냈습니다.` : `글의 처음 ${Math.min(ING.text, src.text.length).toLocaleString('ko-KR')}자만 클로드에게 보냈습니다.`;

  const head = ctx.at === 'host' ? '자료로 표 만들기' : ctx.at === 'into' ? '자료로 줄 추가' : '';
  const picker = <div className={'ing-drop' + (over ? ' over' : '')} onDragOver={dragOver} onDragLeave={() => setOver(false)} onDrop={drop}>
    <Ico k="put" /><b>파일을 여기에 끌어다 놓거나 선택해 주세요</b>
    <small>CSV, 엑셀(xlsx), 글 파일(txt, md)을 읽습니다. 20MB, 5만 줄까지 넣을 수 있습니다.{ctx.at === 'cap' ? ' 사진은 손글씨 사진 올리기로 읽습니다.' : ''}</small>
    <div className="btns"><button type="button" className="btn p" disabled={busy} onClick={() => inp.current?.click()}>{busy ? '읽는 중' : '파일 선택'}</button><button type="button" className="btn" aria-expanded={paste} onClick={() => setPaste(!paste)}>글 붙여 넣기</button>{ctx.at !== 'cap' ? <button type="button" className="btn q" onClick={onClose}>닫기</button> : null}</div>
  </div>;
  return <div ref={box} className={'form col csvi ing' + (ctx.at === 'cap' ? ' ing-cap' : '')} onDragOver={dragOver} onDrop={drop} onKeyDown={e => { if (e.key === 'Escape' && ctx.at !== 'cap' && !isComposing(e) && !document.querySelector('.pop')) { e.stopPropagation(); onClose(); } }}>
    <input ref={inp} type="file" accept={'.csv,.tsv,.xlsx,.xls,.txt,.md,text/csv,text/plain' + (ctx.at === 'cap' ? ',image/*' : '')} hidden onChange={e => loadFiles(Array.from(e.target.files || []))} />
    {head ? <div className="csvh"><b>{head}</b><span className="note-ex">{ctx.at === 'host' ? '표 파일이나 글을 넣으면 칸과 유형을 자동으로 정해 이 기록 안에 표를 만듭니다. 추가하기 전에 미리 볼 수 있습니다.' : ctx.parent ? `표 파일이나 글을 넣으면 ${target?.name || '이 표'}의 칸에 맞춰 줄을 추가합니다. 추가하기 전에 미리 볼 수 있습니다.` : `표 파일이나 글을 넣으면 한 줄을 ${S.kinds.get(ctx.kind || '')?.name || '이 종류'}의 기록 하나로 만들어 칸에 맞춰 추가합니다. 기록 하나 안에 표로 넣으려면 그 기록을 열고 「자료로 표 만들기」를 누르세요.`}</span></div> : null}
    {!src && !photos ? picker : null}
    {!src && paste ? <div className="ing-paste"><textarea ref={area} autoFocus className="kin ring" rows={6} placeholder="표나 글을 붙여 넣어 주세요. 엑셀에서 복사한 표도 붙여 넣을 수 있습니다" aria-label="붙여 넣을 글" />
      <div className="btns"><button type="button" className="btn p" onClick={() => { const t = area.current?.value || ''; if (t.trim()) loadText(t); }}>계속</button></div></div> : null}
    {err ? <p className="ing-err" role="alert">{err}</p> : null}
    {photos ? <><p className="note-ex">사진 {photos.length}장은 손글씨 사진 올리기로 읽습니다.</p><HandwritingAdd start={photos} /><div className="btns"><button type="button" className="btn" onClick={reset}>다른 자료 넣기</button></div></> : null}
    {src && plan ? <>
      <div className="ing-top"><div className="ing-src"><b>{src.name}</b><span>{src.t === 'table' ? `${src.rows.length.toLocaleString('ko-KR')}줄, 칸 ${src.heads.length}개${src.cut ? `. 5만 줄이 넘어 앞의 5만 줄만 읽었습니다` : ''}` : `글 ${src.text.length.toLocaleString('ko-KR')}자`}</span></div>
        <button type="button" className="btn sm" onClick={reset}>다른 자료</button></div>
      <AiLine ai={ai} sent={sentNote} onTake={() => { if (ai.next) { take(ai.next); setAi({ ...ai, next: undefined }); } }} />
      {plan.why ? <p className="ing-why"><span className="ing-by" data-by={plan.by}>{plan.by === 'claude' ? '클로드' : '규칙'}</span>{plan.why}</p> : null}
      {tp && ts ? <>
        <div className="ing-where">
          <div className="ing-f"><span>넣을 곳</span><Select cls="field" value={whereKey(tp.where)} options={whereOpts} label="넣을 곳" onChange={setWhere} /></div>
          {tp.where.t === 'newHost' ? <label className="ing-f"><span>기록 제목</span><input key={'h' + pv} className="pin" type="text" defaultValue={tp.where.title} maxLength={120} aria-label="기록 제목" onBlur={e => { const v = e.target.value.trim(); if (v) setHost({ title: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></label> : null}
          {tp.where.t === 'newHost' && hostKinds.length > 1 ? <div className="ing-f ing-hk"><span>만들 기록의 종류</span><Select cls="field" value={tp.where.kind} options={hostKinds.map(k => [k.id, k.name] as [string, string])} label="만들 기록의 종류" onChange={v => v && setHost({ kind: v })} /></div> : null}
          {tp.where.t !== 'kind' && tp.where.t !== 'newHost' ? <label className="ing-f"><span>{tp.where.t === 'newSub' ? '표 이름' : '종류 이름'}</span><input key={'n' + pv} className="pin" type="text" defaultValue={tp.name} maxLength={24} aria-label={tp.where.t === 'newSub' ? '표 이름' : '종류 이름'} onBlur={e => { const v = e.target.value.trim(); if (v && v !== tp.name) edit({ ...tp, name: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></label> : null}
        </div>
        <div className="ing-cols" role="table" aria-label="칸과 유형">
          <div className="ingc ingc-h" role="row"><span role="columnheader">원본 칸</span><span role="columnheader">{target ? '넣을 속성' : '칸 이름'}</span><span role="columnheader">유형</span><span role="columnheader" /></div>
          {tp.cols.map(c => <ColRow key={c.i + ':' + pv} c={c} g={cols[c.i]} head={ts.heads[c.i]} isTitle={c.i === tp.title} target={target} open={opts === c.i}
            onOpen={() => setOpts(opts === c.i ? -1 : c.i)} onChange={p => setCol(c.i, p)} onTitle={() => edit({ ...tp, title: c.i, cols: tp.cols.map(x => x.i === c.i ? { ...x, skip: false, ...(target ? { map: 'title' } : {}) } : x.i === tp.title && target ? { ...x, map: x.skip ? 'skip' : 'new' } : x) })} />)}
        </div>
        {pre && !('error' in pre) ? <Preview b={pre} /> : null}
        <div className="oimp-s" role="group" aria-label="추가할 줄">
          <div><b>{(full && !('error' in full) ? full.recs.length : ts.rows.length).toLocaleString('ko-KR')}{target?.sub || tp.where.t === 'newSub' || tp.where.t === 'newHost' ? '줄' : '건'}</b><span>추가할 {target?.sub || tp.where.t === 'newSub' || tp.where.t === 'newHost' ? '줄' : '기록'}</span></div>
          {full && !('error' in full) ? <div><b>{full.dup.toLocaleString('ko-KR')}</b><span>이미 있어 건너뜀</span></div> : null}
          <div><b>{tp.cols.filter(c => !c.skip && c.i !== tp.title).length}개</b><span>{target ? '넣을 칸' : '만들 칸'}</span></div>
        </div>
      </> : null}
      {plan.t === 'text' && src.t === 'text' ? <TextItems plan={plan} alt={alt} pv={pv} onSwap={() => { if (!alt) return; const cur = plan; replace(alt); setAlt(cur); }} onChange={p => edit(p)} /> : null}
      {ai.s !== 'off' && ai.s !== 'sample' ? <p className="note-ex ing-sent">{sentNote}</p> : null}
      <div className="btns ing-go"><button type="button" className="btn p" disabled={busy} onClick={run}>{busy ? '추가하는 중' : goLabel(plan, full, ts)}</button><button type="button" className="btn q" onClick={onClose}>취소</button></div>
    </> : null}
  </div>;
}
const goLabel = (p: Plan, full: any, ts: { rows: string[][] } | null): string => {
  if (p.t === 'text') { const n = p.items.filter(x => x.on).length; return n === 1 ? '기록 추가' : `${n}건 추가`; }
  const n = full && !('error' in full) ? full.recs.length : ts?.rows.length || 0, sub = p.where.t === 'newSub' || (p.where.t === 'kind' && !!p.where.parent);
  return p.where.t === 'newKind' ? `새 종류를 만들어 ${n.toLocaleString('ko-KR')}건 추가` : p.where.t === 'newHost' ? `새 기록을 만들고 ${n.toLocaleString('ko-KR')}줄 추가` : `${n.toLocaleString('ko-KR')}${sub ? '줄' : '건'} 추가`;
};

/* ---------- 클로드의 상태 한 줄 ---------- */
function AiLine({ ai, sent, onTake }: { ai: Ai; sent: string; onTake: () => void }) {
  const fx = ai.fixes || [];
  return <div className="ing-ai" data-s={ai.s} aria-live="polite">
    {ai.s === 'sample' ? <span>샘플에서는 클로드 없이 규칙으로 정합니다.</span>
      : ai.s === 'off' ? <span>서버에 연결되지 않아 클로드 없이 규칙으로 정했습니다.</span>
      : ai.s === 'wait' ? <span><i className="ing-dot" aria-hidden="true" />클로드가 더 알맞게 다듬는 중입니다. 기다리지 않고 지금 상태로 추가해도 됩니다.</span>
      : ai.s === 'fail' ? <span>{ai.note?.replace(/[.\s]+$/, '')}. 규칙으로 정한 계획으로 진행합니다.</span>
      : ai.next ? <span>클로드의 제안이 도착했습니다. 고친 내용을 지우고 클로드의 제안으로 바꿀 수 있습니다. <button type="button" className="btn sm" onClick={onTake}>클로드 제안으로 바꾸기</button></span>
      : <span>클로드가 다듬은 계획입니다.{fx.length ? ` 맞지 않는 ${fx.length}곳은 규칙에 따라 추정한 대로 두었습니다: ${fx.slice(0, 2).join(', ')}${fx.length > 2 ? ` 외 ${fx.length - 2}곳` : ''}.` : ''}</span>}
    {ai.s === 'wait' ? <small>{sent}</small> : null}
  </div>;
}

/* ---------- 칸 하나 ---------- */
function ColRow({ c, g, head, isTitle, target, open, onOpen, onChange, onTitle }: { c: ColPlan; g?: ColGuess; head: string; isTitle: boolean; target?: Kind; open: boolean; onOpen: () => void; onChange: (p: Partial<ColPlan>) => void; onTitle: () => void }) {
  const ex = (g?.ex || []).slice(0, 3).join(', ');
  const relTo = c.to || g?.rel?.to, types: [string, string][] = [...TYPES, ...(relTo ? [['rel', `관계(${S.kinds.get(relTo)?.name || '기록'})`] as [string, string]] : [])];
  const mapOpts: [string, string][] = target ? [['new', '새 속성으로 추가'], ['skip', '넣지 않기'], ['body', '본문'], ...target.props.filter(p => !p.from && !p.ro).map(p => [p.key, p.name] as [string, string])] : [];
  const off = !!c.skip && !isTitle, newProp = !target || c.map === 'new';
  return <div className="ingc" role="row" data-off={off || undefined} data-title={isTitle || undefined}>
    <span className="ingc-s" role="cell"><b>{head}</b><small>{g?.filled ? ex : '비어 있음'}</small></span>
    <span className="ingc-n" role="cell">{isTitle ? <span className="ingc-tt">제목</span>
      : target ? <Select value={c.skip ? 'skip' : c.map || 'new'} options={mapOpts} label={`${head}을 넣을 속성`} onChange={v => onChange(v === 'skip' ? { skip: true, map: 'skip' } : { skip: false, map: v || 'new' })} />
      : <input className="pin" type="text" defaultValue={c.name} maxLength={24} aria-label={`${head} 칸 이름`} disabled={off} onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.name) onChange({ name: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} />}</span>
    <span className="ingc-t" role="cell">{isTitle || off || !newProp ? <span className="note-ex">{isTitle ? '글자' : off ? '' : TYPE_LABEL[target?.props.find(p => p.key === c.map)?.type || 'text']}</span>
      : <Select value={c.type} options={types} label={`${head} 유형`} onChange={v => { const t = (v || 'text') as PropType; onChange(t === 'rel' ? { type: t, to: relTo, many: !!g?.many } : t === 'select' ? { type: t, options: c.options?.length ? c.options : g?.options || [] } : { type: t }); }} />}</span>
    <span className="ingc-x" role="cell">
      <button type="button" className="chip" aria-pressed={isTitle} onClick={onTitle} title="이 칸을 제목으로 사용">제목</button>
      {!isTitle ? <button type="button" className="chip" aria-pressed={!!c.skip} onClick={() => onChange(c.skip ? { skip: false, ...(target ? { map: 'new' } : {}) } : { skip: true, ...(target ? { map: 'skip' } : {}) })}>넣지 않기</button> : null}</span>
    {g?.rel && c.type !== 'rel' && !isTitle && !off && newProp ? <span className="ingc-o note-ex">{S.kinds.get(g.rel.to)?.name} 기록의 제목과 {g.rel.hit}개가 같습니다. 유형을 관계로 바꾸면 기록과 이어집니다.</span> : null}
    {c.type === 'select' && !isTitle && !off && newProp ? <span className="ingc-o">
      <span className="note-ex">선택지 {(c.options || []).length}개{c.options?.length ? `: ${c.options.slice(0, 6).join(', ')}${c.options.length > 6 ? ' 외' : ''}` : ''}</span>
      <button type="button" className="btn sm q" aria-expanded={open} onClick={onOpen}>{open ? '닫기' : '편집'}</button>
      {open ? <input autoFocus className="pin" type="text" defaultValue={(c.options || []).join(', ')} aria-label={`${head} 선택지`} placeholder="쉼표로 구분" onBlur={e => { onChange({ options: [...new Set(e.target.value.split(/\s*,\s*/).map(x => x.trim()).filter(Boolean))].slice(0, 200) }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.currentTarget.blur(); onOpen(); } }} /> : null}
    </span> : null}
  </div>;
}

/* ---------- 앞의 몇 줄 미리 보기 ---------- */
function Preview({ b }: { b: Exclude<ReturnType<typeof buildTable>, { error: string }> }) {
  const ps = b.kind.props.filter(p => b.recs.some(r => r.props[p.key] != null && r.props[p.key] !== '' && !(Array.isArray(r.props[p.key]) && !r.props[p.key].length))).slice(0, 6);
  const titleOf = (id: string) => S.recs.get(id)?.title;
  if (!b.recs.length) return <p className="note-ex">미리 볼 줄이 없습니다.</p>;
  return <div className="ingp" role="region" aria-label="첫 줄부터 미리 보기" tabIndex={0}><table><thead><tr><th>제목</th>{ps.map(p => <th key={p.key}>{p.name}</th>)}</tr></thead>
    <tbody>{b.recs.slice(0, 5).map((r, i) => <tr key={i}><td>{r.title}</td>{ps.map(p => <td key={p.key}>{propText(p, r.props[p.key], titleOf)}</td>)}</tr>)}</tbody></table></div>;
}

/* ---------- 글: 기록 하나로, 여러 기록으로 나누기 ---------- */
function TextItems({ plan, alt, pv, onSwap, onChange }: { plan: TextPlan; alt: TextPlan | null; pv: number; onSwap: () => void; onChange: (p: TextPlan) => void }) {
  const kinds = sortByOrder(kindList().filter(targetKind), prefsOf(S.settings).order).map(k => [k.id, k.name] as [string, string]);
  const set = (k: number, p: Partial<Item>) => onChange({ ...plan, items: plan.items.map((x, j) => j === k ? { ...x, ...p } : x) });
  const kindTo = (k: number, id: string) => { const to = S.kinds.get(id), it = plan.items[k]; if (!to) return; const props: Record<string, any> = {}; for (const [key, v] of Object.entries(it.props)) if (to.props.some(p => p.key === key)) props[key] = v; set(k, { kind: id, props }); };
  return <>
    {alt ? <div className="ing-mode"><Seg value={plan.mode} label="넣는 방식" options={[['one', '기록 하나로'], ['split', '여러 기록으로 나누기']]} onChange={v => { if (v !== plan.mode) onSwap(); }} /></div> : null}
    <ul className="ingi" aria-label="추가할 기록">{plan.items.map((it, k) => { const kd = S.kinds.get(it.kind), ps = (kd?.props || []).filter(p => it.props[p.key] != null && it.props[p.key] !== '' && !(Array.isArray(it.props[p.key]) && !it.props[p.key].length));
      return <li key={k + ':' + pv} data-off={!it.on || undefined}>
        {plan.items.length > 1 ? <Ck on={it.on} label={`${it.title} 추가`} onToggle={() => set(k, { on: !it.on })} /> : null}
        <div className="ingi-b">
          <div className="ingi-h"><Select cls="tool" value={it.kind} options={kinds} label="종류" onChange={v => v && kindTo(k, v)} /><input className="pin" type="text" defaultValue={it.title} aria-label="제목" onBlur={e => { const v = e.target.value.trim(); if (v && v !== it.title) set(k, { title: v }); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></div>
          {ps.length ? <small className="ingi-p">{ps.map(p => `${p.name} ${propText(p, it.props[p.key])}`).join(', ')}</small> : null}
          {it.body ? <p className="ingi-x">{plainText(it.body).slice(0, 160)}</p> : null}
          <span className="ingi-by" data-by={it.by}>{it.by === 'claude' ? (plan.mode === 'split' ? '클로드가 글에서 추출' : it.sum ? '요약은 클로드 작성, 본문은 원문 그대로' : '클로드가 정함') : plan.mode === 'split' && it.kind === 'todo' ? '체크 목록에서 나눔' : '원문 그대로'}</span>
          {it.note ? <small className="ingi-n">글에 없어 뺀 값: {it.note}</small> : null}
        </div></li>; })}</ul>
  </>;
}
