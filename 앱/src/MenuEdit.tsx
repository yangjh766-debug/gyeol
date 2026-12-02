// 메뉴를 쓰는 자리에서 바로 정리하기: 묶음(매일, 작품, 생활 따위)의 순서, 묶음 안 종류의 순서, 숨기기.
// 넓은 화면의 옆 막대에서는 묶음 머리나 종류 줄을 끌어 옮기고, 메뉴 편집 상태에서는 위아래 버튼과 숨기기 버튼으로 한다(터치와 키보드).
// 저장하는 값은 설정 화면과 같다: 종류 순서 nav.order, 숨긴 종류 nav.hidden, 묶음 순서 nav.groups(모두 동기화되는 설정). 접어 둔 묶음은 기기에 둔다(device.ts).
// 계산은 prefs.ts(dropAt, moveGroup, moveInOrder)에 있고 시험한다. 이미 기록이 있는 사람의 메뉴는 사용자가 직접 옮길 때만 바뀐다.
import { PointerEvent as RPointerEvent, useState } from 'react';
import { Kind } from './model';
import { dropAt, exploreHidden, exploreToggle, menuHidden, menuPatch, moveGroup, OFF_MENU, prefsOf, sortByOrder } from './prefs';
import { allRecs, kindList, S, saveNav, useV } from './store';
import { HIDDEN_NEW_DAYS, hiddenNew } from './start';
import { recall, remember } from './device';
import { Ico, openDrill, setUI, vt } from './ui';

export const setMenuEdit = (on: boolean) => setUI({ menuEdit: on });
// 모든 종류의 지금 차례(정해 둔 순서, 없는 것은 원래 차례로 뒤). 순서를 바꿀 때 이 목록을 고쳐 nav.order에 적는다
const allIds = () => sortByOrder(kindList().filter(k => !k.sub), prefsOf(S.settings).order).map(k => k.id); // 기록 안의 표는 메뉴에 없다

// 종류 하나를 같은 묶음의 보이는 이웃과 자리를 바꾼다. shown은 지금 메뉴에 보이는 그 묶음의 종류들
export function moveKindBy(id: string, shown: string[], dir: 1 | -1) { const j = shown.indexOf(id) + dir; if (j < 0 || j >= shown.length) return; vt(() => saveNav({ order: dropAt(allIds(), id, shown[j], dir === 1) })); }
export function moveGroupBy(g: string, shown: string[], dir: 1 | -1) { vt(() => saveNav({ groups: moveGroup(prefsOf(S.settings).groups, shown, g, dir) })); }
export function toggleHidden(id: string) { const p = prefsOf(S.settings); saveNav(menuPatch(p, id, menuHidden(p, id))); }

/* ---------- 끌어서 옮기기(마우스와 펜) ----------
   6px보다 적게 움직이고 놓으면 누르기로 보고 그대로 둔다(종류로 가기, 묶음 접기). 끄는 동안 놓일 자리에 선이 보인다.
   종류는 같은 묶음 안에서만, 묶음은 묶음끼리 옮긴다. 터치 화면은 끌기 대신 메뉴 편집을 쓴다(스크롤과 부딪히지 않게) */
export function dragStart(e: RPointerEvent<HTMLElement>, type: 'kind' | 'group', id: string, group: string) {
  if (e.button !== 0 || e.pointerType === 'touch') return;
  const el = type === 'group' ? e.currentTarget.closest<HTMLElement>('.ng') : e.currentTarget, nav = e.currentTarget.closest<HTMLElement>('.nav');
  if (!el || !nav) return;
  const y0 = e.clientY, x0 = e.clientX; let on = false, drop: { ref: string; after: boolean; el: HTMLElement } | null = null;
  const items = () => [...nav.querySelectorAll<HTMLElement>(type === 'group' ? '.ng[data-g]' : `[data-dk="kind"][data-g="${CSS.escape(group)}"]`)].filter(x => x !== el);
  const clear = () => nav.querySelectorAll('[data-drop]').forEach(x => x.removeAttribute('data-drop'));
  const move = (ev: PointerEvent) => {
    if (!on) { if (Math.hypot(ev.clientX - x0, ev.clientY - y0) < 6) return; on = true; el.setAttribute('data-drag', ''); nav.setAttribute('data-dragging', ''); }
    ev.preventDefault(); el.style.translate = `0 ${ev.clientY - y0}px`;
    const list = items(); if (!list.length) return;
    // 포인터 높이와 가장 가까운 줄을 찾고, 그 줄의 가운데보다 아래면 뒤에, 위면 앞에 놓는다
    let best = list[0], bd = Infinity; for (const x of list) { const r = x.getBoundingClientRect(), d = ev.clientY < r.top ? r.top - ev.clientY : ev.clientY > r.bottom ? ev.clientY - r.bottom : 0; if (d < bd) { bd = d; best = x; } }
    const r = best.getBoundingClientRect(), after = ev.clientY > r.top + r.height / 2, ref = (type === 'group' ? best.dataset.g : best.dataset.kid) || '';
    if (drop?.el !== best || drop.after !== after) { clear(); best.setAttribute('data-drop', after ? 'after' : 'before'); drop = { ref, after, el: best }; }
  };
  const end = (commit: boolean) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel); removeEventListener('keydown', esc, true);
    clear(); el.removeAttribute('data-drag'); el.style.translate = ''; nav.removeAttribute('data-dragging');
    if (!on) return;
    // 끈 뒤에 따라오는 누르기는 막는다(종류로 가거나 묶음이 접히지 않게)
    const stop = (c: MouseEvent) => { c.preventDefault(); c.stopPropagation(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, { capture: true }), 0);
    if (!commit || !drop) return;
    const p = prefsOf(S.settings);
    if (type === 'group') { const next = dropAt(p.groups, id, drop.ref, drop.after); if (next !== p.groups) saveNav({ groups: next }); }
    else { const ids = allIds(), next = dropAt(ids, id, drop.ref, drop.after); if (next !== ids) saveNav({ order: next }); }
  };
  const up = () => end(true), cancel = () => end(false), esc = (k: KeyboardEvent) => { if (k.key === 'Escape' && on) { k.stopPropagation(); end(false); } };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel); addEventListener('keydown', esc, true);
}

/* ---------- 메뉴 편집 상태의 버튼 ---------- */
// 위아래 버튼 둘. 끝에 있으면 그쪽 버튼을 끈다
export function UpDown({ name, first, last, onMove }: { name: string; first: boolean; last: boolean; onMove: (dir: 1 | -1) => void }) {
  return <span className="med-b"><button className="med-i" aria-label={`${name} 위로 이동`} disabled={first} onClick={() => onMove(-1)}><Ico k="up" /></button><button className="med-i" aria-label={`${name} 아래로 이동`} disabled={last} onClick={() => onMove(1)}><Ico k="down" /></button></span>;
}
export function HideButton({ k }: { k: Kind }) {
  const off = isHidden(k.id);
  return <button className="med-i" aria-pressed={!off} aria-label={`${k.name} ${off ? '보이기' : '숨기기'}`} title={off ? '숨김, 눌러서 표시' : '눌러서 숨기기'} onClick={() => toggleHidden(k.id)}><Ico k={off ? 'eyeoff' : 'eye'} /></button>;
}
export const isHidden = (id: string) => menuHidden(prefsOf(S.settings), id);
// 찾아보기 묶음(인사이트, 검색, 태그, PARA, 사람과 장소, 온톨로지)의 숨기기 버튼. 숨겨도 주소와 단축키(검색의 ⌘⇧K)로는 열린다
export function ExploreHide({ route, name }: { route: string; name: string }) {
  const off = exploreHidden(prefsOf(S.settings).hidden, route);
  return <button className="med-i" aria-pressed={!off} aria-label={`${name} ${off ? '보이기' : '숨기기'}`} title={off ? '숨김, 눌러서 표시' : '눌러서 숨기기'} onClick={() => saveNav({ hidden: exploreToggle(prefsOf(S.settings).hidden, route) })}><Ico k={off ? 'eyeoff' : 'eye'} /></button>;
}
// 찾아보기의 항목이 메뉴에 나올 수 있는지: PARA, 사람과 장소, 온톨로지는 관련 기록이 있을 때만
export const exploreOn = (route: string, on: { para: () => boolean; people: () => boolean; ontology: () => boolean }): boolean => route === 'para' ? on.para() : route === 'people' ? on.people() : route === 'ontology' ? on.ontology() : true;

/* ---------- 숨긴 종류에 새 기록 ----------
   메뉴에서 꺼 둔 종류에 빠른 입력이나 아이폰 단축어로 기록이 들어오면 메뉴 아래에 한 줄로 알린다(계산은 start.ts의 hiddenNew).
   누르면 그 기록 목록이 열리고, 본 때를 이 기기에 적어 더 새 기록이 올 때까지 줄을 감춘다. 기록은 검색에서도 찾을 수 있다.
   사람과 장소(OFF_MENU), 클로드 요청, 수신함, 핵심 3가지, 반복 업무는 메뉴 밖에서 다루므로 세지 않는다 */
const NOT_COUNTED = ['ask', 'stress', 'inbox', 'focus', 'wpack', 'event', 'file']; // 일정은 메뉴에 숨겨져 있어도 캘린더 화면에서 만들고 본다
export function HiddenNewLine() {
  useV(); const [seen, setSeen] = useState(() => recall<number>('hidnew-seen', 0)), p = prefsOf(S.settings);
  const off = new Set(kindList().filter(k => !k.hidden && !k.sub && !NOT_COUNTED.includes(k.id) && !OFF_MENU.includes(k.id) && menuHidden(p, k.id)).map(k => k.id));
  if (!off.size) return null;
  const list = hiddenNew(allRecs(), off, Math.max(seen, Date.now() - HIDDEN_NEW_DAYS * 86400000)); if (!list.length) return null;
  const names = [...new Set(list.map(r => S.kinds.get(r.kind)?.name || r.kind))].join(', ');
  return <button className="hnew" aria-label={`숨긴 종류에 새 기록 ${list.length}건 보기`} onClick={e => { openDrill({ title: '숨긴 종류의 새 기록', ids: list.map(r => r.id), note: `${names}. 메뉴에서 꺼 둔 종류이며, 메뉴 편집에서 다시 켤 수 있습니다` }, e); const t = Date.now(); remember('hidnew-seen', t); setSeen(t); }}>
    <Ico k="eyeoff" /><span>숨긴 종류에 새 기록 {list.length.toLocaleString('ko-KR')}건</span></button>;
}
