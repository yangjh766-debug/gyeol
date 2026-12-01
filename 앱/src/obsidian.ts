// 옵시디언에서 가져오기의 계산: 마크다운 파일 하나를 메모 하나로 읽고(파일 이름이 제목, 머리의 속성에서 태그와 날짜, 본문의 #태그), 가져올 것과 건너뛸 것을 나눈다.
// 파일은 브라우저가 읽어 글로 넘긴다(서버가 맥의 폴더를 읽지 않는다). 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 화면은 ImportViews.tsx
import { PARA, PRIOS, STAGES } from './model';

export interface MdFile { path: string; text: string }
export interface MdNote { title: string; body: string; props: Record<string, any>; id?: string; path: string; images: number }
export const IMG_FILE = /\.(png|jpe?g|gif|webp|svg|bmp|heic|heif|avif|tiff?)$/i;
const IMG_LINK = /\.(png|jpe?g|gif|webp|svg|bmp|heic|heif|avif|tiff?)$/i;

// 머리의 속성(frontmatter). 옵시디언이 쓰는 모양만 읽는다: "키: 값", "키: [가, 나]", 다음 줄들의 "- 값" 목록
export function frontmatter(text: string): { data: Record<string, any>; body: string } {
  const t = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  if (!t.startsWith('---\n')) return { data: {}, body: t };
  const m = /\n---[ \t]*(?:\n|$)/.exec(t.slice(3)); if (!m) return { data: {}, body: t };
  const yaml = t.slice(4, 3 + m.index), body = t.slice(3 + m.index + m[0].length), data: Record<string, any> = {};
  let list: string | null = null;
  const unq = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  for (const line of yaml.split('\n')) {
    const li = /^\s*-\s+(.*)$/.exec(line);
    if (li && list) { (data[list] as string[]).push(unq(li[1])); continue; }
    const kv = /^([^:#\s][^:]*?):\s*(.*)$/.exec(line); if (!kv) { list = null; continue; }
    const key = kv[1].trim(), v = kv[2].trim();
    if (!v) { data[key] = []; list = key; continue; }
    list = null;
    data[key] = v.startsWith('[') && v.endsWith(']') && !v.startsWith('[[') ? v.slice(1, -1).split(',').map(unq).filter(Boolean) : unq(v);
  }
  return { data, body: body.replace(/^\n+/, '') };
}
const pick = (d: Record<string, any>, ...keys: string[]) => { for (const k of keys) for (const dk of Object.keys(d)) if (dk.toLowerCase() === k.toLowerCase() && d[dk] != null && d[dk] !== '') return d[dk]; return undefined; };
// 날짜: 2026-11-30, 2026.11.30, 2026/11/30, 2026-11-30T09:00 따위에서 날짜만
export function toDay(v: unknown): string | null {
  const m = /(\d{4})[-./](\d{1,2})[-./](\d{1,2})/.exec(String(v ?? '')); if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3]; if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
const tagList = (v: unknown): string[] => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\s]+/) : []).map(x => String(x).trim().replace(/^#/, '')).filter(x => x && !/^\d+$/.test(x));
// 본문의 #태그. 코드 묶음(```) 안과 제목 줄(# 제목)은 뺀다. 숫자뿐인 것(#1)은 태그가 아니다
export function inlineTags(body: string): string[] {
  const out: string[] = []; let code = false;
  for (const line of body.split('\n')) {
    if (/^\s*```/.test(line)) { code = !code; continue; } if (code) continue;
    for (const m of line.replace(/`[^`]*`/g, ' ').matchAll(/(^|[\s(])#([^\s#.,;:!?()[\]{}'"`<>]+)/g)) { const t = m[2].replace(/\/+$/, ''); if (t && !/^\d+$/.test(t) && !out.includes(t)) out.push(t); }
  }
  return out;
}
// 그림 파일 연결은 글자로 남긴다(그림은 가져오지 않는다). 다른 메모를 끼워 넣은 것(![[메모]])은 연결로 바꾼다
export function stripImages(body: string): { body: string; images: number } {
  let images = 0;
  const b = body
    .replace(/!\[\[([^\]\n|]+)(?:\|[^\]\n]*)?\]\]/g, (_, f: string) => { if (IMG_LINK.test(f.trim())) { images++; return `(그림: ${f.trim().split('/').pop()})`; } return `[[${f.trim()}]]`; })
    .replace(/!\[([^\]\n]*)\]\(([^)\n]+)\)/g, (_, alt: string, src: string) => { images++; const name = decodeURIComponentSafe(src.trim().split(/[?#]/)[0].split('/').pop() || ''); return `(그림: ${alt.trim() || name || '그림'})`; });
  return { body: b, images };
}
const decodeURIComponentSafe = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const baseName = (path: string) => (path.split('/').pop() || path).replace(/\.md$/i, '');
const cleanTitle = (t: string) => t.replace(/[\[\]\n]/g, ' ').replace(/\s+/g, ' ').trim();

// 파일 하나를 메모 하나로. 이 앱이 내보낸 파일이면 머리의 제목, 단계, PARA, 속한 곳, 중요도, 한 줄 요약, id도 읽는다
export function readNote(f: MdFile): MdNote {
  const { data, body: raw } = frontmatter(f.text), im = stripImages(raw);
  const title = cleanTitle(String(pick(data, '제목', 'title') ?? '')) || cleanTitle(baseName(f.path)) || '제목 없음';
  const tags = [...new Set([...tagList(pick(data, 'tags', 'tag', '태그')), ...inlineTags(im.body)])];
  const props: Record<string, any> = { tags };
  const day = toDay(pick(data, 'date', '날짜', 'created', 'created_at', '작성일', '만든 날')); if (day) props.date = day;
  const stage = pick(data, '단계', 'stage'); if (typeof stage === 'string' && STAGES.includes(stage)) props.stage = stage;
  const para = pick(data, 'PARA'); if (typeof para === 'string' && PARA.includes(para)) props.para = para;
  const pin = pick(data, '속한 곳'); if (typeof pin === 'string' && pin.trim()) props.paraIn = pin.replace(/^\[\[|\]\]$/g, '').trim();
  const prio = pick(data, '중요도', 'priority'); if (typeof prio === 'string' && PRIOS.includes(prio)) props.prio = prio;
  const gist = pick(data, '한 줄 요약', 'summary'); if (typeof gist === 'string' && gist.trim()) props.gist = gist.trim();
  const id = pick(data, 'id');
  return { title, body: im.body.replace(/\s+$/, '') + (im.body.trim() ? '\n' : ''), props, ...(typeof id === 'string' && id ? { id } : {}), path: f.path, images: im.images };
}

// 가져오기 계획: add는 새로 넣을 메모, same은 제목이 같은 기록이 있어 건너뛸 것(덮어쓰지 않는다), known은 이 앱이 내보낸 기록이 아직 있어 건너뛸 것(id가 같다).
// images는 본문의 그림 연결 수, imageFiles는 고른 파일 가운데 그림 파일 수, other는 마크다운이 아닌 파일 수. 옵시디언 설정 폴더와 휴지통, 이 앱이 내보낸 안내 파일은 센 것에 넣지 않는다
export interface ImportPlan { add: MdNote[]; same: string[]; known: string[]; images: number; imageFiles: number; other: number }
export function importPlan(files: MdFile[], have: { titles: Set<string>; ids: Set<string> }): ImportPlan {
  const p: ImportPlan = { add: [], same: [], known: [], images: 0, imageFiles: 0, other: 0 }, seen = new Set<string>();
  for (const f of [...files].sort((a, b) => a.path.localeCompare(b.path, 'ko'))) {
    if (/(^|\/)\.(obsidian|trash|git)\//.test(f.path)) continue;
    if (IMG_FILE.test(f.path)) { p.imageFiles++; continue; }
    if (!/\.md$/i.test(f.path)) { p.other++; continue; }
    if (f.text.startsWith('결 앱에서 내보낸 기록입니다.')) continue; // 내보내기가 만든 "이 폴더에 대하여"
    const n = readNote(f);
    if (n.id && have.ids.has(n.id)) { p.known.push(n.title); continue; }
    if (have.titles.has(n.title) || seen.has(n.title)) { p.same.push(n.title); continue; }
    seen.add(n.title); p.images += n.images; p.add.push(n);
  }
  return p;
}
