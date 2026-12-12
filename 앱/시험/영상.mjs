// 영상 올리기(2026-12-12): 사진 저장소가 영상 파일을 받아 구간으로 나눠 주는지 시험용 서버(8799)로 확인한다.
// 사파리와 맥 앱은 영상을 Range로 나눠 받으므로, 구간 요청에 206과 맞는 바이트를 주지 못하면 영상이 틀어지지 않는다.
// 영상 파일은 내용이 숫자인 흉내 바이트다(실제 영상과 사진 보관함을 쓰지 않는다). 켜 둔 8787은 건드리지 않는다: node 시험/영상.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', DATA = join(app, '.data-test-video'), A = { Authorization: 'Bearer dev' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
for (let i = 0; i < 20 && await fetch(URL + '/api/ping', { headers: A }).then(() => true, () => false); i++) await new Promise(r => setTimeout(r, 500));
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA], { cwd: app, stdio: 'ignore' });
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: A }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const N = 300000, body = new Uint8Array(N); for (let i = 0; i < N; i++) body[i] = i % 251;
  const id = 'v-test-clip-0001', thumb = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
  let r = await fetch(`${URL}/api/blob/${id}/full`, { method: 'PUT', headers: { ...A, 'Content-Type': 'video/mp4' }, body }); check('영상 파일을 올린다', r.ok);
  r = await fetch(`${URL}/api/blob/${id}/thumb`, { method: 'PUT', headers: { ...A, 'Content-Type': 'image/jpeg' }, body: thumb }); check('미리보기 그림을 올린다', r.ok);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: A }); let got = new Uint8Array(await r.arrayBuffer());
  check('통째로 받으면 올린 그대로이고 영상 종류와 구간을 받는다는 표시가 붙는다', r.status === 200 && got.length === N && got[1000] === 1000 % 251 && r.headers.get('Content-Type') === 'video/mp4' && r.headers.get('Accept-Ranges') === 'bytes', `${r.status}, ${got.length}`);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { ...A, Range: 'bytes=1000-1999' } }); got = new Uint8Array(await r.arrayBuffer());
  check('가운데 구간: 206과 그 구간의 바이트', r.status === 206 && got.length === 1000 && got[0] === 1000 % 251 && got[999] === 1999 % 251 && r.headers.get('Content-Range') === `bytes 1000-1999/${N}` && r.headers.get('Content-Type') === 'video/mp4', `${r.status}, ${r.headers.get('Content-Range')}`);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { ...A, Range: 'bytes=0-1' } }); got = new Uint8Array(await r.arrayBuffer());
  check('처음 두 바이트(사파리가 먼저 묻는 구간)', r.status === 206 && got.length === 2 && r.headers.get('Content-Range') === `bytes 0-1/${N}`);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { ...A, Range: `bytes=${N - 500}-` } }); got = new Uint8Array(await r.arrayBuffer());
  check('끝까지: 시작만 준 구간', r.status === 206 && got.length === 500 && got[499] === (N - 1) % 251 && r.headers.get('Content-Range') === `bytes ${N - 500}-${N - 1}/${N}`);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { ...A, Range: 'bytes=-300' } }); got = new Uint8Array(await r.arrayBuffer());
  check('뒤에서 300바이트', r.status === 206 && got.length === 300 && got[0] === (N - 300) % 251);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { ...A, Range: `bytes=1000-${N + 9999}` } }); got = new Uint8Array(await r.arrayBuffer());
  check('끝을 넘는 구간은 파일 끝까지로 줄인다', r.status === 206 && got.length === N - 1000);
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { ...A, Range: `bytes=${N + 10}-${N + 20}` } }); check('파일 밖의 구간은 416', r.status === 416 && r.headers.get('Content-Range') === `bytes */${N}`); await r.arrayBuffer();
  r = await fetch(`${URL}/api/blob/${id}/full?token=dev`, { headers: { Range: 'bytes=0-9' } }); check('주소에 붙인 비밀번호로도 받는다(영상 칸의 주소)', r.status === 206); await r.arrayBuffer();
  r = await fetch(`${URL}/api/blob/${id}/full`, { headers: { Range: 'bytes=0-9' } }); check('비밀번호가 없으면 받지 못한다', r.status === 401); await r.arrayBuffer();
  r = await fetch(`${URL}/api/blob/v-none-0000/full`, { headers: { ...A, Range: 'bytes=0-9' } }); check('없는 영상은 404', r.status === 404); await r.arrayBuffer();
  r = await fetch(`${URL}/api/blob/${id}/thumb`, { headers: A }); got = new Uint8Array(await r.arrayBuffer()); check('미리보기 그림은 그림으로 받는다', r.status === 200 && got.length === thumb.length && r.headers.get('Content-Type') === 'image/jpeg');
} catch (e) { console.error(e.message); ok = false; }
server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n영상: 모두 통과' : '\n영상: 실패한 항목이 있습니다');
process.exit(ok ? 0 : 1);
