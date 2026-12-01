// 본문의 마크다운. 저장은 글자 그대로 두고(rec.body), 보여 줄 때와 쓸 때 필요한 만큼만 해석한다.
// 아는 서식: 제목(#, ##), 글머리 목록(-), 번호 목록(1.), 체크 목록(- [ ]), 인용(>), 구분선(---), 굵게(**), 연결([[제목]]).
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 편집기(Editor.tsx)는 여기서 받은 "고칠 자리"만 입력 칸에 적용한다.

export type BlockType = 'h1' | 'h2' | 'h3' | 'ul' | 'ol' | 'check' | 'quote' | 'hr' | 'p' | 'gap';
// o는 그 글자가 본문에서 시작하는 자리. 서식이 입혀진 화면을 눌렀을 때 입력 칸의 같은 자리로 커서를 옮기는 데 쓴다
export type Inline = { t: 'text' | 'link'; s: string; o: number } | { t: 'bold'; kids: Inline[] };
export interface Block { t: BlockType; line: number; o: number; e: number; depth: number; n: number; on: boolean; inl: Inline[] }
export interface LineInfo { t: BlockType; pre: number; indent: string; bullet: string; num: number; delim: string; on: boolean }
// 입력 칸에서 고칠 자리: from부터 to 앞까지를 text로 바꾸고, 커서(고른 범위)를 sel에 둔다
export interface Edit { from: number; to: number; text: string; sel: [number, number] }

const HR = /^ {0,3}(?:-{3,}|\*{3,}|_{3,})[ \t]*$/;
const HEAD = /^(#{1,6})[ \t]+/;
const CHECK = /^([ \t]*)([-*+])[ \t]+\[([ xX])\](?:[ \t]+|$)/;
const UL = /^([ \t]*)([-*+])[ \t]+/;
// 번호는 세 자리까지, 그리고 "11. 30. 맑음"처럼 날짜를 적은 줄은 목록으로 보지 않는다
const OL = /^([ \t]*)(\d{1,3})([.)])(?![ \t]*\d+[.)])[ \t]+/;
const QUOTE = /^ {0,3}>[ \t]?/;
const BOLD = /\*\*(\S(?:[^\n]*?\S)?)\*\*/g, LINK = /\[\[([^\]\n]+)\]\]/g;

const isList = (t: BlockType) => t === 'ul' || t === 'ol' || t === 'check';
const width = (indent: string) => { let n = 0; for (const c of indent) n += c === '\t' ? 4 : 1; return n; };
const lineStart = (v: string, i: number) => v.lastIndexOf('\n', i - 1) + 1;
const lineEnd = (v: string, i: number) => { const j = v.indexOf('\n', i); return j < 0 ? v.length : j; };

// 한 줄의 서식. pre는 줄 맨 앞 기호의 길이(들여쓰기 포함)
export function lineInfo(s: string): LineInfo {
  const base = { pre: 0, indent: '', bullet: '-', num: 0, delim: '.', on: false };
  if (!s.trim()) return { ...base, t: 'gap' };
  if (HR.test(s)) return { ...base, t: 'hr', pre: s.length };
  let m: RegExpExecArray | null;
  if ((m = HEAD.exec(s))) return { ...base, t: m[1].length === 1 ? 'h1' : m[1].length === 2 ? 'h2' : 'h3', pre: m[0].length };
  if ((m = CHECK.exec(s))) return { ...base, t: 'check', pre: m[0].length, indent: m[1], bullet: m[2], on: m[3] !== ' ' };
  if ((m = UL.exec(s))) return { ...base, t: 'ul', pre: m[0].length, indent: m[1], bullet: m[2] };
  if ((m = OL.exec(s))) return { ...base, t: 'ol', pre: m[0].length, indent: m[1], num: Number(m[2]), delim: m[3] };
  if ((m = QUOTE.exec(s))) return { ...base, t: 'quote', pre: m[0].length };
  return { ...base, t: 'p' };
}

// 줄 안의 굵게와 연결
export function parseInline(s: string, base = 0, bold = true): Inline[] {
  const out: Inline[] = [], re = new RegExp((bold ? BOLD.source + '|' : '(?!)()|') + LINK.source, 'g');
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: 'text', s: s.slice(last, m.index), o: base + last });
    if (m[1] != null) out.push({ t: 'bold', kids: parseInline(m[1], base + m.index + 2, false) });
    else out.push({ t: 'link', s: m[2], o: base + m.index + 2 });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: 'text', s: s.slice(last), o: base + last });
  return out;
}

// 본문을 줄 단위의 조각으로 나눈다. 줄바꿈은 적은 그대로 줄바꿈이고, 목록의 깊이는 들여쓰기가 앞 항목보다 깊어질 때마다 한 단계씩 는다
export function parseBlocks(body: string): Block[] {
  const out: Block[] = [], stack: number[] = [];
  let off = 0;
  body.split('\n').forEach((s, line) => {
    const li = lineInfo(s);
    let depth = 0;
    if (isList(li.t)) {
      const w = width(li.indent);
      while (stack.length && w < stack[stack.length - 1]) stack.pop();
      if (!stack.length || w > stack[stack.length - 1]) stack.push(w);
      depth = Math.min(stack.length - 1, 5);
    } else if (li.t !== 'gap') stack.length = 0;
    const plain = li.t === 'gap' || li.t === 'hr';
    out.push({ t: li.t, line, o: off + (plain ? 0 : li.pre), e: off + s.length, depth, n: li.num, on: li.on, inl: plain ? [] : parseInline(s.slice(li.pre), off + li.pre) });
    off += s.length + 1;
  });
  return out;
}

// 요약에 쓰는 글: 기호를 걷어 낸 글자만 남긴다(리스트 보기, 사진 일기, 오늘의 일기 카드). 줄은 그대로 나눠 둔다
export function plainText(body: string): string {
  const out: string[] = [];
  for (const s of (body || '').split('\n')) {
    const li = lineInfo(s);
    if (li.t === 'gap' || li.t === 'hr') continue;
    const t = s.slice(li.pre).replace(BOLD, '$1').replace(LINK, '$1').trim();
    if (t) out.push(li.t === 'ol' ? `${li.num}${li.delim} ${t}` : t);
  }
  return out.join('\n');
}

// 체크 목록의 한 줄을 켜고 끈다(line은 0부터 센 줄 번호)
export function toggleCheck(body: string, line: number): string {
  const ls = body.split('\n');
  if (ls[line] == null) return body;
  ls[line] = ls[line].replace(/^([ \t]*[-*+][ \t]+\[)([ xX])(\])/, (_, a, c, b) => a + (c === ' ' ? 'x' : ' ') + b);
  return ls.join('\n');
}

// 커서가 있는 줄의 서식과, 커서가 굵게 안에 있는지(서식 버튼의 눌린 표시)
export function formatAt(v: string, caret: number): { t: BlockType; bold: boolean } {
  const ls = lineStart(v, caret);
  return { t: lineInfo(v.slice(ls, lineEnd(v, caret))).t, bold: (v.slice(ls, caret).split('**').length - 1) % 2 === 1 };
}

// 같은 깊이의 바로 앞 번호 다음 수. 앞이 번호 목록이 아니면 1
function nextNum(above: string, indent: string): number {
  if (!above) return 1;
  const w = width(indent), ls = above.replace(/\n$/, '').split('\n');
  for (let i = ls.length - 1; i >= 0; i--) {
    const li = lineInfo(ls[i]);
    if (!isList(li.t)) return 1;
    const lw = width(li.indent);
    if (lw > w) continue;
    return lw === w && li.t === 'ol' ? li.num + 1 : 1;
  }
  return 1;
}

// 줄바꿈이 들어간 바로 뒤(caret은 그 줄바꿈 다음 자리): 목록과 인용을 이어 쓰고, 빈 항목이었으면 목록을 끝낸다
export function afterNewline(v: string, caret: number): Edit | null {
  if (v[caret - 1] !== '\n') return null;
  const ps = lineStart(v, caret - 1), prev = v.slice(ps, caret - 1), li = lineInfo(prev);
  if (!isList(li.t) && li.t !== 'quote') return null;
  const le = lineEnd(v, caret);
  if (!prev.slice(li.pre).trim() && !v.slice(caret, le).trim()) {
    // 빈 항목에서 Enter: 들여쓴 항목은 한 단계 내어 쓰고, 맨 앞 항목은 기호를 지워 목록을 끝낸다
    if (li.t !== 'quote' && li.indent) {
      const indent = li.indent.replace(/^(\t| {1,2})/, ''), rest = prev.slice(li.indent.length);
      const text = indent + (li.t === 'ol' ? `${nextNum(v.slice(0, ps), indent)}${li.delim} ` : rest);
      return { from: ps, to: caret, text, sel: [ps + text.length, ps + text.length] };
    }
    return { from: ps, to: caret, text: '', sel: [ps, ps] };
  }
  const pre = li.t === 'quote' ? '> ' : li.indent + (li.t === 'ol' ? `${li.num + 1}${li.delim} ` : li.t === 'check' ? `${li.bullet} [ ] ` : `${li.bullet} `);
  if (li.t !== 'ol') return { from: caret, to: caret, text: pre, sel: [caret + pre.length, caret + pre.length] };
  // 번호 목록 가운데에 끼워 넣었으면 뒤따르는 번호를 하나씩 민다(차례대로 이어지던 번호만)
  const w = width(li.indent), tail: string[] = [];
  let pos = le, expect = li.num + 1, end = le;
  while (pos < v.length) {
    const e = lineEnd(v, pos + 1), s = v.slice(pos + 1, e), x = lineInfo(s);
    if (x.t === 'ol' && width(x.indent) === w && x.num === expect) { tail.push(s.replace(/^([ \t]*)\d+/, `$1${++expect}`)); end = e; }
    else if (isList(x.t) && width(x.indent) > w) tail.push(s);
    else break;
    pos = e;
  }
  if (end === le) return { from: caret, to: caret, text: pre, sel: [caret + pre.length, caret + pre.length] };
  const kept = tail.slice(0, v.slice(le, end).split('\n').length - 1);
  return { from: caret, to: end, text: pre + v.slice(caret, le) + '\n' + kept.join('\n'), sel: [caret + pre.length, caret + pre.length] };
}

// 빈칸이 들어간 바로 뒤: 줄 맨 앞의 "[] "를 체크 목록 기호로 바꾼다("- ", "1. ", "> ", "# "는 적은 그대로가 서식이다)
export function afterSpace(v: string, caret: number): Edit | null {
  if (v[caret - 1] !== ' ') return null;
  const ls = lineStart(v, caret), cur = v.slice(ls, caret), m = /^([ \t]*)(?:[-*+] )?\[ ?\] $/.exec(cur);
  if (!m) return null;
  const text = m[1] + '- [ ] ';
  return text === cur ? null : { from: ls, to: caret, text, sel: [ls + text.length, ls + text.length] };
}

// 고른 줄들을 그 서식으로 바꾼다. 이미 모두 그 서식이면 푼다
export function setBlock(v: string, s: number, e: number, kind: 'h1' | 'h2' | 'ul' | 'ol' | 'check' | 'quote'): Edit {
  const from = lineStart(v, s), to = lineEnd(v, e > s && v[e - 1] === '\n' ? e - 1 : e);
  const lines = v.slice(from, to).split('\n'), infos = lines.map(lineInfo), live = infos.filter(i => i.t !== 'gap');
  const off = live.length > 0 && live.every(i => i.t === kind), out: string[] = [];
  let n = 0, first = 0;
  lines.forEach((ln, i) => {
    const li = infos[i];
    if (li.t === 'gap' && lines.length > 1) { out.push(ln); return; }
    const body = li.t === 'hr' || li.t === 'gap' ? '' : ln.slice(li.pre), indent = isList(li.t) && isList(kind) ? li.indent : '';
    if (kind === 'ol' && !off) n = n ? n + 1 : nextNum(v.slice(0, from) + out.map(x => x + '\n').join(''), indent);
    const pre = off ? '' : kind === 'h1' ? '# ' : kind === 'h2' ? '## ' : kind === 'quote' ? '> ' : indent + (kind === 'ul' ? '- ' : kind === 'check' ? (li.t === 'check' && li.on ? '- [x] ' : '- [ ] ') : `${n}. `);
    if (i === 0) first = pre.length;
    out.push(pre + body);
  });
  const text = out.join('\n');
  if (s !== e) return { from, to, text, sel: [from, from + text.length] };
  const body0 = out[0].length - first, c = from + first + Math.min(body0, Math.max(0, s - from - infos[0].pre));
  return { from, to, text, sel: [c, c] };
}

// 굵게: 고른 글을 감싸거나 푼다. 고른 글이 없으면 기호를 넣고 그 사이에 커서를 둔다(굵게 안의 끝이면 밖으로 나간다)
export function toggleBold(v: string, s: number, e: number): Edit {
  if (s === e) {
    if (v.slice(s - 2, s) === '**' && v.slice(s, s + 2) === '**') return { from: s - 2, to: s + 2, text: '', sel: [s - 2, s - 2] };
    if (v.slice(s, s + 2) === '**' && formatAt(v, s).bold) return { from: s, to: s, text: '', sel: [s + 2, s + 2] };
    return { from: s, to: s, text: '****', sel: [s + 2, s + 2] };
  }
  // 줄마다 따로 감싼다. 줄 맨 앞 기호와 양 끝의 빈칸은 감싸지 않는다
  const segs: [number, number][] = [];
  for (let p = s; p <= e;) {
    const le = Math.min(lineEnd(v, p), e), ls = lineStart(v, p);
    let a = Math.max(p, ls + lineInfo(v.slice(ls, lineEnd(v, p))).pre), b = le;
    while (a < b && /\s/.test(v[a])) a++;
    while (b > a && /\s/.test(v[b - 1])) b--;
    if (a < b) segs.push([a, b]);
    p = le + 1;
  }
  if (!segs.length) return { from: s, to: e, text: v.slice(s, e), sel: [s, e] };
  const inner = ([a, b]: [number, number]) => b - a >= 4 && v.slice(a, a + 2) === '**' && v.slice(b - 2, b) === '**';
  const outer = ([a, b]: [number, number]) => v.slice(a - 2, a) === '**' && v.slice(b, b + 2) === '**';
  const undo = segs.every(x => inner(x) || outer(x));
  const from = undo && !inner(segs[0]) ? segs[0][0] - 2 : segs[0][0], lastSeg = segs[segs.length - 1], to = undo && !inner(lastSeg) ? lastSeg[1] + 2 : lastSeg[1];
  let text = '', pos = from, sa = 0, sb = 0;
  segs.forEach((x, i) => {
    const [a, b] = x, cut = undo ? (inner(x) ? [a, b, a + 2, b - 2] : [a - 2, b + 2, a, b]) : [a, b, a, b];
    text += v.slice(pos, cut[0]);
    if (!undo) text += '**';
    if (i === 0) sa = from + text.length;
    text += v.slice(cut[2], cut[3]);
    if (i === segs.length - 1) sb = from + text.length;
    if (!undo) text += '**';
    pos = cut[1];
  });
  return { from, to, text, sel: [sa, sb] };
}

// 구분선을 넣는다. 앞 줄에 글이 있으면 한 줄을 띄운다(붙여 쓰면 옵시디언이 앞 줄을 제목으로 읽는다)
export function insertRule(v: string, s: number): Edit {
  const ls = lineStart(v, s), le = lineEnd(v, s), empty = !v.slice(ls, le).trim();
  const above = empty ? (ls === 0 ? '' : v.slice(lineStart(v, ls - 1), ls - 1)) : 'x', last = le === v.length;
  const text = (empty ? (above.trim() ? '\n' : '') : '\n\n') + '---' + (last ? '\n' : ''), from = empty ? ls : le, c = from + text.length + (last ? 0 : 1);
  return { from, to: le, text, sel: [c, c] };
}

// 고른 글을 [[ ]]로 감싼다. 고른 글이 없으면 기호만 넣고 그 사이에 커서를 둔다
export function wrapLink(v: string, s: number, e: number): Edit {
  const t = v.slice(s, e);
  if (!t || t.includes('\n')) return { from: s, to: s, text: '[[]]', sel: [s + 2, s + 2] };
  return { from: s, to: e, text: `[[${t}]]`, sel: [s + 2, s + 2 + t.length] };
}

// 들여쓰기와 내어쓰기. 들여쓰기는 탭 하나다. 번호 목록은 옮긴 깊이에 맞춰 번호를 다시 붙인다
export function indentLines(v: string, s: number, e: number, dir: 1 | -1): Edit | null {
  const from = lineStart(v, s), to = lineEnd(v, e > s && v[e - 1] === '\n' ? e - 1 : e), lines = v.slice(from, to).split('\n'), out: string[] = [];
  let d0 = 0;
  lines.forEach((ln, i) => {
    let r = dir > 0 ? (ln.trim() ? '\t' + ln : ln) : ln.replace(/^(\t| {1,2})/, '');
    const li = lineInfo(r);
    if (r !== ln && li.t === 'ol') r = r.replace(/^([ \t]*)\d+/, `$1${nextNum(v.slice(0, from) + out.map(x => x + '\n').join(''), li.indent)}`);
    if (i === 0) d0 = r.length - ln.length;
    out.push(r);
  });
  const text = out.join('\n');
  if (text === v.slice(from, to)) return null;
  const a = Math.max(from, s + d0);
  return { from, to, text, sel: s === e ? [a, a] : [from, from + text.length] };
}
