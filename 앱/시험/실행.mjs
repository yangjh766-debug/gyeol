// 전체 시험을 한 번에 돌린다. 내 기록이 든 서버(8787)는 건드리지 않고, 시험용 서버를 따로 띄웠다가 끝나면 지운다.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '..'), PORT = 8799, URL = `http://127.0.0.1:${PORT}/`, DATA = join(app, '.data-test');
const run = (cmd, args, env = {}) => spawnSync(cmd, args, { cwd: app, stdio: 'inherit', env: { ...process.env, JACHWI_URL: URL, ...env } }).status === 0;
rmSync(DATA, { recursive: true, force: true });
let ok = run('npx', ['tsc', '--noEmit']) && run('npx', ['vitest', 'run']) && run('npx', ['vite', 'build']);
if (ok) {
  const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', String(PORT), '--persist-to', DATA], { cwd: app, stdio: 'ignore' });
  try {
    let up = false;
    for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + 'api/ping', { headers: { Authorization: 'Bearer dev' } }).then(r => r.ok, () => false); }
    if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
    for (const f of ['화면.cjs', '내보내기.mjs', '맞추기.cjs', '백업.mjs', '만건.cjs', '클로드창구.mjs', '업무.mjs', '단축어.mjs', '작업기록.mjs']) { console.log(`\n=== ${f} ===`); if (!run('node', [join(here, f)])) ok = false; }
  } catch (e) { console.error(e.message); ok = false; }
  server.kill('SIGTERM');
  await new Promise(r => setTimeout(r, 800));
  rmSync(DATA, { recursive: true, force: true });
  // 구글 캘린더 읽기와 보내기: 흉내 낸 다리 답과 흉내 낸 claude 명령으로 돌린다(실제 구글 캘린더와 구독 사용량을 쓰지 않는다). 다리 자리를 바꾼 시험용 서버를 따로 띄운다
  console.log('\n=== 달력보내기.mjs ==='); if (!run('node', [join(here, '달력보내기.mjs')])) ok = false;
  // 끌어오기(카드 승인 문자와 메모 앱): 임시 폴더에 지어낸 보관함을 만들어 시험용 다리가 읽게 한다(실제 문자와 메모, 구독 사용량을 쓰지 않는다)
  console.log('\n=== 끌어오기.mjs ==='); if (!run('node', [join(here, '끌어오기.mjs')])) ok = false;
  // 폴더의 문서 넣기: 임시 폴더에 지어낸 문서를 만들어 시험용 다리가 읽게 한다(실제 폴더와 구독 사용량을 쓰지 않는다)
  console.log('\n=== 문서넣기.mjs ==='); if (!run('node', [join(here, '문서넣기.mjs')])) ok = false;
  // 주기 정리: 다리 자리의 중계가 클로드의 답을 흉내 낸다(실제 기록과 구독 사용량을 쓰지 않는다)
  console.log('\n=== 주기정리.mjs ==='); if (!run('node', [join(here, '주기정리.mjs')])) ok = false;
  // 입력 다듬기: 다리 자리의 중계가 클로드의 답을 흉내 낸다(구독 사용량을 쓰지 않는다)
  console.log('\n=== 입력다듬기.mjs ==='); if (!run('node', [join(here, '입력다듬기.mjs')])) ok = false;
  // 작업 기록 창구를 Claude Code에 등록하는 버튼: 흉내 낸 claude 명령으로 돌린다(진짜 Claude Code의 설정을 건드리지 않는다)
  console.log('\n=== 작업연결.mjs ==='); if (!run('node', [join(here, '작업연결.mjs')])) ok = false;
  // 업무 연동(받은 요청 가져오기, 관련 자료 찾기): 흉내 낸 claude 명령으로 돌린다(실제 메일, 슬랙, 드라이브와 구독 사용량을 쓰지 않는다)
  console.log('\n=== 업무연동.mjs ==='); if (!run('node', [join(here, '업무연동.mjs')])) ok = false;
  // 영상 올리기: 사진 저장소가 영상을 구간으로 나눠 주는지(흉내 바이트로. 실제 영상을 쓰지 않는다)
  console.log('\n=== 영상.mjs ==='); if (!run('node', [join(here, '영상.mjs')])) ok = false;
}
spawnSync('node', [join(app, '도구', '문구검토.mjs')], { stdio: 'inherit' }); // 코덱스가 검토하지 않은 화면 문구가 있으면 알려 준다
console.log(ok ? '\n전체 시험 통과' : '\n실패한 시험이 있습니다');
process.exit(ok ? 0 : 1);
