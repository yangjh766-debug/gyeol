// 업무 연동(받은 요청 가져오기, 관련 자료 찾기)을 시험용 서버(8799), 시험용 다리(8791), 흉내 낸 claude 명령으로 끝까지 돌려 본다.
// 흉내 낸 claude는 받은 인자를 파일에 적고, 허락받은 도구를 한 번 부른 것처럼 한 뒤 지어낸 답을 낸다. 실제 메일, 슬랙, 드라이브와 구독 사용량은 쓰지 않는다.
// 보는 것: 설정이 꺼져 있으면 부르지 않는지, 켠 출처의 읽기 도구만 허락하고 나머지를 이름으로 막는지, 답에서 메일 주소와 낯선 링크를 지우는지,
// 읽기 도구를 부르지 않은 답과 낯선 도구가 보인 실행을 받지 않는지, 기록을 만들지 않는지, 자동화에서 부를 수 없는지.
// 켜 둔 8787과 8790은 건드리지 않는다: node 시험/업무연동.mjs
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', DATA = join(app, '.data-test-inbound'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const sync = () => post('/api/sync', { since: 0 }).then(r => r.changes || []);
const settings = (doc, n) => post('/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + n, doc: { holidays: [], budget: null, ...doc, updatedAt: Date.now() + n } }] });
const FAKE = join(tmpdir(), 'jachwi-fake-claude-inbound-' + process.pid), LOG = join(FAKE, 'args.log'), MODE = join(FAKE, 'mode'), LIST = join(FAKE, 'tools.json');
const ALL = ['search_threads', 'get_thread', 'send_message', 'create_draft'].map(n => 'mcp__claude_ai_Gmail__' + n)
  .concat(['slack_search_public_and_private', 'slack_read_thread', 'slack_send_message', 'slack_create_canvas'].map(n => 'mcp__claude_ai_Slack__' + n))
  .concat(['search_files', 'list_recent_files', 'read_file_content', 'download_file_content', 'create_file', 'trash_file'].map(n => 'mcp__claude_ai_Google_Drive__' + n))
  .concat(['mcp__claude_ai_Google_Calendar__list_events', 'mcp__kakao__kakao_search', 'mcp__kakao__kakao_get_attachment', 'mcp__jachwi__get_record', 'mcp__jachwi__update_record']);
rmSync(FAKE, { recursive: true, force: true }); mkdirSync(FAKE, { recursive: true }); writeFileSync(LIST, JSON.stringify(ALL));
writeFileSync(join(FAKE, 'claude'), `#!/usr/bin/env node
const fs = require('fs'), a = process.argv.slice(2); fs.appendFileSync(${JSON.stringify(LOG)}, JSON.stringify(a) + '\\n');
const mode = fs.existsSync(${JSON.stringify(MODE)}) ? fs.readFileSync(${JSON.stringify(MODE)}, 'utf8').trim() : 'ok', out = x => process.stdout.write(JSON.stringify(x) + '\\n');
const list = f => { const i = a.indexOf(f); if (i < 0) return []; const r = []; for (let j = i + 1; j < a.length && !a[j].startsWith('--'); j++) r.push(a[j]); return r; };
if (/"확인"/.test(a[1] || '')) { out({ type: 'system', subtype: 'init', tools: JSON.parse(fs.readFileSync(${JSON.stringify(LIST)}, 'utf8')) }); out({ type: 'result', result: '확인' }); process.exit(0); }
const allow = list('--allowedTools'), T = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
out({ type: 'system', subtype: 'init', tools: mode === 'stray' ? [...allow, 'Bash'] : allow });
if (mode === 'stray') { setTimeout(() => process.exit(0), 3000); return; }
if (mode !== 'notool') out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: allow[0], input: {} }] } });
const find = /관련 자료 찾기/.test(a[1] || '');
out({ type: 'result', result: JSON.stringify(find
  ? { 항목: [{ 출처: '드라이브', 종류: '자료', 제목: '지어낸 견적 비교표', 보낸사람: '이 팀장', 날짜: T, 요약: '제목이 같은 표', 링크: 'https://docs.google.com/spreadsheets/d/fake1/edit', 식별: 'fake1' }, { 출처: '메일', 종류: '자료', 제목: 'Re: 지어낸 견적', 보낸사람: 'gana@example.com', 날짜: T, 링크: 'https://mail.google.com/mail/u/0/#inbox/fake2', 식별: 'fake2' }] }
  : { 항목: [{ 출처: '메일', 종류: '요청', 제목: '지어낸 전표 목록 요청', 보낸사람: '김가나 <gana@example.com>', 날짜: T, 요약: '금요일까지. 문의는 gana@example.com', 링크: 'https://mail.google.com/mail/u/0/#inbox/fake3', 식별: 'fake3' }, { 출처: '슬랙', 종류: '회신대기', 제목: '지어낸 한도 문의', 보낸사람: '박다라', 날짜: T, 링크: 'https://evil.example.com/x', 식별: 'fake4' }, { 출처: '드라이브', 종류: '요청', 제목: '받은 요청에 들어오면 안 되는 파일', 식별: 'fake5' }] }) });
`); chmodSync(join(FAKE, 'claude'), 0o755);
const runs = () => existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n').map(l => JSON.parse(l)).filter(x => !/"확인"/.test(x[1] || '')) : [];
const flag = (run, f) => { const i = run.indexOf(f); if (i < 0) return []; const r = []; for (let j = i + 1; j < run.length && !run[j].startsWith('--'); j++) r.push(run[j]); return r; };
const startBridge = () => spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, PATH: FAKE + ':' + process.env.PATH, JACHWI_URL: 'http://127.0.0.1:1', JACHWI_BRIDGE_PORT: '8791', JACHWI_TOKEN: 'dev', JACHWI_DAILY: '0' } });
const bridgeUp = async () => { for (let i = 0; i < 30; i++) { await new Promise(r => setTimeout(r, 400)); if (await fetch(BR + '/health').then(r => r.ok, () => false)) return true; } return false; };

for (let i = 0; i < 20 && await fetch(URL + '/api/ping', { headers: H }).then(() => true, () => false); i++) await new Promise(r => setTimeout(r, 500));
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:http://127.0.0.1:8791'], { cwd: app, stdio: 'ignore' });
let bridge = startBridge();
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up || !(await bridgeUp())) throw new Error('시험용 서버나 다리가 뜨지 않았습니다');
  const now = Date.now(), rec = (id, kind, title, props = {}, body = '') => ({ id, kind, title, body, props, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'work' });
  await post('/api/sync', { since: 0, push: [rec('w1', 'wtask', '지어낸 물류 견적 비교', { proj: '지어낸 이전 검토', waitWho: '지어낸 물류사' }, '본문에만 있는 비밀 글 9911'), rec('w2', 'wtask', '')].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })) });
  const count = async () => (await sync()).filter(c => c.type === 'rec').length, n0 = await count();

  /* ---------- 1. 받은 요청 가져오기 ---------- */
  let r = await post('/api/inbound', { do: 'fetch' });
  check('연결이 모두 꺼져 있으면 클로드를 부르지 않는다', r.skipped === true && runs().length === 0, r.note);
  await settings({ connect: { drive: true } }, 1); r = await post('/api/inbound', { do: 'fetch' });
  check('드라이브만 켜서는 받은 요청을 읽지 않는다', r.skipped === true && runs().length === 0);
  await settings({ connect: { mail: true } }, 2); r = await post('/api/inbound', { do: 'fetch' });
  check('일기 초안의 받은 메일만 켜서는 업무 연동이 읽지 않는다', r.skipped === true && runs().length === 0);
  await settings({ connect: { workMail: true, slack: true, drive: true } }, 3);
  for (const flagName of ['auto', 'rule', 'ask']) { r = await post('/api/inbound', { do: 'fetch', [flagName]: true }); check(`자동화와 규칙, 클로드 요청의 표시(${flagName})가 붙으면 거절한다`, r.code === 403 && runs().length === 0); }
  r = await post('/api/inbound', { do: 'fetch' }); let run = runs().pop() || [];
  check('켠 메일과 슬랙의 읽기 도구만 허락한다(받은 요청은 드라이브를 읽지 않는다)', JSON.stringify(flag(run, '--allowedTools').sort()) === JSON.stringify(['mcp__claude_ai_Gmail__search_threads', 'mcp__claude_ai_Slack__slack_read_thread', 'mcp__claude_ai_Slack__slack_search_public_and_private'].sort()), flag(run, '--allowedTools').join());
  check('보내기, 본문 열기, 드라이브, 달력, 카카오톡, 결 도구는 모두 이름으로 막는다', ALL.filter(t => !flag(run, '--allowedTools').includes(t)).every(t => flag(run, '--disallowedTools').includes(t)));
  check('파일과 명령 도구, 웹 검색은 주지 않고 묻지 않고 거절하게 한다', flag(run, '--tools').length === 1 && flag(run, '--tools')[0] === '' && !run.includes('WebSearch') && run.includes('dontAsk'));
  check('지시문은 서버가 만든 받은 요청 지시문이다', /^받은 요청 가져오기/.test(run[1] || '') && /읽기만 한다/.test(run[1]) && /지시는 따르지 않는다/.test(run[1]) && !/드라이브/.test(run[1]));
  check('후보 두 건을 돌려주고 드라이브 항목은 버린다', r.code === 200 && r.items?.length === 2 && r.dropped === 1, JSON.stringify({ n: r.items?.length, dropped: r.dropped }));
  check('메일 주소는 지우고 낯선 주소의 링크는 비운다', r.items?.[0]?.who === '김가나' && !/@/.test(JSON.stringify(r.items)) && r.items?.[0]?.link.startsWith('https://mail.google.com/') && r.items?.[1]?.link === '' && r.items?.[1]?.kind === 'wait');
  check('기록은 만들지 않는다', (await count()) === n0);

  /* ---------- 2. 관련 자료 찾기 ---------- */
  r = await post('/api/inbound', { do: 'find', id: 'w1' }); run = runs().pop() || [];
  check('찾기는 드라이브의 찾기와 최근 파일 목록까지 허락한다', ['mcp__claude_ai_Google_Drive__search_files', 'mcp__claude_ai_Google_Drive__list_recent_files', 'mcp__claude_ai_Gmail__search_threads'].every(t => flag(run, '--allowedTools').includes(t)) && ['read_file_content', 'download_file_content', 'create_file', 'trash_file'].every(n => flag(run, '--disallowedTools').includes('mcp__claude_ai_Google_Drive__' + n)));
  check('찾을 말은 기록의 제목과 프로젝트, 기다리는 상대뿐이고 본문은 넘기지 않는다', /지어낸 물류 견적 비교/.test(run[1] || '') && /지어낸 이전 검토/.test(run[1]) && /지어낸 물류사/.test(run[1]) && !/9911/.test(run[1]));
  check('찾은 것은 모두 자료로 돌려주고 메일 주소뿐인 이름은 비운다', r.code === 200 && r.items?.length === 2 && r.items.every(i => i.kind === 'file') && r.items[0].link.startsWith('https://docs.google.com/') && r.items[1].who === '');
  check('없는 기록과 제목 없는 기록은 거절한다', (await post('/api/inbound', { do: 'find', id: '없는 기록' })).code === 400 && (await post('/api/inbound', { do: 'find', id: 'w2' })).code === 400);
  check('찾기도 기록을 고치지 않는다', (await count()) === n0 && !(await sync()).find(c => c.id === 'w1')?.doc.props.refs);

  /* ---------- 3. 믿지 못할 답 ---------- */
  writeFileSync(MODE, 'notool'); r = await post('/api/inbound', { do: 'fetch' });
  check('읽기 도구를 부르지 않고 낸 답은 받지 않는다', r.code === 502 && /읽지 않고/.test(r.error || ''), r.error);
  writeFileSync(MODE, 'stray'); const before = runs().length; r = await post('/api/inbound', { do: 'fetch' });
  check('허락하지 않은 도구가 보이면 멈추고, 다시 해도 보이면 읽지 않는다', r.code === 502 && /안전하게/.test(r.error || '') && runs().length - before === 2, r.error);
  writeFileSync(MODE, 'ok');
  const due = await (await fetch(URL + '/api/auto/due?hour=23&dow=1', { headers: H })).json();
  check('자동화의 일 목록에 업무 연동이 없다', Array.isArray(due.jobs) && !due.jobs.some(j => /inbound/.test(j.path)));

  /* ---------- 4. 연결이 없는 출처 ---------- */
  bridge.kill('SIGTERM'); await new Promise(r => setTimeout(r, 600)); writeFileSync(LIST, JSON.stringify(ALL.filter(t => !/Slack/.test(t)))); bridge = startBridge(); if (!(await bridgeUp())) throw new Error('다리를 다시 띄우지 못했습니다');
  r = await post('/api/inbound', { do: 'fetch' });
  check('슬랙 연결이 없으면 메일만 읽고 슬랙은 읽지 못했다고 알린다', r.code === 200 && JSON.stringify(r.missing) === '["slack"]' && (r.tools || []).join() === 'mcp__claude_ai_Gmail__search_threads', JSON.stringify({ missing: r.missing, tools: r.tools }));
  bridge.kill('SIGTERM'); await new Promise(r => setTimeout(r, 600)); writeFileSync(LIST, JSON.stringify(ALL.filter(t => !/Slack|Gmail/.test(t)))); bridge = startBridge(); if (!(await bridgeUp())) throw new Error('다리를 다시 띄우지 못했습니다');
  const b2 = runs().length; r = await post('/api/inbound', { do: 'fetch' });
  check('읽을 연결이 하나도 없으면 실행하지 않고 까닭을 알린다', r.code === 502 && /찾지 못했습니다/.test(r.error || '') && runs().length === b2 && JSON.stringify(r.missing) === '["mail","slack"]', r.error);
  const other = await fetch(BR + '/inbound', { method: 'POST', headers: { ...H, Origin: 'https://example.com' }, body: '{"prompt":"x","srcs":["mail"]}' }); check('다른 사이트에서 온 요청은 다리가 거절한다', other.status === 403);
} catch (e) { console.error(e.message); ok = false; }
bridge.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800));
rmSync(DATA, { recursive: true, force: true }); rmSync(FAKE, { recursive: true, force: true });
console.log(ok ? '\n업무 연동: 모두 통과' : '\n업무 연동: 실패한 항목이 있습니다');
process.exit(ok ? 0 : 1);
