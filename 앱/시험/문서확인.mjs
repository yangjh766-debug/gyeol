// 폴더의 문서 넣기를 이 맥의 실제 폴더로 확인한다. 시험용 서버(8799)와 시험용 다리(8791)를 따로 띄우고, 켜 둔 8787 서버와 8790 다리와 내 기록(.data)은 건드리지 않는다.
// 문서의 이름과 내용은 찍지 않고 건수와 걸린 시간, 클로드 호출 수만 찍는다. 온톨로지 파일은 임시 폴더에 쓰게 하고 크기만 찍은 뒤 지운다.
// 실제 폴더를 읽고, --클로드를 주면 실제 Claude Code를 불러 구독 사용량을 쓰므로 전체 시험에는 넣지 않았다. docs.ts, docfiles.ts, 다리의 폴더 부분, 서버의 /api/docs/…를 고쳤으면 돌린다.
// 쓰는 법: node 시험/문서확인.mjs 폴더 경로 [--클로드 10] [--기록 백업 파일]
//   --클로드 N: 규칙 단계 뒤에 문서 N건쯤만 클로드에게 읽힌다(여덟 건씩 묶어 부른다). 주지 않으면 클로드를 부르지 않는다
//   --기록 파일: 결 앱의 백업 파일(JSON)의 기록을 시험용 서버에만 넣어, 이미 있는 기록(사람, 회사, 프로젝트)과 이어지는 수를 본다. 시험이 끝나면 지운다
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), val = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; }, folder = args[0] && !args[0].startsWith('--') ? args[0] : '';
if (!folder) { console.error('쓰는 법: node 시험/문서확인.mjs 폴더 경로 [--클로드 10] [--기록 백업 파일]'); process.exit(1); }
const want = Math.max(0, Math.round(Number(val('--클로드')) || 0)), backup = val('--기록');
const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', DATA = join(app, '.data-test-docs-real'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
mkdirSync(join(tmpdir(), 'jachwi-docs-real-' + process.pid), { recursive: true }); const TMP = realpathSync(join(tmpdir(), 'jachwi-docs-real-' + process.pid)), ONTO = join(TMP, 'onto');
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const wait = async (url, n = 60) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(url, { headers: H }).then(r => r.ok, () => false)) return true; } return false; };
const all = async () => { const out = []; let since = 0; for (let i = 0; i < 200; i++) { const j = await post('/api/sync', { since }); out.push(...(j.changes || [])); since = j.cursor; if (!j.more) break; } return out; };
const sec = ms => (ms / 1000).toFixed(1) + '초', n = x => Number(x).toLocaleString('ko-KR');

rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:' + BR], { cwd: app, stdio: 'ignore' });
const bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_BRIDGE_PORT: '8791', JACHWI_URL: URL, JACHWI_DAILY: '0', JACHWI_ONTOLOGY_DIR: ONTO } });
let ok = true;
try {
  if (!(await wait(URL + '/api/ping')) || !(await wait(BR + '/health', 20))) throw new Error('시험용 서버나 다리가 뜨지 않았습니다');
  if (backup) { // 백업의 기록과 종류를 시험용 서버에만 넣는다(이름과 내용은 찍지 않는다)
    const j = JSON.parse(readFileSync(resolve(backup), 'utf8')), push = [...(j.kinds || []).map(k => ({ type: 'kind', id: k.id, updatedAt: k.updatedAt || 1, doc: k })), ...(j.recs || []).filter(r => !r.deleted).map(r => ({ type: 'rec', id: r.id, updatedAt: r.updatedAt || 1, doc: r }))];
    for (let i = 0; i < push.length; i += 200) await post('/api/sync', { since: 0, push: push.slice(i, i + 200) });
    console.log(`이미 있는 기록 ${n((j.recs || []).length)}건을 시험용 서버에 넣었습니다`);
  }
  await post('/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now(), doc: { holidays: [], budget: null, connect: { docs: { on: true, folders: [resolve(folder)] } }, auto: { quiz: false, diary: false, review: false, dinner: false, focus: false, backup: false }, updatedAt: Date.now() } }] });
  const c = await fetch(URL + '/api/docs/check', { headers: H }).then(r => r.json());
  console.log('폴더 확인:', (c.folders || []).map(f => f.ok ? `문서 ${n(f.n)}건${f.over ? ' 이상' : ''}` : '읽지 못함: ' + f.error).join(', ') || c.error);
  // 규칙 단계: 끝까지 이어서 훑는다
  const t0 = Date.now(); let rounds = 0, last = null;
  for (; rounds < 100; ) { const j = await post('/api/docs/scan', {}); rounds++; last = j; if (j.code !== 200) throw new Error('훑지 못했습니다: ' + j.error); if (!j.more) break; }
  const scanMs = Date.now() - t0, recs = (await all()).filter(x => x.type === 'rec').map(x => x.doc), files = recs.filter(r => r.kind === 'file' && !r.deleted), ids = new Set(files.map(r => r.id));
  const forms = {}; for (const r of files) forms[r.props.form] = (forms[r.props.form] || 0) + 1;
  const sum = f => files.reduce((s, r) => s + f(r), 0), arr = v => Array.isArray(v) ? v : [];
  console.log(`\n규칙 단계: 요청 ${rounds}번, ${sec(scanMs)}`);
  console.log(`문서 ${n(files.length)}건(${Object.entries(forms).map(([k, v]) => `${k} ${n(v)}`).join(', ')})`);
  console.log(`글자를 읽은 문서 ${n(last.stats.read)}건, 이름만 넣은 문서 ${n(last.stats.nameOnly)}건, 앞부분만 읽은 긴 문서 ${n(files.filter(r => r.props.fsrc?.cut).length)}건`);
  console.log(`문서끼리의 관계 ${n(sum(r => arr(r.props.flinks).filter(x => ids.has(x)).length))}개(관계가 있는 문서 ${n(files.filter(r => arr(r.props.flinks).length).length)}건), 찾았지만 대상이 없는 연결 ${n(sum(r => Math.max(0, arr(r.props.fsrc?.lk).length - arr(r.props.flinks).length)))}개`);
  console.log(`이미 있는 기록과의 관계 ${n(sum(r => arr(r.props.frefs).length))}개(문서 ${n(files.filter(r => arr(r.props.frefs).length).length)}건), 아는 사람 이름이 붙은 문서 ${n(files.filter(r => arr(r.props.people).length).length)}건(이름 ${n(sum(r => arr(r.props.people).length))}개), 머리 속성의 주제가 붙은 문서 ${n(files.filter(r => arr(r.props.tags).length).length)}건`);
  console.log(`본문 발췌의 가장 긴 길이 ${n(Math.max(0, ...files.map(r => [...r.body].length)))}자`);
  const t1 = Date.now(), again = await post('/api/docs/scan', {});
  console.log(`다시 훑기: ${sec(Date.now() - t1)}, 건너뛴 문서 ${n(again.same)}건, 새로 읽은 문서 ${n((again.fresh || 0) + (again.changed || 0))}건`);
  const size = f => existsSync(join(ONTO, f)) ? Math.round(statSync(join(ONTO, f)).size / 1024) + 'KB' : '없음';
  console.log(`온톨로지 파일: graph.json ${size('graph.json')}, 온톨로지 요약.md ${size('온톨로지 요약.md')}${last.exp ? '' : '(내보내지 않음)'}`);
  if (existsSync(join(ONTO, 'graph.json'))) { const g = JSON.parse(readFileSync(join(ONTO, 'graph.json'), 'utf8')), by = {}; for (const x of g.nodes) by[x.type] = (by[x.type] || 0) + 1; const ev = {}; for (const l of g.links) ev[l.evidence] = (ev[l.evidence] || 0) + 1;
    console.log(`  점 ${n(g.nodes.length)}개(${Object.entries(by).map(([k, v]) => `${k} ${n(v)}`).join(', ')}), 선 ${n(g.links.length)}개(${Object.entries(ev).map(([k, v]) => `근거 ${k} ${n(v)}`).join(', ')})`); }
  // 클로드 단계: 정한 건수만
  if (want) {
    const t2 = Date.now(), skip = []; let read = 0, calls = 0, tried = 0; const per = [];
    while (tried < want) { const s = Date.now(), j = await post('/api/docs/read', { skip, first: tried === 0 }); if (j.code !== 200) { console.log('클로드에게 읽히지 못했습니다: ' + j.error); ok = false; break; } if (!j.ids?.length) break; per.push(Date.now() - s); skip.push(...j.ids); tried += j.ids.length; read += j.read; calls += j.calls; if (!j.left) break; }
    const ms = Date.now() - t2, after = (await all()).filter(x => x.type === 'rec').map(x => x.doc).filter(r => r.kind === 'file' && !r.deleted), done = after.filter(r => r.props.fsrc?.st === 2), todo = last.stats.read;
    console.log(`\n클로드 단계: 문서 ${n(tried)}건을 보내 ${n(read)}건을 읽음, 호출 ${n(calls)}번, ${sec(ms)}(호출마다 ${per.map(sec).join(', ')})`);
    console.log(`요약이 붙은 문서 ${n(done.filter(r => r.props.gist).length)}건, 주제 ${n(done.reduce((s, r) => s + arr(r.props.fauto?.tc).length, 0))}개(가짓수 ${n(new Set(done.flatMap(r => arr(r.props.fauto?.tc))).size)}), 사람 ${n(done.reduce((s, r) => s + arr(r.props.fauto?.pc).length, 0))}개, 조직 ${n(done.reduce((s, r) => s + arr(r.props.fauto?.oc).length, 0))}개, 유형이 붙은 문서 ${n(done.filter(r => r.props.type).length)}건`);
    console.log(`다른 기록이 달라지지 않았는지: 파일이 아닌 기록 ${n(recs.filter(r => r.kind !== 'file').length)}건 가운데 달라진 것 ${n((await all()).filter(x => x.type === 'rec' && x.doc.kind !== 'file').filter(x => { const o = recs.find(r => r.id === x.doc.id); return !o || o.updatedAt !== x.doc.updatedAt; }).length)}건`);
    if (calls) { const each = ms / calls, left = Math.max(0, todo - read), need = Math.ceil(left / 8); console.log(`전체를 읽히면: 글자를 읽은 문서 ${n(todo)}건 가운데 남은 ${n(left)}건에 호출 ${n(need)}번쯤, ${Math.round(need * each / 60000)}분쯤(호출 하나에 ${sec(each)})`); }
  }
} catch (e) { console.error(e.message || e); ok = false; }
bridge.kill('SIGTERM'); server.kill('SIGTERM');
await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true }); rmSync(TMP, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
