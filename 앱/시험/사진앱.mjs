// 사진 앱 연동을 이 맥의 실제 사진 보관함으로 끝까지 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄운다.
// 사용자의 사진을 열어 보지 않는다. 건수, 파일 크기, 형식(JPEG인지)만 찍고, 시험용 기록과 사진 저장소는 끝나면 지운다.
// 서버의 BRIDGE는 이 시험이 띄운 작은 중계(8792)로 둔다. 중계는 사진 요청을 시험용 다리로 넘기고, 클로드 요청(/run)은 클로드를 부르지 않고 받은 지시문만 적어 둔다(일기 초안에 들어간 사진 재료를 보려고).
// 구독 사용량을 쓰지 않는다. 실제 보관함을 읽으므로 전체 시험에는 넣지 않았다: node 시험/사진앱.mjs
import { spawn } from 'node:child_process';
import http from 'node:http';
import { chmodSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', RELAY = 8792, DATA = join(app, '.data-test-photos'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
const LOCKED = join(app, '.photos-locked'), UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/;
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const get = async (base, path) => { const r = await fetch(base + path, { headers: H }); return { code: r.status, type: r.headers.get('content-type') || '', buf: new Uint8Array(await r.arrayBuffer()) }; };
const getJson = async (base, path) => { const r = await get(base, path); let j = {}; try { j = JSON.parse(Buffer.from(r.buf).toString()); } catch { /* 그림 */ } return { code: r.code, ...j }; };
const post = async (base, path, body) => { const r = await fetch(base + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); const buf = new Uint8Array(await r.arrayBuffer()); let j = {}; try { j = JSON.parse(Buffer.from(buf).toString()); } catch { /* 그림 */ } return { code: r.status, type: r.headers.get('content-type') || '', buf, ...j }; };
const jpeg = b => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const setPhotos = (on, n) => post(URL, '/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + n, doc: { holidays: [], budget: null, connect: { photos: on }, updatedAt: Date.now() + n } }] });
const kst = (d = 0) => new Date(Date.now() + 9 * 3600 * 1000 - d * 86400000).toISOString().slice(0, 10);
const wait = async (url, n = 40) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(url, { headers: H }).then(r => r.ok, () => false)) return true; } return false; };

// 중계: 사진 요청은 시험용 다리로 그대로, /run은 지시문만 받아 둔다
const runs = [];
const relay = http.createServer((q, s) => { let body = ''; q.on('data', d => { body += d; }); q.on('end', async () => {
  if (q.url === '/run') { try { runs.push(JSON.parse(body)); } catch { /* 넘김 */ } s.writeHead(200, { 'Content-Type': 'application/json' }); return s.end(JSON.stringify({ ok: true, text: '시험이라 쓰지 않았습니다.' })); }
  try { const r = await fetch(BR + q.url, { method: q.method, headers: { Authorization: q.headers.authorization || '', 'Content-Type': 'application/json' }, body: q.method === 'POST' ? body : undefined }); s.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json' }); s.end(Buffer.from(await r.arrayBuffer())); }
  catch { s.destroy(); } }); }); // 다리가 꺼져 있으면 연결을 끊어 실제와 같게 한다
await new Promise(r => relay.listen(RELAY, '127.0.0.1', r));

rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', `BRIDGE:http://127.0.0.1:${RELAY}`], { cwd: app, stdio: 'ignore' });
const env = { ...process.env, JACHWI_BRIDGE_PORT: '8791', JACHWI_URL: URL, JACHWI_DAILY: '0' };
let bridge, locked;
try {
  if (!(await wait(URL + '/api/ping'))) throw new Error('시험용 서버가 뜨지 않았습니다');
  // 1. 설정이 꺼져 있으면(기본) 서버가 다리에 넘기지 않는다
  let d = await getJson(URL, `/api/photos/day?from=${kst()}&to=${kst()}`);
  check('기본값(꺼짐)에서는 사진 목록을 주지 않는다', d.code === 403 && d.off === true);
  check('꺼져 있으면 가져오기도 받지 않는다', (await post(URL, '/api/photos/add', { ids: ['A1B2C3D4-0000-4000-8000-00000000000A'] })).code === 403);
  await setPhotos(true, 1);
  d = await getJson(URL, `/api/photos/day?from=${kst()}&to=${kst()}`);
  check('켰는데 다리가 꺼져 있으면 그렇게 알린다', d.code === 503 && d.down === true, String(d.error || '').slice(0, 30));
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env });
  if (!(await wait(BR + '/health'))) throw new Error('시험용 다리가 뜨지 않았습니다');
  // 2. 다리에 직접: 비밀번호, 모양이 틀린 값
  check('다리는 비밀번호가 없으면 받지 않는다', (await fetch(BR + '/photos/day', { method: 'POST', body: '{}' })).status === 401);
  check('주입을 노린 uuid는 거절한다', (await post(BR, '/photos/file', { id: "A1B2C3D4-0000-4000-8000-00000000000A' OR '1'='1", size: 'full' })).code === 400);
  check('경로를 노린 id는 거절한다', (await post(BR, '/photos/file', { id: '../../database/Photos.sqlite' })).code === 400);
  check('틀린 날짜와 너무 긴 기간은 거절한다', (await post(BR, '/photos/day', { from: "2026-11-30' --", to: '2026-11-30' })).ok === false && (await post(BR, '/photos/day', { from: '2026-01-01', to: '2026-12-31' })).ok === false);
  check('서버도 틀린 uuid의 미리보기는 거절한다', (await get(URL, '/api/photos/thumb/xxxxxxxx-0000-4000-8000-00000000000A')).code === 404 || (await get(URL, '/api/photos/thumb/zzzzzzzz-zzzz-zzzz-zzzz-zzzzzzzzzzzz')).code === 404);
  // 3. 실제 보관함: 사진이 있는 날을 오늘부터 거꾸로 찾는다(건수만 본다)
  let day = '', list = [];
  for (let i = 0; i < 60 && !list.length; i++) { const r = await getJson(URL, `/api/photos/day?from=${kst(i)}&to=${kst(i)}&tz=540`); if (r.code !== 200) { check('사진 목록을 받는다', false, String(r.error || r.code).slice(0, 80)); throw new Error('목록을 받지 못했습니다'); } if (r.list.length) { day = kst(i); list = r.list; } }
  check('최근 60일 안에 사진이 있는 날의 목록을 받는다', list.length > 0, day ? `${list.length}장` : '찾지 못함');
  check('목록의 모양: uuid, 시각, 종류, 크기만 있다', list.every(p => UUID.test(p.id) && Number.isFinite(p.at) && typeof p.video === 'boolean' && typeof p.fav === 'boolean' && (p.loc === null || p.loc.length === 2) && Number.isInteger(p.w)), `영상 ${list.filter(p => p.video).length}개, 위치 있음 ${list.filter(p => p.loc).length}장, 즐겨찾기 ${list.filter(p => p.fav).length}장`);
  check('찍은 시각이 그날(한국 시간) 안에 있다', list.every(p => new Date(p.at + 9 * 3600 * 1000).toISOString().slice(0, 10) === day));
  const week = await getJson(URL, `/api/photos/day?from=${kst(6)}&to=${kst()}&tz=540`);
  check('기간(7일)의 목록을 받는다', week.code === 200 && Array.isArray(week.list), `${week.list?.length}장${week.more ? ', 한도 넘음' : ''}`);
  // 미리보기: JPEG인지와 크기만
  const th = await get(URL, `/api/photos/thumb/${list[0].id}`);
  check('격자의 미리보기가 JPEG로 온다', th.code === 200 && th.type.includes('image/jpeg') && jpeg(th.buf), `${Math.round(th.buf.length / 1024)}KB`);
  const full = await post(BR, '/photos/file', { id: list[0].id, size: 'full' });
  check('기록에 붙일 미리보기가 JPEG로 온다', full.code === 200 && jpeg(full.buf), `${Math.round(full.buf.length / 1024)}KB`);
  // 4. 가져오기: 저장소에 넣고, 같은 사진은 다시 받지 않는다
  const two = list.slice(0, 2).map(p => p.id), a1 = await post(URL, '/api/photos/add', { ids: two, have: [] });
  check('고른 사진을 사진 저장소에 넣는다', Array.isArray(a1.added) && a1.added.length + (a1.failed || 0) === two.length && a1.added.length > 0, `넣음 ${a1.added?.length}, 실패 ${a1.failed || 0}`);
  const blob = await get(URL, `/api/blob/pa-${a1.added[0]}/full`), small = await get(URL, `/api/blob/pa-${a1.added[0]}/thumb`);
  check('저장소의 사진이 JPEG이고 작은 것이 더 작다', jpeg(blob.buf) && jpeg(small.buf) && small.buf.length <= blob.buf.length, `${Math.round(blob.buf.length / 1024)}KB, ${Math.round(small.buf.length / 1024)}KB`);
  const a2 = await post(URL, '/api/photos/add', { ids: two, have: a1.added.map(u => 'pa-' + u) });
  check('이미 붙은 사진은 다시 넣지 않는다', Array.isArray(a2.added) && a2.added.length === 0);
  // 5. 일기 초안에는 사진 수와 시간대만 간다(오늘 사진이 없으면 없다고 간다)
  await post(URL, '/api/ask', { auto: 'diary' }); const job = String(runs.at(-1)?.text || '');
  check('일기 초안의 지시문에 사진 재료가 들어간다', /사진 앱: 오늘 찍은/.test(job), job.match(/사진 앱:[^.]*\./)?.[0]?.replace(/\d+/g, 'N'));
  check('일기 초안에 사진 id와 그림은 가지 않는다', !UUID.test(job) && !/[0-9A-F]{8}-[0-9A-F]{4}/.test(job) && !runs.at(-1)?.photos);
  await setPhotos(false, 2); await post(URL, '/api/ask', { auto: 'diary' });
  check('설정을 끄면 일기 초안에 사진 재료가 없다', !/사진 앱/.test(String(runs.at(-1)?.text || '')));
  // 6. 터미널에 권한이 없을 때처럼 보관함을 열 수 없으면 안내한다(읽을 수 없게 막은 빈 폴더로 흉내 낸다)
  mkdirSync(join(LOCKED, 'database'), { recursive: true }); chmodSync(LOCKED, 0o000);
  locked = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...env, JACHWI_BRIDGE_PORT: '8793', JACHWI_PHOTOS_LIB: LOCKED, JACHWI_URL: 'http://127.0.0.1:1' } });
  await wait('http://127.0.0.1:8793/health');
  const den = await post('http://127.0.0.1:8793', '/photos/day', { from: kst(), to: kst() });
  check('보관함을 열 수 없으면 권한 안내를 돌려준다', den.ok === false && den.denied === true && /전체 디스크 접근 권한/.test(den.text) && /터미널/.test(den.text));
  const denf = await post('http://127.0.0.1:8793', '/photos/file', { id: list[0].id });
  check('미리보기도 권한 안내와 함께 거절한다', denf.code === 403 && denf.denied === true);
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); locked?.kill('SIGTERM'); server.kill('SIGTERM'); relay.close();
try { chmodSync(LOCKED, 0o755); } catch { /* 없음 */ } rmSync(LOCKED, { recursive: true, force: true });
await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n사진 앱 연동 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
