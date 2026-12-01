// 캘린더 화면의 기간 읽기(/api/agenda/range)를 실제 다리로 한 번 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄우고,
// 다리가 일정 목록 읽기 도구만 허락하는지, 실제로 이번 주(7일)를 읽어 날짜마다 저장하는지 확인한다.
// 이 맥의 Claude 계정에 연결된 실제 달력을 읽으므로 일정의 제목과 내용은 찍지 않고 건수와 도구 이름만 찍는다. 달력에 쓰는 일은 하지 않는다.
// 구독 사용량을 써서 전체 시험에는 넣지 않았다: node 시험/달력기간.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', DATA = join(app, '.data-test-range'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const busyPort = async u => fetch(u).then(() => true, () => false);
if (await busyPort(URL + '/api/ping') || await busyPort(BR + '/health')) { console.error('시험용 포트(8799, 8791)를 다른 시험이 쓰고 있습니다. 끝난 뒤에 다시 돌려 주세요.'); process.exit(1); }
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:' + BR], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  await post('/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now(), doc: { holidays: [], budget: null, connect: { calendar: true }, updatedAt: Date.now() } }] });
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: 'http://127.0.0.1:1', JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(BR + '/health').then(r => r.ok, () => false)) break; }
  const T = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10), to = new Date(Date.parse(T) + 6 * 86400000).toISOString().slice(0, 10), t0 = Date.now();
  const a = await post('/api/agenda/range', { from: T, to }), used = a.tools || [], visible = a.visible || [], short = l => l.map(x => String(x).replace(/^mcp__/, '')).join(', ');
  console.log(`걸린 시간 ${Math.round((Date.now() - t0) / 1000)}초. 응답 ${a.code}. 허락한 도구: ${short(used) || '없음'}. 이름으로 막은 도구 ${a.blocked ?? '?'}개. 실행에서 보인 도구: ${short(visible) || '없음'}. 부른 도구: ${short(a.called || []) || '없음'}${a.error ? '. 오류: ' + a.error : ''}`);
  check('달력의 일정 목록 읽기 도구만 허락한다', used.length > 0 && used.every(x => /Calendar__(list_events|list_calendars)$/.test(x)), short(used));
  check('허락한 것 말고는 클로드에게 보이지 않는다', visible.length > 0 && visible.every(x => used.includes(x)), `보인 도구 ${visible.length}개`);
  check('일정 목록 도구를 실제로 불러 7일을 읽는다', a.code === 200 && a.days?.length === 7 && (a.called || []).some(x => /Calendar__list_events$/.test(x)), a.code === 200 ? `일정과 종일 일정 모두 ${a.count}건, 버린 것 ${a.dropped}건` : String(a.error || a.code));
  const docs = ((await post('/api/sync', { since: 0 })).changes || []).filter(c => c.type === 'agenda');
  check('날짜마다 저장되어 동기화로 내려온다', docs.length === 7 && docs.every(c => c.id >= T && c.id <= to), `문서 ${docs.length}건`);
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n기간 읽기 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
