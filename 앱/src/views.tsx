// 같은 기록을 여러 모양으로 보여 주는 보기들: 표, 표지 벽, 칸반, 사분면, 달력, 사진 일기, 목록
import { memo, ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { statusExtras } from './workday';
import { Filter, fmt, isDone, josa, Kind, parseD, Prop, Rec, Rollup, TITLE, today, wday, won } from './model';
import { groupRecs, Sort } from './query';
import { rollText, rollupDrill, RollVal } from './rollup';
import type { DrillSpec } from './drill';
import { plainText } from './md';
import { addRec, agendaFor, holidaySet, movedNow, patchRec, recsOf, renameWithToast, rowTotal, S, showToast } from './store';
import { Ck, Cover, Empty, Ico, isComposing, NamedCtx, openDrill, openRec, Pic, setUI, Stars, tintHue, UI, vt } from './ui';
import { DateField, RelField, Select } from './inputs';
import { Aux, CALC_LABEL, CalcFn, calcOf, calcsFor, calcText, calcValue, Col, ColState, getter, hideCol, moveCol, clampW, setColW } from './columns';
import { tableNote } from './rectable';
import { BOARD_CAP } from './tview';
import { FxVal, fxText } from './formula';
import { origName, withTemplate } from './schema';
import { ColMenu } from './ColMenu';
import { occurrences } from './chores';
import { expiry, inStock } from './cook';
import { isSunCol, prefsOf, weekLabels, weekLead } from './prefs';
import { shownIn } from './start';
import { SOURCE_KINDS } from './zettel';
import { DayPlan } from './DayPlan';
import { knowWrite } from './knowledge';
import { checksOf } from './progress';
import { repText } from './repeat';

const lastOpt = (p?: Prop) => p?.options?.[p.options.length - 1];
// 속성 하나를 고친다. 상태를 완료로 바꾸면 날짜가 비어 있을 때 오늘로 채운다.
// 지식 표에서 고친 값은 기록의 원래 속성으로 적는다(책의 읽기 상태는 상태, 자료실의 유형은 형식. knowledge.ts의 knowWrite)
// undo: 실행 취소 한 번으로 되돌릴 수 있게 한다(칸반에서 카드를 옮길 때)
export function setProp(rec: Rec, key0: string, v0: any, undo = false) {
  const [key, v] = knowWrite(rec.kind, key0, v0), kind = S.kinds.get(rec.kind), props: Record<string, any> = { [key]: v };
  if (key === 'status' && v === lastOpt(kind?.props.find(p => p.key === 'status')) && !rec.props.date && kind?.props.some(p => p.key === 'date' && p.type === 'date') && origName(kind, 'date') === '날짜') props.date = today();
  if (rec.kind === 'food' && key === 'date' && v) props.est = false; // 유통기한을 직접 고치면 추정 표시를 지운다
  Object.assign(props, statusExtras(rec, key, v, today())); // 업무를 회신 대기로 바꾸면 요청한 날을 오늘로 적는다
  patchRec(rec.id, { props }, undo ? { undo: true } : {});
}
const shortDate = (v: any) => v ? String(v).slice(2).replaceAll('-', '.') : '';
// 상태처럼 순서가 있는 선택 속성의 단계: 처음, 중간, 마지막
export const stepTone = (p: Prop | undefined, v: any) => { const i = (p?.options || []).indexOf(v); return p?.key !== 'status' || i < 0 ? undefined : i === 0 ? 'todo' : i === p.options!.length - 1 ? 'done' : 'doing'; };
const hasCover = (k?: Kind) => !!k && (k.cover === 'poster' || k.cover === 'square');
// 새 기록을 만들 때 미리 채워 두는 속성(표의 새 기록, 빈 화면의 첫 기록이 함께 쓴다)
export const newProps = (kind: Kind): Record<string, any> => kind.id === 'food' ? { state: '있음', store: '냉장' } : kind.id === 'shop' ? { date: today() } : kind.id === 'dinner' ? { date: today(), state: '완료' } : kind.id === 'note' ? { date: today(), stage: '임시' } : kind.id === 'focus' ? { date: today(), status: '예정', est: 60 } : kind.props.some(p => p.key === 'date') && origName(kind, 'date') === '날짜' && ['diary', 'money', 'meeting', 'note', 'event'].includes(kind.id) ? { date: today() } : {};

// 체크 목록 진행률: "3/5"와 가는 막대(progress.ts). 체크 목록이 없는 기록에는 아무것도 그리지 않는다
export function ChkBar({ r, cls }: { r: Rec; cls?: string }) {
  const c = checksOf(r); if (!c) return null;
  return <span className={'chkb' + (cls ? ' ' + cls : '')} role="img" aria-label={`체크 목록 ${c.total}개 중 ${c.done}개 완료`} {...(c.done === c.total ? { 'data-all': '' } : {})}><i style={{ '--v': c.done / c.total } as any} /><b>{c.done}/{c.total}</b></span>;
}

/* ---------- 표 ---------- */
function EditCell({ rec, p, auto, onDone }: { rec: Rec; p: Prop; auto?: boolean; onDone?: () => void }) {
  const [ed, setEd] = useState(!!auto), cancel = useRef(false);
  const v = p.key === 'title' ? rec.title : rec.props[p.key];
  if (!ed) return <button className={`c ce ${p.type}`} onClick={() => setEd(true)} aria-label={`${p.name} 편집`}>{p.type === 'tags' ? (v || []).map((t: string) => <span key={t} className="tg sm" style={{ '--th': tintHue(t) } as any}>{t}</span>) : p.type === 'number' && v != null && p.key !== 'year' ? Number(v).toLocaleString('ko-KR') : v ?? ''}</button>;
  const fin = (val: string | null) => {
    setEd(false); onDone?.(); if (val == null) { if (p.key === 'title' && !rec.title) patchRec(rec.id, { title: '제목 없음' }); return; }
    const t = val.trim();
    if (p.key === 'title') { renameWithToast(rec.id, t || '제목 없음'); return; }
    const nv = p.type === 'number' ? (t === '' ? null : Number(t)) : p.type === 'tags' ? t.split(/\s*,\s*/).filter(Boolean) : (t || null);
    if (JSON.stringify(nv) !== JSON.stringify(v ?? null)) patchRec(rec.id, { props: { [p.key]: nv } });
  };
  return <input className={'cin' + (p.key === 'title' ? ' ti' : '')} autoFocus defaultValue={p.type === 'tags' ? (v || []).join(', ') : v ?? ''} type={p.type === 'number' ? 'number' : 'text'} aria-label={p.name} placeholder={p.key === 'title' ? '제목' : ''}
    onFocus={e => { if (e.target.type === 'text') { const n = e.target.value.length; e.target.setSelectionRange(n, n); } }}
    onBlur={e => { const c = cancel.current; cancel.current = false; fin(c ? null : e.target.value); }}
    onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } else if (e.key === 'Escape') { e.stopPropagation(); cancel.current = true; e.currentTarget.blur(); } }} />;
}
function Cell({ rec, p }: { rec: Rec; p: Prop }) {
  const v = rec.props[p.key];
  if (p.type === 'rel') return <span className="c"><RelField cls="ce" value={v} to={p.to || ''} many={p.many} label={p.name} empty="" onChange={ids => setProp(rec, p.key, ids)} /></span>;
  if (p.type === 'rating') return <button className="c ce" aria-label={`${p.name} ${v ?? '없음'}, 누른 위치에 따라 매기기`} onClick={e => {
    let nv: number | null;
    if (e.detail === 0) { nv = (Number(v) || 0) + 0.5; if (nv > 5) nv = null; }
    else { const r = e.currentTarget.firstElementChild!.getBoundingClientRect(); nv = Math.max(0.5, Math.min(5, Math.ceil((e.clientX - r.left) / r.width * 10) / 2)); }
    setProp(rec, p.key, nv);
  }}>{v != null ? <Stars r={v} /> : <span className="emp">★★★★★</span>}</button>;
  if (p.type === 'select') return <span className="c"><Select cls="sel" value={v ?? p.def} options={p.options || []} label={p.name} tone={stepTone(p, v)} {...(p.key === 'status' ? {} : { none: '정하지 않음' })} onChange={nv => setProp(rec, p.key, nv)} /></span>;
  if (p.type === 'date') return <DateField cls="c ce" value={v} label={p.name} format={shortDate} empty="" onChange={nv => setProp(rec, p.key, nv)} />;
  if (p.type === 'check') return <button className="c ce ck" aria-pressed={!!v} aria-label={p.name} onClick={e => { e.currentTarget.dataset.hit = ''; setProp(rec, p.key, !v); }}><span className="bx"><Ico k="check" /></span></button>;
  return <EditCell rec={rec} p={p} />;
}
// 계산 칸: 다른 종류의 기록을 모아 낸 값. 누르면 그 값을 이루는 기록 목록이 열린다. 완료율은 가는 막대를 함께 그린다
function RollCell({ rec, d, v }: { rec: Rec; d: Rollup; v: RollVal }) {
  const t = rollText(d, v, S.kinds);
  return <button className="c ce number ru" aria-label={`${d.name} ${t || '없음'}, 포함된 기록 보기`} onClick={e => openDrill(rollupDrill(d, rec, S.kinds, recsOf), e)}>{d.fn === 'rate' && v != null ? <i className="rb" style={{ '--v': Number(v) } as any} /> : null}{t}</button>;
}
// 계산한 값의 칸(지식 표의 연결 수 따위): 고칠 수 없다
function RoCell({ p, v }: { p: Prop; v: any }) {
  const t = v == null || v === '' ? '' : p.type === 'number' ? Number(v).toLocaleString('ko-KR') : p.type === 'date' ? shortDate(v) : String(v);
  return <span className={'c ro ' + p.type}>{t}</span>;
}
// 줄마다 칸에 쓸 속성을 고르는 함수(지식 표처럼 여러 종류가 섞인 표). 'ro'는 계산한 값, null은 그 종류에 없는 칸이다. 주지 않으면 줄의 종류에 그 속성이 있을 때 칸의 속성을 쓴다
export type CellOf = (rec: Rec, c: Col) => Prop | 'ro' | null;
// open: 지금 기록 창으로 열어 둔 줄(고른 줄로 표시한다). thumbs: 표지나 사진 칸이 있는 표인지
// picked: 여러 줄 고르기 중일 때 이 줄을 골랐는지(고르기 중이 아니면 undefined). onPick: 제목 칸을 눌렀을 때(Shift는 이어서 고르기)
// aux와 auxKey: 기록 안의 표의 칸(속한 기록, 표의 줄 수)의 값. 줄은 memo라서 값이 바뀐 것을 auxKey(값을 이은 글)로 알아본다
const Row = memo(function Row({ rec, cols, auto, onAutoDone, fresh, ru, open, thumbs, picked, onPick, cellOf, aux, auxKey }: { rec: Rec; cols: Col[]; auto: boolean; onAutoDone: () => void; fresh: boolean; ru?: Record<string, RollVal>; open: boolean; thumbs: boolean; picked?: boolean; onPick: (id: string, e: React.MouseEvent) => void; cellOf?: CellOf; aux?: Aux; auxKey?: string }) {
  const kind = S.kinds.get(rec.kind);
  return <div className={'tr' + (fresh ? ' isnew' : '')} data-id={rec.id} {...(open ? { 'data-open': '' } : {})} {...(picked ? { 'data-pick': '' } : {})}>
    {thumbs ? <button className="tc" tabIndex={-1} aria-hidden="true" onClick={() => openRec(rec.id)}>{hasCover(kind) ? <Cover rec={rec} kind={kind} cls="thumb" /> : rec.photos[0] ? <Pic id={rec.photos[0]} cls="tiny" /> : null}</button> : null}
    {auto ? <EditCell rec={rec} p={TITLE} auto onDone={onAutoDone} />
      : picked !== undefined ? <button className="c ti tpk" aria-pressed={picked} onClick={e => onPick(rec.id, e)}><span className="bx"><Ico k="check" /></span><span className="tpt">{rec.title || '제목 없음'}</span></button>
      : <button className="c ti" onClick={e => { if (e.metaKey || e.ctrlKey) onPick(rec.id, e); else openRec(rec.id); }}>{rec.title || '제목 없음'}</button>}
    {cols.map(c => c.type === 'ru' ? <RollCell key={c.id} rec={rec} d={c.d!} v={ru ? ru[c.id.slice(3)] ?? null : null} />
      : c.type === 'fx' ? <span key={c.id} className="c number fxc">{fxText((ru?.[c.id.slice(3)] ?? null) as FxVal)}</span>
      : c.type === 'kind' ? <span key="kind" className="c k">{kind?.name}</span>
      : c.type === 'chk' ? <span key={c.id} className="c chk"><ChkBar r={rec} /></span>
      : c.type === 'par' ? (x => x ? <button key={c.id} className="c ce par" title="이 줄이 속한 기록 열기" onClick={() => openRec(String(rec.props.parent))}>{x}</button> : <span key={c.id} className="c" />)(aux?.(rec, c))
      : c.type === 'tbl' ? <span key={c.id} className="c number tbn">{(x => x ? Number(x).toLocaleString('ko-KR') + '줄' : '')(aux?.(rec, c))}</span>
      : cellOf ? (x => x === 'ro' ? <RoCell key={c.id} p={c.p!} v={rec.props[c.id]} /> : x ? <Cell key={c.id} rec={rec} p={x} /> : <span key={c.id} className="c" />)(cellOf(rec, c))
      : kind?.props.some(x => x.key === c.id) ? <Cell key={c.id} rec={rec} p={c.p!} /> : <span key={c.id} className="c" />)}
  </div>;
});
const CW: Record<string, [string, number]> = { text: ['minmax(110px,1.3fr)', 110], number: ['88px', 88], rating: ['88px', 88], select: ['112px', 112], date: ['92px', 92], tags: ['minmax(110px,1fr)', 110], check: ['64px', 64], rel: ['minmax(120px,1.2fr)', 120], ru: ['96px', 96], fx: ['96px', 96], kind: ['64px', 64], chk: ['96px', 96], par: ['minmax(120px,1.2fr)', 120], tbl: ['80px', 80] };
const ROW = 46;
// 그룹으로 묶은 표는 줄을 나눠 그리지 않으므로 그룹마다 처음 몇 줄만 그리고 나머지는 누르면 그린다(1만 건이 한 그룹에 몰려도 느려지지 않게)
const GROUP_CAP = 200;
const NO_COLS: ColState = {};
let dragCol: string | null = null, resizing = false; // resizing: 칸 너비를 끄는 동안에는 칸의 차례 바꾸기(끌어 놓기)가 시작되지 않게 한다
// cols: 보일 칸(차례대로. 계산 칸과 수식 칸 포함). every: 숨긴 것까지 모든 칸(옮기기의 기준). cs와 onCols: 보기의 칸 설정(숨김, 순서, 합계 줄의 계산)
// ru: 계산 칸과 수식 칸의 값. filters: 지금 걸린 필터(합계와 그룹 머리를 눌러 여는 목록이 같은 조건으로 표를 다시 열 수 있게 한다)
// empty: 줄이 하나도 없을 때 표 머리 아래에 보여 줄 안내(종류 화면이 정해서 넘긴다). sel과 onSel: 여러 줄 고르기(고르기 중이 아니면 null)
// cellOf: 여러 종류가 섞인 표에서 줄마다 칸의 속성을 고르는 함수(지식 표). 늘 같은 함수를 넘긴다(줄이 다시 그려지지 않게)
// 기록 안의 표(rectable.ts): inline은 기록 창 안에 그리는 표다(머리 줄을 위에 붙이지 않고, 나눠 그리지 않고 처음 limit줄만 그린 뒤 onMore로 더 그린다). onNew는 새 줄을 만드는 함수(부모가 이어진다),
// noNew는 새 기록 단추를 두지 않을 때, unit은 합계 줄과 더 보기의 단위(줄). aux는 par와 tbl 칸의 값(늘 같은 함수를 넘긴다)
export function Table({ recs, cols, every, kind, groupBy, sort, onSort, onAddProp, ru, filters, empty, cs = NO_COLS, onCols, sel = null, onSel, cellOf, inline, limit, onMore, onNew, newLabel, noNew, unit = '건', aux, pin }: { recs: Rec[]; cols: Col[]; every?: Col[]; kind: Kind | null; groupBy?: Prop; sort: Sort; onSort: (k: string, dir?: 1 | -1) => void; onAddProp?: () => void; ru?: Map<string, Record<string, RollVal>> | null; filters?: Filter[]; empty?: ReactNode; cs?: ColState; onCols?: (s: ColState) => void; sel?: Set<string> | null; onSel?: (s: Set<string> | null) => void; cellOf?: CellOf; inline?: boolean; limit?: number; onMore?: () => void; onNew?: () => Rec | null | undefined; newLabel?: string; noNew?: boolean; unit?: string; aux?: Aux; pin?: Set<string> }) {
  const [more, setMore] = useState<Set<string>>(() => new Set()), [autoId, setAutoId] = useState<string | null>(null), box = useRef<HTMLDivElement>(null), [menu, setMenu] = useState<{ col: Col; el: HTMLElement } | null>(null), last = useRef<string | null>(null);
  const virtual = !inline && !groupBy && recs.length > 150, [range, setRange] = useState<[number, number]>([0, 60]);
  useEffect(() => {
    if (!virtual) return;
    const sc = document.getElementById('main')!;
    const calc = () => { const el = box.current; if (!el) return; const top = el.getBoundingClientRect().top - sc.getBoundingClientRect().top; const a = Math.max(0, Math.floor(-top / ROW) - 8), b = Math.min(recs.length, a + Math.ceil(sc.clientHeight / ROW) + 16); setRange(r => r[0] === a && r[1] === b ? r : [a, b]); };
    calc(); sc.addEventListener('scroll', calc, { passive: true }); window.addEventListener('resize', calc);
    return () => { sc.removeEventListener('scroll', calc); window.removeEventListener('resize', calc); };
  }, [virtual, recs.length]);
  // 머리 줄은 표 밖에 따로 두고 본문 위쪽에 붙여 둔다(표는 옆으로 넘기는 상자라 그 안에서는 위에 붙지 않는다). 옆으로 넘긴 만큼 머리 줄도 같이 옮긴다
  const hd = useRef<HTMLDivElement>(null), bx = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (inline) return; // 기록 창 안의 표는 머리 줄을 위에 붙이지 않는다
    const head = document.querySelector('#main > .head') as HTMLElement | null, el = hd.current; if (!head || !el) return;
    const put = () => { el.style.top = head.offsetHeight + 'px'; }; put();
    const ro = new ResizeObserver(put); ro.observe(head); return () => ro.disconnect();
  }, []);
  const onX = () => { const b = bx.current, h = hd.current; if (!b || !h) return; h.scrollLeft = b.scrollLeft; const on = b.scrollLeft > 2; if (on !== b.hasAttribute('data-x')) { b.toggleAttribute('data-x', on); h.toggleAttribute('data-x', on); } };
  // 표지나 사진이 있는 표에만 작은 그림 칸을 둔다(가계부처럼 그림이 없는 표는 제목이 왼쪽 끝에서 시작한다)
  const thumbs = useMemo(() => hasCover(kind ?? undefined) || recs.some(r => r.photos[0] || (!kind && hasCover(S.kinds.get(r.kind)))), [kind, recs]);
  // 칸 너비: 사용자가 머리 칸의 경계를 끌어 정한 값(cs.w)이 있으면 그 값, 없으면 유형에 따른 기본 너비. 끄는 동안은 live가 앞선다
  const [live, setLive] = useState<{ id: string; w: number } | null>(null), wpx = (id: string) => live?.id === id ? live.w : cs.w?.[id];
  const w = cols.map(c => { const n = wpx(c.id); return n ? [`${n}px`, n] as [string, number] : CW[c.type] || CW.text; }), add = !!onAddProp, nc = cols.length, tw = wpx('title');
  const tpl = `${thumbs ? '28px ' : ''}${tw ? tw + 'px' : 'minmax(var(--tmin),2fr)'} ${w.map(x => x[0]).join(' ')}${add ? ' 30px' : ''}`, minw = `calc(${(thumbs ? 28 + 14 : 0) + w.reduce((s, x) => s + x[1], 0) + (add ? 30 : 0) + 14 * (nc + (add ? 1 : 0)) + 8}px + ${tw ? tw + 'px' : 'var(--tmin)'})`;
  // 머리 칸의 오른쪽 경계: 끌면 너비를 바꾸고(놓을 때 기기에 기억), 두 번 누르면 원래 너비로 돌아간다. 마우스가 있는 화면에서만 보인다
  const rz = (id: string, name: string) => onCols ? <i className="hrz" role="separator" aria-label={`${name} 칸 너비 조정`} {...(live?.id === id ? { 'data-on': '' } : {})} draggable={false} onMouseDown={e => e.preventDefault()} onClick={e => e.stopPropagation()}
    onDoubleClick={e => { e.stopPropagation(); onCols(setColW(cs, id, null)); }}
    onPointerDown={e => { if (e.button !== 0) return; e.preventDefault(); e.stopPropagation(); resizing = true; const x0 = e.clientX, w0 = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect().width; let last = 0;
      const mv = (ev: PointerEvent) => { if (Math.abs(ev.clientX - x0) < 2 && !last) return; last = clampW(w0 + ev.clientX - x0); setLive({ id, w: last }); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); resizing = false; setLive(null); if (last) onCols(setColW(cs, id, last)); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); }} /> : null;
  // 머리 칸: 이름을 누르면 정렬, 옆의 작은 단추(올렸을 때와 고른 칸에만 보인다)는 칸 메뉴. 끌어서 칸의 차례를 바꾼다
  const all = every || cols, ids = cols.map(c => c.id);
  const moveTo = (id: string, to: number) => onCols?.({ ...cs, order: moveCol(all, cs, id, to) });
  const hb = (k: string, n: string) => <button onClick={() => onSort(k)} {...(sort.key === k ? { 'data-on': sort.dir > 0 ? '↑' : '↓' } : {})}>{n}</button>;
  const head = (c: Col) => <span key={c.id} className={'c ' + (c.type === 'fx' ? 'number fxc' : c.type === 'ru' ? 'number ru' : c.type)} data-col={c.id} {...(c.type === 'ru' ? { title: '다른 종류의 기록을 모아서 계산한 칸입니다' } : c.type === 'fx' ? { title: '같은 기록의 값으로 계산한 칸입니다' } : c.type === 'chk' ? { title: '본문의 체크 목록에서 계산한 칸입니다' } : {})}
    {...(onCols ? { draggable: true, onDragStart: (e: React.DragEvent) => { if (resizing) { e.preventDefault(); return; } dragCol = c.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.id); }, onDragEnd: () => { dragCol = null; document.querySelectorAll('.tr.h [data-over]').forEach(x => x.removeAttribute('data-over')); },
      onDragOver: (e: React.DragEvent) => { if (!dragCol || dragCol === c.id) return; e.preventDefault(); e.currentTarget.setAttribute('data-over', ''); }, onDragLeave: (e: React.DragEvent) => e.currentTarget.removeAttribute('data-over'),
      onDrop: (e: React.DragEvent) => { e.preventDefault(); e.currentTarget.removeAttribute('data-over'); const id = dragCol; dragCol = null; if (id && id !== c.id) moveTo(id, ids.indexOf(c.id)); } } : {})}>
    {hb(c.id, c.name)}{onCols ? <button type="button" className="hmn" aria-label={`${c.name} 칸 메뉴`} aria-haspopup="dialog" aria-expanded={menu?.col.id === c.id} onClick={e => setMenu({ col: c, el: e.currentTarget.parentElement as HTMLElement })}><Ico k="down" /></button> : null}{rz(c.id, c.name)}</span>;
  // 합계 줄: 칸마다 고른 계산(숫자는 합계와 평균, 그 밖은 개수와 채워진 비율). 가계부의 금액은 지출만 더한다(수입과 지출을 섞어 더한 숫자는 뜻이 없다)
  const spend = kind?.id === 'money', OUT: Filter = { key: 'flow', op: 'not', value: '수입' };
  const fns = useMemo(() => cols.map(c => calcOf(kind?.id, c, cs)), [cols, cs, kind]);
  const pool = (c: Col, list: Rec[]) => spend && c.id === 'amount' ? list.filter(r => r.props.flow !== '수입') : list;
  const foot = useMemo(() => cols.map((c, i) => fns[i] === 'none' ? null : calcValue(pool(c, recs), fns[i], getter(c, ru, aux))), [cols, fns, recs, ru, aux]);
  const auxCols = useMemo(() => aux ? cols.filter(c => c.type === 'par' || c.type === 'tbl') : [], [cols, aux]), auxKey = (r: Rec) => auxCols.length ? auxCols.map(c => String(aux!(r, c) ?? '')).join('|') : undefined;
  const anyCalc = fns.some(f => f !== 'none') && foot.some(v => v != null && v !== 0) || fns.some(f => f === 'count' || f === 'filled');
  const row = (r: Rec) => <Row key={r.id} rec={r} cols={cols} auto={autoId === r.id} onAutoDone={() => setAutoId(null)} fresh={UI.freshId === r.id} ru={ru?.get(r.id)} open={UI.open === r.id} thumbs={thumbs} picked={sel ? sel.has(r.id) : undefined} onPick={pick} cellOf={cellOf} aux={aux} auxKey={auxKey(r)} />;
  // 여러 줄 고르기: 제목 칸을 누르면 넣고 뺀다. Shift를 누르면 앞서 누른 줄부터 이어서 고른다. 고르기 중이 아닐 때 Cmd나 Ctrl과 함께 누르면 고르기를 시작한다
  const selRef = useRef(sel), recsRef = useRef(recs), onSelRef = useRef(onSel); selRef.current = sel; recsRef.current = recs; onSelRef.current = onSel;
  // 줄은 memo로 다시 그리기를 줄이므로 누르는 함수는 늘 같은 것을 넘기고, 지금의 선택과 목록은 ref에서 읽는다
  const pick = useCallback((id: string, e: React.MouseEvent) => {
    const sel = selRef.current, recs = recsRef.current, s = new Set(sel || []);
    if (e.shiftKey && last.current && recs.some(r => r.id === last.current)) { const a = recs.findIndex(r => r.id === last.current), b = recs.findIndex(r => r.id === id); for (let i = Math.min(a, b); i <= Math.max(a, b); i++) s.add(recs[i].id); }
    else if (s.has(id)) s.delete(id); else s.add(id);
    last.current = id; selRef.current = s; onSelRef.current?.(s);
  }, []);
  const newRec = () => { if (onNew) { const r = onNew(); if (r) setAutoId(r.id); return; } if (!kind) return; const r = addRec(kind.id, withTemplate(kind, { props: kind.id === 'dinner' ? { date: today() } : newProps(kind) })); setAutoId(r.id); };
  // 드릴다운: 합계를 누르면 그 합계를 이루는 기록을 값이 큰 순으로, 그룹 머리를 누르면 그 그룹의 기록을 연다
  const where = (extra: Filter[] = []): Partial<DrillSpec> => kind && filters ? { kind: kind.id, filters: [...filters, ...extra] } : {};
  const numCol = (c: Col) => c.type === 'number' || c.type === 'rating';
  const footDrill = (c: Col, fn: CalcFn, list: Rec[], title: string): DrillSpec => { const g = getter(c, ru, aux), part = list.filter(r => { const v = g(r); return v != null && v !== '' && !(Array.isArray(v) && !v.length) && v !== false; });
    return { title, ...(numCol(c) ? { sum: c.id } : {}), ...(list === recs && kind && filters && c.p ? where([{ key: c.id, op: 'any', value: '' }, ...(spend && c.id === 'amount' ? [OUT] : [])]) : { ids: (fn === 'filled' || fn === 'count' ? part : list).map(r => r.id), ...(kind ? { route: 'k/' + kind.id } : {}) }) }; };
  const firstSum = cols.findIndex((c, i) => fns[i] === 'sum' && numCol(c));
  const groupDrill = (g: string, list: Rec[]): DrillSpec => ({ title: `${groupBy!.name}: ${g}`, ...(firstSum >= 0 ? { sum: cols[firstSum].id } : {}), ...(groupBy!.type === 'select' && groupBy!.key !== 'kind' && (groupBy!.options || []).includes(g) && kind && filters ? where([{ key: groupBy!.key, op: 'is', value: g }]) : { ids: list.map(r => r.id), ...(kind ? { route: 'k/' + kind.id } : {}) }) });
  const groupCalc = (list: Rec[]) => cols.map((c, i) => { const f = fns[i]; if (f === 'none') return null; const v = calcValue(pool(c, list), f, getter(c, ru, aux)); return v == null ? null : <span key={c.id}>{c.name} {f === 'sum' ? '' : CALC_LABEL[f] + ' '}{calcText(f, v, c)}</span>; });
  const lead = (n: ReactNode) => <>{thumbs ? <span className="tc" /> : null}<span className="c ti">{n}</span></>, grid = { '--tpl': tpl, minWidth: minw } as any;
  const mi = menu ? ids.indexOf(menu.col.id) : -1;
  return <NamedCtx.Provider value={recs.length <= 60}><div className={'tbw' + (thumbs ? ' th' : '') + (sel ? ' picking' : '') + (inline ? ' inl' : '')}>
    <div className="thd" ref={hd}><div className="tb" style={grid}><div className="tr h">{lead(<>{hb('title', '제목')}{rz('title', '제목')}</>)}{cols.map(head)}{add ? <button className="padd" onClick={onAddProp} aria-label="속성 추가" title="속성 추가"><Ico k="plus" /></button> : null}</div></div></div>
    <div className="tbx" id={inline ? undefined : 'tbx'} ref={bx} onScroll={onX}><div className="tb" style={grid}>
    {virtual ? <div ref={box} style={{ height: recs.length * ROW, position: 'relative' }}><div style={{ position: 'absolute', left: 0, right: 0, top: 0, transform: `translateY(${range[0] * ROW}px)` }}>{recs.slice(range[0], range[1]).map(row)}</div></div>
      : groupRecs(recs, groupBy, S.kinds).map(([g, it]) => { const cap = inline && limit ? limit : more.has(g ?? '_') ? it.length : GROUP_CAP;
        // pin: 기록 창 안의 표에서 방금 만든 줄. 정렬 때문에 처음 몇 줄 밖으로 밀려도 보이게 뒤에 붙인다(전부 그리지 않는다)
        const vis = pin?.size && it.length > cap ? [...it.slice(0, cap), ...it.slice(cap).filter(r => pin.has(r.id))] : it.slice(0, cap);
        return <div key={g ?? '_'}>{g != null ? <div className="gh tgh"><button className="dk" aria-label={`${g} ${it.length}건, 목록으로 보기`} onClick={e => openDrill(groupDrill(g, it), e)}>{g}<span>{it.length}</span>{groupCalc(it)}</button></div> : null}{vis.map(row)}
        {it.length > vis.length ? <button className="radd gmore" onClick={() => inline && onMore ? onMore() : setMore(new Set([...more, g ?? '_']))}><Ico k="down" />나머지 {(it.length - vis.length).toLocaleString('ko-KR')}{unit} 보기</button> : null}</div>; })}
    {recs.length && anyCalc ? <div className="tr f">{lead(<>{spend && fns[cols.findIndex(c => c.id === 'amount')] === 'sum' ? '지출 합계' : '합계'}, {(spend ? recs.filter(r => r.props.flow !== '수입') : recs).length.toLocaleString('ko-KR')}{unit}</>)}{cols.map((c, i) => { const f = fns[i], v = foot[i];
      return f === 'none' || v == null ? <span key={c.id} className="c number" /> : <button key={c.id} className="c number dk" aria-label={`${c.name} ${CALC_LABEL[f]}, 포함된 기록 보기`} onClick={e => openDrill(footDrill(c, f, recs, spend && c.id === 'amount' && f === 'sum' ? '가계부 지출 합계' : `${kind?.name ? kind.name + ' ' : ''}${c.name} ${CALC_LABEL[f]}`), e)}>{f !== 'sum' ? <small>{CALC_LABEL[f] === '채워진 비율' ? '채움' : CALC_LABEL[f]}</small> : null}{calcText(f, v, c)}</button>; })}</div> : null}
    {(recs.length || inline) && (kind || onNew) && !noNew ? <button className="radd" onClick={newRec}><Ico k="plus" />{newLabel || '새 기록'}</button> : null}
  </div></div></div>{recs.length ? null : empty}
    {menu && onCols ? <ColMenu anchor={menu.el} col={menu.col} kind={kind} calc={calcOf(kind?.id, menu.col, cs)} calcs={calcsFor(menu.col)} canLeft={mi > 0} canRight={mi >= 0 && mi < ids.length - 1} onClose={() => setMenu(null)}
      onSort={d => onSort(menu.col.id, d)} onCalc={f => onCols({ ...cs, calc: { ...(cs.calc || {}), [menu.col.id]: f } })} onHide={() => onCols(hideCol(cs, menu.col.id))} onMove={d => moveTo(menu.col.id, mi + d)} /> : null}
  </NamedCtx.Provider>;
}

/* ---------- 표지 벽 ---------- */
// limit와 onMore: 기록 안의 표에서는 처음 몇 장만 그리고 더 보기로 늘린다
export function Wall({ recs, groupBy, limit, onMore, unit = '건' }: { recs: Rec[]; groupBy?: Prop; limit?: number; onMore?: () => void; unit?: string }) {
  if (!recs.length) return <Empty title="기록이 없습니다" />;
  const shown = limit ? recs.slice(0, limit) : recs;
  return <NamedCtx.Provider value={shown.length <= 60}>{groupRecs(shown, groupBy, S.kinds).map(([g, it]) => <div key={g ?? '_'}>{g != null ? <div className="gh">{g}<span>{it.length}</span></div> : null}
    <div className={'wall' + (limit ? ' inl' : '')}>{it.map(r => { const k = S.kinds.get(r.kind), sp = k?.props.find(p => p.key === 'status'), st = r.props.status;
      return <button key={r.id} className={'wcard' + (UI.freshId === r.id ? ' isnew' : '')} data-id={r.id} onClick={() => openRec(r.id)}><Cover rec={r} kind={k} /><span className="t">{r.title || '제목 없음'}</span>
        <span className="m">{sp && st && st !== lastOpt(sp) ? <span className="st" data-s={stepTone(sp, st)}>{st}</span> : <Stars r={r.props.rating} />}</span></button>; })}</div></div>)}
    {onMore && recs.length > shown.length ? <button type="button" className="radd" onClick={onMore}><Ico k="down" />나머지 {(recs.length - shown.length).toLocaleString('ko-KR')}{unit} 보기</button> : null}</NamedCtx.Provider>;
}

/* ---------- 칸반과 사분면 ---------- */
let dragId: string | null = null;
const dragProps = (id: string) => ({ draggable: true, onDragStart: (e: React.DragEvent) => { dragId = id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', id); (e.currentTarget as HTMLElement).classList.add('drag'); }, onDragEnd: (e: React.DragEvent) => { dragId = null; (e.currentTarget as HTMLElement).classList.remove('drag'); document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); } });
const dropProps = (onDrop: (id: string) => void) => ({ onDragOver: (e: React.DragEvent) => { if (!dragId) return; e.preventDefault(); e.currentTarget.classList.add('over'); }, onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.classList.remove('over'); }, onDrop: (e: React.DragEvent) => { e.preventDefault(); e.currentTarget.classList.remove('over'); const id = dragId; dragId = null; if (id) onDrop(id); } });
// 새 줄이나 새 기록을 제목 한 줄로 바로 추가하는 칸(기록 안의 표의 칸반의 칸마다, 캘린더의 그날, 리스트와 갤러리의 끝). Enter로 추가하고 칸은 열어 둔다
export function QuickAdd({ label, onAdd, cls }: { label: string; onAdd: (title: string) => void; cls?: string }) {
  const [on, setOn] = useState(false), ref = useRef<HTMLInputElement>(null);
  if (!on) return <button type="button" className={'radd qa' + (cls ? ' ' + cls : '')} onClick={() => setOn(true)}><Ico k="plus" />{label}</button>;
  const done = () => { const el = ref.current, t = el?.value.trim() || ''; if (!el || !t) { el?.focus(); return; } onAdd(t); el.value = ''; el.focus(); };
  return <div className={'qa-f' + (cls ? ' ' + cls : '')}><input ref={ref} autoFocus className="cin" type="text" placeholder="제목 입력 후 Enter" aria-label={`${label}, 제목`}
    onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter') { e.preventDefault(); done(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOn(false); } }} onBlur={e => { if (!e.target.value.trim()) setOn(false); }} />
    <button type="button" className="btn sm p" onMouseDown={e => e.preventDefault()} onClick={done}>추가</button></div>;
}
// info: 카드 아래의 작은 글을 정하는 함수(기록 안의 표의 줄은 날짜, 숫자, 선택 값을 보인다)
function CardBody({ r, info }: { r: Rec; info?: (r: Rec) => string[] }) {
  const k = S.kinds.get(r.kind), due = k?.props.some(p => p.key === 'date') && origName(k, 'date') !== '날짜' && r.props.date;
  return <button className="o" onClick={() => openRec(r.id)}>{hasCover(k) ? <Cover rec={r} kind={k} cls="mid" /> : null}<span style={{ minWidth: 0 }}><b>{r.title || '제목 없음'}</b>
    <small>{info ? info(r).join(', ') : [r.props.by, due ? fmt(due) + '까지' : '', r.props.rep ? repText(r.props, r.props.date || today()) : '', k?.id === 'money' && r.props.amount ? won(r.props.amount) : '', ...(r.props.tags || [])].filter(Boolean).join(', ') || k?.name}</small><ChkBar r={r} /></span></button>;
}
// inline: 기록 창 안의 칸반(좁은 자리에 맞춰 그리고, 옆으로 넘치면 그 안에서만 넘긴다). onNew: 칸마다 새 줄(그 칸의 값으로 만든다). unit: 더 보기의 단위
// 칸마다 처음 몇 장만 그리고(BOARD_CAP, 종류 화면은 200장) 나머지는 누를 때 더 그린다(1만 줄짜리 표도 느려지지 않게). 카드를 옮기면 실행 취소 한 번으로 되돌린다
export function Board({ recs, by, inline, info, onNew, unit = '건' }: { recs: Rec[]; by?: Prop; inline?: boolean; info?: (r: Rec) => string[]; onNew?: (v: string | null, title: string) => void; unit?: string }) {
  const [caps, setCaps] = useState<Record<string, number>>({}), step = inline ? BOARD_CAP : 200;
  if (!by) return <Empty title="칸반 보기로 나눌 속성이 없습니다">표 보기에서 선택 유형의 속성을 추가하면 선택지에 따라 칸이 나뉩니다.</Empty>;
  const L = recs.filter(r => S.kinds.get(r.kind)?.props.some(p => p.key === by.key)), opts = by.options || [], at = (r: Rec) => r.props[by.key] ?? by.def ?? null; // 비어 있으면 기본값의 칸에 둔다(메모의 단계)
  const cols: [string | null, string][] = [...(L.some(r => at(r) == null || !opts.includes(at(r))) ? [[null, '정해지지 않음'] as [null, string]] : []), ...opts.map(o => [o, o] as [string, string])];
  const move = (id: string, v: string | null) => { const r = S.recs.get(id); if (!r || at(r) === v) return; UI.freshId = id; vt(() => setProp(r, by.key, v, true)); showToast(`${r.title || '제목 없음'}: ${v ?? '정해지지 않음'}`, true); };
  return <NamedCtx.Provider value={L.length <= 60}><div className={'kbwrap' + (inline ? ' inl' : '')}><div className={'kb' + (inline ? ' inl' : '')} style={{ '--n': cols.length } as any}>{cols.map(([o, n]) => {
    const C = L.filter(r => o == null ? (at(r) == null || !opts.includes(at(r))) : at(r) === o), nx = o == null ? opts[0] : opts[opts.indexOf(o) + 1], cap = caps[n] || step;
    return <div key={n} className="kcol" data-s={stepTone(by, o) || 'none'} {...dropProps(id => move(id, o))}><h3><i />{n}<span>{C.length.toLocaleString('ko-KR')}</span></h3>{C.slice(0, cap).map(r => <div key={r.id} className={'kcard' + (UI.freshId === r.id ? ' isnew' : '')} data-id={r.id} {...dragProps(r.id)}><CardBody r={r} info={info} />
      {nx != null ? <button className="nx" onClick={() => move(r.id, nx)} aria-label={`${josa(nx, '으로')} 옮기기`} title={by.key === 'status' ? '다음 단계로' : '다음 칸으로'}><Ico k="next" /></button> : null}</div>)}
      {C.length > cap ? <button type="button" className="radd kb-more" onClick={() => setCaps({ ...caps, [n]: cap + step })}><Ico k="down" />나머지 {(C.length - cap).toLocaleString('ko-KR')}{unit} 보기</button> : null}
      {onNew ? <QuickAdd label="새 줄" cls="kb-add" onAdd={t => onNew(o, t)} /> : null}</div>; })}</div></div>
    {inline ? null : <p className="cal-leg">{by.key === 'status' ? '카드를 끌어서 옮기거나 화살표 버튼으로 다음 단계로 옮길 수 있습니다.' : '카드를 끌거나 화살표 버튼을 눌러 다음 칸으로 옮길 수 있습니다.'}</p>}</NamedCtx.Provider>;
}
export function Quad({ recs, kind }: { recs: Rec[]; kind: Kind }) {
  const [a, b] = kind.props.filter(p => p.type === 'check');
  if (!a || !b) return <Empty title="매트릭스로 분류할 속성이 없습니다">체크 유형 속성이 두 개 있어야 네 칸으로 나눌 수 있습니다.</Empty>;
  const open = recs.filter(r => !isDone(kind, r)), names = kind.quad || [`${a.name}, ${b.name}`, `${a.name}만`, `${b.name}만`, '해당 없음'], sp = kind.props.find(p => p.key === 'status');
  return <><div className="quad">{([[true, true], [true, false], [false, true], [false, false]] as [boolean, boolean][]).map(([x, y], i) => {
    const C = open.filter(r => !!r.props[a.key] === x && !!r.props[b.key] === y);
    return <div key={i} className="qcell" data-q={i} {...dropProps(id => { const r = S.recs.get(id); if (!r) return; UI.freshId = id; vt(() => patchRec(id, { props: { [a.key]: x, [b.key]: y } }, { undo: true })); showToast(`${r.title}: ${names[i]}`, true); })}>
      <h3><b>{names[i]}</b><span>{kind.quadNote?.[i] || [x ? a.name : `${a.name} 아님`, y ? b.name : `${b.name} 아님`].join(', ')}, {C.length}건</span></h3>
      {C.map(r => <div key={r.id} className={'kcard' + (UI.freshId === r.id ? ' isnew' : '')} data-id={r.id} {...dragProps(r.id)}>
        {sp ? <Ck on={false} later label="완료로 표시" onToggle={() => { vt(() => patchRec(r.id, { props: { status: lastOpt(sp) } }, { undo: true })); showToast(`${r.title}: ${lastOpt(sp)}`, true); }} /> : null}<CardBody r={r} /></div>)}</div>; })}</div>
    <p className="cal-leg">카드를 다른 칸으로 끌면 {a.name}와 {b.name}이 함께 바뀝니다. 네모를 누르면 완료로 넘어가 여기서 사라집니다. 휴대폰에서는 카드를 열어 체크를 바꿉니다.</p></>;
}

/* ---------- 달력 ---------- */
// 좁은 칸에 넣는 짧은 금액: 43,200은 4.3만, 1,250,000은 125만
const shortWon = (n: number) => n >= 100000 ? Math.round(n / 10000).toLocaleString('ko-KR') + '만' : n >= 10000 ? (Math.round(n / 1000) / 10) + '만' : n >= 1000 ? (Math.round(n / 100) / 10) + '천' : String(n);
// 달을 넘기는 머리. 달은 크게, 해는 작게 적는다(캘린더와 가계부가 함께 쓴다)
export function MonthNav({ ym, onShift, onNow, now, note }: { ym: string; onShift: (n: number) => void; onNow: () => void; now?: string; note?: string }) {
  return <div className="calnav"><b><span>{+ym.slice(5, 7)}월</span><small>{ym.slice(0, 4)}</small></b>
    <button className="btn rnd" onClick={() => onShift(-1)} aria-label="이전 달"><Ico k="left" /></button><button className="btn rnd" onClick={() => onShift(1)} aria-label="다음 달"><Ico k="right" /></button>
    {ym !== (now || today().slice(0, 7)) ? <button className="btn" onClick={onNow}>이번 달</button> : null}{note ? <span className="calnote">{note}</span> : null}</div>;
}
// 종류마다 보고 있던 달: 다른 화면에 다녀와도 그대로 둔다(앱을 닫기 전까지). 이번 달이면 기억하지 않는다
const calYm = new Map<string, string>();
// dateKey: 캘린더에 쓸 날짜 칸(기록 안의 표는 보기 설정의 날짜 칸). inline: 기록 창 안의 캘린더(월 격자를 낮게 그리고 날짜를 누르면 그날의 목록을 연다).
// onNew: 그날에 새 줄을 만드는 함수(기록 안의 표). memKey: 보고 있던 달을 기억할 열쇠(기록 안의 표는 표와 부모마다). unit: 건이나 줄
export function CalendarView({ recs, kind, dateKey = 'date', inline, onNew, memKey, unit = '건' }: { recs: Rec[]; kind: Kind | null; dateKey?: string; inline?: boolean; onNew?: (d: string, title: string) => void; memKey?: string; unit?: string }) {
  const ck = memKey || kind?.id || 'works', [ym, setYm0] = useState(calYm.get(ck) || today().slice(0, 7)), [sel, setSel] = useState<string | null>(null);
  const setYm = (v: string) => { if (v === today().slice(0, 7)) calYm.delete(ck); else calYm.set(ck, v); setYm0(v); };
  const ws = prefsOf(S.settings).weekStart, first = parseD(ym + '-01'), days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate(), lead = weekLead(first.getDay(), ws), T = today();
  const hol = useMemo(() => new Map(S.settings.holidays), [S.settings.holidays]);
  const byDay = useMemo(() => {
    const m = new Map<string, Rec[]>(), push = (d: string, r: Rec) => { let a = m.get(d); if (!a) m.set(d, a = []); a.push(r); };
    if (kind?.id === 'chore') { const s = ym + '-01', e = `${ym}-${String(days).padStart(2, '0')}`; for (const r of recs) if (r.props.freq !== '매일') for (const d of occurrences(r.props, s, e, holidaySet())) push(d, r); }
    else for (const r of recs) { const d = r.props[dateKey]; if (d && String(d).startsWith(ym)) push(String(d).slice(0, 10), r); }
    return m;
  }, [recs, ym, kind, days, dateKey]);
  const undated = useMemo(() => inline ? recs.reduce((n, r) => n + (r.props[dateKey] ? 0 : 1), 0) : 0, [recs, dateKey, inline]);
  const shift = (n: number) => { const d = new Date(first.getFullYear(), first.getMonth() + n, 1); setYm(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`); setSel(null); };
  const list = sel ? byDay.get(sel) || [] : [];
  return <><MonthNav ym={ym} onShift={shift} onNow={() => { setYm(T.slice(0, 7)); setSel(null); }} />
    <div className={'cal' + (inline ? ' inl' : '')}>{weekLabels(ws).map((w, i) => <div key={w} className={'wd' + (isSunCol(i, ws) ? ' red' : isSunCol((i + 1) % 7, ws) ? ' sat' : '')}>{w}</div>)}{Array.from({ length: lead }, (_, i) => <div key={'e' + i} className="day pad" />)}
      {Array.from({ length: days }, (_, i) => { const d = `${ym}-${String(i + 1).padStart(2, '0')}`, it = byDay.get(d) || [], ph = kind?.id === 'diary' ? it.find(r => r.photos[0]) : undefined, sun = isSunCol((lead + i) % 7, ws), sat = isSunCol((lead + i + 1) % 7, ws), h = hol.get(d);
        const spent = kind?.id === 'money' ? it.filter(r => r.props.flow !== '수입').reduce((s, r) => s + (Number(r.props.amount) || 0), 0) : 0;
        return <button key={d} className={'day' + (ph ? ' has' : '') + (d === T ? ' now' : '') + (sel === d ? ' sel' : '') + (sun || h ? ' red' : sat ? ' sat' : '')} onClick={e => { if (kind?.id === 'money') openDrill({ title: `${fmt(d)} ${wday(d)}요일`, kind: 'money', sum: 'amount', filters: [{ key: 'date', op: 'in', value: `${d}..${d}` }], ...(it.some(r => r.props.flow === '수입') ? { group: 'flow' } : {}), add: { kind: 'money', props: { date: d, flow: '지출', pay: '카드' }, label: '이 날짜에 새 기록 추가' } }, e); else if (it.length === 1 && !inline && kind?.id !== 'chore' && kind?.id !== 'focus') openRec(it[0].id); else setSel(sel === d ? null : d); }} aria-label={`${i + 1}일, ${inline ? '' : '기록 '}${it.length}${unit}`}>
          <span className="dn"><b>{i + 1}</b>{h ? <i>{h}</i> : null}</span>{ph ? <Pic id={ph.photos[0]} /> : null}
          {kind?.id === 'money' ? (spent ? <span className="dsum"><span>{spent.toLocaleString('ko-KR')}</span><span>{shortWon(spent)}</span></span> : null) : !ph && it.length ? <><span className="dl">{it.slice(0, 2).map(r => <em key={r.id} {...(kind?.id === 'food' && inStock(r) && ['over', 'today', 'soon'].includes(expiry(r.props.date, T).tone) ? { 'data-t': 'soon' } : {})}>{r.title}</em>)}{it.length > 2 ? <em className="more">외 {it.length - 2}건</em> : null}</span><span className="dots">{it.slice(0, 4).map(r => <i key={r.id} />)}</span></> : null}</button>; })}{Array.from({ length: (7 - (lead + days) % 7) % 7 }, (_, i) => <div key={'t' + i} className="day pad" />)}</div>
    {sel ? <div className="daybox"><div className="gh">{fmt(sel)} {wday(sel)}요일<span>{list.length.toLocaleString('ko-KR')}{unit}</span></div>
      {/* 핵심 3가지: 그날의 계획 블록과 실제로 쓴 시간을 일정표로 보여 준다(보기만) */}
      {kind?.id === 'focus' && list.length ? <div className="dayplan"><DayPlan items={list} events={prefsOf(S.settings).connect.calendar ? agendaFor(sel)?.events || [] : []} hours={prefsOf(S.settings).focus.hours} onOpen={r => openRec(r.id)} />
        <p className="cal-leg">테두리가 있는 블록은 계획한 시간이고, 오른쪽의 띠는 실제로 사용한 시간입니다. 시간을 잰 기록이 없는 일은 계획한 시작 시각부터 실제로 사용한 만큼을 빗금으로 표시합니다.</p></div> : null}
      {list.slice(0, 200).map(r => <button key={r.id} className="lk" onClick={() => openRec(r.id)}><b>{r.title || '제목 없음'}</b><span>{[inline ? '' : S.kinds.get(r.kind)?.name, r.props.amount ? won(r.props.amount) : ''].filter(Boolean).join(', ')}</span></button>)}
      {list.length > 200 ? <p className="note-ex">앞의 200{unit}만 표시했습니다. 표 보기에서 날짜로 필터를 걸면 모두 볼 수 있습니다.</p> : null}
      {onNew ? <QuickAdd key={sel} label="이 날짜에 새 줄 추가" onAdd={t => onNew(sel, t)} />
        : kind && kind.id !== 'chore' && !kind.sub ? <button className="radd" onClick={() => { const r = addRec(kind.id, { props: { [dateKey]: sel } }); setUI({ open: r.id }, true); }}><Ico k="plus" />이 날짜에 새 기록 추가</button> : null}</div> : null}
    {inline ? <p className="cal-leg">날짜를 누르면 그날의 줄이 아래에 표시되고 새 줄을 추가할 수 있습니다.{undated ? ` 날짜가 비어 있는 ${undated.toLocaleString('ko-KR')}${unit}은 캘린더에 표시되지 않습니다.` : ''}</p> : <p className="cal-leg">{kind?.id === 'chore' ? '다음 예정일을 기준으로 앞으로의 일정을 보여 줍니다. 매일 하는 일은 캘린더가 복잡해지지 않도록 제외했습니다.' : kind?.id === 'diary' ? '사진이 있는 날은 사진으로 표시합니다. 날짜를 누르면 그날의 기록을 볼 수 있습니다.' : kind?.id === 'food' ? '재료를 유통기한에 표시합니다. 다 쓰거나 버린 재료는 표시하지 않습니다. 날짜를 누르면 그날 유통기한이 지나는 재료가 아래에 표시됩니다.' : kind?.id === 'money' ? '날짜를 누르면 그날의 내역과 합계가 표시됩니다.' : kind?.id === 'focus' ? '날짜를 누르면 그날의 계획과 실제로 사용한 시간이 일정표에 표시됩니다.' : '날짜를 누르면 그날의 기록이 아래에 표시됩니다.'}</p>}</>;
}

/* ---------- 사진 일기와 목록 ---------- */
// 요약에는 마크다운 기호를 걷어 낸 글만 보인다
const excerpt = plainText;
export function PhotoView({ recs }: { recs: Rec[] }) {
  if (!recs.length) return <Empty title="기록이 없습니다" />;
  const [a, ...rest] = recs, date = (r: Rec) => r.props.date ? `${fmt(r.props.date)} ${wday(r.props.date)}요일` : '날짜 없음';
  return <NamedCtx.Provider value={recs.length <= 60}>
    <button className={'lead' + (a.photos[0] ? '' : ' nop')} onClick={() => openRec(a.id)}>{a.photos[0] ? <Pic id={a.photos[0]} size="full" recId={a.id} /> : null}<span><span className="d-date">{date(a)}</span><span className="d-title" style={{ display: 'block' }}>{a.title || '제목 없음'}</span><span className="d-ex">{excerpt(a.body)}</span></span></button>
    <div className="dgrid">{rest.map(r => <button key={r.id} className="dcard" onClick={() => openRec(r.id)}>{r.photos[0] ? <Pic id={r.photos[0]} recId={r.id} /> : null}<span className="d-date">{date(r)}</span><span className="d-title">{r.title || '제목 없음'}</span><span className="d-ex">{excerpt(r.body)}</span></button>)}</div></NamedCtx.Provider>;
}
// 기록 안의 표(inline): limit만큼만 그리고 onMore로 늘린다. info를 주면 카드 아래에 그 값들(날짜, 숫자, 선택)을 보인다
export function ListView({ recs: all, groupBy, limit, onMore, info, unit = '건' }: { recs: Rec[]; groupBy?: Prop; limit?: number; onMore?: () => void; info?: (r: Rec) => string[]; unit?: string }) {
  if (!all.length) return <Empty title="기록이 없습니다" />;
  const recs = limit ? all.slice(0, limit) : all;
  // 스크랩과 자료실은 출처다: 메모가 연결하지 않은 것에는 표시를 붙인다(메모를 메뉴에 켜 두었을 때만)
  const moved = recs.some(r => SOURCE_KINDS.includes(r.kind)) && shownIn('note', prefsOf(S.settings).hidden) && !S.kinds.get('note')?.hidden ? movedNow() : null;
  // 한 종류만 모인 목록에서는 카드마다 종류 이름을 되풀이하지 않는다(출처의 주소만 남긴다)
  const mixed = recs.some(r => r.kind !== recs[0].kind);
  return <>{groupRecs(recs, groupBy, S.kinds).map(([g, it]) => <div key={g ?? '_'}>{g != null ? <div className="gh">{g}<span>{it.length}</span></div> : null}
    <div className={'ngrid' + (info ? ' inl' : '')}>{it.map(r => { const k = S.kinds.get(r.kind), src = r.props.src ? String(r.props.src).replace(/^https?:\/\/(www\.)?/, '').split('/')[0] : '', label = [mixed ? k?.name : '', src].filter(Boolean).join(', '); return <button key={r.id} className={'ncard' + (UI.freshId === r.id ? ' isnew' : '')} data-id={r.id} onClick={() => openRec(r.id)}>
      {label ? <span className="kind">{label}</span> : null}<b>{r.title || '제목 없음'}</b>{r.body ? <p>{excerpt(r.body)}</p> : null}<ChkBar r={r} />
      {info ? <span className="f">{info(r).map((x, i) => <span key={i}>{x}</span>)}</span> : <span className="f">{r.props.date ? <span>{fmt(r.props.date)}{r.kind === 'event' ? ` ${wday(r.props.date)}요일` : ''}</span> : null}{r.kind === 'event' ? <span>{r.props.slot || '종일'}</span> : null}{r.kind === 'event' && r.props.place ? <span>{r.props.place}</span> : null}{(r.props.people || []).length ? <span>{r.kind === 'event' ? '만난 사람' : '참석'} {(r.props.people as string[]).join(', ')}</span> : null}{(r.props.tags || []).map((t: string) => <span key={t} className="tg sm" style={{ '--th': tintHue(t) } as any}>{t}</span>)}{moved && SOURCE_KINDS.includes(r.kind) && !moved.has(r.id) ? <span className="unmoved">메모로 옮기지 않음</span> : null}{(n => n ? <span className="rtn">{tableNote(n)}</span> : null)(rowTotal(r.id))}</span>}</button>; })}</div></div>)}
    {onMore && all.length > recs.length ? <button type="button" className="radd" onClick={onMore}><Ico k="down" />나머지 {(all.length - recs.length).toLocaleString('ko-KR')}{unit} 보기</button> : null}</>;
}
