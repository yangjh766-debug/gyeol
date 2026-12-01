// 기기 두 대를 흉내 내어 서버를 사이에 둔 맞추기, 사진, 클로드 창구를 시험한다
const { chromium } = require('playwright-core');
const URL = process.env.JACHWI_URL || 'http://127.0.0.1:8799/';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAGklEQVR4nGP8z8Dwn4EIwESMolGFo4pwKgQAQ5QCD9J0V5oAAAAASUVORK5CYII=', 'base64');
const rpc = async (method, params) => (await fetch(URL + 'mcp', { method: 'POST', headers: { Authorization: 'Bearer dev', 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json();
(async () => {
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
  const errs = [], out = [], ok = (name, cond, extra = '') => { out.push(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) errs.push(name); };
  const device = async name => { const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' }); const p = await ctx.newPage(); p.on('pageerror', e => errs.push(name + ' 오류: ' + e.message)); await p.goto(URL); await p.waitForSelector('.app'); await p.waitForTimeout(1200); return p; };
  const recs = p => p.evaluate(async () => { const db = await new Promise((res, rej) => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return new Promise(res => { const q = db.transaction('recs').objectStore('recs').getAll(); q.onsuccess = () => res(q.result.filter(r => !r.deleted)); }); });
  const sync = async p => { await p.evaluate(() => window.dispatchEvent(new Event('online'))); await p.waitForTimeout(1500); };
  const capture = async (p, text) => { await p.keyboard.press('Meta+k'); await p.waitForSelector('#cap-in'); await p.fill('#cap-in', text); await p.keyboard.press('Enter'); await p.waitForTimeout(600); };
  const find = async (p, title) => (await recs(p)).find(r => r.title === title);
  const tag = 't' + Date.now().toString(36).slice(-4);

  const A = await device('가');
  ok('서버가 있으면 맞춤 상태가 된다', (await A.textContent('.side-foot')).includes('동기화됨') || (await A.textContent('.side-foot')).includes('동기화 중'));
  await capture(A, `맞추기 시험 ${tag} 봤다 별 넷`); await A.waitForTimeout(2000);
  const B = await device('나'); await B.waitForTimeout(1500);
  ok('가에서 남긴 기록이 나에 나타난다', !!(await find(B, `맞추기 시험 ${tag}`)));
  await capture(B, `맞추기 시험 ${tag} 봤다 별 다섯`); await B.waitForTimeout(2000); await sync(A);
  ok('나에서 고친 별점이 가에 반영된다', (await find(A, `맞추기 시험 ${tag}`))?.props.rating === 5, '별점 ' + (await find(A, `맞추기 시험 ${tag}`))?.props.rating);

  // 사진
  await capture(A, `사진 시험 ${tag}, 산책했다`); const diary = (await recs(A)).find(r => r.kind === 'diary' && r.body.includes(tag));
  await A.evaluate(() => { location.hash = 'k/diary'; }); await A.waitForTimeout(500);
  await A.evaluate(t => { [...document.querySelectorAll('.lead, .dcard')].find(e => e.textContent.includes(t)).click(); }, tag); await A.waitForSelector('.sheet');
  const real = Buffer.from((await A.evaluate(() => { const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#7fa1bd'; g.fillRect(0, 0, 640, 480); g.fillStyle = '#f3c79c'; g.fillRect(0, 0, 640, 200); return c.toDataURL('image/png'); })).split(',')[1], 'base64');
  await A.setInputFiles('.sheet input[type=file]', { name: '사진.png', mimeType: 'image/png', buffer: real }); await A.waitForTimeout(2500);
  ok('가에서 일기에 사진이 붙는다', ((await find(A, diary.title))?.photos.length || 0) === 1);
  await A.keyboard.press('Escape'); await A.waitForTimeout(1500); await sync(B);
  await B.evaluate(() => { location.hash = 'k/diary'; }); await B.waitForTimeout(2500);
  ok('나에서 그 사진이 서버를 거쳐 보인다', await B.evaluate(() => [...document.querySelectorAll('.ph.real')].some(e => e.style.backgroundImage.includes('blob:'))));

  // 클로드 창구
  const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: '시험', version: '0' } });
  ok('클로드 창구가 인사에 답한다', init.result?.serverInfo?.name === 'jachwi');
  const made = await rpc('tools/call', { name: 'create_record', arguments: { kind: '일기', title: `클로드 초안 ${tag}`, body: '오늘은 맞추기를 시험했다.', props: { 태그: ['시험'] } } });
  ok('클로드가 일기를 만든다', !made.result?.isError, made.result?.content?.[0]?.text.slice(0, 40));
  await sync(A); const cl = await find(A, `클로드 초안 ${tag}`);
  ok('클로드가 만든 일기가 앱에 나타나고 표시가 붙는다', !!cl && cl.props.tags.includes('클로드') && cl.props.tags.includes('시험'), cl ? cl.props.tags.join(',') + ' ' + cl.props.date : '없음');
  const bad = await rpc('tools/call', { name: 'create_record', arguments: { kind: '영화', title: '잘못', props: { 없는속성: 1 } } });
  ok('없는 속성은 이유와 함께 거절한다', bad.result?.isError === true && bad.result.content[0].text.includes('있는 속성'));
  const found = JSON.parse((await rpc('tools/call', { name: 'search_records', arguments: { query: tag, kind: '영화' } })).result.content[0].text);
  ok('클로드가 낱말과 종류로 찾는다', found.전체 === 1 && found.기록[0].속성.별점 === 5, JSON.stringify(found.기록[0]?.속성));
  await rpc('tools/call', { name: 'update_record', arguments: { id: cl.id, append_body: '저녁에는 책을 읽었다.' } }); await sync(A);
  ok('클로드가 덧붙인 본문이 앱에 반영된다', (await find(A, `클로드 초안 ${tag}`))?.body.endsWith('저녁에는 책을 읽었다.'));
  const foot = JSON.parse((await rpc('tools/call', { name: 'day_footprint', arguments: {} })).result.content[0].text);
  ok('하루 발자취를 모아 준다', foot.남긴기록.some(r => r.제목.includes(tag)), `기록 ${foot.남긴기록.length}건`);

  // 지우기
  await A.evaluate(() => { location.hash = 'k/movie'; }); await A.waitForTimeout(500);
  await A.evaluate(t => { [...document.querySelectorAll('.wcard,.tr .ti')].find(e => e.textContent.includes(t)).click(); }, tag); await A.waitForSelector('.sheet');
  await A.evaluate(() => { [...document.querySelectorAll('.sheet .btn')].find(e => e.textContent.includes('삭제')).click(); }); await A.waitForTimeout(2000); await sync(B);
  ok('가에서 지운 기록이 나에서도 사라진다', !(await find(B, `맞추기 시험 ${tag}`)));
  // 연결이 끊긴 동안 쓴 것
  await B.context().setOffline(true); await capture(B, `메모: 끊긴 동안 ${tag}`); await B.waitForTimeout(800);
  ok('연결이 끊겨도 기기에는 남는다', !!(await find(B, `끊긴 동안 ${tag}`)));
  await B.context().setOffline(false); await sync(B); await sync(A);
  ok('다시 연결되면 다른 기기로 넘어간다', !!(await find(A, `끊긴 동안 ${tag}`)));
  // 종류 정의 고치기(속성 추가, 기본 속성 이름 바꾸기, 삭제와 실행 취소)가 다른 기기와 기존 기록을 망가뜨리지 않는지
  const kindsOf = p => p.evaluate(async () => { const db = await new Promise((res, rej) => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return new Promise(res => { const q = db.transaction('kinds').objectStore('kinds').getAll(); q.onsuccess = () => res(q.result); }); });
  const movieOf = async p => (await kindsOf(p)).find(k => k.id === 'movie');
  const colMenu = async (p, name) => { await p.evaluate(n => { [...document.querySelectorAll('.tr.h .c')].find(e => e.textContent.trim() === n)?.querySelector('.hmn')?.click(); }, name); await p.waitForTimeout(300); await p.evaluate(() => { [...document.querySelectorAll('.cm-i')].find(e => e.textContent.includes('속성 편집'))?.click(); }); await p.waitForTimeout(300); };
  await capture(A, `종류 시험 ${tag} 봤다 별 넷`); await A.waitForTimeout(800);
  await A.evaluate(() => { location.hash = 'k/movie'; }); await A.waitForTimeout(500); await A.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '표')?.click(); }); await A.waitForTimeout(400);
  const before = (await recs(A)).filter(r => r.kind === 'movie' && r.props.by).length;
  await A.click('.padd'); await A.fill('.form input[aria-label="속성 이름"]', '시험속성' + tag); await A.evaluate(() => { [...document.querySelectorAll('.form .btn.p')].find(e => e.textContent.includes('속성 추가'))?.click(); }); await A.waitForTimeout(500);
  await colMenu(A, '만든 사람'); await A.fill('.pe input[aria-label="속성 이름"]', '감독'); await A.keyboard.press('Enter'); await A.waitForTimeout(300); await A.keyboard.press('Escape'); await A.waitForTimeout(1500);
  await sync(B); let mB = await movieOf(B);
  ok('가에서 더한 속성과 바꾼 이름이 나에 반영된다', !!mB?.props.some(p => p.name === '시험속성' + tag) && mB?.props.find(p => p.key === 'by')?.name === '감독' && mB?.props.find(p => p.key === 'by')?.named === true, mB?.props.map(p => p.name).join(','));
  await B.reload(); await B.waitForSelector('.app'); await B.waitForTimeout(800);
  ok('다시 열어도 바꾼 기본 속성 이름이 새 판의 이름으로 돌아가지 않는다', await B.evaluate(() => { location.hash = 'k/movie'; return new Promise(r => setTimeout(() => r(document.body.textContent.includes('감독')), 600)); }));
  ok('이름을 바꿔도 기록의 값은 그대로다', (await recs(B)).filter(r => r.kind === 'movie' && r.props.by).length === before, `${before}건`);
  const key = (await movieOf(A)).props.find(p => p.name === '시험속성' + tag).key, rec0 = await find(A, `종류 시험 ${tag}`);
  await A.evaluate(([id, key]) => new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => { const tx = r.result.transaction('recs', 'readwrite'), st = tx.objectStore('recs'), q = st.get(id); q.onsuccess = () => { st.put({ ...q.result, props: { ...q.result.props, [key]: '남을 값' } }); }; tx.oncomplete = res; }; }), [rec0.id, key]);
  await A.reload(); await A.waitForSelector('.app'); await A.waitForTimeout(800); await A.evaluate(() => { location.hash = 'k/movie'; }); await A.waitForTimeout(500); await A.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '표')?.click(); }); await A.waitForTimeout(400);
  await colMenu(A, '시험속성' + tag); await A.evaluate(() => document.querySelector('.pe-del')?.click()); await A.waitForTimeout(100); await A.evaluate(() => document.querySelector('.pe-del')?.click()); await A.waitForTimeout(1500);
  await sync(B); mB = await movieOf(B);
  ok('가에서 지운 속성이 나에서도 사라지고, 기록의 값은 남는다', !mB.props.some(p => p.key === key) && (await recs(A)).find(r => r.id === rec0.id)?.props[key] === '남을 값');
  await A.evaluate(() => { [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click(); }); await A.waitForTimeout(1500); await sync(B); mB = await movieOf(B);
  ok('실행 취소하면 속성과 값이 다시 보이고 나에도 반영된다', mB.props.some(p => p.key === key) && (await A.evaluate(() => document.body.textContent.includes('남을 값'))));
  // 집안일과 일정표: 가에서 일정표에 놓은 집안일을 완료하면 집안일(다음 날짜)과 블록이 함께 바뀌어 나에 전해지고, 실행 취소 한 번으로 둘 다 돌아가 나에도 전해진다
  { const KT = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10), old = new Date(Date.now() + 9 * 3600 * 1000 - 20 * 86400000).toISOString().slice(0, 10), ct = `집안일 시험 ${tag}`;
    const mk = await rpc('tools/call', { name: 'create_record', arguments: { kind: '집안일', title: ct, props: { 주기: '매월', 중요도: '높음', '다음 예정일': old } } });
    ok('클로드 창구로 집안일을 만든다', !mk.result?.isError, mk.result?.content?.[0]?.text.slice(0, 40));
    await sync(A); await A.evaluate(() => { location.hash = 'today'; }); await A.waitForTimeout(700);
    await A.evaluate(() => { const h = document.querySelector('.draft[data-card="focus"] .card-h .lab'); if (h?.getAttribute('aria-expanded') === 'false') h.click(); }); await A.waitForTimeout(400); // 앞의 시험에서 핵심을 다 마쳐 접혀 있으면 편다
    const put = await A.evaluate(t => { const b = document.querySelector(`.draft[data-card="focus"] .fx-ch button[aria-label="${t} 일정표에 추가"]`); b?.click(); return !!b; }, ct); await A.waitForTimeout(500);
    ok('핵심 카드의 집안일 후보에서 일정표에 추가한다', put);
    await A.evaluate(t => { [...document.querySelectorAll('.draft[data-card="focus"] .tt-chip')].find(e => e.textContent.includes(t))?.click(); }, ct); await A.waitForTimeout(300);
    await A.evaluate(() => { [...document.querySelectorAll('.draft[data-card="focus"] .tt-pop .btn')].find(e => e.textContent.trim() === '완료')?.click(); }); await A.waitForTimeout(1800); await sync(B);
    const choreB = async () => (await recs(B)).find(r => r.title === ct && r.kind === 'chore'); // 블록도 제목이 같아서 종류까지 본다
    let cB = await choreB(), fB = (await recs(B)).find(r => r.kind === 'focus' && r.props.ref === cB?.id);
    ok('가의 일정표에서 완료한 집안일과 블록이 나에서도 완료다', cB?.props.last === KT && fB?.props.status === '완료' && fB?.props.side === true, JSON.stringify([cB?.props.last, cB?.props.date, fB?.props.status]));
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    cB = await choreB(); fB = (await recs(B)).find(r => r.kind === 'focus' && r.props.ref === cB?.id);
    ok('실행 취소 한 번으로 집안일과 블록이 함께 돌아가 나에 전해진다', cB?.props.last == null && cB?.props.date === old && fB?.props.status === '예정', JSON.stringify([cB?.props.last, cB?.props.date, fB?.props.status])); }
  // 메모 합치기와 나누기: 가에서 합치면 남는 메모의 본문, 없어진 메모, 그 메모를 가리키던 연결이 함께 나에 전해지고, 실행 취소 한 번으로 모두 돌아가 나에도 전해진다. 나누기도 새 메모와 남은 연결이 함께 간다
  { const X = `큰 생각 ${tag}`, Y = `작은 생각 ${tag}`, Z = `다른 메모 ${tag}`, SP = `빠른 입력 한 줄이 기본이다 ${tag}`;
    for (const [t, b] of [[X, '큰 생각의 본문'], [Y, `[[${X}]]의 한 조각`], [Z, `[[${Y}]]도 본다. ${SP}.\n둘째 문단`]]) await rpc('tools/call', { name: 'create_record', arguments: { kind: '메모', title: t, body: b, props: { 단계: '영구' } } });
    await sync(A); await sync(B);
    const openNote = async (p, t) => { await p.keyboard.press('Escape'); await p.evaluate(() => { location.hash = 'k/note'; }); await p.waitForTimeout(500); await p.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '리스트')?.click()); await p.waitForTimeout(300); await p.evaluate(t => [...document.querySelectorAll('.ncard b')].find(e => e.textContent.trim() === t)?.click(), t); await p.waitForSelector('.sheet'); await p.waitForTimeout(400); };
    await openNote(A, Y); await A.evaluate(() => [...document.querySelectorAll('.sheet .btns .dd.mv')].find(e => e.textContent.includes('다른 메모에 합치기'))?.click()); await A.waitForTimeout(300);
    await A.evaluate(t => [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.trim() === t)?.click(), X); await A.waitForTimeout(1800); await sync(B);
    let x = await find(B, X), z = await find(B, Z);
    ok('가에서 합친 메모가 나에서 하나로 보인다', !(await find(B, Y)) && !!x?.body.includes(`## ${Y}`) && !!z?.body.startsWith(`[[${X}]]도 본다`), JSON.stringify([x?.body, z?.body?.slice(0, 30)]));
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Escape'); await A.waitForTimeout(300); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    x = await find(B, X); z = await find(B, Z);
    ok('합치기를 실행 취소하면 세 메모가 함께 돌아가 나에 전해진다', !!(await find(B, Y)) && x?.body === '큰 생각의 본문' && !!z?.body.startsWith(`[[${Y}]]도 본다`), JSON.stringify([x?.body, z?.body?.slice(0, 30)]));
    await openNote(A, Z); await A.click('.sheet .mdv'); await A.waitForTimeout(200);
    await A.evaluate(t => { const ta = document.querySelector('.sheet textarea.sbody'), s = ta.value.indexOf(t); ta.focus(); ta.setSelectionRange(s, s + t.length); ta.dispatchEvent(new Event('select')); }, SP); await A.waitForTimeout(200);
    await A.evaluate(() => [...document.querySelectorAll('.sheet .fmt .fb')].find(e => e.textContent.includes('나누기'))?.click()); await A.waitForTimeout(400);
    await A.evaluate(() => [...document.querySelectorAll('.pop.spl .btn')].find(e => e.textContent.trim() === '나누기')?.click()); await A.waitForTimeout(1800); await sync(B);
    const n = await find(B, SP); z = await find(B, Z);
    ok('가에서 나눈 새 메모와 남은 연결이 나에 전해진다', n?.body === `${SP}\n` && n?.props.stage === '영구' && !!z?.body.includes(`[[${SP}]].`), JSON.stringify([n?.body, z?.body]));
  }
  // 반복 할 일: 가에서 완료하면 다음 할 일(체크 목록은 비운 채)이 생겨 나에 전해지고, 실행 취소 한 번으로 둘 다 돌아가 나에도 전해진다. 제목이 같은 기록이 둘이므로 종류와 상태까지 본다
  { const rt = `반복 시험 ${tag}`, KT = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
    const mk = await rpc('tools/call', { name: 'create_record', arguments: { kind: '할 일', title: rt, body: '- [x] 가\n- [ ] 나', props: { 상태: '할 일', 기한: '2026-11-30', 반복: '매주' } } });
    ok('클로드 창구로 반복 할 일을 만든다', !mk.result?.isError, mk.result?.content?.[0]?.text.slice(0, 40));
    await sync(A); await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'k/todo'; }); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '표')?.click()); await A.waitForTimeout(500);
    await A.evaluate(t => [...document.querySelectorAll('.tr[data-id] .c.ti')].find(e => e.textContent === t)?.click(), rt); await A.waitForSelector('.sheet'); await A.waitForTimeout(400);
    await A.evaluate(() => { const d = [...document.querySelectorAll('.sheet .props dt')].find(e => e.textContent.trim() === '상태'); [...(d?.nextElementSibling?.querySelectorAll('button') || [])].find(e => e.textContent.trim() === '완료')?.click(); }); await A.waitForTimeout(400);
    await A.keyboard.press('Escape'); await A.waitForTimeout(1800); await sync(B);
    const mine = async () => (await recs(B)).filter(r => r.kind === 'todo' && r.title === rt);
    let l = await mine(), done = l.find(r => r.props.status === '완료'), next = l.find(r => r.props.status === '할 일');
    const nd = next?.props.date, mon = nd && new Date(nd + 'T00:00:00').getDay() === 1;
    ok('가에서 완료한 반복 할 일과 다음 할 일이 나에 전해진다', l.length === 2 && !!done && !!next && done.props.repNext === next.id && mon && nd > KT && next.body === '- [ ] 가\n- [ ] 나' && next.props.rep === '매주', JSON.stringify(l.map(r => [r.props.status, r.props.date, r.body])));
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    l = await mine();
    ok('실행 취소 한 번으로 완료와 다음 할 일이 함께 돌아가 나에 전해진다', l.length === 1 && l[0].props.status === '할 일' && l[0].props.date === '2026-11-30' && !l[0].props.repNext, JSON.stringify(l.map(r => [r.props.status, r.props.date]))); }
  // 카드 내역에서 가져온 지출: 가에서 가져오면 나에 전해지고, 실행 취소하면 나에서도 사라진다
  { const shop = `카드 시험 ${tag}`, csv = `이용일자,가맹점명,이용금액,취소여부\n2026.11.20,${shop} 빵집,"8,400",\n2026.11.21,${shop} 서점,"21,000",\n2026.11.22,${shop} 서점,"-21,000",취소\n`;
    await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'k/money'; }); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '달마다')?.click()); await A.waitForTimeout(400);
    await A.evaluate(() => [...document.querySelectorAll('.lmore .btn')].find(e => e.textContent.includes('카드 내역 가져오기'))?.click()); await A.waitForTimeout(300);
    await A.setInputFiles('.cimp input[type=file]', { name: '카드.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) }); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.cimp .btn.p')].find(e => e.textContent.includes('가져오기'))?.click()); await A.waitForTimeout(1800); await sync(B);
    let got = (await recs(B)).filter(r => r.kind === 'money' && r.title.startsWith(shop));
    ok('가에서 카드 내역으로 가져온 지출이 나에 전해진다(취소된 결제는 빼고)', got.length === 1 && got[0].props.amount === 8400 && got[0].props.date === '2026-11-20' && got[0].props.flow === '지출', JSON.stringify(got.map(r => [r.title, r.props.amount])));
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    got = (await recs(B)).filter(r => r.kind === 'money' && r.title.startsWith(shop));
    ok('가져오기를 실행 취소하면 나에서도 사라진다', got.length === 0, String(got.length)); }
  // 기록 안의 표: 가에서 자료실 기록에 표를 만들고 줄을 더하면 표 종류(메뉴에 없는 종류), 줄(부모 id), 부모의 표 목록이 나에 전해진다. 클로드 창구로 줄을 더하고 읽는다. 부모를 지우면 줄도 함께 지워지고, 실행 취소 한 번으로 모두 돌아와 나에 전해진다
  { const ht = `표 시험 ${tag}`, rt = `1회 ${tag}`;
    const mk = await rpc('tools/call', { name: 'create_record', arguments: { kind: '자료실', title: ht, body: '지어낸 모임 자료' } });
    ok('클로드 창구로 자료실 기록을 만든다', !mk.result?.isError, mk.result?.content?.[0]?.text.slice(0, 40));
    await sync(A); await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'k/artifact'; }); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '리스트')?.click()); await A.waitForTimeout(400);
    await A.evaluate(t => [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === t)?.click(), ht); await A.waitForSelector('.sheet'); await A.waitForTimeout(500);
    await A.evaluate(() => document.querySelector('.sheet .rt-add')?.click()); await A.waitForTimeout(400);
    await A.evaluate(() => [...document.querySelectorAll('.pop .rtadd .btn.p')].find(e => e.textContent.includes('표 추가'))?.click()); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.sheet .rtb .radd')].find(e => e.textContent.includes('새 줄'))?.click()); await A.waitForTimeout(300);
    await A.keyboard.type(rt); await A.keyboard.press('Enter'); await A.waitForTimeout(1800); await sync(B);
    const host = (await recs(B)).find(r => r.title === ht && r.kind === 'artifact'), tk = (await kindsOf(B)).find(k => k.sub && host?.props.tables?.includes(k.id));
    const row = (await recs(B)).find(r => r.title === rt && r.kind === tk?.id);
    ok('가에서 만든 표와 줄이 나에 전해진다(표 종류, 부모의 표 목록, 줄의 부모)', !!tk && tk.name === '회차별 자료' && tk.props.some(p => p.name === '회차') && row?.props.parent === host?.id && row?.props.no === 1, JSON.stringify([tk?.name, host?.props.tables, row?.props.parent === host?.id, row?.props.no]));
    await B.evaluate(() => { location.hash = 'today'; }); await B.waitForTimeout(400);
    ok('표 종류는 나의 메뉴에 보이지 않는다', !(await B.evaluate(() => [...document.querySelectorAll('.nav button')].some(e => e.textContent.includes('회차별 자료')))));
    const lk = JSON.parse((await rpc('tools/call', { name: 'list_kinds', arguments: {} })).result.content[0].text).find(k => k.id === tk?.id);
    ok('클로드 창구의 종류 목록에 표가 어느 기록의 표인지 보인다', !!lk?.표 && lk.쓰는기록.some(x => x.id === host?.id && x.줄수 === 1), JSON.stringify(lk?.쓰는기록));
    const add = await rpc('tools/call', { name: 'create_record', arguments: { kind: tk?.id, parent: host?.id, title: `2회 ${tag}`, props: { 회차: 2, 발표자: ['서연'] } } });
    const noParent = await rpc('tools/call', { name: 'create_record', arguments: { kind: tk?.id, title: '부모 없는 줄' } });
    ok('클로드 창구로 부모를 주어 줄을 더하고, 부모 없이는 거절한다', !add.result?.isError && /표에/.test(add.result?.content?.[0]?.text || '') && noParent.result?.isError === true, add.result?.content?.[0]?.text.slice(0, 50));
    const got = (await rpc('tools/call', { name: 'get_record', arguments: { id: host?.id } })).result?.content?.[0]?.text || '';
    ok('클로드 창구로 부모를 열면 표의 줄이 요약되어 나온다', got.includes('## 표: 회차별 자료 (2줄') && got.includes(rt) && got.includes(`2회 ${tag}`), got.slice(got.indexOf('## 표'), got.indexOf('## 표') + 80));
    const rel = JSON.parse((await rpc('tools/call', { name: 'get_relations', arguments: { id: row?.id } })).result.content[0].text);
    ok('관계 색인에서 줄이 부모와 "속한 기록"으로 이어진다', JSON.stringify(rel).includes('속한 기록') && JSON.stringify(rel).includes(ht), JSON.stringify(rel).slice(0, 120));
    await sync(A); await A.waitForTimeout(400);
    ok('클로드가 더한 줄이 가의 기록 창 표에 보인다', await A.evaluate(t => [...document.querySelectorAll('.sheet .rtb .tr[data-id] .c.ti')].some(e => e.textContent === t), `2회 ${tag}`));
    // 보기 설정(2026-12-01): 가에서 표 머리의 보기 전환으로 칸반을 고르면 표 종류의 보기 설정(tv)으로 나에 전해진다. 클로드 창구의 set_view로 캘린더를 정하면
    // 열어 둔 가의 기록 창 표가 맞춘 뒤 바로 캘린더로 보이고, 쓸 수 없는 보기는 까닭과 함께 거절한다. 기록(부모와 줄)은 바뀌지 않는다
    { const recsSig = async () => JSON.stringify((await recs(B)).filter(r => r.id === host?.id || r.props?.parent === host?.id).map(r => [r.id, r.updatedAt]).sort());
      await A.evaluate(() => [...document.querySelectorAll('.sheet .rtb .rtv .seg button')].find(e => e.textContent.trim() === '칸반')?.click()); await A.waitForTimeout(1800); await sync(B);
      const tvB = (await kindsOf(B)).find(k => k.id === tk?.id)?.tv;
      ok('가에서 고른 칸반이 나의 표 종류 보기 설정으로 전해진다', tvB?.v === 'board' && tvB?.at > 0, JSON.stringify(tvB)); // 칸반을 나누는 칸은 고르지 않았으니 비어 있고 기본(형식)으로 본다
      const before = await recsSig();
      const sv = await rpc('tools/call', { name: 'set_view', arguments: { parent: host?.id, view: '캘린더', sort: { 속성: '날짜', dir: 1 } } });
      const svBad = await rpc('tools/call', { name: 'set_view', arguments: { parent: host?.id, view: '갤러리' } });
      ok('클로드 창구 set_view: 맞는 보기는 바꾸고, 쓸 수 없는 보기는 까닭과 함께 거절한다', !sv.result?.isError && /보기를 정했습니다: 캘린더/.test(sv.result?.content?.[0]?.text || '') && svBad.result?.isError === true && /쓸 수 있는 보기/.test(svBad.result?.content?.[0]?.text || ''), (sv.result?.content?.[0]?.text || '').slice(0, 90) + ' / ' + (svBad.result?.content?.[0]?.text || '').slice(0, 60));
      await sync(A); await A.waitForTimeout(500);
      ok('클로드가 정한 보기가 맞춘 뒤 열어 둔 가의 기록 창 표에 바로 보인다(캘린더)', (await A.evaluate(() => document.querySelector('.sheet .rtb')?.getAttribute('data-view'))) === 'calendar');
      await sync(B); ok('set_view는 기록을 바꾸지 않는다(부모와 줄의 고친 때가 그대로)', (await recsSig()) === before);
      await A.evaluate(() => [...document.querySelectorAll('.sheet .rtb .rtv .seg button')].find(e => e.textContent.trim() === '표')?.click()); await A.waitForTimeout(1200); }
    // 즐겨찾기: 가에서 표 머리의 별을 누르면 설정의 favs로 나에 전해지고, 나의 옆 메뉴 즐겨찾기 묶음에 보인다(부모를 지우면 조용히 빠지고 실행 취소로 돌아온다)
    await A.evaluate(() => document.querySelector('.sheet .rtb .rtb-h .favb')?.click()); await A.waitForTimeout(1800); await sync(B); await B.waitForTimeout(400);
    const favB = () => B.evaluate(() => [...document.querySelectorAll('.fvg .fv')].map(e => e.querySelector('.fv-t > :first-child').textContent + '|' + e.querySelector('.fv-t small').textContent));
    const setB = await B.evaluate(async () => { const db = await new Promise((res, rej) => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return new Promise(res => { const q = db.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => res(q.result); }); });
    ok('가에서 표에 누른 즐겨찾기가 나의 설정과 옆 메뉴에 전해진다', (setB?.favs || []).some(f => f.t === 'table' && f.kind === tk?.id && f.parent === host?.id) && (await favB()).includes(`회차별 자료|${ht}, 2줄`), JSON.stringify([setB?.favs, await favB()]));
    await A.evaluate(() => [...document.querySelectorAll('.sheet .btns .btn')].find(e => e.textContent.trim() === '삭제')?.click()); await A.waitForTimeout(1800); await sync(B);
    ok('부모를 지우면 나의 즐겨찾기에서 조용히 빠진다', !(await favB()).some(t => t.includes(ht)), (await favB()).join());
    const live = async () => (await recs(B)).filter(r => r.id === host?.id || r.props?.parent === host?.id).length;
    ok('가에서 부모를 지우면 줄도 함께 나에서 사라진다', (await live()) === 0, String(await live()));
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    ok('실행 취소 한 번으로 부모와 줄 둘이 함께 돌아와 나에 전해진다', (await live()) === 3, String(await live()));
    await B.waitForTimeout(300); ok('실행 취소로 부모가 돌아오면 나의 즐겨찾기에도 다시 보인다', (await favB()).includes(`회차별 자료|${ht}, 2줄`), (await favB()).join()); }
  // 자료 넣기: 가에서 빠른 입력의 자료 넣기로 표 파일을 새 종류로 넣으면 종류(원본 파일 이름 포함)와 줄이 나에 전해지고, 실행 취소하면 종류는 지운 종류로, 줄은 지운 기록으로 나에 전해진다.
  // 기록 창의 자료로 만들기로 넣은 기록 안의 표도 부모의 표 목록과 함께 전해진다. 시험용 서버의 다리는 켜 둔 다리(8790)라 계획 창구는 가로채 클로드를 부르지 않는다
  { const fn = `자료 시험 ${tag}.csv`, csv = `이름,산지,가격\n지어낸 레드 ${tag},프랑스,"32,000"\n지어낸 화이트 ${tag},칠레,"18,500"\n지어낸 로제 ${tag},프랑스,"27,000"\n`;
    await A.route('**/api/ingest/plan', r => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: '시험에서는 클로드에게 묻지 않습니다' }) }));
    await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'today'; }); await A.waitForTimeout(400);
    await A.keyboard.press('Meta+k'); await A.waitForSelector('#cap-in');
    await A.evaluate(() => [...document.querySelectorAll('.cap .cap-x .tool')].find(e => e.textContent.includes('자료 넣기'))?.click()); await A.waitForTimeout(400);
    await A.setInputFiles('.ingsh input[type=file]', { name: fn, mimeType: 'text/csv', buffer: Buffer.from(csv) }); await A.waitForTimeout(900);
    // 자료실이 보이면 기본 넣을 곳이 자료실의 새 기록 안의 표라, 이 시험은 새 종류로 바꿔 넣는다(새 기록 안의 표는 아래에서 따로 본다)
    if (!(await A.evaluate(() => document.querySelector('.ingsh .ing-where .dd')?.textContent || '')).includes('새 종류')) { await A.evaluate(() => document.querySelector('.ingsh .ing-where .dd')?.click()); await A.waitForTimeout(300); await A.evaluate(() => [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.trim() === '새 종류')?.click()); await A.waitForTimeout(300); }
    const plan = await A.evaluate(() => ({ ai: document.querySelector('.ingsh .ing-ai')?.textContent || '', go: document.querySelector('.ingsh .ing-go .btn.p')?.textContent || '' }));
    ok('서버가 있으면 클로드에게 묻고, 답하지 못하면 규칙으로 진행한다고 알린다', /시험에서는 클로드에게 묻지 않습니다\. 규칙으로 정한 계획으로 진행합니다/.test(plan.ai) && plan.go === '새 종류를 만들어 3건 추가', JSON.stringify(plan));
    await A.evaluate(() => document.querySelector('.ingsh .ing-go .btn.p')?.click()); await A.waitForTimeout(1800); await sync(B);
    const k = (await kindsOf(B)).find(x => x.origin?.file === fn), rows = (await recs(B)).filter(r => r.kind === k?.id);
    ok('가에서 자료 넣기로 만든 종류와 줄이 나에 전해진다(원본 파일 이름과 함께)', !!k && !k.sub && k.name === `자료 시험 ${tag}` && rows.length === 3 && rows.every(r => r.props.ingest?.f === fn) && rows.some(r => r.title === `지어낸 레드 ${tag}` && Object.values(r.props).includes(32000)), JSON.stringify([k?.name, rows.length, rows[0]?.props]).slice(0, 200));
    await B.evaluate(() => { location.hash = 'today'; }); await B.waitForTimeout(500);
    ok('나의 메뉴에 새 종류가 보인다', await B.evaluate(n => [...document.querySelectorAll('.nav button')].some(e => e.textContent.includes(n)), `자료 시험 ${tag}`));
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    const k2 = (await kindsOf(B)).find(x => x.id === k?.id), rows2 = (await recs(B)).filter(r => r.kind === k?.id);
    ok('실행 취소하면 나에서도 종류가 지운 종류가 되고 줄이 사라진다', k2?.hidden === true && rows2.length === 0, JSON.stringify([k2?.hidden, rows2.length]));
    // 기록 안의 표로
    const ht = `자료 부모 ${tag}`; await rpc('tools/call', { name: 'create_record', arguments: { kind: '자료실', title: ht } }); await sync(A);
    await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'k/artifact'; }); await A.waitForTimeout(600);
    await A.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '리스트')?.click()); await A.waitForTimeout(400);
    await A.evaluate(t => [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === t)?.click(), ht); await A.waitForSelector('.sheet'); await A.waitForTimeout(500);
    await A.evaluate(() => document.querySelector('.sheet .rt-add')?.click()); await A.waitForTimeout(400); await A.evaluate(() => document.querySelector('.pop .rt-data')?.click()); await A.waitForTimeout(400);
    await A.setInputFiles('.sheet .rtabs .ing input[type=file]', { name: `낭독 ${tag}.csv`, mimeType: 'text/csv', buffer: Buffer.from(`회차,낭독한 글\n1,지어낸 산문 ${tag}\n2,지어낸 시 ${tag}\n`) }); await A.waitForTimeout(800);
    await A.evaluate(() => document.querySelector('.sheet .ing .ing-go .btn.p')?.click()); await A.waitForTimeout(1800); await sync(B);
    const host = (await recs(B)).find(r => r.title === ht && r.kind === 'artifact'), tk = (await kindsOf(B)).find(x => x.sub && host?.props.tables?.includes(x.id)), lines = (await recs(B)).filter(r => r.kind === tk?.id);
    ok('가에서 자료로 만든 기록 안의 표가 부모의 표 목록, 줄의 부모와 함께 나에 전해진다', !!tk && tk.origin?.file === `낭독 ${tag}.csv` && lines.length === 2 && lines.every(r => r.props.parent === host?.id) && lines.some(r => r.props.no === 2), JSON.stringify([tk?.name, host?.props.tables, lines.map(r => [r.title, r.props.no])]));
    // 새 기록 안의 표: 빠른 입력에서 자료실의 새 기록 하나와 그 안의 표를 만들면 기록, 표 종류(원본 파일과 그 기록의 id), 줄이 나에 전해진다. 실행 취소도 전해진다
    const rf = `요청 시험 ${tag}.csv`;
    await A.keyboard.press('Escape'); await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'today'; }); await A.waitForTimeout(400);
    await A.keyboard.press('Meta+k'); await A.waitForSelector('#cap-in');
    await A.evaluate(() => [...document.querySelectorAll('.cap .cap-x .tool')].find(e => e.textContent.includes('자료 넣기'))?.click()); await A.waitForTimeout(400);
    await A.setInputFiles('.ingsh input[type=file]', { name: rf, mimeType: 'text/csv', buffer: Buffer.from(`번호,요청일,요청 내용\n1,46352,지어낸 요청 하나 ${tag}\n2,46353,지어낸 요청 둘 ${tag}\n3,46354,지어낸 요청 셋 ${tag}\n`) }); await A.waitForTimeout(900);
    if (!(await A.evaluate(() => document.querySelector('.ingsh .ing-where .dd')?.textContent || '')).includes('새 기록 안에 표로')) { await A.evaluate(() => document.querySelector('.ingsh .ing-where .dd')?.click()); await A.waitForTimeout(300); await A.evaluate(() => [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.includes('새 기록 안에 표로'))?.click()); await A.waitForTimeout(300); }
    await A.evaluate(() => document.querySelector('.ingsh .ing-go .btn.p')?.click()); await A.waitForTimeout(1800); await sync(B);
    const rk = (await kindsOf(B)).find(x => x.origin?.file === rf), rhost = (await recs(B)).find(r => r.id === rk?.origin?.host), rrows = (await recs(B)).filter(r => r.kind === rk?.id);
    ok('가에서 자료실의 새 기록 안에 만든 표가 기록, 표 종류, 줄과 함께 나에 전해진다', !!rk?.sub && rhost?.kind === 'artifact' && rhost.title === `요청 시험 ${tag}` && rhost.props.tables?.includes(rk.id) && rhost.props.ingest?.f === rf && rrows.length === 3 && rrows.every(r => r.props.parent === rhost.id) && rrows.some(r => r.props.date === '2026-11-26'), JSON.stringify([rk?.origin, rhost?.title, rhost?.props.tables, rrows.map(r => [r.title, r.props.date])]).slice(0, 300));
    ok('넣은 뒤 가에서 그 기록의 기록 창이 열린다', (await A.evaluate(() => document.querySelector('.sheet .stitle')?.value)) === `요청 시험 ${tag}`);
    await A.evaluate(() => document.activeElement?.blur()); await A.keyboard.press('Meta+z'); await A.waitForTimeout(1800); await sync(B);
    ok('실행 취소하면 나에서도 새 기록과 줄이 사라진다', !(await recs(B)).some(r => r.id === rhost?.id || r.kind === rk?.id), String((await recs(B)).filter(r => r.kind === rk?.id).length));
    await A.keyboard.press('Escape');
    await A.unroute('**/api/ingest/plan'); }
  // 일정(2026-12-01): 가에서 빠른 입력으로 만든 일정이 날짜, 시간, 만난 사람과 함께 나에 전해지고, 나의 캘린더 주 시간표에 블록으로 보인다(기록은 종류와 표식으로 찾는다)
  { await A.keyboard.press('Escape'); await A.keyboard.press('Escape'); await A.evaluate(() => { location.hash = 'today'; }); await A.waitForTimeout(500);
    await capture(A, `약속: 내일 저녁 7시 지호와 저녁 ${tag}`); await A.waitForTimeout(1500); await sync(B); await B.waitForTimeout(800);
    const tmr = new Date(Date.now() + 9 * 3600 * 1000 + 86400000).toISOString().slice(0, 10), evB = (await recs(B)).find(r => r.kind === 'event' && r.title.includes(tag));
    ok('가에서 빠른 입력으로 만든 일정이 나에 전해진다(날짜, 시간, 만난 사람)', !!evB && evB.props.slot === '19:00~20:00' && evB.props.date === tmr && (evB.props.people || []).includes('지호') && evB.space === 'home', JSON.stringify(evB?.props || null));
    await B.evaluate(() => { localStorage.setItem('jachwi-cal-view', JSON.stringify('week')); location.hash = 'calendar'; }); await B.waitForTimeout(900);
    if (!(await B.$(`.tq-col[data-day="${tmr}"]`))) { await B.evaluate(() => document.querySelector('.cv-nav [aria-label="다음 주"]')?.click()); await B.waitForTimeout(600); }
    ok('나의 캘린더 주 시간표에 그 일정이 블록으로 보인다', await B.evaluate(t => [...document.querySelectorAll('.tq-b')].some(e => (e.getAttribute('aria-label') || '').includes(t)), tag));
    await B.evaluate(() => { localStorage.setItem('jachwi-cal-view', JSON.stringify('month')); location.hash = 'today'; }); }
  console.log(out.join('\n')); console.log(errs.length ? `\n문제 ${errs.length}건: ` + errs.join(' / ') : '\n모두 통과');
  await b.close(); process.exitCode = errs.length ? 1 : 0;
})().catch(e => { console.error('검사 중 오류', e); process.exit(1); });
