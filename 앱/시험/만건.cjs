// 기록 1만 건에서 표가 버티는지 잰다
const { chromium } = require('playwright-core');
(async () => {
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' }), p = await ctx.newPage();
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto((process.env.JACHWI_URL || 'http://127.0.0.1:8799/') + '#settings'); await p.waitForSelector('.set');
  const t0 = Date.now();
  await p.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '자료').click(); }); await p.waitForTimeout(300); // 속도 테스트는 설정의 자료 묶음에 있다
  await p.evaluate(() => { [...document.querySelectorAll('button')].find(e => e.textContent.includes('1만 건 추가')).click(); });
  await p.waitForFunction(() => location.hash.includes('stress') && document.querySelectorAll('.tr[data-id]').length > 10, null, { timeout: 60000 });
  console.log('1만 건 넣고 표가 뜰 때까지', Date.now() - t0, '밀리초, 그려진 줄', await p.evaluate(() => document.querySelectorAll('.tr[data-id]').length));
  const time = async (label, fn) => { const ms = await p.evaluate(async fn => { const f = new Function('return (' + fn + ')')(); const t = performance.now(); await f(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return Math.round(performance.now() - t); }, fn.toString()); console.log(label, ms, '밀리초'); return ms; };
  await time('별점 순으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '별점').click(); });
  await time('제목 순으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '제목').click(); });
  await time('맨 아래 근처로 스크롤', () => { const m = document.getElementById('main'); m.scrollTop = m.scrollHeight * 0.9; });
  console.log('스크롤 뒤 그려진 줄', await p.evaluate(() => document.querySelectorAll('.tr[data-id]').length), '첫 줄:', await p.evaluate(() => document.querySelector('.tr[data-id] .ti')?.textContent));
  // 연속 스크롤 동안의 프레임 간격
  const frames = await p.evaluate(() => new Promise(res => { const m = document.getElementById('main'), gaps = []; let last = performance.now(), n = 0; m.scrollTop = 0; const step = () => { const now = performance.now(); gaps.push(now - last); last = now; m.scrollTop += 900; if (++n < 90) requestAnimationFrame(step); else res(gaps.slice(2)); }; requestAnimationFrame(step); }));
  const sorted = [...frames].sort((a, b) => a - b);
  console.log('연속 스크롤 90프레임: 중앙값', sorted[45].toFixed(1), '밀리초, 가장 느린 프레임', sorted[sorted.length - 1].toFixed(1), '밀리초, 33밀리초 넘는 프레임', frames.filter(x => x > 33).length, '개');
  await time('칸 하나 고치기(별점)', () => { const c = document.querySelector('.tr[data-id] .ce'); const all = [...document.querySelectorAll('.tr[data-id] button.ce')].find(e => e.querySelector('.stars,.emp')); const r = all.firstElementChild.getBoundingClientRect(); all.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * 0.5, detail: 1 })); });
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(400);
  await time('오늘 화면에서 영화로 이동(1만 건이 든 상태)', () => { location.hash = 'k/movie'; });
  // 캘린더: 날짜별 색인은 판마다 한 번 만들고, 달을 넘길 때는 꺼내기만 한다(calendar.ts, store.ts의 calNow)
  await time('캘린더 열기(1만 건이 든 상태, 날짜별 색인 만들기 포함)', () => { location.hash = 'calendar'; });
  const cm = []; for (let i = 0; i < 4; i++) cm.push(await time('캘린더: 다음 달로 넘기기', () => { document.querySelector('.cv-nav [aria-label="다음 달"]').click(); }));
  if (Math.max(...cm) > 400) { console.error('캘린더에서 달을 넘기는 데 너무 오래 걸립니다'); process.exitCode = 1; }
  await p.reload(); const t1 = Date.now(); await p.waitForSelector('.app'); console.log('1만 건이 든 채로 다시 열기', Date.now() - t1, '밀리초');
  // 검색: 1만 건에서 글자를 하나씩 칠 때마다 결과가 다시 그려질 때까지
  await p.evaluate(() => { location.hash = 'search'; }); await p.waitForSelector('#search-in'); await p.waitForTimeout(300);
  const typeTo = text => p.evaluate(async text => { const el = document.getElementById('search-in'), set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set, t = performance.now(); set.call(el, text); el.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return performance.now() - t; }, text);
  const first = await typeTo('시'), steps = []; for (const q of ['시험', '시험 ', '시험 기', '시험 기록', '시험 기록 0', '시험 기록 00', '시험 기록 000', '시험 기록 0004', '시험 기록 00042']) steps.push(await typeTo(q));
  const ss = [...steps].sort((a, b) => a - b), found = await p.evaluate(() => [document.querySelector('.head .sub')?.textContent, document.querySelector('.sr b')?.textContent, document.querySelectorAll('.sr mark').length]);
  console.log('검색: 첫 글자(찾을 글 만들기 포함)', first.toFixed(1), '밀리초, 이어서 칠 때 중앙값', ss[4].toFixed(1), '밀리초, 가장 느린 것', ss[ss.length - 1].toFixed(1), '밀리초.', found[0], '첫 결과:', found[1], '강조', found[2], '곳');
  if (found[1] !== '시험 기록 00042' || !found[2]) { console.error('검색 결과가 기대와 다릅니다'); process.exitCode = 1; }
  await typeTo('시험'); await time('검색 결과를 종류별로 바꾸기(1만 건이 걸린 상태)', () => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '종류별').click(); });
  await time('검색에서 기간을 올해로 좁히기', () => { document.querySelector('.srch .bar .dd.tool').click(); }); await p.evaluate(() => { [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.trim() === '올해')?.click(); }); await p.waitForTimeout(200);
  // 롤업: 이 브라우저의 저장소에 계산 칸을 직접 넣는다. 묶음 여덟 개가 1만 건을 속성으로 모으는 표와, 1만 줄마다 같은 날의 기록 수를 기간으로 모으는 칸
  await p.evaluate(async () => {
    const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['kinds', 'recs'], 'readwrite'), ks = tx.objectStore('kinds'), rs = tx.objectStore('recs');
    const stress = await new Promise(res => { const q = ks.get('stress'); q.onsuccess = () => res(q.result); }), by = { prop: 'by' };
    ks.put({ ...stress, rollups: [{ key: 'ru-day', name: '같은 날 기록', from: 'stress', link: { start: 'date', end: 'date', date: 'date' }, fn: 'count' }] });
    ks.put({ id: 'stressg', name: '속도 테스트 묶음', group: '내 종류', cover: 'none', views: ['table'], props: [], updatedAt: 0, rollups: [{ key: 'n', name: '기록 수', from: 'stress', link: by, fn: 'count' }, { key: 'left', name: '남은 기록', from: 'stress', link: by, fn: 'count', where: [{ key: 'status', op: 'not', value: '@done' }] }, { key: 'avg', name: '평균 별점', from: 'stress', link: by, fn: 'avg', of: 'rating' }, { key: 'max', name: '최근 날짜', from: 'stress', link: by, fn: 'max', of: 'date' }, { key: 'rate', name: '완료율', from: 'stress', link: by, fn: 'rate' }] });
    [...'가나다라마바사아'].forEach((c, i) => rs.put({ id: 'sg' + i, kind: 'stressg', title: '만든 사람 ' + c, body: '', props: {}, photos: [], createdAt: i, updatedAt: 1, owner: 'me', space: 'home', sample: true }));
    await new Promise(res => { tx.oncomplete = res; });
  });
  await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(400);
  await time('롤업: 묶음 표 열기(묶음 8개가 1만 건을 모아 칸 5개 계산)', () => { location.hash = 'k/stressg'; });
  const g = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id]')].slice(0, 1).map(e => e.textContent).join(' | ')); console.log('묶음 표 첫 줄:', g);
  if (!/1,250/.test(g) || !/%/.test(g)) { console.error('묶음 표의 계산 칸 값이 기대와 다릅니다'); process.exitCode = 1; }
  await time('롤업: 1만 줄 표 열기(줄마다 계산 칸 하나, 1만 건을 기간으로 모음)', () => { location.hash = 'k/stress'; });
  const frames2 = await p.evaluate(() => new Promise(res => { const m = document.getElementById('main'), gaps = []; let last = performance.now(), n = 0; m.scrollTop = 0; const step = () => { const now = performance.now(); gaps.push(now - last); last = now; m.scrollTop += 900; if (++n < 90) requestAnimationFrame(step); else res(gaps.slice(2)); }; requestAnimationFrame(step); }));
  const s2 = [...frames2].sort((a, b) => a - b);
  console.log('롤업: 계산 칸이 있는 표의 연속 스크롤 90프레임: 중앙값', s2[45].toFixed(1), '밀리초, 가장 느린 프레임', s2[s2.length - 1].toFixed(1), '밀리초, 33밀리초 넘는 프레임', frames2.filter(x => x > 33).length, '개, 계산 칸이 그려진 줄', await p.evaluate(() => document.querySelectorAll('.tr[data-id] .ru').length));
  await time('롤업: 계산 칸이 있는 표에서 칸 하나 고치기(별점, 1만 건 다시 계산)', () => { const all = [...document.querySelectorAll('.tr[data-id] button.ce')].find(e => e.querySelector('.stars,.emp')); const r = all.firstElementChild.getBoundingClientRect(); all.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * 0.5, detail: 1 })); });
  await time('롤업: 계산 칸의 숫자를 눌러 기록 목록 열기', () => { document.querySelector('.tr[data-id] .ru').click(); });
  console.log('열린 목록:', await p.evaluate(() => document.querySelector('.drill .dr-h')?.textContent || '열리지 않음')); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  // 관계 색인: 1만 건이 속성(만든 사람)으로 묶음 여덟 개에, 기간(같은 날)으로 서로 이어진 상태에서 온톨로지와 기록 창의 관계 칸을 연다
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(400);
  await time('관계: 온톨로지 화면 열기(1만 건으로 관계 색인 만들기 포함)', () => { location.hash = 'ontology'; }); await p.waitForTimeout(300);
  // 온톨로지는 실체 보기로 처음 열린다(world.ts). 그 화면이 뜨는지 본 뒤 구조 보기로 바꿔 예전처럼 종류 점과 관계 줄을 센다
  const world = await p.evaluate(() => [!!document.querySelector('.wm, .empty'), document.querySelectorAll('.wm .zc').length]); console.log('온톨로지 실체 보기: 화면', world[0] ? '뜸' : '안 뜸', '점', world[1]);
  if (!world[0]) { console.error('온톨로지의 실체 보기가 뜨지 않았습니다'); process.exitCode = 1; }
  await time('관계: 온톨로지를 구조 보기로 바꾸기', () => { [...document.querySelectorAll('.head button')].find(b => b.textContent.trim() === '구조')?.click(); }); await p.waitForTimeout(300);
  const onto = await p.evaluate(() => [document.querySelector('.head .sub')?.textContent, document.querySelectorAll('.on-n').length, document.querySelectorAll('.onto-r').length]); console.log('온톨로지:', onto.join(', '));
  if (!onto[1]) { console.error('온톨로지에 점이 없습니다'); process.exitCode = 1; }
  await p.evaluate(() => { location.hash = 'k/stressg'; }); await p.waitForTimeout(500);
  await time('관계: 기록 창 열기(1,250건이 가리키는 기록)', () => { document.querySelector('.tr[data-id] .c.ti')?.click(); }); await p.waitForTimeout(300);
  await time('관계: 기록 창의 관계 칸 펴기', () => { document.querySelector('.sheet .rel summary')?.click(); });
  const relLine = await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || '없음'); console.log('관계 칸:', relLine); if (!/1,?250/.test(relLine)) { console.error('관계 칸의 건수가 기대와 다릅니다'); process.exitCode = 1; }
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await time('관계: 사람과 장소 화면 열기', () => { location.hash = 'people'; });
  // 지식 표: 메모, 스크랩, 책, 자료실 1만 건을 이 브라우저의 저장소에 직접 넣고(서버와 맞추지 않는다) 지식 표를 열고, 정렬하고, 스크롤한다. 끝나면 지운다
  await p.evaluate(async () => {
    const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['recs'], 'readwrite'), rs = tx.objectStore('recs'), K = ['note', 'clip', 'book', 'artifact'];
    for (let i = 0; i < 10000; i++) rs.put({ id: 'kx' + i, kind: K[i % 4], title: '지식 ' + String(i).padStart(5, '0'), body: i % 3 ? `[[지식 ${String((i * 7) % 10000).padStart(5, '0')}]]` : '', props: { status: i % 4 === 1 ? ['읽을 것', '읽는 중', '읽음'][i % 3] : null, prio: ['높음', '보통', '낮음'][i % 3], date: `2026-${String(1 + i % 12).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`, tags: ['시험용'] }, photos: [], createdAt: 1000 + i, updatedAt: 1, owner: 'me', space: 'home', sample: true });
    await new Promise(res => { tx.oncomplete = res; });
  });
  await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(400);
  await time('지식 표: 1만 건 열기(관계 색인과 계산 칸 포함)', () => { location.hash = 'know'; });
  const kn = await p.evaluate(() => [document.querySelector('.head .sub')?.textContent, document.querySelectorAll('.tr[data-id]').length]); console.log('지식 표:', kn.join(', 그려진 줄 '));
  if (!/10,0\d\d건/.test(kn[0] || '')) { console.error('지식 표의 건수가 기대와 다릅니다'); process.exitCode = 1; }
  await time('지식 표: 연결 수로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '연결 수').click(); });
  await time('지식 표: 제목으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '제목').click(); });
  await time('지식 표: 준비된 보기(연결이 없는 메모)', () => { [...document.querySelectorAll('.lz .chip')].find(e => e.textContent.startsWith('연결이 없는 메모')).click(); });
  await p.evaluate(() => { [...document.querySelectorAll('.lz .chip')].find(e => e.textContent.trim() === '전체').click(); }); await p.waitForTimeout(300);
  const frames3 = await p.evaluate(() => new Promise(res => { const m = document.getElementById('main'), gaps = []; let last = performance.now(), n = 0; m.scrollTop = 0; const step = () => { const now = performance.now(); gaps.push(now - last); last = now; m.scrollTop += 900; if (++n < 90) requestAnimationFrame(step); else res(gaps.slice(2)); }; requestAnimationFrame(step); }));
  const s3 = [...frames3].sort((a, b) => a - b);
  console.log('지식 표: 연속 스크롤 90프레임: 중앙값', s3[45].toFixed(1), '밀리초, 가장 느린 프레임', s3[s3.length - 1].toFixed(1), '밀리초, 33밀리초 넘는 프레임', frames3.filter(x => x > 33).length, '개');
  await p.evaluate(async () => { const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['recs'], 'readwrite'), rs = tx.objectStore('recs'); for (let i = 0; i < 10000; i++) rs.delete('kx' + i); await new Promise(res => { tx.oncomplete = res; }); });
  await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(300);
  // 기록 안의 표: 1만 건이 든 상태에서 자료실 기록 하나에 1만 줄짜리 표(2026-12-01에 1,000줄에서 늘렸다)를 이 브라우저의 저장소에 직접 넣고(서버와 맞추지 않는다) 기록 창을 열고, 정렬하고, 더 보기와 새 줄을 누른다. 끝나면 지운다
  await p.evaluate(async () => {
    const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['kinds', 'recs'], 'readwrite'), ks = tx.objectStore('kinds'), rs = tx.objectStore('recs');
    ks.put({ id: 'tbstress', name: '속도 표', group: '표', sub: true, cover: 'none', views: ['table'], props: [{ key: 'no', name: '회차', type: 'number' }, { key: 'date', name: '날짜', type: 'date' }, { key: 'amount', name: '금액', type: 'number' }, { key: 'status', name: '상태', type: 'select', options: ['예정', '진행 중', '완료'] }, { key: 'memo', name: '메모', type: 'text' }], updatedAt: 0 });
    rs.put({ id: 'tbhost', kind: 'artifact', title: '속도 표 기록', body: '', props: { tables: ['tbstress'] }, photos: [], createdAt: 1, updatedAt: 1, owner: 'me', space: 'home', sample: true });
    for (let i = 0; i < 10000; i++) rs.put({ id: 'tbr' + i, kind: 'tbstress', title: '줄 ' + String(i).padStart(5, '0'), body: '', props: { parent: 'tbhost', no: i + 1, date: `2026-${String(1 + i % 12).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`, amount: (i * 37) % 1000 * 100, status: ['예정', '진행 중', '완료'][i % 3], memo: '메모 ' + i }, photos: [], createdAt: i + 2, updatedAt: 1, owner: 'me', space: 'home', sample: true });
    await new Promise(res => { tx.oncomplete = res; });
  });
  await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(400);
  await p.evaluate(() => { location.hash = 'k/artifact'; }); await p.waitForTimeout(500);
  // 기록 창은 화면 전환(view transition) 뒤에 그려지므로, 누른 때부터 표의 줄이 그려질 때까지 잰다
  const openMs = await p.evaluate(() => new Promise(res => { const t = performance.now(); [...document.querySelectorAll('.ncard b')].find(e => e.textContent === '속도 표 기록').closest('button').click(); const chk = () => document.querySelector('.sheet .rtb .tr[data-id]') ? res(Math.round(performance.now() - t)) : performance.now() - t > 5000 ? res(-1) : requestAnimationFrame(chk); requestAnimationFrame(chk); }));
  console.log('기록 안의 표: 1만 줄 표가 든 기록 창 열기(누른 때부터 줄이 그려질 때까지)', openMs, '밀리초'); if (openMs < 0) { console.error('기록 창의 표가 5초 안에 그려지지 않았습니다'); process.exitCode = 1; }
  const tb0 = await p.evaluate(() => [document.querySelector('.sheet .rtb-n')?.textContent, document.querySelectorAll('.sheet .rtb .tr[data-id]').length, document.querySelector('.sheet .rtb .gmore')?.textContent]); console.log('기록 안의 표:', tb0.join(', '));
  if (tb0[0] !== '10,000줄' || tb0[1] !== 30) { console.error('기록 창 안의 표가 처음 30줄만 그리지 않았습니다'); process.exitCode = 1; }
  await time('기록 안의 표: 금액으로 정렬', () => { [...document.querySelectorAll('.sheet .rtb .tr.h button')].find(e => e.textContent === '금액').click(); });
  await time('기록 안의 표: 나머지 더 보기(100줄 더)', () => { document.querySelector('.sheet .rtb .gmore').click(); });
  await time('기록 안의 표: 새 줄 추가(부모별 줄 색인 다시 만들기 포함)', () => { [...document.querySelectorAll('.sheet .rtb .radd')].find(e => e.textContent.includes('새 줄')).click(); });
  const tb1 = await p.evaluate(() => [document.querySelector('.sheet .rtb-n')?.textContent, document.querySelectorAll('.sheet .rtb .tr[data-id]').length]); console.log('새 줄 뒤:', tb1.join(', '));
  if (tb1[0] !== '10,001줄' || tb1[1] > 131) { console.error('새 줄이 표에 더해지지 않았거나 줄을 전부 그렸습니다'); process.exitCode = 1; } // 처음 30줄, 더 보기 100줄, 방금 만든 줄 하나까지만 그린다
  // 보기 전환(2026-12-01): 칸반은 칸마다 40장, 캘린더는 한 달, 리스트는 그린 만큼만 그린다
  const seg = v => `() => { [...document.querySelectorAll('.sheet .rtb .rtv .seg button')].find(e => e.textContent.trim() === '${v}').click(); }`;
  for (const v of ['칸반', '캘린더', '리스트']) { const ms = await p.evaluate(async src => { const f = new Function('return (' + src + ')')(); const t = performance.now(); f(); await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return Math.round(performance.now() - t); }, seg(v));
    const n = await p.evaluate(() => [document.querySelectorAll('.sheet .rtb .kcard').length, document.querySelectorAll('.sheet .rtb .cal .day').length, document.querySelectorAll('.sheet .rtb .ncard').length]);
    console.log(`기록 안의 표: ${v} 보기로 바꾸기`, ms, '밀리초', `(칸반 카드 ${n[0]}, 캘린더 날짜 칸 ${n[1]}, 리스트 카드 ${n[2]})`);
    if (n[0] > 160 || n[2] > 131) { console.error(v + ' 보기가 한도보다 많이 그렸습니다'); process.exitCode = 1; } if (ms > 1500) { console.error(v + ' 보기로 바꾸는 데 1.5초가 넘게 걸렸습니다'); process.exitCode = 1; } }
  await p.evaluate(new Function('return (' + seg('표') + ')')()); await p.waitForTimeout(300);
  const sw = await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollWidth - s.clientWidth; }); if (sw > 0) { console.error('기록 창이 옆으로 넘칩니다 ' + sw); process.exitCode = 1; }
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.evaluate(async () => { const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }), tx = db.transaction(['recs', 'kinds'], 'readwrite'), rs = tx.objectStore('recs'); for (let i = 0; i < 10000; i++) rs.delete('tbr' + i); rs.delete('tbhost'); tx.objectStore('kinds').delete('tbstress'); await new Promise(res => { tx.oncomplete = res; }); });
  await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(300);
  await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForSelector('.set');
  await p.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '자료').click(); }); await p.waitForTimeout(300);
  await p.evaluate(() => { [...document.querySelectorAll('button')].find(e => e.textContent.includes('테스트 기록 삭제')).click(); });
  await p.waitForFunction(() => document.body.textContent.includes('테스트 기록 0건'), null, { timeout: 60000 });
  console.log('시험 기록 지움.', errs.length ? '오류: ' + errs.join(' / ') : '오류 없음');
  await b.close();
})().catch(e => { console.error('검사 중 오류', e); process.exit(1); });
