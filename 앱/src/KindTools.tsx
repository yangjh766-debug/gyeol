// 종류 화면의 도구 가운데 평소에는 숨어 있다가 필요할 때 나오는 것: 더보기 메뉴(여러 줄 선택, CSV 다운로드와 가져오기, 템플릿, 숨긴 칸),
// 줄을 골랐을 때만 나오는 막대(값 바꾸기, 태그 추가, 보관, 삭제), CSV 가져오기 창, 템플릿 편집 창. 계산은 csv.ts, schema.ts, columns.ts에 있다.
import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import { josa, Kind, Prop, Rec, relIds, TYPE_LABEL, today, uid } from './model';
import { bulkAdd, cascadeCount, delMany, editKind, patchMany, pushUndo, recsOf, removeWhere, S, saveKind, showToast } from './store';
import { cleanTemplate, CHANGEABLE } from './schema';
import { Aux, Col } from './columns';
import { exportRows, guessType, importPlan, MapTo, matchHeaders, parseCsv, propText, toCsv } from './csv';
import { fxText, FxVal } from './formula';
import { rollText, RollVal } from './rollup';
import { ARCHIVE, hasPara } from './para';
import { DateField, Pop, RelField, Select } from './inputs';
import { Ico, isComposing, SAMPLE } from './ui';

/* ---------- 더보기 메뉴 ---------- */
// head: 이 항목 앞에 묶음 이름을 적는다(기록 안의 표의 보기 묶음). on: 고를 수 있는 항목이면 지금 고른 것인지(지금 보기)
export interface MoreItem { label: string; icon: string; run: () => void; off?: boolean; head?: string; on?: boolean }
export function KindMore({ items }: { items: MoreItem[] }) {
  const [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (open) (list.current?.querySelector('button:not(:disabled)') as HTMLElement | null)?.focus(); }, [open]);
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  if (!items.length) return null;
  return <>
    <button ref={btn} type="button" className="tool kmore" aria-label="더보기" title="더보기" aria-haspopup="menu" aria-expanded={open} onClick={() => open ? close() : setOpen(true)}><Ico k="dots" /></button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={close} cls="menu" title="더보기">
      <div ref={list} className="cm" role="menu" onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const bs = [...(list.current?.querySelectorAll('button:not(:disabled)') || [])] as HTMLElement[], i = bs.indexOf(document.activeElement as HTMLElement); bs[(i + (e.key === 'ArrowDown' ? 1 : -1) + bs.length) % bs.length]?.focus(); } }}>
        {items.map(x => <Fragment key={x.label}>{x.head ? <div className="cm-h" role="presentation">{x.head}</div> : null}<button type="button" role={x.on === undefined ? 'menuitem' : 'menuitemradio'} {...(x.on === undefined ? {} : { 'aria-checked': x.on })} className="cm-i" disabled={x.off} onClick={() => { close(false); x.run(); }}><Ico k={x.icon} />{x.label}{x.on ? <Ico k="check" cls="i cm-on" /> : null}</button></Fragment>)}
      </div></Pop> : null}
  </>;
}

/* ---------- CSV 다운로드 ---------- */
// 샘플을 다른 페이지 안에 넣어 보여 주는 곳(아티팩트)에서는 파일 저장이 동작하지 않는다. 눌러도 아무 일이 없는 것보다 알려 주는 편이 낫다
export function cannotSave(): boolean { let framed = false; try { framed = window.self !== window.top; } catch { framed = true; } if (SAMPLE && framed) { showToast('샘플 화면에서는 파일을 다운로드할 수 없습니다. 맥에서 실행한 앱에서 사용할 수 있습니다'); return true; } return false; }
export function saveFile(name: string, text: string, type = 'text/csv;charset=utf-8') { if (cannotSave()) return false; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); return true; }
const titleOf = (id: string) => { const r = S.recs.get(id); return r && !r.deleted ? r.title || '제목 없음' : undefined; };
// 지금 보이는 표(필터, 정렬, 보이는 칸)를 그대로 내려받는다
// aux: 기록 안의 표의 칸(속한 기록, 표의 줄 수)의 값
export function downloadCsv(kind: Kind | null, name: string, recs: Rec[], cols: Col[], ru: Map<string, Record<string, RollVal>> | null, aux?: Aux) {
  const text = (r: Rec, id: string): string => {
    const c = cols.find(x => x.id === id)!;
    if (c.type === 'ru') return rollText(c.d!, (ru?.get(r.id)?.[id.slice(3)] ?? null) as RollVal, S.kinds);
    if (c.type === 'fx') return fxText((ru?.get(r.id)?.[id.slice(3)] ?? null) as FxVal);
    if (c.type === 'kind') return S.kinds.get(r.kind)?.name || r.kind;
    if (c.type === 'par' || c.type === 'tbl') { const v = aux?.(r, c); return v == null ? '' : String(v); }
    return c.p ? propText(c.p, r.props[c.id], titleOf) : '';
  };
  const rows = exportRows(recs, kind?.id || '', cols.map(c => ({ id: c.id, name: c.name })), text, r => r.title);
  if (saveFile(`${name}_${today()}.csv`, toCsv(rows))) showToast(`${name} ${recs.length.toLocaleString('ko-KR')}${kind?.sub ? '줄' : '건'}을 CSV 파일로 다운로드했습니다`);
}

/* ---------- CSV 가져오기 ---------- */
// fixed: 가져온 기록마다 덧붙일 값(기록 안의 표에 가져올 때 부모 기록의 id)
export function CsvImport({ kind, onClose, fixed }: { kind: Kind; onClose: () => void; fixed?: Record<string, any> }) {
  const [file, setFile] = useState<{ name: string; heads: string[]; rows: string[][] } | null>(null), [map, setMap] = useState<MapTo[]>([]), [busy, setBusy] = useState(false), inp = useRef<HTMLInputElement>(null);
  const year = Number(today().slice(0, 4));
  useEffect(() => { inp.current?.click(); }, []);
  const read = async (f: File | undefined) => {
    if (!f) return; let text = await f.text();
    if (/\uFFFD/.test(text)) { try { text = new TextDecoder('euc-kr').decode(await f.arrayBuffer()); } catch { /* 이 브라우저가 EUC-KR을 모르면 그대로 둔다 */ } } // 엑셀이 저장한 한글 CSV(EUC-KR)
    const rows = parseCsv(text); if (rows.length < 2) { showToast('가져올 기록이 없습니다. 첫 줄은 머리글이고 둘째 줄부터 기록이 있는 CSV 파일을 선택해 주세요'); return; }
    const heads = rows[0], body = rows.slice(1).slice(0, 20000);
    setFile({ name: f.name, heads, rows: body }); setMap(matchHeaders(heads, kind, body, year));
  };
  const relId = (to: string, t: string) => recsOf(to).find(r => r.title.trim() === t.trim())?.id;
  const plan = useMemo(() => file ? importPlan(file.heads, file.rows, map, kind, year, relId) : null, [file, map, kind]);
  const targets: [string, string][] = [['skip', '건너뛰기'], ['title', '제목'], ['body', '본문'], ['new', '새 속성으로 추가'], ...kind.props.filter(p => !p.from).map(p => [p.key, p.name] as [string, string])];
  const go = async () => {
    if (!plan || !plan.recs.length || busy) return; setBusy(true);
    const before = S.kinds.get(kind.id)!, newOpts = Object.entries(plan.newOptions);
    if (plan.newProps.length || newOpts.length) saveKind({ ...before, props: [...before.props.map(p => newOpts.some(([k]) => k === p.key) ? { ...p, options: [...(p.options || []), ...plan.newOptions[p.key]] } : p), ...plan.newProps] });
    const ids: string[] = []; await bulkAdd(plan.recs.map(r => { const id = uid(); ids.push(id); return { kind: kind.id, id, title: r.title, body: r.body, props: { ...r.props, ...fixed } }; }));
    const idset = new Set(ids);
    pushUndo(() => { if (plan.newProps.length || newOpts.length) saveKind({ ...before }); removeWhere(r => idset.has(r.id)); });
    showToast(`${kind.name}에 ${plan.recs.length.toLocaleString('ko-KR')}건을 가져왔습니다${plan.newProps.length ? `. 새 속성 ${josa(plan.newProps.map(p => p.name).join(', '), '을')} 추가했습니다` : ''}`, true);
    setBusy(false); onClose();
  };
  return <div className="form col csvi">
    <input ref={inp} type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" hidden onChange={e => read(e.target.files?.[0])} />
    {!file ? <div className="btns"><span className="note-ex">CSV 파일을 선택하면 머리글에 맞는 속성을 보여 줍니다. 첫 줄은 머리글이어야 합니다.</span><button className="btn p" onClick={() => inp.current?.click()}>파일 선택</button><button className="btn q" onClick={onClose}>닫기</button></div> : <>
      <div className="csvh"><b>{file.name}</b><span className="note-ex">각 머리글에 연결할 속성을 선택합니다. 맞는 속성이 없으면 새 속성으로 추가하거나 건너뜁니다.</span></div>
      <div className="csvm" role="table" aria-label="머리글과 속성">{file.heads.map((h, i) => { const m = map[i] || { to: 'skip' }, sample = file.rows.slice(0, 3).map(r => r[i]).filter(Boolean).join(', ');
        return <div key={i} className="csvr" role="row"><span className="csvn" role="cell"><b>{h || `칸 ${i + 1}`}</b><small>{sample || '비어 있음'}</small></span>
          <span role="cell"><Select value={m.to} options={targets} label={`${h || `칸 ${i + 1}`}을 넣을 곳`} onChange={v => setMap(map.map((x, j) => j === i ? { to: v || 'skip' } : x))} /></span>
          {m.to === 'new' ? <span role="cell"><Select value={m.type || guessType(file.rows.map(r => r[i] || ''), year)} options={CHANGEABLE.map(t => [t, TYPE_LABEL[t]] as [string, string])} label="새 속성의 유형" onChange={v => setMap(map.map((x, j) => j === i ? { to: 'new', type: (v || 'text') as Prop['type'] } : x))} /></span> : <span role="cell" />}</div>; })}</div>
      {plan ? <p className="csvp" aria-live="polite"><b>{plan.recs.length.toLocaleString('ko-KR')}건</b>을 {josa(kind.name, '으로')} 가져옵니다.{plan.skipped ? ` 빈 줄 ${plan.skipped}개는 건너뜁니다.` : ''}{plan.newProps.length ? ` 새 속성 ${plan.newProps.map(p => `${p.name}(${TYPE_LABEL[p.type]})`).join(', ')}도 추가합니다.` : ''}{Object.keys(plan.newOptions).length ? ` 선택지에 없는 값 ${Object.values(plan.newOptions).flat().length}개를 선택지에 추가합니다.` : ''}{plan.unmatched ? ` 관계에서 찾을 수 없는 제목 ${plan.unmatched}개는 가져오지 않습니다.` : ''}</p> : null}
      {plan?.recs.length ? <div className="csvv">{plan.recs.slice(0, 3).map((r, i) => <span key={i}><b>{r.title}</b>{Object.entries(r.props).slice(0, 4).map(([k, v]) => { const p = [...kind.props, ...plan.newProps].find(x => x.key === k); return p ? ` ${p.name} ${propText(p, v, titleOf)}` : ''; }).join(',')}</span>)}</div> : null}
      <div className="btns"><button className="btn p" disabled={!plan?.recs.length || busy} onClick={go}>{busy ? '가져오는 중' : `${(plan?.recs.length || 0).toLocaleString('ko-KR')}건 가져오기`}</button><button className="btn" onClick={() => inp.current?.click()}>다른 파일</button><button className="btn q" onClick={onClose}>닫기</button></div></>}
  </div>;
}

/* ---------- 템플릿 ---------- */
// 새 기록을 만들 때 미리 채울 본문과 속성 값. 날짜와 관계는 담지 않는다
export function TplPanel({ kind, onClose }: { kind: Kind; onClose: () => void }) {
  const t = kind.tpl || {}, [props, setProps] = useState<Record<string, any>>(t.props || {}), body = useRef<HTMLTextAreaElement>(null);
  const editable = kind.props.filter(p => !['date', 'rel'].includes(p.type) && !p.from && p.key !== 'paraIn');
  const save = () => { const tpl = cleanTemplate(kind, { body: body.current?.value || '', props }); if (editKind(kind.id, k => { const n = { ...k }; if (tpl) n.tpl = tpl; else delete n.tpl; return n; }, tpl ? `${kind.name} 템플릿을 저장했습니다. 새 기록을 만들 때 미리 입력됩니다` : `${kind.name} 템플릿을 비웠습니다`)) onClose(); };
  const set = (k: string, v: any) => setProps({ ...props, [k]: v });
  return <div className="form col tplf">
    <div className="csvh"><b>{kind.name} 템플릿</b><span className="note-ex">새 기록을 만들 때 아래 본문과 값이 미리 입력됩니다. 빠른 입력에 적은 글이 있으면 그 글이 본문이 됩니다.</span></div>
    <textarea ref={body} className="tplb" defaultValue={t.body || ''} rows={6} placeholder={kind.id === 'meeting' ? '예: ## 결정\n\n## 할 일\n\n## 메모' : '본문 템플릿을 입력해 주세요'} aria-label="템플릿 본문" />
    {editable.length ? <dl className="props tplp">{editable.map(p => [<dt key={p.key + 't'}>{p.name}</dt>, <dd key={p.key}>{p.type === 'select' ? <Select cls="pin" value={props[p.key] ?? null} options={p.options || []} none="정하지 않음" label={p.name} onChange={v => set(p.key, v)} />
      : p.type === 'check' ? <button type="button" className="chip" aria-pressed={!!props[p.key]} onClick={() => set(p.key, !props[p.key])}>{props[p.key] ? '체크됨' : '체크하지 않음'}</button>
      : <input className="pin" type="text" defaultValue={Array.isArray(props[p.key]) ? props[p.key].join(', ') : props[p.key] ?? ''} placeholder="비어 있음" aria-label={p.name} onBlur={e => { const v = e.target.value.trim(); set(p.key, p.type === 'tags' ? v.split(/\s*,\s*/).filter(Boolean) : p.type === 'number' || p.type === 'rating' ? (v === '' || !Number.isFinite(Number(v)) ? null : Number(v)) : v || null); }} />}</dd>])}</dl> : null}
    <div className="btns"><button className="btn p" onClick={save}>템플릿 저장</button>{kind.tpl ? <button className="btn" onClick={() => { if (editKind(kind.id, k => { const n = { ...k }; delete n.tpl; return n; }, `${kind.name} 템플릿을 삭제했습니다`)) onClose(); }}>템플릿 삭제</button> : null}<button className="btn q" onClick={onClose}>닫기</button></div>
  </div>;
}

/* ---------- 여러 줄 고치기 ---------- */
// 줄을 골랐을 때만 화면 아래에 뜨는 막대. 값 바꾸기, 태그 추가, 보관(PARA가 있는 종류), 삭제. 모두 실행 취소 한 번으로 되돌린다
// patchOf: 여러 종류가 섞인 표(지식 표)에서 기록 하나에 적을 값. null이면 그 기록은 건너뛴다(그 종류에 없는 속성이나 선택지에 없는 값)
// 좁은 화면에서는 버튼 줄만 옆으로 넘기고 선택 해제 단추는 늘 오른쪽 끝에 보인다
export function BulkBar({ kind, sel, recs, onSel, patchOf }: { kind: Kind; sel: Set<string>; recs: Rec[]; onSel: (s: Set<string> | null) => void; patchOf?: (r: Rec, key: string, v: any) => Record<string, any> | null }) {
  const [mode, setMode] = useState<'' | 'set' | 'tag'>(''), [key, setKey] = useState(''), [val, setVal] = useState<any>(null), [sure, setSure] = useState(false), tagIn = useRef<HTMLInputElement>(null), setBtn = useRef<HTMLButtonElement>(null), tagBtn = useRef<HTMLButtonElement>(null);
  const ids = [...sel].filter(id => S.recs.get(id) && !S.recs.get(id)!.deleted), n = ids.length, tags = kind.props.find(p => p.key === 'tags' && p.type === 'tags');
  const editable = kind.props.filter(p => !p.from || p.type === 'select'), p = editable.find(x => x.key === key) || editable[0];
  useEffect(() => { const f = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('.pop')) onSel(null); }; addEventListener('keydown', f); return () => removeEventListener('keydown', f); }, [onSel]);
  const done = (msg: string) => { showToast(msg, true); setMode(''); setVal(null); };
  const apply = () => { if (!p) return; const v = p.type === 'check' ? !!val : p.type === 'tags' ? (Array.isArray(val) ? val : String(val || '').split(/\s*,\s*/).filter(Boolean)) : p.type === 'number' || p.type === 'rating' ? (val === '' || val == null || !Number.isFinite(Number(val)) ? null : Number(val)) : p.type === 'rel' ? relIds(val) : (val ?? null);
    const list = ids.map(id => ({ id, props: patchOf ? patchOf(S.recs.get(id)!, p.key, v) : { [p.key]: v } })).filter((x): x is { id: string; props: Record<string, any> } => !!x.props), skip = ids.length - list.length;
    const c = list.length ? patchMany(list) : 0; done(`${c}건의 ${josa(p.name, '을')} ${v == null || v === '' || (Array.isArray(v) && !v.length) ? '비웠습니다' : '바꿨습니다'}${skip ? `. 이 속성이 없거나 선택지에 없는 값이라 ${skip}건은 그대로 두었습니다` : ''}`); };
  const addTag = () => { const t = (tagIn.current?.value || '').split(/\s*,\s*/).map(x => x.trim()).filter(Boolean); if (!t.length || !tags) return; const c = patchMany(ids.filter(id => S.kinds.get(S.recs.get(id)!.kind)?.props.some(x => x.key === 'tags')).map(id => { const r = S.recs.get(id)!; return { id, props: { tags: [...new Set([...(r.props.tags || []), ...t])] } }; })); done(`${c}건에 태그 ${josa(t.join(', '), '을')} 추가했습니다`); };
  const archive = () => { const c = patchMany(ids.map(id => ({ id, props: { para: ARCHIVE } }))); onSel(null); showToast(`${c}건을 보관했습니다`, true); };
  const del = () => { if (!sure) { setSure(true); return; } const k = cascadeCount(ids), c = delMany(ids); onSel(null); showToast(`${c}건을 삭제했습니다${k ? `. 기록 안의 표의 줄 ${k.toLocaleString('ko-KR')}줄도 함께 삭제했습니다` : ''}`, true); };
  const input = !p ? null : p.type === 'select' ? <Select value={val} options={p.options || []} none="비우기" label={`${p.name} 값`} onChange={setVal} />
    : p.type === 'date' ? <DateField value={val} label={`${p.name} 값`} onChange={setVal} />
    : p.type === 'check' ? <button type="button" className="chip" aria-pressed={!!val} onClick={() => setVal(!val)}>{val ? '체크됨' : '체크하지 않음'}</button>
    : p.type === 'rel' ? <RelField value={val} to={p.to || ''} many={p.many} label={`${p.name} 값`} onChange={setVal} empty="선택" cls="field" />
    : <input type={p.type === 'number' || p.type === 'rating' ? 'number' : 'text'} className="pin" placeholder={p.type === 'tags' ? '쉼표로 구분' : '비우려면 입력하지 마세요'} aria-label={`${p.name} 값`} onChange={e => setVal(e.target.value)} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') apply(); }} />;
  return <div className="bulk glass" role="toolbar" aria-label={`${n}${kind.sub ? '줄' : '건'} 선택`}><div className="bk-s">
    <b className="bk-n">{n.toLocaleString('ko-KR')}{kind.sub ? '줄' : '건'} 선택</b>
    <button type="button" className="tool" onClick={() => onSel(new Set(recs.map(r => r.id)))} disabled={n >= recs.length}>모두 선택</button>
    {editable.length ? <button ref={setBtn} type="button" className="tool" aria-expanded={mode === 'set'} disabled={!n} onClick={() => setMode(mode === 'set' ? '' : 'set')}>값 바꾸기</button> : null}
    {tags ? <button ref={tagBtn} type="button" className="tool" aria-expanded={mode === 'tag'} disabled={!n} onClick={() => setMode(mode === 'tag' ? '' : 'tag')}>태그 추가</button> : null}
    {hasPara(kind) ? <button type="button" className="tool" disabled={!n} onClick={archive}>보관</button> : null}
    <button type="button" className={'tool bk-del' + (sure ? ' sure' : '')} disabled={!n} onBlur={() => setSure(false)} onClick={del}>{sure ? `${n}건 삭제` : '삭제'}</button></div>
    <button type="button" className="bk-x" aria-label="선택 해제" title="선택 해제" onClick={() => onSel(null)}><Ico k="x" /></button>
    {mode === 'set' && setBtn.current && p ? <Pop anchor={setBtn.current} onClose={() => setMode('')} cls="menu bkp" title="값 바꾸기"><div className="cm pe">
      <div className="pe-r"><span>속성</span><Select value={p.key} options={editable.map(x => [x.key, x.name] as [string, string])} label="바꿀 속성" onChange={v => { setKey(v || ''); setVal(null); }} /></div>
      <div className="pe-r"><span>값</span>{input}</div>
      <div className="pe-b"><button type="button" className="btn p sm" onClick={apply}>{n}건에 적용</button></div></div></Pop> : null}
    {mode === 'tag' && tagBtn.current ? <Pop anchor={tagBtn.current} onClose={() => setMode('')} cls="menu bkp" title="태그 추가"><div className="cm pe">
      <input ref={tagIn} autoFocus className="pin" type="text" placeholder="태그, 쉼표로 구분" aria-label="추가할 태그" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') addTag(); }} />
      <div className="pe-b"><button type="button" className="btn p sm" onClick={addTag}>{n}건에 추가</button></div></div></Pop> : null}
  </div>;
}
