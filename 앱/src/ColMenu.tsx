// 표 머리의 칸 메뉴(정렬, 합계 줄의 계산, 옮기기, 숨기기, 속성 편집)와 속성 편집 창(이름, 유형, 선택지, 관계, 순서, 삭제).
// 속성 편집 창은 기록 창의 속성 이름을 눌렀을 때도 같은 것을 쓴다. 고치는 계산은 schema.ts, 저장과 실행 취소는 store.ts의 editKind와 retypeProp이 맡는다.
import { useEffect, useRef, useState } from 'react';
import { josa, Kind, Prop, PropType, TYPE_LABEL } from './model';
import { CHANGEABLE, changeType, fixedOptions, lockReason, moveProp, optionsFrom, removeProp, renameProp, setOptions, setRel, withOption } from './schema';
import { CALC_LABEL, CalcFn, Col } from './columns';
import { exprText, parseFormula } from './formula';
import { editKind, recsOf, retypeProp, S, showToast } from './store';
import { Pop, Select } from './inputs';
import { Ico, isComposing, Seg } from './ui';

/* ---------- 표 머리의 칸 메뉴 ---------- */
export function ColMenu({ anchor, col, kind, calc, calcs, onSort, onCalc, onHide, onMove, canLeft, canRight, onClose }: {
  anchor: HTMLElement; col: Col; kind: Kind | null; calc: CalcFn; calcs: CalcFn[]; onSort: (dir: 1 | -1) => void; onCalc: (f: CalcFn) => void; onHide: () => void; onMove: (d: -1 | 1) => void; canLeft: boolean; canRight: boolean; onClose: () => void;
}) {
  const [edit, setEdit] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { (box.current?.querySelector('button, input') as HTMLElement | null)?.focus({ preventScroll: true }); }, [edit]);
  const canEdit = !!kind && col.type !== 'chk' && (col.type === 'ru' || col.type === 'fx' || (!!col.p && col.type !== 'kind'));
  const run = (f: () => void) => () => { f(); onClose(); };
  return <Pop anchor={anchor} onClose={onClose} cls="menu colm" title={col.name}>
    <div ref={box} className="cm" role="dialog" aria-label={`${col.name} 칸 메뉴`} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
      {edit && kind ? <PropPanel kind={kind} col={col} where="table" onDone={onClose} />
        : <>
          <div className="cm-g"><button type="button" className="cm-i" onClick={run(() => onSort(1))}><Ico k="up" />오름차순 정렬</button><button type="button" className="cm-i" onClick={run(() => onSort(-1))}><Ico k="down" />내림차순 정렬</button></div>
          {calcs.length ? <div className="cm-g"><span className="cm-h">합계 줄</span><div className="cm-c">{calcs.map(f => <button key={f} type="button" className="chip" aria-pressed={calc === f} onClick={run(() => onCalc(f))}>{CALC_LABEL[f]}</button>)}</div></div> : null}
          <div className="cm-g">
            <button type="button" className="cm-i" disabled={!canLeft} onClick={() => onMove(-1)}><Ico k="left" />왼쪽으로 이동</button>
            <button type="button" className="cm-i" disabled={!canRight} onClick={() => onMove(1)}><Ico k="right" />오른쪽으로 이동</button>
            <button type="button" className="cm-i" onClick={run(onHide)}><Ico k="eyeoff" />숨기기</button>
            {canEdit ? <button type="button" className="cm-i" onClick={() => setEdit(true)}><Ico k="tune" />{col.type === 'ru' ? '계산 칸 편집' : col.type === 'fx' ? '수식 편집' : '속성 편집'}</button> : null}
          </div></>}
    </div></Pop>;
}

/* ---------- 속성 편집 창 ---------- */
// where: table(표 머리에서 연 것. 순서는 표의 칸 옮기기로 한다), sheet(기록 창에서 연 것. 기록 창의 차례를 위아래로 옮긴다)
export function PropPanel({ kind, col, where, onDone }: { kind: Kind; col: Col; where: 'table' | 'sheet'; onDone: () => void }) {
  if (col.type === 'fx' && col.f) return <FxPanel kind={kind} col={col} onDone={onDone} />;
  if (col.type === 'ru' && col.d) return <RuPanel kind={kind} col={col} onDone={onDone} />;
  const k = S.kinds.get(kind.id) || kind, p = k.props.find(x => x.key === col.id); if (!p) return null;
  return <PropBody k={k} p={p} where={where} onDone={onDone} />;
}
function NameInput({ value, label, onSave }: { value: string; label: string; onSave: (v: string) => void }) {
  return <input className="pin cm-n" type="text" key={value} defaultValue={value} aria-label={label} placeholder={label}
    onBlur={e => { const v = e.target.value.trim(); if (v && v !== value) onSave(v); else e.target.value = value; }}
    onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } }} />;
}
function PropBody({ k, p, where, onDone }: { k: Kind; p: Prop; where: 'table' | 'sheet'; onDone: () => void }) {
  const lock = lockReason(k, p.key), [sure, setSure] = useState(false), i = k.props.findIndex(x => x.key === p.key);
  const types = CHANGEABLE.map(t => [t, TYPE_LABEL[t]] as [string, string]);
  const canType = !lock && p.type !== 'rel' && !p.from;
  const retype = (t: PropType) => {
    const vals = recsOf(k.id).map(r => r.props[p.key]), opts = t === 'select' ? optionsFrom(vals) : [];
    retypeProp(k.id, p.key, t, x => changeType(x, p.key, t, opts), `${p.name}의 유형을 ${josa(TYPE_LABEL[t], '으로')} 바꿨습니다. 기록의 값도 새 유형에 맞게 바꿨습니다`);
  };
  const del = () => { if (!sure) { setSure(true); return; } if (editKind(k.id, x => removeProp(x, p.key), `${p.name} 속성을 삭제했습니다. 기록의 값은 남아 있어 실행 취소하면 다시 볼 수 있습니다`)) onDone(); };
  return <div className="pe">
    <label className="pe-r"><span>이름</span><NameInput value={p.name} label="속성 이름" onSave={v => editKind(k.id, x => renameProp(x, p.key, v))} /></label>
    <div className="pe-r"><span>유형</span>{canType ? <Select value={p.type} options={types} label="유형" onChange={v => v && v !== p.type && retype(v as PropType)} /> : <b className="pe-t">{TYPE_LABEL[p.type]}{p.from ? ', 다른 종류의 제목' : ''}</b>}</div>
    {p.type === 'select' && !p.from ? <Options k={k} p={p} /> : null}
    {p.type === 'rel' ? <RelSet k={k} p={p} /> : null}
    {where === 'sheet' ? <div className="pe-b"><button type="button" className="btn sm" disabled={i <= 0} onClick={() => editKind(k.id, x => moveProp(x, p.key, i - 1))}><Ico k="up" />위로</button><button type="button" className="btn sm" disabled={i >= k.props.length - 1} onClick={() => editKind(k.id, x => moveProp(x, p.key, i + 1))}><Ico k="down" />아래로</button></div> : null}
    {lock ? <p className="note-ex pe-why">{lock}</p> : <div className="pe-b"><button type="button" className={'btn sm q pe-del' + (sure ? ' sure' : '')} onBlur={() => setSure(false)} onClick={del}><Ico k="trash" />{sure ? '한 번 더 누르면 삭제' : '속성 삭제'}</button></div>}
  </div>;
}
// 선택지: 기본 선택지는 이름과 자리가 고정이고, 직접 더한 선택지는 이름을 고치고 지울 수 있다
function Options({ k, p }: { k: Kind; p: Prop }) {
  const fixed = fixedOptions(k, p.key), list = p.options || [], add = useRef<HTMLInputElement>(null);
  const save = (next: string[]) => editKind(k.id, x => setOptions(x, p.key, next));
  const swap = (a: number, b: number) => { if (b < 0 || b >= list.length) return; const n = [...list]; [n[a], n[b]] = [n[b], n[a]]; save(n); };
  const push = () => { const v = add.current?.value.trim(); if (!v) return; if (list.includes(v)) { showToast('같은 선택지가 이미 있습니다'); return; } if (save(withOption(p, v)) && add.current) add.current.value = ''; };
  return <div className="pe-o"><span className="pe-l">선택지</span>
    {list.map((o, j) => { const fx = fixed.includes(o), last = p.key === 'status' && j === list.length - 1;
      return <div key={o} className="pe-oi">{fx ? <span className="pe-ov" title="앱에서 사용하는 선택지라 수정할 수 없습니다">{o}</span> : <NameInput value={o} label="선택지 이름" onSave={v => save(list.map(x => x === o ? v : x))} />}
        <button type="button" className="pe-ib" aria-label={`${o} 위로`} disabled={j === 0 || last} onClick={() => swap(j, j - 1)}><Ico k="up" /></button>
        <button type="button" className="pe-ib" aria-label={`${o} 아래로`} disabled={j >= list.length - 1 || (p.key === 'status' && j === list.length - 2)} onClick={() => swap(j, j + 1)}><Ico k="down" /></button>
        <button type="button" className="pe-ib" aria-label={`${o} 삭제`} disabled={fx || list.length < 2} onClick={() => save(list.filter(x => x !== o))}><Ico k="x" /></button></div>; })}
    <div className="pe-oi"><input ref={add} className="pin cm-n" type="text" aria-label="선택지 추가" placeholder="선택지 추가" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); push(); } }} /><button type="button" className="btn sm" onClick={push}>추가</button></div></div>;
}
function RelSet({ k, p }: { k: Kind; p: Prop }) {
  const to = S.kinds.get(p.to || '');
  return <>
    <div className="pe-r"><span>연결할 종류</span><b className="pe-t">{to?.name || '삭제된 종류'}</b></div>
    <div className="pe-r"><span>개수</span><Seg value={p.many ? 'm' : 'o'} label="연결할 기록 수" options={[['o', '하나'], ['m', '여럿']]} onChange={v => editKind(k.id, x => setRel(x, p.key, { many: v === 'm' }))} /></div>
    <label className="pe-r"><span>반대쪽 이름</span><input className="pin cm-n" type="text" key={p.back || ''} defaultValue={p.back || ''} placeholder={k.name} aria-label="연결된 기록에 표시할 이름" onBlur={e => { const v = e.target.value.trim(); if (v !== (p.back || '')) editKind(k.id, x => setRel(x, p.key, { back: v })); }} onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') e.currentTarget.blur(); }} /></label>
    <p className="note-ex">{to?.name || '이어진 종류'}의 기록 창 관계 칸에 이 이름으로 보입니다.</p>
  </>;
}
function RuPanel({ kind, col, onDone }: { kind: Kind; col: Col; onDone: () => void }) {
  const d = col.d!, k = S.kinds.get(kind.id) || kind;
  const rename = (v: string) => editKind(k.id, x => x.props.some(p => p.name === v) || (x.rollups || []).some(r => r.name === v && r.key !== d.key) ? { error: '같은 이름의 칸이 이미 있습니다' } : { ...x, rollups: (x.rollups || []).map(r => r.key === d.key ? { ...r, name: v.slice(0, 24) } : r) });
  return <div className="pe">
    <label className="pe-r"><span>이름</span><NameInput value={d.name} label="계산 칸 이름" onSave={rename} /></label>
    <div className="pe-b"><button type="button" className="btn sm q" onClick={() => { if (editKind(k.id, x => ({ ...x, rollups: (x.rollups || []).filter(r => r.key !== d.key) }), `계산 칸 ${josa(d.name, '을')} 삭제했습니다`)) onDone(); }}><Ico k="trash" />계산 칸 삭제</button></div>
  </div>;
}
function FxPanel({ kind, col, onDone }: { kind: Kind; col: Col; onDone: () => void }) {
  const f = col.f!, k = S.kinds.get(kind.id) || kind, [err, setErr] = useState('');
  const put = (patch: Partial<typeof f>) => editKind(k.id, x => ({ ...x, formulas: (x.formulas || []).map(y => y.key === f.key ? { ...y, ...patch } : y) }));
  const setExpr = (v: string) => { const r = parseFormula(v, k); if ('error' in r) { setErr(r.error); return; } setErr(''); put({ expr: r.expr }); };
  return <div className="pe">
    <label className="pe-r"><span>이름</span><NameInput value={f.name} label="수식 칸 이름" onSave={v => editKind(k.id, x => x.props.some(p => p.name === v) || (x.formulas || []).some(y => y.name === v && y.key !== f.key) ? { error: '같은 이름의 칸이 이미 있습니다' } : { ...x, formulas: (x.formulas || []).map(y => y.key === f.key ? { ...y, name: v.slice(0, 24) } : y) })} /></label>
    <label className="pe-r"><span>식</span><NameInput value={exprText(f.expr, k.props)} label="식" onSave={setExpr} /></label>
    {err ? <p className="note-ex pe-why">{err}</p> : <p className="note-ex">예: 금액 * 1.1, 종료일 - 시작일, 일수(시작일, 오늘), 만약(금액 &gt; 10000, 1, 0)</p>}
    <div className="pe-b"><button type="button" className="btn sm q" onClick={() => { if (editKind(k.id, x => ({ ...x, formulas: (x.formulas || []).filter(y => y.key !== f.key) }), `수식 칸 ${josa(f.name, '을')} 삭제했습니다`)) onDone(); }}><Ico k="trash" />수식 칸 삭제</button></div>
  </div>;
}
