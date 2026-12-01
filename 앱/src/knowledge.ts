// 지식 표: 메모, 스크랩, 책, 자료실을 한 표에 모아 본다. 화면과 떨어진 계산이라 logic.test.ts로 시험하고 서버(클로드 창구의 search_records)도 함께 쓴다.
// 표의 줄은 기록을 복사한 것(같은 id)이고, 속성에 계산한 값(연결 수, 받은 연결 수, 메모로 옮김, 다시 보기, 추가한 날)과 종류마다 다르게 적힌 같은 뜻의 값(자료실의 형식은 유형, 책의 상태는 읽기 상태)을 넣어 둔다.
// 그래서 필터, 정렬, 그룹, 합계 줄, CSV 다운로드는 종류 표의 부품이 그대로 쓴다. 고칠 때는 knowWrite로 기록의 원래 속성에 적는다.
// 계산한 값은 관계 색인(relations.ts)과 메모로 옮긴 출처(zettel.ts의 movedSet), 다시 보기 상태(revisit.ts)에서 꺼내므로 판마다 한 번만 만든다(store.ts의 knowNow).
import { CLIP_TYPES, Kind, PRIOS, Prop, READ_STATES, Rec, ymd } from './model';
import { PARA_KINDS } from './para';
import { revisitOf, RevisitPrefs, STEPS } from './revisit';
import type { RelIndex } from './relations';
import type { Lens } from './lens';

export const KNOW_ID = 'know';
export const KNOW_NAME = '지식';
export const KNOW_KINDS = PARA_KINDS; // 메모, 스크랩, 자료실, 책
// 계산 칸의 키. 기록의 속성 키와 겹치지 않게 k로 시작한다
export const K_OUT = 'kOut', K_IN = 'kIn', K_MOVED = 'kMoved', K_RV = 'kRv', K_ADDED = 'kAdded';
export const MOVED = ['옮김', '옮기지 않음'];
export const RV_STEPS = STEPS.map(n => `${n}일 간격`);

/* ---------- 같은 뜻, 다른 키 ---------- */
// 자료실은 원래 있던 형식(form)이 유형이다
export const KEY_ALIAS: Record<string, Record<string, string>> = { artifact: { type: 'form' } };
export const ownKey = (kind: string, key: string): string => KEY_ALIAS[kind]?.[key] || key;
// 책의 상태(예정, 진행 중, 완료)는 지식 표에서 읽기 상태(읽을 것, 읽는 중, 읽음)로 보인다. 사용자가 더한 선택지는 그대로 보인다
const BOOK_READ: Record<string, string> = { 예정: '읽을 것', '진행 중': '읽는 중', 완료: '읽음' };
const READ_BOOK: Record<string, string> = Object.fromEntries(Object.entries(BOOK_READ).map(([a, b]) => [b, a]));
export function readOf(r: Rec): string | null {
  const v = r.props.status; if (typeof v !== 'string' || !v) return null;
  return r.kind === 'book' ? BOOK_READ[v] ?? v : r.kind === 'note' ? null : v;
}
// 지식 표에서 고친 값을 기록의 원래 속성으로: [키, 값]. 다른 화면에서 부르면 그대로 돌려준다(책 화면의 상태 값은 읽기 상태의 선택지가 아니다)
export function knowWrite(kind: string, key: string, v: any): [string, any] {
  if (kind === 'book' && key === 'status' && typeof v === 'string' && READ_BOOK[v]) return ['status', READ_BOOK[v]];
  return [ownKey(kind, key), v];
}
// 여러 줄 고치기에서 기록 하나에 적을 값. 그 종류에 없는 속성이거나 선택지에 없는 값이면 null(건너뛴다)
export function knowPatch(r: Rec, k: Kind | undefined, key: string, v: any): Record<string, any> | null {
  const [key2, v2] = knowWrite(r.kind, key, v), p = k?.props.find(x => x.key === key2); if (!p || p.ro) return null;
  if (p.type === 'select' && !p.from && v2 != null && v2 !== '' && !(p.options || []).includes(v2)) return null;
  return { [key2]: v2 };
}

/* ---------- 링크로 유형 짐작 ---------- */
// 빠른 입력에 링크만 넣었을 때 스크랩의 유형을 주소로 짐작한다. 알 수 없으면 null(비워 둔다)
const VIDEO = /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|tv\.naver\.com|tiktok\.com|twitch\.tv|ted\.com|chzzk\.naver\.com)$/;
const PAPER = /(^|\.)(arxiv\.org|doi\.org|ssrn\.com|papers\.ssrn\.com|scholar\.google\.com|semanticscholar\.org|jstor\.org|nature\.com|sciencedirect\.com|springer\.com|dbpia\.co\.kr|riss\.kr|kci\.go\.kr|pubmed\.ncbi\.nlm\.nih\.gov|nber\.org|researchgate\.net)$/;
const POD = /(^|\.)(podcasts\.apple\.com|podbbang\.com|podty\.me|overcast\.fm|pocketcasts\.com|audioclip\.naver\.com)$/;
const ARTICLE = /(^|\.)(brunch\.co\.kr|blog\.naver\.com|medium\.com|substack\.com|tistory\.com|velog\.io|news\.naver\.com|n\.news\.naver\.com|hbr\.org|economist\.com|nytimes\.com|wsj\.com|ft\.com|bloomberg\.com|mk\.co\.kr|hankyung\.com|chosun\.com|joongang\.co\.kr|donga\.com|hani\.co\.kr|khan\.co\.kr|yna\.co\.kr|sedaily\.com|mt\.co\.kr|edaily\.co\.kr|wikipedia\.org)$/;
export function clipType(url: string): string | null {
  let u: URL; try { u = new URL(url.trim()); } catch { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const h = u.hostname.toLowerCase().replace(/^(www|m)\./, ''), path = u.pathname.toLowerCase();
  if (VIDEO.test(h)) return '영상';
  if (POD.test(h) || (h === 'open.spotify.com' && /^\/(episode|show)\//.test(path))) return '팟캐스트';
  if (PAPER.test(h) || /\.pdf$/.test(path)) return '논문';
  if (ARTICLE.test(h)) return '글';
  return null;
}

/* ---------- 지식 표의 칸 ---------- */
const find = (kinds: Map<string, Kind>, kind: string, key: string): Prop | undefined => kinds.get(kind)?.props.find(p => p.key === key);
// 칸의 차례: 종류, 공통 속성, 메모의 단계, PARA, 태그, 날짜, 계산 칸. 선택지는 지금 종류 정의에서 모은다(사용자가 더한 선택지 포함)
export function knowProps(kinds: Map<string, Kind>): Prop[] {
  const types = [...new Set([...(find(kinds, 'clip', 'type')?.options || CLIP_TYPES), ...(find(kinds, 'artifact', 'form')?.options || [])])];
  const prio = [...new Set([...PRIOS, ...KNOW_KINDS.flatMap(k => find(kinds, k, 'prio')?.options || [])])];
  const stage = find(kinds, 'note', 'stage'), para = find(kinds, 'note', 'para'), paraIn = find(kinds, 'note', 'paraIn');
  return [
    { key: 'kind', name: '종류', type: 'select', options: KNOW_KINDS.filter(k => kinds.has(k)) },
    { key: 'type', name: '유형', type: 'select', options: types },
    { key: 'status', name: '읽기 상태', type: 'select', options: READ_STATES },
    { key: 'prio', name: '중요도', type: 'select', options: prio },
    { key: 'gist', name: '한 줄 요약', type: 'text' },
    { key: 'by', name: '저자와 매체', type: 'text' },
    ...(stage ? [{ ...stage, name: '단계' }] : []),
    { key: 'para', name: 'PARA', type: 'select', options: para?.options || ['프로젝트', '영역', '자료', '보관'] },
    { key: 'paraIn', name: '속한 곳', type: 'select', options: paraIn?.options || [] },
    { key: 'tags', name: '태그', type: 'tags' },
    { key: 'date', name: '날짜', type: 'date' },
    { key: K_OUT, name: '연결 수', type: 'number', ro: true },
    { key: K_IN, name: '받은 연결 수', type: 'number', ro: true },
    { key: K_MOVED, name: '메모로 옮김', type: 'select', options: MOVED, ro: true },
    { key: K_RV, name: '다시 보기', type: 'select', options: RV_STEPS, ro: true },
    { key: K_ADDED, name: '추가한 날', type: 'date', ro: true },
  ];
}
// 처음 열 때 숨겨 두는 칸(칸 메뉴와 더보기의 숨긴 칸 다시 보기로 꺼낸다)
export const KNOW_HIDE = ['stage', 'paraIn', K_ADDED];
// 여러 줄 고치기에서 값을 바꿀 수 있는 칸
export const knowEditable = (props: Prop[]): Prop[] => props.filter(p => !p.ro && p.key !== 'kind');

/* ---------- 줄 ---------- */
// dayOf: 만든 시각을 날짜로(서버는 한국 시간으로 바꿔 넘긴다. 주지 않으면 이 기기의 시간대)
export interface KnowCtx { rel: RelIndex; moved: Set<string>; revisit: RevisitPrefs; today?: string; dayOf?: (ms: number) => string }
export type KnowCache = Map<string, { src: Rec; row: Rec }>;
const distinct = (a: [string, string][] | undefined): number => { if (!a || !a.length) return 0; if (a.length === 1) return 1; const s = new Set<string>(); for (const x of a) s.add(x[1]); return s.size; };
// 기록 하나의 계산 값. moved는 출처(스크랩, 자료실, 책)에만 있다(메모는 비운다)
export function knowValues(r: Rec, c: KnowCtx): Record<string, any> {
  const rv = revisitOf(r, c.revisit);
  return { [K_OUT]: distinct(c.rel.out.get(r.id)), [K_IN]: distinct(c.rel.back.get(r.id)), [K_MOVED]: r.kind === 'note' ? null : c.moved.has(r.id) ? MOVED[0] : MOVED[1], [K_RV]: rv ? RV_STEPS[rv.step] : null, [K_ADDED]: c.dayOf ? c.dayOf(r.createdAt) : ymd(new Date(r.createdAt)) };
}
// 표의 줄. prev를 주면 기록과 계산 값이 그대로인 줄은 앞 판의 객체를 그대로 쓴다(표의 줄이 다시 그려지지 않게). 보관한 기록도 넣는다(걸러 내는 일은 화면이 한다)
export function knowRows(recs: Rec[], c: KnowCtx, prev?: KnowCache): { rows: Rec[]; cache: KnowCache } {
  const rows: Rec[] = [], cache: KnowCache = new Map();
  for (const r of recs) {
    if (r.deleted || !KNOW_KINDS.includes(r.kind)) continue;
    const v = knowValues(r, c), old = prev?.get(r.id);
    let row: Rec;
    if (old && old.src === r && old.row.props[K_OUT] === v[K_OUT] && old.row.props[K_IN] === v[K_IN] && old.row.props[K_MOVED] === v[K_MOVED] && old.row.props[K_RV] === v[K_RV] && old.row.props[K_ADDED] === v[K_ADDED]) row = old.row;
    else row = { ...r, props: { ...r.props, type: r.props[ownKey(r.kind, 'type')] ?? null, status: readOf(r), ...v } };
    rows.push(row); cache.set(r.id, { src: r, row });
  }
  return { rows, cache };
}

/* ---------- 준비된 보기 ---------- */
// 보관한 기록은 화면이 미리 뺀다. 연결이 없는 메모는 가리키는 것도 가리켜지는 것도 없는 메모다
export const KNOW_LENSES: Lens[] = [
  { id: 'k:read', name: '읽을 것', filters: [{ key: 'status', op: 'is', value: '읽을 것' }], sort: null, auto: true },
  { id: 'k:unmoved', name: '메모로 옮기지 않은 스크랩', filters: [{ key: 'kind', op: 'is', value: 'clip' }, { key: K_MOVED, op: 'is', value: MOVED[1] }], sort: null, auto: true },
  { id: 'k:lone', name: '연결이 없는 메모', filters: [{ key: 'kind', op: 'is', value: 'note' }, { key: K_OUT, op: 'lte', value: '0' }, { key: K_IN, op: 'lte', value: '0' }], sort: null, auto: true },
  { id: 'k:month', name: '이번 달에 추가한 것', filters: [{ key: K_ADDED, op: 'in', value: '@month' }], sort: { key: K_ADDED, dir: -1 }, auto: true },
  { id: 'k:imp', name: '중요도 높은 것', filters: [{ key: 'prio', op: 'is', value: '높음' }], sort: null, auto: true },
];
// 클로드 창구가 받는 보기 이름(준비된 보기의 이름이나 id)
export const knowLens = (name: string): Lens | undefined => { const t = String(name || '').trim(); return KNOW_LENSES.find(l => l.name === t || l.id === t || l.id === 'k:' + t); };
