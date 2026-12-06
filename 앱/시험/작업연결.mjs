// 설정의 「Claude Code에 등록」 버튼이 하는 일을 시험용 다리(8791)와 흉내 낸 claude 명령으로 돌려 본다.
// 흉내 낸 claude는 받은 인자를 파일에 적고 등록 상태를 임시 파일에 흉내 낸다. 진짜 Claude Code의 설정은 건드리지 않는다(다리는 PATH의 앞에 둔 흉내 명령을 먼저 잡는다).
// 보는 것: 등록 확인, 등록(이미 있으면 지우고 다시), 다른 주소로 등록된 경우, 등록 해제, 답에 비밀번호가 들어가지 않는지, 다른 사이트의 요청 거절.
// 흉내 낸 claude를 PATH 앞에서 빼는 시험을 여기에 더하지 않는다(진짜 Claude Code의 사용자 설정을 고치게 된다). 켜 둔 8787과 8790은 건드리지 않는다: node 시험/작업연결.mjs
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), BR = 'http://127.0.0.1:8791', H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
const FAKE = join(tmpdir(), 'jachwi-fake-claude-work-' + process.pid), LOG = join(FAKE, 'args.log'), STATE = join(FAKE, 'state.txt');
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
rmSync(FAKE, { recursive: true, force: true }); mkdirSync(FAKE, { recursive: true });
// 흉내 낸 claude: mcp get은 상태 파일에 적힌 주소를 보여 주고(없으면 실패), mcp add는 주소를 적고, mcp remove는 지운다
writeFileSync(join(FAKE, 'claude'), `#!/bin/sh
echo "$@" >> "${LOG}"
if [ "$1" = "mcp" ] && [ "$2" = "get" ]; then if [ -f "${STATE}" ]; then echo "gyeol:"; echo "  Scope: User config"; echo "  Type: http"; echo "  URL: $(cat "${STATE}")"; echo "  Headers:"; echo "    Authorization: Bearer 비밀"; exit 0; else echo 'No MCP server named "gyeol".'; exit 1; fi; fi
if [ "$1" = "mcp" ] && [ "$2" = "add" ]; then if [ -f "${STATE}" ]; then echo "MCP server gyeol already exists" >&2; exit 1; fi; echo "$8" > "${STATE}"; echo "Added HTTP MCP server gyeol"; exit 0; fi
if [ "$1" = "mcp" ] && [ "$2" = "remove" ]; then rm -f "${STATE}"; echo "Removed"; exit 0; fi
if [ "$1" = "--version" ]; then echo "0.0.0 (흉내)"; exit 0; fi
exit 0
`); chmodSync(join(FAKE, 'claude'), 0o755);
const start = path => spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, PATH: path, JACHWI_BRIDGE_PORT: '8791', JACHWI_URL: 'http://127.0.0.1:8799', JACHWI_TOKEN: 'dev' } });
const up = async () => { for (let i = 0; i < 40; i++) { await new Promise(r => setTimeout(r, 300)); const r = await fetch(BR + '/claude/status', { method: 'POST', headers: H, body: '{}' }).catch(() => null); if (r?.ok) return true; } return false; };
const work = async what => (await fetch(BR + '/claude/work', { method: 'POST', headers: H, body: JSON.stringify({ do: what }) })).json();
const args = () => existsSync(LOG) ? readFileSync(LOG, 'utf8').trim().split('\n') : [];
let bridge = start(FAKE + ':' + process.env.PATH);
try {
  if (!(await up())) throw new Error('시험용 다리가 뜨지 않았습니다');
  const want = 'http://127.0.0.1:8799/mcp/work';
  let r = await work('status'); check('등록 전: 등록되지 않음', r.found === true && r.on === false, JSON.stringify(r));
  r = await work('add'); const a = args();
  check('등록: 사용자 범위로 이 서버의 작업 기록 창구를 등록한다', r.on === true && r.same === true && r.url === want && a.some(x => x === `mcp add --scope user --transport http gyeol ${want} --header Authorization: Bearer dev`), a.slice(-2).join(' / '));
  r = await work('status'); check('등록 뒤: 등록됨', r.on === true && r.same === true);
  writeFileSync(STATE, 'http://127.0.0.1:9999/mcp/work'); r = await work('status'); check('다른 주소로 등록되어 있으면 알린다', r.on === true && r.same === false && r.url === 'http://127.0.0.1:9999/mcp/work');
  const n0 = args().length; r = await work('add'); const more = args().slice(n0);
  check('다시 등록: 예전 것을 지우고 이 서버의 주소로 넣는다', r.on === true && r.same === true && more.some(x => x.startsWith('mcp remove --scope user gyeol')) && more.some(x => x.startsWith('mcp add')), more.join(' / '));
  r = await work('remove'); check('등록 해제', r.on === false && !existsSync(STATE));
  r = await work('엉뚱한 값'); check('모르는 일은 확인만 한다', r.on === false && !args().slice(-1)[0].startsWith('mcp add'));
  const sent = JSON.stringify(await work('add')); check('답에 비밀번호가 들어가지 않는다', !/Bearer|비밀/.test(sent), sent.slice(0, 80)); await work('remove');
  const other = await fetch(BR + '/claude/work', { method: 'POST', headers: { ...H, Origin: 'https://example.com' }, body: '{"do":"add"}' }); check('다른 사이트에서 온 요청은 거절', other.status === 403 && !existsSync(STATE));
  // Claude Code가 없을 때의 답은 여기서 시험하지 않는다: 다리가 흔한 설치 자리를 PATH 뒤에 덧붙이므로, 흉내 명령을 빼면 이 맥의 진짜 Claude Code가 잡혀 실제 설정을 고칠 수 있다. 그 경우는 규칙 시험(logic.test.ts의 workRegOf)이 본다
} catch (e) { console.error(e.message); ok = false; }
bridge.kill('SIGTERM'); await new Promise(r => setTimeout(r, 400)); rmSync(FAKE, { recursive: true, force: true });
console.log(ok ? '\n작업 기록 연결: 모두 통과' : '\n작업 기록 연결: 실패한 항목이 있습니다');
process.exit(ok ? 0 : 1);
