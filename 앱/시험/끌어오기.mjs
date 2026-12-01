// 끌어오기(카드 승인 문자와 메모 앱의 지정 폴더)를 시험용 서버(8799)와 시험용 다리(8791)로 끝까지 돌려 본다.
// 이 맥의 실제 문자 보관함과 메모 보관함은 읽지 않는다. 임시 폴더에 같은 모양의 보관함 두 개(chat.db, NoteStore.sqlite)를 지어낸 문자와 메모로 만들어 다리가 그것을 읽게 한다(JACHWI_MESSAGES_DB, JACHWI_NOTES_DB).
// 서버의 BRIDGE는 이 시험이 띄운 중계(8792)로 둔다. 중계는 받은 주소를 적어 두고 시험용 다리로 넘긴다(끌어오기가 클로드를 부르는 길 /run, /json을 타지 않는지 보려고).
// 다리의 PATH 앞에는 흉내 낸 claude 명령을 두어, 불리면 표시 파일을 남기게 한다(끌어오기는 클로드를 부르지 않아야 한다).
// 보는 것: 기본 꺼짐, 설정의 번호와 폴더만 읽는지, 주입을 노린 값의 거절, 같은 문자와 메모를 두 번 넣지 않는지, 취소 처리, 예산 제외 표시, 고쳐진 메모, 자동화의 일, 다리가 꺼졌을 때와 권한이 없을 때의 안내, 출처 검사.
// 구독 사용량을 쓰지 않고 실제 보관함을 건드리지 않아 전체 시험의 끝에 넣었다. 켜 둔 8787 서버와 8790 다리는 건드리지 않는다: node 시험/끌어오기.mjs
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', BR = 'http://127.0.0.1:8791', RELAY = 8792, DATA = join(app, '.data-test-pull'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
const TMP = join(tmpdir(), 'jachwi-pull-' + process.pid), MSG = join(TMP, 'chat.db'), NOTES = join(TMP, 'NoteStore.sqlite'), FAKE = join(TMP, 'bin'), CALLED = join(TMP, 'claude-called'), LOCK = join(TMP, 'locked');
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const post = async (base, path, body, headers = {}) => { const r = await fetch(base + path, { method: 'POST', headers: { ...H, ...headers }, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const get = async (base, path) => { const r = await fetch(base + path, { headers: H }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
const sync = () => post(URL, '/api/sync', { since: 0 }).then(r => r.changes || []);
const recs = async () => (await sync()).filter(c => c.type === 'rec').map(c => c.doc);
let sn = 0; const settings = connect => post(URL, '/api/sync', { since: 0, push: [{ type: 'settings', id: 'settings', updatedAt: Date.now() + ++sn, doc: { holidays: [], budget: null, connect, updatedAt: Date.now() + sn } }] });
const wait = async (url, n = 40) => { for (let i = 0; i < n; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch(url, { headers: H }).then(r => r.ok, () => false)) return true; } return false; };
const sql = (file, text) => execFileSync('/usr/bin/sqlite3', [file], { input: text });
const hex = b => Buffer.from(b).toString('hex'), q = s => `'${String(s).replace(/'/g, "''")}'`;
const kst = (d = 0) => new Date(Date.now() + 9 * 3600000 - d * 86400000).toISOString().slice(0, 10), T = kst(), md = `${T.slice(5, 7)}/${T.slice(8)}`;
const MAC = 978307200;

/* ---------- 지어낸 문자 보관함 ----------
   실제 보관함과 같은 칸(handle.id, message.guid, text, attributedBody, handle_id, date, is_from_me)만 만든다. 번호, 카드 이름, 가맹점, 금액, 이름은 모두 지어낸 것이다 */
const CARD = '+8215550100', CORP = '+8215550199', FRIEND = '+821055500123';
// 문자 앱의 본문 덩어리(typedstream)를 흉내 낸다: 클래스 이름 NSMutableString, NSString 뒤에 '+' 표시와 길이와 UTF-8 글자
const blob = text => { const u = Buffer.from(text, 'utf8'), len = u.length < 0x80 ? [u.length] : [0x81, u.length & 255, u.length >> 8];
  return Buffer.concat([Buffer.from([0x04, 0x0b]), Buffer.from('streamtyped'), Buffer.from([0x81, 0xe8, 0x03, 0x84, 0x01, 0x40, 0x84, 0x84, 0x84, 0x19]), Buffer.from('NSMutableAttributedString'), Buffer.from([0x00, 0x84, 0x84, 0x12]), Buffer.from('NSAttributedString'), Buffer.from([0x00, 0x84, 0x84, 0x08]), Buffer.from('NSObject'), Buffer.from([0x00, 0x85, 0x92, 0x84, 0x84, 0x84, 0x0f]), Buffer.from('NSMutableString'), Buffer.from([0x01, 0x84, 0x84, 0x08]), Buffer.from('NSString'), Buffer.from([0x01, 0x95, 0x84, 0x01, 0x2b, ...len]), u, Buffer.from([0x86, 0x84, 0x02, 0x69, 0x49, 0x01, 0x0c])]); };
let mid = 0;
// at: 오늘(한국 시간)의 시:분. body가 참이면 글자 칸을 비우고 본문 덩어리에만 넣는다(실제 보관함에 그런 문자가 많다)
const msg = (handle, hm, text, o = {}) => { const at = Date.parse(`${o.day || T}T${hm}:00+09:00`), ns = `${Math.floor(at / 1000) - MAC}000000000`; mid++;
  return `INSERT INTO message (guid, text, attributedBody, handle_id, date, is_from_me) VALUES ('TEST-${String(mid).padStart(4, '0')}-0000-4000-8000-00000000', ${o.body ? 'NULL' : q(text)}, X'${hex(blob(text))}', ${handle}, ${ns}, ${o.mine ? 1 : 0});`; };
const pay = (hm, won, shop, o = {}) => msg(1, hm, `[Web발신]\n가나카드(1234)${o.kind || '승인'} 김*수 ${won}원(${o.plan || '일시불'})${o.md || md} ${hm} ${shop} 누적1,204,500원`, o);
const corp = (hm, won, shop, o = {}) => msg(2, hm, `[Web발신]\n다라1*2*승인 김*수 ${won}원 일시불 ${md} ${hm} ${shop} 누적233,800원`, o);
function makeMessages() {
  sql(MSG, ['CREATE TABLE handle (ROWID INTEGER PRIMARY KEY, id TEXT, service TEXT);', 'CREATE TABLE message (ROWID INTEGER PRIMARY KEY AUTOINCREMENT, guid TEXT, text TEXT, attributedBody BLOB, handle_id INTEGER, date INTEGER, is_from_me INTEGER DEFAULT 0);',
    `INSERT INTO handle VALUES (1, '${CARD}', 'SMS'), (2, '${CORP}', 'SMS'), (3, '${FRIEND}', 'SMS');`,
    pay('00:10', '7,700', '어제야식', { day: kst(1), md: `${kst(1).slice(5, 7)}/${kst(1).slice(8)}` }), // 켠 날보다 앞선 문자
    pay('08:40', '4,500', '모퉁이커피'), pay('09:10', '12,300', '동네빵집', { body: true }), pay('09:30', '9,900', '구름문구', { body: true }), pay('09:40', '9,900', '구름문구', { kind: '취소' }),
    pay('10:20', '38,000', '한강서점', { plan: '03개월', body: true }), pay('10:40', '6,000', '골목분식'),
    msg(1, '11:00', `[Web발신]\n가나(1234)해외승인 김*수 12.50 달러      (US)${md} 11:00 SAMPLE SHOP* 누적1,204,500원`, { body: true }),
    msg(1, '11:05', '[Web발신]\n(광고)[가나카드] 12월 무이자 할부 안내. 5만원 이상 승인 건 대상입니다.'), msg(1, '11:06', '[Web발신]\n가나카드(1234)승인거절 김*수 99,000원 한도초과'),
    corp('11:30', '27,000', '을지면옥', { body: true }), corp('11:40', '6,800', '역앞택시'), corp('11:50', '3,000', '역앞편의점'), corp('11:55', '2,000', '역앞빵집'), corp('11:58', '1,500', '역앞문구'),
    msg(3, '12:00', '이번 달 회비 30,000원 승인 부탁해. 이건 친구가 보낸 문자', { body: true }), msg(1, '12:10', '내가 보낸 문자 12,000원 승인', { mine: true }),
  ].join('\n'));
}

/* ---------- 지어낸 메모 보관함 ----------
   실제 보관함과 같은 칸만 만든다. 본문은 gzip으로 압축한 protobuf(바깥 2번 칸 안의 3번 칸 안의 2번 칸이 글자)다 */
const vint = n => { const o = []; while (n > 127) { o.push((n & 127) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
const len = (no, body) => [no * 8 + 2, ...vint(body.length), ...body];
const zdata = text => gzipSync(Buffer.from([0x08, 0x00, ...len(2, [0x08, 0x00, 0x10, 0x00, ...len(3, [...len(2, [...Buffer.from(text, 'utf8')]), ...len(5, [0x08, 0x05])])])]));
const NID = n => `AAAA${String(n).padStart(4, '0')}-0000-4000-8000-000000000000`, macNow = (agoMin = 60) => Math.floor(Date.now() / 1000) - MAC - agoMin * 60;
const noteSql = (pk, folder, text, o = {}) => [`INSERT INTO ZICNOTEDATA (Z_PK, ZNOTE, ZDATA) VALUES (${pk}, ${pk}, X'${hex(zdata(text))}');`,
  `INSERT INTO ZICCLOUDSYNCINGOBJECT (Z_PK, ZTITLE1, ZSNIPPET, ZFOLDER, ZNOTEDATA, ZMARKEDFORDELETION, ZISPASSWORDPROTECTED, ZIDENTIFIER, ZMODIFICATIONDATE1, ZCREATIONDATE3) VALUES (${pk}, ${q(text.split('\n')[0])}, ${q(text.slice(0, 20))}, ${folder}, ${pk}, ${o.gone ? 1 : 0}, ${o.locked ? 1 : 0}, '${NID(pk)}', ${macNow(o.ago)}, ${macNow((o.ago ?? 60) + 5)});`].join('\n');
function makeNotes() {
  sql(NOTES, ['CREATE TABLE ZICCLOUDSYNCINGOBJECT (Z_PK INTEGER PRIMARY KEY, Z_ENT INTEGER, ZTITLE1 VARCHAR, ZTITLE2 VARCHAR, ZSNIPPET VARCHAR, ZFOLDER INTEGER, ZNOTEDATA INTEGER, ZFOLDERTYPE INTEGER, ZMARKEDFORDELETION INTEGER, ZISPASSWORDPROTECTED INTEGER, ZIDENTIFIER VARCHAR, ZMODIFICATIONDATE1 TIMESTAMP, ZCREATIONDATE1 TIMESTAMP, ZCREATIONDATE3 TIMESTAMP);',
    'CREATE TABLE ZICNOTEDATA (Z_PK INTEGER PRIMARY KEY, ZNOTE INTEGER, ZDATA BLOB);',
    "INSERT INTO ZICCLOUDSYNCINGOBJECT (Z_PK, ZTITLE2, ZFOLDERTYPE, ZMARKEDFORDELETION) VALUES (1, '결', 0, 0), (2, '다른 폴더', 0, 0), (3, '최근 삭제된 항목', 1, 0), (4, '지운 폴더', 0, 1);",
    noteSql(11, 1, '치약이랑 건전지 사기'), noteSql(12, 1, '점심 김밥 4,500원\n할 일: 세탁소 들르기\n메모: 발표 첫 장은 질문으로 시작'), noteSql(13, 1, '주말 나들이 생각\n수목원은 오전에 가야 한적하다\n도시락은 전날 준비'),
    noteSql(14, 1, '잠근메모표시 이 메모는 잠겨 있다', { locked: true }), noteSql(15, 1, '지운메모표시 이 메모는 지웠다', { gone: true }), noteSql(16, 1, '할 일: 방금 적은 것', { ago: 1 }),
    noteSql(21, 2, '다른폴더표시 이 폴더의 메모는 읽지 않는다\n둘째 줄'), noteSql(31, 3, '휴지통표시 최근 삭제된 메모'), noteSql(41, 4, '지운폴더표시 지운 폴더의 메모'),
  ].join('\n'));
}
const HIDE = ['잠근메모표시', '지운메모표시', '다른폴더표시', '휴지통표시', '지운폴더표시', '친구가 보낸 문자', '내가 보낸 문자', '어제야식'];

// 중계: 서버가 다리에 보낸 주소를 적고 시험용 다리로 넘긴다. off면 연결을 끊는다(다리가 꺼진 흉내)
const paths = []; let off = true;
const relay = http.createServer((qq, s) => { let body = ''; qq.on('data', d => { body += d; }); qq.on('end', async () => {
  if (off) return s.destroy(); paths.push(qq.url);
  try { const r = await fetch(BR + qq.url, { method: qq.method, headers: { Authorization: qq.headers.authorization || '', 'Content-Type': 'application/json' }, body: qq.method === 'POST' ? body : undefined }); s.writeHead(r.status, { 'Content-Type': r.headers.get('content-type') || 'application/json' }); s.end(Buffer.from(await r.arrayBuffer())); }
  catch { s.destroy(); } }); });
await new Promise(r => relay.listen(RELAY, '127.0.0.1', r));

rmSync(TMP, { recursive: true, force: true }); mkdirSync(FAKE, { recursive: true }); makeMessages(); makeNotes();
writeFileSync(join(FAKE, 'claude'), `#!/bin/sh\ntouch "${CALLED}"\necho '{"result":"시험"}'\n`); chmodSync(join(FAKE, 'claude'), 0o755);
for (let i = 0; i < 20 && await fetch(URL + '/api/ping', { headers: H }).then(() => true, () => false); i++) await new Promise(r => setTimeout(r, 500)); // 8799를 앞의 시험이 아직 쓰고 있으면 기다린다
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', `BRIDGE:http://127.0.0.1:${RELAY}`], { cwd: app, stdio: 'ignore' });
const env = { ...process.env, PATH: FAKE + ':' + process.env.PATH, JACHWI_BRIDGE_PORT: '8791', JACHWI_URL: URL, JACHWI_DAILY: '0', JACHWI_MESSAGES_DB: MSG, JACHWI_NOTES_DB: NOTES };
let bridge, locked;
try {
  if (!(await wait(URL + '/api/ping', 80))) throw new Error('시험용 서버가 뜨지 않았습니다');
  const SMS_ON = { on: true, onDay: T, senders: [{ num: '1555-0100', name: '가나카드', budget: true }, { num: CORP, name: '다라카드', budget: false }] };

  console.log('1. 기본은 꺼짐');
  let r = await post(URL, '/api/pull/sms', {}); check('기본값(꺼짐)에서는 카드 문자를 가져오지 않는다', r.code === 403 && r.off === true);
  r = await post(URL, '/api/pull/notes', {}); check('기본값(꺼짐)에서는 메모를 가져오지 않는다', r.code === 403 && r.off === true);
  check('꺼져 있으면 번호 찾기와 폴더 목록도 주지 않는다', (await get(URL, '/api/pull/senders')).code === 403 && (await get(URL, '/api/pull/folders')).code === 403);
  let due = await get(URL, '/api/auto/due?hour=3&dow=1'); check('꺼져 있으면 자동화의 일에 없다', !(due.jobs || []).some(j => String(j.path).startsWith('/api/pull/')));
  check('아무것도 다리로 넘기지 않았다', paths.length === 0);
  r = await post(URL, '/api/pull/sms', {}, { Origin: 'https://example.com' }); check('다른 사이트가 보낸 요청은 출처 검사에서 거절한다', r.code === 403 && !r.off, String(r.error || '').slice(0, 30));

  console.log('2. 켰을 때의 안내');
  await settings({ sms: { on: true, onDay: T } }); r = await post(URL, '/api/pull/sms', {}); check('번호가 없으면 번호를 추가하라고 알린다', r.code === 400 && r.none === true);
  due = await get(URL, '/api/auto/due?hour=3&dow=1'); check('번호가 없으면 자동화의 일에 없다', !(due.jobs || []).some(j => j.path === '/api/pull/sms'));
  await settings({ sms: SMS_ON }); r = await post(URL, '/api/pull/sms', {}); check('다리가 꺼져 있으면 그렇게 알린다', r.code === 503 && r.down === true, String(r.error || '').slice(0, 30));
  off = false; bridge = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env });
  if (!(await wait(BR + '/health'))) throw new Error('시험용 다리가 뜨지 않았습니다');

  console.log('3. 다리: 비밀번호, 출처, 주입을 노린 값');
  check('다리는 비밀번호가 없으면 받지 않는다', (await fetch(BR + '/sms/list', { method: 'POST', body: '{}' })).status === 401 && (await fetch(BR + '/notes/list', { method: 'POST', body: '{}' })).status === 401);
  check('다리는 브라우저가 보낸 요청(출처가 붙은 것)을 받지 않는다', (await post(BR, '/sms/list', { nums: [CARD], from: 0 }, { Origin: 'http://127.0.0.1:8799' })).code === 403);
  let b = await post(BR, '/sms/list', { nums: ["1555' OR '1'='1", 'x'], from: 0 }); check('주입을 노린 번호는 거절한다', b.ok === false && !b.list);
  b = await post(BR, '/sms/list', { nums: [CARD], from: "0; DROP TABLE message" }); check('틀린 시각은 거절한다', b.ok === false);
  b = await post(BR, '/sms/list', { nums: ['+8215559999'], from: 0 }); check('보관함에 없는 번호는 빈 목록이다', b.ok === true && b.list.length === 0);
  b = await post(BR, '/sms/list', { nums: [CARD], from: 0 }); check('넘긴 번호의 문자만 돌려준다', b.ok === true && b.list.length === 10 && b.list.every(m => m.num === CARD) && !JSON.stringify(b).includes('친구가 보낸') && !JSON.stringify(b).includes('내가 보낸'), `${b.list?.length}건`);
  check('글자 칸이 빈 문자는 본문 덩어리에서 글자를 꺼낸다', b.list.some(m => m.text.includes('동네빵집')) && b.blank === 0);
  b = await post(BR, '/notes/list', { folder: "결' OR '1'='1" }); check('주입을 노린 폴더 이름은 없는 폴더다', b.ok === true && b.none === true && b.list.length === 0);
  b = await post(BR, '/notes/list', { folder: '다른 폴더\n결' }); check('줄바꿈이 든 폴더 이름은 거절한다', b.ok === false);
  b = await post(BR, '/notes/list', { folder: '최근 삭제된 항목' }); check('최근 삭제된 항목 폴더는 읽지 않는다', b.ok === true && b.none === true);
  b = await post(BR, '/notes/list', { folder: '지운 폴더' }); check('지운 폴더는 읽지 않는다', b.ok === true && b.none === true);
  b = await post(BR, '/notes/list', { folder: '결' }); check('지정한 폴더의 메모만 돌려준다(잠긴 메모와 지운 메모는 뺀다)', b.ok === true && b.list.length === 4 && !HIDE.some(w => JSON.stringify(b).includes(w)), `${b.list?.length}건`);
  check('메모의 본문을 압축을 풀어 꺼낸다', b.list.some(n => n.text === '주말 나들이 생각\n수목원은 오전에 가야 한적하다\n도시락은 전날 준비') && b.skipped === 0);
  b = await post(BR, '/notes/folders', {}); check('폴더 목록은 이름과 메모 수만 준다', b.ok === true && b.folders.length === 2 && b.folders.every(f => Object.keys(f).sort().join() === 'count,name') && b.folders.find(f => f.name === '결')?.count === 4 && !HIDE.some(w => JSON.stringify(b).includes(w)), JSON.stringify(b.folders?.map(f => f.count)));

  console.log('4. 카드 문자 가져오기');
  r = await get(URL, '/api/pull/senders'); check('카드사로 보이는 번호를 건수와 함께 찾는다(친구의 번호는 나오지 않는다)', r.code === 200 && r.list.length === 2 && r.list[0].num === CARD && r.list.every(x => x.count >= 5) && !r.list.some(x => x.num === FRIEND), JSON.stringify(r.list?.map(x => x.count)));
  // 카드 내역 파일로 이미 들어온 것처럼 같은 날짜, 같은 금액, 이름이 더 긴 지출을 하나 넣어 둔다
  const now = Date.now(); await post(URL, '/api/sync', { since: 0, push: [{ type: 'rec', id: 'have-1', updatedAt: now, doc: { id: 'have-1', kind: 'money', title: '골목분식 본점', body: '', props: { amount: 6000, flow: '지출', cat: '식비', pay: '카드', date: T, tags: [], imp: 'c1' }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' } }] });
  r = await post(URL, '/api/pull/sms', {});
  check('승인 문자를 지출로 넣는다', r.code === 200 && r.added === 8, `추가 ${r.added}건, ${r.text}`);
  check('결과를 건수로 알린다: 함께 온 승인과 취소, 이미 있는 지출, 해외 통화', r.pairs === 1 && r.same === 1 && r.foreign === 1 && r.failed === 0 && r.canceled === 0, JSON.stringify({ pairs: r.pairs, same: r.same, foreign: r.foreign, other: r.other }));
  let all = await recs(), money = all.filter(x => x.kind === 'money' && !x.deleted), bySms = money.filter(x => x.props.sms);
  check('만든 지출은 사용자 기록이고 문자의 열쇠를 단다', bySms.length === 8 && bySms.every(x => x.owner === 'me' && !x.cAt && typeof x.props.sms === 'string' && x.props.flow === '지출' && x.props.pay === '카드' && x.props.date === T));
  const of = t => bySms.find(x => x.title === t);
  check('금액, 가맹점, 할부를 읽는다', of('동네빵집')?.props.amount === 12300 && of('한강서점')?.props.amount === 38000 && /3개월/.test(of('한강서점')?.body || '') && of('모퉁이커피')?.props.cat === '카페');
  check('예산에 넣지 않는 번호의 지출에 표시를 단다', bySms.filter(x => x.props.nob === true).length === 5 && of('을지면옥')?.props.nob === true && of('동네빵집')?.props.nob === undefined);
  check('켠 날보다 앞선 문자, 광고, 거절, 해외 통화, 다른 번호의 문자는 넣지 않는다', !money.some(x => HIDE.some(w => (x.title + x.body).includes(w)) || /SAMPLE|광고|거절/.test(x.title)) && !of('구름문구') && !of('골목분식'));
  r = await post(URL, '/api/pull/sms', {}); all = await recs();
  check('다시 가져와도 같은 문자를 두 번 넣지 않는다', r.added === 0 && all.filter(x => x.kind === 'money' && !x.deleted && x.props.sms).length === 8, r.text);
  let st = (await sync()).find(c => c.type === 'pull' && c.id === 'sms')?.doc;
  check('마지막으로 가져온 때와 건수를 적어 기기에 전한다(문자의 내용은 없다)', !!st && st.ok === true && st.last?.n === 8 && st.total === 8 && !/동네빵집|모퉁이|김\*수|12,300/.test(JSON.stringify(st)), st?.text);
  // 취소 문자가 나중에 오면 그 문자로 만든 지출을 지운다. 사용자가 제목을 고쳤어도 찾는다
  const bread = of('동네빵집'); await post(URL, '/api/sync', { since: 0, push: [{ type: 'rec', id: bread.id, updatedAt: Date.now() + 5, doc: { ...bread, title: '빵집(이름 고침)', updatedAt: Date.now() + 5 } }] });
  sql(MSG, [pay('13:00', '12,300', '동네빵집', { kind: '취소', body: true }), pay('13:05', '55,000', '없는가게', { kind: '취소' })].join('\n'));
  r = await post(URL, '/api/pull/sms', {}); all = await recs(); const gone = all.find(x => x.id === bread.id);
  check('취소 문자는 그 문자로 만든 지출을 지운다(지운 표시를 남긴다)', r.canceled === 1 && gone?.deleted === true && typeof gone.props.smsX === 'string' && r.added === 0, r.text);
  check('원래 지출을 찾지 못한 취소는 아무것도 만들지 않는다', r.missed === 1 && !all.some(x => x.title === '없는가게'));
  r = await post(URL, '/api/pull/sms', {}); check('처리한 취소 문자를 다시 처리하지 않는다', r.canceled === 0 && r.added === 0 && (await recs()).filter(x => x.kind === 'money' && !x.deleted && x.props.sms).length === 7);
  // 지운 지출의 문자를 다시 넣지 않는다
  const cafe = of('모퉁이커피'); await post(URL, '/api/sync', { since: 0, push: [{ type: 'rec', id: cafe.id, updatedAt: Date.now() + 9, doc: { ...cafe, deleted: true, updatedAt: Date.now() + 9 } }] });
  r = await post(URL, '/api/pull/sms', {}); check('사용자가 지운 지출의 문자를 다시 넣지 않는다', r.added === 0);
  // 동시에 두 번 눌러도 한 번만
  sql(MSG, pay('13:30', '2,500', '두번누름'));
  const [x1, x2] = await Promise.all([post(URL, '/api/pull/sms', {}), post(URL, '/api/pull/sms', {})]);
  check('동시에 두 번 눌러도 한 번만 넣는다', (await recs()).filter(x => x.title === '두번누름' && !x.deleted).length === 1, `${x1.code}, ${x2.code}`);

  console.log('5. 메모 앱에서 가져오기');
  await settings({ sms: SMS_ON, notes: { on: true } });
  r = await get(URL, '/api/pull/folders'); check('폴더 이름의 기본값은 결이고, 그 폴더가 있는지 알려 준다', r.code === 200 && r.folder === '결' && r.has === true && r.count === 4 && r.folders.length === 2, JSON.stringify(r.folders?.map(f => f.count)));
  due = await get(URL, '/api/auto/due?hour=3&dow=1'); const jobs = (due.jobs || []).map(j => j.path);
  check('켜 두면 자동화의 일로 맨 앞에 내준다(클로드를 부르는 일보다 먼저)', jobs[0] === '/api/pull/sms' && jobs[1] === '/api/pull/notes' && due.jobs[0].body.auto === true && !(due.due || []).includes('sms'), jobs.join(' '));
  r = await post(URL, '/api/pull/notes', { auto: true });
  check('자동으로 끌어올 때는 방금 고친 메모를 미룬다', r.code === 200 && r.added === 5 && r.waiting === 1, r.text);
  all = await recs(); let fromNotes = all.filter(x => x.props.anote && !x.deleted);
  check('한 줄 메모는 한 줄 입력처럼, 여러 줄 메모는 줄마다 또는 글 하나로 넣는다', fromNotes.length === 5 && fromNotes.filter(x => x.kind === 'inbox').length === 2 && fromNotes.some(x => x.kind === 'money' && x.props.amount === 4500) && fromNotes.some(x => x.kind === 'todo' && x.title === '세탁소 들르기') && fromNotes.some(x => x.kind === 'note'), fromNotes.map(x => x.kind).sort().join(' '));
  const docRec = fromNotes.find(x => x.title === '주말 나들이 생각');
  check('글 하나로 넣은 메모는 첫 줄이 제목, 나머지가 본문이다', docRec?.kind === 'inbox' && docRec.body === '수목원은 오전에 가야 한적하다\n도시락은 전날 준비' && docRec.props.aline === '*');
  check('만든 기록은 사용자 기록이고 메모의 id를 단다', fromNotes.every(x => x.owner === 'me' && !x.cAt && /^AAAA00\d\d-/.test(x.props.anote) && typeof x.props.aline === 'string'));
  check('잠긴 메모, 지운 메모, 다른 폴더와 최근 삭제된 항목의 메모는 들어오지 않는다', !all.some(x => HIDE.some(w => (x.title + x.body).includes(w))));
  r = await post(URL, '/api/pull/notes', {}); check('직접 누르면 방금 고친 메모도 가져온다', r.added === 1 && (await recs()).some(x => x.title === '방금 적은 것' && x.kind === 'todo'), r.text);
  r = await post(URL, '/api/pull/notes', {}); check('다시 가져와도 같은 메모를 두 번 넣지 않는다', r.added === 0 && (await recs()).filter(x => x.props.anote && !x.deleted).length === 6, r.text);
  // 고쳐진 메모: 줄마다 넣은 메모에 줄을 더하면 새 줄만, 글 하나로 넣은 메모는 그대로
  sql(NOTES, [`UPDATE ZICNOTEDATA SET ZDATA = X'${hex(zdata('점심 김밥 4,500원\n할 일: 세탁소 들르기\n메모: 발표 첫 장은 질문으로 시작\n할 일: 우산 챙기기'))}' WHERE Z_PK = 12;`, `UPDATE ZICNOTEDATA SET ZDATA = X'${hex(zdata('주말 나들이 생각\n수목원은 오전에 가야 한적하다\n도시락은 전날 준비\n돗자리도 챙기기'))}' WHERE Z_PK = 13;`].join('\n'));
  r = await post(URL, '/api/pull/notes', {}); all = await recs();
  check('줄마다 넣은 메모에 줄을 더하면 새 줄만 가져온다', r.added === 1 && all.some(x => x.title === '우산 챙기기') && all.filter(x => x.title === '세탁소 들르기').length === 1, r.text);
  check('글 하나로 넣은 메모는 고쳐도 다시 가져오지 않는다', all.filter(x => x.title === '주말 나들이 생각').length === 1 && !all.some(x => /돗자리/.test(x.title + x.body)));
  st = (await sync()).find(c => c.type === 'pull' && c.id === 'notes')?.doc;
  check('메모의 상태에도 내용은 없다', !!st && st.ok === true && st.total === 7 && !/세탁소|나들이|김밥/.test(JSON.stringify(st)), st?.text);
  await settings({ sms: SMS_ON, notes: { on: true, folder: '없는 폴더' } }); r = await post(URL, '/api/pull/notes', {});
  check('폴더가 없으면 만들라고 알린다', r.code === 404 && r.none === true && /없는 폴더/.test(r.error), String(r.error).slice(0, 40));

  console.log('6. 클로드를 부르지 않는다');
  check('서버가 다리에 넘긴 주소는 문자와 메모 읽기뿐이다', paths.length > 0 && paths.every(p => ['/sms/list', '/sms/senders', '/notes/list', '/notes/folders'].includes(p)), [...new Set(paths)].join(' '));
  check('다리가 claude 명령을 한 번도 부르지 않았다', !existsSync(CALLED));
  check('지어낸 보관함을 고치지 않았다(읽기 전용)', String(execFileSync('/usr/bin/sqlite3', [MSG, 'SELECT COUNT(*) FROM message;'])).trim() === String(mid) && String(execFileSync('/usr/bin/sqlite3', [NOTES, 'SELECT COUNT(*) FROM ZICNOTEDATA;'])).trim() === '9');

  console.log('7. 보관함을 열 수 없을 때');
  mkdirSync(LOCK, { recursive: true }); writeFileSync(join(LOCK, 'chat.db'), ''); writeFileSync(join(LOCK, 'NoteStore.sqlite'), ''); chmodSync(join(LOCK, 'chat.db'), 0o000); chmodSync(join(LOCK, 'NoteStore.sqlite'), 0o000);
  locked = spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'ignore', env: { ...env, JACHWI_BRIDGE_PORT: '8793', JACHWI_URL: 'http://127.0.0.1:1', JACHWI_MESSAGES_DB: join(LOCK, 'chat.db'), JACHWI_NOTES_DB: join(TMP, '없는 보관함.sqlite') } });
  await wait('http://127.0.0.1:8793/health');
  b = await post('http://127.0.0.1:8793', '/sms/list', { nums: [CARD], from: 0 }); check('문자 보관함을 열 수 없으면 전체 디스크 접근 권한을 안내한다', b.ok === false && b.denied === true && /전체 디스크 접근 권한/.test(b.text), String(b.text).slice(0, 40));
  b = await post('http://127.0.0.1:8793', '/sms/senders', {}); check('번호 찾기도 같은 안내를 준다', b.ok === false && b.denied === true);
  b = await post('http://127.0.0.1:8793', '/notes/folders', {}); check('메모 보관함이 없으면 그렇게 알린다', b.ok === false && b.missing === true, String(b.text).slice(0, 40));
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); locked?.kill('SIGTERM'); server.kill('SIGTERM'); relay.close();
try { chmodSync(join(LOCK, 'chat.db'), 0o644); chmodSync(join(LOCK, 'NoteStore.sqlite'), 0o644); } catch { /* 없음 */ }
await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true }); rmSync(TMP, { recursive: true, force: true });
console.log(ok ? '\n끌어오기 시험 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
