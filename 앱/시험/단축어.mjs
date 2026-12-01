// 아이폰 단축어의 한 줄 받기(/api/capture)를 시험용 서버(8799)로 끝까지 돌린다.
// 인증 없는 요청과 주소에 넣은 비밀번호의 거절, 긴 글 거절, 종류 나누기, 두 번 보내기, 다른 기기로 전해지는지(맞추기와 브라우저), 주소의 ?q=로 빠른 입력 열기.
// 기록은 제목만으로 찾지 않고 종류까지 본다
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');
const URL0 = process.env.JACHWI_URL || 'http://127.0.0.1:8799/', CAP = URL0 + 'api/capture', tag = 's' + Date.now().toString(36).slice(-5);
const out = [], bad = [], ok = (name, cond, extra = '') => { out.push(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) bad.push(name); };
const send = (body, { auth = 'Bearer dev', accept, query = '', method = 'POST', raw } = {}) => fetch(CAP + query, { method, headers: { ...(auth ? { Authorization: auth } : {}), 'Content-Type': 'application/json', ...(accept ? { Accept: accept } : {}) }, ...(method === 'POST' ? { body: raw ?? JSON.stringify(body) } : {}) });
const say = async r => ({ status: r.status, type: r.headers.get('content-type') || '', text: await r.text() });
// 서버의 맞추기 창구에서 since 뒤의 변경을 모두 받는다(다른 기기가 받는 것과 같은 길)
async function pull(since) { let c = since, more = true; const docs = new Map(); while (more) { const j = await (await fetch(URL0 + 'api/sync', { method: 'POST', headers: { Authorization: 'Bearer dev', 'Content-Type': 'application/json' }, body: JSON.stringify({ since: c, push: [] }) })).json(); for (const x of j.changes) if (x.type === 'rec') docs.set(x.id, x.doc); c = j.cursor; more = j.more; } return { recs: [...docs.values()].filter(r => !r.deleted), cursor: c }; }
const mine = (recs, kind, title) => recs.filter(r => r.kind === kind && r.title === title);

const start = (await pull(0)).cursor;
// 1. 인증: 머리말이 없거나 틀리면 거절, 주소(쿼리)에 넣은 비밀번호는 맞아도 거절. 방식은 POST만
{
  const none = await say(await send({ text: `인증 없음 ${tag}` }, { auth: '' })), wrong = await say(await send({ text: `틀린 비밀번호 ${tag}` }, { auth: 'Bearer wrong-password' }));
  const query = await say(await send({ text: `주소 비밀번호 ${tag}` }, { auth: '', query: '?token=dev' })), both = await say(await send({ text: `주소 비밀번호2 ${tag}` }, { query: '?token=dev' }));
  const get = await say(await send(null, { method: 'GET' }));
  ok('비밀번호 없는 요청을 거절한다', none.status === 401 && /비밀번호가 맞지 않습니다/.test(none.text), `${none.status} ${none.text}`);
  ok('틀린 비밀번호를 거절한다', wrong.status === 401, String(wrong.status));
  ok('주소에 넣은 비밀번호는 거절한다', query.status === 400 && both.status === 400 && /주소에 넣지 않습니다/.test(query.text), `${query.status}, ${both.status}`);
  ok('POST가 아니면 받지 않는다', get.status === 405, String(get.status));
  const { recs } = await pull(start);
  ok('거절한 요청은 기록을 만들지 않는다', !recs.some(r => r.title.includes(tag)), recs.filter(r => r.title.includes(tag)).map(r => r.title).join());
}
// 1-1. 출처(2026-12-01): 다른 웹 사이트의 화면이 보낸 요청은 비밀번호가 맞아도 거절한다. 브라우저가 아닌 곳(출처 없음)과 이 서버의 화면은 받는다
{
  const origin0 = new URL(URL0).origin, H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
  const ping = h => fetch(URL0 + 'api/ping', { headers: { ...H, ...h } }).then(r => r.status);
  const cross = await ping({ Origin: 'https://example.com', 'Sec-Fetch-Site': 'cross-site' }), nul = await ping({ Origin: 'null' }), img = await fetch(URL0 + 'api/ping?token=dev', { headers: { 'Sec-Fetch-Site': 'cross-site' } }).then(r => r.status);
  const same = await ping({ Origin: origin0, 'Sec-Fetch-Site': 'same-origin' }), plain = await ping({}), port = await ping({ Origin: 'http://127.0.0.1:5180' });
  const cap = await say(await fetch(CAP, { method: 'POST', headers: { ...H, Origin: 'https://example.com' }, body: JSON.stringify({ text: `다른 사이트 ${tag}` }) }));
  const mcp = await fetch(URL0 + 'mcp', { method: 'POST', headers: { ...H, Origin: 'https://example.com' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) }).then(r => r.status);
  const send2 = await fetch(URL0 + 'api/calendar/send', { method: 'POST', headers: { ...H, Origin: 'https://example.com', 'Sec-Fetch-Site': 'cross-site' }, body: JSON.stringify({ id: 'x', confirm: true }) }).then(r => r.status);
  ok('다른 사이트가 보낸 요청을 거절한다', cross === 403 && nul === 403 && img === 403 && port === 403, `${cross}, ${nul}, ${img}, ${port}`);
  ok('다른 사이트가 보낸 한 줄, 클로드 창구, 구글 캘린더로 보내기를 거절한다', cap.status === 403 && mcp === 403 && send2 === 403, `${cap.status}, ${mcp}, ${send2}`);
  ok('이 서버의 화면과 브라우저가 아닌 곳의 요청은 받는다', same === 200 && plain === 200, `${same}, ${plain}`);
  const { recs } = await pull(start);
  ok('거절한 다른 사이트의 요청은 기록을 만들지 않는다', !recs.some(r => r.title.includes(`다른 사이트 ${tag}`)));
}
// 2. 길이: 글 1,000자를 넘으면 거절, 본문 자체가 크면 거절
{
  const long = await say(await send({ text: `긴 글 ${tag} ` + '가'.repeat(1000) })), huge = await say(await send(null, { raw: JSON.stringify({ text: '짧음', pad: 'x'.repeat(20000) }) }));
  const badUrl = await say(await send({ url: 'javascript:alert(1)' })), empty = await say(await send({ text: '  ' }));
  ok('긴 글을 거절한다', long.status === 413 && /너무 깁니다/.test(long.text), `${long.status} ${long.text}`);
  ok('큰 본문을 거절한다', huge.status === 413, String(huge.status));
  ok('http가 아닌 주소와 빈 글을 거절한다', badUrl.status === 400 && empty.status === 400, `${badUrl.status}, ${empty.status}`);
  const { recs } = await pull(start); ok('거절한 긴 글은 넣지 않는다', !recs.some(r => r.title.startsWith(`긴 글 ${tag}`)));
}
// 3. 종류 나누기: 빠른 입력과 같은 규칙. 답은 단축어 알림에 보일 한국어 한 문장(글자), Accept에 JSON을 적으면 JSON
const cases = [
  [{ text: `점심 국밥${tag} 9,000원` }, 'money', `점심 국밥${tag}`, r => r.props.amount === 9000 && r.props.flow === '지출' && r.props.cat === '식비'],
  [{ text: `할 일: 보고서${tag} 초안, 중요` }, 'todo', `보고서${tag} 초안`, r => r.props.imp === true && r.props.status === '할 일'],
  [{ text: `메모: 단축어${tag} 생각` }, 'note', `단축어${tag} 생각`, r => r.props.stage === '임시'],
  [{ text: `민준${tag} 생일 선물 알아보기` }, 'inbox', `민준${tag} 생일 선물 알아보기`, () => true],
  [{ url: `https://www.youtube.com/watch?v=${tag}`, title: `영상${tag}` }, 'clip', `영상${tag}`, r => r.props.src === `https://www.youtube.com/watch?v=${tag}` && r.props.type === '영상'],
  [{ text: `회의: https://tiro.ooo/s/${tag}` }, 'inbox', `회의: https://tiro.ooo/s/${tag}`, r => !r.props.link],
];
const replies = [];
for (const [body, kind, title, check] of cases) { const r = await say(await send(body)); replies.push([kind, r]); }
const js = await send({ text: `오늘 한강${tag} 산책, 바람이 차고 맑았다` }, { accept: 'application/json' }), jj = await js.json();
{
  const { recs } = await pull(start);
  cases.forEach(([, kind, title, check], i) => { const hit = mine(recs, kind, title), r = replies[i][1];
    ok(`종류 나누기: ${title.replace(tag, '')} 는 ${kind}`, hit.length === 1 && check(hit[0]) && r.status === 200 && /^text\/plain/.test(r.type) && /저장했습니다|기록했습니다|등록했습니다|수정했습니다/.test(r.text), `${hit.length}건, 답: ${r.text}`); });
  ok('Accept가 JSON이면 같은 내용을 JSON으로 준다', jj.ok === true && jj.kind === 'diary' && typeof jj.message === 'string' && /일기에 저장했습니다/.test(jj.message) && recs.some(r => r.id === jj.id && r.kind === 'diary'), JSON.stringify(jj).slice(0, 160));
  const money = mine(recs, 'money', `점심 국밥${tag}`)[0];
  ok('만든 기록은 사용자 기록이고 같은 내용의 열쇠를 숨은 값으로 둔다', money && money.owner === 'me' && typeof money.props.cap === 'string' && !money.props.tags?.includes('클로드'), JSON.stringify(money?.props).slice(0, 160));
  ok('주소를 열어 보지 않는다(본문이 비어 있다)', mine(recs, 'clip', `영상${tag}`)[0]?.body === '');
}
// 4. 두 번 보내기: 동시에 두 번, 이어서 한 번 더 보내도 한 건만 들어간다
{
  const body = { text: `두번${tag} 누름 4,500원` }, rs = await Promise.all([send(body, { accept: 'application/json' }), send(body, { accept: 'application/json' })]).then(a => Promise.all(a.map(r => r.json())));
  const third = await (await send({ text: `두번${tag}   누름 4,500원` }, { accept: 'application/json' })).json(); // 빈칸만 다른 같은 내용
  const { recs } = await pull(start), n = mine(recs, 'money', `두번${tag} 누름`).length;
  ok('같은 내용을 두 번 보내면 한 번만 넣는다', n === 1 && rs.filter(x => x.dup).length === 1 && third.dup === true && /한 번만 저장했습니다/.test(third.message), `${n}건, 답: ${rs.map(x => x.message).join(' / ')} / ${third.message}`);
  const other = await (await send({ text: `두번${tag} 누름 5,500원` }, { accept: 'application/json' })).json();
  ok('내용이 다르면 따로 넣는다', !other.dup && other.kind === 'money', other.message);
}
// 5. 다른 기기로 전해짐: 맞추기 순번을 받아 이어 받는 기기에 내려간다. 브라우저 기기에서도 기록 저장소에 들어오는지 본다
{
  const before = (await pull(start)).cursor;
  const r = await (await send({ text: `메모: 기기${tag} 확인` }, { accept: 'application/json' })).json();
  const { recs } = await pull(before);
  ok('서버가 만든 기록이 맞추기로 내려간다', recs.some(x => x.id === r.id && x.kind === r.kind), `${r.kind} ${r.message}`);
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
  const errs = [];
  try {
    const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' }), p = await ctx.newPage();
    p.on('pageerror', e => errs.push(e.message));
    await p.goto(URL0); await p.waitForSelector('.app'); await p.waitForTimeout(2500); if (await p.$('.wel')) { await p.keyboard.press('Escape'); await p.waitForTimeout(400); }
    const made = await (await send({ text: `할 일: 브라우저${tag} 기기 시험` }, { accept: 'application/json' })).json();
    await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(2500);
    const got = await p.evaluate(async id => { const db = await new Promise((res, rej) => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return new Promise(res => { const q = db.transaction('recs').objectStore('recs').get(id); q.onsuccess = () => res(q.result || null); }); }, made.id);
    ok('브라우저 기기의 저장소에 들어온다', got && got.kind === 'todo' && got.title === `브라우저${tag} 기기 시험`, got ? `${got.kind} ${got.title}` : '없음');
    // 주소의 ?q=로 열면 빠른 입력 창이 그 글로 열리고, 주소에서 글은 지워진다
    await p.goto(URL0 + '?q=' + encodeURIComponent(`점심 김밥${tag} 4500원`)); await p.waitForSelector('#cap-in', { timeout: 8000 }).catch(() => {});
    const q = await p.evaluate(() => ({ v: document.querySelector('#cap-in')?.value || '', s: location.search, pv: document.querySelector('.cap .pv .kind')?.textContent || '' }));
    ok('주소의 ?q=로 빠른 입력이 그 글로 열린다', q.v === `점심 김밥${tag} 4500원` && !q.s.includes('q=') && /가계부/.test(q.pv), JSON.stringify(q));
    await p.keyboard.press('Escape');
    // 설정 > 자료의 안내: 주소는 지금 연 주소를 바탕으로, 이 맥의 주소면 아이폰에서 닿지 않는다고 알리고, 비밀번호는 화면에 내보이지 않는다
    for (const [w, h, nm] of [[1440, 900, '넓은'], [390, 844, '좁은']]) {
      await p.setViewportSize({ width: w, height: h }); await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(600);
      await p.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '자료')?.click()); await p.waitForTimeout(500);
      const g = await p.evaluate(() => { const e = document.querySelector('.set .shc'); if (!e) return null; e.scrollIntoView({ block: 'start' }); return { codes: [...e.querySelectorAll('code')].map(x => x.textContent), copy: e.querySelectorAll('.shc-v .btn').length, text: e.textContent, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
      ok(`설정의 단축어 안내(${nm})`, g && g.codes[0] === URL0 + 'api/capture' && g.codes.includes('Authorization') && g.codes.includes('Bearer 설정한 비밀번호') && g.copy === 3 && /이 맥에서 접속한 주소라 아이폰에서는 접속할 수 없습니다/.test(g.text) && !/Bearer dev/.test(g.text) && g.over <= 0, JSON.stringify(g && { codes: g.codes, copy: g.copy, over: g.over }));
      await p.waitForTimeout(200); await p.screenshot({ path: fileURLToPath(new URL('./화면캡처/단축어_설정_' + nm + '.png', import.meta.url)) });
      await p.evaluate(() => document.querySelector('.set .shc .shc-v')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(200); await p.screenshot({ path: fileURLToPath(new URL('./화면캡처/단축어_설정_' + nm + '_값.png', import.meta.url)) });
    }
    await ctx.close();
  } finally { await b.close(); }
  ok('화면 오류 없음', !errs.length, errs.join(' / '));
}
console.log(out.join('\n'));
if (bad.length) { console.error('\n실패: ' + bad.join(', ')); process.exit(1); }
console.log('\n단축어 창구 시험 통과');
