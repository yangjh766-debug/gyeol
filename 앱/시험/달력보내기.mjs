// 구글 캘린더 읽기(기간)와 보내기(2026-12-01)를 실제 구글 캘린더와 실제 Claude Code 없이 끝까지 돌려 본다.
// 1. 시험용 서버(8799)의 다리 자리에 중계(8792)를 두고 흉내 낸 다리 답으로: 기간 읽기 창구(/api/agenda/range)의 설정 확인과 답 검사와 날짜별 저장,
//    보내기 창구(/api/calendar/send)의 설정 꺼짐 거절, 자동화와 규칙 표시 거절, 확인 표시 없음 거절, 값의 형식과 길이 거절, 본문과 다른 속성을 보내지 않음,
//    같은 기록 두 번 막기, 동시에 두 번 눌러도 한 번만, 다리가 꺼졌을 때와 커넥터나 만들기 도구가 없을 때의 안내, 실패하면 보낸 표시를 남기지 않음.
// 2. 시험용 다리(8791)를 흉내 낸 claude 명령으로 띄워: 보내기 일에서 다리가 Claude Code에 일정 만들기 도구 하나만 허락하고 나머지는 이름으로 막는지,
//    실행의 첫 줄에 허락하지 않은 도구가 보이면 멈추는지, 만들기 도구를 부르지 않은 답을 믿지 않는지, 다리도 값을 다시 검사하는지.
// 실제 구글 캘린더에 일정을 만들지 않는다. 구독 사용량을 쓰지 않는다. 켜 둔 8787 서버와 8790 다리는 건드리지 않는다: node 시험/달력보내기.mjs
import http from 'node:http';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', RELAY = 8792, DATA = join(app, '.data-test-gcal'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (base, path, body) => { const r = await fetch(base + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const sync = () => post(URL, '/api/sync', { since: 0 }).then(r => r.changes || []);
const settings = (doc, n) => post(URL, '/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + n, doc: { holidays: [], budget: null, ...doc, updatedAt: Date.now() + n } }] });
const recOf = async id => (await sync()).find(c => c.type === 'rec' && c.id === id)?.doc;

// 중계: 흉내 낸 다리. 받은 요청을 남기고, 정해 둔 답(answer)을 준다. off면 연결을 끊는다(다리가 꺼진 흉내). wait만큼 늦게 답한다
const got = []; let answer = null, off = false, wait = 0;
const relay = http.createServer((q, s) => { let body = ''; q.on('data', d => { body += d; }); q.on('end', async () => {
  if (off) return s.destroy();
  got.push({ url: q.url, body, auth: q.headers.authorization });
  if (wait) await new Promise(r => setTimeout(r, wait));
  const a = typeof answer === 'function' ? answer(q.url, body) : answer;
  if (a?.status) { s.writeHead(a.status, { 'Content-Type': 'application/json' }); return s.end(JSON.stringify(a.body || {})); }
  s.writeHead(200, { 'Content-Type': 'application/json' }); s.end(JSON.stringify(a || {}));
}); });
await new Promise(r => relay.listen(RELAY, '127.0.0.1', r));

// 8799를 앞의 시험이 아직 쓰고 있으면 비워질 때까지 기다린다
for (let i = 0; i < 20 && await fetch(URL + '/api/ping', { headers: H }).then(() => true, () => false); i++) await new Promise(r => setTimeout(r, 500));
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', `BRIDGE:http://127.0.0.1:${RELAY}`], { cwd: app, stdio: 'ignore' });
const FAKE = join(tmpdir(), 'jachwi-fake-claude-' + process.pid); let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const now = Date.now(), rec = (id, kind, title, props = {}, body = '') => ({ id, kind, title, body, props, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' });
  const SECRET = '본문에만 있는 비밀 글 7311', recs = [rec('g1', 'todo', '지어낸 견적서 보내기', { date: '2026-12-03', status: '할 일', who: '지어낸 담당 4422', tags: ['지어낸 태그'] }, SECRET), rec('g2', 'meeting', '지어낸 주간 회의', { date: '2026-12-04', people: ['서준'] }, '시간: 10:00~11:00\n\n' + SECRET),
    rec('g3', 'todo', '지어낸 세 번째 일', { date: '2026-12-05' }), rec('g4', 'ask', '클로드 요청', { date: '2026-12-05' }), rec('g5', 'todo', '지어낸 다섯째 일', { date: '2026-12-06' })];
  await post(URL, '/api/sync', { since: 0, push: recs.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })) });

  /* ---------- 1. 기간 읽기 ---------- */
  let n0 = got.length, r = await post(URL, '/api/agenda/range', { from: '2026-12-01', to: '2026-12-07' });
  check('달력 연결이 꺼져 있으면 다리로 넘기지 않는다', r.skipped === true && got.length === n0, r.note);
  await settings({ connect: { calendar: true } }, 1);
  check('기간의 형식이 틀리면 거절한다', (await post(URL, '/api/agenda/range', { from: '2026-12-07', to: '2026-12-01' })).code === 400 && (await post(URL, '/api/agenda/range', { from: '12월 1일', to: '2026-12-07' })).code === 400);
  check('6주보다 긴 기간은 거절한다', (await post(URL, '/api/agenda/range', { from: '2026-12-01', to: '2027-01-15' })).code === 400 && got.length === n0);
  answer = { ok: true, json: { 일정: [{ 날짜: '2026-12-02', 제목: '지어낸 회의', 시작: '10:00', 끝: '11:00', 장소: '지어낸 회의실' }, { 날짜: '2026-12-03', 제목: '지어낸 휴가', 종일: true }, { 날짜: '2026-12-20', 제목: '기간 밖', 시작: '10:00', 끝: '11:00' }, { 날짜: '2026-12-04', 제목: '틀린 시간', 시작: '10시', 끝: '11:00' }] }, used: ['mcp__claude_ai_Google_Calendar__list_events'] };
  r = await post(URL, '/api/agenda/range', { from: '2026-12-01', to: '2026-12-07' });
  const pr = JSON.parse(got[got.length - 1]?.body || '{}').prompt || '';
  check('켜면 일정 목록 지시문을 다리의 /agenda로 넘긴다', got[got.length - 1]?.url === '/agenda' && /2026-12-01부터 2026-12-07까지/.test(pr) && /읽기만 한다/.test(pr));
  check('기간 안의 날마다 묶음을 돌려주고 기간 밖과 틀린 시간은 버린다', r.code === 200 && r.days?.length === 7 && r.count === 2 && r.dropped === 2, JSON.stringify({ n: r.days?.length, count: r.count, dropped: r.dropped }));
  const ag = (await sync()).filter(c => c.type === 'agenda');
  check('날짜마다 저장하고(일정이 없는 날도) 다른 기기에 동기화된다', ag.length === 7 && ag.find(c => c.id === '2026-12-02')?.doc.events[0]?.place === '지어낸 회의실' && ag.find(c => c.id === '2026-12-03')?.doc.allDay?.[0] === '지어낸 휴가');
  answer = { ok: false, text: '달력 연결을 찾지 못했습니다' }; r = await post(URL, '/api/agenda/range', { from: '2026-12-01', to: '2026-12-07' });
  check('읽지 못하면 까닭을 알리고 앞서 읽은 일정은 그대로 둔다', r.code === 502 && /찾지 못했습니다/.test(r.error) && (await sync()).find(c => c.type === 'agenda' && c.id === '2026-12-02')?.doc.events.length === 1);
  off = true; r = await post(URL, '/api/agenda/range', { from: '2026-12-01', to: '2026-12-07' }); off = false;
  check('다리가 꺼져 있으면 그렇다고 알린다', r.code === 503 && /꺼져/.test(r.error), r.error);

  /* ---------- 2. 보내기 창구 ---------- */
  const send = (id, extra = {}) => post(URL, '/api/calendar/send', { id, confirm: true, title: '지어낸 견적서 보내기', date: '2026-12-03', from: '10:00', to: '11:00', place: '지어낸 사무실', ...extra });
  n0 = got.length; r = await send('g1');
  check('설정에서 보내기를 켜지 않으면 거절한다(달력 읽기와 따로)', r.code === 403 && r.off === true && got.length === n0, r.error);
  await settings({ connect: { calendar: false, calendarWrite: true } }, 2);
  for (const [flag, v] of [['auto', 'diary'], ['rule', 'r1'], ['job', '일정 만들어 줘'], ['via', 'mcp']]) { const x = await send('g1', { [flag]: v }); check(`${flag} 표시가 붙은 요청은 거절한다`, x.code === 403 && got.length === n0, x.error); }
  r = await post(URL, '/api/calendar/send', { id: 'g1', title: '가', date: '2026-12-03' }); check('확인 표시가 없는 요청은 거절한다', r.code === 400 && got.length === n0, r.error);
  const bad = [['제목 101자', { title: '가'.repeat(101) }], ['빈 제목', { title: '  ' }], ['장소 101자', { place: '나'.repeat(101) }], ['틀린 날짜', { date: '2026-02-30' }], ['날짜 모양', { date: '12/03' }], ['시작만', { to: null }], ['시간 모양', { from: '10시', to: '11시' }], ['종료가 앞', { from: '11:00', to: '10:00' }]];
  for (const [name, x] of bad) { const y = await send('g1', x); check(`형식이 틀리면 거절한다: ${name}`, y.code === 400 && got.length === n0, y.error); }
  check('없는 기록과 클로드 요청은 보내지 않는다', (await send('nope')).code === 404 && (await send('g4')).code === 404 && got.length === n0);
  off = true; r = await send('g3', { title: '지어낸 세 번째 일', date: '2026-12-05' }); off = false;
  check('다리가 꺼져 있으면 그렇다고 알리고 보낸 표시를 남기지 않는다', r.code === 503 && /꺼져/.test(r.error) && !(await recOf('g3')).props.gcal, r.error);
  answer = { ok: false, missing: true, text: '구글 캘린더 연결을 찾지 못했습니다. 이 맥의 Claude Code에 구글 캘린더 커넥터가 연결되어 있는지 확인해 주세요.' }; r = await send('g3', { title: '지어낸 세 번째 일', date: '2026-12-05' });
  check('커넥터가 없으면 그 안내를 돌려준다', r.code === 502 && r.missing === true && /커넥터/.test(r.error), r.error);
  answer = { ok: false, noTool: true, text: '구글 캘린더 커넥터에 일정 만들기 도구가 보이지 않습니다.' }; r = await send('g3', { title: '지어낸 세 번째 일', date: '2026-12-05' });
  check('만들기 도구가 보이지 않으면 그 안내를 돌려준다', r.code === 502 && r.noTool === true && /만들기 도구/.test(r.error), r.error);
  answer = { ok: true, json: { 주소: 'https://www.google.com/calendar/event?eid=x' } }; r = await send('g3', { title: '지어낸 세 번째 일', date: '2026-12-05' });
  check('답에 일정 id가 없으면 만든 것으로 보지 않는다', r.code === 502 && !(await recOf('g3')).props.gcal, r.error);
  answer = { status: 404, body: { error: '없는 주소입니다' } }; r = await send('g3', { title: '지어낸 세 번째 일', date: '2026-12-05' });
  check('다리가 예전 버전이면 다시 켜라고 알린다', r.code === 502 && /예전 버전/.test(r.error), r.error);
  // 성공: 다리에 넘기는 것은 제목, 날짜, 시간, 장소뿐이다
  answer = { ok: true, json: { id: 'fake_evt_1', 주소: 'https://www.google.com/calendar/event?eid=fake1' }, used: ['mcp__claude_ai_Google_Calendar__create_event'] }; n0 = got.length;
  r = await send('g1', { body: SECRET, props: { who: '지어낸 담당 4422' }, extra: '더 보낼 것' });
  const sent = got.slice(n0), payload = JSON.parse(sent[0]?.body || '{}');
  check('보내기를 누른 요청은 다리의 /calendar/create로 한 번 넘긴다', sent.length === 1 && sent[0].url === '/calendar/create' && sent[0].auth === 'Bearer dev');
  check('다리에 넘기는 것은 제목, 날짜, 시간, 장소뿐이다(본문과 다른 속성은 보내지 않는다)', JSON.stringify(Object.keys(payload)) === '["event"]' && JSON.stringify(Object.keys(payload.event).sort()) === JSON.stringify(['date', 'from', 'place', 'title', 'to']) && !sent[0].body.includes(SECRET) && !sent[0].body.includes('4422') && !sent[0].body.includes('지어낸 태그') && !sent[0].body.includes('더 보낼 것'), sent[0]?.body);
  const g1 = (await recOf('g1')).props.gcal;
  check('보낸 기록에 숨은 값(일정 id, 주소, 날짜와 시간)을 남긴다', r.code === 200 && r.gcal?.id === 'fake_evt_1' && g1?.id === 'fake_evt_1' && g1.day === '2026-12-03' && g1.from === '10:00' && g1.link.startsWith('https://www.google.com/calendar/') && g1.rd === '2026-12-03|||', JSON.stringify(g1));
  check('숨은 값은 기록의 다른 값과 본문을 바꾸지 않는다', (await recOf('g1')).body === SECRET && (await recOf('g1')).props.who === '지어낸 담당 4422');
  n0 = got.length; r = await send('g1');
  check('같은 기록은 두 번 보내지 않는다(이미 보냈다고 알리고 열 주소를 준다)', r.code === 409 && r.already === true && r.gcal?.id === 'fake_evt_1' && got.length === n0, r.error);
  r = await send('g1', { date: '2026-12-10' }); check('날짜를 바꿔 다시 보내도 같은 기록이면 막는다', r.code === 409 && got.length === n0);
  // 동시에 두 번 눌러도 다리에는 한 번만 넘긴다
  answer = { ok: true, json: { id: 'fake_evt_5' } }; wait = 800; n0 = got.length;
  const [a1, a2] = await Promise.all([send('g5', { title: '지어낸 다섯째 일', date: '2026-12-06', from: null, to: null, place: '' }), new Promise(res => setTimeout(res, 150)).then(() => send('g5', { title: '지어낸 다섯째 일', date: '2026-12-06', from: null, to: null, place: '' }))]); wait = 0;
  check('동시에 두 번 눌러도 다리에는 한 번만 넘긴다', got.length - n0 === 1 && [a1.code, a2.code].sort().join() === '200,409', `${a1.code}, ${a2.code}`);
  check('종일 일정은 시간 없이 넘긴다', JSON.parse(got[got.length - 1].body).event.from === null && (await recOf('g5')).props.gcal.from === null);
  // 자동화가 낼 수 있는 일에는 보내기가 없다
  const due = await (await fetch(URL + '/api/auto/due?hour=23&dow=1', { headers: H })).json();
  check('자동화와 규칙의 일 목록에 보내기 창구가 없다', Array.isArray(due.jobs) && !due.jobs.some(j => /calendar/.test(j.path)), due.jobs?.map(j => j.path).join());

  /* ---------- 3. 다리: 흉내 낸 claude 명령으로 도구 허락 확인 ---------- */
  mkdirSync(FAKE, { recursive: true });
  const LOG = join(FAKE, 'args.log'), MODE = join(FAKE, 'mode'), TOOLS = ['create_event', 'update_event', 'delete_event', 'respond_to_event', 'list_events', 'get_event'].map(n => 'mcp__claude_ai_Google_Calendar__' + n).concat(['mcp__claude_ai_Gmail__send_message', 'mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Google_Drive__create_file', 'mcp__jachwi__get_record', 'mcp__jachwi__update_record']);
  writeFileSync(join(FAKE, 'claude'), `#!/usr/bin/env node
const fs = require('fs'), a = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(LOG)}, JSON.stringify(a) + '\\n');
const mode = fs.existsSync(${JSON.stringify(MODE)}) ? fs.readFileSync(${JSON.stringify(MODE)}, 'utf8').trim() : 'ok', out = x => process.stdout.write(JSON.stringify(x) + '\\n');
const list = f => { const i = a.indexOf(f); if (i < 0) return []; const r = []; for (let j = i + 1; j < a.length && !a[j].startsWith('--'); j++) r.push(a[j]); return r; };
if (/"확인"/.test(a[1] || '')) { out({ type: 'system', subtype: 'init', tools: ${JSON.stringify(TOOLS)} }); out({ type: 'result', result: '확인' }); process.exit(0); }
const allow = list('--allowedTools');
out({ type: 'system', subtype: 'init', tools: mode === 'stray' ? [...allow, 'Bash'] : allow });
if (mode === 'stray') { setTimeout(() => process.exit(0), 3000); return; }
if (mode !== 'notool') out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: allow[0], input: {} }] } });
out({ type: 'result', result: '{"id": "fake_evt_b", "주소": "https://www.google.com/calendar/event?eid=b"}' });
`); chmodSync(join(FAKE, 'claude'), 0o755);
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, PATH: FAKE + ':' + process.env.PATH, JACHWI_URL: 'http://127.0.0.1:1', JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 400)); if (await fetch(BR + '/health').then(r => r.ok, () => false)) break; }
  const ev = { title: '지어낸 일정', date: '2026-12-03', from: '10:00', to: '11:00', place: null };
  let b = await post(BR, '/calendar/create', { event: ev });
  const runs = existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').map(l => JSON.parse(l)) : [], run = runs.find(x => !/"확인"/.test(x[1] || '')) || [];
  const flag = f => { const i = run.indexOf(f); if (i < 0) return []; const r = []; for (let j = i + 1; j < run.length && !run[j].startsWith('--'); j++) r.push(run[j]); return r; };
  check('다리는 일정 만들기 도구 하나만 허락한다', JSON.stringify(flag('--allowedTools')) === JSON.stringify(['mcp__claude_ai_Google_Calendar__create_event']), flag('--allowedTools').join());
  check('나머지 연결 도구(고치기, 지우기, 초대 응답, 메일, 드라이브, 결 도구)는 이름으로 막는다', TOOLS.filter(t => !t.endsWith('__create_event')).every(t => flag('--disallowedTools').includes(t)));
  check('파일과 명령 도구, 웹 검색은 주지 않는다', flag('--tools').length === 1 && flag('--tools')[0] === '' && !run.includes('WebSearch') && !run.includes('WebFetch') && run.includes('dontAsk'));
  check('지시문에는 값만 들어가고 참석자, 알림, 반복을 넣지 않게 한다', /"제목":"지어낸 일정"/.test(run[1] || '') && /참석자를 추가하지 않는다/.test(run[1] || ''));
  check('만든 일정의 id를 돌려준다', b.ok === true && b.json?.id === 'fake_evt_b' && (b.used || []).length === 1, JSON.stringify(b).slice(0, 120));
  writeFileSync(MODE, 'notool'); b = await post(BR, '/calendar/create', { event: ev });
  check('만들기 도구를 부르지 않고 낸 답은 믿지 않는다', b.ok === false && /부르지 않고/.test(b.text), b.text);
  writeFileSync(MODE, 'stray'); b = await post(BR, '/calendar/create', { event: ev });
  check('실행의 첫 줄에 허락하지 않은 도구가 보이면 시작하기 전에 멈춘다', b.ok === false && /안전하게 열 수 없어/.test(b.text), b.text);
  writeFileSync(MODE, 'ok'); b = await post(BR, '/calendar/create', { event: { ...ev, title: '가'.repeat(101) } });
  check('다리도 값을 다시 검사한다', b.ok === false && /100자/.test(b.text), b.text);
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); relay.close(); await new Promise(r => setTimeout(r, 800));
rmSync(DATA, { recursive: true, force: true }); rmSync(FAKE, { recursive: true, force: true });
console.log(ok ? '\n구글 캘린더 읽기와 보내기 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
