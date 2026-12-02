// 폴더의 문서 읽기(2026-12-01, 사용자 요청): 이 맥의 폴더에 있는 문서를 「파일」 기록으로 넣을 때, 다리(도구/클로드다리.mjs)가 쓰는 계산.
// 다리(node)가 바로 불러 쓰므로 다른 파일을 불러오지 않는다(zip 풀기는 다리가 zip.ts로 해서 넘긴다). 설정 값의 검사(cleanRootText)는 prefs.ts도 함께 쓴다. 시험은 docs.test.ts.
// 지키는 것: 읽을 수 있는 곳은 설정에 넣은 폴더 아래뿐이다. 홈 폴더 밖, 홈 폴더 자체, ~/Library, 점으로 시작하는 폴더와 파일, node_modules는 읽지 않는다(rootProblem, segOk, relOk).
// 실제 경로(realpath)가 그 폴더 아래인지는 다리가 확인한다(under). 확장자는 허용 목록(DOC_EXTS)만, 크기와 개수에 한도를 둔다. 원본 파일은 고치거나 지우지 않는다.

/* ---------- 한도 ---------- */
export const ROOT_MAX = 5;                 // 설정에 넣을 수 있는 폴더 수
export const FILES_MAX = 5000;             // 폴더 하나에서 훑는 문서 수
export const DEPTH_MAX = 12;               // 하위 폴더를 따라 내려가는 깊이
export const TEXT_FILE_MAX = 4 * 1024 * 1024;   // 글자 파일(md, txt, html)을 읽는 크기 한도
export const ZIP_FILE_MAX = 30 * 1024 * 1024;   // 묶음 파일(docx, pptx, xlsx, hwpx)을 읽는 크기 한도
export const ZIP_PART_MAX = 20 * 1024 * 1024;   // 묶음 안의 파일 하나를 푼 크기 한도
export const TEXT_CAP = 120000;            // 문서 하나에서 서버로 넘기는 글자 수(규칙으로 연결과 이름을 찾는 범위)
export const BATCH_MAX = 25;               // 한 번에 글자를 읽는 문서 수
export const BATCH_CHARS = 1500000;        // 한 번에 넘기는 글자 수의 합

/* ---------- 확장자 ---------- */
// 형식 이름(파일 종류의 형식 속성 값). pdf와 hwp는 이름과 폴더만 넣고 글자는 읽지 않는다(NAME_ONLY)
export const DOC_EXTS: Record<string, string> = { md: '마크다운', markdown: '마크다운', txt: '텍스트', html: '웹 문서', htm: '웹 문서', docx: '워드', pptx: '파워포인트', xlsx: '엑셀', hwpx: '한글', hwp: '한글', pdf: 'PDF' };
export const DOC_FORMS = ['마크다운', '텍스트', '웹 문서', '워드', '파워포인트', '엑셀', '한글', 'PDF'];
export const NAME_ONLY = ['pdf', 'hwp'];
const ZIP_EXTS = ['docx', 'pptx', 'xlsx', 'hwpx'];
export const extOf = (name: string): string => { const i = name.lastIndexOf('.'); return i > 0 ? name.slice(i + 1).toLowerCase() : ''; };
export const isDocName = (name: string): boolean => segOk(name) && Object.prototype.hasOwnProperty.call(DOC_EXTS, extOf(name));
export const isZipDoc = (ext: string): boolean => ZIP_EXTS.includes(ext);
// 글자를 읽을 수 있는 크기인지. 넘으면 이름과 폴더만 넣는다
export const sizeOk = (ext: string, size: number): boolean => !NAME_ONLY.includes(ext) && size <= (isZipDoc(ext) ? ZIP_FILE_MAX : TEXT_FILE_MAX);

/* ---------- 경로 검사 ---------- */
// 폴더나 파일 이름 하나: 점으로 시작하는 것(.git, .data, .obsidian), node_modules, 위로 올라가는 것은 읽지 않는다
export const segOk = (name: string): boolean => !!name && !name.startsWith('.') && name !== 'node_modules' && !/[\0\n\r]/.test(name);
// 폴더 안에서의 상대 경로: 빗금으로 나눈 이름이 모두 괜찮아야 한다
export const relOk = (rel: unknown): rel is string => typeof rel === 'string' && rel.length > 0 && rel.length <= 600 && !rel.startsWith('/') && !rel.includes('\\') && rel.split('/').every(segOk);
// 설정에 적은 폴더 경로의 모양: 빗금이나 ~/로 시작하고, 이름마다 위의 검사를 지난다. 맞지 않으면 빈 글
export function cleanRootText(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  let t = raw.trim().replace(/\/+$/, ''); if (t.length < 2 || t.length > 300 || /[\0\n\r]/.test(t)) return '';
  if (t === '~') return ''; const tilde = t.startsWith('~/'); if (!tilde && !t.startsWith('/')) return '';
  const segs = (tilde ? t.slice(2) : t.slice(1)).split('/').filter(Boolean); if (!segs.length || !segs.every(segOk)) return '';
  return (tilde ? '~/' : '/') + segs.join('/');
}
export const expandHome = (text: string, home: string): string => text.startsWith('~/') ? home.replace(/\/+$/, '') + text.slice(1) : text;
// 실제 경로가 다른 경로의 아래인지(같은 경로는 아래가 아니다)
export const under = (path: string, base: string): boolean => path.startsWith(base.replace(/\/+$/, '') + '/');
// 폴더의 실제 경로(abs)를 읽어도 되는지. 괜찮으면 빈 글, 아니면 까닭. home은 홈 폴더의 실제 경로, deny는 읽지 않을 폴더들(결 앱이 온톨로지를 내보내는 폴더)
export function rootProblem(abs: string, home: string, deny: string[] = []): string {
  if (abs === home) return '홈 폴더 전체는 넣을 수 없습니다. 그 안의 폴더를 넣어 주세요.';
  if (!under(abs, home)) return '홈 폴더 밖의 폴더는 읽지 않습니다.';
  const rel = abs.slice(home.replace(/\/+$/, '').length + 1), segs = rel.split('/');
  if (segs[0] === 'Library') return '라이브러리 폴더는 읽지 않습니다.';
  if (!segs.every(segOk)) return '점으로 시작하는 폴더와 node_modules는 읽지 않습니다.';
  for (const d of deny) if (abs === d || under(abs, d)) return '결 앱에서 온톨로지 파일을 내보내는 폴더는 읽지 않습니다.';
  return '';
}

/* ---------- 글자 꺼내기 ---------- */
const ENT: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', copy: '©' };
export const entities = (s: string): string => s.includes('&') ? s.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-zA-Z]{2,8});/g, (m, e: string) => {
  if (e[0] !== '#') return ENT[e] ?? m;
  const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
  return n > 8 && n < 0x110000 && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : ' ';
}) : s;
const tidy = (s: string): string => s.replace(/\r\n?/g, '\n').replace(/[ \t\f\v]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
// 깨진 글자가 많으면(UTF-8이 아닌 옛 한글 파일) EUC-KR로 다시 읽는다. 앞머리 표시(BOM)가 있으면 그 방식으로
const BROKEN = /\uFFFD/g;
export function decodeText(b: Uint8Array): string {
  if (b.length >= 2 && b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b.subarray(2));
  if (b.length >= 2 && b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b.subarray(2));
  const s = new TextDecoder('utf-8').decode(b), bad = (s.match(BROKEN) || []).length;
  if (bad > 2 && bad > s.length / 400) { try { const k = new TextDecoder('euc-kr').decode(b); if ((k.match(BROKEN) || []).length < bad / 4) return k; } catch { /* 이 실행기가 EUC-KR을 모르면 그대로 둔다 */ } }
  return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;
}
// 웹 문서: 스크립트와 스타일을 버리고 꼬리표를 걷어 글자만. 제목(title)은 맨 앞 줄에 둔다. 링크의 주소는 문서끼리의 연결을 찾을 수 있게 hrefs로 따로 돌려준다(http와 메일 주소는 뺀다)
export function htmlText(html: string): { text: string; hrefs: string[] } {
  const hrefs: string[] = [];
  for (const m of html.matchAll(/<a\b[^>]*?\bhref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) { const h = entities(m[1] ?? m[2] ?? '').trim(); if (h && !/^[a-z][a-z0-9+.-]*:|^\/\/|^#/i.test(h) && hrefs.length < 200) hrefs.push(h); }
  const title = entities((html.match(/<title[^>]*>([^<]{1,300})<\/title>/i) || [])[1] || '').trim();
  let s = html.replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(script|style|noscript|svg|head|template)\b[\s\S]*?<\/\1\s*>/gi, ' ');
  s = s.replace(/<(br|hr)\b[^>]*>/gi, '\n').replace(/<\/(p|div|li|tr|h[1-6]|section|article|blockquote|pre|table|ul|ol|dd|dt|header|footer)\s*>/gi, '\n').replace(/<\/(td|th)\s*>/gi, ' ').replace(/<[^>]{0,2000}>/g, '');
  const body = tidy(entities(s));
  return { text: title && !body.startsWith(title) ? title + '\n\n' + body : body, hrefs };
}
// 오피스 문서의 XML에서 글자 꼬리표(w:t, a:t, hp:t, t) 안의 글만. 문단이 끝나는 자리(w:p, a:p, hp:p, si)에서 줄을 바꾼다
export function xmlText(xml: string): string {
  const s = xml.replace(/<\/(w:p|a:p|hp:p|si)\s*>/g, '\n').replace(/<(w:tab|w:br|a:br)\b[^>]*>/g, ' ');
  let out = ''; const re = /<(w:t|a:t|hp:t|t)(?:\s[^>]*)?>([^<]*)<\/\1>|\n/g; let m: RegExpExecArray | null;
  while ((m = re.exec(s))) out += m[0] === '\n' ? '\n' : m[2];
  return tidy(entities(out));
}
// 묶음 파일(zip) 안에서 글자가 든 파일인지. 워드는 본문, 파워포인트는 슬라이드, 엑셀은 함께 쓰는 글자 목록, 한글(hwpx)은 구역
export function zipWants(ext: string, name: string): boolean {
  return ext === 'docx' ? name === 'word/document.xml' : ext === 'pptx' ? /^ppt\/slides\/slide\d+\.xml$/.test(name) : ext === 'xlsx' ? name === 'xl/sharedStrings.xml' : ext === 'hwpx' ? /^Contents\/section\d+\.xml$/i.test(name) : false;
}
const partNo = (name: string): number => Number((name.match(/(\d+)\.xml$/) || [])[1]) || 0;
export interface DocText { text: string; cut: boolean; hrefs?: string[]; why?: string }
export type Unzip = (bytes: Uint8Array, want: (name: string) => boolean) => Promise<{ name: string; data: Uint8Array }[]>;
// 파일 하나의 글자. cap보다 길면 앞부분만(cut). 읽지 못하면 why에 까닭(이름만 넣는다)
export async function docText(ext: string, bytes: Uint8Array, unzip: Unzip, cap = TEXT_CAP): Promise<DocText> {
  const fit = (text: string, hrefs?: string[]): DocText => ({ text: text.length > cap ? text.slice(0, cap) : text, cut: text.length > cap, ...(hrefs?.length ? { hrefs } : {}) });
  if (NAME_ONLY.includes(ext)) return { text: '', cut: false, why: 'name' };
  try {
    if (ext === 'html' || ext === 'htm') { const h = htmlText(decodeText(bytes)); return fit(h.text, h.hrefs); }
    if (isZipDoc(ext)) {
      const parts = (await unzip(bytes, n => zipWants(ext, n))).sort((a, b) => partNo(a.name) - partNo(b.name));
      if (!parts.length) return { text: '', cut: false, why: 'empty' };
      return fit(parts.map(p => xmlText(decodeText(p.data))).filter(Boolean).join('\n\n'));
    }
    return fit(decodeText(bytes).replace(/\r\n?/g, '\n'));
  } catch { return { text: '', cut: false, why: 'fail' }; }
}
// 내용 지문: 글자가 달라졌는지만 보는 값(보안용이 아니다). 두 번 섞은 32비트 값을 16진수 16자로
export function textHash(s: string): string {
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b + c, 0x85ebca6b) ^ (b >>> 13); }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
// 문서 폴더에 내보낼 수 있는 파일 이름(다리의 /files/export): 이 둘뿐이다
export const EXPORT_FILES = ['graph.json', '온톨로지 요약.md'];
export const EXPORT_MAX = 20 * 1024 * 1024;
// 문서 유형(클로드가 고른다. 파일 종류의 유형 속성의 선택지). model.ts가 종류를 정의할 때 쓰도록 여기에 둔다
export const DOC_TYPES = ['보고서', '회의록', '계획', '안내와 지침', '메모', '자료', '기록', '기타'];
