// 관계 채우기를 끝까지 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄운다.
// 1. 관계를 대상으로 하는 규칙: 앱이 아는 일(다시 보기)은 클로드를 부르지 않고 결재함에 승인 요청으로 올라오는지, 대상이 없으면 내지 않는지
// 2. 본문에서 처음 보는 사람, 장소, 약속 찾기(/api/relate): 다리가 꺼져 있을 때의 안내, 실제 클로드의 답을 서버가 검사해 본문에 있는 것만 돌려주는지, 기록이 바뀌지 않는지
// 구독 사용량을 조금 쓰므로(클로드 한 번) 전체 시험에는 넣지 않았다: node 시험/관계채우기.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', DATA = join(app, '.data-test-relate'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const recsNow = async () => (await post('/api/sync', { since: 0 })).changes.filter(c => c.type === 'rec').map(c => c.doc);
const snapshot = async () => JSON.stringify((await post('/api/sync', { since: 0 })).changes.filter(c => c.type === 'rec' && c.doc.kind !== 'ask').map(c => [c.id, c.doc.updatedAt]).sort());
const kst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:http://127.0.0.1:8791'], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const now = Date.now(), T = kst(), rec = (id, kind, title, body, props = {}) => ({ id, kind, title, body, props, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' });
  const recs = [rec('r-person', 'person', '민준', '', {}), rec('r-place', 'place', '제주', '', {}),
    rec('r-diary', 'diary', '토요일 산책', '토요일에 을지로에서 도현이를 우연히 만났다. 민준이랑은 다음 주 화요일에 영화를 보기로 했다. 하늘이 맑았다.', { date: T, people: [] }),
    rec('r-meet', 'meeting', '주간 점검', '이번 주 일정 점검', { date: T, people: ['민준', '지우'] })];
  const rule = { id: 'rel-rule', name: '회의록이 생기면 참석한 사람의 사람 기록에 다시 보기를 걸어 줘', when: { type: 'add', kind: 'meeting' }, job: '참석한 사람의 사람 기록에 다시 보기를 걸어 줘', on: true, at: now - 1000, scope: { kinds: ['person'], key: 'people' }, act: 'revisit' };
  await post('/api/sync', { since: 0, push: [...recs.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })), { type: 'settings', id: 'settings', doc: { holidays: [], budget: null, rules: [rule], updatedAt: now }, updatedAt: now }] });
  // 1. 관계 규칙: 클로드 없이 결재함에 승인 요청으로 올라온다(대상은 참석의 민준. 지우는 사람 기록이 없다)
  const pl = await post('/api/ask', { auto: 'rule', rule: 'rel-rule', target: 'r-meet' });
  const asks = (await recsNow()).filter(r => r.kind === 'ask' && r.props.rule === 'rel-rule');
  check('관계 규칙은 클로드 없이 결재함에 승인 요청으로 올라온다', pl.code === 200 && pl.status === '확인 필요' && asks.length === 1 && asks[0].props.plan?.act === 'revisit' && JSON.stringify(asks[0].props.plan?.ids) === '["r-person"]', `${pl.text?.split('\n')[0] || pl.error}`);
  const again = await post('/api/ask', { auto: 'rule', rule: 'rel-rule', target: 'r-meet' });
  check('같은 기록에 같은 규칙은 다시 돌지 않는다', again.skipped === true, again.note);
  const none = await post('/api/ask', { auto: 'rule', rule: 'rel-rule', target: 'r-diary' });
  check('대상이 없으면 실행하지 않는다', none.skipped === true, none.note);
  // 2. 본문에서 찾기: 다리가 꺼져 있으면 알려 준다. 고치는 중인 기록은 기다리라고 한다
  const off = await post('/api/relate', { id: 'r-diary' });
  check('다리가 꺼져 있으면 찾지 못한다고 알려 준다', off.code === 503 && /꺼져/.test(off.error || ''), off.error);
  const stale = await post('/api/relate', { id: 'r-diary', updatedAt: now + 99999 });
  check('화면에서 아직 보내지 않은 수정이 있으면 기다리라고 한다', stale.code === 409, stale.error);
  const miss = await post('/api/relate', { id: '없는-기록' }); check('없는 기록은 거절한다', miss.code === 404);
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: URL, JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch('http://127.0.0.1:8791/health').then(r => r.ok, () => false)) break; }
  const before = await snapshot(), t = Date.now(), a = await post('/api/relate', { id: 'r-diary' }), body = recs[2].title + '\n' + recs[2].body;
  const sugs = a.sugs || [], names = sugs.filter(s => s.t !== 'todo').map(s => s.name), todo = sugs.find(s => s.t === 'todo');
  console.log(`  클로드의 답(검사 뒤): ${JSON.stringify(sugs)}, 버린 것 ${a.dropped}건, ${Math.round((Date.now() - t) / 1000)}초`);
  check('클로드가 처음 보는 사람을 찾는다', a.code === 200 && names.includes('도현'), JSON.stringify(a.error || names));
  check('이미 아는 이름과 흔한 낱말은 받지 않는다', !names.includes('민준') && !names.includes('하늘'));
  check('받은 이름은 모두 본문에 있다', names.every(n => body.includes(n)));
  check('약속은 날짜와 본문의 근거가 함께 온다', !todo || (/^\d{4}-\d{2}-\d{2}$/.test(todo.date) && todo.date >= T && body.replace(/\s+/g, ' ').includes(todo.quote)), JSON.stringify(todo));
  check('찾는 동안 기록이 하나도 바뀌지 않는다', (await snapshot()) === before);
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n관계 채우기 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
