// 입력 다듬기(/api/tidy)를 시험용 서버(8799)와 다리 자리의 중계(8792)로 끝까지 돌려 본다. 입력한 글과 이름은 모두 지어낸 것이다.
// 중계는 클로드를 부르는 /json을 가로채 지시문을 적어 두고 지어낸 답을 돌려준다(구독 사용량을 쓰지 않는다). 그래서 전체 시험의 끝에 넣었다.
// 보는 것: 출처 검사, 설정이 꺼져 있을 때의 거절, 자동화와 규칙 표시의 거절, 다듬지 않는 종류, 보내는 것(원문과 속성 목록. 다른 기록의 제목과 본문은 보내지 않음),
// 답 검사(원문에 없는 값은 버림), 기록을 고치지 않는지, 같은 기록은 한 번만, 다리가 꺼졌을 때와 답이 틀렸을 때.
// 켜 둔 8787 서버와 8790 다리는 건드리지 않는다: node 시험/입력다듬기.mjs
import http from 'node:http';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', RELAY = 8792, DATA = join(app, '.data-test-tidy'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body, headers = {}) => { const r = await fetch(URL + path, { method: 'POST', headers: { ...H, ...headers }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const recs = async () => ((await post('/api/sync', { since: 0 })).changes || []).filter(c => c.type === 'rec').map(c => c.doc);
let sn = 0; const settings = tidy => post('/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + ++sn, doc: { holidays: [], budget: null, started: true, auto: { quiz: false, diary: false, review: false, dinner: false, focus: false, backup: false, ...(tidy == null ? {} : { tidy }) }, updatedAt: Date.now() + sn } }] });
// 다리 자리의 중계: 받은 지시문을 적어 두고 정해 둔 답을 준다
let prompts = [], answer = {}, mode = 'ok';
const relay = http.createServer((q, s) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => {
  if (q.url !== '/json') { s.writeHead(404); return s.end('{}'); }
  prompts.push(JSON.parse(b || '{}').prompt || '');
  if (mode === 'down') { s.writeHead(500, { 'Content-Type': 'application/json' }); return s.end(JSON.stringify({ ok: false, text: '흉내 낸 실패' })); }
  s.writeHead(200, { 'Content-Type': 'application/json' }); s.end(JSON.stringify({ ok: true, json: answer })); }); }).listen(RELAY, '127.0.0.1');
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', `BRIDGE:http://127.0.0.1:${RELAY}`], { cwd: app, stdio: 'ignore' });
try {
  let up = false; for (let i = 0; i < 60 && !up; i++) { await new Promise(r => setTimeout(r, 500)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const now = Date.now(), raw = '오늘 저녁 6시반 여의도에서 가나 다라 마바랑 청모';
  const snap = { kind: 'event', title: '여의도에서 가나 다라 마바랑 청모', body: '', raw, props: { date: '2026-12-03', slot: '18:30~19:30', people: ['여의도에서', '가나'] } };
  const other = { id: 'td-diary', kind: 'diary', title: '남에게 보이면 안 되는 일기 제목', body: '일기의 비밀 본문', props: { date: '2026-12-01', tags: ['저녁모임'], people: ['다라'] }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
  await post('/api/sync', { since: 0, push: [{ type: 'rec', id: other.id, doc: other, updatedAt: now }] });

  // 1. 꺼져 있을 때와 거절
  await settings(null);
  check('설정에서 켜지 않았으면 거절', (await post('/api/tidy', { id: 'a1', ...snap })).code === 403 && prompts.length === 0);
  await settings(true);
  check('다른 사이트에서 온 요청은 거절', (await post('/api/tidy', { id: 'a1', ...snap }, { Origin: 'https://example.com' })).code === 403);
  for (const k of ['auto', 'rule', 'job', 'via']) check(`${k} 표시가 붙으면 거절`, (await post('/api/tidy', { id: 'a1', ...snap, [k]: 'x' })).code === 400);
  check('가계부와 수신함은 다듬지 않는다', (await post('/api/tidy', { ...snap, kind: 'money' })).code === 400 && (await post('/api/tidy', { ...snap, kind: 'inbox' })).code === 400 && (await post('/api/tidy', { ...snap, kind: '없는종류' })).code === 400 && prompts.length === 0);

  // 2. 보내는 것과 답 검사
  const before = JSON.stringify(await recs());
  answer = { 제목: '저녁 청모', 속성: { '만난 사람': ['가나', '다라', '마바', '지어낸사람'], 장소: '여의도', 태그: ['저녁 모임', '청모'], 날짜: '2026-12-25', 없는속성: '값' } };
  const r1 = await post('/api/tidy', { id: 'a1', ...snap }), p = prompts[0] || '';
  check('원문과 지금 값과 속성 목록을 보낸다', p.includes(raw) && p.includes('만난 사람: 여의도에서, 가나') && p.includes('장소: 글자') && p.includes('이미 쓰는 태그: 저녁모임'), `지시문 ${p.length}자`);
  check('다른 기록의 제목과 본문은 보내지 않는다', !p.includes('남에게 보이면') && !p.includes('비밀 본문'));
  check('검사한 것만 돌려준다', r1.code === 200 && JSON.stringify(r1.patch) === JSON.stringify({ props: { people: ['가나', '다라', '마바'], place: '여의도', tags: ['저녁모임', '청모'] }, title: '저녁 청모' }), JSON.stringify(r1.patch));
  check('기록은 고치지 않는다', JSON.stringify(await recs()) === before);
  const r2 = await post('/api/tidy', { id: 'a1', ...snap });
  check('같은 기록은 한 번만 받는다', r2.code === 200 && r2.skip === true && prompts.length === 1);

  // 3. 다리가 답하지 못할 때: 알리고, 같은 기록을 다시 맡길 수 있다
  mode = 'down'; const r3 = await post('/api/tidy', { id: 'a2', ...snap });
  mode = 'ok'; answer = { 제목: 3, 속성: '글' }; const r4 = await post('/api/tidy', { id: 'a2', ...snap });
  check('다리가 답하지 못하면 알리고 다시 맡길 수 있다', r3.code === 502 && r4.code === 200 && JSON.stringify(r4.patch) === JSON.stringify({ props: {} }), `${r3.code}, ${JSON.stringify(r4.patch)}`);
} catch (e) { console.error(e.message); ok = false; }
server.kill('SIGTERM'); relay.close();
await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n입력 다듬기: 모두 통과' : '\n입력 다듬기: 실패한 항목이 있습니다');
process.exit(ok ? 0 : 1);
