// 5만 건 속도 시험을 시험용 서버(8799)를 띄워 돌린다. 내 기록이 든 서버(8787)는 건드리지 않는다. 쓰는 법: npm run test:5만
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '..'), PORT = 8799, URL = `http://127.0.0.1:${PORT}/`, DATA = join(app, '.data-test');
rmSync(DATA, { recursive: true, force: true });
if (spawnSync('npx', ['vite', 'build'], { cwd: app, stdio: 'inherit' }).status !== 0) process.exit(1);
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(PORT), '--persist-to', DATA], { cwd: app, stdio: 'ignore' });
let ok = false;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + 'api/ping', { headers: { Authorization: 'Bearer dev' } }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  ok = spawnSync('node', [join(here, '오만건.cjs')], { cwd: app, stdio: 'inherit', env: { ...process.env, JACHWI_URL: URL } }).status === 0;
} catch (e) { console.error(e.message); }
server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
