// 제텔카스텐의 연결 다루기 화면: [[ 자동 완성의 목록, 연결 미리 보기, 연결과 언급의 문맥, 메모 나누기 창, 다른 메모에 합치기. 계산은 linkops.ts에 있다.
import { createPortal } from 'react-dom';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { fmt, Rec, today } from './model';
import { plainText } from './md';
import { Ctx, findTitles, linkableTitle, mergePlan, splitApply, splitTitle, TitleEntry } from './linkops';
import { freeTitle, stageOf, STAGE_NAME } from './zettel';
import { addRec, allRecs, batchEdit, delRec, patchRec, recsOf, S, showToast, titlesNow } from './store';
import { withTemplate } from './schema';
import { Ico, isComposing } from './ui';
import { Pop, Select } from './inputs';

const narrow = () => matchMedia('(max-width: 620px)').matches;
const hoverable = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const kname = (k: string) => S.kinds.get(k)?.name || '기록';
const cut = (s: string, n: number) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };
const taken = (t: string) => allRecs().some(r => r.title.trim() === t.trim());

/* ---------- [[ 자동 완성 ---------- */
// 입력 칸 안에서 글자 하나의 자리(입력 칸의 왼쪽 위에서 잰 값). 같은 글꼴과 폭의 보이지 않는 칸에 앞의 글을 넣어 잰다
const MIRROR = ['boxSizing', 'width', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'borderTopWidth', 'borderRightWidth', 'borderBottomWidth', 'borderLeftWidth', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'textIndent', 'tabSize', 'wordBreak', 'overflowWrap'];
export function caretXY(t: HTMLTextAreaElement, pos: number): { left: number; top: number; h: number } {
  const d = document.createElement('div'), cs = getComputedStyle(t), st = d.style as any;
  for (const k of MIRROR) st[k] = (cs as any)[k];
  st.position = 'absolute'; st.visibility = 'hidden'; st.left = '-9999px'; st.top = '0'; st.whiteSpace = 'pre-wrap'; st.overflowWrap = 'break-word';
  d.textContent = t.value.slice(0, pos); const sp = document.createElement('span'); sp.textContent = t.value.slice(pos, pos + 1) || '.'; d.appendChild(sp); document.body.appendChild(d);
  const r = { left: sp.offsetLeft, top: sp.offsetTop, h: parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.6 }; d.remove(); return r;
}
export interface AcItem { e?: TitleEntry; create?: string }
// 목록에 보일 항목: 찾은 제목(최대 8개)과, 같은 제목이 없으면 맨 아래의 새 메모 만들기
export function acItems(q: string, kind: string, self: string): AcItem[] {
  const list = findTitles(titlesNow(), q, { kind, self, max: 8 }).map(e => ({ e })), t = q.trim();
  // 조합 중인 낱자(ㄱ, ㅎ)로 끝나면 아직 제목을 다 적지 않은 것이라 새 메모 만들기를 내지 않는다
  return t && linkableTitle(t) && !/[\u3131-\u318E]$/.test(t) && !list.some(x => x.e.title.toLowerCase() === t.toLowerCase()) ? [...list, { create: t }] : list;
}
// 새 메모를 만든다(사용자가 고를 때만). 템플릿을 입히고 임시 메모로 둔다
export function makeLinkedNote(title: string) {
  addRec('note', withTemplate(S.kinds.get('note'), { title, props: { stage: '임시', date: today() } }));
  showToast(`제목이 "${cut(title, 30)}"인 새 메모를 만들었습니다`, true);
}
// 목록: [[를 적은 줄 바로 아래(자리가 모자라면 위)에 두고, 아이폰에서는 자판에 가려지지 않게 보이는 화면(visualViewport) 안에 둔다. 누를 때 입력 칸의 초점을 빼앗지 않는다
export function LinkSuggest({ ta, from, items, act, setAct, pick }: { ta: HTMLTextAreaElement; from: number; items: AcItem[]; act: number; setAct: (i: number) => void; pick: (i: number) => void }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState<{ left: number; top: number; width?: number } | null>(null), xy = useRef<{ from: number; v: string; c: ReturnType<typeof caretXY> } | null>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current; if (!el) return; const h = el.offsetHeight, m = 8, vv = window.visualViewport, top0 = vv ? vv.offsetTop : 0, bottom = vv ? vv.offsetTop + vv.height : innerHeight, nw = narrow();
      if (!xy.current || xy.current.from !== from || xy.current.v.length !== ta.value.length) xy.current = { from, v: ta.value, c: caretXY(ta, from) };
      // 보이는 화면(아이폰은 자판을 뺀 부분) 안에서 [[ 줄 바로 아래에 두고, 아래가 모자라면 그 줄 위에 둔다. 아이폰 폭은 좌우를 꽉 채운다
      const r = ta.getBoundingClientRect(), c = xy.current.c, w = nw ? (vv?.width || innerWidth) - m * 2 : el.offsetWidth, lineTop = r.top + c.top, below = lineTop + c.h + 4;
      const x = nw ? m : Math.max(m, Math.min(r.left + c.left, innerWidth - w - m)), y = below + h <= bottom - m ? below : lineTop - h - 4 >= top0 + m ? lineTop - h - 4 : Math.max(top0 + m, bottom - h - m);
      setPos({ left: x, top: y, ...(nw ? { width: w } : {}) });
    };
    place(); const vv = window.visualViewport;
    addEventListener('resize', place); addEventListener('scroll', place, true); vv?.addEventListener('resize', place); vv?.addEventListener('scroll', place);
    return () => { removeEventListener('resize', place); removeEventListener('scroll', place, true); vv?.removeEventListener('resize', place); vv?.removeEventListener('scroll', place); };
  }, [from, items.length, ta]);
  useEffect(() => { ref.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' }); }, [act]); // 목록 안에서만 넘긴다(.lac-l)
  const keep = (e: { preventDefault: () => void }) => e.preventDefault();
  return createPortal(<div ref={ref} className="pop glass lac" role="listbox" aria-label="연결할 기록" onMouseDown={keep} onPointerDown={keep}
    style={pos ? { left: pos.left, top: pos.top, ...(pos.width ? { width: pos.width } : {}) } : { left: 0, top: 0, opacity: 0, pointerEvents: 'none' }}>
    <div className="lac-l">{items.length ? items.map((x, i) => <div key={x.e ? x.e.id : 'new'} role="option" aria-selected={i === act} className={'opt lac-o' + (i === act ? ' on' : '') + (x.create ? ' new' : '')} onMouseEnter={() => setAct(i)} onClick={() => pick(i)}>
      {x.e ? <><b>{x.e.title}</b><span>{kname(x.e.kind)}</span></> : <><b><Ico k="plus" />{cut(x.create!, 24)}</b><span>이 제목으로 새 메모 만들기</span></>}</div>)
      : <div className="lac-none">연결할 기록의 제목을 입력하세요</div>}</div>
    <div className="lac-h">{narrow() ? '누르면 연결됩니다' : '위아래 키로 선택하고 Enter로 연결, Esc로 닫기'}</div>
  </div>, document.body);
}

/* ---------- 연결 미리 보기 ---------- */
// 마우스를 올리면(넓은 화면) 잠깐 뒤에 뜨고, 손가락으로는 한 번 누르거나 길게 누르면 뜬다. 뜬 상태에서 같은 연결을 한 번 더 누르면 연다
interface PeekAt { r: Rec; el: HTMLElement; touch: boolean }
export function usePeek(open: (r: Rec) => void) {
  const [p, setP] = useState<PeekAt | null>(null), tm = useRef<any>(null), long = useRef(false), over = useRef(false), cur = useRef<PeekAt | null>(null);
  cur.current = p;
  useEffect(() => () => clearTimeout(tm.current), []);
  // 손가락으로 띄운 미리 보기는 바깥을 누르면 닫는다(연결 자체를 누르면 onClick이 연다)
  useEffect(() => { if (!p?.touch) return; const f = (e: PointerEvent) => { const t = e.target as Element; if (t.closest('.lpk') || t.closest('.mlk')) return; setP(null); }; document.addEventListener('pointerdown', f, true); return () => document.removeEventListener('pointerdown', f, true); }, [p?.touch]);
  const later = (f: () => void, ms: number) => { clearTimeout(tm.current); tm.current = setTimeout(f, ms); };
  const bind = (r: Rec) => ({
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType !== 'mouse' || !hoverable()) return; const el = e.currentTarget; later(() => setP({ r, el, touch: false }), 300); },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType !== 'mouse') return; later(() => { if (!over.current) setP(x => x && !x.touch ? null : x); }, 200); },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === 'mouse') return; long.current = false; const el = e.currentTarget; later(() => { long.current = true; setP({ r, el, touch: true }); }, 450); },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType !== 'mouse' && !long.current) clearTimeout(tm.current); },
    onContextMenu: (e: React.MouseEvent) => { if (long.current) e.preventDefault(); },
    onClick: (e: React.MouseEvent<HTMLElement>) => {
      clearTimeout(tm.current);
      if (long.current) { long.current = false; return; }
      if (hoverable() || (cur.current?.touch && cur.current.r.id === r.id)) { setP(null); open(r); return; }
      setP({ r, el: e.currentTarget, touch: true });
    },
  });
  const node = p ? <Peek key={p.r.id} at={p} onEnter={() => { over.current = true; clearTimeout(tm.current); }} onLeave={() => { over.current = false; if (!p.touch) later(() => setP(null), 160); }} open={() => { setP(null); open(p.r); }} /> : null;
  return { bind, node, close: () => setP(null) };
}
// 미리 보기 창: 종류와 단계, 제목, 본문 앞부분, 날짜와 태그. 누르면 그 기록이 열린다
function Peek({ at, onEnter, onLeave, open }: { at: PeekAt; onEnter: () => void; onLeave: () => void; open: () => void }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState<{ left: number; top: number } | null>(null), sheet = at.touch && narrow(), r = S.recs.get(at.r.id) || at.r;
  useLayoutEffect(() => {
    if (sheet) return;
    const place = () => { const el = ref.current; if (!el) return; const a = at.el.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, m = 8, below = innerHeight - a.bottom - m;
      setPos({ left: Math.max(m, Math.min(a.left, innerWidth - w - m)), top: below < h + 6 && a.top - m > below ? Math.max(m, a.top - h - 6) : Math.min(a.bottom + 6, innerHeight - h - m) }); };
    place(); addEventListener('scroll', place, true); addEventListener('resize', place);
    return () => { removeEventListener('scroll', place, true); removeEventListener('resize', place); };
  }, [at, sheet]);
  const stage = r.kind === 'note' ? STAGE_NAME[stageOf(r)] : '', tags = ((r.props.tags || []) as string[]).filter(t => t !== '클로드'), body = plainText(r.body).replace(/\n+/g, ' ');
  const day = typeof r.props.date === 'string' && r.props.date ? fmt(r.props.date) : '';
  return createPortal(<div ref={ref} className={'pop glass lpk' + (sheet ? ' as-sheet' : '')} role="dialog" aria-label={`${r.title || '제목 없음'} 미리 보기`} onPointerEnter={onEnter} onPointerLeave={onLeave}
    style={sheet ? undefined : pos ? pos : { left: 0, top: 0, opacity: 0 }}>
    <button type="button" className="lpk-b" onClick={open}>
      <span className="lpk-k">{[kname(r.kind), stage, day].filter(Boolean).join(', ')}</span>
      <b className="lpk-t">{r.title || '제목 없음'}</b>
      {body ? <span className="lpk-x">{cut(body, 180)}</span> : <span className="lpk-x no">본문이 비어 있습니다</span>}
      {tags.length ? <span className="lpk-g">{tags.slice(0, 5).map(t => <i key={t}>{t}</i>)}</span> : null}
      <span className="lpk-o">{at.touch ? '한 번 더 누르거나 여기를 누르면 열립니다' : '누르면 열립니다'}<Ico k="right" /></span>
    </button>
  </div>, document.body);
}

/* ---------- 문맥 ---------- */
// 연결이나 언급이 든 문장. 강조할 낱말은 표시한다
export const CtxText = ({ c }: { c: Ctx }) => <span className="ctx">{c.pre}<mark>{c.hit}</mark>{c.post}</span>;

/* ---------- 나누기 ---------- */
// 고른 글을 새 메모로 나눈다. 새 메모는 원래 메모의 단계, 태그, PARA, 속한 곳을 따르고, 원래 자리에는 [[새 제목]]이 남는다. 실행 취소 한 번으로 둘 다 돌아온다
export function splitNote(rec: Rec, v: string, s: number, e: number, want: string): { title: string; body: string } | null {
  const t0 = want.replace(/[\[\]\n]/g, ' ').replace(/\s+/g, ' ').trim(); if (!t0 || s >= e) return null;
  const title = freeTitle(t0, taken), sp = splitApply(v, s, e, title), p = rec.props;
  batchEdit(() => {
    addRec('note', { title, body: sp.newBody, props: { stage: p.stage ?? null, tags: [...((p.tags || []) as string[])], para: p.para ?? null, paraIn: p.paraIn ?? null, date: today() } }, { undo: false });
    patchRec(rec.id, { body: sp.body });
  });
  showToast(title === t0 ? `선택한 글로 새 메모를 만들었습니다. 제목은 "${cut(title, 30)}"입니다` : `같은 제목이 있어 제목이 "${cut(title, 30)}"인 새 메모를 만들었습니다`, true);
  return { title, body: sp.body };
}
export function SplitDialog({ anchor, sel, onDone, onClose }: { anchor: HTMLElement; sel: string; onDone: (title: string) => void; onClose: () => void }) {
  const inp = useRef<HTMLInputElement>(null);
  const go = () => { const t = inp.current?.value.trim() || ''; if (!t) { inp.current?.focus(); return; } onDone(t); };
  return <Pop anchor={anchor} onClose={onClose} cls="menu colm spl" title="새 메모로 나누기"><div className="cm pe" onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); onClose(); } }}>
    <label className="pe-r"><span>제목</span><input ref={inp} autoFocus className="pin cm-n" type="text" defaultValue={splitTitle(sel)} placeholder="새 메모 제목" aria-label="새 메모 제목" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') go(); }} /></label>
    <p className="note-ex spl-x">선택한 글 {[...sel.trim()].length.toLocaleString('ko-KR')}자가 새 메모가 되고, 이 자리에는 새 메모로 가는 연결이 남습니다. 단계, 태그, PARA는 이 메모를 따릅니다.</p>
    <div className="pe-b"><button type="button" className="btn sm" onClick={onClose}>취소</button><button type="button" className="btn p sm" onClick={go}>나누기</button></div></div></Pop>;
}

/* ---------- 합치기 ---------- */
// src를 dst에 합친다: 본문과 태그를 더하고, src를 가리키던 연결과 관계를 dst로 바꾸고, src를 지운다. 실행 취소 한 번으로 모두 돌아온다
export function mergeNotes(srcId: string, dstId: string): boolean {
  const src = S.recs.get(srcId), dst = S.recs.get(dstId); if (!src || !dst || src.deleted || dst.deleted || src.id === dst.id) return false;
  const m = mergePlan(allRecs(), S.kinds, src, dst);
  batchEdit(() => { patchRec(dst.id, { body: m.dst.body, props: m.dst.props }); for (const f of m.fix) patchRec(f.id, { ...(f.body != null ? { body: f.body } : {}), ...(f.props ? { props: f.props } : {}) }); delRec(src.id, { undo: false }); });
  showToast(m.fix.length ? `${dst.title}에 합쳤습니다. 합친 메모에 연결된 기록 ${m.fix.length}건의 연결도 함께 바꿨습니다` : `${dst.title}에 합쳤습니다`, true);
  return true;
}
// 합칠 메모 후보: 임시가 아닌 메모가 먼저, 최근에 고친 순
export const mergeTargets = (rec: Rec): Rec[] => recsOf('note').filter(r => r.id !== rec.id && r.title).sort((a, b) => Number(stageOf(a) === '임시') - Number(stageOf(b) === '임시') || b.updatedAt - a.updatedAt).slice(0, 200);
export function MergeButton({ rec, before, after }: { rec: Rec; before: () => void; after: (dstId: string) => void }) {
  const others = mergeTargets(rec);
  if (rec.kind !== 'note' || !others.length) return null;
  return <Select cls="btn mv" value="" hint="다른 메모에 합치기" label="다른 메모에 합치기" options={others.map(r => [r.id, cut(r.title, 28)] as [string, string])} onChange={id => { if (!id) return; before(); if (mergeNotes(rec.id, id)) after(id); }} />;
}
