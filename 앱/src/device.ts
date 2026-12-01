// 이 기기에만 두는 화면 설정: 모양, 밝기, 글자 크기, 강조색, 시작 화면, 메뉴에서 접어 둔 묶음. 브라우저 저장소에 두고 서버와 동기화하지 않는다(맥과 아이폰에서 다르게 쓸 수 있다).
import { useSyncExternalStore } from 'react';

// look: 화면 모양. clean(깔끔: 흰 바탕, 고딕, 파랑)과 hanji(한지: 한지 바탕, 명조 제목, 인주색). 색과 글꼴은 base.css와 clean.css의 모양별 토큰이 정한다
// accent: 고른 강조색. 비어 있으면 모양의 기본색(깔끔은 파랑, 한지는 인주색)을 따른다
// cards와 cardFold: 오늘 화면 카드의 순서와, 카드마다 접을지 펼지 직접 정한 값(true는 접음). 정하지 않은 카드는 챙길 것이 있을 때만 펴진다
export interface Device { look: 'clean' | 'hanji'; theme: 'auto' | 'light' | 'dark'; font: 's' | 'm' | 'l'; accent: string; home: string; folded: string[]; cards: string[]; cardFold: Record<string, boolean> }
export const LOOKS: [Device['look'], string][] = [['clean', '깔끔'], ['hanji', '한지']];
export const THEMES: [Device['theme'], string][] = [['auto', '기기 설정'], ['light', '밝게'], ['dark', '어둡게']];
export const FONTS: [Device['font'], string][] = [['s', '작게'], ['m', '보통'], ['l', '크게']];
export const ACCENTS: [string, string][] = [['blue', '파랑'], ['inju', '인주색'], ['jjok', '쪽빛'], ['sol', '솔잎색'], ['chija', '치자색'], ['jadu', '자두색']];
const LOOK_ACCENT: Record<Device['look'], string> = { clean: 'blue', hanji: 'inju' };
// 모양마다 브라우저 테두리 색(아이폰의 상태 막대): [밝은 화면, 어두운 화면]
const LOOK_BAR: Record<Device['look'], [string, string]> = { clean: ['#eef0f3', '#000000'], hanji: ['#ebe5d9', '#100e0c'] };
const KEY = 'jachwi-device', DEF: Device = { look: 'clean', theme: 'auto', font: 'm', accent: '', home: 'today', folded: [], cards: [], cardFold: {} };

function load(): Device {
  try { const j = JSON.parse(localStorage.getItem(KEY) || '{}'), look = LOOKS.some(l => l[0] === j.look) ? j.look : DEF.look;
    // 모양을 고르기 전에 저장된 인주색은 그때의 기본값이었으므로 모양의 기본색을 따르게 둔다
    const accent = !j.look && j.accent === 'inju' ? '' : ACCENTS.some(a => a[0] === j.accent) ? j.accent : DEF.accent;
    return { look, theme: THEMES.some(t => t[0] === j.theme) ? j.theme : DEF.theme, font: FONTS.some(f => f[0] === j.font) ? j.font : DEF.font, accent, home: typeof j.home === 'string' && j.home ? j.home : DEF.home, folded: Array.isArray(j.folded) ? j.folded.filter((x: unknown) => typeof x === 'string') : [],
      cards: Array.isArray(j.cards) ? j.cards.filter((x: unknown) => typeof x === 'string') : [], cardFold: j.cardFold && typeof j.cardFold === 'object' ? Object.fromEntries(Object.entries(j.cardFold).filter(([, v]) => typeof v === 'boolean')) as Record<string, boolean> : {} };
  } catch { return { ...DEF, folded: [], cards: [], cardFold: {} }; }
}
let cur: Device | null = null;
const subs = new Set<() => void>();
export const device = (): Device => cur ??= load();
// 지금 쓰는 강조색: 고른 색이 없으면 모양의 기본색
export const accentOf = (d: Device) => d.accent || LOOK_ACCENT[d.look];
// 고른 값을 문서에 적용한다. 모양과 색과 글자 크기는 base.css와 clean.css의 토큰이 이 표시를 보고 바꾼다
// 강조색 표시는 한지 모양의 인주색(바탕 토큰 그대로)일 때만 뺀다. 깔끔 모양은 늘 강조색 표시로 색을 받는다
export function applyDevice() {
  if (typeof document === 'undefined') return;
  const d = device(), root = document.documentElement, set = (k: string, v: string | null) => { if (v) root.dataset[k] = v; else delete root.dataset[k]; }, ac = accentOf(d);
  set('look', d.look); set('theme', d.theme === 'auto' ? null : d.theme); set('font', d.font === 'm' ? null : d.font); set('accent', d.look === 'hanji' && ac === 'inju' ? null : ac);
  // 브라우저 테두리 색(아이폰의 상태 막대)도 고른 모양과 밝기를 따른다
  const [light, dark] = LOOK_BAR[d.look];
  document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach(m => { m.content = d.theme === 'auto' ? (/dark/.test(m.media) ? dark : light) : d.theme === 'dark' ? dark : light; });
}
export function setDevice(p: Partial<Device>) {
  const prev = device();
  // 모양을 바꿀 때 강조색이 앞 모양의 기본색이었으면 새 모양의 기본색을 따르게 한다
  if (p.look && p.look !== prev.look && p.accent === undefined && accentOf(prev) === LOOK_ACCENT[prev.look]) p = { ...p, accent: '' };
  cur = { ...prev, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(cur)); } catch { /* 저장소를 못 쓰면 이번 실행 동안만 */ }
  applyDevice(); subs.forEach(f => f());
}
// 메뉴의 묶음(기록, 작품, 일 따위)을 접거나 편다. 접어 둔 묶음은 이 기기에 기억한다
export const toggleFold = (group: string) => { const f = device().folded; setDevice({ folded: f.includes(group) ? f.filter(x => x !== group) : [...f, group] }); };
export const useDevice = (): Device => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, device);

// 화면마다의 작은 선택(재료의 보관 고르기, 검색 결과 순서, 펼쳐 둔 시뮬레이션)을 이 기기에 적어 둔다. 보는 방법은 새로 고쳐도 남고,
// 보고 있던 자리(가계부와 캘린더의 달, 고른 태그, 검색어)는 화면 쪽에서 앱을 닫기 전까지만 기억한다
export function recall<T>(key: string, def: T): T { try { const v = localStorage.getItem('jachwi-' + key); return v == null ? def : JSON.parse(v) as T; } catch { return def; } }
export function remember(key: string, value: unknown) { try { localStorage.setItem('jachwi-' + key, JSON.stringify(value)); } catch { /* 저장소를 못 쓰면 이번 실행 동안만 */ } }
