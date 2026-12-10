// 업무 연동을 이 맥의 진짜 Claude Code와 실제 커넥터로 한 번 읽어 본다(전체 시험에는 넣지 않는다. 구독 사용량을 쓴다).
// 시험용 다리(8791)만 띄워 /inbound를 부른다. 읽기만 하고 아무것도 만들지 않는다. 읽은 제목과 사람 이름은 내지 않고 건수와 부른 도구 이름만 낸다.
// 화면 없는 실행은 물려받은 환경에 따라 커넥터가 보이기도 안 보이기도 하므로 환경을 비워서 돌린다:
//   env -i HOME="$HOME" USER="$USER" LOGNAME="$USER" PATH="$(dirname "$(which node)"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin" node 시험/업무연동실제.mjs [찾을 말]
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { findPrompt, IN_NAME, inboundFromAnswer, inboundPrompt } from '../src/inbound.ts';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), BR = 'http://127.0.0.1:8791', H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
const T = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), word = process.argv[2] || '결산', SRCS = ['mail', 'slack', 'kakao', 'drive'];
const bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: 'http://127.0.0.1:1', JACHWI_BRIDGE_PORT: '8791', JACHWI_TOKEN: 'dev', JACHWI_DAILY: '0' } });
let ok = true;
const short = t => String(t).split('__').slice(1).join('__');
const show = (name, out, find) => {
  const got = out.ok ? inboundFromAnswer(out.json, SRCS, T, { find }) : { error: out.text };
  console.log(`\n[${name}]`);
  console.log('허락한 읽기 도구:', (out.used || []).map(short).join(', ') || '없음');
  console.log('연결을 찾지 못한 곳:', (out.missing || []).map(s => IN_NAME[s]).join(', ') || '없음', '/ 읽다가 오류가 난 곳:', (out.unread || []).map(s => IN_NAME[s]).join(', ') || '없음');
  console.log('실제로 부른 도구:', (out.called || []).map(short).join(', ') || '없음', '/ 거절된 도구:', (out.denied || []).map(short).join(', ') || '없음', '/ 막은 도구 수:', (out.blocked || []).length);
  if ('error' in got) { console.log('결과: 읽지 못함 -', got.error); return; }
  const by = {}; for (const i of got.items) by[IN_NAME[i.src]] = (by[IN_NAME[i.src]] || 0) + 1;
  console.log(`결과: ${got.items.length}건(${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}), 버린 것 ${got.dropped}건, 링크가 있는 것 ${got.items.filter(i => i.link).length}건, 날짜가 있는 것 ${got.items.filter(i => i.date).length}건`);
  if ((out.called || []).some(t => !(out.used || []).includes(t))) { console.log('실패: 허락하지 않은 도구를 불렀습니다'); ok = false; }
};
try {
  let up = false; for (let i = 0; i < 30 && !up; i++) { await new Promise(r => setTimeout(r, 400)); up = await fetch(BR + '/health').then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 다리가 뜨지 않았습니다');
  const call = async (prompt, srcs) => (await fetch(BR + '/inbound', { method: 'POST', headers: H, body: JSON.stringify({ prompt, srcs }) })).json();
  show(`관련 자료 찾기: ${word}`, await call(findPrompt(SRCS, word, [], T), SRCS), true);
  show('받은 요청 가져오기', await call(inboundPrompt(SRCS.filter(s => s !== 'drive'), T), SRCS.filter(s => s !== 'drive')), false);
} catch (e) { console.error(e.message); ok = false; }
bridge.kill('SIGTERM'); await new Promise(r => setTimeout(r, 500));
process.exit(ok ? 0 : 1);
