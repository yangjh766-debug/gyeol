// 하루 일정표의 달력 일정 가져오기를 끝까지 돌려 본다: 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄우고,
// 설정에서 달력을 켰을 때만 가져오는지, 다리가 달력의 일정 목록 읽기 도구만 허락하는지(쓰기 도구, 메일, 다른 연결의 도구는 막는지),
// 받은 일정이 제목과 시작과 끝만 남아 서버에 저장되고 동기화로 내려오는지, 핵심 3가지 제안이 그 일정을 피해 시간대를 정하는지 확인한다.
// 이 맥의 Claude 계정에 연결된 실제 달력을 읽으므로 일정의 내용은 화면에 찍지 않고 건수와 도구 이름만 찍는다. 구독 사용량을 써서 전체 시험에는 넣지 않았다: node 시험/일정가져오기.mjs
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', DATA = join(app, '.data-test-agenda'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const setConnect = (connect, n) => post('/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + n, doc: { holidays: [], budget: null, connect, updatedAt: Date.now() + n } }] });
const busyPort = async u => fetch(u).then(() => true, () => false);
if (await busyPort(URL + '/api/ping') || await busyPort(BR + '/health')) { console.error('시험용 포트(8799, 8791)를 다른 시험이 쓰고 있습니다. 끝난 뒤에 다시 돌려 주세요.'); process.exit(1); }
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:' + BR], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const T = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  // 1. 서버: 기본은 꺼짐이라 가져오지 않는다. 켰어도 다리가 꺼져 있으면 달력 일정 없이 둔다
  let a = await post('/api/agenda', {}); check('기본값에서는 달력 일정을 가져오지 않는다', a.skipped === true && /달력 연결이 꺼져/.test(a.note || ''), a.note);
  let due = await (await fetch(URL + '/api/auto/due?hour=9&dow=1', { headers: H })).json(); check('기본값에서는 아침 자동화에 일정 가져오기가 없다', !(due.jobs || []).some(j => j.name === 'agenda'));
  await setConnect({ calendar: true, mail: true }, 1);
  due = await (await fetch(URL + '/api/auto/due?hour=9&dow=1', { headers: H })).json(); check('달력을 켜면 아침 자동화에 일정 가져오기가 생긴다', (due.jobs || []).some(j => j.name === 'agenda' && j.path === '/api/agenda'), (due.jobs || []).map(j => j.name).join(', '));
  a = await post('/api/agenda', {}); check('다리가 꺼져 있으면 가져오지 못했다고 알리고 저장하지 않는다', a.code === 503 && !a.agenda, String(a.code));
  // 2. 다리: 달력의 일정 목록 읽기 도구만 허락하고 실제로 읽는다
  bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: 'http://127.0.0.1:1', JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(BR + '/health').then(r => r.ok, () => false)) break; }
  const t0 = Date.now(); a = await post('/api/agenda', {});
  const used = a.tools || [], visible = a.visible || [], denied = a.denied || [], short = l => l.map(x => String(x).replace(/^mcp__/, '')).join(', ');
  console.log(`걸린 시간 ${Math.round((Date.now() - t0) / 1000)}초. 응답 ${a.code}. 허락한 도구: ${short(used) || '없음'}. 이름으로 막은 도구 ${a.blocked ?? '?'}개. 실행에서 보인 도구: ${short(visible) || '없음'}. 거절된 호출: ${short(denied) || '없음'}${a.error ? '. 오류: ' + a.error : ''}`);
  check('달력의 일정 목록 읽기 도구만 허락한다', used.length > 0 && used.some(x => /Calendar__list_events$/.test(x)) && used.every(x => /Calendar__(list_events|list_calendars)$/.test(x)), short(used));
  check('메일 도구, 달력에 쓰는 도구, 결 도구는 클로드에게 보이지도 않는다', visible.length > 0 && visible.every(x => used.includes(x)), `보인 도구 ${visible.length}개`);
  check('일정 목록 도구를 실제로 불러 읽는다', (a.called || []).some(x => /Calendar__list_events$/.test(x)) && (a.called || []).every(x => used.includes(x)), `부른 도구: ${short(a.called || []) || '없음'}`);
  const ev = a.agenda?.events || [];
  check('달력을 실제로 읽어 오늘 일정을 받는다', a.code === 200 && Array.isArray(a.agenda?.events) && a.agenda.date === T, a.code === 200 ? `일정 ${ev.length}건, 종일 일정 ${(a.agenda.allDay || []).length}건` : String(a.error || a.code));
  check('일정에는 제목과 시작과 끝만 남는다', ev.every(e => Object.keys(e).sort().join() === 'from,title,to' && e.to > e.from && e.from >= 0 && e.to <= 1440));
  const sync = await post('/api/sync', { since: 0 }), doc = (sync.changes || []).find(c => c.type === 'agenda' && c.id === T)?.doc;
  check('가져온 일정이 날짜별 문서로 저장되어 동기화로 내려온다', !!doc && doc.events.length === ev.length && !(sync.changes || []).some(c => c.type === 'rec'), doc ? `문서 1건, 일정 ${doc.events.length}건` : '문서 없음');
  due = await (await fetch(URL + '/api/auto/due?hour=9&dow=1', { headers: H })).json(); check('오늘 가져온 뒤에는 자동화가 다시 가져오지 않는다', !(due.jobs || []).some(j => j.name === 'agenda'));
  // 3. 핵심 3가지 제안: 시간대까지 정하고, 달력 일정과 겹치지 않는다
  const now = Date.now(), todo = (i, title, props) => ({ type: 'rec', id: 'todo-' + i, updatedAt: now + i, doc: { id: 'todo-' + i, kind: 'todo', title, body: '', props: { imp: true, urg: true, status: '할 일', who: null, date: T, tags: [], ...props }, photos: [], createdAt: now + i, updatedAt: now + i, owner: 'me', space: 'home' } });
  await post('/api/sync', { since: 0, push: [todo(1, '분기 보고서 초안 쓰기', {}), todo(2, '거래처 견적 회신', {}), todo(3, '세금계산서 정리', { urg: false })] });
  const t1 = Date.now(), f = await post('/api/focus', {}), slots = (f.slots || []).filter(Boolean), span = s => { const m = String(s).match(/^(\d\d):(\d\d)~(\d\d):(\d\d)$/); return m ? [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])] : null; }, sp = slots.map(span);
  console.log(`핵심 3가지 제안: 걸린 시간 ${Math.round((Date.now() - t1) / 1000)}초, ${f.made || 0}개, 시간대 ${(f.slots || []).map(s => s || '없음').join(', ')}${f.error ? ', 오류: ' + f.error : ''}`);
  const kst = new Date(Date.now() + 9 * 3600 * 1000), late = kst.getUTCHours() * 60 + kst.getUTCMinutes() > 1080;
  check('클로드의 제안에 시간대가 붙는다(늦은 시각이라 빈 시간이 없으면 비워 둔다)', f.made > 0 && (slots.length > 0 || late) && sp.every(Boolean), `${f.made || 0}개 중 시간대 ${slots.length}개`);
  check('제안한 시간대는 달력 일정과도, 서로도 겹치지 않는다', sp.every((s, i) => s && s[0] % 15 === 0 && !ev.some(e => s[0] < e.to && e.from < s[1]) && !sp.some((o, j) => j !== i && o && s[0] < o[1] && o[0] < s[1])));
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n달력 일정 가져오기 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
