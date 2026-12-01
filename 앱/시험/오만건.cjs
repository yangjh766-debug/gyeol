// 기록 5만 건에서 표가 뜨는 시간, 정렬, 스크롤, 합계 줄, 또는 필터, 관계 색인을 잰다. 전체 시험에는 넣지 않았다(npm run test:5만으로 따로 돌린다)
// 이 브라우저의 기기 저장소에 직접 넣으므로 서버로 보내지 않는다. 시험용 서버(8799)만 쓴다
const { chromium } = require('playwright-core');
const N = Number(process.env.N || 50000);
(async () => {
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' }), p = await ctx.newPage();
  const errs = [], out = []; p.on('pageerror', e => errs.push(e.message));
  const log = (...a) => { console.log(...a); out.push(a.join(' ')); };
  await p.goto((process.env.JACHWI_URL || 'http://127.0.0.1:8799/') + '#settings'); await p.waitForSelector('.set'); await p.waitForTimeout(800);
  // 1. 기기 저장소에 5만 건을 넣는다. 영화 속성에 관계(묶음을 가리킴)와 수식 칸(연도에서 2000을 뺀 값)을 더하고, 표의 합계 줄(별점 평균, 관계 채워진 비율)을 켠다
  const t0 = Date.now();
  await p.evaluate(async N => {
    const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); });
    const get = (st, k) => new Promise(res => { const q = db.transaction(st).objectStore(st).get(k); q.onsuccess = () => res(q.result); });
    const movie = await get('kinds', 'movie'), base = movie?.props || [{ key: 'by', name: '만든 사람', type: 'text' }, { key: 'year', name: '연도', type: 'number' }, { key: 'rating', name: '별점', type: 'rating' }, { key: 'status', name: '상태', type: 'select', options: ['예정', '진행 중', '완료'] }, { key: 'date', name: '날짜', type: 'date' }, { key: 'tags', name: '태그', type: 'tags' }];
    let tx = db.transaction(['kinds', 'recs'], 'readwrite');
    tx.objectStore('kinds').put({ id: 'stress', name: '속도 테스트', group: '내 종류', cover: 'poster', views: ['table'], props: [...base, { key: 'grp', name: '묶음', type: 'rel', to: 'stressg', back: '속한 기록' }], formulas: [{ key: 'age', name: '몇 년째', expr: '{year} - 2000' }], updatedAt: 0 });
    tx.objectStore('kinds').put({ id: 'stressg', name: '속도 테스트 묶음', group: '내 종류', cover: 'none', views: ['table'], props: [], updatedAt: 0, rollups: [{ key: 'n', name: '기록 수', from: 'stress', link: { prop: 'grp' }, fn: 'count' }, { key: 'avg', name: '평균 별점', from: 'stress', link: { prop: 'grp' }, fn: 'avg', of: 'rating' }] });
    [...'가나다라마바사아'].forEach((c, i) => tx.objectStore('recs').put({ id: 'sg' + i, kind: 'stressg', title: '묶음 ' + c, body: '', props: {}, photos: [], createdAt: i, updatedAt: 1, owner: 'me', space: 'home', sample: true }));
    await new Promise(r => { tx.oncomplete = r; });
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, now = Date.now(), T = new Date().toISOString().slice(0, 10), day = n => new Date(Date.parse(T) - n * 86400000).toISOString().slice(0, 10);
    for (let a = 0; a < N; a += 5000) {
      tx = db.transaction('recs', 'readwrite'); const st = tx.objectStore('recs');
      for (let i = a; i < Math.min(N, a + 5000); i++) { const done = rnd() < 0.7 ? '완료' : rnd() < 0.5 ? '진행 중' : '예정';
        st.put({ id: 'st' + i, kind: 'stress', title: `시험 기록 ${String(i + 1).padStart(5, '0')}`, body: '속도 테스트를 위해 만든 기록입니다.', props: { by: `만든 사람 ${'가나다라마바사아'[i % 8]}`, year: 2000 + (i % 26), rating: done === '완료' ? Math.round(rnd() * 8 + 2) / 2 : null, status: done, date: done === '완료' ? day(Math.floor(rnd() * 700)) : null, tags: ['시험용'], grp: i % 5 ? ['sg' + (i % 8)] : [] }, photos: [], createdAt: now + i, updatedAt: now, owner: 'me', space: 'home', sample: true }); }
      await new Promise(r => { tx.oncomplete = r; });
    }
    localStorage.setItem('jachwi-kindstate-stress', JSON.stringify({ filters: [], sort: { key: 'date', dir: -1 }, group: '', boardBy: '', cs: { calc: { rating: 'avg', grp: 'filled' } } }));
  }, N);
  log(`${N.toLocaleString('ko-KR')}건을 기기 저장소에 넣기`, Date.now() - t0, '밀리초');
  await p.evaluate(() => { location.hash = 'k/stress'; }); const t1 = Date.now(); await p.reload(); await p.waitForFunction(() => document.querySelectorAll('.tr[data-id]').length > 10, null, { timeout: 120000 }); log(`${N.toLocaleString('ko-KR')}건이 든 채로 다시 열어 표가 뜰 때까지`, Date.now() - t1, '밀리초');
  const time = async (label, fn, wait) => { const ms = await p.evaluate(async ([fn, wait]) => { const f = new Function('return (' + fn + ')')(); const t = performance.now(); await f(); if (wait) { const w = new Function('return (' + wait + ')')(); while (!w()) await new Promise(r => setTimeout(r, 5)); } await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0))); return Math.round(performance.now() - t); }, [fn.toString(), wait ? wait.toString() : '']); log(label, ms, '밀리초'); return ms; };
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(600);
  await time('표 열기(합계 줄, 관계 칸, 수식 칸 포함)', () => { location.hash = 'k/stress'; }, () => document.querySelectorAll('.tr[data-id]').length > 10);
  log('그려진 줄', await p.evaluate(() => document.querySelectorAll('.tr[data-id]').length), ', 합계 줄:', await p.evaluate(() => document.querySelector('.tr.f')?.textContent || '없음'));
  await time('별점 순으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '별점').click(); });
  await time('제목 순으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '제목').click(); });
  await time('관계(묶음) 순으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '묶음').click(); });
  await time('수식 칸 순으로 정렬', () => { [...document.querySelectorAll('.tr.h button')].find(e => e.textContent === '몇 년째').click(); });
  const frames = await p.evaluate(() => new Promise(res => { const m = document.getElementById('main'), gaps = []; let last = performance.now(), n = 0; m.scrollTop = 0; const step = () => { const now = performance.now(); gaps.push(now - last); last = now; m.scrollTop += 900; if (++n < 120) requestAnimationFrame(step); else res(gaps.slice(2)); }; requestAnimationFrame(step); }));
  const sorted = [...frames].sort((a, b) => a - b);
  log('연속 스크롤 120프레임: 중앙값', sorted[Math.floor(sorted.length / 2)].toFixed(1), '밀리초, 가장 느린 프레임', sorted[sorted.length - 1].toFixed(1), '밀리초, 33밀리초 넘는 프레임', frames.filter(x => x > 33).length, '개');
  await time('칸 하나 고치기(별점, 합계 줄과 수식 다시 계산)', () => { const all = [...document.querySelectorAll('.tr[data-id] button.ce')].find(e => e.querySelector('.stars,.emp')); const r = all.firstElementChild.getBoundingClientRect(); all.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.width * 0.5, detail: 1 })); });
  // 또는 필터: 상태가 예정이거나 별점 4.5 이상
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(400);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('jachwi-kindstate-stress')); s.filters = [{ key: '', op: 'or', value: '', or: [{ key: 'status', op: 'is', value: '예정' }, { key: 'rating', op: 'gte', value: '4.5' }] }]; localStorage.setItem('jachwi-kindstate-stress', JSON.stringify(s)); });
  await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(800);
  await time('또는 필터가 걸린 표 열기', () => { location.hash = 'k/stress'; }, () => document.querySelectorAll('.tr[data-id]').length > 10);
  log('또는 필터:', await p.evaluate(() => document.querySelector('.head .sub')?.textContent));
  await p.evaluate(() => { document.querySelector('.bar .dd.tool')?.click(); }); await p.waitForTimeout(300);
  await time('그룹(상태)으로 묶기(그룹마다 200줄까지 그리고 나머지는 누르면 그린다)', () => { [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.trim() === '상태')?.click(); }, () => document.querySelectorAll('.tgh').length > 0);
  log('그룹으로 묶은 뒤 그려진 줄', await p.evaluate(() => document.querySelectorAll('.tr[data-id]').length));
  log('그룹 머리:', await p.evaluate(() => [...document.querySelectorAll('.tgh .dk')].map(e => e.textContent).join(' | ')));
  await p.evaluate(() => { [...document.querySelectorAll('.bar .dd.tool')][0]?.click(); }); await p.evaluate(() => { [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.trim() === '없음')?.click(); }); await p.waitForTimeout(500);
  // 관계 색인
  await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(400);
  await time('관계: 온톨로지 화면 열기(관계 색인 만들기 포함)', () => { location.hash = 'ontology'; }, () => document.querySelectorAll('.on-n').length > 0);
  log('온톨로지:', await p.evaluate(() => document.querySelector('.head .sub')?.textContent));
  await p.evaluate(() => { location.hash = 'k/stressg'; }); await p.waitForTimeout(1500);
  log('묶음 표 첫 줄(관계로 센 계산 칸):', await p.evaluate(() => document.querySelector('.tr[data-id]')?.textContent));
  await time('관계: 묶음 기록 창 열기', () => { document.querySelector('.tr[data-id] .c.ti')?.click(); }, () => document.querySelector('.sheet'));
  await time('관계: 기록 창의 관계 칸 펴기(5천 건이 가리킴)', () => { document.querySelector('.sheet .rel summary')?.click(); });
  log('관계 칸:', await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || '없음'));
  await p.keyboard.press('Escape');
  console.log(errs.length ? '오류: ' + errs.join(' / ') : '오류 없음');
  await b.close(); process.exitCode = errs.length ? 1 : 0;
})().catch(e => { console.error('검사 중 오류', e); process.exit(1); });
