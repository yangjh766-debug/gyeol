// 기록 안의 표: 기록 하나(부모) 안에 그 기록만의 줄을 가진 표를 둔다. 화면과 떨어진 계산이라 logic.test.ts로 시험하고 서버도 함께 쓴다.
// 구조: 표는 메뉴에 보이지 않는 종류(Kind.sub)이고, 줄 하나하나가 그 종류의 기록이다(검색, 관계, 태그, 클로드 창구, 맞추기가 그대로 통한다).
// 줄은 숨은 값 parent에 부모 기록의 id를 담고, 부모 기록은 숨은 값 tables에 표의 차례를 담는다.
// tables의 항목은 표 종류의 id, 또는 '@종류 id'(있는 종류에서 이 기록과 연결된 기록을 표로 보기)다.
// 같은 표 종류를 여러 기록에서 쓸 수 있고(같은 칸으로 표 추가), 줄은 부모별로 따로 보인다.
// 부모와 줄 사이의 관계는 관계 색인의 숨은 관계(relations.ts의 HIDDEN_RELS, 이름 "속한 기록")로 들어가 관계 칸, 온톨로지, 여러 단계 따라가기에 함께 쓰인다.
import { Kind, Prop, Rec, relIds } from './model';
import type { LinkIndex } from './zettel';

export const PARENT = 'parent', TABLES = 'tables', LINKED = '@';
export const isSub = (k: Kind | undefined | null): boolean => !!k?.sub;
export const parentOf = (r: Rec): string | null => typeof r.props[PARENT] === 'string' && r.props[PARENT] ? r.props[PARENT] : null;
export const tableIds = (r: Rec): string[] => Array.isArray(r.props[TABLES]) ? [...new Set<string>(r.props[TABLES].filter((x: unknown): x is string => typeof x === 'string' && !!x))] : [];

/* ---------- 부모별 줄 색인 ---------- */
// 부모 id에서 표 종류 id로, 표 종류 id에서 줄(만든 차례)로. 표 종류의 기록만 모은다. 판마다 한 번 만든다(store.ts의 childrenNow, 서버는 그때그때)
export type ChildIndex = Map<string, Map<string, Rec[]>>;
export function childIndex(recs: Iterable<Rec>, kinds: Map<string, Kind>): ChildIndex {
  const out: ChildIndex = new Map();
  for (const r of recs) {
    if (r.deleted || !kinds.get(r.kind)?.sub) continue; const p = parentOf(r); if (!p) continue;
    let m = out.get(p); if (!m) out.set(p, m = new Map()); let a = m.get(r.kind); if (!a) m.set(r.kind, a = []); a.push(r);
  }
  for (const m of out.values()) for (const a of m.values()) a.sort((x, y) => x.createdAt - y.createdAt);
  return out;
}
const NONE: Rec[] = [];
export const rowsIn = (ix: ChildIndex, parent: string, kind: string): Rec[] => ix.get(parent)?.get(kind) || NONE;
export const rowCount = (ix: ChildIndex, parent: string): number => { let n = 0; for (const a of ix.get(parent)?.values() || []) n += a.length; return n; };
// 지울 기록에 딸린 줄(이미 지울 목록에 든 것은 뺀다). 부모를 지우면 줄도 함께 지우고 실행 취소 한 번으로 함께 돌아온다(store.ts의 delRec, delMany)
export function cascadeIds(ids: Iterable<string>, ix: ChildIndex): string[] {
  const own = new Set(ids), out: string[] = [];
  for (const id of own) for (const a of ix.get(id)?.values() || []) for (const r of a) if (!own.has(r.id)) out.push(r.id);
  return out;
}

/* ---------- 기록 하나의 표 ---------- */
export interface TableEntry { id: string; kind: Kind; linked: boolean }
// tables에 적힌 차례대로. 줄은 있는데 적히지 않은 표(다른 기기에서 부모보다 줄이 먼저 온 때)는 뒤에 붙인다. 없는 종류와 지운 종류는 뺀다
export function tablesOf(rec: Rec, ix: ChildIndex, kinds: Map<string, Kind>): TableEntry[] {
  const out: TableEntry[] = [], seen = new Set<string>();
  const put = (id: string) => {
    if (seen.has(id)) return; seen.add(id);
    const linked = id.startsWith(LINKED), k = kinds.get(linked ? id.slice(1) : id);
    if (!k || k.hidden || (linked ? k.sub : !k.sub)) return;
    out.push({ id, kind: k, linked });
  };
  for (const id of tableIds(rec)) put(id);
  for (const id of ix.get(rec.id)?.keys() || []) put(id);
  return out;
}
// 리스트와 표에서 표가 든 기록을 알아보는 글: "표 12줄"
export const tableNote = (n: number): string => n ? `표 ${n.toLocaleString('ko-KR')}줄` : '';
// 검색과 기록 창에서 줄이 어디에 있는지: "독서 모임 자료의 회차별 자료"
export function rowPlace(r: Rec, get: (id: string) => Rec | undefined, kinds: Map<string, Kind>): string {
  const p = parentOf(r), host = p ? get(p) : undefined, k = kinds.get(r.kind)?.name || '표';
  return host && !host.deleted ? `${host.title || '제목 없음'}의 ${k}` : `${k}(부모 기록 없음)`;
}

/* ---------- 새 표 ---------- */
// 표의 본보기. 회차별 자료는 자료실 기록에서 먼저 권한다. 발표자는 키를 people(태그)로 두어 사람과 장소 화면과 관계 채우기의 이름 칸으로 잡힌다
export interface TableTpl { id: string; name: string; note: string; props: Prop[] }
export const TABLE_TPLS: TableTpl[] = [
  { id: 'issues', name: '회차별 자료', note: '회차, 날짜, 발표자, 형식, 주소, 메모', props: [
    { key: 'no', name: '회차', type: 'number' }, { key: 'date', name: '날짜', type: 'date' }, { key: 'people', name: '발표자', type: 'tags' },
    { key: 'form', name: '형식', type: 'select', options: ['레터', '기록', '발표', '기타'] }, { key: 'src', name: '주소', type: 'text' }, { key: 'memo', name: '메모', type: 'text' }] },
  { id: 'items', name: '항목 목록', note: '날짜, 금액, 상태, 메모', props: [
    { key: 'date', name: '날짜', type: 'date' }, { key: 'amount', name: '금액', type: 'number' }, { key: 'status', name: '상태', type: 'select', options: ['예정', '진행 중', '완료'] }, { key: 'memo', name: '메모', type: 'text' }] },
  { id: 'blank', name: '빈 표', note: '제목 칸만 만들고 나머지 칸은 직접 추가합니다', props: [] },
];
// 기록의 종류에 맞춰 먼저 고를 본보기(자료실은 회차별 자료)
export const tplFor = (kindId: string): string => kindId === 'artifact' ? 'issues' : 'blank';
export function newTableKind(name: string, props: Prop[], now = Date.now()): Kind {
  return { id: 'tb' + now.toString(36) + Math.random().toString(36).slice(2, 5), name: name.trim().slice(0, 24) || '표', group: '표', sub: true, cover: 'none', views: ['table'],
    props: props.map(p => ({ ...p, ...(p.options ? { options: [...p.options] } : {}) })), updatedAt: now };
}
// 표 안의 기본 정렬: 회차 칸이 있으면 회차 오름차순, 없으면 만든 차례(키 '')
export const tableSort = (k: Kind): { key: string; dir: 1 | -1 } => k.props.some(p => p.key === 'no' && p.type === 'number') ? { key: 'no', dir: 1 } : { key: '', dir: 1 };

/* ---------- 있는 종류에서 이 기록과 연결된 기록 ---------- */
// rels는 관계 색인이 아는 이 기록의 관계(relations.ts의 relationsOf). 그 종류의 기록만 한 번씩, 표의 줄과 클로드 요청은 뺀다
export function linkedRows(rels: { id: string }[], get: (id: string) => Rec | undefined, kindId: string): Rec[] {
  const seen = new Set<string>(), out: Rec[] = [];
  for (const x of rels) { if (seen.has(x.id)) continue; seen.add(x.id); const r = get(x.id); if (r && !r.deleted && r.kind === kindId) out.push(r); }
  return out.sort((a, b) => String(b.props.date || '').localeCompare(String(a.props.date || '')) || b.createdAt - a.createdAt);
}
// 그 종류에 새 기록을 만들 때 이 기록과 이을 칸: 이 기록의 종류를 가리키는 관계 속성(값은 id), 없으면 이 기록의 종류 제목을 값으로 쓰는 선택 속성(값은 제목). 분명한 칸이 없으면 null(새 줄 단추를 두지 않는다)
export function linkProp(target: Kind, host: Rec): { key: string; value: any; name: string } | null {
  const rel = target.props.find(p => p.type === 'rel' && p.to === host.kind);
  if (rel) return { key: rel.key, value: [host.id], name: rel.name };
  const sel = host.title.trim() ? target.props.find(p => p.type === 'select' && p.from === host.kind) : undefined;
  return sel ? { key: sel.key, value: host.title.trim(), name: sel.name } : null;
}

/* ---------- 연결 지도 ---------- */
// 메모의 연결 지도는 줄을 점마다 그리지 않는다. 줄 본문의 [[제목]] 연결과 줄의 관계 속성이 가리키는 기록은 부모 기록의 점에 이어 그린다(줄을 부모에 접는다)
export function foldRows(ix: LinkIndex, kinds: Map<string, Kind>): LinkIndex {
  const up = new Map<string, string>(); // 줄 id에서 부모 id로(부모가 없거나 지워졌으면 빈 글자: 점을 그리지 않는다)
  for (const r of ix.byId.values()) if (kinds.get(r.kind)?.sub) { const p = parentOf(r), h = p ? ix.byId.get(p) : undefined; up.set(r.id, h && !kinds.get(h.kind)?.sub ? h.id : ''); }
  if (!up.size) return ix;
  const byId = new Map([...ix.byId].filter(([id]) => !up.has(id))), out = new Map<string, string[]>(), back = new Map<string, string[]>();
  const to = (id: string) => up.has(id) ? up.get(id)! : id;
  const add = (a: string, b: string) => {
    if (!a || !b || a === b || !byId.has(a) || !byId.has(b)) return;
    let o = out.get(a); if (!o) out.set(a, o = []); if (o.includes(b)) return; o.push(b);
    let i = back.get(b); if (!i) back.set(b, i = []); i.push(a);
  };
  for (const [a, tos] of ix.out) for (const b of tos) add(to(a), to(b));
  for (const [id, p] of up) { const r = ix.byId.get(id)!; if (!p) continue; for (const pr of kinds.get(r.kind)!.props) if (pr.type === 'rel') for (const t of relIds(r.props[pr.key])) add(p, to(t)); }
  return { byTitle: ix.byTitle, byId, out, back };
}

/* ---------- 클로드 창구 ---------- */
const cell = (p: Prop, v: any, titleOf: (id: string) => string | undefined): string => {
  if (v == null || v === '' || (Array.isArray(v) && !v.length)) return '';
  const t = p.type === 'rel' ? relIds(v).map(titleOf).filter(Boolean).join(', ') : Array.isArray(v) ? v.join(', ') : p.type === 'check' ? (v ? '예' : '') : String(v);
  return t.replace(/\|/g, '/').replace(/\s*\n\s*/g, ' ').slice(0, 80);
};
// get_record가 부모를 열 때 붙이는 표의 요약: 표 이름, 줄 수, 앞의 limit줄을 마크다운 표로(줄마다 id)
export function tableMarkdown(kind: Kind, rows: Rec[], titleOf: (id: string) => string | undefined, limit = 30): string {
  const ps = kind.props, head = ['제목', ...ps.map(p => p.name), 'id'];
  const lines = rows.slice(0, limit).map(r => [r.title.replace(/\|/g, '/') || '제목 없음', ...ps.map(p => cell(p, r.props[p.key], titleOf)), r.id]);
  return `\n## 표: ${kind.name} (${rows.length}줄, 표 종류 id ${kind.id})\n` + (rows.length ? `| ${head.join(' | ')} |\n|${head.map(() => ' --- ').join('|')}|\n${lines.map(l => `| ${l.join(' | ')} |`).join('\n')}\n` : '(아직 줄이 없다)\n') + (rows.length > limit ? `(앞의 ${limit}줄만 보였다. 나머지는 search_records에 kind로 표 종류 id를 주어 찾는다)\n` : '');
}
