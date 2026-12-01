// 말로 만들기에서 규칙이 못 알아들은 말을 클로드에게 넘기는 길을 끝까지 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄운다.
// 클로드는 도구 없이 해석 결과만 돌려주고, 서버가 검사한 것만 화면에 간다. 기록이 하나도 바뀌지 않는지도 확인한다.
// 구독 사용량을 조금 쓰므로 전체 시험에는 넣지 않았다: node 시험/말로만들기.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', DATA = join(app, '.data-test-words'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const snapshot = async () => JSON.stringify((await post('/api/sync', { since: 0 })).changes.map(c => [c.type, c.id, c.doc.updatedAt]).sort());
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:http://127.0.0.1:8791'], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  await post('/api/work/setup', {});
  const off = await post('/api/parse', { what: 'lens', text: '평이 좋았던 것부터', kind: 'movie' });
  check('다리가 꺼져 있으면 해석하지 못한다고 알려 준다', off.code === 503 && /꺼져/.test(off.error || ''), off.error);
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: URL, JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch('http://127.0.0.1:8791/health').then(r => r.ok, () => false)) break; }
  const before = await snapshot();
  let t = Date.now(); const a = await post('/api/parse', { what: 'lens', text: '다 보고 평이 좋았던 것부터 보여 줘, 다큐멘터리 태그 붙은 건 빼지 말고', kind: 'movie', values: { tags: ['다큐멘터리', 'SF'] } });
  const f = a.raw?.필터 || [];
  check('규칙이 못 알아들은 보기를 클로드가 해석한다', a.code === 200 && !!a.raw && a.raw.정렬?.속성 === '별점' && Number(a.raw.정렬?.dir) === -1 && f.some(x => x.속성 === '상태' && x.값 === '@done'), `${Math.round((Date.now() - t) / 1000)}초, ${JSON.stringify(a.raw || a.error).slice(0, 260)}`);
  t = Date.now(); const b = await post('/api/parse', { what: 'rollup', text: '프로젝트별로 아직 손도 못 댄 일이 몇 개나 쌓였는지 알고 싶어', kind: 'wproject' });
  const d = b.rollups?.defs?.[0];
  check('규칙이 못 알아들은 계산 칸을 클로드가 해석하고 서버가 검사해 돌려준다', b.code === 200 && b.rollups?.host === 'wproject' && d?.from === 'wtask' && d?.link?.prop === 'proj' && d?.fn === 'count', `${Math.round((Date.now() - t) / 1000)}초, ${JSON.stringify(d || b.error).slice(0, 260)}`);
  const c = await post('/api/parse', { what: 'lens', text: '아무 말이나 적어 봄 ㅋㅋ', kind: 'movie' });
  check('해석할 수 없는 말은 지어내지 않고 못 알아들었다고 한다', c.code === 200 && !c.raw && !!c.error, c.error || JSON.stringify(c.raw).slice(0, 160));
  check('해석하는 동안 기록과 종류와 설정이 하나도 바뀌지 않는다', (await snapshot()) === before);
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n말로 만들기 해석 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
