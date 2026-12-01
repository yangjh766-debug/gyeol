// 즐겨찾기와 표 모아 보기의 계산. 화면과 떨어져 있어 logic.test.ts로 시험한다.
// 즐겨찾기는 동기화되는 설정의 favs(prefs.ts의 Fav)에 둔다: 기록 안의 표(표 종류 id와 부모 기록 id)와 기록(id).
// 가리키는 기록이나 표가 지워졌으면 목록에서 조용히 빠지고(favItems), 저장된 값은 다음에 즐겨찾기를 고칠 때 정리한다(liveFavs).
// 그래서 실행 취소로 기록이 돌아오면 고치기 전까지는 즐겨찾기에도 다시 보인다.
// 표 모아 보기의 목록(tableList)은 부모별 줄 색인(rectable.ts의 childIndex)과 부모의 숨은 값 tables에서 만든다. 화면은 판마다 한 번 만든다(store.ts의 tablesNow).
import { Kind, Rec } from './model';
import { Fav, favKey } from './prefs';
import { ChildIndex, LINKED, tableIds } from './rectable';

/* ---------- 즐겨찾기 ---------- */
export const sameFav = (a: Fav, b: Fav): boolean => favKey(a) === favKey(b);
export const hasFav = (list: Fav[], f: Fav): boolean => list.some(x => sameFav(x, f));
// 넣거나 빼기: 없으면 맨 뒤에 넣고, 있으면 뺀다(같은 것을 두 번 넣지 않는다)
export const toggleFav = (list: Fav[], f: Fav): Fav[] => hasFav(list, f) ? list.filter(x => !sameFav(x, f)) : [...list, f];
// 한 칸 위나 아래로. 끝에 있으면 그대로
export function moveFav(list: Fav[], key: string, dir: 1 | -1): Fav[] {
  const i = list.findIndex(x => favKey(x) === key), j = i + dir;
  if (i < 0 || j < 0 || j >= list.length) return list;
  const out = [...list]; [out[i], out[j]] = [out[j], out[i]]; return out;
}

export interface FavItem { key: string; fav: Fav; name: string; note: string; kind: Kind; rec: Rec }
const alive = (r: Rec | undefined): r is Rec => !!r && !r.deleted;
const tname = (r: Rec) => r.title || '제목 없음';
// 화면에 보일 즐겨찾기: 가리키는 것이 살아 있는 것만, 저장된 차례대로.
// 표는 부모 기록이 있고, 표 종류가 있고(지우지 않음), 부모의 표 목록에 있거나 줄이 있을 때. 설명은 "독서 모임 자료, 6줄"
// 기록은 기록이 있고 종류가 있을 때. 설명은 종류 이름
export function favItems(favs: Fav[], get: (id: string) => Rec | undefined, ix: ChildIndex, kinds: Map<string, Kind>): FavItem[] {
  const out: FavItem[] = [];
  for (const f of favs) {
    if (f.t === 'table') {
      const p = get(f.parent), k = kinds.get(f.kind);
      if (!alive(p) || !k?.sub || k.hidden || !(tableIds(p).includes(k.id) || ix.get(p.id)?.has(k.id))) continue;
      const n = ix.get(p.id)?.get(k.id)?.length || 0;
      out.push({ key: favKey(f), fav: f, name: k.name, note: `${tname(p)}, ${n.toLocaleString('ko-KR')}줄`, kind: k, rec: p });
    } else {
      const r = get(f.id), k = r ? kinds.get(r.kind) : undefined;
      if (!alive(r) || !k || k.hidden) continue;
      out.push({ key: favKey(f), fav: f, name: tname(r), note: k.sub ? `${k.name} 표의 줄` : k.name, kind: k, rec: r });
    }
  }
  return out;
}
// 고칠 때 저장할 값: 지금 보이는 것(살아 있는 것)만 남긴다
export const liveFavs = (favs: Fav[], items: FavItem[]): Fav[] => { const ok = new Set(items.map(x => x.key)); return favs.filter(f => ok.has(favKey(f))); };
// 옆 메뉴와 더보기에서 처음에 보일 개수: 8개까지는 모두, 넘으면 처음 6개와 「모두 보기」
export const FAV_CAP = 8, FAV_FIRST = 6;
export const favShown = <T>(list: T[], all: boolean): T[] => all || list.length <= FAV_CAP ? list : list.slice(0, FAV_FIRST);

/* ---------- 표 모아 보기 ---------- */
// 기록 안의 표 하나: 표 종류, 부모 기록, 줄 수, 마지막으로 고친 때(줄 가운데 가장 늦은 것, 줄이 없으면 부모 기록).
// linked는 있는 종류에서 이 기록과 연결된 기록을 표로 보는 것(줄 수를 세지 않고 "연결된 기록 보기"로 보인다)
export interface TableRow { key: string; kind: Kind; parent: Rec; linked: boolean; rows: number; at: number }
export function tableList(recs: Iterable<Rec>, ix: ChildIndex, kinds: Map<string, Kind>): TableRow[] {
  const out: TableRow[] = [], seen = new Set<string>();
  const hostOk = (p: Rec | undefined): p is Rec => alive(p) && !!kinds.get(p.kind) && !kinds.get(p.kind)!.hidden && !kinds.get(p.kind)!.sub;
  const put = (p: Rec, id: string) => {
    const key = p.id + ':' + id; if (seen.has(key)) return; seen.add(key);
    const linked = id.startsWith(LINKED), k = kinds.get(linked ? id.slice(1) : id);
    if (!k || k.hidden || (linked ? k.sub : !k.sub)) return;
    const rows = linked ? [] : ix.get(p.id)?.get(k.id) || [];
    let at = 0; for (const r of rows) if (r.updatedAt > at) at = r.updatedAt;
    out.push({ key, kind: k, parent: p, linked, rows: rows.length, at: at || p.updatedAt });
  };
  for (const r of recs) {
    if (!Array.isArray(r.props.tables) && !ix.has(r.id)) continue;
    if (!hostOk(r)) continue;
    for (const id of tableIds(r)) put(r, id);
    for (const id of ix.get(r.id)?.keys() || []) put(r, id);
  }
  return out.sort((a, b) => b.at - a.at || a.kind.name.localeCompare(b.kind.name, 'ko'));
}
// 입력 칸의 걸러 찾기: 표 이름이나 기록 제목에 든 낱말(빈칸으로 나눈 낱말이 모두 들어 있어야 한다)
export function findTables(list: TableRow[], q: string): TableRow[] {
  const ws = q.toLowerCase().split(/\s+/).filter(Boolean); if (!ws.length) return list;
  return list.filter(t => { const s = (t.kind.name + ' ' + (t.parent.title || '')).toLowerCase(); return ws.every(w => s.includes(w)); });
}
// 표가 든 기록의 줄 수 합(모아 보기 머리의 글)
export const tableRows = (list: TableRow[]): number => list.reduce((s, t) => s + t.rows, 0);
