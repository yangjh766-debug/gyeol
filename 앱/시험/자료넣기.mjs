// 자료 넣기의 서버 쪽을 끝까지 돌려 본다: 시험용 서버(8799)를 따로 띄우고, 다리 자리에 중계(8792)를 둔다.
// 1. 클로드 답을 흉내 낸 중계로: 계획 창구(/api/ingest/plan)가 요약만 보내는지(앞 30줄, 기록 제목은 보내지 않음), 답을 검사하는지(틀린 유형, 없는 칸, 없는 종류, 글에 없는 날짜와 금액),
//    다리가 꺼졌을 때와 답이 모양이 틀렸을 때의 안내, 계획을 받는 동안 기록이 바뀌지 않는지
// 2. 클로드 창구의 create_table과 add_rows: 새 종류와 기록 안의 표, 줄 넣기, 다시 넣으면 건너뛰기, 틀린 속성의 줄은 넣지 않기, 맞추기 순번으로 다른 기기에 전해지는지
// 3. --실제를 붙이면 중계가 시험용 다리(8791)로 넘겨 실제 Claude Code에 지어낸 자료 세 가지(표 파일 둘, 글 하나)를 보내 계획이 돌아오고 검사를 통과하는지 본다.
//    구독 사용량을 쓰므로 전체 시험에는 넣지 않았다: node 시험/자료넣기.mjs [--실제]. 켜 둔 8787 서버와 8790 다리는 건드리지 않는다
import http from 'node:http';
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', DATA = join(app, '.data-test-ingest'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
const REAL = process.argv.includes('--실제'), RELAY = 8792, BR = 'http://127.0.0.1:8791';
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const tool = async (name, args) => { const r = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }); return { err: !!r.result?.isError, text: r.result?.content?.[0]?.text || JSON.stringify(r).slice(0, 200) }; };
const docs = async () => (await post('/api/sync', { since: 0 })).changes;
const snapshot = async () => JSON.stringify((await docs()).filter(c => c.type === 'rec' || c.type === 'kind').map(c => [c.id, c.doc.updatedAt]).sort());

// 중계: 흉내 낸 답(answer)이 있으면 그것을, --실제면 시험용 다리로 넘긴다. 다리가 꺼진 흉내(off)는 연결을 끊는다. 받은 지시문은 prompts에 남긴다
const prompts = []; let answer = null, off = true;
const relay = http.createServer((q, s) => { let body = ''; q.on('data', d => { body += d; }); q.on('end', async () => {
  if (off) return s.destroy();
  try { prompts.push(JSON.parse(body).prompt || ''); } catch { /* 넘김 */ }
  if (q.url === '/json' && answer && !REAL_NOW) { s.writeHead(200, { 'Content-Type': 'application/json' }); return s.end(JSON.stringify(typeof answer === 'function' ? answer() : answer)); }
  try { const r = await fetch(BR + q.url, { method: 'POST', headers: { Authorization: q.headers.authorization || '', 'Content-Type': 'application/json' }, body }); s.writeHead(r.status, { 'Content-Type': 'application/json' }); s.end(Buffer.from(await r.arrayBuffer())); } catch { s.destroy(); }
}); });
let REAL_NOW = false;
await new Promise(r => relay.listen(RELAY, '127.0.0.1', r));

// 지어낸 자료: 책 목록 40줄(앞 30줄만 가야 한다), 회의 메모
const heads = ['Title', 'Author', 'Read on', 'Pages', 'Genre', 'Done', 'Tags'];
const rows = Array.from({ length: 40 }, (_, i) => [`지어낸 책 ${i + 1}`, `지어낸 작가 ${i % 5}`, `2026-${String(1 + (i % 11)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')}`, String(180 + i * 7), ['소설', '에세이', '과학'][i % 3], i % 2 ? 'O' : 'X', i % 3 ? '고양이, 여름' : '바다']);
const col = (i, type, extra = {}) => ({ i, head: heads[i], type, filled: 40, distinct: 40, ex: [...new Set(rows.map(r => r[i]))].slice(0, 8), url: false, avg: 8, many: type === 'tags', sh: { date: type === 'date' ? 1 : 0, num: type === 'number' ? 1 : 0, check: type === 'check' ? 1 : 0 }, ...extra });
const tableSum = (ctx = { at: 'cap' }) => ({ name: '지어낸 책 목록.csv', t: 'table', ctx, heads, rows: rows.slice(0, 30), total: 40, cols: [col(0, 'text'), col(1, 'select', { distinct: 5, options: [...new Set(rows.map(r => r[1]))] }), col(2, 'date'), col(3, 'number'), col(4, 'select', { distinct: 3, options: ['소설', '에세이', '과학'] }), col(5, 'check', { distinct: 2 }), col(6, 'tags')] });
const MEMO = '지어낸 주간 회의 메모\n참석: 서준, 하린\n- 견적서는 12월 3일까지 다시 보내기\n- 점심 회식비 48,000원은 법인카드로 결제\n- 다음 회의는 금요일 오전';
const textSum = { name: '붙여 넣은 글', t: 'text', ctx: { at: 'cap' }, text: MEMO, len: MEMO.length };

rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', `BRIDGE:http://127.0.0.1:${RELAY}`], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const now = Date.now(), rec = (id, kind, title, props = {}) => ({ id, kind, title, body: '', props, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' });
  const host = rec('r-host', 'artifact', '지어낸 낭독 모임', { tables: [] }), secret = rec('r-secret', 'diary', '보내면 안 되는 일기 제목');
  await post('/api/sync', { since: 0, push: [host, secret].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })) });

  /* ---------- 1. 계획 창구(흉내 낸 답) ---------- */
  const o = await post('/api/ingest/plan', { sum: tableSum() });
  check('다리가 꺼져 있으면 클로드에게 묻지 못했다고 알려 준다', o.code === 503 && /꺼져/.test(o.error || ''), o.error);
  off = false;
  check('요약의 모양이 틀리면 거절한다', (await post('/api/ingest/plan', { sum: { t: 'table', heads: [] } })).code === 400);
  check('없는 기록에서 부르면 거절한다', (await post('/api/ingest/plan', { sum: tableSum({ at: 'host', parent: '없는-기록' }) })).code === 404);
  const before = await snapshot();
  answer = { ok: true, json: { 방식: '새 표', 이름: '읽은 책', 제목칸: 'Title', 칸: [{ 원본: 'Author', 이름: '지은이', 유형: '선택' }, { 원본: 'Read on', 이름: '읽은 날', 유형: '날짜' }, { 원본: 'Pages', 이름: '쪽수', 유형: '날짜' }, { 원본: 'Genre', 이름: '분류', 유형: '모양' }, { 원본: 'Nope', 유형: '글자' }, { 원본: 'Tags', 이름: '키워드', 유형: '관계', 관계종류: 'movie' }], 이유: '책 목록이라 새 표로 만듭니다' } };
  prompts.length = 0; const a = await post('/api/ingest/plan', { sum: tableSum() }), pr = prompts[0] || '';
  check('표 계획을 받아 검사한 뒤 돌려준다', a.code === 200 && a.raw?.방식 === '새 표', JSON.stringify(a).slice(0, 120));
  check('맞지 않는 유형, 없는 칸, 기록이 없는 관계는 고친 곳으로 알린다', (a.fixes || []).some(f => /쪽수: 값이 날짜에 맞지 않아/.test(f)) && a.fixes.some(f => /알 수 없는 유형/.test(f)) && a.fixes.some(f => /없는 칸 "Nope"/.test(f)) && a.fixes.some(f => /관계로 연결할 기록을 찾지 못해/.test(f)), (a.fixes || []).join(' / '));
  check('클로드에게는 머리글과 앞 30줄만 보낸다', pr.includes('Title\tAuthor') && pr.includes('지어낸 책 30') && !pr.includes('지어낸 책 31') && pr.includes('전체 40줄'));
  check('기록의 제목과 본문은 보내지 않고 종류와 속성만 보낸다', !pr.includes('보내면 안 되는 일기 제목') && pr.includes('- diary (일기') && !pr.includes('- ask ('));
  check('계획을 받는 동안 기록이 하나도 바뀌지 않는다', (await snapshot()) === before);
  answer = { ok: true, json: '그냥 글' }; const bad = await post('/api/ingest/plan', { sum: tableSum() });
  check('답이 JSON 객체가 아니면 오류로 알린다', bad.code === 502 && /JSON 객체/.test(bad.error || ''), bad.error);
  answer = { ok: false, text: '해석 결과를 받지 못했습니다. 잠시 뒤 다시 해 주세요.' }; const nf = await post('/api/ingest/plan', { sum: tableSum() });
  check('다리가 답을 받지 못하면 그 까닭을 돌려준다', nf.code === 502 && /받지 못했습니다/.test(nf.error || ''), nf.error);
  // 기록 창에서: 그 기록의 제목과 표를 함께 보낸다. 있는 표에 추가하라는 답은 그 기록의 표일 때만 받는다
  answer = { ok: true, json: { 방식: '있는 곳에 추가', 넣을곳: 'book', 이유: '책 종류에 넣습니다' } }; prompts.length = 0;
  const h = await post('/api/ingest/plan', { sum: tableSum({ at: 'host', parent: 'r-host' }) });
  check('기록 창에서 부르면 그 기록을 알려 주고, 그 기록의 표가 아닌 곳은 받지 않는다', h.code === 200 && (prompts[0] || '').includes('"지어낸 낭독 모임"(자료실)') && (h.fixes || []).some(f => /찾지 못해/.test(f)), (h.fixes || []).join(' / '));
  // 빠른 입력: 새 기록 안의 표(기록 종류와 제목). 없는 종류면 기본(자료실)으로 두고 알린다. 지시문에 세 방식이 들어간다
  answer = { ok: true, json: { 방식: '새 기록 안의 표', 기록종류: 'artifact', 기록제목: '지어낸 책 목록', 이름: '읽은 책', 제목칸: 'Title', 이유: '한 묶음의 자료라 자료실 기록 안의 표로 넣습니다' } }; prompts.length = 0;
  const nh = await post('/api/ingest/plan', { sum: tableSum() });
  check('「새 기록 안의 표」 계획을 받는다', nh.code === 200 && nh.raw?.방식 === '새 기록 안의 표' && (nh.fixes || []).length === 0 && (prompts[0] || '').includes('"새 기록 안의 표"'), JSON.stringify(nh).slice(0, 160));
  answer = { ok: true, json: { 방식: '새 기록 안의 표', 기록종류: '없는종류', 기록제목: 'x' } };
  const nh2 = await post('/api/ingest/plan', { sum: tableSum() }); check('기록 종류가 없으면 자료실로 두고 알린다', nh2.code === 200 && (nh2.fixes || []).some(f => /기록 종류 "없는종류"를 찾지 못해 자료실/.test(f)), (nh2.fixes || []).join(' / '));
  // 글: 원문에 없는 날짜와 금액은 버린다
  answer = { ok: true, json: { 방식: '여러 기록으로 나누기', 기록: [{ 종류: 'todo', 제목: '견적서 다시 보내기', 속성: { 기한: '2026-12-03' } }, { 종류: 'money', 제목: '회식비', 속성: { 금액: 48000, 구분: '지출' } }, { 종류: 'money', 제목: '택시비', 속성: { 금액: 12000 } }, { 종류: 'todo', 제목: '다음 회의', 속성: { 기한: '2026-12-05' } }], 이유: '할 일과 지출로 나눕니다' } };
  const t = await post('/api/ingest/plan', { sum: textSum });
  check('글 계획: 원문에 없는 금액과 날짜는 고친 곳으로 알린다', t.code === 200 && (t.fixes || []).some(f => /택시비: 금액\(글에 없는 숫자\)/.test(f)) && (t.fixes || []).some(f => /다음 회의: 기한\(글에 없는 날짜\)/.test(f)) && !(t.fixes || []).some(f => /회식비|견적서/.test(f)), (t.fixes || []).join(' / '));
  answer = null;

  /* ---------- 2. 클로드 창구의 표 만들기와 줄 넣기 ---------- */
  const tools = (await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })).result?.tools || [];
  check('클로드 창구에 create_table과 add_rows가 있다', ['create_table', 'add_rows'].every(n => tools.some(x => x.name === n)));
  const ct = await tool('create_table', { name: '지어낸 와인 목록', columns: [{ name: '산지', type: '선택', options: ['프랑스', '칠레'] }, { name: '가격', type: '숫자' }, { name: '마신 날', type: '날짜' }] });
  const kid = (ct.text.match(/id: (\w+)/) || [])[1];
  check('create_table: 새 종류를 만든다', !ct.err && !!kid, ct.text);
  const wrongType = await tool('create_table', { name: '틀린 표', columns: [{ name: '칸', type: '모양' }] }); check('모르는 유형은 거절한다', wrongType.err, wrongType.text);
  const r1 = await tool('add_rows', { kind: kid, rows: [{ title: '지어낸 레드', props: { 산지: '프랑스', 가격: 32000, '마신 날': '2026-11-02' } }, { title: '지어낸 화이트', props: { 산지: '칠레', 가격: 18000 } }, { title: '틀린 줄', props: { 없는속성: 1 } }] });
  check('add_rows: 줄을 넣고 틀린 속성의 줄은 넣지 않는다', !r1.err && /2줄을 넣었습니다/.test(r1.text) && /넣지 못한 줄 1개/.test(r1.text), r1.text);
  const r2 = await tool('add_rows', { kind: '지어낸 와인 목록', rows: [{ title: '지어낸 레드', props: { 산지: '프랑스', 가격: 32000, '마신 날': '2026-11-02' } }, { title: '지어낸 로제', props: { 가격: 24000 } }] });
  check('다시 넣으면 이미 있는 줄은 건너뛴다', /1줄을 넣었습니다/.test(r2.text) && /이미 있는 줄 1개/.test(r2.text), r2.text);
  const sub = await tool('create_table', { name: '지어낸 낭독 기록', parent: 'r-host', columns: [{ name: '회차', type: '숫자' }, { name: '참가자', type: '태그' }] }), sid = (sub.text.match(/id: (\w+)/) || [])[1];
  const nr = await tool('create_table', { name: '요청 목록', record_title: '지어낸 요청 묶음', columns: [{ name: '요청일', type: '날짜' }, { name: '구분', type: '선택', options: ['일반', '조직'] }] }), nrk = (nr.text.match(/id: (\w+)\. 칸/) || [])[1], nrh = (nr.text.match(/기록\(id: ([\w-]+)\)/) || [])[1];
  const nra = await tool('add_rows', { kind: nrk, parent: nrh, rows: [{ title: '지어낸 요청 하나', props: { 요청일: '2026-11-26', 구분: '일반' } }] });
  const both = await tool('create_table', { name: 'x', parent: 'r-host', record_title: 'y', columns: [{ name: '칸', type: '글자' }] });
  check('create_table: record_title을 주면 자료실에 새 기록을 만들고 그 안에 표를 둔다', !nr.err && !!nrk && !!nrh && /자료실에 "지어낸 요청 묶음" 기록/.test(nr.text) && !nra.err && /1줄을 넣었습니다/.test(nra.text) && both.err, nr.text + ' / ' + nra.text);
  const noParent = await tool('add_rows', { kind: sid, rows: [{ title: '1회' }] });
  const sr = await tool('add_rows', { kind: sid, parent: 'r-host', rows: [{ title: '지어낸 산문', props: { 회차: 1, 참가자: ['하린'] } }, { title: '지어낸 시', props: { 회차: 2, 참가자: '서준, 도윤' } }] });
  check('기록 안의 표: parent가 없으면 거절하고, 있으면 그 기록의 표에 넣는다', noParent.err && !sr.err && /"지어낸 낭독 모임" 기록의 지어낸 낭독 기록 표에 2줄/.test(sr.text), sr.text);
  { const d0 = (await docs()).filter(c => c.type === 'rec').map(c => c.doc), h = d0.find(r => r.id === nrh);
    check('새 기록은 자료실 기록이고 표 목록에 그 표가 있으며 클로드가 만든 표시가 있다', h?.kind === 'artifact' && h.props.tables?.includes(nrk) && h.owner === 'claude' && !!h.cAt && d0.some(r => r.kind === nrk && r.props.parent === nrh), JSON.stringify(h?.props).slice(0, 120)); }
  const all = await docs(), kinds = all.filter(c => c.type === 'kind').map(c => c.doc), recs = all.filter(c => c.type === 'rec').map(c => c.doc);
  const k = kinds.find(x => x.id === kid), sk = kinds.find(x => x.id === sid), hostNow = recs.find(r => r.id === 'r-host'), wines = recs.filter(r => r.kind === kid), lines = recs.filter(r => r.kind === sid);
  check('맞추기로 다른 기기에 전해진다: 종류, 표, 줄, 부모의 표 목록', k?.name === '지어낸 와인 목록' && k.group === '내 종류' && k.props.find(p => p.name === '마신 날')?.key === 'date' && sk?.sub === true && hostNow?.props.tables?.includes(sid) && wines.length === 3 && lines.length === 2 && lines.every(r => r.props.parent === 'r-host' && r.owner === 'claude' && r.cAt) && JSON.stringify(lines.find(r => r.title === '지어낸 시')?.props[sk.props.find(p => p.name === '참가자').key]) === '["서준","도윤"]',
    JSON.stringify({ k: k?.props, sub: sk?.sub, tables: hostNow?.props.tables, wines: wines.length, lines: lines.length }).slice(0, 300));

  /* ---------- 3. 실제 클로드(--실제) ---------- */
  if (REAL) {
    REAL_NOW = true; const real0 = await snapshot();
    bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...process.env, JACHWI_URL: URL, JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
    for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(BR + '/health').then(r => r.ok, () => false)) break; }
    const show = (label, r, ms) => { console.log(`\n  [${label}] ${Math.round(ms / 1000)}초, 응답 ${r.code}`); console.log('  클로드의 계획: ' + JSON.stringify(r.raw ?? r.error)); console.log('  검사에서 고친 곳: ' + JSON.stringify(r.fixes || [])); };
    // (가) 영어 머리글의 책 목록(새 종류로)
    let t0 = Date.now(), x = await post('/api/ingest/plan', { sum: tableSum() }); show('표 파일: 지어낸 책 목록', x, Date.now() - t0);
    check('실제 클로드: 표 계획이 오고 검사를 통과한다', x.code === 200 && ['새 표', '있는 곳에 추가'].includes(x.raw?.방식) && Array.isArray(x.raw?.칸) && x.raw.칸.length >= 4, x.error);
    check('실제 클로드: 영어 머리글을 한국어 이름으로 다듬는다', (x.raw?.칸 || []).filter(c => /[가-힣]/.test(c.이름 || '')).length >= 4);
    // (나) 카드 지출처럼 보이는 표(있는 가계부에 추가를 고르는지 본다)
    const mh = ['이용일', '가맹점', '이용금액', '분류'], mr = [['2026-11-03', '지어낸 김밥집', '8,500', '식비'], ['2026-11-04', '지어낸 버스', '1,500', '교통'], ['2026-11-05', '지어낸 서점', '16,000', '문화'], ['2026-11-06', '지어낸 카페', '5,800', '카페']];
    const ms = { name: '지어낸 11월 지출.csv', t: 'table', ctx: { at: 'cap' }, heads: mh, rows: mr, total: 4, cols: [{ i: 0, head: '이용일', type: 'date', filled: 4, distinct: 4, ex: mr.map(r => r[0]), url: false, avg: 10, many: false, sh: { date: 1, num: 0, check: 0 } }, { i: 1, head: '가맹점', type: 'text', filled: 4, distinct: 4, ex: mr.map(r => r[1]), url: false, avg: 6, many: false, sh: { date: 0, num: 0, check: 0 } }, { i: 2, head: '이용금액', type: 'number', filled: 4, distinct: 4, ex: mr.map(r => r[2]), url: false, avg: 5, many: false, sh: { date: 0, num: 1, check: 0 } }, { i: 3, head: '분류', type: 'select', options: ['식비', '교통', '문화', '카페'], filled: 4, distinct: 4, ex: mr.map(r => r[3]), url: false, avg: 2, many: false, sh: { date: 0, num: 0, check: 0 } }] };
    t0 = Date.now(); x = await post('/api/ingest/plan', { sum: ms }); show('표 파일: 지어낸 11월 지출', x, Date.now() - t0);
    check('실제 클로드: 지출 표 계획이 오고 검사를 통과한다', x.code === 200 && !!x.raw?.방식, x.error);
    // (나2) 지어낸 요청 목록(새 기록 안의 표를 고르는지, 제목 칸으로 요청 내용을 고르는지)
    const rh = ['No.', '상태', '인덱스', '요청일', '구분', '구분2', '담당', '요청 내용'], rr = Array.from({ length: 12 }, (_, i) => [String(i + 1), i % 4 ? '진행 중' : '완료', i % 3 === 0 ? '' : String(1 + (i % 2)), `2026-11-${String(14 + i).padStart(2, '0')}`, ['일반', '주식등', '조직', '재무'][i % 4], i % 5 === 0 ? '히스토리' : '', ['가람', '누리', '다온'][i % 3], `지어낸 요청 ${i + 1}: 자료 ${['목록', '대장', '현황표'][i % 3]}를 보내 주세요`]);
    const rc = (i, type, extra = {}) => { const v = rr.map(r => r[i]).filter(Boolean); return { i, head: rh[i], type, filled: v.length, distinct: new Set(v).size, ex: [...new Set(v)].slice(0, 8), url: false, avg: Math.round(v.reduce((s, x) => s + x.length, 0) / (v.length || 1)), many: false, cover: v.length / rr.length, sh: { date: type === 'date' ? 1 : 0, num: type === 'number' ? 1 : 0, check: 0 }, ...extra }; };
    const rs = { name: '지어낸 요청 목록.xlsx', t: 'table', ctx: { at: 'cap' }, heads: rh, rows: rr, total: 12, cols: [rc(0, 'number'), rc(1, 'select', { options: ['진행 중', '완료'] }), rc(2, 'select', { options: ['1', '2'] }), rc(3, 'date'), rc(4, 'select', { options: ['일반', '주식등', '조직', '재무'] }), rc(5, 'text'), rc(6, 'select', { options: ['가람', '누리', '다온'] }), rc(7, 'text')] };
    t0 = Date.now(); x = await post('/api/ingest/plan', { sum: rs }); show('표 파일: 지어낸 요청 목록', x, Date.now() - t0);
    check('실제 클로드: 요청 목록 계획이 오고 검사를 통과한다', x.code === 200 && !!x.raw?.방식, x.error);
    console.log(`  방식 ${x.raw?.방식}, 기록종류 ${x.raw?.기록종류 || '없음'}, 기록제목 ${x.raw?.기록제목 || '없음'}, 제목칸 ${x.raw?.제목칸}`);
    // (다) 회의 메모 글(여러 기록으로 나누기)
    t0 = Date.now(); x = await post('/api/ingest/plan', { sum: textSum }); show('글: 지어낸 회의 메모', x, Date.now() - t0);
    check('실제 클로드: 글 계획이 오고 검사를 통과한다', x.code === 200 && ['기록 하나로', '여러 기록으로 나누기'].includes(x.raw?.방식) && Array.isArray(x.raw?.기록), x.error);
    check('실제 클로드의 계획을 받는 동안에도 기록이 바뀌지 않는다', (await snapshot()) === real0);
  }
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM'); relay.close(); await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n자료 넣기 서버 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
