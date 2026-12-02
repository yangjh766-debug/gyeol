// 작업 기록(worklog.ts)의 시험. 일의 제목, 폴더, 파일 이름, 사람 이름은 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest';
import { builtinKinds, Kind, Rec } from './model';
import { linkIndex } from './zettel';
import { relationIndex, relationsOf, nameIndex } from './relations';
import { cleanWork, fileRecIds, findTasks, findWork, folderName, recentWork, resolveTasks, scrub, taskBrief, tildePath, withFiles, WL, WORK_GUIDE, WORK_KIND, workCmd, workDoc, workMarkdown } from './worklog';

const kinds = new Map<string, Kind>(builtinKinds().map(k => [k.id, k]));
kinds.set('wtask', { id: 'wtask', name: '업무', group: '업무', space: 'work', cover: 'none', views: ['table'], updatedAt: 1, props: [{ key: 'status', name: '상태', type: 'select', options: ['예정', '진행 중', '완료'] }, { key: 'date', name: '기한', type: 'date' }, { key: 'project', name: '프로젝트', type: 'select', options: [], from: 'wproject' }] });
kinds.set('wproject', { id: 'wproject', name: '프로젝트', group: '업무', space: 'work', cover: 'none', views: ['table'], updatedAt: 1, props: [{ key: 'status', name: '상태', type: 'select', options: ['진행 중', '완료'] }] });
let n = 0;
const rec = (kind: string, title: string, props: Record<string, any> = {}, more: Partial<Rec> = {}): Rec => ({ id: 'r' + (++n), kind, title, body: '', props, photos: [], createdAt: 1000 + n, updatedAt: 1000 + n, owner: 'me', space: 'home', ...more });
const T = '2026-12-02';
const good = { title: '질의서 답변 초안 작성', summary: '## 한 일\n질의 열두 개에 답변 초안을 쓰고 숫자를 원장과 맞췄다.\n\n## 남은 일\n7번 질의의 기준을 정해야 한다.' };

describe('작업 기록: 받은 값 다듬기', () => {
  it('제목과 본문이 있어야 받는다', () => {
    expect(cleanWork({ summary: good.summary }, T)).toMatchObject({ ok: false });
    expect(cleanWork({ title: '제목만', summary: '짧음' }, T)).toMatchObject({ ok: false });
    const c = cleanWork(good, T); expect(c.ok).toBe(true); if (c.ok) expect(c.value).toMatchObject({ title: good.title, date: T, tool: 'Claude Code', tasks: [], files: [], folder: '' });
  });
  it('날짜, 도구, 길이를 한도 안에서 받는다', () => {
    const c = cleanWork({ ...good, title: '가'.repeat(300), date: '2026-13-40', tool: '없는 도구', tags: ['#결산', '결산', ' 실사 '], people: '김가나', tasks: ['a', 'a', 'b'] }, T);
    expect(c.ok).toBe(true); if (!c.ok) return;
    expect(c.value.title.length).toBe(WL.title); expect(c.value.date).toBe(T); expect(c.value.tool).toBe('Claude Code');
    expect(c.value.tags).toEqual(['결산', '실사']); expect(c.value.people).toEqual(['김가나']); expect(c.value.tasks).toEqual(['a', 'b']);
    const d = cleanWork({ ...good, date: '2026-11-30', tool: '코덱스' }, T); if (d.ok) expect(d.value).toMatchObject({ date: '2026-11-30', tool: '코덱스' });
  });
  it('경로의 홈 폴더를 ~로 적고 같은 파일은 한 번만 받는다', () => {
    expect(tildePath('/Users/someone/문서/실사/')).toBe('~/문서/실사'); expect(tildePath('/Volumes/외장/자료')).toBe('/Volumes/외장/자료'); expect(folderName('/Users/someone/문서/실사')).toBe('실사');
    const c = cleanWork({ ...good, folder: '/Users/someone/문서/실사', files: [{ path: '/Users/someone/문서/실사/답변.xlsx', note: '답변 초안 작성' }, '/Users/someone/문서/실사/답변.xlsx', { path: '' }, { path: '/Users/someone/문서/실사/원장.csv' }] }, T);
    if (c.ok) { expect(c.value.folder).toBe('~/문서/실사'); expect(c.value.files).toEqual([{ p: '~/문서/실사/답변.xlsx', n: '답변 초안 작성' }, { p: '~/문서/실사/원장.csv' }]); }
    const many = cleanWork({ ...good, files: Array.from({ length: 100 }, (_, i) => `/tmp/f${i}.txt`) }, T); if (many.ok) expect(many.value.files.length).toBe(WL.files);
  });
  it('주민등록번호와 인증 값의 모양은 가린다', () => {
    expect(scrub('번호 900101-1234567 입니다')).toBe('번호 [가림] 입니다');
    expect(scrub('키 sk-abcdefghijklmnopqrstuv 와 ghp_abcdefghijklmnopqrstuvwx')).not.toMatch(/sk-abc|ghp_abc/);
    expect(scrub('2026-12-02에 12건을 처리했다')).toBe('2026-12-02에 12건을 처리했다');
    const c = cleanWork({ title: '설정', summary: '인증 값은 Bearer abcdefghijklmnopqrstuvwxyz012345 로 두었다. 나머지는 그대로다.' }, T); if (c.ok) expect(c.value.body).toContain('[가림]');
  });
});

describe('작업 기록: 이을 일 찾기', () => {
  const a = rec('todo', '질의서 정리 대응', { status: '예정', date: '2026-12-03' }), b = rec('wtask', '10월 결산', { status: '진행 중', date: '2026-12-01', project: '월 결산' }), c = rec('wtask', '10월 결산', { status: '완료' }),
    p = rec('wproject', '월 결산', { status: '진행 중' }), d = rec('todo', '지운 일', {}, { deleted: true }), e = rec('diary', '질의서 정리 대응한 날'), all = [a, b, c, p, d, e];
  it('id, 같은 제목(완료하지 않은 것 먼저), 하나뿐인 부분 일치 순으로 찾는다', () => {
    expect(resolveTasks([a.id], all, kinds)).toEqual({ ids: [a.id], missed: [] });
    expect(resolveTasks(['10월 결산'], all, kinds).ids).toEqual([b.id]);
    expect(resolveTasks(['질의서'], all, kinds).ids).toEqual([a.id]);
    expect(resolveTasks(['결산'], all, kinds)).toEqual({ ids: [], missed: ['결산'] }); // 여럿이면 고르지 않는다
    expect(resolveTasks(['지운 일', e.id, '월 결산'], all, kinds)).toEqual({ ids: [p.id], missed: ['지운 일', e.id] }); // 지운 것과 다른 종류는 잇지 않는다
  });
  it('찾아 줄 때는 할 일, 업무, 프로젝트의 제목과 상태와 기한만 준다', () => {
    const open = findTasks(all, kinds, ''); expect(open.map(r => r.id)).toEqual([b.id, a.id]); // 완료와 프로젝트를 빼고 기한순
    expect(findTasks(all, kinds, '결산').map(r => r.id)).toEqual([b.id, p.id, c.id]); // 낱말을 주면 프로젝트와 완료한 것도, 완료는 뒤로
    expect(findTasks(all, kinds, '질의서 대응').map(r => r.id)).toEqual([a.id]);
    expect(taskBrief(b, kinds)).toEqual({ id: b.id, 종류: '업무', 제목: '10월 결산', 상태: '진행 중', 기한: '2026-12-01', 프로젝트: '월 결산' });
    expect(taskBrief(c, kinds)).toMatchObject({ 완료: true }); expect(JSON.stringify(taskBrief(rec('todo', '본문이 있는 일', {}, { body: '본문 글' }), kinds))).not.toContain('본문 글');
  });
});

describe('작업 기록: 기록 만들기와 고치기', () => {
  it('본문 끝에 다룬 파일 묶음을 두고, 다시 적으면 그 묶음만 바꾼다', () => {
    const one = withFiles('## 한 일\n초안을 썼다.', [{ p: '~/실사/답변.xlsx', n: '초안 작성' }, { p: '~/실사/원장.csv' }]);
    expect(one).toBe('## 한 일\n초안을 썼다.\n\n## 다룬 파일\n- `~/실사/답변.xlsx`: 초안 작성\n- `~/실사/원장.csv`');
    expect(withFiles(one + '\n\n## 남은 일\n없음', [{ p: '~/실사/새 파일.md' }])).toBe('## 한 일\n초안을 썼다.\n\n## 남은 일\n없음\n\n## 다룬 파일\n- `~/실사/새 파일.md`');
    expect(withFiles(one, [])).toBe('## 한 일\n초안을 썼다.');
  });
  it('새 기록의 값: 폴더 이름, 숨은 값, 이은 일', () => {
    const c = cleanWork({ ...good, folder: '/Users/someone/문서/실사', gist: '답변 초안을 썼다', files: [{ path: '/Users/someone/문서/실사/답변.xlsx' }], people: ['김가나'], tags: ['실사'] }, T); if (!c.ok) throw new Error('값');
    const d = workDoc(c.value, ['t1'], ['f1']);
    expect(d.props).toMatchObject({ date: T, dir: '실사', tool: 'Claude Code', gist: '답변 초안을 썼다', people: ['김가나'], tags: ['실사'], wdir: '~/문서/실사', wtasks: ['t1'], wdocs: ['f1'], wfiles: [{ p: '~/문서/실사/답변.xlsx' }] });
    expect(d.body.endsWith('## 다룬 파일\n- `~/문서/실사/답변.xlsx`')).toBe(true);
  });
  it('같은 기록은 id나 날짜와 폴더와 제목으로 찾는다', () => {
    const w = rec(WORK_KIND, '질의서 답변 초안 작성', { date: T, wdir: '~/문서/실사' }), other = rec(WORK_KIND, '질의서 답변 초안 작성', { date: '2026-12-01', wdir: '~/문서/실사' }), gone = rec(WORK_KIND, '지운 것', { date: T }, { deleted: true });
    const v = (x: any) => { const c = cleanWork({ ...good, ...x }, T); if (!c.ok) throw new Error('값'); return c.value; };
    expect(findWork([w, other, gone], v({ folder: '/Users/someone/문서/실사' }))?.id).toBe(w.id);
    expect(findWork([w, other, gone], v({ id: other.id, title: '다른 제목' }))?.id).toBe(other.id);
    expect(findWork([w, other, gone], v({ folder: '/Users/someone/다른 폴더' }))).toBeUndefined();
    expect(findWork([w, other, gone], v({ id: gone.id, title: '지운 것' }))).toBeUndefined();
  });
  it('고칠 때: 클로드가 마지막으로 고쳤으면 본문을 바꾸고, 사용자가 손댔으면 아래에 덧붙인다. 이은 일과 파일은 더한다', () => {
    const first = cleanWork({ ...good, folder: '/Users/someone/문서/실사', files: [{ path: '/Users/someone/문서/실사/답변.xlsx', note: '초안' }], tags: ['실사'] }, T); if (!first.ok) throw new Error('값');
    const d0 = workDoc(first.value, ['t1'], []), old = rec(WORK_KIND, d0.title, d0.props, { body: d0.body, cAt: 5000, updatedAt: 5000 });
    const next = cleanWork({ title: '질의서 답변 마무리', summary: '## 한 일\n7번 질의의 기준을 정하고 답변을 마무리했다.', files: [{ path: '/Users/someone/문서/실사/답변.xlsx', note: '최종본' }, { path: '/Users/someone/문서/실사/근거.pdf' }], tags: ['마감'] }, '2026-12-03'); if (!next.ok) throw new Error('값');
    const d1 = workDoc(next.value, ['t2'], ['f9'], old);
    expect(d1.title).toBe('질의서 답변 마무리'); expect(d1.body).toContain('마무리했다'); expect(d1.body).not.toContain('열두 개');
    expect(d1.props).toMatchObject({ date: T, dir: '실사', wdir: '~/문서/실사', wtasks: ['t1', 't2'], wdocs: ['f9'], tags: ['실사', '마감'] });
    expect(d1.props.wfiles).toEqual([{ p: '~/문서/실사/답변.xlsx', n: '최종본' }, { p: '~/문서/실사/근거.pdf' }]);
    const edited = { ...old, body: old.body.replace('열두 개', '열세 개'), title: '내가 고친 제목', updatedAt: 6000 }; // 사용자가 손댄 기록
    const d2 = workDoc(next.value, [], [], edited);
    expect(d2.title).toBe('내가 고친 제목'); expect(d2.body).toContain('열세 개'); expect(d2.body).toContain('## 이어서 한 일(2026-12-03)'); expect(d2.body.match(/## 다룬 파일/g)?.length).toBe(1);
  });
  it('다룬 파일이 파일 기록으로 있으면 그 기록의 id를 찾는다', () => {
    const f = rec('file', '답변.xlsx', { fsrc: { root: '/Users/someone/문서', rel: '실사/답변.xlsx' } }), g = rec('file', '다른.md', { fsrc: { root: '~/문서', rel: '다른.md' } });
    expect(fileRecIds([{ p: '~/문서/실사/답변.xlsx' }, { p: '~/문서/없는.md' }], [f, g])).toEqual([f.id]); expect(fileRecIds([{ p: '~/문서/다른.md' }], [f, g])).toEqual([g.id]);
  });
});

describe('작업 기록: 지난 작업 읽기와 관계', () => {
  const t = rec('todo', '질의서 정리 대응', { status: '예정' });
  const w1 = rec(WORK_KIND, '질의서 답변 초안', { date: '2026-12-01', wdir: '~/문서/실사', wtasks: [t.id], gist: '초안을 썼다', people: ['김가나'], tags: [] }, { body: '## 한 일\n초안', owner: 'claude' }),
    w2 = rec(WORK_KIND, '질의서 답변 마무리', { date: '2026-12-02', wdir: '~/문서/실사/최종', wtasks: [t.id] }, { body: '## 한 일\n마무리' }),
    w3 = rec(WORK_KIND, '덱 고치기', { date: '2026-12-02', wdir: '~/문서/발표' }, { body: '## 한 일\n표지' }), all = [t, w1, w2, w3];
  it('폴더(위아래 포함), 일, 낱말로 좁히고 최근 것부터 준다', () => {
    expect(recentWork(all, {}).map(r => r.id)).toEqual([w3.id, w2.id, w1.id]);
    expect(recentWork(all, { folder: '/Users/someone/문서/실사' }).map(r => r.id)).toEqual([w2.id, w1.id]);
    expect(recentWork(all, { folder: '/Users/someone/문서/실사/최종' }).map(r => r.id)).toEqual([w2.id, w1.id]);
    expect(recentWork(all, { folder: '/Users/someone/문서/실' })).toEqual([]); // 이름의 앞부분만 같은 폴더는 다른 폴더다
    expect(recentWork(all, { task: t.id, limit: 1 }).map(r => r.id)).toEqual([w2.id]); expect(recentWork(all, { query: '표지' }).map(r => r.id)).toEqual([w3.id]);
    expect(workMarkdown(w1, id => id === t.id ? t.title : '')).toContain('이은 일: 질의서 정리 대응');
  });
  it('이은 할 일의 관계와 사람 이름에 잡힌다', () => {
    const ix = relationIndex(all, kinds, linkIndex(all), { today: T, weekStart: 0 as const });
    expect(relationsOf(ix, t.id).filter(x => x.dir === 'in').map(x => x.id).sort()).toEqual([w1.id, w2.id].sort());
    expect(relationsOf(ix, w1.id).some(x => x.id === t.id && x.dir === 'out')).toBe(true);
    expect(nameIndex(all, kinds).people.get('김가나')?.refs.some(x => x.rec.id === w1.id)).toBe(true);
  });
  it('안내와 등록 명령', () => {
    expect(WORK_GUIDE.length).toBeLessThan(1900); expect(WORK_GUIDE).toContain('log_work');
    expect(workCmd('http://127.0.0.1:8787/', '')).toBe('claude mcp add --scope user --transport http gyeol http://127.0.0.1:8787/mcp/work --header "Authorization: Bearer dev"');
  });
});
