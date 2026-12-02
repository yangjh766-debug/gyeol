// 작업 기록 창구(/mcp/work)를 시험용 서버(8799)로 끝까지 돌린다. 일의 제목, 폴더, 파일 이름, 사람 이름은 모두 지어낸 것이다.
// 보는 것: 도구가 셋뿐인지, 다른 기록을 읽지 못하는지, 비밀번호와 출처 검사, 할 일에 이어지는지, 같은 기록을 고치는지, 지난 작업 읽기, 다리가 쓰는 창구(/mcp)는 그대로인지
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const URL0 = process.env.JACHWI_URL || 'http://127.0.0.1:8799/', H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let bad = 0; const ok = (name, pass, more = '') => { console.log(`${pass ? '통과' : '실패'}: ${name}${more ? ' (' + more + ')' : ''}`); if (!pass) bad++; };
const post = async (path, body, headers = H) => fetch(URL0 + path, { method: 'POST', headers, body: JSON.stringify(body) });
const changes = async () => (await (await post('api/sync', { since: 0, push: [] })).json()).changes || [];
const open = async path => { const c = new Client({ name: 'work-check', version: '0.0.1' }); await c.connect(new StreamableHTTPClientTransport(new URL(URL0 + path), { requestInit: { headers: { Authorization: 'Bearer dev' } } })); return c; };
const text = r => r.content?.[0]?.text || '';

const tag = Date.now().toString(36).slice(-5), now = Date.now();
const todo = { id: 'wl-todo-' + tag, kind: 'todo', title: `질의서 정리 대응 ${tag}`, body: '할 일의 본문은 창구로 나가지 않는다', props: { status: '예정', date: '2026-12-03' }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
const diary = { id: 'wl-diary-' + tag, kind: 'diary', title: `질의서 ${tag} 이야기를 적은 일기`, body: '일기의 본문', props: { date: '2026-12-02' }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
await post('api/sync', { since: 0, push: [todo, diary].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt })) });

// 1. 비밀번호와 출처
const init = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'x', version: '0' } } };
ok('비밀번호가 없으면 거절', (await post('mcp/work', init, { 'Content-Type': 'application/json' })).status === 401);
ok('다른 사이트에서 온 요청은 거절', (await post('mcp/work', init, { ...H, Origin: 'https://example.com' })).status === 403);

// 2. 도구는 셋뿐이고 다른 기록을 읽는 도구는 없다
const work = await open('mcp/work'), tools = (await work.listTools()).tools.map(t => t.name).sort();
ok('도구는 셋', tools.join(',') === 'find_tasks,log_work,recent_work', tools.join(', '));
ok('서버 이름과 안내', work.getServerVersion()?.name === 'gyeol-work' && /log_work/.test(work.getInstructions() || ''));
for (const t of ['search_records', 'get_record', 'list_kinds', 'update_record', 'day_footprint']) { const r = await work.callTool({ name: t, arguments: { id: diary.id, query: tag } }); ok(`${t}는 이 창구에 없다`, !!r.isError && !text(r).includes('일기의 본문')); }

// 3. 이을 일 찾기: 할 일만, 제목과 상태와 기한만
const found = JSON.parse(text(await work.callTool({ name: 'find_tasks', arguments: { query: `질의서 ${tag}` } })));
ok('할 일을 찾고 일기는 찾지 않는다', found.length === 1 && found[0].id === todo.id, JSON.stringify(found).slice(0, 120));
ok('본문과 다른 속성은 주지 않는다', Object.keys(found[0]).every(k => ['id', '종류', '제목', '상태', '기한', '프로젝트', '완료'].includes(k)));

// 4. 남기기
const args = { title: `질의서 답변 초안 작성 ${tag}`, summary: '## 한 일\n질의 열두 개에 답변 초안을 쓰고 숫자를 원장과 맞췄다. 인증 값 sk-abcdefghijklmnopqrstuvwx 는 적지 않는다.\n\n## 남은 일\n7번 질의의 기준을 정해야 한다.', gist: '답변 초안을 썼다',
  folder: `/Users/someone/문서/실사 ${tag}`, files: [{ path: `/Users/someone/문서/실사 ${tag}/답변.xlsx`, note: '초안 작성' }], tasks: [todo.id, '없는 일 가나다'], people: ['김가나'], tags: ['#실사'] };
const r1 = await work.callTool({ name: 'log_work', arguments: args }), id = (text(r1).match(/id ([0-9a-f-]{36})/) || [])[1];
ok('남기면 id를 돌려주고 찾지 못한 일을 알린다', !r1.isError && !!id && text(r1).includes(todo.title) && text(r1).includes('없는 일 가나다'), text(r1).slice(0, 90));
const rec1 = (await changes()).find(c => c.type === 'rec' && c.id === id)?.doc;
ok('작업 기록 종류로, 클로드가 만든 기록으로 들어간다', rec1?.kind === 'worklog' && rec1.owner === 'claude' && rec1.cAt === rec1.updatedAt);
ok('속성과 숨은 값', rec1?.props.dir === `실사 ${tag}` && rec1.props.wdir === `~/문서/실사 ${tag}` && rec1.props.tool === 'Claude Code' && rec1.props.wtasks?.join() === todo.id && rec1.props.people?.join() === '김가나' && rec1.props.tags?.join() === '실사' && rec1.props.wfiles?.[0]?.p === `~/문서/실사 ${tag}/답변.xlsx`, JSON.stringify(rec1?.props).slice(0, 160));
ok('본문에 다룬 파일을 적고 인증 값과 계정 이름은 남기지 않는다', rec1?.body.includes('## 다룬 파일') && rec1.body.includes('[가림]') && !rec1.body.includes('sk-abc') && !JSON.stringify(rec1).includes('/Users/someone'));

// 5. 고치기: id를 주면 같은 기록, id가 없어도 날짜와 폴더와 제목이 같으면 같은 기록
const r2 = await work.callTool({ name: 'log_work', arguments: { ...args, id, summary: '## 한 일\n7번 질의의 기준을 정하고 답변을 마무리했다. 최종본을 넘겼다.', files: [{ path: `/Users/someone/문서/실사 ${tag}/근거.pdf` }], tasks: [] } });
const r3 = await work.callTool({ name: 'log_work', arguments: { ...args, summary: '## 한 일\n같은 날 같은 폴더에서 같은 제목으로 한 번 더 남긴다. 기록은 하나여야 한다.', tasks: [] } });
const logs = (await changes()).filter(c => c.type === 'rec' && c.doc.kind === 'worklog' && !c.doc.deleted && c.doc.title.includes(tag));
ok('같은 기록을 고친다', !r2.isError && !r3.isError && logs.length === 1 && logs[0].doc.props.wfiles.length === 2 && logs[0].doc.props.wtasks.join() === todo.id && logs[0].doc.body.includes('한 번 더'), `기록 ${logs.length}건`);
ok('제목이나 본문이 없으면 받지 않는다', !!(await work.callTool({ name: 'log_work', arguments: { title: '제목만' } })).isError && !!(await work.callTool({ name: 'log_work', arguments: { summary: args.summary } })).isError);

// 6. 지난 작업 읽기
const back = text(await work.callTool({ name: 'recent_work', arguments: { folder: `/Users/someone/문서/실사 ${tag}/하위` } }));
ok('같은 폴더의 지난 작업을 읽는다', back.includes(args.title) && back.includes(todo.title));
ok('다른 폴더에서는 나오지 않는다', !text(await work.callTool({ name: 'recent_work', arguments: { folder: `/Users/someone/문서/다른 ${tag}` } })).includes(args.title));
ok('일로 좁혀 읽는다', text(await work.callTool({ name: 'recent_work', arguments: { task: todo.id } })).includes(args.title));

// 7. 다리가 쓰는 창구(/mcp)는 그대로이고, 거기서는 할 일의 관계로 보인다
const main = await open('mcp'), mt = (await main.listTools()).tools.map(t => t.name);
ok('다리의 창구에는 작업 기록 도구가 없다', !mt.includes('log_work') && !mt.includes('find_tasks') && mt.includes('search_records'));
const rel = JSON.parse(text(await main.callTool({ name: 'get_relations', arguments: { id: todo.id } })));
ok('할 일에서 작업 기록이 관계로 보인다', (rel.관계 || []).some(g => g.관계 === '작업한 일' && g.방향 === '가리켜짐' && g.전체 === 1), (rel.관계 || []).map(g => `${g.관계}(${g.방향}) ${g.전체}`).join(', '));
const kinds = JSON.parse(text(await main.callTool({ name: 'list_kinds', arguments: {} })));
ok('종류 목록에 작업 기록이 있다', kinds.some(k => k.이름 === '작업 기록'));

// 8. 연결한 때를 상태 문서로 남긴다(내용은 없다)
const link = (await changes()).find(c => c.type === 'pull' && c.id === 'worklink')?.doc;
ok('연결한 때만 적는다', !!link && typeof link.at === 'number' && Object.keys(link).sort().join() === 'at,id,updatedAt', JSON.stringify(link));

// 9. 시간을 단서로: 오늘의 핵심에 지금 시간대로 올려 둔 일은 제목이 달라도 앞에 「지금」으로 나오고, 잇지 않고 남기면 그 일을 알려 준다
{
  const k = new Date(Date.now() + 9 * 3600 * 1000), nm = k.getUTCHours() * 60 + k.getUTCMinutes(), day = k.toISOString().slice(0, 10), hm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const t2 = { ...todo, id: 'wl-todo2-' + tag, title: `제목이 전혀 다른 일 ${tag}`, props: { status: '예정' } }, proj = { ...todo, id: 'wl-proj-' + tag, kind: 'wproject', title: `시험 프로젝트 ${tag}`, props: {}, space: 'work' };
  const focus = { ...todo, id: 'wl-focus-' + tag, kind: 'focus', title: t2.title, props: { date: day, slot: `${hm(Math.max(0, nm - 20))}~${hm(Math.min(1439, nm + 40))}`, ref: t2.id, status: '예정' } };
  await post('api/sync', { since: 0, push: [t2, focus, proj].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt })) });
  const first = JSON.parse(text(await work.callTool({ name: 'find_tasks', arguments: {} })))[0];
  ok('지금 시간대의 일이 맨 앞에 표시와 함께 나온다', first?.id === t2.id && first.지금 === true && /~/.test(first.오늘계획 || ''), JSON.stringify(first).slice(0, 140));
  const a2 = { title: `분기 자료 정리 ${tag}`, summary: '## 한 일\n자료를 모아 표로 정리했다. 숫자는 원장과 맞췄고 남은 일은 없다.', folder: `/Users/someone/문서/분기 ${tag}`, type: '분석과 계산', status: '확인 필요', orgs: ['가나 투자'], project: proj.title, ...(nm >= 10 ? { started: hm(nm - 10) } : {}),
    files: [{ path: `/Users/someone/문서/분기 ${tag}/정리.xlsx`, role: '만듦' }, { path: `/Users/someone/문서/분기 ${tag}/원장.csv`, role: '읽음' }] };
  const r5 = await work.callTool({ name: 'log_work', arguments: a2 }), id5 = (text(r5).match(/id ([0-9a-f-]{36})/) || [])[1];
  ok('잇지 않고 남기면 지금 시간대의 일을 알려 준다', !r5.isError && text(r5).includes('지금 시간대에 하기로 잡아 둔 일') && text(r5).includes(t2.title), text(r5).slice(-150));
  const r6 = await work.callTool({ name: 'log_work', arguments: { ...a2, id: id5, tasks: [t2.id], status: '완료' } }), d5 = (await changes()).find(c => c.type === 'rec' && c.id === id5)?.doc;
  ok('이으면 더 알리지 않는다', !r6.isError && !text(r6).includes('지금 시간대에') && d5?.props.wtasks?.join() === t2.id);
  ok('속성이 채워진다', d5?.props.type === '분석과 계산' && d5.props.status === '완료' && d5.props.project === proj.title && d5.props.outs?.join() === '정리.xlsx' && d5.props.orgs?.join() === '가나 투자' && d5.props.nfile === 2 && (nm < 10 || /^\d\d:\d\d~\d\d:\d\d$/.test(d5.props.slot || '')), JSON.stringify({ 유형: d5?.props.type, 상태: d5?.props.status, 프로젝트: d5?.props.project, 산출물: d5?.props.outs, 파일수: d5?.props.nfile, 시간: d5?.props.slot }));
  ok('본문의 파일에 갈래가 적힌다', /정리\.xlsx` \(만듦\)/.test(d5?.body || ''));
}

await work.close(); await main.close();
console.log(bad ? `\n작업 기록: 실패 ${bad}건` : '\n작업 기록: 모두 통과');
process.exit(bad ? 1 : 0);
