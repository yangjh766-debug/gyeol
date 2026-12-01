// 기록 안의 표의 보기를 말로 부탁하는 두 길을 실제 Claude Code로 끝까지 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄운다.
// (가) 말로 만들기에서 규칙이 못 알아들은 말을 /api/parse로 넘겨 보기(칸반, 나누는 칸)까지 해석받는지, 서버가 검사하는지, 기록이 바뀌지 않는지.
// (나) 기록 창의 "클로드에게 요청"으로 "이 표를 상태별 칸반으로 보여 줘", "회차별 자료는 캘린더로 보여 줘"를 보내면 클로드가 set_view로 표 종류의 보기 설정만 바꾸는지.
// 자료는 모두 지어낸 것이다. 구독 사용량을 조금 쓰므로 전체 시험에는 넣지 않았다: node 시험/표보기.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', DATA = join(app, '.data-test-view'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const rpc = async (name, args) => { const j = await (await fetch(URL + '/mcp', { method: 'POST', headers: H, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); return { text: j.result?.content?.[0]?.text || '', err: !!j.result?.isError }; };
const docs = async () => (await post('/api/sync', { since: 0 })).changes;
const kindOf = async id => (await docs()).find(c => c.type === 'kind' && c.id === id)?.doc;
// 기록(클로드 요청 기록은 뺀다)의 고친 때: 보기를 바꾸는 동안 기록이 바뀌지 않는지 본다
const recSig = async () => JSON.stringify((await docs()).filter(c => c.type === 'rec' && c.doc.kind !== 'ask').map(c => [c.id, c.doc.updatedAt]).sort());
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:http://127.0.0.1:8791'], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: URL, JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch('http://127.0.0.1:8791/health').then(r => r.ok, () => false)) break; }
  // 지어낸 자료: 자료실 기록 하나에 표 둘(항목 목록, 회차별 자료)
  const host = await rpc('create_record', { kind: '자료실', title: '지어낸 행사 준비 자료', body: '지어낸 행사의 준비물과 회차별 자료를 모은다.' }), hostId = host.text.match(/id: ([\w-]+)/)?.[1];
  const t1 = await rpc('create_table', { name: '항목 목록', parent: hostId, columns: [{ name: '날짜', type: '날짜' }, { name: '금액', type: '숫자' }, { name: '상태', type: '선택', options: ['예정', '진행 중', '완료'] }, { name: '메모', type: '글자' }] }), k1 = t1.text.match(/id: (tb[\w]+)/)?.[1];
  const t2 = await rpc('create_table', { name: '회차별 자료', parent: hostId, columns: [{ name: '회차', type: '숫자' }, { name: '날짜', type: '날짜' }, { name: '발표자', type: '태그' }] }), k2 = t2.text.match(/id: (tb[\w]+)/)?.[1];
  await rpc('add_rows', { kind: k1, parent: hostId, rows: [{ title: '회의실 대관료', props: { 날짜: '2026-12-03', 금액: 120000, 상태: '예정' } }, { title: '다과 구입', props: { 금액: 45000, 상태: '진행 중' } }, { title: '강사료 지급', props: { 금액: 300000, 상태: '완료' } }] });
  await rpc('add_rows', { kind: k2, parent: hostId, rows: [{ title: '1회 여는 모임', props: { 회차: 1, 날짜: '2026-12-04', 발표자: ['가온'] } }, { title: '2회 사례 나눔', props: { 회차: 2, 날짜: '2026-12-11', 발표자: ['나래'] } }] });
  check('지어낸 기록과 표 둘을 만든다', !!hostId && !!k1 && !!k2 && k1 !== k2, `${k1}, ${k2}`);

  // (가) 규칙이 못 알아들은 말을 클로드에게 넘긴다. 화면이 보내는 것과 같이 그 표의 종류 id와 쓸 수 있는 보기 목록을 준다
  const before = await recSig();
  let t = Date.now(); const a = await post('/api/parse', { what: 'lens', text: '아직 끝나지 않은 것들만 진행 단계에 따라 나눠서 보드 형태로 보고 싶어', kind: k1, views: ['table', 'board', 'calendar', 'list'] });
  check('(가) 규칙이 못 알아들은 말을 클로드가 보기(칸반)와 나누는 칸, 필터까지 해석하고 서버가 검사해 돌려준다', a.code === 200 && a.raw?.보기 === '칸반' && a.raw?.나누는칸 === '상태' && (a.raw?.필터 || []).some(f => f.속성 === '상태'), `${Math.round((Date.now() - t) / 1000)}초, ${JSON.stringify(a.raw || a.error).slice(0, 300)}`);
  t = Date.now(); const a2 = await post('/api/parse', { what: 'lens', text: '돈 많이 드는 것부터 달력에 펼쳐서', kind: k1, views: ['table', 'board', 'calendar', 'list', 'wall'] });
  check('(가) 화면이 보낸 보기 가운데 그 표에서 쓸 수 없는 것(사진 없는 표의 갤러리)은 서버가 빼고 묻는다', a2.code === 200 && ['캘린더', ''].includes(a2.raw?.보기 ?? '') && a2.raw?.보기 !== '갤러리', `${Math.round((Date.now() - t) / 1000)}초, ${JSON.stringify(a2.raw || a2.error).slice(0, 300)}`);
  check('(가) 해석하는 동안 기록이 하나도 바뀌지 않고 표의 보기 설정도 그대로다', (await recSig()) === before && !(await kindOf(k1))?.tv);

  // (나) 기록 창의 "클로드에게 요청": 대상 기록을 주고 보낸다(다리가 켜져 있으면 끝날 때까지 기다린 답이 온다)
  t = Date.now(); const b = await post('/api/ask', { text: '이 표를 상태별 칸반으로 보여 줘', target: hostId });
  let tv1 = (await kindOf(k1))?.tv, tv2 = (await kindOf(k2))?.tv;
  check('(나) "이 표를 상태별 칸반으로 보여 줘": 클로드가 항목 목록 표의 보기를 칸반(상태)으로 정한다', b.status === '완료' && tv1?.v === 'board' && (!tv1?.by || tv1.by === 'status') && !tv2, `${Math.round((Date.now() - t) / 1000)}초, ${JSON.stringify(tv1)}, 보고: ${String(b.text).slice(0, 200)}`);
  t = Date.now(); const c = await post('/api/ask', { text: '회차별 자료는 캘린더로 보여 줘', target: hostId });
  tv1 = (await kindOf(k1))?.tv; tv2 = (await kindOf(k2))?.tv;
  check('(나) "회차별 자료는 캘린더로 보여 줘": 회차별 자료 표만 캘린더로 바뀌고 항목 목록은 칸반 그대로다', c.status === '완료' && tv2?.v === 'calendar' && tv1?.v === 'board', `${Math.round((Date.now() - t) / 1000)}초, ${JSON.stringify(tv2)}, 보고: ${String(c.text).slice(0, 200)}`);
  check('(나) 보기를 바꾸는 동안 기록(부모와 줄)은 바뀌지 않는다', (await recSig()) === before);
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n표 보기를 말로 부탁하기 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
