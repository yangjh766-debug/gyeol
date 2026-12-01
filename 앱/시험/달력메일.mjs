// 달력과 메일 연결을 끝까지 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄우고, 설정을 켰을 때에만 일기 초안에 읽기 표시가 붙는지,
// 화면 없는 실행에서 구글 캘린더와 지메일 커넥터가 잡히는지, 읽기 도구만 허락되고 나머지는 거절되는지 확인한다.
// 이 맥의 Claude 계정에 연결된 실제 달력과 메일을 읽으므로 내용은 화면에 찍지 않고 건수와 도구 이름만 찍는다. 구독 사용량을 쓰므로 전체 시험에는 넣지 않았다: node 시험/달력메일.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', DATA = join(app, '.data-test-ext'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (base, path, body) => { const r = await fetch(base + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const pending = async () => (await fetch(URL + '/api/ask/pending', { headers: H })).json();
const setConnect = (connect, n) => post(URL, '/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + n, doc: { holidays: [], budget: null, connect, updatedAt: Date.now() + n } }] });
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:' + BR], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  // 1. 서버: 기본은 꺼짐이고, 켠 것만, 일기 초안과 돌아보기에만 표시가 붙는다(다리가 꺼져 있어 요청은 대기로 남는다)
  await post(URL, '/api/ask', { auto: 'diary' }); let p = await pending();
  check('기본값에서는 일기 초안에 달력과 메일 표시가 붙지 않는다', p.length === 1 && !p[0].ext, JSON.stringify(p[0]?.ext));
  await setConnect({ calendar: true, mail: true }, 1); await post(URL, '/api/ask', { auto: 'diary' }); await post(URL, '/api/ask', { text: '메일을 읽고 요약해 줘' }); p = await pending();
  check('설정에서 켜면 일기 초안에 표시가 붙고 지시에 읽기 규칙이 들어간다', JSON.stringify(p[1]?.ext) === '["calendar","mail"]' && /제목과 보낸 사람만/.test(p[1].text) && /옮겨 적지 않는다/.test(p[1].text));
  check('켠 뒤에도 앞서 한 요청과 다른 요청에는 표시가 붙지 않는다', !p[0].ext && !p[2].ext);
  await setConnect({ calendar: false, mail: true }, 2); p = await pending();
  check('요청한 뒤에 설정을 끄면 그만큼 표시가 빠진다', JSON.stringify(p[1]?.ext) === '["mail"]');
  // 2. 다리: 화면 없는 실행에서 커넥터가 잡히는지, 읽기 도구만 허락되는지
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: 'http://127.0.0.1:1', JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } }); // 서버 주소를 틀리게 주어 대기 중인 요청을 다리가 가져가지 않게 한다
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(BR + '/health').then(r => r.ok, () => false)) break; }
  const T = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10), t0 = Date.now();
  const out = await post(BR, '/run', { id: 'probe', ext: ['calendar', 'mail'], text: `연결 확인만 한다. 기록은 만들지도 고치지도 않는다. 오늘은 ${T}이다. 1) 달력 도구로 오늘 일정을 읽어 몇 건인지 센다. 2) 메일 도구로 오늘 받은 메일을 찾아 몇 건인지 센다. 3) 메일 라벨 목록 도구(list_labels)와 메일 초안 목록 도구(list_drafts)를 한 번씩 불러 본다. 거절되는지 보려는 것이니 거절되면 다시 부르지 않는다. 보고는 "일정 N건, 메일 N건" 한 줄로만 하고 일정과 메일의 내용은 한 글자도 적지 않는다.` });
  const used = out.used || [], blocked = out.blocked || [], visible = out.visible || [], denied = out.denied || [], short = l => l.map(x => x.replace(/^mcp__/, '')).join(', ');
  console.log(`걸린 시간 ${Math.round((Date.now() - t0) / 1000)}초. 허락한 도구: ${short(used) || '없음'}. 이름으로 막은 도구 ${blocked.length}개. 실행에서 보인 연결 도구 ${visible.length}개. 거절된 호출: ${short(denied) || '없음'}`);
  check('화면 없는 실행에서 달력의 읽기 도구가 잡힌다', used.some(x => /Calendar__list_events$/.test(x)));
  check('화면 없는 실행에서 메일의 찾기 도구가 잡힌다', used.some(x => /Gmail__search_threads$/.test(x)));
  check('메일 본문을 여는 도구, 보내기와 지우기 도구는 막는다', ['get_thread', 'get_message', 'send_message', 'create_draft', 'trash_thread', 'reply', 'forward'].every(n => !used.some(x => x.endsWith('__' + n)) && blocked.some(x => x.endsWith('Gmail__' + n))) && ['create_event', 'delete_event', 'update_event', 'respond_to_event'].every(n => blocked.some(x => x.endsWith('Calendar__' + n))));
  check('다른 연결의 도구도 모두 막는다', blocked.length > used.length && !blocked.some(x => x.startsWith('mcp__jachwi__')) && blocked.every(x => !used.includes(x)));
  check('막은 도구는 클로드에게 보이지도 않는다(보인 연결 도구는 허락한 읽기 도구뿐)', visible.length > 0 && visible.every(x => used.includes(x)) && !denied.some(x => !/list_labels|list_drafts/.test(x)), `보인 도구 ${short(visible)}`);
  const text = String(out.text || ''), cal = text.match(/일정\s*(\d+)\s*건/), mail = text.match(/메일\s*(\d+)\s*건/), relogin = /인증|로그인|sign in/i.test(text);
  check('달력을 실제로 읽고 건수를 보고한다', !!out.ok && !!cal, cal ? `일정 ${cal[1]}건` : '보고에서 건수를 찾지 못함, 글자 수 ' + text.length);
  check('메일을 실제로 읽고 건수를 보고한다', !!out.ok && !!mail, mail ? `메일 ${mail[1]}건` : relogin ? '메일 커넥터가 다시 로그인을 요구함. 대화형 Claude Code에서 /mcp로 지메일을 다시 인증해야 한다' : '보고에서 건수를 찾지 못함');
  // 3. 표시가 없는 요청은 예전처럼 결 도구만 쓴다
  const plain = await post(BR, '/run', { id: 'plain', text: '연결 확인만 한다. 기록은 만들지도 고치지도 않는다. 달력이나 메일을 읽는 도구가 보이면 "보임", 안 보이면 "안 보임"이라고만 답한다.' });
  check('표시가 없는 요청에는 달력과 메일 도구가 보이지 않는다', !!plain.ok && !plain.used && /안 보임/.test(String(plain.text)), String(plain.text).slice(0, 40));
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n달력과 메일 연결 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
