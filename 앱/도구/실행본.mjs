// 켜 둔 앱이 고치는 중인 소스를 따라 다시 켜지지 않게, 실행에 쓸 사본을 .run 폴더에 만든다.
// wrangler dev는 소스가 바뀌면 서버를 다시 켜는데, 기록이 든 서버가 만들다 만 코드를 읽거나 다시 켜지다 멈춘 일이 있었다(2026-11-30).
// 그래서 실행 파일(결 열기.command)은 서버 코드를 한 파일로 묶고 화면(dist)을 복사해 둔 이 사본으로 서버를 켠다. 기록(.data)은 그대로 앱 폴더의 것을 쓴다.
// 쓰는 법: node 도구/실행본.mjs   (먼저 npx vite build로 dist를 만들어 둔다)
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = resolve(dirname(fileURLToPath(import.meta.url)), '..'), run = join(app, '.run'), next = join(app, '.run-next');
rmSync(next, { recursive: true, force: true }); mkdirSync(next, { recursive: true });
try { execFileSync('npx', ['wrangler', 'deploy', '--dry-run', '--outdir', join(next, 'worker')], { cwd: app, stdio: 'pipe' }); }
catch (e) { console.error('서버 코드를 묶지 못했습니다.\n' + String(e.stderr || e.message).slice(-600)); rmSync(next, { recursive: true, force: true }); process.exit(1); }
const main = readdirSync(join(next, 'worker')).find(f => f.endsWith('.js'));
if (!main || !existsSync(join(app, 'dist', 'index.html'))) { console.error('묶은 서버 파일이나 화면(dist)이 없습니다.'); process.exit(1); }
cpSync(join(app, 'dist'), join(next, 'dist'), { recursive: true });
const toml = readFileSync(join(app, 'wrangler.toml'), 'utf8').replace(/^main = .*$/m, `main = "worker/${main}"\nno_bundle = true`);
writeFileSync(join(next, 'wrangler.toml'), toml);
if (existsSync(join(app, '.dev.vars'))) cpSync(join(app, '.dev.vars'), join(next, '.dev.vars'));
// 새 사본이 다 만들어진 뒤에 바꿔 놓는다(만들다 실패해도 앞의 사본이 남는다)
rmSync(run, { recursive: true, force: true }); cpSync(next, run, { recursive: true }); rmSync(next, { recursive: true, force: true });
console.log('실행에 쓸 사본을 만들었습니다: ' + run);
