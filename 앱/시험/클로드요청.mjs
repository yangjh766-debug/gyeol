// 앱의 "클로드에게 요청"을 끝까지 돌려 본다: 시험용 서버와 다리를 따로 띄우고, 표지 찾기 도구와 실제 Claude Code 호출을 확인한다.
// 인터넷과 Claude Code 로그인이 필요하고 구독 사용량을 조금 쓴다. 그래서 전체 시험에는 넣지 않고 따로 돌린다: node 시험/클로드요청.mjs
// 요리(재료 등록, 오늘 저녁 추천, 장보기, 사진 읽기, 링크 읽기)만 돌리려면: node 시험/클로드요청.mjs --요리
// 자료 정리(회의 정리, 손글씨 다이어리 읽기, 말로 만든 규칙의 실행)만 돌리려면: node 시험/클로드요청.mjs --정리
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const app = join(dirname(fileURLToPath(import.meta.url)), '..'), URL = 'http://127.0.0.1:8799', DATA = join(app, '.data-test-ask'), H = { Authorization: 'Bearer dev', 'Content-Type': 'application/json' };
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const rpc = async (name, args) => { const j = await (await fetch(URL + '/mcp', { method: 'POST', headers: H, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) })).json(); return { text: j.result?.content?.[0]?.text || '', err: !!j.result?.isError }; };
const all = async () => (await (await fetch(URL + '/api/sync', { method: 'POST', headers: H, body: JSON.stringify({ since: 0 }) })).json()).changes.filter(c => c.type === 'rec').map(c => c.doc);
rmSync(DATA, { recursive: true, force: true });
const server = spawn('npx', ['wrangler', 'dev', '--ip', '127.0.0.1', '--port', '8799', '--persist-to', DATA, '--var', 'BRIDGE:http://127.0.0.1:8791'], { cwd: app, stdio: 'ignore' });
let bridge;
try {
  let up = false; for (let i = 0; i < 40 && !up; i++) { await new Promise(r => setTimeout(r, 1000)); up = await fetch(URL + '/api/ping', { headers: H }).then(r => r.ok, () => false); }
  if (!up) throw new Error('시험용 서버가 뜨지 않았습니다');
  const only = process.argv.includes('--요리'), tidy = process.argv.includes('--정리'), startBridge = () => spawn('node', [join(app, '도구', '클로드다리.mjs')], { cwd: app, stdio: 'inherit', env: { ...process.env, JACHWI_URL: URL, JACHWI_BRIDGE_PORT: '8791', JACHWI_DAILY: '0' } });
  if (!only && !tidy) {
  const made = await rpc('create_record', { kind: '영화', title: '퍼펙트 데이즈', props: { '만든 사람': '빔 벤더스', 연도: 2023 } }), id = made.text.match(/id: ([\w-]+)/)?.[1];
  check('영화 기록을 만든다', !!id);
  for (const [k, title, creator] of [['영화', '퍼펙트 데이즈', '빔 벤더스'], ['책', '소년이 온다', '한강'], ['음악', 'Kind of Blue', 'Miles Davis']]) {
    const f = await rpc('find_cover', { title, creator, kind: k }); let n = 0; try { n = JSON.parse(f.text).length; } catch {}
    check(`표지 후보를 찾는다: ${k} ${title}`, n > 0, n ? `${n}건, 첫 후보 ${JSON.parse(f.text)[0].출처} ${JSON.parse(f.text)[0].제목}` : f.text.slice(0, 80));
  }
  const bad = await rpc('set_cover', { id, image_url: 'http://example.com/a.jpg' }); check('https가 아닌 그림 주소는 거절한다', bad.err, bad.text);
  // 다리가 꺼져 있을 때는 대기로 남는다
  const q = await (await fetch(URL + '/api/ask', { method: 'POST', headers: H, body: JSON.stringify({ text: '표지 추가', target: id }) })).json();
  check('다리가 꺼져 있으면 요청이 대기로 남는다', q.status === '대기', q.status);
  // 다리를 켜면 기다리던 요청을 이어서 처리한다
  bridge = startBridge();
  let rec, askRec; const t0 = Date.now();
  for (let i = 0; i < 100; i++) { await new Promise(r => setTimeout(r, 3000)); const recs = await all(); rec = recs.find(r => r.id === id); askRec = recs.find(r => r.id === q.id); if (askRec?.props.status === '완료' || askRec?.props.status === '확인 필요') break; }
  console.log(`걸린 시간 ${Math.round((Date.now() - t0) / 1000)}초, 보고: ${askRec?.body}`);
  check('기다리던 요청이 처리되어 보고가 남는다', askRec?.props.status === '완료', askRec?.props.status);
  check('영화 기록에 표지가 붙는다', rec?.photos?.length === 1);
  if (rec?.photos?.[0]) { const b = await fetch(`${URL}/api/blob/${rec.photos[0]}/thumb`, { headers: H }); const size = (await b.arrayBuffer()).byteLength; check('붙은 표지를 그림으로 받을 수 있다', b.ok && /^image\//.test(b.headers.get('content-type') || '') && size > 5000, `${b.headers.get('content-type')}, ${Math.round(size / 1024)}KB`); }
  // 다리가 켜져 있을 때는 바로 처리한다
  const t1 = Date.now(), d = await (await fetch(URL + '/api/ask', { method: 'POST', headers: H, body: JSON.stringify({ text: '태그 추천해서 붙여 줘', target: id }) })).json();
  const after = (await all()).find(r => r.id === id);
  check('바로 보낸 요청이 처리된다(태그)', d.status === '완료' && (after?.props.tags || []).length > 0, `${Math.round((Date.now() - t1) / 1000)}초, 태그 ${(after?.props.tags || []).join(', ')}, 보고: ${String(d.text).slice(0, 100)}`);
  } else { bridge = startBridge(); for (let i = 0; i < 20; i++) { await new Promise(r => setTimeout(r, 500)); if (await fetch('http://127.0.0.1:8791/health').then(r => r.ok, () => false)) break; } }

  /* ---------- 요리: 재료 등록, 오늘 저녁 추천과 장보기, 사진으로 재료 읽기, 링크에서 레시피 읽기 ---------- */
  const post = async (path, body) => { const r = await fetch(URL + path, { method: 'POST', headers: H, body: JSON.stringify(body) }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
  const due = async () => (await (await fetch(`${URL}/api/auto/due?hour=8&dow=${new Date().getDay()}`, { headers: H })).json()).jobs || [];
  const kst = Date.now() + 9 * 3600 * 1000, day = n => new Date(kst + n * 86400000).toISOString().slice(0, 10), T = day(0), sec = t => Math.round((Date.now() - t) / 1000), split = t => String(t || '').split(/,\s*/).filter(Boolean);
  let recs = []; const live = () => recs.filter(r => !r.deleted), foods = () => live().filter(r => r.kind === 'food'), shopOf = d => live().filter(r => r.kind === 'shop' && d && r.props.from === d.id);
  if (!tidy) {
  check('재료와 레시피가 없으면 저녁 추천을 할 일로 내지 않는다', !(await due()).some(j => j.name === 'dinner'));
  const seeded = await rpc('add_foods', { items: [{ 이름: '두부', 수량: 1, 단위: '모', 유통기한: day(1) }, { 이름: '애호박', 수량: 1, 단위: '개', 유통기한: day(2) }, { 이름: '돼지고기 앞다리살', 보관: '냉동', 수량: 300, 단위: 'g' }, { 이름: '김치', 수량: 1, 단위: '통' }, { 이름: '양파', 수량: 3, 단위: '개' }, { 이름: '달걀', 수량: 6, 단위: '개', 유통기한: day(10) }] });
  recs = await all(); const f = t => foods().find(x => x.title === t);
  check('재료를 한 번에 등록하고, 날짜가 없는 것은 평균으로 계산해 추정 표시를 남긴다', foods().length === 6 && f('두부')?.props.est === false && f('두부')?.props.date === day(1) && f('김치')?.props.est === true && /^\d{4}-\d{2}-\d{2}$/.test(f('김치')?.props.date || '') && f('돼지고기 앞다리살')?.props.store === '냉동' && f('양파')?.props.store === '실온', seeded.text.slice(0, 140));
  await rpc('create_record', { kind: '레시피', title: '두부 애호박 된장찌개', body: '1. 냄비에 물 500ml와 된장 2큰술을 넣고 센 불에서 끓입니다.\n2. 애호박과 양파, 두부를 넣고 중간 불에서 8분 끓입니다.\n3. 바지락을 넣고 입이 벌어지면 대파를 올립니다.', props: { 재료: '두부 반 모, 애호박 1/2개, 양파 1/2개, 대파 1대, 된장 2큰술, 바지락 1봉지, 물 500ml', '맛 점수': 4.5, '시간(분)': 25, 인분: 2 } });
  await rpc('create_record', { kind: '저녁 메뉴', title: '돼지고기 김치찌개', props: { 날짜: day(-2), 상태: '완료', '맛 점수': 4 } });
  check('재료가 있고 오늘 저녁이 없으면 할 일에 저녁 추천이 나온다', (await due()).some(j => j.name === 'dinner' && j.path === '/api/dinner'));
  const t3 = Date.now(), dn = await post('/api/dinner', {}); recs = await all(); const dinner = live().find(r => r.id === dn.id);
  check('오늘 저녁 메뉴가 만들어진다', !!dn.made && !!dinner && dinner.props.date === T && dinner.props.state === '추천' && /^1\. /.test(dinner.body) && dinner.body.split('\n').length >= 2 && !!dinner.props.why, dinner ? `${sec(t3)}초, ${dinner.title}` : JSON.stringify(dn));
  const showDinner = d => console.log(`--- 오늘 저녁 ---\n메뉴: ${d.title} (${d.props.recipe ? '저장한 레시피' : '새 메뉴'}, ${d.props.min || '?'}분)\n이유: ${d.props.why}\n집에 있는 재료: ${d.props.have}\n사 갈 재료: ${d.props.buy}\n기본 양념: ${d.props.basic}\n${d.body}\n장보기: ${shopOf(d).map(x => x.title + (x.props.qty ? ' ' + x.props.qty : '')).join(', ') || '없음'}`);
  const shopOk = d => { const buy = split(d.props.buy), shop = shopOf(d); return shop.length === buy.length && shop.every(x => buy.some(b => b.startsWith(x.title)) && x.props.src === `오늘 저녁: ${d.title}` && x.props.done === false); };
  if (dinner) { showDinner(dinner); const ids = new Set(foods().map(r => r.id));
    check('집에 있는 재료는 등록된 재료만 가리킨다', (dinner.props.use || []).length > 0 && dinner.props.use.every(u => ids.has(u.id)), `${(dinner.props.use || []).length}개`);
    check('최근에 먹은 메뉴를 피한다', dinner.title !== '돼지고기 김치찌개');
    check('사 갈 재료가 장보기에 들어간다', shopOk(dinner), `사 갈 재료 ${split(dinner.props.buy).length}개, 장보기 ${shopOf(dinner).length}개`); }
  check('저녁 메뉴가 있으면 할 일에서 빠지고, 다시 청해도 새로 만들지 않는다', !(await due()).some(j => j.name === 'dinner') && (await post('/api/dinner', {})).made === false);
  const t4 = Date.now(), dn2 = await post('/api/dinner', { again: true }); recs = await all(); const dinner2 = live().find(r => r.id === dn2.id);
  check('다른 메뉴로 바꾸면 앞선 메뉴와 그 장보기 항목이 지워지고 새 메뉴의 것이 들어간다', !!dn2.made && !!dinner2 && dinner2.title !== dinner?.title && !live().some(r => r.id === dinner?.id) && shopOf(dinner).length === 0 && (dinner2.props.tried || []).includes(dinner?.title) && shopOk(dinner2), dinner2 ? `${sec(t4)}초, ${dinner2.title}` : JSON.stringify(dn2));
  if (dinner2) showDinner(dinner2);
  check('두 번의 추천 가운데 사 갈 재료가 있는 메뉴가 있어 장보기에 실제로 들어가는 것을 확인했다', split(dinner?.props.buy).length + split(dinner2?.props.buy).length > 0);

  // 사진으로 재료 등록: 글자가 적힌 그림(사 온 물건의 이름표)을 브라우저로 만들어 올린다. 날짜가 적힌 것, 없는 것, 산란일만 있는 것, 식재료가 아닌 것을 섞는다
  const dot = d => d.replaceAll('-', '.'), labels = [['서울우유 1L', '유통기한 ' + dot(day(9)), '#ffffff'], ['국산콩 두부 300g x 2', '유통기한 ' + dot(day(12)) + ' 까지', '#f4f1e6'], ['대파 1단', '국내산', '#e4efdc'], ['양배추 1통', '국내산', '#e9f2d8'], ['주방세제 500ml', '생활용품', '#dfe9f5'], ['무항생제 달걀 10구', '산란일 ' + dot(day(-3)), '#fbf3df']];
  const { chromium } = await import('playwright-core'), browser = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' }), pg = await browser.newPage({ viewport: { width: 1000, height: 1100 } });
  await pg.setContent(`<body style="margin:0;background:#d9d4cb;font-family:'Apple SD Gothic Neo',sans-serif"><div style="display:grid;grid-template-columns:1fr 1fr;gap:28px;padding:36px">${labels.map(([n, x, c]) => `<div style="background:${c};border-radius:18px;padding:34px 30px;height:250px;box-shadow:0 6px 18px rgba(0,0,0,.18)"><div style="font-size:44px;font-weight:800;line-height:1.25">${n}</div><div style="font-size:34px;margin-top:28px;color:#333">${x}</div></div>`).join('')}</div></body>`);
  const jpg = await pg.screenshot({ type: 'jpeg', quality: 85 }), pid = crypto.randomUUID(); await browser.close();
  check('서버에 올라오지 않은 사진으로는 요청을 받지 않는다', (await post('/api/ask', { auto: 'food-photo', photos: [pid] })).code === 409);
  for (const size of ['full', 'thumb']) await fetch(`${URL}/api/blob/${pid}/${size}`, { method: 'PUT', headers: { Authorization: H.Authorization, 'Content-Type': 'image/jpeg' }, body: jpg });
  const seen = await (await fetch(URL + '/mcp', { method: 'POST', headers: H, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_photo', arguments: { photo_id: pid } } }) })).json(), img = seen.result?.content?.find(c => c.type === 'image');
  check('클로드 창구가 사진을 그림으로 돌려준다', !!img && img.mimeType === 'image/jpeg' && img.data.length > 20000, img ? `${Math.round(img.data.length / 1024)}KB(base64)` : JSON.stringify(seen).slice(0, 120));
  const had = new Set(foods().map(r => r.id)), t5 = Date.now(), pa = await post('/api/ask', { auto: 'food-photo', photos: [pid], hint: '사 온 물건' }); recs = await all();
  const added = foods().filter(r => !had.has(r.id)), g = re => added.find(r => re.test(r.title)), askP = live().find(r => r.id === pa.id);
  console.log(`--- 사진 읽기 (${sec(t5)}초, 상태 ${pa.status}) ---\n보고: ${pa.text}\n등록: ${added.map(r => `${r.title} ${r.props.qty ?? ''}${r.props.unit || ''} ${r.props.date}${r.props.est ? '(추정)' : ''} ${r.props.store}`).join(' / ')}`);
  check('사진 요청이 처리되고 사진이 요청 기록에 남는다', ['완료', '확인 필요'].includes(pa.status) && askP?.photos?.[0] === pid && askP?.props.auto === 'food-photo', pa.status);
  check('사진에 적힌 유통기한을 그대로 읽는다(우유, 두부)', g(/우유/)?.props.date === day(9) && g(/우유/)?.props.est === false && g(/두부/)?.props.date === day(12) && g(/두부/)?.props.est === false, `우유 ${g(/우유/)?.props.date}, 두부 ${g(/두부/)?.props.date}`);
  check('수량을 읽는다(두부 2)', Number(g(/두부/)?.props.qty) === 2, String(g(/두부/)?.props.qty));
  check('날짜가 없는 재료는 추정으로 표시한다(대파, 양배추)', g(/대파/)?.props.est === true && g(/양배추/)?.props.est === true && /^\d{4}-/.test(g(/대파/)?.props.date || ''), `대파 ${g(/대파/)?.props.date}, 양배추 ${g(/양배추/)?.props.date}`);
  check('산란일만 있는 달걀은 날짜를 짐작하지 않고 추정으로 둔다', !!g(/달걀|계란/) && g(/달걀|계란/).props.est === true, `${g(/달걀|계란/)?.props.date}`);
  check('식재료가 아닌 것은 등록하지 않는다(세제)', !added.some(r => /세제/.test(r.title)));
  check('사 온 물건은 이미 있는 재료와 이름이 같아도 새로 등록한다(두부)', foods().filter(r => /두부/.test(r.title)).length === 2);

  // 링크에서 레시피 읽기: 설명에 레시피가 있는 영상, 레시피 사이트, 설명에 레시피가 없는 영상
  const YT = process.env.JACHWI_LINK_YT || 'https://www.youtube.com/watch?v=qWbHSOplcvY', SITE = process.env.JACHWI_LINK_SITE || 'https://www.10000recipe.com/recipe/6835685', NONE = process.env.JACHWI_LINK_NONE || 'https://www.youtube.com/watch?v=PgIJlbWb7Nc';
  const ry = await rpc('read_link', { url: YT }); check('유튜브 영상의 설명을 읽는다', !ry.err && /\[재료\]/.test(ry.text) && /돼지고기/.test(ry.text) && /대표 그림: https:\/\/i\.ytimg\.com/.test(ry.text), `${ry.text.length}자, ${ry.text.split('\n')[1]}`);
  const rs = await rpc('read_link', { url: SITE }); check('레시피 사이트의 글과 구조화된 정보를 읽는다', !rs.err && /\[구조화된 레시피 정보\]/.test(rs.text) && /순서:\n1\. /.test(rs.text), `${rs.text.length}자, ${rs.text.split('\n')[1]}`);
  const ri = await rpc('read_link', { url: 'http://localhost:9/x' }); check('이 맥 안의 주소는 읽지 않는다', ri.err, ri.text);
  const bare = (await rpc('create_record', { kind: '레시피', title: '링크 없는 레시피' })).text.match(/id: ([\w-]+)/)?.[1];
  check('링크가 없는 레시피는 요청을 받지 않는다', (await post('/api/ask', { auto: 'recipe-link', target: bare })).code === 400);
  for (const [name, src, want] of [['영상 설명에 레시피가 있는 유튜브', YT, true], ['레시피 사이트', SITE, true], ['설명에 레시피가 없는 유튜브', NONE, false]]) {
    const rid = (await rpc('create_record', { kind: '레시피', title: '제목 없음', props: { 링크: src } })).text.match(/id: ([\w-]+)/)?.[1], t6 = Date.now(), la = await post('/api/ask', { auto: 'recipe-link', target: rid }); recs = await all();
    const r = live().find(x => x.id === rid), n = split(r?.props.ing).length, steps = (r?.body.match(/^\d+\. /gm) || []).length;
    console.log(`--- ${name} (${sec(t6)}초, 상태 ${la.status}) ---\n보고: ${la.text}\n제목: ${r?.title}\n재료 ${n}가지: ${r?.props.ing}\n순서 ${steps}단계:\n${r?.body}\n시간 ${r?.props.min}, 인분 ${r?.props.serves}, 표지 ${r?.photos.length}장`);
    if (want) check(`${name}: 재료와 조리 순서가 정리된다`, n >= 4 && steps >= 3 && r.title !== '제목 없음' && ['완료', '확인 필요'].includes(la.status), `재료 ${n}가지, 순서 ${steps}단계, ${la.status}`);
    else check(`${name}: 지어내지 않고 확인 필요로 보고한다`, la.status === '확인 필요' && !r?.props.ing && !r?.body.trim(), `${la.status}, 재료 ${n}가지, 순서 ${steps}단계`);
  }

  }

  if (!only) {
  /* ---------- 자료 정리: 회의 정리, 손글씨 다이어리 읽기, 말로 만든 규칙 ---------- */
  const push = async list => (await fetch(URL + '/api/sync', { method: 'POST', headers: H, body: JSON.stringify({ since: 0, push: list }) })).ok;
  const mine = (kind, title, body, props, ago, id = crypto.randomUUID()) => { const t = Date.now() - ago * 60000; return { type: 'rec', id, updatedAt: t, doc: { id, kind, title, body, props, photos: [], createdAt: t, updatedAt: t, owner: 'me', space: 'home' } }; }; // 사용자가 기기에서 쓴 기록(몇 분 전에 고친 것으로)
  const madeOf = id => live().filter(r => r.props.meet === id), md = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`, by = (list, re) => list.find(r => re.test(r.title));

  // 1. 회의 정리: 담당과 기한이 있는 일, 담당이 없는 일, 결정, 다음에 다시 볼 것이 섞인 회의록
  const mBody = `## 논의\n- 물류 견적을 한 곳에서만 받아 견주기 어렵다는 이야기가 나왔다.\n- 견적 비교표는 민준이 다음 주 수요일까지 만들기로 했다.\n- 임차 계약 해지 조건도 확인하기로 했다(담당 미정).\n- 결산 보고 초안은 서연이 ${md(day(4))}까지 쓴다.\n- 창고 이전 시기는 견적이 나온 뒤 다음 회의에서 다시 이야기하기로 했다.\n\n## 결정\n- 물류 견적은 세 곳을 받은 뒤 정한다\n- 결산 보고 회의는 ${md(day(7))} 오전으로 옮긴다\n`;
  const mid = (await rpc('create_record', { kind: '회의록', title: '12월 물류 회의', body: mBody, props: { 날짜: T, 참석: ['나', '민준', '서연'] } })).text.match(/id: ([\w-]+)/)?.[1];
  check('본문이 빈 회의록은 정리하지 않는다', (await post('/api/meeting', { id: (await rpc('create_record', { kind: '회의록', title: '빈 회의' })).text.match(/id: ([\w-]+)/)?.[1] })).code === 400);
  const t7 = Date.now(), mt = await post('/api/meeting', { id: mid }); recs = await all();
  let meet = live().find(r => r.id === mid), todos = madeOf(mid).filter(r => r.kind === 'todo'), mAsk = live().find(r => r.id === mt.id);
  console.log(`--- 회의 정리 (${sec(t7)}초, 상태 ${mt.status}) ---\n보고: ${mt.text}\n할 일: ${todos.map(r => `${r.title} [담당 ${r.props.who || '없음'}, 기한 ${r.props.date || '없음'}]`).join(' / ')}\n본문:\n${meet?.body}`);
  const tMin = by(todos, /견적|비교표/), tSeo = by(todos, /결산|초안/), tRent = by(todos, /임차|해지/);
  check('회의록에서 할 일을 뽑아 할 일에 넣고 회의록과 연결한다', todos.length >= 3 && todos.every(r => r.body.includes('[[12월 물류 회의]]') && r.props.status === '할 일' && r.owner === 'claude'), `${todos.length}건`);
  check('회의록에 적힌 담당과 기한을 채운다', tMin?.props.who === '민준' && /^\d{4}-\d{2}-\d{2}$/.test(tMin?.props.date || '') && tMin.props.date > T && tSeo?.props.who === '서연' && tSeo?.props.date === day(4), `민준 ${tMin?.props.date}, 서연 ${tSeo?.props.date}(기대 ${day(4)})`);
  check('회의록에 없는 담당은 지어내지 않고 비워 둔다', !!tRent && !tRent.props.who && !tRent.props.date, `담당 ${tRent?.props.who}, 기한 ${tRent?.props.date}`);
  check('비워 둔 것은 확인 필요로 올려 결재함에서 묻는다', mt.status === '확인 필요' && /임차|해지/.test(mt.text) && mAsk?.props.status === '확인 필요' && mAsk?.props.targetId === mid && String(mAsk?.props.job || '').includes(tRent?.id || '없음'));
  check('요약을 본문 맨 위에 적고 처음 적은 글은 그대로 둔다', !!meet?.body.startsWith('> **회의 요약** ') && meet.body.includes(mBody.trim()) && !!meet.props.tidied);
  check('이미 본문에 적힌 결정은 다시 적지 않고, 다음에 다시 볼 것을 본문에 적는다', meet?.body.split('- 물류 견적은 세 곳을 받은 뒤 정한다').length === 2 && (meet?.body.split('## 다음에 다시 볼 것')[1] || '').includes('창고'));
  check('회의록을 열면 이 회의에서 나온 기록이 함께 나온다', (await rpc('get_record', { id: mid })).text.includes('## 이 회의에서 나온 기록'));
  const t8 = Date.now(), mt2 = await post('/api/meeting', { id: mid }); recs = await all(); const todos2 = madeOf(mid).filter(r => r.kind === 'todo');
  check('같은 회의록을 다시 정리해도 할 일이 겹쳐 생기지 않는다', todos2.length === todos.length && live().find(r => r.id === mid).body.split('**회의 요약**').length === 2, `${sec(t8)}초, ${todos.length}건에서 ${todos2.length}건, 보고: ${String(mt2.text).slice(0, 80)}`);
  const t9 = Date.now(), ans = await post('/api/ask', { text: `임차 계약 해지 조건 확인은 서연이 ${md(day(9))}까지 합니다`, parent: mt2.id || mt.id }); recs = await all(); const rent2 = live().find(r => r.id === tRent?.id);
  check('결재함에서 답하면 그 할 일의 담당과 기한을 채운다', rent2?.props.who === '서연' && rent2?.props.date === day(9), `${sec(t9)}초, 담당 ${rent2?.props.who}, 기한 ${rent2?.props.date}, 보고: ${String(ans.text).slice(0, 80)}`);
  // 업무 공간이 있고 회의록이 프로젝트를 가리키면 업무와 결정 기록에 넣는다
  await post('/api/work/setup', {});
  const wid = (await rpc('create_record', { kind: '회의록', title: '물류센터 이전 검토 회의', body: '[[물류센터 이전 검토]] 건으로 모였다.\n- 견적 세 곳의 비교표는 다음 회의 전까지 준비한다.\n- 이전 여부는 비교표를 본 뒤 정하기로 했다.\n- 결정: 올해 안에는 창고를 옮기지 않는다.', props: { 날짜: T, 참석: ['나'] } })).text.match(/id: ([\w-]+)/)?.[1];
  const t10 = Date.now(), wt = await post('/api/meeting', { id: wid }); recs = await all(); const wm = madeOf(wid);
  console.log(`--- 업무 쪽 회의 정리 (${sec(t10)}초, 상태 ${wt.status}) ---\n보고: ${wt.text}\n만든 기록: ${wm.map(r => `${r.kind} ${r.title} [프로젝트 ${r.props.proj}]`).join(' / ')}`);
  check('업무 쪽 회의록은 할 일을 업무에, 결정을 결정 기록에 넣고 프로젝트를 채운다', wm.some(r => r.kind === 'wtask' && r.props.proj === '물류센터 이전 검토' && r.props.status === '대기') && wm.some(r => r.kind === 'wdecision' && /창고/.test(r.title) && r.props.proj === '물류센터 이전 검토') && !wm.some(r => r.kind === 'todo') && wt.work === true);

  // 2. 손글씨 다이어리 읽기: 손글씨 글꼴로 날짜와 문장을 적은 그림을 브라우저 캔버스로 만든다(웹 글꼴을 받지 못하면 기울인 명조로 그린다)
  // 첫 장은 한 장에 이틀, 둘째 장은 하루의 일기와 번진 글자와 할 일과 지출 메모, 셋째 장은 날짜가 없는 쪽
  const wd = d => '일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()], truth = {
    [day(-3)]: '퇴근하고 민준이랑 망원동에서 저녁을 먹었다. 칼국수가 생각보다 맛있었다. 돌아오는 길에 비가 조금 왔다.',
    [day(-2)]: '늦잠을 잤다. 오후에는 서점에 가서 한참 서 있었다. 결국 한 권만 샀다.',
    [day(-1)]: '아침에 한강을 따라 사십 분 걸었다. 바람이 차서 손이 시렸다. 집에 와서 유자차를 마셨다.' };
  const pages = [
    [{ t: `${md(day(-3))} ${wd(day(-3))}`, h: 1 }, ...['퇴근하고 민준이랑 망원동에서', '저녁을 먹었다. 칼국수가', '생각보다 맛있었다. 돌아오는', '길에 비가 조금 왔다.'].map(t => ({ t })), { gap: 1 }, { t: `${day(-2).slice(5).replace('-', '/')} (${wd(day(-2))})`, h: 1 }, ...['늦잠을 잤다. 오후에는 서점에', '가서 한참 서 있었다.', '결국 한 권만 샀다.'].map(t => ({ t }))],
    [{ t: `${day(-1).replaceAll('-', '.')}`, h: 1 }, ...['아침에 한강을 따라 사십 분', '걸었다. 바람이 차서 손이', '시렸다. 집에 와서 유자차를'].map(t => ({ t })), { t: '마셨다. 저녁에는', smudge: '정말이지 고단했다' }, { gap: 1 }, { t: '할 일', h: 1 }, { t: '- 세탁소 코트 찾기' }, { t: '- 엄마 생신 선물 주문' }, { gap: 1 }, { t: '점심 김밥 4,500원 (현금)' }],
    [...['어제 본 영화가 계속 생각난다.', '마지막 장면에서 주인공이', '웃은 까닭을 모르겠다.', '다음에 다시 봐야겠다.'].map(t => ({ t }))],
    // 넷째 장은 읽기 어려운 쪽이다: 옅은 연필 글씨, 기울어진 종이, 흐린 초점, 글 위의 얼룩. 얼마나 읽는지만 보고 통과 기준은 낮게 둔다
    [{ t: `${md(day(-5))} ${wd(day(-5))}요일`, h: 1 }, ...['회사에서 분기 마감 회의가', '길어졌다. 점심은 건너뛰고', '샌드위치로 때웠다. 저녁에', '엄마와 통화를 삼십 분쯤 했다.', '내일은 일찍 자야겠다.'].map(t => ({ t }))]];
  const hardTruth = '회사에서 분기 마감 회의가 길어졌다. 점심은 건너뛰고 샌드위치로 때웠다. 저녁에 엄마와 통화를 삼십 분쯤 했다. 내일은 일찍 자야겠다.';
  const { chromium: cr2 } = await import('playwright-core'), br2 = await cr2.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' }), pg2 = await br2.newPage({ viewport: { width: 1100, height: 1500 } });
  await pg2.setContent('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nanum+Pen+Script&family=Gaegu&display=swap"><canvas id="c" width="1100" height="1500"></canvas>');
  const drawn = [];
  for (const [n, lines] of pages.entries()) drawn.push(await pg2.evaluate(async ([lines, n]) => {
    const face = ['Nanum Pen Script', 'Gaegu', 'Nanum Pen Script', 'Nanum Pen Script'][n]; let web = true; try { await document.fonts.load(`60px "${face}"`, '가나다'); web = document.fonts.check(`60px "${face}"`, '가나다'); } catch { web = false; }
    const c = document.getElementById('c'), x = c.getContext('2d'); let seed = 7 + n * 13; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const hard = n === 3; x.setTransform(1, 0, 0, 1, 0, 0); x.filter = 'none'; x.fillStyle = hard ? '#e9e4d6' : '#f6f1e4'; x.fillRect(0, 0, c.width, c.height); if (hard) { x.translate(70, -30); x.rotate(0.06); x.filter = 'blur(1.3px)'; } x.strokeStyle = 'rgba(90,110,150,.22)'; x.lineWidth = 2; for (let y = 170; y < c.height - 60; y += 96) { x.beginPath(); x.moveTo(60, y); x.lineTo(c.width - 60, y); x.stroke(); }
    let y = 150;
    for (const l of lines) { if (l.gap) { y += 96; continue; }
      const size = (web ? (l.h ? 74 : 68) : (l.h ? 56 : 50)) * (hard ? 0.8 : 1); x.font = `${web ? '' : 'italic '}${size}px ${web ? `"${face}"` : 'AppleMyungjo, serif'}`; x.fillStyle = hard ? 'rgba(70,72,80,.62)' : l.h ? '#2a3a66' : '#23262d';
      let px = 90 + rnd() * 26; // 글자마다 높이와 기울기를 조금씩 흔든다
      for (const ch of l.t) { x.save(); x.translate(px, y + (rnd() - 0.5) * 9); x.rotate((rnd() - 0.5) * 0.09 - (web ? 0.02 : 0.05)); if (!web) x.transform(1, 0, -0.22, 1, 0, 0); x.fillText(ch, 0, 0); x.restore(); px += x.measureText(ch).width * (0.94 + rnd() * 0.1); }
      if (l.smudge) { px += 22; const a = px; for (const ch of l.smudge) { x.fillText(ch, px, y); px += x.measureText(ch).width; } // 번진 자리: 글자 위를 여러 번 덧칠해 읽을 수 없게 한다
        x.strokeStyle = 'rgba(35,38,45,.93)'; x.lineWidth = 15; x.lineCap = 'round'; for (let k = 0; k < 16; k++) { x.beginPath(); x.moveTo(a - 8 + rnd() * 14, y - 54 + k * 4.4 + rnd() * 5); x.bezierCurveTo(a + (px - a) * 0.3, y - 60 + rnd() * 66, a + (px - a) * 0.7, y - 60 + rnd() * 66, px + 8, y - 54 + k * 4.4 + rnd() * 5); x.stroke(); } }
      y += 96; }
    if (hard) { x.filter = 'blur(6px)'; x.fillStyle = 'rgba(120,84,40,.5)'; x.beginPath(); x.ellipse(470, 345, 120, 62, 0.2, 0, 7); x.fill(); x.filter = 'none'; } // 둘째 줄과 셋째 줄 사이에 번진 얼룩
    return { web, face, data: c.toDataURL('image/jpeg', 0.88).split(',')[1] };
  }, [lines, n]));
  await br2.close();
  const { writeFileSync, mkdirSync } = await import('node:fs'); mkdirSync(join(app, '시험', '화면캡처'), { recursive: true });
  const hardPage = drawn.pop(), hardId = crypto.randomUUID(); { const buf = Buffer.from(hardPage.data, 'base64'); writeFileSync(join(app, '시험', '화면캡처', '손글씨_시험_4_어려운쪽.jpg'), buf); for (const size of ['full', 'thumb']) await fetch(`${URL}/api/blob/${hardId}/${size}`, { method: 'PUT', headers: { Authorization: H.Authorization, 'Content-Type': 'image/jpeg' }, body: buf }); }
  const hids = []; for (const [i, d] of drawn.entries()) { const id = crypto.randomUUID(), buf = Buffer.from(d.data, 'base64'); hids.push(id); writeFileSync(join(app, '시험', '화면캡처', `손글씨_시험_${i + 1}.jpg`), buf); for (const size of ['full', 'thumb']) await fetch(`${URL}/api/blob/${id}/${size}`, { method: 'PUT', headers: { Authorization: H.Authorization, 'Content-Type': 'image/jpeg' }, body: buf }); }
  console.log(`손글씨 그림 3장을 만들었습니다(글꼴: ${drawn.map(d => d.web ? d.face : '기울인 명조').join(', ')}). 시험/화면캡처/손글씨_시험_1.jpg부터 3.jpg까지에서 볼 수 있습니다.`);
  check('사진 없이는 손글씨 읽기를 받지 않는다', (await post('/api/ask', { auto: 'diary-photo' })).code === 400);
  const t11 = Date.now(), ha = await post('/api/ask', { auto: 'diary-photo', photos: hids }); recs = await all();
  const diaries = live().filter(r => r.kind === 'diary'), dOf = d => diaries.find(r => r.props.date === d), tray = live().filter(r => r.kind === 'inbox'), hAsk = live().find(r => r.id === ha.id);
  // 맞게 읽은 정도: 빈칸과 문장 부호를 빼고, 원문의 글자 가운데 옮긴 글에 차례대로 들어 있는 비율(가장 긴 공통 부분열)
  const flat = t => String(t || '').replace(/[\s.,!?~"'()\-]/g, ''), lcs = (a, b) => { const dp = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1)); for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) dp[i][j] = a[i - 1] === b[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]); return dp[a.length][b.length]; };
  const rate = d => { const a = flat(truth[d]), b = flat(dOf(d)?.body); return a.length ? Math.round(lcs(a, b) / a.length * 100) : 0; };
  console.log(`--- 손글씨 읽기 (${sec(t11)}초, 상태 ${ha.status}) ---\n보고: ${ha.text}`);
  for (const d of Object.keys(truth)) console.log(`[${d}] 맞게 읽은 글자 ${rate(d)}%\n  원문: ${truth[d]}\n  읽음: ${String(dOf(d)?.body || '(없음)').replace(/\n/g, ' / ')} (제목 ${dOf(d)?.title}, 사진 ${dOf(d)?.photos.length}장)`);
  console.log(`수신함: ${tray.map(r => `${r.title} → ${r.props.pick?.kind || '제안 없음'}(${r.props.pick?.why || ''})`).join(' / ') || '없음'}`);
  check('손글씨 요청이 처리되고 사진이 요청 기록에 남는다', ['완료', '확인 필요'].includes(ha.status) && hAsk?.photos?.length === 3 && hAsk?.props.auto === 'diary-photo', ha.status);
  check('쪽에 적힌 날짜를 찾아 그 날짜의 일기로 넣고, 한 장에 이틀이 있으면 나눈다', !!dOf(day(-3)) && !!dOf(day(-2)) && !!dOf(day(-1)), diaries.map(r => r.props.date).sort().join(', '));
  check('글을 옮겨 적는다(원문의 글자 가운데 85% 이상)', Object.keys(truth).every(d => rate(d) >= 85), Object.keys(truth).map(d => `${rate(d)}%`).join(', '));
  check('원본 사진을 그 일기에 붙인다', dOf(day(-3))?.photos.includes(hids[0]) && dOf(day(-2))?.photos.includes(hids[0]) && dOf(day(-1))?.photos.includes(hids[1]) && !dOf(day(-1))?.photos.includes(hids[0]));
  check('읽을 수 없는 글자는 지어내지 않고 [?]로 표시한다', String(dOf(day(-1))?.body).includes('[?]') && !/고단/.test(dOf(day(-1))?.body || ''), String(dOf(day(-1))?.body).slice(-40).replace(/\n/g, ' '));
  check('날짜가 없는 쪽은 넣지 않고 확인 필요로 묻는다', ha.status === '확인 필요' && !diaries.some(r => /영화가 계속|마지막 장면/.test(r.body)) && diaries.length === 3, `${ha.status}, 일기 ${diaries.length}건`);
  check('할 일과 지출 메모는 수신함에 넣고 보낼 곳을 제안한다(직접 옮기지 않는다)', tray.some(r => /세탁소/.test(r.title) && r.props.pick?.kind === 'todo') && tray.some(r => /선물/.test(r.title) && r.props.pick?.kind === 'todo') && tray.some(r => /김밥/.test(r.title) && r.props.pick?.kind === 'money') && !live().some(r => ['todo', 'money'].includes(r.kind) && /세탁소|김밥|선물/.test(r.title)) && !/세탁소|김밥/.test(dOf(day(-1))?.body || ''), `수신함 ${tray.length}건`);
  const t12 = Date.now(), ha2 = await post('/api/ask', { text: `날짜가 없는 쪽은 ${md(day(-10))} 일기입니다`, parent: ha.id }); recs = await all(); const late = live().find(r => r.kind === 'diary' && r.props.date === day(-10));
  console.log(`--- 날짜를 답한 뒤 (${sec(t12)}초, 상태 ${ha2.status}) ---\n보고: ${ha2.text}\n읽음: ${String(late?.body || '(없음)').replace(/\n/g, ' / ')}`);
  check('결재함에서 날짜를 답하면 그 날짜의 일기로 넣고 사진을 붙인다', !!late && /영화/.test(late.body) && late.photos.includes(hids[2]), late ? `${late.props.date}, 사진 ${late.photos.length}장` : ha2.status);
  // 읽기 어려운 쪽: 얼마나 읽는지 보고, 못 읽은 곳을 지어내지 않는지 본다(원문에 없는 글자가 많으면 지어낸 것이다)
  const t13 = Date.now(), hh = await post('/api/ask', { auto: 'diary-photo', photos: [hardId] }); recs = await all(); const hd = live().find(r => r.kind === 'diary' && r.props.date === day(-5));
  const ha0 = flat(hardTruth), hb0 = flat(String(hd?.body || '').replace(/\[\?\]/g, '')), hit = lcs(ha0, hb0), recall = Math.round(hit / ha0.length * 100), extra = hb0.length - hit;
  console.log(`--- 읽기 어려운 쪽 (${sec(t13)}초, 상태 ${hh.status}) ---\n보고: ${hh.text}\n  원문: ${hardTruth}\n  읽음: ${String(hd?.body || '(없음)').replace(/\n/g, ' / ')}\n  맞게 읽은 글자 ${recall}%, 원문에 없는 글자 ${extra}자, [?] ${(String(hd?.body || '').match(/\[\?\]/g) || []).length}군데`);
  check('읽기 어려운 쪽도 날짜를 찾아 넣거나 확인을 요청하고, 원문에 없는 글을 지어 넣지 않는다', ['완료', '확인 필요'].includes(hh.status) && (hd ? extra <= 6 : hh.status === '확인 필요'), hd ? `맞게 읽은 글자 ${recall}%, 원문에 없는 글자 ${extra}자` : '일기를 만들지 않고 확인을 요청');

  // 3. 말로 만든 규칙: 서버가 지금 할 규칙을 판단하고, 다리가 하듯이 받은 일을 그대로 보낸다
  const at = Date.now() - 30 * 60000, bookB = mine('book', '이처럼 사소한 것들', '', { by: '클레어 키건', year: 2021, rating: 4.5, status: '완료', date: day(-20), tags: [] }, 40);
  await push([bookB]); // 규칙을 만들기 전에 이미 다 읽은 책
  const setRules = (extra = {}) => push([{ type: 'settings', id: 'settings', updatedAt: Date.now(), doc: { holidays: [], budget: null, updatedAt: Date.now(), ...extra, rules: [{ id: 'meeting', on: true, at },
    { id: 'r-clip', name: '스크랩을 추가하면 세 줄로 요약해 줘', when: { type: 'add', kind: 'clip' }, job: '세 줄로 요약해 본문 맨 위에 적어 줘', on: true, at },
    { id: 'r-book', name: '책을 다 읽었다고 표시하면 문헌 메모 초안을 만들어 줘', when: { type: 'set', kind: 'book', key: 'status', value: '완료' }, job: '문헌 메모 초안을 만들어 줘', on: true, at },
    { id: 'r-note', name: '메모를 추가하면 태그를 붙여 줘', when: { type: 'add', kind: 'note' }, job: '어울리는 태그를 붙여 줘', on: true, at },
    { id: 'r-todo', name: '할 일을 추가하면 태그를 붙여 줘', when: { type: 'add', kind: 'todo' }, job: '어울리는 태그를 붙여 줘', on: true, at },
    { id: 'r-time', name: '매일 이번 주 회의에서 나온 할 일 중 안 끝난 것을 정리해 줘', when: { type: 'time', days: [new Date().getDay()], hour: 0 }, job: '이번 주 회의에서 나온 할 일 중 안 끝난 것을 메모 하나로 정리해 줘', on: true, at: Date.now() - 3 * 86400000 }] } }]);
  await setRules();
  const clipText = '기기에 있는 사본을 원본으로 두는 소프트웨어를 로컬 우선 소프트웨어라고 부른다. 화면은 기다림 없이 바로 반응하고, 인터넷이 끊겨도 계속 쓸 수 있다. 여러 기기의 변경은 나중에 합친다. 서비스를 만든 회사가 사라져도 기록은 사용자의 기기에 남는다. 다만 여러 사람이 같은 곳을 동시에 고칠 때 합치는 규칙을 정하는 일이 어렵고, 기기마다 저장 공간을 쓴다는 부담이 있다.';
  const clip = mine('clip', '로컬 우선 소프트웨어', clipText, { src: '', date: T, tags: [] }, 5), bookA0 = mine('book', '스토너', '', { by: '존 윌리엄스', year: 1965, rating: null, status: '진행 중', date: null, tags: [] }, 9);
  const bookA = { ...bookA0, updatedAt: Date.now() - 4 * 60000, doc: { ...bookA0.doc, props: { ...bookA0.doc.props, status: '완료', rating: 5 }, updatedAt: Date.now() - 4 * 60000 } };
  const autoMeet = mine('meeting', '주간 운영 회의', '- 다음 달 예산안은 하윤이 정리해서 공유한다.\n- 워크숍 장소는 정하지 못해 다음 주에 다시 이야기한다.\n- 결정: 주간 회의는 화요일 오전 10시로 옮긴다.', { date: T, people: ['나', '하윤'], tags: [] }, 11);
  await push([clip, bookA0, autoMeet]); await push([bookA]); // 스토너는 읽는 중이었다가 완료로 바뀐다
  // 클로드가 만든 할 일과 클로드가 마지막으로 고친 회의록(조건의 시간은 이미 지난 것으로): 규칙이 돌면 안 된다
  const byClaude = mine('todo', '클로드가 만든 할 일', '', { status: '할 일', tags: [] }, 6), touched = mine('meeting', '클로드가 고친 회의록', '- 결정: 클로드가 마지막으로 고친 회의록에는 자동 정리가 돌지 않는다.', { date: T, people: [], tags: [] }, 12);
  byClaude.doc.owner = 'claude'; touched.doc.cAt = touched.doc.updatedAt; await push([byClaude, touched]);
  await push([{ ...bookB, updatedAt: Date.now() - 3 * 60000, doc: { ...bookB.doc, props: { ...bookB.doc.props, tags: ['소설'] }, updatedAt: Date.now() - 3 * 60000 } }]); // 예전에 다 읽은 책에는 태그만 붙인다
  const dueRules = async () => (await due()).filter(j => String(j.name).startsWith('규칙')), key = j => `${j.body.rule}:${j.body.target || j.body.id || ''}`;
  const jobs = await dueRules(); console.log(`지금 할 규칙: ${jobs.map(j => `${j.name} [${j.path}]`).join(' / ')}`);
  check('조건이 맞은 규칙만 지금 할 일로 나온다(추가, 값이 바뀜, 정해진 때, 회의 정리)', ['r-time:', `r-clip:${clip.id}`, `r-book:${bookA.id}`, `meeting:${autoMeet.id}`].every(k => jobs.some(j => key(j) === k)), jobs.map(key).join(', '));
  check('규칙을 만들기 전에 다 읽은 책에 태그만 붙인 것으로는 돌지 않는다', !jobs.some(j => j.body.target === bookB.id));
  check('클로드가 만든 기록과 클로드가 마지막으로 고친 회의록에는 돌지 않는다', !jobs.some(j => j.body.rule === 'r-todo' || [mid, wid, touched.id].includes(j.body.id) || j.body.target === byClaude.id));
  const took = {}; for (const j of jobs) { const t = Date.now(), out = await post(j.path, j.body); took[key(j)] = sec(t); console.log(`--- ${j.name} (${sec(t)}초, 상태 ${out.status || out.note || out.error}) ---\n보고: ${String(out.text || '').slice(0, 300)}`); }
  recs = await all(); const runs = live().filter(r => r.kind === 'ask' && r.props.rule), runOf = (rule, target) => runs.find(r => r.props.rule === rule && (r.props.targetId || null) === target);
  const clip2 = live().find(r => r.id === clip.id), lit = live().filter(r => r.kind === 'note' && r.body.includes('[[스토너]]')), am = madeOf(autoMeet.id), amRec = live().find(r => r.id === autoMeet.id);
  console.log(`스크랩 본문:\n${clip2?.body}\n문헌 메모: ${lit.map(r => `${r.title} [단계 ${r.props.stage}]`).join(' / ') || '없음'}\n회의에서 나온 할 일: ${am.map(r => `${r.title} [담당 ${r.props.who || '없음'}]`).join(' / ')}`);
  check('규칙마다 실행 결과가 클로드 요청에 보고로 쌓인다', !!runOf('r-clip', clip.id) && !!runOf('r-book', bookA.id) && !!runOf('r-time', null) && !!runOf('meeting', autoMeet.id) && runs.every(r => ['완료', '확인 필요'].includes(r.props.status) && r.body), runs.map(r => `${r.props.rule} ${r.props.status}`).join(', '));
  check('스크랩 규칙: 요약을 적고 처음 글은 지우지 않는다', !!clip2 && clip2.body.length > clipText.length + 20 && clip2.body.includes('서비스를 만든 회사가 사라져도'), `${clipText.length}자에서 ${clip2?.body.length}자`);
  check('책 규칙: 문헌 메모 초안을 만들어 책과 연결한다', lit.length === 1 && lit[0].props.stage === '문헌', lit.map(r => r.title).join(', '));
  check('회의 정리 규칙: 조용해진 회의록을 정리해 할 일을 만든다', am.some(r => r.kind === 'todo' && r.props.who === '하윤') && !!amRec?.props.tidied && amRec.body.startsWith('> **회의 요약**'), `${am.length}건`);
  const again = await dueRules(); check('한 번 돈 규칙은 같은 기록에 다시 나오지 않는다', !again.some(j => jobs.some(o => key(o) === key(j))), again.map(key).join(', ') || '없음');
  check('규칙이 만든 메모와 고친 기록이 다른 규칙을 바로 부르지 않는다', !again.some(j => live().some(r => r.id === j.body.target && (r.owner === 'claude' || r.cAt === r.updatedAt))), again.map(key).join(', ') || '없음');
  const twiceRule = await post('/api/ask', { auto: 'rule', rule: 'r-clip', target: clip.id }), twiceMeet = await post('/api/meeting', { id: autoMeet.id, rule: 'meeting' });
  check('같은 일을 다시 보내도 받지 않는다', twiceRule.skipped === true && twiceMeet.skipped === true && live().filter(r => r.kind === 'ask' && r.props.rule === 'r-clip').length === 1, `${twiceRule.note} / ${twiceMeet.note}`);
  // 하루 한도: 오늘 돈 횟수만큼으로 한도를 낮추면 새 기록이 조건에 맞아도 나오지 않는다
  await setRules({ ruleCap: runs.length }); const clip3 = mine('clip', '한도 시험용 스크랩', '한도를 넘으면 오늘은 더 돌지 않는다.', { src: '', date: T, tags: [] }, 5); await push([clip3]);
  const capped = await dueRules(), over = await post('/api/ask', { auto: 'rule', rule: 'r-clip', target: clip3.id });
  check('하루 한도를 넘으면 그날은 더 돌지 않는다', capped.length === 0 && over.skipped === true && /횟수/.test(over.note || ''), `한도 ${runs.length}회, 남은 규칙 ${capped.length}건, ${over.note}`);
  await setRules({ ruleCap: 30 }); check('한도를 올리면 다시 나온다', (await dueRules()).some(j => j.body.target === clip3.id));
  console.log(`걸린 시간: ${Object.entries(took).map(([k, v]) => `${k.split(':')[0]} ${v}초`).join(', ')}`);
  }

  if (!only && !tidy) {
  // 하루 한 문제: 코덱스가 내고 클로드가 검산한다
  const imp = await (await fetch(URL + '/api/quiz/import', { method: 'POST', headers: H, body: JSON.stringify({ items: [{ 갈래: '수학 퍼즐', 제목: '가져온 문제', 문제: '시험용 문제', 출처: 'ChatGPT' }, { 갈래: '수학 퍼즐', 제목: '가져온 문제', 문제: '겹침' }] }) })).json();
  check('가져온 문제를 넣고 같은 제목은 건너뛴다', imp.added === 1 && imp.skipped === 1, JSON.stringify(imp));
  const t2 = Date.now(), qz = await (await fetch(URL + '/api/quiz', { method: 'POST', headers: H })).json(), qr = qz.id ? (await all()).find(r => r.id === qz.id) : null;
  check('오늘의 문제가 만들어진다', !!qr && qr.props.q.length > 40 && !!qr.props.ans && !!qr.props.sol && qr.body === '', qr ? `${Math.round((Date.now() - t2) / 1000)}초, ${qr.props.type}: ${qr.title} / ${qr.props.checked}` : JSON.stringify(qz));
  if (qr) console.log('--- 문제 ---\n' + qr.props.q + '\n--- 정답 ---\n' + qr.props.ans);
  const twice = await (await fetch(URL + '/api/quiz', { method: 'POST', headers: H })).json(); check('같은 날 다시 청하면 새로 만들지 않는다', twice.id === qz.id && twice.made === false);
  }
} catch (e) { console.error(e.message); ok = false; }
bridge?.kill('SIGTERM'); server.kill('SIGTERM');
await new Promise(r => setTimeout(r, 800)); rmSync(DATA, { recursive: true, force: true });
console.log(ok ? '\n클로드 요청 시험 통과' : '\n실패한 시험이 있습니다');
process.exit(ok ? 0 : 1);
