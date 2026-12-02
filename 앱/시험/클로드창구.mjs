// 공식 MCP 클라이언트로 결 서버에 붙어 본다
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const transport = new StreamableHTTPClientTransport(new URL((process.env.JACHWI_URL || 'http://127.0.0.1:8799/') + 'mcp'), { requestInit: { headers: { Authorization: 'Bearer dev' } } });
const client = new Client({ name: 'jachwi-check', version: '0.0.1' });
await client.connect(transport);
console.log('연결됨. 서버:', JSON.stringify(client.getServerVersion()), '규격 판:', transport.protocolVersion ?? '(알 수 없음)');
const tools = await client.listTools();
console.log('도구', tools.tools.length, '개:', tools.tools.map(t => t.name).join(', '));
const kinds = await client.callTool({ name: 'list_kinds', arguments: {} });
const list = JSON.parse(kinds.content[0].text);
console.log('종류', list.length, '가지:', list.map(k => `${k.이름}(${k.기록수})`).join(', '));
const s = await client.callTool({ name: 'search_records', arguments: { kind: '일기', limit: 3 } });
console.log('일기 찾기:', JSON.parse(s.content[0].text).전체, '건');
// 관계 읽기 도구 둘: 화면 시험이 넣은 샘플의 회의록(회의에서 나온 할 일 셋, 참석 민준)과 민준이라는 이름으로 확인한다
for (const t of ['get_relations', 'find_by_name']) if (!tools.tools.some(x => x.name === t)) { console.error('도구가 없습니다: ' + t); process.exitCode = 1; }
const meet = JSON.parse((await client.callTool({ name: 'search_records', arguments: { query: '1차 점검', kind: '회의록', limit: 1 } })).content[0].text).기록[0];
if (meet) {
  const r = JSON.parse((await client.callTool({ name: 'get_relations', arguments: { id: meet.id } })).content[0].text);
  console.log('관계 읽기:', r.관계.map(g => `${g.관계}(${g.방향}) ${g.전체}건`).join(', ') || '없음', '/ 사람과 장소:', r.사람과장소.map(x => `${x.칸} ${x.이름}`).join(', '));
  if (!r.관계.some(g => g.관계 === '회의에서 나옴' && g.방향 === '가리켜짐' && g.전체 >= 3)) { console.error('회의록에서 나온 할 일이 관계로 보이지 않습니다'); process.exitCode = 1; }
  const who = JSON.parse((await client.callTool({ name: 'find_by_name', arguments: { name: '민준' } })).content[0].text);
  console.log('이름으로 찾기:', who.이름, (who.칸별 || []).map(g => `${g.칸} ${g.전체}건`).join(', '), '/ 본문 언급', who.본문언급?.전체, '건');
  if (!(who.칸별 || []).some(g => /참석/.test(g.칸))) { console.error('이름으로 회의록 참석을 찾지 못했습니다'); process.exitCode = 1; }
  const none = JSON.parse((await client.callTool({ name: 'find_by_name', arguments: { name: '없는이름가나다' } })).content[0].text); console.log('없는 이름:', none.안내 || JSON.stringify(none).slice(0, 80));
  // 여러 단계 따라가기: 회의록에서 두 단계(참석한 사람을 거쳐 그 사람이 맡은 할 일), 종류를 주면 그 종류만, 경로가 함께 온다
  const two = JSON.parse((await client.callTool({ name: 'get_relations', arguments: { id: meet.id, depth: 2 } })).content[0].text);
  const todo2 = JSON.parse((await client.callTool({ name: 'get_relations', arguments: { id: meet.id, depth: 3, kind: '할 일' } })).content[0].text);
  const badKind = await client.callTool({ name: 'get_relations', arguments: { id: meet.id, depth: 2, kind: '없는종류' } });
  const okDeep = two.단계 === 2 && two.찾은기록.length > 0 && two.찾은기록.every(x => x.단계 <= 2 && typeof x.경로 === 'string' && x.경로.startsWith(meet.제목)) && todo2.찾은기록.every(x => x.종류 === '할 일') && badKind.isError;
  console.log('여러 단계 읽기:', okDeep ? '통과' : '실패', `(두 단계 ${two.전체}건, 예: ${two.찾은기록[0]?.경로 || '없음'} / 세 단계 할 일 ${todo2.전체}건 / 없는 종류 ${badKind.isError ? '거절' : '받음'})`);
  if (!okDeep) process.exitCode = 1;
  if (tools.tools.filter(t => /^(create|update|add|set|move)_/.test(t.name)).length !== 11) { console.error('쓰기 도구의 수가 바뀌었습니다(자료 넣기의 create_table과 add_rows, 보기 설정의 set_view, 선택지의 add_options, 가계부 분류 규칙의 set_spend_rule, 종류 옮기기의 move_record까지 열하나)'); process.exitCode = 1; }
} else console.log('관계 읽기: 샘플 회의록이 없어 건너뜀');
// 관계 속성(값은 기록 id): 클로드가 제목으로 넣고, 읽을 때는 제목으로 받는지. 시험용 종류를 맞추기 길로 서버에 올린다
{
  const URL0 = process.env.JACHWI_URL || 'http://127.0.0.1:8799/', now = Date.now(), tag = now.toString(36).slice(-4);
  const kind = { id: 'reltest', name: '관계시험' + tag, group: '내 종류', cover: 'none', views: ['table'], props: [{ key: 'pb', name: '관련 책', type: 'rel', to: 'book', many: true, back: '관계시험' }], updatedAt: now };
  await fetch(URL0 + 'api/sync', { method: 'POST', headers: { Authorization: 'Bearer dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ since: 0, push: [{ type: 'kind', id: kind.id, doc: kind, updatedAt: now }] }) });
  const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return { err: !!r.isError, text: r.content[0].text }; };
  const book = await call('create_record', { kind: '책', title: '관계시험책' + tag });
  const made = await call('create_record', { kind: kind.name, title: '관계 기록' + tag, props: { '관련 책': ['관계시험책' + tag] } });
  const found = JSON.parse((await call('search_records', { query: '관계 기록' + tag })).text).기록[0];
  const md = found ? (await call('get_record', { id: found.id })).text : '';
  const miss = await call('create_record', { kind: kind.name, title: '없는 책', props: { '관련 책': '없는책제목' + tag } });
  const lk = JSON.parse((await call('list_kinds', {})).text).find(k => k.id === 'reltest');
  const bookId = (book.text.match(/id: ([\w-]+)/) || [])[1];
  const rel = bookId ? JSON.parse((await call('get_relations', { id: bookId })).text) : null;
  const ok = !made.err && JSON.stringify(found?.속성?.['관련 책']) === JSON.stringify(['관계시험책' + tag]) && md.includes('[[관계시험책' + tag + ']]') && miss.err && /찾지 못했습니다/.test(miss.text) && lk?.속성?.[0]?.가리키는종류 === '책' && rel?.관계?.some(g => g.방향 === '가리켜짐');
  console.log('관계 속성:', ok ? '통과' : '실패', `(만들기 ${made.err ? '오류' : '됨'}, 찾기 ${JSON.stringify(found?.속성)}, 없는 제목 ${miss.err ? '거절' : '받음'}, 종류 목록 ${JSON.stringify(lk?.속성?.[0])}, 책의 관계 ${rel?.관계?.map(g => g.관계 + g.방향).join(',')})`);
  if (!ok) process.exitCode = 1;
}
// 지식 표 읽기: 종류를 지식으로 주면 메모, 스크랩, 자료실, 책을 함께 찾고 계산 칸을 함께 준다. 없는 보기 이름은 고를 수 있는 보기를 알려 준다
{
  const call = async args => { const r = await client.callTool({ name: 'search_records', arguments: args }); return { err: !!r.isError, text: r.content[0].text }; };
  const tag = Date.now().toString(36).slice(-4);
  await client.callTool({ name: 'create_record', arguments: { kind: '스크랩', title: '지식시험 스크랩' + tag, props: { '읽기 상태': '읽을 것', '중요도': '높음' } } });
  const all = JSON.parse((await call({ kind: '지식', query: '지식시험', limit: 5 })).text), one = all.기록?.[0];
  const rd = JSON.parse((await call({ kind: '지식', view: '읽을 것', limit: 100 })).text), wrong = await call({ kind: '지식', view: '없는 보기' });
  const ok = one && one.지식 && one.지식.읽기상태 === '읽을 것' && typeof one.지식.연결수 === 'number' && one.지식.메모로옮김 === '옮기지 않음' && rd.보기 === '읽을 것' && rd.기록.some(r => r.제목 === '지식시험 스크랩' + tag) && wrong.err && /읽을 것/.test(wrong.text);
  console.log('지식 표 읽기:', ok ? '통과' : '실패', `(찾은 ${all.전체}건, 계산 칸 ${JSON.stringify(one?.지식)}, 읽을 것 ${rd.전체}건, 없는 보기 ${wrong.err ? '거절' : '받음'})`);
  if (!ok) process.exitCode = 1;
}
// 설정을 바꾸는 도구 둘: 선택지 더하기와 가계부의 분류 규칙(지어낸 이름으로)
{
  const text = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return { err: !!r.isError, t: r.content[0].text }; };
  const o1 = await text('add_options', { kind: '가계부', prop: '분류', options: ['시험분류가'] }), o2 = await text('add_options', { kind: '가계부', prop: '분류', options: ['시험분류가'] }), o3 = await text('add_options', { kind: '가계부', prop: '금액', options: ['x'] });
  const r1 = await text('set_spend_rule', { word: '가나편의', category: '시험분류나', tags: ['시험태그'] }), r2 = await text('set_spend_rule', { word: '가', category: '식비' }), r3 = await text('set_spend_rule', { word: '가나편의', remove: true });
  const cats = JSON.parse((await client.callTool({ name: 'list_kinds', arguments: {} })).content[0].text).find(k => k.이름 === '가계부')?.속성.find(p => p.이름 === '분류')?.선택지 || [];
  const okSet = !o1.err && /더했습니다/.test(o1.t) && /이미 있는/.test(o2.t) && o3.err && !r1.err && /분류 선택지에 시험분류나/.test(r1.t) && r2.err && /지웠습니다/.test(r3.t) && cats.includes('시험분류가') && cats.includes('시험분류나');
  console.log('설정 도구:', okSet ? '통과' : '실패', `(선택지 ${o1.err ? '거절' : '더함'}, 다시 ${/이미 있는/.test(o2.t) ? '그대로' : '?'}, 선택 속성 아님 ${o3.err ? '거절' : '받음'}, 규칙 ${r1.err ? '거절' : '정함'}, 짧은 말 ${r2.err ? '거절' : '받음'}, 지우기 ${/지웠습니다/.test(r3.t) ? '됨' : '?'})`);
  if (!okSet) process.exitCode = 1;
}
// 종류 옮기기: 지어낸 할 일을 만들어 업무로 옮기고 되돌린다
{
  const text = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return { err: !!r.isError, t: r.content[0].text }; };
  const made = await text('create_record', { kind: '할 일', title: '옮기기 시험 가나다', props: { 기한: '2026-12-31', 중요: true } }), id = (made.t.match(/[0-9a-f]{8}-[0-9a-f-]{27}/) || [])[0];
  const hasWork = list.some(k => k.id === 'wtask'), mv = id && hasWork ? await text('move_record', { id, kind: '업무' }) : null, back = mv && !mv.err ? await text('move_record', { id, kind: '할 일' }) : null, bad = id ? await text('move_record', { id, kind: '없는종류가나' }) : null;
  const okMv = !!id && (!hasWork || (mv && !mv.err && /업무으로 옮겼습니다|업무로 옮겼습니다/.test(mv.t) && back && !back.err)) && bad?.err;
  console.log('종류 옮기기:', okMv ? '통과' : '실패', `(만들기 ${made.err ? '거절' : '됨'}, ${hasWork ? `업무로 ${mv?.err ? '거절' : '옮김'}, 되돌리기 ${back?.err ? '거절' : '됨'}` : '업무 종류 없음'}, 없는 종류 ${bad?.err ? '거절' : '받음'})`);
  if (!okMv) process.exitCode = 1;
}
const bad = await client.callTool({ name: 'get_record', arguments: { id: '없는-id' } });
console.log('없는 기록 요청:', bad.isError ? '오류로 알려 줌: ' + bad.content[0].text : '오류 표시 없음');
await client.close();
