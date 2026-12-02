// 앱의 상태. 메모리의 사본이 원본 역할을 하고, 바뀔 때마다 기기 저장소에 적은 뒤 서버와 맞춘다.
import { useEffect, useState, useSyncExternalStore } from 'react';
import * as db from './db';
import { builtinKinds, isDone, josa, Kind, Prop, Rec, today, uid } from './model';
import { prefsOf } from './prefs';
import { computeRollups, RollVal } from './rollup';
import { moveProps } from './move';
import { linkIndex, LinkIndex, mentionIndex, MentionIndex, movedSet, renameLinks } from './zettel';
import { TitleEntry, titleIndex } from './linkops';
import { Agenda, agendaOf } from './plan';
import { sendPatch } from './inbox';
import { PARA_KINDS, placeOptions } from './para';
import { workKinds } from './work';
import { convertValue, Edit, mergeBuiltin } from './schema';
import { computeFormulas } from './formula';
import type { PropType } from './model';
import { projectIndex, ProjIx, upgradeWorkKind } from './workday';
import { hasRelations, nameIndex, NameIndex, relationIndex, RelIndex, relationsOf, renameRefs } from './relations';
import type { RelLook } from './query';
import { allSugs, Known, knownNames, OpenSug, SugCtx } from './relfill';
import type { DateEnv } from './query';
import { KnowCache, knowRows } from './knowledge';
import HOL from './holidays.json';
import type { Fav, Settings } from './prefs';
import { favItems, FavItem, liveFavs, tableList, TableRow } from './fav';
import { calIndex, CalIndex, Space } from './calendar';
import { nextNote, repeatFollow } from './repeat';
import { cascadeIds, ChildIndex, childIndex, foldRows, PARENT, rowCount, rowsIn, tableIds, TABLES } from './rectable';
import { PullState, pullStateOf } from './pull';
import { dirOptions, DocsState, docsStateOf, DocStats, docStats, FILE_KIND } from './docs';
import { SweepState, sweepStateOf, tagInbox as tagInboxOf } from './sweep';

export type { Settings };
export const S = {
  recs: new Map<string, Rec>(), kinds: new Map<string, Kind>(),
  settings: { holidays: HOL as [string, string][], budget: null, updatedAt: 0 } as Settings,
  owner: 'me', ready: false,
};
let version = 0;
const subs = new Set<() => void>();
const sub = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const bump = () => { version++; subs.forEach(f => f()); };
export const useV = () => useSyncExternalStore(sub, () => version);

// 파생 목록은 판이 바뀔 때 한 번만 만든다
const EMPTY: Rec[] = [];
let cv = -1, all: Rec[] = [], byKind = new Map<string, Rec[]>(), hol = new Set<string>();
function derive() {
  if (cv === version) return; cv = version; all = []; byKind = new Map();
  for (const r of S.recs.values()) { if (r.deleted) continue; all.push(r); let a = byKind.get(r.kind); if (!a) byKind.set(r.kind, a = []); a.push(r); }
  // 다른 종류의 기록 제목을 선택지로 쓰는 속성은 여기서 선택지를 채운다
  // PARA의 속한 곳(paraIn)은 업무 프로젝트 제목에 이미 쓴 영역과 주제의 이름을 더한다(표의 칸과 필터에서도 고를 수 있게)
  let places: string[] | null = null;
  for (const k of S.kinds.values()) for (const p of k.props) if (p.from) p.options = p.key === 'paraIn' ? (places ??= placeOptions(PARA_KINDS.flatMap(id => byKind.get(id) || []), (byKind.get(p.from) || []).map(r => r.title))) : [...new Set((byKind.get(p.from) || []).map(r => r.title).filter(Boolean))];
  // 파일 종류의 폴더 속성은 지금 있는 기록의 폴더로 선택지를 채운다(그룹과 필터에서 고를 수 있게. docs.ts)
  const fdir = S.kinds.get(FILE_KIND)?.props.find(p => p.key === 'dir' && p.type === 'select'); if (fdir) fdir.options = dirOptions(byKind.get(FILE_KIND) || []);
  hol = new Set(S.settings.holidays.map(h => h[0]));
}
export const allRecs = () => { derive(); return all; };
// [[제목]] 연결의 색인과 연결 안 된 언급을 찾을 제목 목록. 판이 바뀔 때 처음 쓰는 곳에서 한 번만 만든다(기록 창, 연결 지도, 인사이트가 함께 쓴다)
let lv = -1, lix: LinkIndex | null = null, mv = -1, mix: MentionIndex | null = null;
export const linksNow = (): LinkIndex => { derive(); if (lv !== version || !lix) { lv = version; lix = linkIndex(all); } return lix; };
// 프로젝트의 색인(업무, 결정 기록, 회의록). 프로젝트 화면과 오늘 화면의 업무 카드가 함께 쓰고, 판마다 한 번만 만든다
let pv = -1, pix: ProjIx | null = null;
export const projectsNow = (): ProjIx => { const ix = linksNow(); if (pv !== version || !pix) { pv = version; pix = projectIndex(all, ix); } return pix; };
// 메모로 옮긴 출처(스크랩과 자료실)의 id. 판마다 한 번만 만든다
let sv = -1, moved: Set<string> | null = null;
export const movedNow = (): Set<string> => { const ix = linksNow(); if (sv !== version || !moved) { sv = version; moved = movedSet(ix); } return moved; };
// 관계 색인(relations.ts): 제목을 값으로 쓰는 속성, 본문 연결, 숨은 값의 id, 기간으로 잇는 계산 칸을 한 모양으로 모은다. 기록 창의 관계 칸과 온톨로지 화면이 함께 쓰고, 판마다 한 번만 만든다
let xv = -1, xix: RelIndex | null = null;
export const relationsNow = (): RelIndex => { const lx = linksNow(); if (xv !== version || !xix) { xv = version; xix = relationIndex(all, S.kinds, lx, dateEnv(), prefsOf(S.settings).alias); } return xix; };
// 메뉴에 온톨로지를 보일지: 색인을 만들지 않고 관계 하나를 찾으면 멈춘다
let hv = -1, hasRel = false;
export const relationsOn = (): boolean => { derive(); if (hv !== version) { hv = version; hasRel = hasRelations(all, S.kinds, prefsOf(S.settings).alias); } return hasRel; };
// 사람과 장소의 이름 색인. 합친 이름(설정의 alias)을 따른다
let nv = -1, nix: NameIndex | null = null;
export const namesNow = (): NameIndex => { derive(); if (nv !== version || !nix) { nv = version; nix = nameIndex(all, S.kinds, prefsOf(S.settings).alias); } return nix; };
// 표의 관계 조건(query.ts의 REL_KEY)이 쓰는 조회: 기록마다 이어진 기록의 id. 필요한 기록만 계산해 판마다 모아 둔다(클로드 요청과 속도 시험 기록은 뺀다)
let lkv = -1, lk: RelLook | null = null;
export const relLook = (): RelLook => {
  const ix = relationsNow(); if (lkv === version && lk) return lk; lkv = version; const m = new Map<string, Set<string>>();
  return lk = { of: id => { let s = m.get(id); if (!s) { s = new Set(); for (const x of relationsOf(ix, id)) { const r = ix.byId.get(x.id); if (r && r.kind !== 'ask' && r.kind !== 'stress') s.add(x.id); } m.set(id, s); } return s; } };
};
// 관계 제안(relfill.ts): 아는 이름의 목록과 계산에 쓰는 값. 판마다 한 번 만든다
let gv = -1, gk: Known | null = null;
export const sugCtx = (): SugCtx => { const ni = namesNow(), ix = relationsNow(); if (gv !== version || !gk) { gv = version; gk = knownNames(ni, all, S.kinds); } return { kinds: S.kinds, known: gk, ix, alias: prefsOf(S.settings).alias }; };
// 결재함에 올릴 관계 제안: 기록의 숨은 값(sug)에 둔 것 가운데 아직 열려 있는 것
let qv = -1, qs: { rec: Rec; sugs: OpenSug[] }[] = [];
export const sugInbox = (): { rec: Rec; sugs: OpenSug[] }[] => { derive(); if (qv !== version) { qv = version; const has = all.filter(r => Array.isArray(r.props.sug) && r.props.sug.length); qs = has.length ? allSugs(has, sugCtx(), false) : []; } return qs; };
// 결재함에 올릴 태그 제안(sweep.ts): 주기 정리가 기록의 숨은 값(tagSug)에 둔 것 가운데 아직 열려 있는 것. 판마다 한 번 만든다
let tqv = -1, tq: { rec: Rec; tags: string[] }[] = [];
export const tagInbox = (): { rec: Rec; tags: string[] }[] => { derive(); if (tqv !== version) { tqv = version; tq = tagInboxOf(all, S.kinds); } return tq; };
// 지식 표의 줄(knowledge.ts): 메모, 스크랩, 자료실, 책에 연결 수와 메모로 옮김 따위를 계산해 넣은 사본. 판마다(날이 바뀌어도) 한 번만 만들고, 값이 그대로인 줄은 앞 판의 객체를 그대로 쓴다
let kv = -1, kday = '', krows: Rec[] = [], kcache: KnowCache | undefined;
export const knowNow = (): Rec[] => {
  const rel = relationsNow(), T = today();
  if (kv !== version || kday !== T) { kv = version; kday = T; const r = knowRows(all, { rel, moved: movedNow(), revisit: prefsOf(S.settings).revisit, today: T }, kcache); krows = r.rows; kcache = r.cache; }
  return krows;
};
// [[ 자동 완성이 찾는 제목(linkops.ts). 연결을 쓰기 시작했을 때 처음 부르는 곳에서 판마다 한 번 만든다(기록마다 소문자와 초성은 기록 객체를 열쇠로 한 번만 만든다)
let tv = -1, tix: TitleEntry[] = [];
export const titlesNow = (): TitleEntry[] => { derive(); if (tv !== version) { tv = version; tix = titleIndex(all); } return tix; };
// 기록 안의 표(rectable.ts): 부모별 줄 색인. 판마다 한 번 만든다(1만 건에서도 표 종류의 기록만 모은다)
let cxv = -1, cix: ChildIndex = new Map();
export const childrenNow = (): ChildIndex => { derive(); if (cxv !== version) { cxv = version; cix = childIndex(all, S.kinds); } return cix; };
export const rowsOf = (parent: string, kind: string): Rec[] => rowsIn(childrenNow(), parent, kind);
export const rowTotal = (parent: string): number => rowCount(childrenNow(), parent);
// 표의 줄과 파일 기록(폴더의 문서, docs.ts)을 뺀 기록(오늘 화면의 오늘 작성한 기록, 인사이트). 줄은 부모 기록 안에서 보이고 따로 세지 않는다. 파일 기록은 내가 쓴 기록이 아니라 맥의 문서를 넣은 것이라 세지 않는다(검색과 관계에는 나온다)
let mnv = -1, mn: Rec[] = [];
export const mainRecs = (): Rec[] => { derive(); if (mnv !== version) { mnv = version; mn = all.filter(r => r.kind !== FILE_KIND && !S.kinds.get(r.kind)?.sub); } return mn; };
// 표 모아 보기의 목록(fav.ts의 tableList)과 즐겨찾기의 보일 항목(favItems). 판마다 한 번 만든다(부모별 줄 색인을 다시 쓴다)
let tbv = -1, tbl: TableRow[] = [], fvv = -1, fvl: FavItem[] = [];
export const tablesNow = (): TableRow[] => { const ix = childrenNow(); if (tbv !== version) { tbv = version; tbl = tableList(all, ix, S.kinds); } return tbl; };
export const favsNow = (): FavItem[] => { const ix = childrenNow(); if (fvv !== version) { fvv = version; fvl = favItems(prefsOf(S.settings).favs, id => S.recs.get(id), ix, S.kinds); } return fvl; };
// 즐겨찾기를 고칠 때: 지금 보이지 않는 것(지운 기록이나 표)은 이때 함께 정리한다
export function saveFavs(f: (live: Fav[]) => Fav[]) { saveSettings({ favs: f(liveFavs(prefsOf(S.settings).favs, favsNow())) }); }
// 캘린더 화면의 날짜별 색인(calendar.ts). 공간(개인, 업무)마다 판마다 한 번 만든다. 달을 옮길 때는 색인에서 꺼내기만 한다
let cav = -1; const cax = new Map<Space, CalIndex>();
export const calNow = (space: Space): CalIndex => { derive(); if (cav !== version) { cav = version; cax.clear(); } let x = cax.get(space); if (!x) { x = calIndex(all, S.kinds, space); cax.set(space, x); } return x; };
// 메모의 연결 지도가 쓰는 연결 색인: 줄은 점으로 그리지 않고 줄의 연결을 부모 기록의 점에 잇는다
let fv = -1, fix: LinkIndex | null = null;
export const mapLinksNow = (): LinkIndex => { const ix = linksNow(); if (fv !== version || !fix) { fv = version; fix = foldRows(ix, S.kinds); } return fix; };
export const mentionsNow = (): MentionIndex => { derive(); if (mv !== version || !mix) { mv = version; mix = mentionIndex(all, S.kinds); } return mix; };
export const recsOf = (kind: string) => { derive(); return byKind.get(kind) || EMPTY; };
export const holidaySet = () => { derive(); return hol; };
export const kindList = () => [...S.kinds.values()];
// 상대 기간("올해", "이번 달")을 날짜로 바꿀 때 쓰는 값. 가계부의 한 달은 설정의 시작일을 따른다
export const dateEnv = (kind?: string): DateEnv => { const p = prefsOf(S.settings); return { today: today(), weekStart: p.weekStart, ...(kind === 'money' ? { monthStart: p.monthStart } : {}) }; };
// 계산 칸의 값: 판이 바뀔 때 종류마다 한 번만 계산해 모아 둔다(표를 스크롤하는 동안에는 다시 계산하지 않는다).
// 값이 그대로인 기록은 앞 판의 객체를 그대로 돌려줘, 표의 줄이 다시 그려지지 않게 한다
let rv = -1, rday = ''; const rcache = new Map<string, Map<string, Record<string, RollVal>>>(), rold = new Map<string, Map<string, Record<string, RollVal>>>();
// 수식 칸(formula.ts)의 값도 같은 곳에 모은다(칸 id가 계산 칸과 같은 'ru:키' 모양이다)
export function rollupsOf(kindId: string): Map<string, Record<string, RollVal>> | null {
  const k = S.kinds.get(kindId); if (!k?.rollups?.length && !k?.formulas?.length) return null;
  derive(); const T = today();
  if (rv !== version || rday !== T) { rv = version; rday = T; for (const [id, m] of rcache) rold.set(id, m); rcache.clear(); }
  let m = rcache.get(kindId);
  if (!m) {
    m = k.rollups?.length ? computeRollups(recsOf(kindId), k.rollups, recsOf, S.kinds, dateEnv()) : new Map(); if (k.formulas?.length) computeFormulas(recsOf(kindId), k.formulas, T, m as Map<string, Record<string, any>>); const old = rold.get(kindId);
    if (old) for (const [id, v] of m) { const o = old.get(id); if (o) { let same = true; for (const key in v) if (v[key] !== o[key]) { same = false; break; } if (same && Object.keys(o).length === Object.keys(v).length) m.set(id, o); } }
    rcache.set(kindId, m); rold.delete(kindId);
  }
  return m;
}

// 달력에서 가져온 하루치 일정. 서버가 날짜마다 하나씩 저장한 것을 동기화로 받아 기기에 둔다(기기에서는 고치지 않는다). 캘린더 화면이 기간으로 읽으므로 날짜가 늦은 것부터 400일치까지
const agendas = new Map<string, Agenda>();
export const agendaFor = (date: string): Agenda | null => agendas.get(date) || null;
export function setAgenda(d: unknown, keep = true) { setAgendas([d], keep); }
// 여러 날을 한 번에(캘린더 화면의 기간 읽기): 기기 저장소에 한 번만 적고 한 번만 다시 그린다
export function setAgendas(list: unknown[], keep = true) {
  let n = 0;
  for (const d of list) { const a = agendaOf(d), old = a ? agendas.get(a.date) : null; if (!a || (old && old.updatedAt > a.updatedAt)) continue; agendas.set(a.date, a); n++; }
  if (!n) return;
  if (keep) db.put('meta', [...agendas.values()].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 400), 'agenda').catch(() => {});
  bump();
}

// 끌어오기의 상태(pull.ts): 카드 문자와 메모 앱에서 마지막으로 가져온 때와 건수. 서버가 적은 것을 동기화로 받아 기기에 둔다(기기에서는 고치지 않는다. 샘플 판만 직접 적는다)
const pulls = new Map<string, PullState>();
export const pullOf = (id: 'sms' | 'notes'): PullState | null => pulls.get(id) || null;
// 폴더의 문서 넣기의 상태(docs.ts): 마지막으로 훑은 때와 결과, 온톨로지 파일을 내보낸 때. 서버가 pull 문서(id는 docs)로 적은 것을 동기화로 받아 기기에 둔다(기기에서는 고치지 않는다)
let dstate: DocsState | null = null;
export const docsNow = (): DocsState | null => dstate;
export function setDocsState(d: unknown, keep = true) { const s = docsStateOf(d); if (!s || (dstate && dstate.updatedAt > s.updatedAt)) return; dstate = s; if (keep) db.put('meta', s, 'docstate').catch(() => {}); bump(); }
// 문서 수, 규칙 단계까지 읽은 수, 클로드가 읽은 수 따위. 판마다 한 번 센다
let dsv = -1, dstats: DocStats = { docs: 0, read: 0, claude: 0, todo: 0, redo: 0, gone: 0, nameOnly: 0 };
export const docStatsNow = (): DocStats => { derive(); if (dsv !== version) { dsv = version; dstats = docStats(byKind.get(FILE_KIND) || []); } return dstats; };
// 주기 정리의 상태(sweep.ts): 마지막으로 돈 때와 결과 한 문장, 건수. 서버가 pull 문서(id는 sweep)로 적은 것을 동기화로 받아 기기에 둔다(기기에서는 고치지 않는다)
let swstate: SweepState | null = null;
export const sweepNow = (): SweepState | null => swstate;
export function setSweepState(d: unknown, keep = true) { const s = sweepStateOf(d); if (!s || (swstate && swstate.updatedAt > s.updatedAt)) return; swstate = s; if (keep) db.put('meta', s, 'sweepstate').catch(() => {}); bump(); }
// 작업 기록 창구(worklog.ts)에 Claude Code가 마지막으로 연결한 때. 서버가 pull 문서(id는 worklink)로 적은 것을 동기화로 받는다
let wlAt = 0;
export const workLinkAt = (): number => wlAt;
export function setPull(d: unknown, keep = true) {
  if ((d as any)?.id === 'worklink') { const at = Number((d as any).at) || 0; if (at > wlAt) { wlAt = at; if (keep) db.put('meta', { id: 'worklink', at, updatedAt: at }, 'worklink').catch(() => {}); bump(); } return; }
  if ((d as any)?.id === 'docs') return setDocsState(d, keep);
  if ((d as any)?.id === 'sweep') return setSweepState(d, keep);
  const s = pullStateOf(d), old = s ? pulls.get(s.id) : null; if (!s || (old && old.updatedAt > s.updatedAt)) return;
  pulls.set(s.id, s); if (keep) db.put('meta', [...pulls.values()], 'pull').catch(() => {});
  bump();
}

// 서버와 맞출 것 표시
export type DocType = 'rec' | 'kind' | 'settings' | 'blob' | 'agenda' | 'pull';
const gens = new Map<string, number>();
let onDirty: () => void = () => {};
export const setDirtyHook = (f: () => void) => { onDirty = f; };
export const dirtyGen = (key: string) => gens.get(key) || 0;
function dirty(type: DocType, id: string) { const k = type + ':' + id; gens.set(k, (gens.get(k) || 0) + 1); db.put('dirty', 1, k).catch(() => {}); onDirty(); }
const fail = (e: unknown) => { console.error(e); showToast('기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요.'); };
function persist(r: Rec, sync = true) { db.put('recs', r).catch(fail); if (sync) dirty('rec', r.id); }

// 업무 공간의 종류는 기본 종류가 아니어서 저장된 것을 쓴다. 새 판에서 생긴 속성과 상태, 고친 적 없는 계산 칸만 채운다(workday.ts의 upgradeWorkKind. 저장하지 않고 메모리에서만)
const workDefs = new Map(workKinds(0).map(k => [k.id, k]));
const withDefaults = (k: Kind): Kind => upgradeWorkKind(k, workDefs.get(k.id));
// 업무 공간을 이미 만든 사람에게 새 판에서 생긴 업무 종류(반복 업무)를 메모리에만 채운다. 메뉴에는 기록이 생긴 뒤에만 보이고(pages.tsx의 LAZY), 처음 기록을 만들 때 저장한다(keepKind)
function fillWorkKinds() { if (![...S.kinds.values()].some(k => k.space === 'work')) return; for (const d of workDefs.values()) if (!S.kinds.has(d.id)) S.kinds.set(d.id, d); }
export function keepKind(id: string) { const k = S.kinds.get(id); if (k && !k.builtin && k.updatedAt === 0) saveKind(k); }
export async function init() {
  const [recs, kinds, settings, days, pl] = await Promise.all([db.getAll<Rec>('recs'), db.getAll<Kind>('kinds'), db.get<Settings>('meta', 'settings'), db.get<unknown[]>('meta', 'agenda').catch(() => null), db.get<unknown[]>('meta', 'pull').catch(() => null)]);
  for (const d of Array.isArray(days) ? days : []) { const a = agendaOf(d); if (a) agendas.set(a.date, a); }
  for (const d of Array.isArray(pl) ? pl : []) { const x = pullStateOf(d); if (x) pulls.set(x.id, x); }
  dstate = docsStateOf(await db.get<unknown>('meta', 'docstate').catch(() => null));
  swstate = sweepStateOf(await db.get<unknown>('meta', 'sweepstate').catch(() => null));
  wlAt = Number((await db.get<any>('meta', 'worklink').catch(() => null))?.at) || 0;
  const defs = builtinKinds();
  for (const k of defs) S.kinds.set(k.id, k);
  // 업무 공간의 종류는 만든 차례(업무, 프로젝트, 회사, 결정 기록)로 둔다. 기기 저장소는 id 순서로 돌려주므로 다시 열 때마다 메뉴 순서가 뒤집히지 않게 맞춘다
  const wo = [...workDefs.keys()], at = (k: Kind) => { const i = wo.indexOf(k.id); return i < 0 ? wo.length : i; };
  for (const k of [...kinds].sort((a, b) => at(a) - at(b))) { const d = defs.find(x => x.id === k.id); S.kinds.set(k.id, d ? mergeBuiltin(k, d) : withDefaults(k)); }
  fillWorkKinds();
  for (const r of recs) S.recs.set(r.id, r);
  if (settings) S.settings = settings;
  S.ready = true; bump();
}

// 되돌리기
const undoStack: (() => void)[] = [];
// 다시 실행(2026-12-02, 사용자 요청: 실행 취소를 되돌리는 단축키): 실행 취소가 바꾼 기록과 종류와 설정을 취소하기 전의 모습으로 돌려놓는다.
// 실행 취소가 무엇을 바꾸는지는 일마다 다르므로, 돌리기 전과 뒤의 기록 목록을 견주어 달라진 것만 기억한다(기록 객체는 고칠 때마다 새로 만들므로 같은 객체인지로 견준다).
// 새로 무엇을 하면(pushUndo) 다시 실행할 것은 비운다. 기기의 화면 상태(필터, 정렬)는 다시 실행이 돌려놓지 않는다
const redoStack: (() => void)[] = [];
export const pushUndo = (f: () => void) => { undoStack.push(f); if (undoStack.length > 40) undoStack.shift(); redoStack.length = 0; };
function withInverse(f: () => void): (() => void) | null {
  const recs0 = new Map(S.recs), kinds0 = new Map(S.kinds), set0 = S.settings, keepRedo = [...redoStack], n = undoStack.length;
  f(); undoStack.length = Math.min(undoStack.length, n); redoStack.length = 0; redoStack.push(...keepRedo); // 돌리는 동안 쌓인 실행 취소는 버리고, 다시 실행할 것은 그대로 둔다
  const rc = [...new Set([...recs0.keys(), ...S.recs.keys()])].filter(id => recs0.get(id) !== S.recs.get(id)), kc = [...new Set([...kinds0.keys(), ...S.kinds.keys()])].filter(id => kinds0.get(id) !== S.kinds.get(id)), sc = set0 !== S.settings;
  if (!rc.length && !kc.length && !sc) return null;
  return () => { const t = Date.now();
    for (const id of rc) { const b = recs0.get(id), c = S.recs.get(id); if (b) { const r: Rec = { ...b, updatedAt: t }; S.recs.set(id, r); persist(r); } else if (c) { const r: Rec = { ...c, deleted: true, updatedAt: t }; S.recs.set(id, r); persist(r); } }
    for (const id of kc) { const k = kinds0.get(id); if (k) saveKind({ ...k }); }
    if (sc) saveSettings({ ...set0 }); };
}
export function undo() { const f = undoStack.pop(); if (!f) return; const inv = withInverse(f); if (inv) { redoStack.push(inv); if (redoStack.length > 40) redoStack.shift(); } bump(); showToast('실행을 취소했습니다'); }
export function redo() { const f = redoStack.pop(); if (!f) { showToast('다시 실행할 것이 없습니다'); return; } const inv = withInverse(f); if (inv) undoStack.push(inv); bump(); showToast('다시 실행했습니다'); }

// 여러 기록을 한 번에 고치고, 실행 취소 한 번으로 모두 되돌린다(요리 완료처럼 재료와 메뉴와 장보기가 함께 바뀌는 일)
export function batchEdit(f: () => void) {
  const before = new Map(S.recs), n = undoStack.length; f(); undoStack.length = Math.min(undoStack.length, n);
  const changed = [...S.recs].filter(([id, r]) => before.get(id) !== r).map(x => x[0]);
  if (changed.length) pushUndo(() => { for (const id of changed) { const b = before.get(id), c = S.recs.get(id)!, r: Rec = b ? { ...b, updatedAt: Date.now() } : { ...c, deleted: true, updatedAt: Date.now() }; S.recs.set(id, r); persist(r); } });
}
function defaults(kind: string): Record<string, any> {
  const o: Record<string, any> = {};
  for (const p of S.kinds.get(kind)?.props || []) o[p.key] = p.type === 'tags' || p.type === 'rel' ? [] : p.type === 'check' ? false : null;
  return o;
}
// space: 기록을 만든 공간(일정처럼 두 공간에서 함께 쓰는 종류만 'work'를 적는다. 없으면 home)
export interface RecInput { title?: string; body?: string; props?: Record<string, any>; photos?: string[]; sample?: boolean; space?: 'home' | 'work' }
export function addRec(kind: string, d: RecInput = {}, opts: { undo?: boolean } = {}): Rec {
  keepKind(kind); // 메모리에만 채워 둔 업무 종류(반복 업무)는 처음 기록을 만들 때 저장한다
  const now = Date.now();
  const r: Rec = { id: uid(), kind, title: d.title || '', body: d.body || '', props: { ...defaults(kind), ...d.props }, photos: d.photos || [], createdAt: now, updatedAt: now, owner: S.owner, space: d.space || 'home', ...(d.sample ? { sample: true } : {}) };
  S.recs.set(r.id, r); persist(r);
  if (opts.undo !== false) pushUndo(() => delRec(r.id, { undo: false }));
  bump(); return r;
}
// 완료한 때(숨은 값 doneAt, 2026-12-02): 할 일과 업무의 상태가 완료로 바뀌는 순간을 적고, 완료를 되돌리면 지운다. 모든 할 일의 「한 일」이 언제 끝냈는지 보이는 데 쓴다.
// 클로드가 도구로 완료한 것처럼 이 값이 없는 기록은 마지막으로 고친 때를 쓴다(AllTodo.tsx의 doneTime)
function stampDone(o: Rec, n: Rec): Rec {
  if (n.kind !== 'todo' && n.kind !== 'wtask') return n;
  const k = S.kinds.get(n.kind), was = isDone(k, o), now = isDone(k, n);
  return was === now ? n : { ...n, props: { ...n.props, doneAt: now ? n.updatedAt : null } };
}
export function patchRec(id: string, d: RecInput, opts: { undo?: boolean } = {}) {
  const o = S.recs.get(id); if (!o) return;
  const n: Rec = stampDone(o, { ...o, ...(d.title !== undefined ? { title: d.title } : {}), ...(d.body !== undefined ? { body: d.body } : {}), ...(d.photos ? { photos: d.photos } : {}), ...(d.space ? { space: d.space } : {}), props: d.props ? { ...o.props, ...d.props } : o.props, updatedAt: Date.now() });
  S.recs.set(id, n); persist(n);
  const ex = follow(o, n);
  // 반복 할 일의 다음 할 일이 생기거나 지워졌으면 실행 취소를 늘 남긴다(한 번에 둘 다 돌아간다)
  if (opts.undo || ex.length) pushUndo(() => { const t = Date.now(), b = { ...o, updatedAt: t }; S.recs.set(id, b); persist(b); for (const x of ex) restore(x, t); });
  bump();
}
/* ---------- 반복 할 일(repeat.ts) ----------
   할 일이 완료로 바뀌면 다음 날짜의 할 일을 하나 만들고, 완료를 되돌리면 아직 손대지 않은 다음 할 일을 지운다. patchRec과 patchMany가 부른다.
   함께 바뀐 다른 기록(앞과 뒤)을 돌려줘 실행 취소에 담는다(batchEdit 안이면 batchEdit이 바뀐 기록을 모두 되돌린다). 서버에서 받은 변경(applyRemote)과 실행 취소에는 돌지 않는다 */
interface Side { before: Rec | null; after: Rec }
let pendingNote: string | null = null;
function follow(o: Rec, n: Rec): Side[] {
  if (!n.props.rep) return [];
  const nx = typeof n.props.repNext === 'string' ? S.recs.get(n.props.repNext) : undefined, live = nx && !nx.deleted ? nx : null;
  const f = repeatFollow(o, n, S.kinds.get(n.kind), today(), holidaySet(), live); if (!f) return [];
  const now = Date.now(), out: Side[] = [];
  if (f.add) {
    const r: Rec = { id: uid(), kind: n.kind, title: f.add.title, body: f.add.body, props: f.add.props, photos: [], createdAt: now, updatedAt: now, owner: S.owner, space: n.space };
    S.recs.set(r.id, r); persist(r); out.push({ before: null, after: r });
    note(nextNote(n.title || '할 일', f.date!));
  } else if (f.drop && live) { const t: Rec = { ...live, deleted: true, updatedAt: now }; S.recs.set(t.id, t); persist(t); out.push({ before: live, after: t }); }
  const m: Rec = { ...n, props: { ...n.props, repNext: f.add ? out[0].after.id : null } }; S.recs.set(m.id, m); persist(m);
  return out;
}
// 실행 취소: 새로 만든 다음 할 일은 지우고, 지운 다음 할 일은 되살린다
function restore(x: Side, t: number) { const r: Rec = x.before ? { ...x.before, updatedAt: t } : { ...x.after, deleted: true, updatedAt: t }; S.recs.set(r.id, r); persist(r); }
// 다음 할 일을 만든 것을 알린다. 부른 쪽이 곧바로 띄우는 알림이 있으면 그 뒤에 붙이고, 없으면 따로 띄운다
function note(msg: string) { pendingNote = msg; setTimeout(() => { if (pendingNote) { const m = pendingNote; pendingNote = null; showToast(m, true); } }, 0); }
// 기록 안의 표가 든 기록을 지우면 딸린 줄도 함께 지우고, 실행 취소 한 번으로 함께 돌아온다. 함께 지운 줄의 수를 돌려준다
export function delRec(id: string, opts: { undo?: boolean } = {}): number {
  const o = S.recs.get(id); if (!o) return 0;
  const kids = cascadeIds([id], childrenNow()).map(k => S.recs.get(k)).filter((r): r is Rec => !!r && !r.deleted), now = Date.now();
  const t: Rec = { ...o, deleted: true, updatedAt: now }; S.recs.set(id, t); persist(t);
  for (const k of kids) { const x: Rec = { ...k, deleted: true, updatedAt: now }; S.recs.set(k.id, x); persist(x); }
  if (opts.undo !== false) pushUndo(() => { const tt = Date.now(); for (const b0 of [o, ...kids]) { const b: Rec = { ...b0, updatedAt: tt }; delete b.deleted; S.recs.set(b.id, b); persist(b); } });
  bump(); return kids.length;
}
// 지우려는 기록에 딸린 줄의 수(지우기 전에 알림 문구를 정할 때)
export const cascadeCount = (ids: string[]): number => cascadeIds(ids, childrenNow()).length;
// 기록을 다른 종류로 옮긴다. 제목과 본문과 사진은 그대로 두고, 이름이 같은 속성만 가져간다(move.ts). 실행 취소하면 옮기기 전의 기록으로 돌아간다
export function moveRec(id: string, kindId: string): { kept: string[]; lost: string[] } | null {
  const o = S.recs.get(id), to = S.kinds.get(kindId); if (!o || !to || o.kind === kindId) return null;
  const m = moveProps(o, S.kinds.get(o.kind), to), n: Rec = { ...o, kind: kindId, props: m.props, updatedAt: Date.now() };
  S.recs.set(id, n); persist(n);
  pushUndo(() => { const b = { ...o, updatedAt: Date.now() }; S.recs.set(id, b); persist(b); });
  bump(); return { kept: m.kept, lost: m.lost };
}
// 제목을 바꾼다. 그 제목을 [[옛 제목]]으로 가리키던 기록의 연결(zettel.ts의 renameLinks)과, 그 제목을 값으로 쓰던 속성(업무의 프로젝트, 메모의 속한 곳 따위. relations.ts의 renameRefs)도 함께 바꾸고,
// 실행 취소 한 번으로 모두 되돌린다. 같은 종류에 옛 제목의 기록이 또 있으면 속성 값은 바꾸지 않고 그 수를 skipped로 돌려준다
export function renameRec(id: string, title: string): { links: number; refs: number; skipped: number } {
  const o = S.recs.get(id); if (!o || o.title === title) return { links: 0, refs: 0, skipped: 0 };
  const fix = renameLinks(allRecs(), o.title, title, id), refs = renameRefs(allRecs(), S.kinds, o, title);
  batchEdit(() => { patchRec(id, { title }); for (const f of fix) patchRec(f.id, { body: f.body }); for (const f of refs.fix) patchRec(f.id, { props: f.props }); });
  bump(); return { links: fix.length, refs: refs.fix.length, skipped: refs.skipped };
}
// 제목을 바꾸고 함께 바꾼 것을 알린다(기록 창의 제목과 표의 제목 칸이 함께 쓴다)
export function renameWithToast(id: string, title: string) {
  const r = renameRec(id, title), k = S.kinds.get(S.recs.get(id)?.kind || '')?.name || '기록';
  if (r.skipped) showToast(`제목을 바꿨습니다. 제목이 같은 ${josa(k, '이')} 더 있어 이 제목을 참조하던 기록 ${r.skipped}건의 값은 그대로 두었습니다`, true);
  else if (r.links && r.refs) showToast(`제목을 바꿨습니다. 이 기록을 연결하거나 참조하던 기록의 연결과 값도 함께 바꿨습니다`, true);
  else if (r.refs) showToast(`제목을 바꿨습니다. 이 기록을 참조하던 기록 ${r.refs}건의 값도 함께 바꿨습니다`, true);
  else if (r.links) showToast(`제목을 바꿨습니다. 이 기록을 연결한 기록 ${r.links}건의 연결도 함께 바꿨습니다`, true);
}
// 수신함의 글을 다른 종류로 보낸다. 옮기는 일은 moveRec이 하고, 그 종류에 맞는 값(일기의 본문, 할 일의 상태 따위)을 덧붙인다. 실행 취소 한 번으로 수신함에 돌아온다
// extra: 보내면서 함께 정할 값(메모로 보낼 때 고른 PARA)
export function sendFromInbox(id: string, kindId: string, extra: Record<string, any> = {}): boolean {
  const o = S.recs.get(id); if (!o || !S.kinds.get(kindId) || o.kind === kindId) return false;
  // 손글씨에서 읽은 글을 일기로 보낼 때는 쪽에 적혀 있던 날짜를 그대로 둔다
  const day = kindId === 'diary' && o.props.src === '손글씨' && typeof o.props.date === 'string' && o.props.date ? o.props.date : today();
  batchEdit(() => { if (moveRec(id, kindId)) { const p = sendPatch(kindId, o, day); patchRec(id, { ...(p.title ? { title: p.title } : {}), ...(p.body != null ? { body: p.body } : {}), props: { ...p.props, ...extra } }); } });
  bump(); return S.recs.get(id)?.kind === kindId;
}
// 많은 기록을 한 번에 넣는다(가져오기, 예시, 속도 테스트). sync가 false면 이 기기에만 둔다.
// id를 주면 그 id로 넣는다(예시 데이터에서 핵심 3가지가 할 일을 가리킬 때)
export async function bulkAdd(list: (RecInput & { kind: string; createdAt?: number; id?: string })[], sync = true): Promise<number> {
  const now = Date.now();
  const recs = list.map((d, i): Rec => ({ id: d.id || uid(), kind: d.kind, title: d.title || '', body: d.body || '', props: { ...defaults(d.kind), ...d.props }, photos: d.photos || [], createdAt: d.createdAt ?? now + i, updatedAt: now, owner: S.owner, space: d.space || 'home', ...(d.sample ? { sample: true } : {}) }));
  for (const r of recs) S.recs.set(r.id, r);
  await db.bulkPut('recs', recs);
  if (sync) for (const r of recs) dirty('rec', r.id);
  bump(); return recs.length;
}
export async function removeWhere(pred: (r: Rec) => boolean, sync = true): Promise<number> {
  const ids: string[] = [];
  for (const r of S.recs.values()) if (!r.deleted && pred(r)) ids.push(r.id);
  if (sync) { const now = Date.now(); const ts = ids.map(id => ({ ...S.recs.get(id)!, deleted: true, updatedAt: now })); for (const t of ts) S.recs.set(t.id, t); await db.bulkPut('recs', ts); for (const id of ids) dirty('rec', id); }
  else { for (const id of ids) S.recs.delete(id); await db.bulkDel('recs', ids); }
  bump(); return ids.length;
}
// 여러 기록을 한 번에 고치고 한 번만 다시 그린다. 실행 취소 한 번으로 모두 되돌린다(표에서 여러 줄 고치기, 유형을 바꿀 때 값 바꾸기)
export function patchMany(list: { id: string; props?: Record<string, any>; title?: string }[], undoable = true): number {
  const now = Date.now(), before: Rec[] = [], ex: Side[] = [];
  for (const d of list) { const o = S.recs.get(d.id); if (!o || o.deleted) continue; before.push(o); const n: Rec = stampDone(o, { ...o, ...(d.title !== undefined ? { title: d.title } : {}), props: d.props ? { ...o.props, ...d.props } : o.props, updatedAt: now }); S.recs.set(n.id, n); persist(n); ex.push(...follow(o, n)); }
  if (ex.length > 1 && pendingNote) pendingNote = `반복 할 일 ${ex.filter(x => !x.before).length}건의 다음 할 일을 추가했습니다`;
  if ((undoable || ex.length) && before.length) pushUndo(() => { const t = Date.now(); for (const o of before) { const b = { ...o, updatedAt: t }; S.recs.set(o.id, b); persist(b); } for (const x of ex) restore(x, t); });
  bump(); return before.length;
}
export function delMany(ids0: string[]): number {
  const now = Date.now(), before: Rec[] = [], main = new Set(ids0), ids = [...ids0, ...cascadeIds(ids0, childrenNow())]; // 딸린 줄도 함께 지운다(돌려주는 수는 고른 기록만 센다)
  for (const id of ids) { const o = S.recs.get(id); if (!o || o.deleted) continue; before.push(o); const t: Rec = { ...o, deleted: true, updatedAt: now }; S.recs.set(id, t); persist(t); }
  if (before.length) pushUndo(() => { const t = Date.now(); for (const o of before) { const b: Rec = { ...o, updatedAt: t }; delete b.deleted; S.recs.set(o.id, b); persist(b); } });
  bump(); return before.filter(r => main.has(r.id)).length;
}
/* ---------- 기록 안의 표(rectable.ts) ---------- */
// 표를 기록에 더한다. 새 표면 표 종류를 함께 저장한다. 실행 취소하면 기록의 표 목록이 돌아간다(종류는 메뉴에 보이지 않으므로 남겨 둔다)
export function addTable(parentId: string, entry: string, kind?: Kind): boolean {
  const o = S.recs.get(parentId); if (!o || o.deleted) return false;
  if (kind) saveKind(kind);
  const list = tableIds(o); if (list.includes(entry)) return false;
  patchRec(parentId, { props: { [TABLES]: [...list, entry] } }, { undo: true }); return true;
}
// 기록에서 표를 뺀다. 표의 줄은 함께 지우고(있는 종류의 기록 보기는 기록을 지우지 않는다), 실행 취소 한 번으로 표와 줄이 함께 돌아온다. 지운 줄의 수를 돌려준다
export function dropTable(parentId: string, entry: string): number {
  const o = S.recs.get(parentId); if (!o) return 0;
  const rows = entry.startsWith('@') ? [] : rowsOf(parentId, entry).map(r => r.id);
  batchEdit(() => { patchRec(parentId, { props: { [TABLES]: tableIds(o).filter(x => x !== entry) } }); if (rows.length) delMany(rows); });
  bump(); return rows.length;
}
// 자료 넣기(ingest.ts): 새 종류나 표, 바뀐 종류(새 속성과 선택지), 줄과 기록, 부모의 표 목록을 한 번에 만들고 실행 취소 한 번으로 모두 되돌린다.
// 새 종류는 실행 취소하면 지운 종류(hidden)로 두고, 고친 종류는 고치기 전 정의로 돌린다. 만든 기록의 id를 돌려준다
export async function ingestApply(o: { kinds?: Kind[]; recs: (RecInput & { kind: string; id?: string })[]; parent?: { id: string; entry: string } }): Promise<string[]> {
  const prev = new Map<string, Kind | undefined>();
  for (const k of o.kinds || []) { prev.set(k.id, S.kinds.get(k.id)); saveKind(k); }
  const host = o.parent ? S.recs.get(o.parent.id) : undefined, hostBefore = host && !host.deleted && !tableIds(host).includes(o.parent!.entry) ? host : undefined;
  if (hostBefore) { const n: Rec = { ...hostBefore, props: { ...hostBefore.props, [TABLES]: [...tableIds(hostBefore), o.parent!.entry] }, updatedAt: Date.now() }; S.recs.set(n.id, n); persist(n); }
  const ids: string[] = [], now = Date.now();
  await bulkAdd(o.recs.map((d, i) => { const id = d.id || uid(); ids.push(id); return { ...d, id, createdAt: now + i }; })); // id를 준 기록(새 기록 안의 표의 부모)은 그 id로
  const set = new Set(ids);
  pushUndo(() => {
    const t = Date.now(), gone: Rec[] = [];
    for (const id of set) { const r = S.recs.get(id); if (r && !r.deleted) { const x: Rec = { ...r, deleted: true, updatedAt: t }; S.recs.set(id, x); gone.push(x); } }
    db.bulkPut('recs', gone).catch(fail); for (const r of gone) dirty('rec', r.id);
    if (hostBefore) { const b = { ...hostBefore, updatedAt: t }; S.recs.set(b.id, b); persist(b); }
    for (const [id, k] of prev) { if (k) saveKind({ ...k }); else { const c = S.kinds.get(id); if (c) saveKind({ ...c, hidden: true }); } }
  });
  bump(); return ids;
}
// 표의 새 줄: 부모가 저절로 이어진다
export function addRow(kindId: string, parentId: string, d: RecInput = {}): Rec { return addRec(kindId, { ...d, props: { ...d.props, [PARENT]: parentId } }); }
// 표의 차례를 한 칸 옮긴다
export function moveTable(parentId: string, entry: string, dir: -1 | 1) {
  const o = S.recs.get(parentId); if (!o) return; const l = tableIds(o), i = l.indexOf(entry), j = i + dir; if (i < 0 || j < 0 || j >= l.length) return;
  [l[i], l[j]] = [l[j], l[i]]; patchRec(parentId, { props: { [TABLES]: l } }, { undo: true });
}
// 종류 정의를 고친다(schema.ts의 계산 결과). 잘못된 요청이면 이유를 알리고 거짓을 돌려준다. 실행 취소하면 고치기 전의 정의로 돌아간다(기록의 값은 처음부터 건드리지 않는다)
// also: 실행 취소할 때 함께 되돌릴 것(기록 안의 표의 보기 설정을 말로 바꾸면 이 기기의 필터와 정렬도 함께 돌린다)
export function editKind(id: string, f: (k: Kind) => Edit, msg?: string, also?: () => void): boolean {
  const o = S.kinds.get(id); if (!o) return false;
  const n = f(o); if ('error' in n) { showToast(n.error); return false; }
  if (n === o) return true;
  keepKind(id); saveKind(n); pushUndo(() => { saveKind({ ...o }); also?.(); });
  if (msg) showToast(msg, true);
  return true;
}
// 속성의 유형을 바꾸고 그 종류 기록의 값도 새 유형에 맞게 바꾼다. 실행 취소 한 번으로 정의와 값을 함께 되돌린다
export function retypeProp(id: string, key: string, type: PropType, f: (k: Kind) => Edit, msg: string): boolean {
  const o = S.kinds.get(id); if (!o) return false;
  const n = f(o); if ('error' in n) { showToast(n.error); return false; }
  keepKind(id); saveKind(n);
  const old = recsOf(id).filter(r => r.props[key] != null), now = Date.now();
  for (const r of old) { const x: Rec = { ...r, props: { ...r.props, [key]: convertValue(r.props[key], type) }, updatedAt: now }; S.recs.set(x.id, x); persist(x); }
  pushUndo(() => { saveKind({ ...o }); const t = Date.now(); for (const r of old) { const b = { ...r, updatedAt: t }; S.recs.set(r.id, b); persist(b); } });
  bump(); showToast(msg, true); return true;
}
export function saveKind(k: Kind, sync = true) { const n = { ...k, updatedAt: Date.now() }; S.kinds.set(n.id, n); db.put('kinds', n).catch(fail); if (sync) dirty('kind', n.id); bump(); }
export function dropLocalKind(id: string) { S.kinds.delete(id); db.del('kinds', id).catch(() => {}); bump(); }
export function addProp(kindId: string, p: Prop) { const k = S.kinds.get(kindId); if (k) saveKind({ ...k, props: [...k.props, p] }); }
// 메뉴 설정(숨긴 종류, 종류 순서, 묶음 순서)의 일부만 바꾼다. 나머지 값은 그대로 둔다
export function saveNav(patch: NonNullable<Settings['nav']>) { saveSettings({ nav: { ...(S.settings.nav || {}), ...patch } }); }
export function saveSettings(patch: Partial<Settings>) { S.settings = { ...S.settings, ...patch, updatedAt: Date.now() }; db.put('meta', S.settings, 'settings').catch(fail); dirty('settings', 'settings'); bump(); }

// 이 기기에 처음 도착한 기록을 알려 줄 곳(입력 다듬기 TidyRun.ts가 단축어로 들어온 기록을 맡기는 데 쓴다)
let remoteNew: ((recs: Rec[]) => void) | null = null;
export const setRemoteNew = (f: (recs: Rec[]) => void) => { remoteNew = f; };
// 서버에서 온 변경을 받아들인다(나중에 고친 쪽이 남는다)
export async function applyRemote(changes: { type: DocType; id: string; doc: any }[]): Promise<number> {
  const recs: Rec[] = [], kinds: Kind[] = [], fresh: Rec[] = []; let n = 0;
  for (const c of changes) {
    if (c.type === 'rec') { const l = S.recs.get(c.id); if (!l || c.doc.updatedAt > l.updatedAt) { S.recs.set(c.id, c.doc); recs.push(c.doc); n++; if (!l && !c.doc.deleted) fresh.push(c.doc); } }
    else if (c.type === 'kind') { const l = S.kinds.get(c.id); if (!l || c.doc.updatedAt > l.updatedAt) { const d = builtinKinds().find(x => x.id === c.id); const k = d ? mergeBuiltin(c.doc, d) : withDefaults(c.doc); S.kinds.set(c.id, k); kinds.push(k); n++; } }
    else if (c.type === 'settings') { if (c.doc.updatedAt > S.settings.updatedAt) { S.settings = c.doc; await db.put('meta', c.doc, 'settings'); n++; } }
    else if (c.type === 'agenda') setAgenda(c.doc);
    else if (c.type === 'pull') setPull(c.doc);
  }
  await db.bulkPut('recs', recs); await db.bulkPut('kinds', kinds);
  if (fresh.length && remoteNew) { const f = remoteNew; setTimeout(() => f(fresh), 0); }
  if (kinds.length) fillWorkKinds();
  if (n) bump(); return n;
}

// 알림 띠
export interface Toast { msg: string; undo: boolean; id: number }
let toast: Toast | null = null, toastTimer: any;
const tsubs = new Set<() => void>();
// 클로드 다리가 꺼져 있다는 안내(서버의 여러 곳에서 온다)에는 어디서 확인하는지 덧붙인다. 처음 받은 사람은 Claude Code를 설치하지 않아 이 안내를 만난다
export const bridgeHint = (msg: string): string => /클로드 다리가 꺼져/.test(msg) && !/클로드 연결/.test(msg) ? `${msg.replace(/[.\s]+$/, '')}. 설정의 자료에 있는 「클로드 연결」에서 상태를 확인할 수 있습니다.` : msg;
export function showToast(msg: string, canUndo = false) { msg = bridgeHint(msg); if (pendingNote) { msg = `${msg.replace(/[.\s]+$/, '')}. ${pendingNote.replace(/^.*?: /, '')}`; pendingNote = null; canUndo = true; } toast = { msg, undo: canUndo, id: Date.now() }; tsubs.forEach(f => f()); clearTimeout(toastTimer); toastTimer = setTimeout(() => { toast = null; tsubs.forEach(f => f()); }, 4500); }
export const hideToast = () => { toast = null; tsubs.forEach(f => f()); };
export const useToast = () => useSyncExternalStore(f => { tsubs.add(f); return () => { tsubs.delete(f); }; }, () => toast);

// 사진: 큰 것과 작은 것 두 벌을 기기에 둔다. 목록에서는 작은 것만 쓴다.
async function resize(file: Blob, max: number, q: number): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d')!.drawImage(bmp, 0, 0, w, h); bmp.close?.();
  return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('사진을 바꾸지 못했습니다')), 'image/jpeg', q));
}
// 화면을 찍은 그림(PNG)은 표와 글자가 많아 줄이면 읽기 어렵다. 그런 그림은 긴 쪽 4096까지 그대로 두고 덜 눌러 담는다(2026-12-02). 찍은 사진은 예전처럼 2048
export const fullSize = (type: string): [number, number] => type === 'image/png' ? [4096, 0.92] : [2048, 0.86];
export async function addPhoto(file: Blob): Promise<string> {
  const [max, q] = fullSize(file.type), id = uid(), [full, thumb] = await Promise.all([resize(file, max, q), resize(file, 520, 0.8)]);
  await db.put('blobs', { id, full, thumb }); dirty('blob', id); return id;
}
const urls = new Map<string, string>(), pending = new Map<string, Promise<string | null>>();
let fetchBlob: (id: string) => Promise<{ full: Blob; thumb: Blob } | null> = async () => null;
export const setBlobFetcher = (f: typeof fetchBlob) => { fetchBlob = f; };
// 사진 포함 백업(설정의 사진 포함 내보내기): 사진 한 장의 큰 것과 작은 것. 이 기기에 없으면 서버에서 받는다(받은 것은 기기에 두지 않는다)
export async function photoData(id: string): Promise<{ full: Blob; thumb: Blob } | null> { const b = await db.get<any>('blobs', id); if (b?.full) return { full: b.full, thumb: b.thumb || b.full }; return fetchBlob(id).catch(() => null); }
// 사진 포함 백업에서 되살린 사진: 이 기기에 없을 때만 넣고 서버로 올릴 표시를 남긴다
export async function restorePhoto(id: string, full: Blob, thumb: Blob): Promise<boolean> { if (await db.get<any>('blobs', id)) return false; await db.put('blobs', { id, full, thumb }); dirty('blob', id); return true; }
export function photoUrl(id: string, size: 'thumb' | 'full'): Promise<string | null> {
  const key = id + ':' + size; if (urls.has(key)) return Promise.resolve(urls.get(key)!);
  let p = pending.get(key);
  if (!p) {
    p = (async () => {
      let b = await db.get<any>('blobs', id);
      if (!b) { const r = await fetchBlob(id).catch(() => null); if (r) { b = { id, ...r }; await db.put('blobs', b).catch(() => {}); } }
      if (!b) return null;
      const u = URL.createObjectURL(b[size]); urls.set(key, u); return u;
    })().finally(() => pending.delete(key));
    pending.set(key, p);
  }
  return p;
}
export function usePhoto(id: string | undefined, size: 'thumb' | 'full' = 'thumb'): string | null {
  const [u, setU] = useState<string | null>(id ? urls.get(id + ':' + size) ?? null : null);
  useEffect(() => { let live = true; if (!id) { setU(null); return; } const c = urls.get(id + ':' + size); if (c) { setU(c); return; } setU(null); photoUrl(id, size).then(x => { if (live) setU(x); }); return () => { live = false; }; }, [id, size]);
  return u;
}
