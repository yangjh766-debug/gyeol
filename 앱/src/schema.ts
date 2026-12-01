// 속성 편집의 계산: 속성 추가, 이름 바꾸기, 삭제, 순서, 선택지, 유형 바꾸기와 값 바꾸기, 기본 속성의 잠금, 새 판의 기본 종류와 합치기, 템플릿.
// 화면과 떨어진 계산이라 logic.test.ts로 시험하고 서버도 함께 쓴다. 종류 정의를 고친 결과는 새 객체로 돌려준다(저장은 store.ts의 saveKind).
// 지킬 것: 기록의 값은 여기서 고치지 않는다. 속성을 지워도 기록의 값은 그대로 남아 실행 취소하면 다시 보인다. 유형을 바꿀 때의 값 바꾸기는 사용자가 고른 때만 store.ts가 한 번에 적는다.
import { builtinKinds, Kind, Prop, PropType, Template } from './model';
import { workKinds } from './work';

/* ---------- 기본 정의 ---------- */
let defs: Map<string, Kind> | null = null;
const defMap = () => defs ??= new Map([...builtinKinds(), ...workKinds(0)].map(k => [k.id, k]));
// 기본 종류와 업무 공간 종류의 처음 정의. 사용자가 만든 종류는 없다
export const defKind = (k: Pick<Kind, 'id' | 'builtin' | 'space'>): Kind | undefined => k.builtin || k.space === 'work' ? defMap().get(k.id) : undefined;
export const defProp = (k: Pick<Kind, 'id' | 'builtin' | 'space'>, key: string): Prop | undefined => defKind(k)?.props.find(p => p.key === key);
// 기본 속성의 처음 이름(사용자가 이름을 바꿔도 앱의 판단은 처음 이름을 본다. 예: 날짜와 기한을 가르는 일)
export const origName = (k: Kind | undefined, key: string): string | undefined => k ? defProp(k, key)?.name ?? k.props.find(p => p.key === key)?.name : undefined;

// 저장된 기본 종류를 새 판의 정의와 합친다. 새 판에서 생긴 속성과 보기는 받아들이고, 사용자가 바꾼 것(지운 속성, 바꾼 이름, 선택지, 순서, 직접 더한 속성, 계산 칸, 수식 칸, 템플릿)은 지킨다
export function mergeBuiltin(stored: Kind, def: Kind): Kind {
  const gone = new Set(stored.gone || []), own = Array.isArray(stored.props) ? stored.props : [];
  const props = own.map(p => { const d = def.props.find(x => x.key === p.key); return d && !p.named && d.name !== p.name ? { ...p, name: d.name } : p; });
  for (const p of def.props) if (!props.some(x => x.key === p.key) && !gone.has(p.key)) props.push(p);
  return { ...def, props, ...(stored.rollups ? { rollups: stored.rollups } : {}), ...(stored.formulas?.length ? { formulas: stored.formulas } : {}), ...(stored.tpl ? { tpl: stored.tpl } : {}), ...(stored.tv ? { tv: stored.tv } : {}), ...(gone.size ? { gone: [...gone] } : {}), updatedAt: stored.updatedAt };
}

/* ---------- 잠금: 앱의 계산이 기대는 기본 속성은 지우거나 유형을 바꾸지 못한다 ---------- */
const TAIL = ' 이름을 바꾸거나 표에서 숨길 수 있습니다.';
const BY_KEY: Record<string, string> = {
  date: '캘린더와 기간 필터에 사용할 날짜입니다.', status: '완료 여부를 확인할 때 사용하는 속성입니다.', tags: '태그 화면과 자동 태그에 사용하는 속성입니다.',
  people: '사람과 장소 화면에 사용하는 속성입니다.', para: 'PARA 화면에 사용하는 속성입니다.', paraIn: 'PARA 화면에 사용하는 속성입니다.', rating: '별점 순 정렬과 인사이트에 사용하는 속성입니다.',
};
// 지식 표(knowledge.ts)의 칸과 준비된 보기가 쓰는 공통 속성
const KNOW_LOCK: Record<string, string> = { by: '지식 표의 저자와 매체 칸에 사용하는 속성입니다.', status: '읽기 상태와 완료 여부를 확인할 때 사용하는 속성입니다.', prio: '지식 표에서 중요도를 볼 때 사용하는 속성입니다.', gist: '지식 표의 한 줄 요약 칸에 사용하는 속성입니다.' };
const BY_KIND: Record<string, Record<string, string> | string> = {
  todo: { imp: '매트릭스가 중요와 긴급에 따라 네 칸으로 나뉩니다', urg: '매트릭스가 중요와 긴급에 따라 네 칸으로 나뉩니다', rep: '반복 할 일을 완료할 때 다음 날짜를 정하는 속성입니다.' },
  money: { amount: '가계부의 합계와 예산을 계산할 때 사용하는 금액입니다.', flow: '지출과 수입을 구분할 때 사용하는 속성입니다.', cat: '분류별 지출과 예산에 사용하는 속성입니다.' },
  note: { stage: '제텔카스텐의 단계에 사용하는 속성입니다.', ...KNOW_LOCK }, clip: { type: '링크를 바탕으로 유형을 추측하고 지식 표에서 사용하는 속성입니다.', ...KNOW_LOCK }, artifact: KNOW_LOCK, book: KNOW_LOCK,
  chore: '집안일 일정을 계산할 때 사용하는 속성입니다.', focus: '오늘의 핵심 3가지에 사용하는 속성입니다.',
  food: '요리 기능에 사용하는 속성입니다.', dinner: '요리 기능에 사용하는 속성입니다.', recipe: '요리 기능에 사용하는 속성입니다.', shop: '요리 기능에 사용하는 속성입니다.',
};
// 지워도 되는 기본 속성(앱의 계산이 쓰지 않는다)
const FREE: Record<string, string[]> = { workout: ['bpm', 'kcal'], person: ['tie', 'org', 'gist'], place: ['cat', 'gist'] };
export function lockReason(k: Kind, key: string): string | null {
  if (!defProp(k, key) || FREE[k.id]?.includes(key)) return null;
  const byKind = BY_KIND[k.id], why = (typeof byKind === 'object' ? byKind[key] : byKind) || BY_KEY[key] || (k.space === 'work' ? '업무 공간의 기능에 사용하는 속성입니다.' : '앱 기능에 사용하는 속성입니다.');
  return why + TAIL;
}
// 선택지 가운데 고치거나 지울 수 없는 것(기본 정의에 있던 선택지. 앱이 그 글자로 판단한다)
export const fixedOptions = (k: Kind, key: string): string[] => defProp(k, key)?.options || [];

/* ---------- 고치기: 새 종류 객체를 돌려준다. 잘못된 요청은 error로 이유를 돌려준다 ---------- */
export type Edit = Kind | { error: string };
const findP = (k: Kind, key: string) => k.props.find(p => p.key === key);
const setP = (k: Kind, key: string, f: (p: Prop) => Prop): Kind => ({ ...k, props: k.props.map(p => p.key === key ? f(p) : p) });
const RESERVED = ['제목', '종류', '본문'];
export function nameError(k: Kind, name: string, key?: string): string | null {
  const n = name.trim();
  if (!n) return '이름을 입력해 주세요';
  if (n.length > 24) return '이름은 24자까지 입력할 수 있습니다';
  if (RESERVED.includes(n)) return `${n}은 이미 사용 중인 이름입니다`;
  if (k.props.some(p => p.name === n && p.key !== key) || (k.rollups || []).some(d => d.name === n) || (k.formulas || []).some(f => f.name === n && f.key !== key)) return '같은 이름의 속성이 이미 있습니다';
  return null;
}
// 새 속성의 키. 이미 쓰는 키(지운 기본 속성의 키 포함)와 겹치지 않게 한다
export function newKey(k: Kind, now = Date.now()): string {
  const used = new Set([...k.props.map(p => p.key), ...(k.gone || []), ...(k.formulas || []).map(f => f.key), ...(k.rollups || []).map(d => d.key)]);
  let key = 'p' + now.toString(36), i = 0; while (used.has(key)) key = 'p' + now.toString(36) + (++i).toString(36);
  return key;
}
export function addPropTo(k: Kind, p: Prop): Edit {
  const e = nameError(k, p.name); if (e) return { error: e };
  if (findP(k, p.key)) return { error: '같은 키를 가진 속성이 이미 있습니다' };
  if (p.type === 'rel' && !p.to) return { error: '관계로 연결할 종류를 선택해 주세요' };
  return { ...k, props: [...k.props, { ...p, name: p.name.trim() }], gone: k.gone?.filter(x => x !== p.key) };
}
export function renameProp(k: Kind, key: string, name: string): Edit {
  const p = findP(k, key); if (!p) return { error: '속성을 찾을 수 없습니다' };
  if (p.name === name.trim()) return k;
  const e = nameError(k, name, key); if (e) return { error: e };
  return setP(k, key, x => ({ ...x, name: name.trim(), ...(defProp(k, key) ? { named: true } : {}) }));
}
export function removeProp(k: Kind, key: string): Edit {
  if (!findP(k, key)) return { error: '속성을 찾을 수 없습니다' };
  const why = lockReason(k, key); if (why) return { error: why };
  const gone = defProp(k, key) ? [...new Set([...(k.gone || []), key])] : k.gone;
  return { ...k, props: k.props.filter(p => p.key !== key), ...(gone ? { gone } : {}) };
}
// 속성을 to 자리로 옮긴다(기록 창의 차례와 표의 기본 차례가 바뀐다)
export function moveProp(k: Kind, key: string, to: number): Edit {
  const i = k.props.findIndex(p => p.key === key); if (i < 0) return { error: '속성을 찾을 수 없습니다' };
  const j = Math.max(0, Math.min(k.props.length - 1, to)); if (i === j) return k;
  const props = [...k.props], [p] = props.splice(i, 1); props.splice(j, 0, p);
  return { ...k, props };
}
// 선택지를 바꾼다. 기본 선택지는 빠지면 안 되고, 상태의 마지막(완료)은 맨 뒤에 남아야 완료 판단이 그대로 통한다
export function setOptions(k: Kind, key: string, options: string[]): Edit {
  const p = findP(k, key); if (!p || p.type !== 'select') return { error: '선택 속성이 아닙니다' };
  if (p.from) return { error: '다른 종류의 제목에서 가져온 선택지라 수정할 수 없습니다' };
  const list = [...new Set(options.map(o => o.trim()).filter(Boolean))];
  if (!list.length) return { error: '선택지가 하나 이상 있어야 합니다' };
  if (list.some(o => o.length > 30)) return { error: '선택지는 30자까지 입력할 수 있습니다' };
  const fixed = fixedOptions(k, key), lost = fixed.filter(o => !list.includes(o));
  if (lost.length) return { error: `${lost.join(', ')}은 앱에서 사용하는 선택지라 수정하거나 삭제할 수 없습니다` };
  if (key === 'status' && fixed.length && list[list.length - 1] !== fixed[fixed.length - 1]) return { error: `${fixed[fixed.length - 1]}은 완료를 나타내는 선택지라 맨 뒤에 있어야 합니다` };
  return setP(k, key, x => ({ ...x, options: list }));
}
// 상태에 새 선택지를 더할 때는 완료 앞에 넣는다
export const withOption = (p: Prop, o: string): string[] => { const l = p.options || []; return p.key === 'status' && l.length ? [...l.slice(0, -1), o, l[l.length - 1]] : [...l, o]; };
export function setRel(k: Kind, key: string, patch: { many?: boolean; back?: string }): Edit {
  const p = findP(k, key); if (!p || p.type !== 'rel') return { error: '관계 속성이 아닙니다' };
  const back = patch.back !== undefined ? patch.back.trim().slice(0, 24) : p.back;
  return setP(k, key, x => { const n: Prop = { ...x, ...(patch.many !== undefined ? { many: patch.many } : {}) }; if (back) n.back = back; else delete n.back; return n; });
}

/* ---------- 유형 바꾸기 ---------- */
// 서로 바꿀 수 있는 유형. 관계는 값의 모양(기록 id)이 달라서 다른 유형과 바꾸지 않는다
export const CHANGEABLE: PropType[] = ['text', 'number', 'rating', 'select', 'tags', 'date', 'check'];
export function changeType(k: Kind, key: string, type: PropType, options: string[] = []): Edit {
  const p = findP(k, key); if (!p) return { error: '속성을 찾을 수 없습니다' };
  if (p.type === type) return k;
  const why = lockReason(k, key); if (why) return { error: why };
  if (!CHANGEABLE.includes(p.type) || !CHANGEABLE.includes(type)) return { error: '관계 속성은 다른 유형으로 바꿀 수 없습니다' };
  if (p.from) return { error: '다른 종류의 제목을 사용하는 속성이라 유형을 바꿀 수 없습니다' };
  return setP(k, key, x => { const n: Prop = { key: x.key, name: x.name, type, ...(x.named ? { named: true } : {}) }; if (type === 'select') n.options = options.length ? options : ['예정', '진행 중', '완료']; return n; });
}
const DATE_RE = /^(\d{4})[-./년\s]+(\d{1,2})[-./월\s]+(\d{1,2})\s*일?\.?$/;
const pad = (n: number | string) => String(n).padStart(2, '0');
const toDate = (s: string): string | null => { const m = s.trim().match(DATE_RE); if (!m) return null; const mo = Number(m[2]), d = Number(m[3]); return mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${m[1]}-${pad(mo)}-${pad(d)}` : null; };
const TRUE = /^(예|네|o|○|y|yes|true|1|v|✓|✔|체크|완료)$/i;
const toNum = (v: unknown): number | null => { if (typeof v === 'number') return Number.isFinite(v) ? v : null; const n = Number(String(v ?? '').replace(/[,\s원₩]/g, '')); return String(v ?? '').trim() !== '' && Number.isFinite(n) ? n : null; };
const asText = (v: unknown): string => Array.isArray(v) ? v.join(', ') : typeof v === 'boolean' ? (v ? '예' : '') : v == null ? '' : String(v);
// 값 하나를 새 유형에 맞게 바꾼다. 바꿀 수 없는 값은 비운다(null). 체크는 거짓, 태그는 빈 목록
export function convertValue(v: unknown, to: PropType): any {
  const t = asText(v).trim();
  switch (to) {
    case 'text': return t || null;
    case 'number': return toNum(Array.isArray(v) ? v[0] : v);
    case 'rating': { const n = toNum(Array.isArray(v) ? v[0] : v); return n == null ? null : Math.max(0, Math.min(5, Math.round(n * 2) / 2)); }
    case 'select': return (Array.isArray(v) ? asText(v[0]) : t) || null;
    case 'tags': return Array.isArray(v) ? v.map(asText).filter(Boolean) : t ? t.split(/\s*[,;]\s*/).filter(Boolean) : [];
    case 'date': return toDate(t);
    case 'check': return typeof v === 'boolean' ? v : TRUE.test(t);
    case 'rel': return [];
  }
}
// 선택 유형으로 바꿀 때 선택지를 지금 쓰인 값에서 만든다(많이 쓴 순서, 30개까지)
export function optionsFrom(values: unknown[]): string[] {
  const n = new Map<string, number>(); for (const v of values) for (const x of Array.isArray(v) ? v : [v]) { const s = asText(x).trim(); if (s && s.length <= 30) n.set(s, (n.get(s) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).slice(0, 30).map(x => x[0]);
}

/* ---------- 템플릿 ---------- */
// 새 기록에 템플릿을 입힌다. 직접 준 값이 템플릿보다 앞선다. 지운 속성의 값과 날짜는 채우지 않는다
export function withTemplate<T extends { body?: string; props?: Record<string, any> }>(k: Kind | undefined, d: T): T {
  const t = k?.tpl; if (!t || (!t.body && !t.props)) return d;
  const keep: Record<string, any> = {}; for (const [key, v] of Object.entries(t.props || {})) { const p = k!.props.find(x => x.key === key); if (p && p.type !== 'date' && v != null && v !== '' && !(Array.isArray(v) && !v.length)) keep[key] = v; }
  return { ...d, ...(d.body == null || d.body === '' ? (t.body ? { body: t.body } : {}) : {}), props: { ...keep, ...(d.props || {}) } };
}
// 템플릿으로 저장할 값: 빈 값과 날짜, 관계는 뺀다
export function cleanTemplate(k: Kind, t: Template): Template | undefined {
  const props: Record<string, any> = {};
  for (const p of k.props) { const v = t.props?.[p.key]; if (p.type === 'date' || p.type === 'rel' || v == null || v === '' || v === false || (Array.isArray(v) && !v.length)) continue; props[p.key] = v; }
  const body = (t.body || '').replace(/\s+$/, '');
  return body || Object.keys(props).length ? { ...(body ? { body } : {}), ...(Object.keys(props).length ? { props } : {}) } : undefined;
}
