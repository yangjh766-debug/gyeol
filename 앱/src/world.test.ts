// 실체 지도(world.ts)의 시험. 사람, 회사, 일의 이름은 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest';
import { builtinKinds, Kind, Rec } from './model';
import { nameIndex } from './relations';
import { entView, worldGraph, worldOf } from './world';

const kinds = new Map<string, Kind>(builtinKinds().map(k => [k.id, k]));
const wk = (id: string, name: string, props: Kind['props']): Kind => ({ id, name, group: '업무', space: 'work', cover: 'none', views: ['table'], updatedAt: 1, props });
kinds.set('wtask', wk('wtask', '업무', [{ key: 'status', name: '상태', type: 'select', options: ['예정', '완료'] }, { key: 'who', name: '담당', type: 'text' }, { key: 'waitWho', name: '기다리는 상대', type: 'text' }, { key: 'project', name: '프로젝트', type: 'select', options: [], from: 'wproject' }]));
kinds.set('wproject', wk('wproject', '프로젝트', [{ key: 'org', name: '회사', type: 'select', options: [], from: 'worg' }]));
kinds.set('worg', wk('worg', '회사', [{ key: 'person', name: '담당자', type: 'text' }]));
let n = 0;
const rec = (kind: string, title: string, props: Record<string, any> = {}, more: Partial<Rec> = {}): Rec => ({ id: 'r' + (++n), kind, title, body: '', props, photos: [], createdAt: 1000 + n, updatedAt: 1000 + n, owner: 'me', space: 'home', ...more });
const proj = rec('wproject', '투자 유치', { org: '가나 투자' }), orgRec = rec('worg', '가나 투자', { person: '박다라' }),
  t1 = rec('wtask', '질의서 답변', { who: '김가나', project: '투자 유치', status: '예정' }), t2 = rec('wtask', '혼자 떨어진 업무', { status: '예정' }), t3 = rec('todo', '혼자 떨어진 할 일'),
  ev1 = rec('event', '점심', { date: '2026-12-03', people: ['김가나'], place: '합정 국수집' }), ev2 = rec('event', '저녁', { date: '2026-12-01', people: ['김가나', '박다라'], place: '합정 국수집' }),
  di = rec('diary', '혼자 간 곳', { date: '2026-11-30', people: ['한 번 나온 사람'] }), wait = rec('wtask', '회신 기다리기', { waitWho: '가나 투자', status: '예정' }),
  wl = rec('worklog', '질의서 답변 초안 작성', { date: '2026-12-02', people: ['김가나'], orgs: ['가나 투자'], wtasks: [t1.id], wfiles: [{ p: '~/문서/실사/답변.xlsx', r: '만듦' }, { p: '~/문서/실사/원장.csv', r: '읽음' }] }),
  ask = rec('ask', '클로드에게 시킨 일', { targetId: t1.id, people: ['김가나'] }), gone = rec('event', '지운 약속', { people: ['지운 사람', '김가나'] }, { deleted: true });
const all = [proj, orgRec, t1, t2, t3, ev1, ev2, di, wait, wl, ask, gone], w = worldOf(all, kinds, nameIndex(all, kinds)), at = (name: string) => w.ents.findIndex(e => e.name === name), ent = (name: string) => w.ents[at(name)];
const linked = (a: string, b: string) => w.links.find(l => (l.a === at(a) && l.b === at(b)) || (l.a === at(b) && l.b === at(a)))?.n || 0;

describe('실체 지도: 점', () => {
  it('사람, 조직, 일, 장소, 자료가 점이 되고 기록의 종류는 점이 아니다', () => {
    expect(w.ents.map(e => `${e.type}:${e.name}`).sort()).toEqual(['file:답변.xlsx', 'org:가나 투자', 'person:김가나', 'person:박다라', 'place:합정 국수집', 'work:질의서 답변', 'work:투자 유치', 'work:회신 기다리기']);
  });
  it('이어지지 않은 할 일과 업무, 한 번만 혼자 나온 이름, 지운 기록과 클로드 요청의 이름은 점이 아니다', () => {
    for (const x of ['혼자 떨어진 업무', '혼자 떨어진 할 일', '한 번 나온 사람', '지운 사람', '클로드에게 시킨 일']) expect(at(x)).toBe(-1);
    expect(ent('김가나').recs).not.toContain(ask.id); expect(ent('김가나').recs).not.toContain(gone.id);
  });
  it('사람 칸에 적은 회사 이름은 조직의 점으로 모이고, 기록이 있는 실체는 그 기록을 가리킨다', () => {
    expect(w.ents.filter(e => e.name === '가나 투자').map(e => e.type)).toEqual(['org']); expect(ent('가나 투자').own).toBe(orgRec.id); expect(ent('가나 투자').recs.sort()).toEqual([proj.id, orgRec.id, wait.id, wl.id].sort());
    expect(ent('투자 유치')).toMatchObject({ own: proj.id, kind: 'wproject' }); expect(ent('질의서 답변')).toMatchObject({ own: t1.id, kind: 'wtask' }); expect(ent('김가나').own).toBeUndefined();
  });
  it('자료는 만들거나 고친 파일만, 읽기만 한 파일은 뺀다', () => { expect(at('답변.xlsx')).toBeGreaterThanOrEqual(0); expect(at('원장.csv')).toBe(-1); });
});

describe('실체 지도: 선과 점의 모습', () => {
  it('같은 기록에 함께 나온 것끼리 잇고 함께 나온 기록 수를 센다', () => {
    expect(linked('김가나', '합정 국수집')).toBe(2); expect(linked('김가나', '박다라')).toBe(1); expect(linked('김가나', '질의서 답변')).toBe(2); // 업무의 담당과 작업 기록
    expect(linked('질의서 답변', '투자 유치')).toBe(1); expect(linked('투자 유치', '가나 투자')).toBe(1); expect(linked('가나 투자', '박다라')).toBe(1); expect(linked('질의서 답변', '답변.xlsx')).toBe(1); expect(linked('박다라', '투자 유치')).toBe(0);
    const g = worldGraph(w); expect(g.nodes.length).toBe(w.ents.length); expect(g.edges.length).toBe(w.links.length); expect(g.nodes[at('김가나')]).toMatchObject({ kind: 'person', title: '김가나' }); expect(g.nodes[at('김가나')].deg).toBeGreaterThan(5);
  });
  it('점 하나: 함께 나온 것은 많이 나온 순, 얽힌 기록은 최근 것부터', () => {
    const v = entView(w, at('김가나'), id => all.find(r => r.id === id))!;
    expect(v.near.slice(0, 2).map(x => [x.ent.name, x.n])).toEqual([['질의서 답변', 2], ['합정 국수집', 2]]); expect(v.recs.map(r => r.title)).toEqual(['점심', '질의서 답변 초안 작성', '저녁', '질의서 답변']);
    expect(entView(w, 99, () => undefined)).toBeNull();
  });
  it('유형으로 좁히고, 점이 많으면 많이 얽힌 것만 남긴다', () => {
    const ni = nameIndex(all, kinds), people = worldOf(all, kinds, ni, { types: new Set(['person', 'place'] as const) });
    expect(people.ents.map(e => e.type).sort()).toEqual(['person', 'person', 'place']); expect(people.links.length).toBe(3);
    const few = worldOf(all, kinds, ni, { max: 3 }); expect(few.shown).toBe(3); expect(few.total).toBe(8); expect(few.ents[0].name).toBe('김가나'); expect(few.links.every(l => l.a < 3 && l.b < 3)).toBe(true);
  });
});
