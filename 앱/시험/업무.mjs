// 업무 공간의 서버 쪽을 시험용 서버(8799)로 확인한다: 예전 판의 업무 종류를 쓰던 사람에게 새 칸과 상태가 보이는지, 업무 공간 만들기를 다시 불러도 기록이 그대로인지,
// 반복 업무 자동 시작이 기본으로 꺼져 있는지, 회의록 링크 가져오기가 tiro 공유 링크만 받는지. 바깥 주소에는 접속하지 않는다(링크 검사는 받기 전에 끝난다)

const URL = process.env.JACHWI_URL || 'http://127.0.0.1:8799/', H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
const bad = [], check = (ok, msg) => { if (!ok) bad.push(msg); console.log((ok ? '통과: ' : '실패: ') + msg); };
const post = async (path, body) => { const r = await fetch(URL + path.replace(/^\//, ''), { method: 'POST', headers: H, body: JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
const mcp = async (name, args = {}) => { const r = await post('mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }); return r.j.result?.content?.[0]?.text || ''; };

// 1. 예전 판의 업무 종류(기다리는 상대, 요청한 날, 반복 업무 없음)와 기록 하나를 넣는다. 사용자가 상태 선택지를 줄여 두었다
const now = Date.now(), p = (key, name, type, options, from) => ({ key, name, type, ...(options ? { options } : {}), ...(from ? { from } : {}) }), base = { cover: 'none', space: 'work', group: '업무', updatedAt: now }, tags = p('tags', '태그', 'tags');
const old = [
  { ...base, id: 'wtask', name: '업무', views: ['quad', 'board', 'table', 'calendar'], props: [p('imp', '중요', 'check'), p('urg', '긴급', 'check'), p('status', '상태', 'select', ['대기', '진행 중', '완료']), p('proj', '프로젝트', 'select', [], 'wproject'), p('who', '담당', 'select', ['나', '클로드', '팀', '외부']), p('date', '기한', 'date'), tags] },
  { ...base, id: 'wproject', name: '프로젝트', views: ['board', 'table'], props: [p('status', '단계', 'select', ['검토', '진행', '마무리', '종료']), p('date', '마감', 'date'), tags] },
  { ...base, id: 'worg', name: '회사', views: ['table'], props: [p('role', '구분', 'select', ['투자사', '거래처']), tags] },
  { ...base, id: 'wdecision', name: '결정 기록', views: ['list'], props: [p('date', '날짜', 'date'), tags] },
];
const rec = { id: 'work-check-1', kind: 'wtask', title: '감사 계약서 회신', body: '', props: { status: '진행 중', proj: null, date: null, tags: [] }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
await post('api/sync', { since: 0, push: [...old.map(k => ({ type: 'kind', id: k.id, doc: k, updatedAt: now })), { type: 'rec', id: rec.id, doc: rec, updatedAt: now }] });
const kinds = JSON.parse(await mcp('list_kinds')), wt = kinds.find(k => k.id === 'wtask');
check(wt && wt.속성.some(p => p.이름 === '기다리는 상대') && wt.속성.some(p => p.이름 === '요청한 날'), '예전 업무 종류에도 기다리는 상대와 요청한 날이 보인다(클로드 창구)');
check(wt && JSON.stringify(wt.속성.find(p => p.이름 === '상태').선택지) === JSON.stringify(['대기', '진행 중', '회신 대기', '완료']), '상태에 회신 대기가 완료 앞에 생기고 사용자가 줄인 선택지는 그대로다');
// 2. 업무 공간 만들기를 다시 불러도 예시를 다시 넣지 않고, 빠진 종류(반복 업무)만 더한다
const setup = await post('api/work/setup', {}); check(setup.j.recs === 0 && setup.j.kinds === 1, `업무 공간 만들기를 다시 부르면 반복 업무 종류만 더한다(종류 ${setup.j.kinds}, 기록 ${setup.j.recs})`);
const got = await mcp('get_record', { id: rec.id });
check(got.includes('감사 계약서 회신') && got.includes('진행 중'), '쓰던 업무 기록은 그대로다');
// 3. 반복 업무 자동 시작은 기본으로 꺼져 있다. 직접 불러도 자동 시작을 체크한 묶음이 없으면 만들지 않는다
const due = await fetch(URL + 'api/auto/due?hour=9&dow=1', { headers: H }).then(r => r.json()); check(!due.jobs.some(j => j.name === 'pack'), '자동화가 기본으로 반복 업무를 시작하지 않는다');
const pk = await post('api/work/pack', {}); check(pk.status === 200 && pk.j.made === 0, '자동 시작을 체크한 묶음이 없으면 업무를 만들지 않는다');
// 4. 회의록 링크 가져오기: tiro 공유 링크가 아니면 받지 않는다. 링크가 맞아도 회의록이 없으면 받기 전에 멈춘다
for (const u of ['https://example.com/a', 'http://tiro.ooo/ko/s/a', 'https://tiro.ooo.example.com/s/a', 'file:///etc/hosts']) { const r = await post('api/meeting/link', { id: 'x', url: u }); check(r.status === 400 && r.j.error === '지금은 tiro 공유 링크만 가져올 수 있습니다', `${u}는 받지 않는다`); }
const nf = await post('api/meeting/link', { id: '없는-회의록', url: 'https://tiro.ooo/ko/s/abc' }); check(nf.status === 404, '회의록이 없으면 링크를 받기 전에 멈춘다');
if (bad.length) { console.error(`\n업무 시험 실패 ${bad.length}건`); process.exit(1); }
console.log('\n업무 시험 통과');
