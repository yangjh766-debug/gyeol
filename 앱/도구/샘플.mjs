// 샘플 판을 한 파일로 만든다. 서버 없이 샘플 데이터로 열리고, 아티팩트로 올릴 수 있는 모양이다.
// 쓰는 법: node 도구/샘플.mjs [저장할 파일]   (기본은 결 폴더의 "결 샘플.html")
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), out = resolve(process.argv[2] || join(app, '..', '결 샘플.html'));
if (spawnSync('npx', ['vite', 'build', '--mode', 'sample'], { cwd: app, stdio: 'inherit' }).status !== 0) process.exit(1);
const dir = join(app, 'dist-sample', 'assets'), files = readdirSync(dir);
const css = files.filter(f => f.endsWith('.css')).map(f => readFileSync(join(dir, f), 'utf8')).join('\n');
const js = files.filter(f => f.endsWith('.js'));
if (js.length !== 1) { console.error('스크립트 묶음이 하나가 아닙니다: ' + js.join(', ')); process.exit(1); }
// 문서 안에 넣을 때 스크립트가 중간에 끊기지 않도록 닫는 꼬리표와 주석 여는 표시를 풀어 둔다
const code = readFileSync(join(dir, js[0]), 'utf8').replace(/<\/(script)/gi, '<\\/$1').replace(/<!--/g, '<\\!--');
const html = `<title>결 샘플</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hahmlet:wght@400..700&family=Newsreader:opsz,wght@6..72,400..700&display=swap">
<style>${css.replace(/<\/(style)/gi, '<\\/$1')}</style>
<div id="root"></div>
<script type="module">${code}</script>
`;
writeFileSync(out, html);
console.log(`샘플 판을 만들었습니다: ${out} (${Math.round(html.length / 1024)}KB)`);
