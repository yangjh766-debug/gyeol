// 여러 화면이 함께 쓰는 작은 부품과 화면 상태
import { createContext, CSSProperties, ReactNode, useContext, useRef, useState, useSyncExternalStore } from 'react';
import type { PickTarget } from './PhotoPick';
import { flushSync } from 'react-dom';
import { hashHue, Kind, Rec } from './model';
import { usePhoto } from './store';
import { device } from './device';
import type { DrillSpec } from './drill';

const PATHS: Record<string, string> = {
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/>',
  diary: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m4 15 4.5-4.5 4 4 2.5-2.5 5 5"/><circle cx="15.5" cy="8.5" r="1.3"/>',
  grid: '<rect x="4" y="4" width="6.5" height="9" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6" rx="1.5"/><rect x="4" y="16" width="6.5" height="4" rx="1.5"/><rect x="13.5" y="13" width="6.5" height="7" rx="1.5"/>',
  todo: '<path d="M5 6h14M5 12h8M5 18h5"/><path d="m15 17 2 2 3.5-4"/>',
  graph: '<circle cx="6" cy="7" r="2.2"/><circle cx="18" cy="9" r="2.2"/><circle cx="10" cy="18" r="2.2"/><path d="m8.1 7.4 7.8 1.2M6.8 9.1 9.2 16M16.5 10.7l-5 5.7"/>',
  home: '<path d="M4 11.5 12 5l8 6.5"/><path d="M6.5 10v9h11v-9"/><path d="M10 19v-5h4v5"/>',
  coin: '<circle cx="12" cy="12" r="8"/><path d="M8.5 9.5 10 15l2-4.5 2 4.5 1.5-5.5M8 12h8"/>',
  people: '<circle cx="9" cy="9" r="3"/><path d="M3.5 19c.6-3 2.8-4.5 5.5-4.5s4.9 1.5 5.5 4.5"/><path d="M16 6.5a3 3 0 0 1 0 5.6M17.5 14.8c1.6.6 2.6 2 3 4.2"/>',
  film: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4"/>',
  book: '<path d="M5 5.5A1.5 1.5 0 0 1 6.5 4H19v14H6.5A1.5 1.5 0 0 0 5 19.5z"/><path d="M5 19.5A1.5 1.5 0 0 0 6.5 21H19"/>',
  music: '<circle cx="8" cy="17" r="2.5"/><circle cx="17" cy="15" r="2.5"/><path d="M10.5 17V6l9-2v11"/>',
  note: '<path d="M6 4h9l4 4v12H6z"/><path d="M15 4v4h4M9 12h6M9 16h4"/>',
  clip: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  tag: '<path d="M4 4h7l9 9-7 7-9-9z"/><circle cx="8.5" cy="8.5" r="1.2"/>',
  pin: '<path d="M12 21s-6.5-5.4-6.5-10.2a6.5 6.5 0 0 1 13 0C18.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.6" r="2.3"/>',
  run: '<circle cx="14.5" cy="5" r="1.8"/><path d="M6 20l3.5-4.5 1-4 3.5 2.5V19M10.5 11.5 9 8.5l4-1.5 2.5 3 3 1M5 13l2.5-1"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>',
  menu: '<path d="M5 7h14M5 12h14M5 17h14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', full: '<path d="M5 9.5V5h4.5M19 9.5V5h-4.5M5 14.5V19h4.5M19 14.5V19h-4.5"/>', small: '<path d="M9.5 5v4.5H5M14.5 5v4.5H19M9.5 19v-4.5H5M14.5 19v-4.5H19"/>', next: '<path d="M5 12h14M13 6l6 6-6 6"/>', prev: '<path d="M19 12H5M11 6l-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>', photo: '<rect x="4" y="6" width="16" height="13" rx="2.5"/><circle cx="12" cy="12.5" r="3"/><path d="M9 6l1.2-2h3.6L15 6"/>',
  down: '<path d="m6.5 9.5 5.5 5.5 5.5-5.5"/>', right: '<path d="m9.5 6.5 5.5 5.5-5.5 5.5"/>', left: '<path d="m14.5 6.5-5.5 5.5 5.5 5.5"/>',
  cal: '<rect x="4" y="5.5" width="16" height="14.5" rx="3"/><path d="M4 10h16M8.5 3.5v4M15.5 3.5v4"/>',
  // 요리: 재료(냉장고), 레시피(냄비), 저녁 메뉴(그릇), 장보기(바구니), 사진기
  fridge: '<rect x="6" y="3.5" width="12" height="17" rx="2.5"/><path d="M6 10h12M9.5 6.5v1.5M9.5 13v2.5"/>',
  pot: '<path d="M5 10h14v5.5A3.5 3.5 0 0 1 15.5 19h-7A3.5 3.5 0 0 1 5 15.5z"/><path d="M3 11.5h2M19 11.5h2M9 7c0-1.2 1-1.2 1-2.5M13.5 7c0-1.2 1-1.2 1-2.5"/>',
  bowl: '<path d="M4 11h16a8 8 0 0 1-16 0z"/><path d="M9 19.5h6M14 11l4.5-6.5"/>',
  cart: '<path d="M5 9h14l-1.4 8.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8z"/><path d="M9 9l2.2-4.5M15 9l-2.2-4.5M10 12.5v3M14 12.5v3"/>',
  up: '<path d="m6.5 14.5 5.5-5.5 5.5 5.5"/>',
  // 자료 넣기(상자에 내려놓는 화살표)
  put: '<path d="M12 4v10.5M8 10.5l4 4 4-4"/><path d="M5 15.5V18a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 18v-2.5"/>',
  eye: '<path d="M2.5 12s3.6-6.3 9.5-6.3 9.5 6.3 9.5 6.3-3.6 6.3-9.5 6.3S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.7"/>', eyeoff: '<path d="M2.5 12s3.6-6.3 9.5-6.3 9.5 6.3 9.5 6.3-3.6 6.3-9.5 6.3S2.5 12 2.5 12z"/><path d="M4 4l16 16"/>',
  // 수신함(받는 상자), 핵심 3가지(과녁), 시간 재기의 시작과 정지
  tray: '<path d="M4 13.5 6.5 6h11L20 13.5V18a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18z"/><path d="M4 13.5h4.5a3.5 3.5 0 0 0 7 0H20"/>',
  aim: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  play: '<path d="M8.5 6.5v11l9-5.5z"/>', stop: '<rect x="7.5" y="7.5" width="9" height="9" rx="1.5"/>',
  // 본문 편집기의 서식 버튼
  'f-ul': '<path d="M9.5 7H20M9.5 12H20M9.5 17H20"/><path d="M4.6 7h.01M4.6 12h.01M4.6 17h.01" stroke-width="2.6"/>',
  'f-ol': '<path d="M10 7h10M10 12h10M10 17h10"/><g fill="currentColor" stroke="none" font-size="6.6" font-weight="700" font-family="ui-rounded,system-ui,sans-serif"><text x="2.6" y="9.3">1</text><text x="2.6" y="14.3">2</text><text x="2.6" y="19.3">3</text></g>',
  'f-check': '<rect x="4" y="4" width="16" height="16" rx="5"/><path d="m8.2 12.3 2.6 2.6 5-5.4"/>',
  'f-quote': '<path d="M10 16.5H5.5v-4c0-2.7 1.2-4.4 3.6-5M18.5 16.5H14v-4c0-2.7 1.2-4.4 3.6-5M5.5 12.5H10v4M14 12.5h4.5v4"/>',
  'f-split': '<path d="M7 3.5h7l3.5 3.5v3"/><path d="M7 3.5v6.5"/><path d="M7 20.5h10.5V15"/><path d="M7 20.5V15"/><path d="M3.5 12.5h3M10.5 12.5h3M17.5 12.5h3"/>',
  'f-rule': '<path d="M3.5 12h17"/><path d="M7 6.5h10M7 17.5h10" opacity=".38"/>',
  'f-in': '<path d="M4 6h16M11 12h9M4 18h16M4 9.6 7 12l-3 2.4"/>', 'f-out': '<path d="M4 6h16M11 12h9M4 18h16M7 9.6 4 12l3 2.4"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="m20 20-4.5-4.5"/>',
  // 시뮬레이션(조절 막대), 말로 만들기(말풍선), 표
  tune: '<path d="M5 7h9M18 7h1M5 12h2M11 12h8M5 17h7M16 17h3"/><circle cx="16" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="14" cy="17" r="2"/>',
  say: '<path d="M5 6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v6a2.5 2.5 0 0 1-2.5 2.5H12l-4 3.5V15h-.5A2.5 2.5 0 0 1 5 12.5z"/><path d="M9 8.5h6M9 11.5h3.5"/>',
  // PARA(네 칸, 마지막 칸은 보관 상자)와 다시 보기(돌아오는 화살표)
  para: '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><path d="M13 14.5h7M13.8 14.5V20h5.4v-5.5M15.6 17h1.8"/>',
  again: '<path d="M19 12a7 7 0 1 1-2.05-4.95"/><path d="M19.2 4.6v3.8h-3.8"/><path d="M12 8.8V12l2.2 1.6"/>',
  // 온톨로지(종류 셋이 선으로 이어진 구조)
  onto: '<rect x="3.5" y="4" width="6.5" height="5" rx="1.5"/><rect x="14" y="4" width="6.5" height="5" rx="1.5"/><rect x="8.75" y="15" width="6.5" height="5" rx="1.5"/><path d="M10 6.5h4M7.5 9.2l3 5.6M16.5 9.2l-3 5.6"/>',
  star: '<path d="M12 4.2l2.35 4.9 5.35.72-3.9 3.73.96 5.3L12 16.3l-4.76 2.55.96-5.3-3.9-3.73 5.35-.72z"/>', starf: '<path fill="currentColor" d="M12 4.2l2.35 4.9 5.35.72-3.9 3.73.96 5.3L12 16.3l-4.76 2.55.96-5.3-3.9-3.73 5.35-.72z"/>',
  table: '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M4 10h16M4 14.5h16M10 10v9"/>', dots: '<circle cx="6" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18" cy="12" r="1.2"/>',
};
export const KIND_ICON: Record<string, string> = { diary: 'diary', meeting: 'people', movie: 'film', book: 'book', music: 'music', todo: 'todo', chore: 'home', money: 'coin', note: 'note', inbox: 'tray', focus: 'aim', clip: 'clip', ask: 'say', quiz: 'check', artifact: 'grid', workout: 'run', trip: 'pin', person: 'people', place: 'pin', food: 'fridge', recipe: 'pot', dinner: 'bowl', shop: 'cart', wtask: 'todo', wproject: 'table', worg: 'home', wdecision: 'note', wpack: 'cal', event: 'cal', file: 'clip', worklog: 'check' };
export const Ico = ({ k, cls = 'i' }: { k: string; cls?: string }) => <svg className={cls} viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: PATHS[k] || PATHS.grid }} />;
export const Stars = ({ r }: { r: number | null | undefined }) => r == null || (r as any) === '' ? null : <span className="stars" style={{ '--r': r } as CSSProperties} role="img" aria-label={`별점 ${r}`}>★★★★★</span>;

// 화면 전환. 같은 표지가 목록에서 열린 기록으로 이어지게 한다.
export function vt(fn: () => void) {
  const d = document as any;
  if (!d.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) { fn(); return; }
  // 전환이 겹쳐 건너뛰어지는 것은 정상이라 조용히 넘긴다
  try { const t = d.startViewTransition(() => flushSync(fn)); for (const k of ['finished', 'ready', 'updateCallbackDone']) t[k]?.catch?.(() => {}); } catch { fn(); }
}

// 열린 기록, 빠른 입력, 새 종류 창 같은 화면 상태
const savedSpace = (() => { try { return localStorage.getItem('jachwi-space') === 'work' ? 'work' : 'home'; } catch { return 'home'; } })();
// drill: 드릴다운으로 열어 둔 목록들(한 단계 더 들어갈 때마다 하나씩 쌓인다)
// welcome: 기록할 묶음을 고르는 창. first는 처음 열었을 때(닫으면 기본 묶음만 켠다), edit는 설정에서 다시 열었을 때(닫으면 바꾸지 않는다)
// capText: 빠른 입력 창을 열 때 미리 채울 글(주소의 ?q=로 열었을 때)
export const UI = { open: null as string | null, cap: false, capText: '', kindForm: false, freshId: null as string | null, space: savedSpace as 'home' | 'work', drill: [] as DrillSpec[], welcome: null as null | 'first' | 'edit', tidy: false, pick: null as PickTarget | null, menuEdit: false, guide: false, ingest: false };
export const setSpace = (s: 'home' | 'work') => { try { localStorage.setItem('jachwi-space', s); } catch { /* 저장소를 못 쓰면 이번 실행 동안만 */ } setUI({ space: s }); };
let uv = 0; const usubs = new Set<() => void>();
export function setUI(p: Partial<typeof UI>, animate = false) { const f = () => { Object.assign(UI, p); uv++; usubs.forEach(x => x()); }; animate ? vt(f) : f(); }
export const useUI = () => { useSyncExternalStore(f => { usubs.add(f); return () => { usubs.delete(f); }; }, () => uv); return UI; };
// tidy: 임시 메모를 하나씩 정리하는 중인지. 정리함에서 열었을 때만 켜지고, 다른 길로 기록을 열면 꺼진다
export const openRec = (id: string) => setUI({ open: id, tidy: false }, true);
export const openTidy = (id: string) => setUI({ open: id, tidy: true }, true);
// 드릴다운: 숫자나 막대를 누른 자리 옆에 그 숫자를 이루는 기록 목록을 연다. 누른 자리는 창을 놓을 위치와 닫은 뒤 초점을 돌려줄 곳으로 기억한다
export const drillAt = { el: null as HTMLElement | null, rect: null as DOMRect | null };
export function openDrill(spec: DrillSpec, e?: { currentTarget: Element } | null) { const el = (e?.currentTarget as HTMLElement) || null; drillAt.el = el; drillAt.rect = el ? el.getBoundingClientRect() : null; setUI({ drill: [spec] }); }
export const pushDrill = (spec: DrillSpec) => setUI({ drill: [...UI.drill, spec] });
export const popDrill = () => setUI({ drill: UI.drill.slice(0, -1) });
export function closeDrill(refocus = true) { if (!UI.drill.length) return; setUI({ drill: [] }); if (refocus && drillAt.el?.isConnected) drillAt.el.focus({ preventScroll: true }); }

// 주소의 # 뒤를 화면 이름으로 쓴다
const rsubs = new Set<() => void>();
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => { if (UI.drill.length) setUI({ drill: [] }); rsubs.forEach(f => f()); });
// 샘플 버전(서버 없이 샘플 데이터로 여는 묶음)인지
export const SAMPLE = (import.meta as any).env?.VITE_SAMPLE === '1';
// 주소에 화면 이름이 없으면 설정에서 고른 처음 화면을 연다
const routeNow = () => decodeURIComponent(location.hash.slice(1)) || device().home || 'today';
export const useRoute = () => useSyncExternalStore(f => { rsubs.add(f); return () => { rsubs.delete(f); }; }, routeNow);
export function go(route: string) { if (UI.drill.length) setUI({ drill: [] }); if (routeNow() === route) return; vt(() => { location.hash = route; rsubs.forEach(f => f()); }); }

// 아이폰 폭인지(app.css의 아이폰 묶음과 같은 경계). 폭이 바뀌면 다시 그린다
const NARROW = '(max-width: 619px)';
export const useNarrow = () => useSyncExternalStore(f => { const m = matchMedia(NARROW); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, () => matchMedia(NARROW).matches);
export const NamedCtx = createContext(false);
const vtName = (id: string) => 'm' + id.replace(/[^a-zA-Z0-9_-]/g, '');
// 종류마다 정해 둔 색상(색상환의 각도). 타임라인과 메뉴의 아이콘, 태그 알약이 같은 계열의 옅은 물감 색을 쓴다
const HUES = [22, 48, 82, 140, 172, 205, 240, 272, 308, 345];
const KIND_HUE: Record<string, number> = { diary: 48, workout: 140, meeting: 205, movie: 272, book: 140, music: 345, todo: 240, chore: 172, money: 82, note: 48, inbox: 205, focus: 22, clip: 205, quiz: 308, artifact: 22, ask: 22, food: 172, recipe: 22, dinner: 82, shop: 240, wtask: 240, wproject: 205, worg: 140, wdecision: 48, wpack: 172, event: 262, file: 240, worklog: 172 };
export const tintHue = (s: string) => HUES[hashHue(s) % HUES.length];
export const kindHue = (k: Kind | undefined) => !k ? 48 : KIND_HUE[k.id] ?? tintHue(k.name);

// 그려 넣는 표지: 표지 그림이 없을 때 제목에서 색과 구성을 뽑아 인쇄물처럼 그린다. 종류마다 구성이 다르다(영화 여섯, 책 넷, 음악 넷)
// 제목을 고르게 섞은 수 하나에서 구성과 색을 서로 다른 자리로 뽑는다(이웃한 표지가 같은 모양으로 몰리지 않게)
function mix(s: string) { let x = 38; for (const c of s) x = (Math.imul(x, 37) + c.charCodeAt(0)) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return x >>> 0; }
function coverSeed(rec: Rec, kind: Kind | undefined) {
  const x = mix(rec.title || rec.id), type = kind?.cover === 'square' ? 'music' : kind?.id === 'book' ? 'book' : 'film';
  // 레시피는 정사각 표지 가운데 음반처럼 보이는 구성(판)을 빼고 그린다
  return { type, hue: HUES[(x >>> 10) % HUES.length], m: kind?.id === 'recipe' ? 2 + (x >>> 12) % 3 : 1 + (x >>> 12) % (type === 'film' ? 6 : 4) };
}
function Drawn({ rec, kind, cls = '', style }: { rec: Rec; kind: Kind | undefined; cls?: string; style: any }) {
  const { type, hue, m } = coverSeed(rec, kind), t = rec.title || '제목 없음', n = [...t].length, small = /thumb|mid/.test(cls);
  // 표지 아래 줄과 모서리의 해: 만든 사람과 연도가 없으면 장소와 날짜의 해를 쓴다(여행 같은 종류)
  const cook = rec.kind === 'recipe', by = cook ? (rec.props.min ? `${rec.props.min}분` : '') : rec.props.by || rec.props.place || '', yr = cook ? '' : rec.props.year || (typeof rec.props.date === 'string' && !rec.props.by ? rec.props.date.slice(0, 4) : '');
  return <div className={`cover ${type} ${cls}`} data-m={m} data-len={n > 13 ? 'l' : n > 6 ? 'm' : 's'} style={{ ...style, '--h': hue }}>
    {small ? null : <>{type === 'book' && m === 3 ? <span className="cg" aria-hidden="true">{[...t][0]}</span> : null}
      {yr ? <span className="cy">{yr}</span> : null}<span className="ct">{t}</span>{by ? <span className="cb">{by}</span> : null}</>}
  </div>;
}
const shapeOf = (kind: Kind | undefined) => kind?.cover === 'square' ? 'music' : kind?.id === 'book' ? 'book' : 'film';
export function Cover({ rec, kind, cls = '' }: { rec: Rec; kind: Kind | undefined; cls?: string }) {
  const named = useContext(NamedCtx), open = useUI().open, url = usePhoto(rec.photos[0]);
  const style: any = {}; if (named) style.viewTransitionName = open === rec.id ? 'none' : vtName(rec.id);
  if (url) return <div className={`cover img ${shapeOf(kind)} ${cls}`} style={{ ...style, backgroundImage: `url(${url})` }} />;
  return <Drawn rec={rec} kind={kind} cls={cls} style={style} />;
}
export function SheetCover({ rec, kind }: { rec: Rec; kind: Kind | undefined }) {
  const url = usePhoto(rec.photos[0], 'full'), style: any = { viewTransitionName: vtName(rec.id) };
  if (url) return <div className={`cover img ${shapeOf(kind)}`} style={{ ...style, backgroundImage: `url(${url})` }} />;
  return <Drawn rec={rec} kind={kind} style={style} />;
}
export function Pic({ id, size = 'thumb', cls = '', recId }: { id: string; size?: 'thumb' | 'full'; cls?: string; recId?: string }) {
  const named = useContext(NamedCtx), open = useUI().open, url = usePhoto(id, size);
  const style: any = url ? { backgroundImage: `url(${url})` } : {};
  if (recId && named) style.viewTransitionName = open === recId ? 'none' : vtName(recId);
  return <div className={`ph real ${cls}`} style={style} role="img" aria-label="사진" />;
}
// 고른 칸 뒤의 손잡이가 미끄러지는 단추 묶음. 칸은 모두 같은 폭이고, 손잡이 자리는 --i로 정한다
export function Seg<T extends string>({ value, options, onChange, label }: { value: T | null; options: [T, string][]; onChange: (v: T) => void; label?: string }) {
  const i = options.findIndex(o => o[0] === value);
  return <div className="seg" role="group" aria-label={label} style={{ '--n': options.length, '--i': Math.max(0, i) } as CSSProperties} {...(i < 0 ? { 'data-none': '' } : {})}>{options.map(([v, n]) => <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)}>{n}</button>)}</div>;
}
// 켜고 끄는 스위치(설정 화면과 캘린더 화면의 구글 캘린더 창)
export const Sw = ({ on, label, onChange, disabled }: { on: boolean; label: string; onChange: (v: boolean) => void; disabled?: boolean }) => <button type="button" className="sw" aria-pressed={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>;
// 체크 네모. 누르면 도장 찍듯 채워진다. later를 주면 채워지는 모습을 잠깐 보여 준 뒤에 일을 한다(완료하면 목록에서 사라지는 자리)
export function Ck({ on, label, onToggle, later }: { on: boolean; label: string; onToggle: () => void; later?: boolean }) {
  const [going, setGoing] = useState(false), t = useRef<any>(null);
  const click = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.currentTarget.dataset.hit = ''; // 누른 것만 도장 찍는 움직임을 보인다
    if (going) return;
    if (!later || matchMedia('(prefers-reduced-motion: reduce)').matches) { onToggle(); return; }
    setGoing(true); clearTimeout(t.current); t.current = setTimeout(() => { setGoing(false); onToggle(); }, 360);
  };
  return <button type="button" className="ck" aria-pressed={on || going} aria-label={label} onClick={click}><span className="bx"><Ico k="check" /></span></button>;
}
// 좁은 화면의 기록 창: 위쪽 손잡이를 잡고 아래로 끌어내리면 닫힌다. 조금만 끌다 놓으면 제자리로 튕겨 돌아온다
export function useDragClose(onClose: () => void) {
  const st = useRef<{ y: number; t: number; el: HTMLElement } | null>(null);
  const back = () => { const s = st.current; st.current = null; if (!s) return; s.el.style.transition = 'transform .45s var(--spring)'; s.el.style.transform = ''; setTimeout(() => { s.el.style.transition = ''; }, 460); };
  return {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => { const el = e.currentTarget.closest('.sheet') as HTMLElement | null; if (!el) return; st.current = { y: e.clientY, t: e.timeStamp, el }; e.currentTarget.setPointerCapture(e.pointerId); el.style.transition = 'none'; },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { const s = st.current; if (s) s.el.style.transform = `translateY(${Math.max(0, e.clientY - s.y)}px)`; },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => { const s = st.current; if (!s) return; const d = e.clientY - s.y, v = d / Math.max(1, e.timeStamp - s.t); if (d > 120 || (d > 36 && v > 0.55)) { st.current = null; onClose(); } else back(); },
    onPointerCancel: back,
  };
}
// 낙관 모양의 표식: 점점 커지는 발자취
export const Mark = () => <svg className="mark" viewBox="0 0 32 32" aria-hidden="true"><rect className="mk-b" width="32" height="32" rx="9.5" /><g className="mk-l"><path d="M7 11.2q4.5-3.6 9 0t9 0" /><path d="M7 16.4q4.5-3.6 9 0t9 0" /><path d="M7 21.6q4.5-3.6 9 0t9 0" /></g></svg>;
// 빈 상태: 지금 무엇이 없는지 한 줄(title), 무엇을 하면 되는지 한두 문장(children), 그 일을 하는 버튼 하나(action). 기록이 없는 화면은 모두 이 틀을 쓴다
export const Empty = ({ title, children, action, icon, onAction }: { title: string; children?: ReactNode; action?: string; icon?: string; onAction?: () => void }) =>
  <div className="empty"><b>{title}</b>{children ? <p>{children}</p> : null}{action && onAction ? <button className="btn p" onClick={onAction}>{icon ? <Ico k={icon} /> : null}{action}</button> : null}</div>;
// 한글 조합 중의 Enter는 글자를 확정하는 것이므로 저장으로 받지 않는다
export const isComposing = (e: { nativeEvent: any }) => e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229;
