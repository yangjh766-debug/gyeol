// 본문 편집기. 쓰는 동안은 브라우저의 글 입력 칸(textarea)을 그대로 쓰고, 칸을 벗어나면 같은 글을 서식이 입혀진 모습으로 보여 준다.
// 저장되는 것은 언제나 입력 칸의 글자 그대로(마크다운)다. 서식 계산은 md.ts에 있다.
// 한글 입력을 지키는 규칙:
// 1. 글자를 받는 것은 브라우저의 입력 칸이다. 조합 중에는 칸의 값을 건드리지 않는다. 조합 중에 서식 버튼이나 단축키를 누르면 글자를 먼저 확정시키고 그 뒤에 고친다.
// 2. 알아서 고치는 일(목록 이어 쓰기, "[] "를 체크 기호로)은 줄바꿈이나 빈칸이 들어간 바로 뒤에만 한다. 둘 다 글자 조합이 끝난 자리다.
//    Enter를 누르는 순간(keydown)에 가로채지 않는 것도 그래서다. 한글은 마지막 글자가 조합 중일 때 Enter를 치는 것이 보통이라, 가로채면 목록이 이어지지 않거나 글자가 겹친다.
// 3. 칸의 값을 바깥에서 바꾸는 것은 칸에 초점이 없을 때뿐이다(체크를 눌렀을 때, 다른 기기나 클로드가 본문을 고쳤을 때).
// 4. [[ 자동 완성(LinkViews.tsx의 목록): 목록은 칸의 글을 읽기만 하고, 조합 중에도 좁혀지되 칸을 고치지 않는다. 고른 제목을 넣는 일은 조합이 끝난 뒤에 한다.
//    한글은 Enter를 조합 중에 치면 크롬은 keydown이 두 번(조합 중, 조합 끝) 오고 사파리는 조합이 끝난 뒤 229로 한 번 온다. 조합 중인 것은 넘기고 끝난 뒤의 것에서 고른다.
import { CSSProperties, ReactNode, RefObject, useEffect, useMemo, useRef, useState } from 'react';
import { completeLink, linkQueryAt } from './linkops';
import { acItems, AcItem, LinkSuggest, makeLinkedNote, splitNote, SplitDialog, usePeek } from './LinkViews';
import { flushSync } from 'react-dom';
import { Rec } from './model';
import { afterNewline, afterSpace, Block, Edit, formatAt, indentLines, Inline, insertRule, lineInfo, parseBlocks, setBlock, toggleBold, toggleCheck, wrapLink } from './md';
import { patchRec, showToast } from './store';
import { Ck, Ico, isComposing } from './ui';

type Cmd = 'h1' | 'h2' | 'ul' | 'ol' | 'check' | 'quote' | 'bold' | 'rule' | 'link' | 'in' | 'out' | 'split';
const MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || '');
// 사파리와 아이폰, 아이패드의 모든 브라우저(WebKit). 이 엔진은 입력이 처리되는 도중에 칸을 또 고치면 다시 실행(⇧⌘Z)에서 글이 어긋난다.
// 그래서 알아서 고치는 일을 입력이 끝난 바로 다음 차례로 미룬다. 그 사이에 글이나 커서가 달라졌으면 하지 않는다(쓰고 있는 글자를 건드리지 않으려고)
const WEBKIT = typeof navigator !== 'undefined' && /AppleWebKit/.test(navigator.userAgent) && !/Chrome|Chromium|Edg\//.test(navigator.userAgent);
// [명령, 이름, 단축키 안내, 묶음의 첫 버튼인지]
const TOOLS: [Cmd, string, string, boolean][] = [
  ['h1', '큰 제목', '줄 맨 앞에 #과 공백', false], ['h2', '작은 제목', '줄 맨 앞에 ##과 공백', false],
  ['ul', '글머리 목록', '줄 맨 앞에 -와 공백', true], ['ol', '번호 목록', '줄 맨 앞에 1.과 공백', false], ['check', '체크 목록', '줄 맨 앞에 []와 공백', false],
  ['out', '내어쓰기', 'Shift+Tab', true], ['in', '들여쓰기', 'Tab', false],
  ['bold', '굵게', MAC ? '⌘B' : 'Ctrl+B', true], ['quote', '인용', '줄 맨 앞에 >와 공백', false], ['rule', '구분선', '', false], ['link', '다른 기록과 연결', '[[제목]]', false],
  ['split', '새 메모로 나누기', '글 선택 후', true],
];
const glyph = (c: Cmd): ReactNode => c === 'h1' ? <span className="t1">제목</span> : c === 'h2' ? <span className="t2">제목</span> : c === 'bold' ? <span className="bd">가</span> : c === 'split' ? <><Ico k="f-split" /><span className="fbt">나누기</span></> : <Ico k={c === 'link' ? 'clip' : 'f-' + c} />;

// 서식이 입혀진 화면에서 누른 자리가 원문의 몇 번째 글자인지. 찾지 못하면 그 줄의 끝, 그것도 없으면 본문의 끝
function offsetAt(root: HTMLElement, x: number, y: number, end: number): number {
  const d = document as any;
  let node: Node | null = null, off = 0;
  try {
    if (d.caretPositionFromPoint) { const p = d.caretPositionFromPoint(x, y); if (p) { node = p.offsetNode; off = p.offset; } }
    else if (d.caretRangeFromPoint) { const r = d.caretRangeFromPoint(x, y); if (r) { node = r.startContainer; off = r.startOffset; } }
  } catch { /* 자리를 못 찾으면 아래에서 줄 끝으로 */ }
  if (node && root.contains(node)) {
    const el = node.nodeType === 3 ? node.parentElement : node as HTMLElement, leaf = el?.closest<HTMLElement>('[data-o]');
    if (leaf && node.nodeType === 3) return Number(leaf.dataset.o) + Math.min(off, node.textContent?.length ?? 0);
    const line = el?.closest<HTMLElement>('[data-e]');
    if (line && line !== root) return Number(line.dataset.e);
  }
  let hit: HTMLElement | null = null;
  for (const b of Array.from(root.children) as HTMLElement[]) if (b.dataset.e != null && b.getBoundingClientRect().top <= y) hit = b;
  return hit ? Number(hit.dataset.e) : end;
}

export function Editor({ rec, taRef, placeholder, linked, onInput, onLeave, onLink }: {
  rec: Rec; taRef: RefObject<HTMLTextAreaElement | null>; placeholder: string; linked: Rec[];
  onInput: () => void; onLeave: () => void; onLink: (r: Rec) => void;
}) {
  const [editing, setEditing] = useState(false), [at, setAt] = useState<{ t: string; bold: boolean; sel: boolean }>({ t: 'p', bold: false, sel: false });
  // 자동 완성: ac는 쓰는 중인 [[의 자리와 글, act는 고른 줄(-1이면 고른 것 없음), shut은 Esc로 닫은 [[의 자리(그 자리에서는 다시 띄우지 않는다), late는 조합 중에 친 Enter로 고를 줄
  const [ac, setAc0] = useState<{ from: number; q: string } | null>(null), [act, setAct] = useState<number | null>(null), acRef = useRef(ac), shut = useRef(-1), late = useRef<{ i: number; t: number } | null>(null);
  const setAc = (x: { from: number; q: string } | null) => { acRef.current = x; setAc0(x); };
  const [split, setSplit] = useState<{ s: number; e: number; v: string } | null>(null), splitBtn = useRef<HTMLButtonElement | null>(null);
  const peek = usePeek(r => onLink(r));
  // composing: 글자 조합 중, pending: 조합이 끝나면 할 일, applying: 편집기가 칸을 고치는 중, hold: 조합을 확정시키려고 초점을 잠깐 뺐다 추가 중,
  // dirty: 아직 저장되지 않은 입력이 있음, down: 누르고 있는 중, leaving: 손을 떼면 보기 화면으로 바꿀 것
  const composing = useRef(false), pending = useRef<{ fn: () => void; t: number } | null>(null), applying = useRef(false), hold = useRef(false);
  const dirty = useRef(false), down = useRef(false), leaving = useRef(false), lateBreak = useRef(0);
  // 서식이 입혀진 모습은 쓰지 않는 동안에만 만든다(쓰는 동안에는 0.5초마다 저장되어 본문이 바뀐다)
  const blocks = useMemo(() => { if (editing) return []; const bs = parseBlocks(rec.body); while (bs.length && bs[bs.length - 1].t === 'gap') bs.pop(); return bs; }, [rec.body, editing]);
  const byTitle = useMemo(() => new Map(linked.map(r => [r.title, r])), [linked]);
  const view = !editing && blocks.length > 0;

  // 본문 높이를 글에 맞춘다. 높이를 다시 재는 동안 창의 스크롤이 튀지 않게 제자리로 돌려놓는다
  const grow = () => { const t = taRef.current; if (!t || t.hidden) return; const sc = t.closest('.sheet'), top = sc?.scrollTop; t.style.height = 'auto'; t.style.height = t.scrollHeight + 2 + 'px'; if (sc && top != null) sc.scrollTop = top; };
  // 한글을 조합하는 동안에는 조합 중인 글자가 선택 범위로 잡히는 브라우저가 있다(맥 앱의 웹킷). 그것을 선택으로 보면 글자를 칠 때마다 나누기 버튼이 켜졌다 꺼졌다 한다(2026-12-05, 사용자 지적)
  const track = () => { const t = taRef.current; if (!t) return; const f = { ...formatAt(t.value, t.selectionStart), sel: !composing.current && t.selectionEnd > t.selectionStart }; setAt(a => a.t === f.t && a.bold === f.bold && a.sel === f.sel ? a : f); refreshAc(); };
  // 커서 앞에 닫지 않은 [[가 있으면 목록을 띄운다. 글을 고른 동안과 칸에 초점이 없을 때는 닫는다
  const refreshAc = () => {
    const t = taRef.current, cur = acRef.current;
    const q = t && document.activeElement === t && t.selectionStart === t.selectionEnd ? linkQueryAt(t.value, t.selectionStart) : null;
    if (!q) { shut.current = -1; if (cur) setAc(null); return; }
    if (q.from === shut.current) { if (cur) setAc(null); return; }
    if (!cur || cur.from !== q.from || cur.q !== q.q) { setAc(q); if (!cur || cur.q !== q.q) setAct(null); }
  };
  const items: AcItem[] = useMemo(() => ac ? acItems(ac.q, rec.kind, rec.id) : [], [ac?.q, ac?.from, rec.id]);
  // 처음에는 찾은 제목의 첫 줄을 고른 상태로 두고, 찾은 것이 없으면 아무것도 고르지 않는다(Enter는 적은 글 그대로 닫는다)
  const actOn = act == null ? (items[0]?.e ? 0 : -1) : Math.min(act, items.length - 1);
  // 고른 줄을 [[제목]]으로 넣는다. 고른 것이 없으면 적은 글 그대로 닫는다(없는 제목은 연결 안 된 링크로 남는다). nl: 조합 중에 친 Enter가 넣은 줄바꿈을 함께 지운다
  const pick = (i: number, nl = false) => {
    const t = taRef.current; if (!t) return; const v = t.value, c = t.selectionStart;
    const q = nl && v[c - 1] === '\n' ? linkQueryAt(v, c - 1) : linkQueryAt(v, c); if (!q) { setAc(null); return; }
    const list = acItems(q.q, rec.kind, rec.id), x = i >= 0 ? list[Math.min(i, list.length - 1)] : undefined, title = x?.e ? x.e.title : (x?.create || q.q).trim();
    if (!title) { setAc(null); shut.current = q.from; return; }
    apply(completeLink(v, q.from, c, title)); setAc(null); shut.current = -1;
    if (x?.create) makeLinkedNote(title);
    track();
  };
  useEffect(() => { grow(); }, [view]);
  useEffect(() => { const f = () => grow(); window.addEventListener('resize', f); return () => window.removeEventListener('resize', f); }, []);
  // 칸에 초점이 없고 저장할 입력도 없을 때만 바깥에서 바뀐 본문을 칸에 옮긴다(체크를 눌렀을 때, 동기화로 본문이 바뀌었을 때)
  useEffect(() => {
    const t = taRef.current; if (!t) return;
    if (t.value === rec.body) { dirty.current = false; return; }
    if (!editing && !dirty.current && document.activeElement !== t) { t.value = rec.body; grow(); }
  }, [rec.body, editing]);
  // 칸을 벗어나며 다른 곳을 누르는 중이면, 손을 뗀 뒤에 보기 화면으로 바꾼다(누르는 사이에 화면이 밀려 누른 버튼이 빗나가지 않게)
  useEffect(() => {
    const finish = () => { if (document.activeElement !== taRef.current) setEditing(false); };
    const dn = () => { down.current = true; }, up = () => { down.current = false; if (leaving.current) { leaving.current = false; setTimeout(finish, 0); } };
    document.addEventListener('pointerdown', dn, true); document.addEventListener('pointerup', up, true); document.addEventListener('pointercancel', up, true);
    return () => { document.removeEventListener('pointerdown', dn, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true); };
  }, []);

  // 고칠 자리를 칸에 적용한다. 브라우저의 글 넣기 명령을 써서 실행 취소(⌘Z)가 그대로 이어지게 하고, 안 되면 값을 직접 바꾼다
  const apply = (ed: Edit | null) => {
    const t = taRef.current; if (!ed || !t || composing.current) return;
    const want = t.value.slice(0, ed.from) + ed.text + t.value.slice(ed.to);
    if (want !== t.value) {
      applying.current = true;
      try {
        t.setSelectionRange(ed.from, ed.to);
        let ok = false; try { ok = document.execCommand(ed.text ? 'insertText' : 'delete', false, ed.text); } catch { /* 아래에서 직접 바꾼다 */ }
        if (!ok || t.value !== want) { t.value = want; t.dispatchEvent(new Event('input', { bubbles: true })); }
      } finally { applying.current = false; }
    }
    t.setSelectionRange(ed.sel[0], ed.sel[1]);
  };
  // 조합 중이면 초점을 잠깐 뺐다 넣어 글자를 확정시키고, 조합이 끝난 뒤에 한다
  const run = (fn: () => void) => {
    const t = taRef.current; if (!t) return;
    if (!composing.current) { fn(); return; }
    pending.current = { fn, t: Date.now() }; hold.current = true;
    try { t.blur(); t.focus({ preventScroll: true }); } finally { hold.current = false; }
  };
  const compEnd = () => {
    composing.current = false;
    const p = pending.current, br = Date.now() - lateBreak.current < 400; pending.current = null; lateBreak.current = 0;
    if (late.current && Date.now() - late.current.t < 1500) { const l = late.current; setTimeout(() => { if (late.current === l && !composing.current) { late.current = null; pick(l.i, true); } }, 40); return; } // 조합 중에 친 Enter로 고른 줄: 조합이 끝난 다음 Enter가 오지 않으면 여기서 넣는다
    if (p && Date.now() - p.t < 1500) setTimeout(() => { if (!composing.current) p.fn(); }, 0);
    // 줄바꿈이 조합이 끝나기 전에 먼저 들어온 브라우저: 조합이 끝난 뒤에 목록을 잇는다
    else if (br) setTimeout(() => { const t = taRef.current; if (t && !composing.current && t.selectionStart === t.selectionEnd) apply(afterNewline(t.value, t.selectionStart)); }, 0);
  };

  const startEdit = (pos: number | null) => {
    const t = taRef.current; if (!t) return;
    flushSync(() => setEditing(true));
    grow(); t.focus({ preventScroll: pos != null });
    const p = pos ?? t.value.length; t.setSelectionRange(p, p);
    track();
  };
  const leave = () => { if (hold.current) return; setAc(null); onLeave(); if (down.current) leaving.current = true; else setEditing(false); };
  const input = (e: React.FormEvent<HTMLTextAreaElement>) => {
    dirty.current = true;
    const t = e.currentTarget, ne = e.nativeEvent as InputEvent, ty = ne.inputType, br = ty === 'insertLineBreak' || ty === 'insertParagraph';
    if (composing.current || ne.isComposing) { if (br) lateBreak.current = Date.now(); }
    else if (br && late.current && Date.now() - late.current.t < 1500 && !applying.current) { const l = late.current; late.current = null; pick(l.i, true); grow(); onInput(); return; } // 조합 중의 Enter가 줄바꿈까지 넣은 브라우저
    else if (!applying.current && t.selectionStart === t.selectionEnd) {
      const v = t.value, c = t.selectionStart, ed = br ? afterNewline(v, c) : ty === 'insertText' && ne.data === ' ' ? afterSpace(v, c) : null;
      if (ed && WEBKIT) setTimeout(() => { if (t.value === v && t.selectionStart === c && t.selectionEnd === c && document.activeElement === t) apply(ed); }, 0);
      else apply(ed);
    }
    grow(); track(); onInput();
  };
  const cmd = (c: Cmd, t: HTMLTextAreaElement) => { const v = t.value, s = t.selectionStart, e = t.selectionEnd;
    if (c === 'split') { if (s < e && v.slice(s, e).trim()) setSplit({ s, e, v }); else showToast('나눌 글을 먼저 선택하세요'); return; }
    apply(c === 'bold' ? toggleBold(v, s, e) : c === 'rule' ? insertRule(v, s) : c === 'link' ? wrapLink(v, s, e) : c === 'in' ? indentLines(v, s, e, 1) : c === 'out' ? indentLines(v, s, e, -1) : setBlock(v, s, e, c)); track(); };
  const keydown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    const t = e.currentTarget, ne = e.nativeEvent, plain = !e.metaKey && !e.ctrlKey && !e.altKey;
    // 자동 완성 목록이 떠 있을 때: 위아래로 고르고, Enter나 Tab으로 넣고, Esc로 닫는다
    if (acRef.current && plain) {
      const k = e.key, n = items.length;
      if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); shut.current = acRef.current.from; setAc(null); return; }
      if ((k === 'ArrowDown' || k === 'ArrowUp') && !isComposing(e) && n) { e.preventDefault(); setAct(Math.max(0, Math.min(n - 1, (actOn < 0 ? (k === 'ArrowDown' ? -1 : n) : actOn) + (k === 'ArrowDown' ? 1 : -1)))); return; }
      if ((k === 'Enter' || k === 'Tab' || ne.code === 'Enter' || ne.code === 'Tab') && !e.shiftKey) {
        if (!acRef.current.q.trim() && actOn < 0) { setAc(null); return; } // 적은 글도 고른 줄도 없으면 평소의 Enter
        if (composing.current || ne.isComposing) { late.current = { i: actOn, t: Date.now() }; return; } // 조합 중: 글자가 확정된 뒤에 고른다
        e.preventDefault(); late.current = null; const i = actOn;
        if (isComposing(e)) setTimeout(() => pick(i), 0); else pick(i);
        return;
      }
    }
    const tab = plain && (e.key === 'Tab' || ne.code === 'Tab'), b = (MAC ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey && (e.key.toLowerCase() === 'b' || ne.code === 'KeyB');
    if (!tab && !b) return;
    // Tab은 목록 줄에서만 들여쓰기로 받는다. 다른 줄에서는 평소처럼 다음 칸으로 넘어간다
    if (tab) { const v = t.value, s = t.selectionStart, ls = v.lastIndexOf('\n', s - 1) + 1, le = v.indexOf('\n', s), ty = lineInfo(v.slice(ls, le < 0 ? v.length : le)).t; if (ty !== 'ul' && ty !== 'ol' && ty !== 'check') return; }
    e.preventDefault();
    const c: Cmd = b ? 'bold' : e.shiftKey ? 'out' : 'in', fn = () => cmd(c, t);
    // 사파리는 조합이 끝난 직후의 키를 조합 중인 것처럼(keyCode 229) 알려 준다. 그때는 한 박자 늦춰서 한다
    if (isComposing(e) && !composing.current) setTimeout(() => { if (!composing.current) fn(); }, 0); else run(fn);
  };
  const press = (c: Cmd, el?: HTMLButtonElement) => {
    const t = taRef.current; if (!t) return; if (el) splitBtn.current = el;
    if (document.activeElement !== t) { flushSync(() => setEditing(true)); grow(); t.focus({ preventScroll: true }); }
    run(() => cmd(c, t));
  };
  const check = (line: number) => { const body = toggleCheck(rec.body, line); if (body !== rec.body) patchRec(rec.id, { body }); };
  const viewClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    const sel = window.getSelection(); if (sel && !sel.isCollapsed && e.currentTarget.contains(sel.anchorNode)) return; // 글을 끌어서 고른 것이면 그대로 둔다
    startEdit(offsetAt(e.currentTarget, e.clientX, e.clientY, rec.body.length));
  };

  const inl = (xs: Inline[]): ReactNode => xs.map((x, i) => {
    if (x.t === 'bold') return <b key={i}>{inl(x.kids)}</b>;
    if (x.t === 'text') return <span key={i} data-o={x.o}>{x.s}</span>;
    const r = byTitle.get(x.s.trim());
    return r ? <button key={i} type="button" className="mlk" aria-label={`${x.s}, 연결된 기록`} {...peek.bind(r)}>{x.s}</button> : <span key={i} className="mlk no" data-o={x.o} title="아직 없는 기록입니다">{x.s}</span>;
  });
  const block = (b: Block): ReactNode => {
    if (b.t === 'gap') return <div key={b.line} data-e={b.e} className="mgap" />;
    if (b.t === 'hr') return <div key={b.line} data-e={b.e} className="mhr" role="separator" />;
    if (b.t === 'h1' || b.t === 'h2' || b.t === 'h3') return <div key={b.line} data-e={b.e} className={'mh ' + b.t} role="heading" aria-level={b.t === 'h1' ? 2 : b.t === 'h2' ? 3 : 4}>{inl(b.inl)}</div>;
    if (b.t === 'quote') return <div key={b.line} data-e={b.e} className="mq">{inl(b.inl)}</div>;
    if (b.t === 'p') return <div key={b.line} data-e={b.e} className="mp">{inl(b.inl)}</div>;
    return <div key={b.line} data-e={b.e} className={'mli ' + b.t + (b.on ? ' on' : '')} style={{ '--d': b.depth } as CSSProperties}>
      {b.t === 'check' ? <Ck on={b.on} label={b.on ? '체크 해제' : '체크'} onToggle={() => check(b.line)} /> : <span className="mk" aria-hidden="true">{b.t === 'ol' ? b.n + '.' : ''}</span>}
      <span className="mt">{inl(b.inl)}</span></div>;
  };

  return <div className="ed" {...(editing ? { 'data-on': '' } : {})}>
    <div className="fmt" role="toolbar" aria-label="서식" aria-hidden={!editing} onMouseDown={e => e.preventDefault()}>
      {TOOLS.filter(x => x[0] !== 'split' || rec.kind === 'note').map(([c, name, hint, first]) => <button key={c} type="button" tabIndex={-1} className={'fb' + (first ? ' g' : '') + (c === 'split' ? ' sp' : '')} aria-label={name} title={hint ? `${name} (${hint})` : name}
        {...(c === 'split' ? { 'aria-disabled': !at.sel } : { 'aria-pressed': c === 'bold' ? at.bold : c === at.t })} onClick={e => press(c, e.currentTarget)}>{glyph(c)}</button>)}
    </div>
    {view ? <div className="sbody mdv" tabIndex={0} role="group" aria-label="본문. 누르거나 Enter를 누르면 편집할 수 있습니다" onClick={viewClick}
      onKeyDown={e => { if (e.target === e.currentTarget && !isComposing(e) && e.key === 'Enter') { e.preventDefault(); startEdit(null); } }}>{blocks.map(block)}</div> : null}
    <textarea ref={taRef} className="sbody" hidden={view} defaultValue={rec.body} placeholder={placeholder} aria-label="본문"
      onInput={input} onKeyDown={keydown} onKeyUp={track} onClick={track} onSelect={track} onFocus={() => { setEditing(true); track(); }} onBlur={leave}
      onCompositionStart={() => { composing.current = true; }} onCompositionEnd={compEnd} />
    {ac && taRef.current ? <LinkSuggest ta={taRef.current} from={ac.from} items={items} act={actOn} setAct={setAct} pick={i => pick(i)} /> : null}
    {split && splitBtn.current ? <SplitDialog anchor={splitBtn.current} sel={split.v.slice(split.s, split.e)} onClose={() => setSplit(null)} onDone={title => {
      const sp = split, t = taRef.current; setSplit(null); const done = splitNote(rec, sp.v, sp.s, sp.e, title);
      if (done && t) { t.value = done.body; dirty.current = false; grow(); }
    }} /> : null}
    {peek.node}
  </div>;
}
