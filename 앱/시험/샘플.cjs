// 한 파일로 묶은 샘플 판을 아티팩트와 비슷한 껍데기에 넣어 열어 본다(넓은 화면과 좁은 화면)
const { chromium } = require('playwright-core');
const http = require('http'), fs = require('fs'), path = require('path'), tour = require('./둘러보기.cjs');
// 평소에는 눌러 보는 확인만 돌린다(빠름). 모든 화면을 찍는 둘러보기는 --둘러보기를 붙였을 때만 돈다(12분쯤. 단계가 끝날 때 한 번)
const TOUR = process.argv.includes('--둘러보기'), FILE = process.argv.slice(2).find(a => !a.startsWith('--')) || path.join(__dirname, '..', '..', '결 샘플.html'), OUT = __dirname + '/화면캡처/';
fs.mkdirSync(OUT, { recursive: true });
if (TOUR) for (const f of fs.readdirSync(OUT)) if (f.includes('_둘러보기_')) fs.unlinkSync(OUT + f); // 둘러보기 그림은 번호가 붙어 있어, 지난번 것을 지우고 새로 찍는다
const page = () => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><style>:root{color-scheme:light;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px)}body{margin:0;font:14px system-ui}img{max-width:100%}[hidden]{display:none!important}</style></head><body>${fs.readFileSync(FILE, 'utf8')}</body></html>`;
(async () => {
  const srv = http.createServer((q, r) => { if (q.url === '/') { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(page()); } else { r.writeHead(404); r.end(); } });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const URL = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
  const errs = [], open = [];
  // 뒤의 둘(좁은 밝은 판, 아이패드 세로 어두운 판)은 눌러 보는 확인 없이 둘러보기만 찍는다. 폭마다 밝은 판과 어두운 판을 다 보기 위한 것이다
  // 폭마다 저장소가 따로라 서로 영향을 주지 않는다. 함께 돌려 시간을 줄인다
  await Promise.all([['샘플_넓은_밝은', 1440, 900, 'light'], ['샘플_좁은_어두운', 390, 844, 'dark'], ['샘플_넓은_어두운', 1440, 900, 'dark'], ['샘플_아이패드_세로', 820, 1180, 'light'], ['샘플_아이패드_가로', 1180, 820, 'dark'], ['샘플_좁은_밝은', 390, 844, 'light', true], ['샘플_아이패드_세로_어두운', 820, 1180, 'dark', true]].map(async ([name, w, h, scheme, tourOnly]) => {
    if (tourOnly && !TOUR) return;
    const narrow = name.includes('좁은');
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: narrow ? 2 : 1, hasTouch: narrow || name.includes('아이패드'), locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    const p = await ctx.newPage();
    // 글꼴 서버와의 연결이 끊겨 생긴 오류는 넘긴다(아래 요청 실패와 같은 기준. 앱은 시스템 글꼴로 그대로 열린다)
    p.on('console', m => { if (m.type() === 'error' && !(/Failed to load resource/.test(m.text()) && /fonts\.g/.test(m.location()?.url || ''))) errs.push(name + ': ' + m.text()); });
    p.on('pageerror', e => errs.push(name + ' 오류: ' + e.message));
    p.on('requestfailed', q => { if (!/fonts\.g/.test(q.url())) errs.push(name + ' 요청 실패: ' + q.url()); });
    await p.goto(URL); await p.waitForSelector('.app', { timeout: 15000 }); await p.waitForTimeout(900);
    // 처음 열 때 고르기: 샘플 판에서는 기록이 들어 있어도 처음 한 번 보여 주고, 전부 보기로 바로 넘어갈 수 있다
    { const wbad = m => errs.push(`${name} 처음 고르기: ${m}`), tap = (sel, text) => p.evaluate(([sel, text]) => { const el = [...document.querySelectorAll(sel)].find(e => e.textContent.includes(text) && e.getClientRects().length); if (!el) return false; el.click(); return true; }, [sel, text]);
      const side = () => p.evaluate(() => [...document.querySelectorAll('.nav button')].map(e => e.textContent.replace(/\d+$/, '').trim())), tabs = () => p.evaluate(() => [...document.querySelectorAll('.tab .bar button')].map(e => e.textContent.trim()).join());
      if (!(await p.$('.wel'))) wbad('샘플을 처음 열었는데 뜨지 않습니다');
      else {
        await p.screenshot({ path: `${OUT}${name}_처음_고르기.png` });
        if (!(await p.evaluate(() => [...document.querySelectorAll('.wel .btn')].some(e => e.textContent.trim() === '전부 보기')))) wbad('전부 보기 버튼이 없습니다');
        if (name === '샘플_넓은_밝은') { // 고르지 않고 닫으면 기본 묶음만 켜진다. 설정에서 다시 열어 전부 켠다
          // 처음에는 날마다 쓰는 줄기(일기, 할 일, 메모)만 권한다. 추천 표시, 꺼도 지워지지 않는다는 안내, 전부 보기와 직접 고르기(추천으로 되돌리기)
          const wl = await p.evaluate(() => ({ on: [...document.querySelectorAll('.wopt[aria-pressed="true"] b')].map(e => e.textContent).join(), rec: document.querySelectorAll('.wel .wrec').length, keep: document.querySelector('.wel .wkeep')?.textContent || '', main: document.querySelector('.wel .btn.p')?.textContent || '' }));
          if (wl.on !== '일기와 사진추천,할 일추천,메모추천' || wl.rec !== 3 || !/삭제되지 않습니다/.test(wl.keep) || !/메뉴 편집/.test(wl.keep) || wl.main !== '추천대로 시작하기') wbad('권하는 기본 묶음이 다릅니다 ' + JSON.stringify(wl));
          await tap('.wopt', '가계부'); await p.waitForTimeout(200);
          if ((await p.evaluate(() => document.querySelector('.wel .btn.p')?.textContent)) !== '선택한 항목으로 시작하기' || !(await tap('.wel .btn', '추천 설정으로 되돌리기'))) wbad('직접 고르면 시작 버튼과 되돌리기가 바뀌어야 합니다');
          await p.waitForTimeout(200); if ((await p.evaluate(() => document.querySelectorAll('.wopt[aria-pressed="true"]').length)) !== 3) wbad('추천으로 되돌리지 않았습니다');
          await p.keyboard.press('Escape'); await p.waitForTimeout(600); let nv = await side();
          if (!['일기', '할 일', '메모', '스크랩'].every(x => nv.includes(x)) || ['영화', '책', '음악', '가계부', '집안일', '운동', '여행', '재료', '레시피', '하루 한 문제', '자료실', '회의록'].some(x => nv.includes(x))) wbad('닫으면 권하는 묶음만 켜져야 합니다 ' + nv.join());
          const cards = await p.evaluate(() => [...document.querySelectorAll('.draft')].map(e => e.dataset.card).join()); if (/chore|dinner|quiz/.test(cards) || !/todo/.test(cards) || !/focus/.test(cards)) wbad('꺼 둔 묶음의 카드가 보이거나 핵심 3가지가 없습니다 ' + cards);
          await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_오늘_기본묶음.png` });
          // 꺼 둔 종류(가계부)에 빠른 입력으로 넣으면: 그 종류 화면이 열리고, 메뉴 아래에 숨긴 종류의 새 기록 한 줄, 누르면 목록이 열리고 줄은 사라진다. 검색에서도 찾는다
          if (await p.$('.nav .hnew')) wbad('새 기록이 없는데 숨긴 종류 줄이 보입니다');
          await p.keyboard.press('Meta+k'); await p.waitForSelector('#cap-in'); await p.fill('#cap-in', '점심 김밥 숨김시험 4500원'); await p.keyboard.press('Enter'); await p.waitForTimeout(700);
          const hz = await p.evaluate(() => ({ route: location.hash, toast: document.querySelector('.toast')?.textContent || '', line: document.querySelector('.nav .hnew')?.textContent || '' }));
          if (hz.route !== '#k/money' || !/메뉴에서 꺼 둔 종류/.test(hz.toast) || hz.line !== '숨긴 종류에 새 기록 1건') wbad('꺼 둔 종류에 넣은 기록의 안내가 다릅니다 ' + JSON.stringify(hz));
          if (!(await p.evaluate(() => [...document.querySelectorAll('#main *')].some(e => e.children.length === 0 && e.textContent.includes('점심 김밥 숨김시험'))))) wbad('꺼 둔 종류의 화면에서 기록이 보이지 않습니다');
          await p.screenshot({ path: `${OUT}${name}_숨긴종류_새기록.png` });
          await tap('.nav .hnew', '숨긴 종류'); await p.waitForTimeout(600);
          const dr = await p.evaluate(() => ({ drill: document.querySelector('.drill, .dr, [role="dialog"]')?.textContent || '', line: !!document.querySelector('.nav .hnew') }));
          if (!/점심 김밥 숨김시험/.test(dr.drill) || dr.line) wbad('숨긴 종류 줄을 누르면 목록이 열리고 줄이 사라져야 합니다 ' + JSON.stringify(dr).slice(0, 200));
          await p.screenshot({ path: `${OUT}${name}_숨긴종류_목록.png` }); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
          await p.evaluate(() => { location.hash = 'search'; }); await p.waitForTimeout(500); await p.fill('#search-in', '숨김시험'); await p.waitForTimeout(600);
          if (!(await p.evaluate(() => document.querySelector('#main')?.textContent.includes('점심 김밥 숨김시험')))) wbad('꺼 둔 종류의 기록이 검색에 나오지 않습니다');
          await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(500);
          await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(500); await tap('.set .btn', '기록할 항목 다시 선택'); await p.waitForTimeout(500);
          if (!(await p.$('.wel'))) wbad('설정에서 다시 열리지 않습니다'); await tap('.wel .btn', '전부 보기'); await p.waitForTimeout(600); nv = await side(); if (!['집안일', '운동', '재료', '하루 한 문제', '회의록', '클로드 요청'].every(x => nv.includes(x))) wbad('전부 보기를 눌러도 메뉴에 다 보이지 않습니다 ' + nv.join());
        } else if (narrow) { // 메모와 요리만 고르면 아래 탭 막대가 그에 맞게 바뀐다. 더보기에서 다시 열어 전부 켠다
          for (const b of ['일기와 사진', '할 일', '요리']) await tap('.wopt', b); await p.waitForTimeout(200); await tap('.wel .btn', '시작하기'); await p.waitForTimeout(600);
          let tb = await tabs(); if (tb !== '오늘,메모,장보기,레시피,더보기') wbad('탭 막대가 고른 묶음을 따르지 않습니다 ' + tb);
          // 할 일을 꺼 두었으면 오늘의 핵심 3가지 카드도 나오지 않는다. 수신함과 정리할 메모(메모 묶음)는 나온다
          const cards = await p.evaluate(() => [...document.querySelectorAll('.draft')].map(e => e.dataset.card).join()); if (/focus|todo/.test(cards) || !/recv/.test(cards) || !/tidy/.test(cards)) wbad('꺼 둔 묶음의 카드가 보이거나 메모 묶음의 카드가 없습니다 ' + cards);
          await p.screenshot({ path: `${OUT}${name}_오늘_메모와요리.png` });
          await p.evaluate(() => { location.hash = 'menu'; }); await p.waitForTimeout(500); await p.screenshot({ path: `${OUT}${name}_더보기_메모와요리.png` }); if (await p.evaluate(() => [...document.querySelectorAll('.mrow b')].some(e => e.textContent === '핵심 3가지'))) wbad('할 일을 꺼 두었는데 핵심 3가지가 메뉴에 보입니다'); await tap('.mrow', '기록할 항목 선택'); await p.waitForTimeout(500); await tap('.wel .btn', '전부 보기'); await p.waitForTimeout(600);
          tb = await tabs(); if (tb !== '오늘,일기,할 일,가계부,더보기') wbad('전부 켠 뒤의 탭 막대가 다릅니다 ' + tb);
        } else { await tap('.wel .btn', '전부 보기'); await p.waitForTimeout(600); }
        if (await p.$('.wel')) wbad('창이 닫히지 않습니다');
        await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(4700); // 알림 띠가 사라진 뒤에 다음 화면을 찍는다
      } }
    if (tourOnly) { open.push({ p, name, ctx }); return; }
    const n = await p.evaluate(() => document.querySelectorAll('.nav .n').length);
    if (!narrow && !n) errs.push(name + ': 샘플 데이터가 채워지지 않았습니다');
    for (const [r, label] of [['today', '오늘'], ['k/movie', '영화'], ['k/todo', '할일'], ['k/money', '가계부'], ['k/chore', '집안일'], ['k/food', '재료'], ['k/shop', '장보기'], ['k/recipe', '레시피'], ['insights', '인사이트'], ['calendar', '캘린더'], ['settings', '설정']]) {
      if (name === '샘플_넓은_어두운' && r !== 'k/movie') continue; if (name.includes('아이패드') && !['today', 'k/todo', 'k/money', 'k/food', 'k/shop', 'k/recipe', 'insights', 'calendar', 'settings'].includes(r)) continue;
      await p.evaluate(r => { location.hash = r; }, r); await p.waitForTimeout(600);
      if (r === 'k/movie' && !narrow && scheme === 'light') { await p.evaluate(() => { [...document.querySelectorAll('.seg button')].find(e => e.textContent.trim() === '표')?.click(); }); await p.waitForTimeout(500); await p.evaluate(() => { [...document.querySelectorAll('.bar .tool')].find(e => e.textContent.trim() === '필터')?.click(); }); await p.waitForTimeout(400); }
      await p.screenshot({ path: `${OUT}${name}_${label}.png` });
      const ov = await p.evaluate(() => { const d = document.documentElement, m = document.querySelector('#main'); return [d.scrollWidth - d.clientWidth, m.scrollWidth - m.clientWidth]; });
      if (ov[0] > 0 || ov[1] > 0) errs.push(`${name}_${label}: 가로 넘침 ${ov}`);
      // 캘린더: 날짜 칸, 기록, 지어낸 달력 일정(샘플 판은 구글 캘린더를 부르지 않고 예시만 보인다)
      if (r === 'calendar') { const cv = await p.evaluate(() => ({ days: document.querySelectorAll('.cv-d').length, items: document.querySelectorAll('.cv-i, .cv-dots i').length, cal: document.querySelectorAll('.cv-i[data-cal], .cv-dots i[data-cal]').length, bars: document.querySelectorAll('.cv-bar').length }));
        if (cv.days < 28 || !cv.items || !cv.cal || !cv.bars) errs.push(`${name}_캘린더: 칸이나 기록, 달력 일정의 예시, 여행 막대가 보이지 않습니다 ` + JSON.stringify(cv)); }
      // 캘린더 2차(2026-12-01): 연도와 월 선택, 주 시간표, 빈 시간을 눌러 새 일정 만들기와 실행 취소, 구글 캘린더 창(샘플에서는 연결하지 않는다)
      if (r === 'calendar') { const cbad = m => errs.push(`${name}_캘린더 2차: ${m}`), ev = (q, a) => p.evaluate(q, a);
        await ev(() => document.querySelector('.cv-tb')?.click()); await p.waitForTimeout(300);
        if (!(await p.$('.pop.mp .mp-m'))) cbad('연도와 월 선택 창이 열리지 않습니다');
        await p.keyboard.press('ArrowRight'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
        const lab = await ev(() => document.querySelector('.cv-tb')?.getAttribute('aria-label') || ''); if (!/2027년 1월/.test(lab)) cbad('화살표와 Enter로 다음 달로 가지 않습니다 ' + lab);
        await ev(() => [...document.querySelectorAll('.cv-nav .btn')].find(e => e.textContent === '오늘')?.click()); await p.waitForTimeout(300);
        await ev(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent === '주')?.click()); await p.waitForTimeout(600);
        const tq = await ev(() => ({ cols: document.querySelectorAll('.tq-col').length, strip: document.querySelectorAll('.cv-strip button').length, ev: [...document.querySelectorAll('.tq-b')].some(e => /^(개인 |업무 )?일정: 지어낸 저녁 약속/.test(e.getAttribute('aria-label') || '')), cal: document.querySelectorAll('.tq-b[data-cal]').length }));
        if ((narrow ? tq.strip !== 7 || tq.cols !== 1 : tq.cols !== 7) || !tq.ev || !tq.cal) cbad('주 시간표가 다릅니다 ' + JSON.stringify(tq));
        const at = await ev(() => { const col = document.querySelector('.tq-col[data-today]') || document.querySelector('.tq-col'), l = [...document.querySelectorAll('.tq-hours span')].find(x => x.textContent === '17시'); if (!col || !l) return null; l.scrollIntoView({ block: 'center' }); return true; });
        const pt = at && await ev(() => { const col = document.querySelector('.tq-col[data-today]') || document.querySelector('.tq-col'), l = [...document.querySelectorAll('.tq-hours span')].find(x => x.textContent === '17시'), c = col.getBoundingClientRect(), b = l.getBoundingClientRect(); return { x: c.left + c.width / 2, y: b.top + b.height / 2 + 2 }; });
        if (!pt) cbad('17시 자리를 찾지 못했습니다'); else { await p.mouse.click(pt.x, pt.y); await p.waitForTimeout(500); }
        if (!(await p.$('.ne'))) cbad('빈 시간을 눌러도 새 일정 창이 열리지 않습니다');
        else { await p.keyboard.type('샘플 시험 일정'); await ev(() => document.querySelector('.ne .btn.p')?.click()); await p.waitForTimeout(500);
          const made = () => ev(() => [...document.querySelectorAll('.tq-b')].some(e => /^(개인 |업무 )?일정: 샘플 시험 일정, .* 17:00~18:00/.test(e.getAttribute('aria-label') || '')));
          if (!(await made())) cbad('저장한 일정이 17시 블록으로 보이지 않습니다');
          await ev(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await p.waitForTimeout(400);
          if (await made()) cbad('실행 취소해도 일정 블록이 남아 있습니다'); }
        await ev(() => document.querySelector('.cv-gb')?.click()); await p.waitForTimeout(300);
        const gp = await ev(() => ({ text: document.querySelector('.cv-gp')?.textContent || '', sw: document.querySelectorAll('.cv-gp .sw').length, off: [...document.querySelectorAll('.cv-gp .sw')].every(e => e.disabled) }));
        if (gp.sw !== 2 || !gp.off || !/샘플에서는 구글 캘린더에 연결하지 않습니다/.test(gp.text)) cbad('구글 캘린더 창이 다릅니다 ' + JSON.stringify(gp).slice(0, 120));
        await p.keyboard.press('Escape'); await p.waitForTimeout(200);
        await ev(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent === '월')?.click()); await p.waitForTimeout(400); }
    }
    // 요리: 레시피 기록 창, 요리 완료 칸, 클로드를 부르는 버튼은 샘플에서 꺼져 있는지. 설정의 묶음들
    if (name !== '샘플_넓은_어두운') {
      await p.evaluate(() => { location.hash = 'k/recipe'; }); await p.waitForTimeout(500); await p.evaluate(() => { document.querySelector('.wcard')?.click(); }); await p.waitForTimeout(700); await p.evaluate(() => { document.querySelector('.sheet .rbox')?.scrollIntoView({ block: 'start' }); }); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_레시피창.png` });
      if (!(await p.$('.sheet .rbox .ilist li'))) errs.push(name + ': 레시피의 재료 목록이 없습니다'); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
      await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(500);
      const dn = await p.evaluate(() => { const c = document.querySelector('.draft.dn'); if (!c) return null; const b = [...c.querySelectorAll('.btn')].find(e => e.textContent.trim() === '다른 메뉴 추천'); return { text: c.textContent, off: b ? b.disabled : null }; });
      if (!dn || !/두부 애호박 된장찌개/.test(dn.text) || !/바지락/.test(dn.text)) errs.push(name + ': 오늘 저녁 카드에 메뉴와 사 갈 재료가 보이지 않습니다'); else if (dn.off !== true) errs.push(name + ': 샘플에서 다른 메뉴로 버튼이 켜져 있습니다');
      await p.evaluate(() => { [...document.querySelectorAll('.draft.dn .btn')].find(e => e.textContent.trim() === '요리 완료')?.click(); }); await p.waitForTimeout(400); await p.evaluate(() => { document.querySelector('.fin')?.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}${name}_요리완료.png` });
      if (!(await p.$('.fin .seg'))) errs.push(name + ': 요리 완료에 쓴 재료가 보이지 않습니다'); await p.evaluate(() => { [...document.querySelectorAll('.fin .btn')].find(e => e.textContent.trim() === '취소')?.click(); }); await p.waitForTimeout(200);
      await p.evaluate(() => { location.hash = 'k/food'; }); await p.waitForTimeout(400); await p.evaluate(() => { [...document.querySelectorAll('.bar .tool')].find(e => e.textContent.trim() === '사진으로 등록')?.click(); }); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_재료_사진등록.png` });
      if ((await p.evaluate(() => document.querySelector('.pphoto .btn.p')?.disabled)) !== true) errs.push(name + ': 샘플에서 사진 선택 버튼이 켜져 있습니다');
      await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(400);
      for (const t of ['기록', '자동화', '가계부', '자료', '화면']) { await p.evaluate(t => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === t)?.click(); }, t); await p.waitForTimeout(350); await p.screenshot({ path: `${OUT}${name}_설정_${t}.png`, fullPage: false });
        const ov = await p.evaluate(() => { const d = document.documentElement, m = document.querySelector('#main'); return [d.scrollWidth - d.clientWidth, m.scrollWidth - m.clientWidth]; }); if (ov[0] > 0 || ov[1] > 0) errs.push(`${name}_설정_${t}: 가로 넘침 ${ov}`); }
      // 설정 > 자료의 아이폰에서 바로 적기: 단축어를 만드는 순서 일곱 단계와 와이파이 안내. 샘플에서는 주소와 비밀번호 같은 실제 값이 나오지 않는다
      { await p.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '자료')?.click(); }); await p.waitForTimeout(350);
        const sc = await p.evaluate(() => { const e = document.querySelector('.set .shc'); return e ? { h: e.querySelector('h2')?.textContent, steps: [...e.querySelectorAll('.shc-steps li b')].map(x => x.textContent), wifi: e.querySelector('.shc-w')?.textContent || '', vals: e.querySelectorAll('.shc-v, code').length, text: e.textContent } : null; });
        if (!sc || sc.h !== '아이폰에서 바로 적기' || sc.steps.length !== 7 || !/같은 와이파이에 연결되어 있을 때 보낼 수 있습니다/.test(sc.wifi) || !/실패를 알립니다/.test(sc.wifi) || sc.vals || /dev|Bearer/.test(sc.text)) errs.push(name + ': 설정의 단축어 안내가 다릅니다 ' + JSON.stringify(sc).slice(0, 300));
        else { await p.evaluate(() => document.querySelector('.set .shc')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}${name}_설정_단축어.png` }); }
        await p.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '화면')?.click(); }); await p.waitForTimeout(300); }
      // 자료 정리: 회의 정리 칸, 손글씨 사진 올리기, 말로 만드는 규칙. 샘플에서는 클로드를 부르는 버튼이 꺼져 있고 규칙의 해석 미리 보기는 동작한다
      { const ibad = m => errs.push(`${name} 자료 정리: ${m}`), over = async label => { const ov = await p.evaluate(() => { const d = document.documentElement, m = document.querySelector('#main'), s = document.querySelector('.sheet'); return [d.scrollWidth - d.clientWidth, m.scrollWidth - m.clientWidth, s ? s.scrollWidth - s.clientWidth : 0]; }); if (ov.some(x => x > 0)) ibad(`${label}: 가로 넘침 ${ov}`); };
        await p.evaluate(() => { location.hash = 'k/meeting'; }); await p.waitForTimeout(500); await p.evaluate(() => { [...document.querySelectorAll('.ncard')].find(e => e.textContent.includes('기록 앱 1차 점검 회의'))?.click(); }); await p.waitForTimeout(700);
        const mb = await p.evaluate(() => { const b = document.querySelector('.sheet .mbox'); return b ? { head: b.querySelector('.sec-t')?.textContent, rows: b.querySelectorAll('.trow').length, off: b.querySelector('.btn.p')?.disabled, btn: b.querySelector('.btn.p')?.textContent, who: [...b.querySelectorAll('.trow small')].map(e => e.textContent).join(' / '), sum: !!document.querySelector('.sheet .mdv .mq') } : null; });
        if (!mb) ibad('회의록에 회의 정리 칸이 없습니다'); else { if (!/이 회의에서 나온 할 일 3건, 남은 일 3건/.test(mb.head) || mb.rows !== 3) ibad('이 회의에서 나온 할 일이 다르게 보입니다 ' + JSON.stringify(mb)); if (mb.off !== true || mb.btn !== '회의 정리') ibad('샘플에서 회의 정리 버튼이 켜져 있습니다'); if (!/담당 민준/.test(mb.who) || !/담당 미정, 기한 미정/.test(mb.who)) ibad('담당과 기한이 다르게 보입니다 ' + mb.who); if (!mb.sum) ibad('회의 요약이 본문 위에 보이지 않습니다'); }
        await p.evaluate(() => document.querySelector('.sheet .mbox')?.scrollIntoView({ block: 'center' })); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_회의정리.png` }); await over('회의 정리');
        await p.click('.sheet .mbox .trow .ck'); await p.waitForTimeout(700); if (!/남은 일 2건/.test(await p.evaluate(() => document.querySelector('.sheet .mbox .sec-t')?.textContent || ''))) ibad('회의 정리 칸에서 할 일을 완료로 바꾸지 못했습니다');
        await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        // 손글씨 사진 올리기: 일기 화면에는 없고, 빠른 입력 창과 수신함 화면에서 연다. 올리기 전에 보낼 곳(알아서 나누기, 전부 수신함으로)을 고른다
        await p.evaluate(() => { location.hash = 'k/diary'; }); await p.waitForTimeout(500); if (await p.evaluate(() => [...document.querySelectorAll('.bar .tool')].some(e => /손글씨/.test(e.textContent)))) ibad('일기 화면에 손글씨 버튼이 남아 있습니다');
        await p.evaluate(() => { location.hash = 'k/inbox'; }); await p.waitForTimeout(500); await p.evaluate(() => { [...document.querySelectorAll('.bar .tool')].find(e => e.textContent.trim() === '손글씨 사진 올리기')?.click(); }); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_수신함_손글씨.png` }); await over('수신함의 손글씨 사진');
        if ((await p.evaluate(() => document.querySelector('.pphoto .btn.p')?.disabled)) !== true) ibad('샘플에서 손글씨 사진 선택 버튼이 켜져 있거나 없습니다');
        if ((await p.evaluate(() => [...document.querySelectorAll('.pphoto .hand-to .seg button')].map(e => e.textContent).join())) !== '알아서 나누기,전부 수신함으로') ibad('손글씨 사진의 보낼 곳 고르기가 없습니다');
        await p.evaluate(() => { [...document.querySelectorAll('.bar .tool')].find(e => e.textContent.trim() === '손글씨 사진 올리기')?.click(); }); await p.waitForTimeout(200);
        await p.evaluate(() => { [...document.querySelectorAll('.quick, .tab .add')].find(e => e.getClientRects().length)?.click(); }); await p.waitForTimeout(400); await p.evaluate(() => { [...document.querySelectorAll('.cap .cap-x .tool')].find(e => e.textContent.trim() === '손글씨 사진 올리기')?.click(); }); await p.waitForTimeout(300);
        if (!(await p.evaluate(() => !!document.querySelector('.cap .pphoto .hand-to')))) ibad('빠른 입력 창에서 손글씨 사진 올리기가 열리지 않습니다'); await p.evaluate(() => { [...document.querySelectorAll('.cap .hand-to .seg button')].find(e => e.textContent === '전부 수신함으로')?.click(); }); await p.waitForTimeout(250);
        if (!/전부 수신함에 넣습니다/.test(await p.evaluate(() => document.querySelector('.cap .pphoto')?.textContent || ''))) ibad('전부 수신함으로를 골라도 안내가 바뀌지 않습니다');
        await p.screenshot({ path: `${OUT}${name}_빠른입력_손글씨.png` }); { const cw = await p.evaluate(() => { const c = document.querySelector('.cap'); return c ? [c.scrollWidth - c.clientWidth, c.getBoundingClientRect().bottom - innerHeight] : [0, 0]; }); if (cw[0] > 0) ibad('빠른 입력의 손글씨 칸이 가로로 넘칩니다 ' + cw); }
        await p.evaluate(() => { [...document.querySelectorAll('.cap .hand-to .seg button')].find(e => e.textContent === '알아서 나누기')?.click(); }); await p.keyboard.press('Escape'); await p.waitForTimeout(300);
        await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(400); await p.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '자동화')?.click(); }); await p.waitForTimeout(350);
        const rows = () => p.evaluate(() => [...document.querySelectorAll('.set .rrow')].map(e => e.querySelector('b').textContent)), pv = () => p.evaluate(() => ({ chips: [...document.querySelectorAll('.set .words .pchip')].map(e => e.textContent), err: document.querySelector('.set .words .wun')?.textContent || '', off: document.querySelector('.set .words .btn.p')?.disabled }));
        const r0 = await rows(); if (r0.length !== 5 || r0[0] !== '회의 정리' || !r0.includes('회의록이 생기면 참석한 사람의 사람 기록에 다시 보기를 걸어 줘') || !r0.includes('스크랩을 추가하면 세 줄로 요약해 줘')) ibad('샘플의 규칙이 다릅니다 ' + r0.join(' / '));
        if (!(await p.evaluate(() => [...document.querySelectorAll('.set .rrow small')].some(e => e.textContent === '언제: 책의 상태가 완료로 바뀌면') && [...document.querySelectorAll('.set .rrow .btn')].some(e => /실행 기록 1건/.test(e.textContent))))) ibad('규칙의 해석이나 실행 기록이 보이지 않습니다');
        await p.evaluate(() => document.querySelector('.set .words')?.scrollIntoView({ block: 'start' })); await p.fill('.set .words .kin', '영화를 추가하면 표지와 감독, 연도를 채워 줘'); await p.waitForTimeout(300); let v = await pv();
        if (v.chips.join(' | ') !== '언제: 영화를 추가하면 | 무엇을: 표지와 감독, 연도를 채워 줘' || v.off) ibad('규칙의 해석 미리 보기가 다릅니다 ' + JSON.stringify(v)); await p.screenshot({ path: `${OUT}${name}_규칙_미리보기.png` }); await over('규칙 미리 보기');
        await p.fill('.set .words .kin', '재미있는 영화가 보고 싶어'); await p.waitForTimeout(300); v = await pv(); if (!/조건을 알아듣지 못했습니다/.test(v.err) || v.off !== true) ibad('못 알아들은 말을 알려 주지 않습니다 ' + JSON.stringify(v)); await p.screenshot({ path: `${OUT}${name}_규칙_못알아들음.png` });
        // 관계를 대상으로 하는 규칙: 대상과 실행 방법(결재함에서 승인)이 함께 보인다
        await p.fill('.set .words .kin', '회의록이 생기면 참석한 사람의 사람 기록에 다시 보기를 걸어 줘'); await p.waitForTimeout(300); v = await pv();
        if (v.chips.join(' | ') !== '언제: 회의록을 추가하면 | 대상: 참석에 적힌 사람의 사람 기록 | 무엇을: 참석한 사람의 사람 기록에 다시 보기를 걸어 줘 | 실행: 결재함에서 승인하면 다시 보기에 추가') ibad('관계 규칙의 해석이 다릅니다 ' + JSON.stringify(v)); await p.screenshot({ path: `${OUT}${name}_규칙_관계.png` });
        await p.fill('.set .words .kin', '매주 금요일 저녁에 끝내지 못한 할 일을 정리해 줘'); await p.waitForTimeout(300); v = await pv(); if (v.chips[0] !== '언제: 매주 금요일 저녁 7시 이후') ibad('요일과 시각의 해석이 다릅니다 ' + JSON.stringify(v));
        await p.evaluate(() => { [...document.querySelectorAll('.set .words .btn')].find(e => e.textContent.trim() === '규칙 추가')?.click(); }); await p.waitForTimeout(400); const r1 = await rows(); if (r1.length !== 6 || r1[5] !== '매주 금요일 저녁에 끝내지 못한 할 일을 정리해 줘') ibad('규칙이 추가되지 않았습니다 ' + r1.join(' / '));
        await p.evaluate(() => document.querySelector('.set .rrow')?.scrollIntoView({ block: 'start' })); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}${name}_규칙_목록.png` }); await over('규칙 목록');
        await p.evaluate(() => { [...document.querySelectorAll('.set .rrow')].pop()?.querySelector('.btn.rnd')?.click(); }); await p.waitForTimeout(300); if ((await rows()).length !== 5) ibad('규칙이 삭제되지 않았습니다');
        const sw = () => p.evaluate(() => document.querySelector('.set .rrow .sw')?.getAttribute('aria-pressed')); if ((await sw()) !== 'false') ibad('회의 정리 자동 실행이 처음부터 켜져 있습니다'); await p.click('.set .rrow .sw'); await p.waitForTimeout(250); if ((await sw()) !== 'true') ibad('회의 정리 자동 실행이 켜지지 않습니다'); await p.click('.set .rrow .sw'); await p.waitForTimeout(250);
        await p.evaluate(() => { [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '화면')?.click(); }); await p.waitForTimeout(300); }
    }
    // 기록 창(클로드 요청 칸 포함)
    if (scheme !== 'dark' || narrow) { await p.evaluate(() => { location.hash = 'k/movie'; }); await p.waitForTimeout(500); await p.evaluate(() => { [...document.querySelectorAll('.seg button')].find(e => e.textContent.trim() === '갤러리')?.click(); }); await p.waitForTimeout(500); await p.evaluate(() => { document.querySelector('.wcard, [data-id]')?.click(); }); await p.waitForTimeout(700); await p.evaluate(() => { document.querySelector('.sheet .ask')?.scrollIntoView({ block: 'center' }); }); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_기록창.png` }); if (!(await p.$('.sheet .ask'))) errs.push(name + ': 기록 창에 클로드 요청 칸이 없습니다'); await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(400); }
    // 편하게 적은 말로 새 종류를 만들고 지운다
    if (!narrow && scheme === 'light') {
      await p.evaluate(() => { [...document.querySelectorAll('.nav button')].find(e => e.textContent.trim() === '새 종류')?.click(); }); await p.waitForTimeout(400);
      await p.fill('.kin', '전시기록 만들어줘. 어디갔는지 뭐 그런거까지'); await p.waitForTimeout(300); await p.screenshot({ path: `${OUT}${name}_새종류.png` });
      const chips = await p.evaluate(() => [...document.querySelectorAll('.kpv .pchip')].map(e => e.firstChild.textContent)); if (!['장소', '동행', '별점'].every(x => chips.includes(x))) errs.push(name + ': 새 종류의 속성을 알아듣지 못했습니다 ' + chips.join(','));
      await p.press('.kin', 'Enter'); await p.waitForTimeout(700); const h = await p.evaluate(() => document.querySelector('.head h1')?.textContent); if (h !== '전시') errs.push(name + ': 새 종류 이름이 다릅니다 ' + h);
      await p.click('.kdel'); await p.waitForTimeout(200); await p.click('.kdel'); await p.waitForTimeout(700);
      if (await p.evaluate(() => [...document.querySelectorAll('.nav button')].some(e => e.textContent.trim().startsWith('전시')))) errs.push(name + ': 종류가 지워지지 않았습니다');
    }
    // 일기 기록 창: 글을 쓰면 태그와 만난 사람이 붙는지
    if (scheme !== 'dark' || narrow) { await p.evaluate(() => { location.hash = 'k/diary'; }); await p.waitForTimeout(500); await p.evaluate(() => { [...document.querySelectorAll('.seg button')].find(e => e.textContent.trim() === '표')?.click(); }); await p.waitForTimeout(400); await p.evaluate(() => { document.querySelector('.tr[data-id] .lead, .tr[data-id] button')?.click(); }); await p.waitForTimeout(600);
      if (await p.$('.sheet .mdv')) { await p.click('.sheet .mdv'); await p.evaluate(() => { const t = document.querySelector('.sheet textarea.sbody'); t.setSelectionRange(t.value.length, t.value.length); }); await p.keyboard.type(' 퇴근하고 민준이랑 저녁을 먹었다.'); await p.waitForTimeout(900); const got = await p.evaluate(() => [...document.querySelectorAll('.sheet .tg')].map(e => e.textContent.replace('×', ''))); if (!got.some(x => x.includes('민준'))) errs.push(name + ': 글에서 만난 사람이 붙지 않습니다 ' + got.join(',')); await p.evaluate(() => { document.querySelector('.sheet').scrollTop = 0; }); await p.screenshot({ path: `${OUT}${name}_일기창.png` }); } else errs.push(name + ': 일기 기록 창이 열리지 않습니다');
      await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
    // 본문 편집기: 서식이 입혀진 모습, 눌러서 쓰기, 목록 이어 쓰기와 줄 맨 앞 기호, 서식 버튼, 조합 중의 버튼, 체크, 저장 뒤 다시 열어도 유지
    if (scheme !== 'dark' || narrow) {
      const TA = '.sheet textarea.sbody', val = () => p.$eval(TA, e => e.value), bad = m => errs.push(`${name} 편집기: ${m}`);
      const type = async (...xs) => { for (const x of xs) { if (/^(Enter|Tab|Shift\+Tab|Meta\+b|Control\+b)$/.test(x)) await p.keyboard.press(x); else await p.keyboard.type(x); } };
      const look = () => p.evaluate(() => { const q = s => [...document.querySelectorAll('.sheet .mdv ' + s)].map(e => e.textContent); const v = document.querySelector('.sheet .mdv'), sh = document.querySelector('.sheet');
        return { h1: q('.mh.h1'), h2: q('.mh.h2'), ul: q('.mli.ul .mt'), ol: q('.mli.ol'), ck: q('.mli.check .mt'), on: q('.mli.check.on .mt'), deep: [...document.querySelectorAll('.sheet .mdv .mli')].filter(e => e.style.getPropertyValue('--d') === '1').map(e => e.textContent), b: q('b'), q: q('.mq'), hr: q('.mhr').length, text: v ? v.innerText : null, over: sh.scrollWidth - sh.clientWidth }; });
      const openMeeting = async () => { await p.evaluate(() => { location.hash = 'k/meeting'; }); await p.waitForTimeout(500); await p.evaluate(() => { document.querySelector('.ncard')?.click(); }); await p.waitForTimeout(700); };
      await openMeeting();
      let v = await look();
      if (v.text == null) bad('본문이 서식이 입혀진 모습으로 보이지 않습니다');
      else {
        if (v.h2.join() !== '결정,할 일,메모' || v.ul.length !== 3 || v.ck.length !== 2 || v.on.join() !== '한글 입력, 만 건, 기기 두 대 시험' || v.b.join() !== '맥, 아이폰, 아이패드' || v.q.length !== 1) bad('회의록의 서식이 다르게 보입니다 ' + JSON.stringify(v));
        if (/[#>*]|\[\[|- \[/.test(v.text)) bad('마크다운 기호가 그대로 보입니다: ' + v.text);
        await p.evaluate(() => { document.querySelector('.sheet .ed').scrollIntoView({ block: 'start' }); }); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}${name}_편집기_보기.png` });
        // 체크를 누르면 본문의 기호가 바뀐다
        await p.click('.sheet .mdv .mli.check:not(.on) .ck'); await p.waitForTimeout(300);
        if ((await look()).on.length !== 2 || !(await val()).includes('- [x] 화면 눌러 보고 느낌 전하기')) bad('체크를 눌러도 켜지지 않습니다');
        // 글을 누르면 그 자리에서 쓰기로 바뀐다
        await p.click('.sheet .mdv .mq'); await p.waitForTimeout(200);
        const st = await p.evaluate(() => { const t = document.querySelector('.sheet textarea.sbody'), ls = t.value.lastIndexOf('\n', t.selectionStart - 1) + 1; return { focus: document.activeElement === t, line: t.value.slice(ls).split('\n')[0], bar: getComputedStyle(document.querySelector('.sheet .fmt')).visibility, pressed: document.querySelector('.sheet .fmt [aria-pressed="true"]')?.getAttribute('aria-label') }; });
        if (!st.focus || !st.line.startsWith('> 노션에서') || st.bar !== 'visible' || st.pressed !== '인용') bad('누른 자리에서 쓰기로 바뀌지 않습니다 ' + JSON.stringify(st));
        await p.evaluate(() => { const t = document.querySelector('.sheet textarea.sbody'); t.setSelectionRange(t.value.length, t.value.length); });
        const B = process.platform === 'darwin' ? 'Meta+b' : 'Control+b';
        await type('Enter', '# 큰 제목', 'Enter', '- 사과', 'Enter', '배', 'Enter', 'Tab', '감', 'Enter', 'Enter', '귤', 'Enter', 'Enter', 'Enter', '1. 하나', 'Enter', '둘', 'Enter', 'Enter', 'Enter', '[] 장보기', 'Enter');
        await p.click('.sheet .fmt [aria-label="굵게"]'); await type('꼭', B, ' 빨래', 'Enter', 'Enter', '> 인용', 'Enter', 'Enter');
        await p.click('.sheet .fmt [aria-label="구분선"]');
        const want = '\n# 큰 제목\n- 사과\n- 배\n\t- 감\n- 귤\n\n1. 하나\n2. 둘\n\n- [ ] 장보기\n- [ ] **꼭** 빨래\n> 인용\n\n---\n';
        if (!(await val()).endsWith(want)) bad('적은 글이 기대와 다릅니다: ' + JSON.stringify((await val()).slice(-want.length - 20)));
        // 글자 조합 중에 서식 버튼을 눌러도 글자가 겹치거나 사라지지 않는다(크롬의 조합 흉내)
        const cdp = await ctx.newCDPSession(p);
        for (const t of ['ㅎ', '하', '한']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 });
        await p.click('.sheet .fmt [aria-label="글머리 목록"]'); await p.waitForTimeout(150); await type('글');
        for (const t of ['ㄴ', '나', '날']) await cdp.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 });
        await cdp.send('Input.insertText', { text: '날' }); await type('Enter', '둘째'); await cdp.detach();
        if (!(await val()).endsWith(want + '- 한글날\n- 둘째')) bad('조합 중에 버튼을 누르면 글이 깨집니다: ' + JSON.stringify((await val()).slice(-30)));
        await p.evaluate(() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; document.querySelector('.sheet textarea.sbody').scrollIntoView({ block: 'end' }); }); await p.waitForTimeout(250); await p.screenshot({ path: `${OUT}${name}_편집기_쓰기.png` });
        if ((await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollWidth - s.clientWidth; })) > 0) bad('쓰는 동안 기록 창이 가로로 넘칩니다');
        // 칸을 벗어나면 서식이 입혀지고, 0.5초 뒤 저장되어 다시 열어도 그대로다
        const seen = async when => { const v = await look(); if (v.text == null || v.h1.join() !== '큰 제목' || v.ul.slice(-6).join() !== '사과,배,감,귤,한글날,둘째' || v.deep.join() !== '감' || v.ol.join() !== '1.하나,2.둘' || v.ck.slice(-2).join() !== '장보기,꼭 빨래' || v.on.length !== 2 || !v.b.includes('꼭') || v.q.slice(-1)[0] !== '인용' || v.hr !== 1 || v.over > 0) bad(`${when} 서식이 다릅니다 ` + JSON.stringify(v)); };
        await p.click('.sheet .kind'); await p.waitForTimeout(400); await seen('칸을 벗어난 뒤');
        await p.evaluate(() => { document.querySelector('.sheet .mdv .mh.h1').scrollIntoView({ block: 'start' }); }); await p.waitForTimeout(200); await p.screenshot({ path: `${OUT}${name}_편집기_서식.png` });
        await p.keyboard.press('Escape'); await p.waitForTimeout(400);
        const card = await p.evaluate(() => document.querySelector('.ncard p')?.innerText || '');
        if (/[#>*]|\[\[|- \[/.test(card) || !card.startsWith('결정')) bad('리스트의 요약에 기호가 보입니다: ' + card);
        await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(700); await openMeeting(); await seen('다시 연 뒤');
      }
      await p.keyboard.press('Escape'); await p.waitForTimeout(300);
    }
    // 하루 한 문제의 기록 창
    if (scheme !== 'dark' || narrow) { await p.evaluate(() => { location.hash = 'today'; }); await p.waitForTimeout(500); await p.evaluate(() => { [...document.querySelectorAll('.draft .btn')].find(e => /풀기/.test(e.textContent))?.click(); }); await p.waitForTimeout(700); await p.screenshot({ path: `${OUT}${name}_문제.png` }); if (!(await p.$('.sheet .quiz-q'))) errs.push(name + ': 오늘의 문제가 열리지 않습니다');
      else { const sol = () => p.evaluate(() => { const b = [...document.querySelectorAll('.sheet .btn')].find(e => e.textContent.trim() === '해설 보기'); return b ? !b.disabled : null; }); const before = await sol();
        if (before === false) { await p.focus('.sheet textarea.sbody'); await p.keyboard.type('- 답은 3번'); await p.waitForTimeout(800); if (await sol()) errs.push(name + ': 답이 열 글자가 안 되는데 해설이 열립니다'); await p.keyboard.type('이고, 이유는 조건 둘이 겹쳐서다'); await p.waitForTimeout(800); if (!(await sol())) errs.push(name + ': 답을 적어도 해설이 열리지 않습니다'); } }
      await p.keyboard.press('Escape'); await p.waitForTimeout(300); await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(400); }
    // 새 기능: 검색, 알아서 만든 보기, 말로 만들기, 계산 칸, 시뮬레이션, 드릴다운, 메뉴 묶음 접기
    if (name !== '샘플_넓은_어두운') {
      const bad = m => errs.push(`${name} 새 기능: ${m}`), W = (ms = 400) => p.waitForTimeout(ms), nav = async r => { await p.keyboard.press('Escape'); await p.evaluate(r => { location.hash = r; }, r); await W(550); };
      const shot = async n => { await W(250); await p.screenshot({ path: `${OUT}${name}_${n}.png` }); const ov = await p.evaluate(() => { const d = document.documentElement, m = document.querySelector('#main'); return [d.scrollWidth - d.clientWidth, m.scrollWidth - m.clientWidth]; }); if (ov[0] > 0 || ov[1] > 0) errs.push(`${name}_${n}: 가로 넘침 ${ov}`); };
      const click = async (sel, text, exact = false) => { const ok = await p.evaluate(([sel, text, exact]) => { const el = [...document.querySelectorAll(sel)].find(e => (text == null || (exact ? e.textContent.trim() === text : e.textContent.includes(text))) && e.getClientRects().length); if (!el) return false; el.click(); return true; }, [sel, text, exact]); if (!ok) bad(`못 찾음 ${sel} "${text ?? ''}"`); await W(); return ok; };
      const texts = sel => p.evaluate(sel => [...document.querySelectorAll(sel)].filter(e => e.getClientRects().length).map(e => e.textContent.trim()), sel), has = sel => p.evaluate(sel => !!document.querySelector(sel), sel);
      const view = v => click('.head .seg button', v, true);
      // 그룹 고르기: 아이폰 폭에서는 필터 창 안에 있다(고르면 창이 닫힌다)
      const group = async g => { if (narrow) { await click('.bar .tool', '필터', true); await click('.fsh .dd.tool', '그룹'); } else await click('.bar .dd.tool', '그룹'); await click('.pop .opt', g, true); };
      // 1. 검색: 단어로 찾고 강조하고, 종류로 좁히고, 종류별로 보고, 눌러서 열고, 최근 검색어가 남는다. 단축키로도 열린다
      await nav('today'); await p.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+K' : 'Control+Shift+K'); await W(500);
      if (!(await has('#search-in'))) { bad('단축키로 검색 화면이 열리지 않습니다'); await nav('search'); }
      await p.fill('#search-in', '결심'); await W();
      let sr = await p.evaluate(() => ({ n: document.querySelectorAll('.sr').length, marks: [...document.querySelectorAll('.sr mark')].map(e => e.textContent), kinds: [...document.querySelectorAll('.sfc[aria-label="종류"] .chip')].map(e => e.textContent) }));
      if (sr.n < 1 || !sr.marks.includes('결심')) bad('검색 결과와 강조가 보이지 않습니다 ' + JSON.stringify(sr));
      await p.fill('#search-in', '기록'); await W(); await shot('검색'); if (!(await texts('.sfc[aria-label="종류"] .chip')).some(k => k.startsWith('메모'))) bad('검색의 종류 조건이 보이지 않습니다');
      const all0 = (await texts('.sr')).length; await click('.sfc[aria-label="종류"] .chip', '메모'); const only = await texts('.sr .sr-m');
      if (!only.length || only.length >= all0 || !only.every(t => t.startsWith('메모'))) bad('종류로 좁혀지지 않습니다 ' + only.join('/'));
      await click('.sfc[aria-label="종류"] .chip', '메모'); await view('종류별'); if (!(await texts('.srl .gh')).length) bad('종류별로 묶이지 않습니다'); await shot('검색_종류별'); await view('최신순');
      await p.fill('#search-in', '결심'); await W(); await click('.sr', null); if (!(await has('.sheet'))) bad('검색 결과를 눌러도 기록이 열리지 않습니다'); await p.keyboard.press('Escape'); await W();
      await p.fill('#search-in', ''); await W(); if (!(await texts('.sfc .chip')).includes('결심')) bad('최근 검색어가 남지 않습니다');
      // 2. 알아서 만든 보기: 알약을 누르면 필터와 정렬이 걸린다. 가계부는 표로 옮겨 간다
      await nav('k/movie'); const pills = await texts('.lz .chip');
      if (!['전체', '올해 본 것(별점 높은 순)', '예정', '별점 4.5 이상'].every(x => pills.some(t => t.startsWith(x)))) bad('영화의 보기가 준비되어 있지 않습니다 ' + pills.join('/'));
      await click('.lz .chip', '올해 본 것'); const fc = await texts('.bar .fchip'); if (fc.join() !== '날짜: 올해,상태: 완료') bad('보기를 눌러도 필터가 걸리지 않습니다 ' + fc.join());
      await view('표'); const stars = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id] .stars')].map(e => Number(e.style.getPropertyValue('--r')))); if (stars.length < 2 || stars.some((x, i) => i && x > stars[i - 1])) bad('별점 높은 순으로 정렬되지 않습니다 ' + stars.join());
      await shot('영화_보기'); await click('.lz .chip', '전체', true); await view('갤러리');
      await nav('k/todo'); const tp = await texts('.lz .chip'); if (!tp.some(t => t.startsWith('이번 주 기한')) || !tp.some(t => t.startsWith('기한 지남'))) bad('할 일의 보기가 준비되어 있지 않습니다 ' + tp.join('/'));
      await nav('k/money'); await click('.lz .chip', '이번 달 큰 지출'); const amts = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id] .c.number')].map(e => Number(e.textContent.replace(/[^\d]/g, ''))));
      if (!amts.length || amts.some((x, i) => i && x > amts[i - 1])) bad('이번 달 큰 지출이 표로 열리지 않거나 큰 순이 아닙니다 ' + amts.slice(0, 5).join());
      await shot('가계부_보기');
      // 드릴다운: 표의 합계를 누르면 그 합계를 이루는 기록이 그 자리에서 열리고, Esc로 닫힌다
      await click('.tr.f .dk', null); if (!(await has('.drill .dr-row'))) bad('합계를 눌러도 목록이 열리지 않습니다'); await shot('드릴다운_합계'); await p.keyboard.press('Escape'); await W(250); if (await has('.drill')) bad('Esc로 목록이 닫히지 않습니다');
      await click('.lz .chip', '전체', true); await view('달마다');
      // 3. 말로 보기 만들기: 해석을 먼저 보여 주고, 저장하면 알약이 생긴다. 못 알아들은 말은 샘플에서 클로드 안내만 나온다
      await nav('k/movie'); await click('.lz .tool', '말로 만들기'); await p.fill('.words .kin', '올해 본 영화만 별점 높은 순으로'); await W(300);
      const pv = await texts('.wpv .pchip'); if (pv.join() !== '날짜: 올해,상태: 완료,별점 높은 순') bad('말로 적은 보기를 알아듣지 못했습니다 ' + pv.join());
      await shot('말로만들기'); await p.fill('.words .wnm', '올해 본 영화'); await click('.words .btn', '보기로 저장', true);
      const savedPill = await p.evaluate(() => { const e = [...document.querySelectorAll('.lz .chip')].find(x => x.textContent.startsWith('올해 본 영화')); return e ? e.getAttribute('aria-pressed') : null; }); if (savedPill !== 'true') bad('저장한 보기가 알약으로 생기지 않습니다 ' + savedPill);
      await click('.lz .tool', '말로 만들기'); await p.fill('.words .kin', '재미있었던 영화'); await W(300);
      const off = await p.evaluate(() => ({ note: document.querySelector('.words .btns .note-ex')?.textContent || '', ask: [...document.querySelectorAll('.words .btn')].some(e => e.textContent.includes('클로드에게')) })); if (!/샘플에서는 정해진 규칙으로/.test(off.note) || off.ask) bad('샘플에서 클로드 해석 안내가 꺼진 상태로 보이지 않습니다 ' + JSON.stringify(off));
      await shot('말로만들기_못알아들음'); await click('.words .btn', '닫기', true); await click('.lzx', null); if ((await texts('.lz .chip')).some(t => t.startsWith('올해 본 영화'))) bad('저장한 보기가 삭제되지 않습니다');
      await nav('k/trip'); await click('.lz .tool', '말로 만들기'); await p.fill('.words .kin', '동행이 민준인 여행을 최근 순으로'); await W(300);
      if ((await texts('.wpv .pchip')).join() !== '동행 민준 포함,시작일 최신순') bad('동행으로 좁히는 말을 알아듣지 못했습니다 ' + (await texts('.wpv .pchip')).join()); await p.keyboard.press('Enter'); await W();
      await view('표'); if ((await texts('.tr[data-id] .c.ti')).join() !== '제주 3박 4일') bad('동행으로 좁혀지지 않습니다 ' + (await texts('.tr[data-id] .c.ti')).join());
      // 4. 계산 칸(롤업): 여행 기간의 지출, 레시피를 해 먹은 횟수, 프로젝트의 남은 업무와 완료율. 숫자를 누르면 그 기록들이 열린다
      await click('.lz .chip', '전체', true); const trip = await p.evaluate(() => ({ head: [...document.querySelectorAll('.tr.h .ru')].map(e => e.textContent), row: [...document.querySelectorAll('.tr[data-id]')].find(e => e.textContent.includes('제주'))?.querySelector('.ru')?.textContent }));
      if (trip.head.join() !== '기간 지출' || trip.row !== '158,000') bad('여행의 기간 지출이 계산되지 않습니다 ' + JSON.stringify(trip));
      await nav('k/recipe'); await view('표'); const ate = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id]')].map(e => [e.querySelector('.ti').textContent, e.querySelector('.ru')?.textContent].join(' ')).sort().join()); if (ate !== '달걀 볶음밥 0,돼지고기 김치찌개 2,두부 애호박 된장찌개 3') bad('레시피의 해 먹은 횟수가 다릅니다 ' + ate); await view('갤러리');
      await nav('k/wproject'); await view('표'); await shot('계산칸');
      const pj = await p.evaluate(() => { const r = [...document.querySelectorAll('.tr[data-id]')].find(e => e.textContent.includes('11월 결산')); return r ? [...r.querySelectorAll('.ru')].map(e => e.textContent).join() : ''; }); if (pj !== '3,25%') bad('프로젝트의 남은 업무와 완료율이 다릅니다 ' + pj);
      await p.evaluate(() => { [...document.querySelectorAll('.tr[data-id]')].find(e => e.textContent.includes('11월 결산')).querySelector('.ru').click(); }); await W();
      const dr = await p.evaluate(() => ({ title: document.querySelector('.drill .dr-h b')?.textContent, rows: document.querySelectorAll('.drill .dr-row').length, focus: document.activeElement?.classList.contains('dr-row') })); if (dr.title !== '11월 결산, 남은 업무' || dr.rows !== 3 || !dr.focus) bad('계산 칸을 눌러도 그 업무들이 열리지 않습니다 ' + JSON.stringify(dr));
      await shot('드릴다운_계산칸');
      // 키보드: 화살표로 옮기고 Enter로 기록을 열고, 기록 창을 닫으면 목록으로 돌아온다
      await p.keyboard.press('ArrowDown'); await p.keyboard.press('Enter'); await W(600); if (!(await has('.sheet')) || (await has('.drill'))) bad('목록에서 Enter로 기록이 열리지 않습니다');
      await p.keyboard.press('Escape'); await W(500); if ((await has('.sheet')) || !(await has('.drill'))) bad('기록 창을 닫아도 목록으로 돌아오지 않습니다');
      await click('.drill .dr-f .btn', '이 조건으로 표 보기'); const tf = await p.evaluate(() => ({ h: document.querySelector('.head h1')?.textContent, chips: [...document.querySelectorAll('.bar .fchip')].map(e => e.textContent).join(), rows: document.querySelectorAll('.tr[data-id]').length })); if (tf.h !== '업무' || tf.chips !== '프로젝트: 11월 결산,상태: 완료 제외' || tf.rows !== 3) bad('같은 조건으로 표가 열리지 않습니다 ' + JSON.stringify(tf));
      await click('.lz .chip', '전체', true);
      // 말로 계산 칸 만들기: 해석을 보여 주고, 추가하면 표에 칸이 생긴다(A회계법인은 11월 결산과 끝난 10월 결산 둘). 다 쓴 칸은 지운다
      await nav('k/worg'); await view('표'); await click('.lz .tool', '말로 만들기'); await p.fill('.words .kin', '회사마다 프로젝트 수 보여 줘'); await W(300);
      const rp = await texts('.wpv .pchip'); if (rp.length !== 1 || !rp[0].startsWith('프로젝트 수') || !rp[0].includes('프로젝트에서 회사 칸이 이 회사인 기록의 개수')) bad('말로 적은 계산 칸을 알아듣지 못했습니다 ' + rp.join());
      await shot('말로만들기_계산칸'); await click('.words .btn', '계산 칸 추가', true); const oc = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id]')].map(e => e.querySelector('.ru')?.textContent).sort().reverse().join()); if (oc !== '2,1,1,0') bad('말로 만든 계산 칸이 표에 생기지 않습니다 ' + oc);
      await click('.lz .tool', '말로 만들기'); await click('.words .tg button', null); if (await has('.tr.h .ru')) bad('계산 칸이 삭제되지 않습니다'); await p.keyboard.press('Escape'); await W(200);
      // 기록 창에도 계산 칸이 보인다
      await nav('k/wproject'); await click('.tr[data-id] .c.ti', '11월 결산'); await W(400); if (!(await texts('.sheet .props dt')).includes('남은 업무') || !(await texts('.sheet .rub')).some(t => t.startsWith('25%'))) bad('기록 창에 계산 칸이 보이지 않습니다'); await shot('기록창_계산칸'); await p.keyboard.press('Escape'); await W();
      // 5. 시뮬레이션: 인사이트의 가계부 카드에서 펼치고, 조절하면 선과 글이 바뀌고, 목표로 저장하면 설정에 남는다
      await nav('insights'); const simBtn = await p.evaluate(() => { const a = [...document.querySelectorAll('.in')].find(e => e.querySelector('.in-a')?.textContent === '가계부' && [...e.querySelectorAll('.btn')].some(b => b.textContent.includes('직접 조절해 보기'))); if (!a) return false; a.setAttribute('data-test', 'money'); [...a.querySelectorAll('.btn')].find(b => b.textContent.includes('직접 조절해 보기')).click(); return true; });
      if (!simBtn) bad('가계부 카드에 직접 조절해 보기가 없습니다'); await W(500);
      const sim = () => p.evaluate(() => { const a = document.querySelector('.in[data-test="money"]'), q = s => a?.querySelector(s); return { main: q('.sim-r b')?.textContent || '', sub: q('.sim-r span')?.textContent || '', base: q('.sim-c .base')?.getAttribute('d') || '', next: q('.sim-c .next')?.getAttribute('d') || '', levers: a ? a.querySelectorAll('.lv').length : 0, save: [...(a?.querySelectorAll('.sim-top .btn') || [])].map(b => [b.textContent, b.disabled].join(':')).join() }; });
      let s0 = await sim(); if (!s0.base || s0.levers < 3 || !/지금처럼 쓰면/.test(s0.main)) bad('시뮬레이션이 펼쳐지지 않습니다 ' + JSON.stringify({ ...s0, base: s0.base.length, next: s0.next.length }));
      await p.evaluate(() => { const a = document.querySelector('.in[data-test="money"]'); a.scrollIntoView({ block: 'start' }); }); await shot('시뮬레이션_처음');
      for (let i = 0; i < 3; i++) await p.evaluate(() => { document.querySelector('.in[data-test="money"] .lv .btn.rnd').click(); }); await W(300);
      // 막대를 끌어도 바뀐다
      await p.evaluate(() => { const r = document.querySelectorAll('.in[data-test="money"] .lv .rng')[1], set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set; set.call(r, String(Number(r.min))); r.dispatchEvent(new Event('input', { bubbles: true })); r.dispatchEvent(new Event('change', { bubbles: true })); }); await W(300);
      const s1 = await sim(); if (!/지출이 [\d,]+원 줄어듭니다/.test(s1.main) || s1.next === s1.base || s1.base !== s0.base) bad('조절해도 선과 글이 바뀌지 않습니다 ' + JSON.stringify({ main: s1.main, sub: s1.sub }));
      await shot('시뮬레이션');
      // 차트 위에 올리면 그날의 두 값이 보인다
      if (!narrow) { const box = await p.$('.in[data-test="money"] .sim-c svg'), bb = await box.boundingBox(); await p.mouse.move(bb.x + bb.width * 0.6, bb.y + bb.height * 0.5); await W(200); if (!/조절한 뒤|실제/.test((await texts('.sim-tip')).join())) bad('차트에 올려도 값이 보이지 않습니다'); await shot('시뮬레이션_값'); await p.mouse.move(5, 5); }
      // 분류 이름을 누르면 기준이 된 내역이 열린다
      await click('.in[data-test="money"] .lv-n.dk', null); if (!(await has('.drill .dr-row'))) bad('시뮬레이션의 분류를 눌러도 내역이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
      await p.evaluate(() => { [...document.querySelectorAll('.in[data-test="money"] .sim-top .btn')].find(b => b.textContent.includes('목표로 저장'))?.click(); }); await W(500);
      const goal = await p.evaluate(async () => { const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }); const st = await new Promise(res => { const q = db.transaction('meta').objectStore('meta').get('settings'); q.onsuccess = () => res(q.result); }); return st?.goal || null; });
      if (!goal || !(goal.total > 0) || !Object.keys(goal.cats).length) bad('목표가 저장되지 않습니다 ' + JSON.stringify(goal));
      else { await nav('k/money'); await view('달마다'); if (goal.period !== await p.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })) await click('.calnav .btn.rnd[aria-label="다음 달"]', null); const ls = await p.evaluate(() => document.querySelector('.lsum')?.textContent || ''); if (!/목표/.test(ls) || !ls.includes(goal.total.toLocaleString('ko-KR'))) bad('저장한 목표가 가계부의 예산에 반영되지 않습니다 ' + ls); await shot('가계부_목표'); await click('.lsum .gclr', null); await p.evaluate(() => { [...document.querySelectorAll('.calnav .btn')].find(b => b.textContent.trim() === '이번 달')?.click(); }); await W(4800); await nav('k/money'); } // 보고 있던 달은 다녀와도 남으므로 이번 달로 돌려 둔다 // 알림 띠가 사라진 뒤에 다음 화면을 찍는다
      // 운동에도 같은 틀을 쓴다
      await nav('insights'); const run = await p.evaluate(() => { const a = [...document.querySelectorAll('.in')].find(e => e.querySelector('.in-a')?.textContent === '운동'); if (!a) return false; a.setAttribute('data-test', 'run'); [...a.querySelectorAll('.btn')].find(b => b.textContent.includes('직접 조절해 보기'))?.click(); return true; }); await W(500);
      if (!run) bad('운동 카드가 없습니다'); else { await p.evaluate(() => { [...document.querySelectorAll('.in[data-test="run"] .lv .btn.rnd')][1].click(); }); await W(300); const rt = await p.evaluate(() => document.querySelector('.in[data-test="run"] .sim-r b')?.textContent || ''); if (!/km 늘어납니다/.test(rt)) bad('운동 시뮬레이션이 바뀌지 않습니다 ' + rt); await p.evaluate(() => { document.querySelector('.in[data-test="run"]').scrollIntoView({ block: 'start' }); }); await shot('시뮬레이션_운동'); }
      // 6. 드릴다운: 인사이트의 막대와 근거 줄, 묶음으로 한 단계 더, 창 밖을 누르면 닫힘
      await p.evaluate(() => { document.getElementById('main').scrollTo(0, 0); }); await W(200);
      const bar = await p.evaluate(() => { const a = [...document.querySelectorAll('.in')].find(e => e.querySelector('h3')?.textContent.includes('지출의')); const b = a?.querySelector('.in-bars .lbar.dk'); if (!b) return null; b.scrollIntoView({ block: 'center' }); b.click(); return b.querySelector('span').textContent; }); await W();
      const bd = await p.evaluate(() => ({ title: document.querySelector('.drill .dr-h b')?.textContent, sub: document.querySelector('.drill .dr-h small')?.textContent, rows: document.querySelectorAll('.drill .dr-row').length })); if (!bar || bd.title !== `${bar} 이번 달 지출` || !bd.rows || !/합계 [\d,]+원/.test(bd.sub || '')) bad('인사이트의 막대를 눌러도 내역이 열리지 않습니다 ' + JSON.stringify([bar, bd]));
      await shot('드릴다운_인사이트'); await p.evaluate(() => { document.querySelector('.pop-bd').click(); }); await W(250); if (await has('.drill')) bad('창 밖을 눌러도 목록이 닫히지 않습니다');
      const ev = await p.evaluate(() => { const a = [...document.querySelectorAll('.in')].find(e => e.querySelector('h3')?.textContent.includes('지출의')), b = a && [...a.querySelectorAll('.ev')].find(e => e.textContent.includes('총지출')); if (!b) return false; b.click(); return true; }); await W();
      if (!ev || !(await has('.drill .dr-row.g'))) bad('근거 줄을 눌러도 분류별 묶음이 열리지 않습니다'); else { await shot('드릴다운_묶음'); await click('.drill .dr-row.g', null); const deep = await p.evaluate(() => ({ back: !!document.querySelector('.drill .dr-h [aria-label="뒤로"]'), rows: document.querySelectorAll('.drill .dr-row:not(.g)').length, t: document.querySelector('.drill .dr-h b')?.textContent })); if (!deep.back || !deep.rows || !/이번 달 지출, /.test(deep.t || '')) bad('묶음에서 한 단계 더 들어가지 않습니다 ' + JSON.stringify(deep));
        await p.keyboard.press('Escape'); await W(250); if (!(await has('.drill .dr-row.g'))) bad('Esc로 한 단계 나오지 않습니다'); await p.keyboard.press('Escape'); await W(250); if (await has('.drill')) bad('Esc로 목록이 닫히지 않습니다'); }
      // 오늘 화면의 숫자, 가계부의 분류 막대와 날짜별 합계, 캘린더의 날짜, 태그의 개수
      await nav('today'); await click('.tstats .dk', '작성한 기록'); if (!(await has('.drill .dr-row'))) bad('오늘의 숫자를 눌러도 목록이 열리지 않습니다'); await shot('드릴다운_오늘'); await p.keyboard.press('Escape'); await W(250);
      await click('.tstats .dk', '오늘 지출'); if ((await p.evaluate(() => document.querySelector('.drill .dr-h b')?.textContent)) !== '오늘 지출') bad('오늘 지출을 눌러도 내역이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
      await nav('k/money'); await click('.lgrid .lbar.dk', null); const lb = await p.evaluate(() => ({ rows: document.querySelectorAll('.drill .dr-row').length, table: [...document.querySelectorAll('.drill .dr-f .btn')].some(b => b.textContent.includes('이 조건으로 표 보기')) })); if (!lb.rows || !lb.table) bad('가계부의 분류 막대를 눌러도 내역이 열리지 않습니다'); await shot('드릴다운_가계부'); await p.keyboard.press('Escape'); await W(250);
      await click('.lday .lh .dk', null); if (!(await has('.drill .dr-row'))) bad('날짜별 합계를 눌러도 내역이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
      await view('캘린더'); await p.evaluate(() => { document.querySelector('.day .dsum')?.closest('.day').click(); }); await W(); const cd = await p.evaluate(() => ({ rows: document.querySelectorAll('.drill .dr-row').length, add: [...document.querySelectorAll('.drill .dr-f .btn')].some(b => b.textContent.includes('이 날짜에 새 기록 추가')) })); if (!cd.rows || !cd.add) bad('캘린더의 날짜를 눌러도 그날의 내역이 열리지 않습니다'); await shot('드릴다운_캘린더'); await p.keyboard.press('Escape'); await W(250); await view('달마다');
      await nav('tags'); await click('.chipg .cnb', null); if (!(await has('.drill .dr-row'))) bad('태그의 개수를 눌러도 목록이 열리지 않습니다'); await shot('드릴다운_태그'); await p.keyboard.press('Escape'); await W(250);
      // 그룹 머리
      await nav('k/money'); await view('표'); await group('분류'); await click('.gh .dk', null); if (!(await has('.drill .dr-row'))) bad('그룹 머리를 눌러도 목록이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250); await group('없음'); await view('달마다');
      // 8. 메뉴의 묶음 접기: 넓은 화면은 옆 메뉴에서, 좁은 화면은 더보기에서. 접힌 상태는 다시 열어도 남는다
      if (await p.evaluate(() => !!document.querySelector('.side')?.getClientRects().length)) {
        await nav('today'); const vis = () => p.evaluate(() => { const g = [...document.querySelectorAll('.ng')].find(e => e.querySelector('.ngl')?.textContent.startsWith('작품')); return { exp: g.querySelector('.ngl').getAttribute('aria-expanded'), n: g.querySelector('.ngl .n')?.textContent || '', shown: [...g.querySelectorAll('.ngb button')].filter(b => getComputedStyle(b).visibility !== 'hidden' && b.getBoundingClientRect().height > 4).map(b => b.textContent.replace(/\d+$/, '')) }; });
        await p.evaluate(() => { [...document.querySelectorAll('.ngl')].find(e => e.textContent.startsWith('작품')).click(); }); await W(600); let f = await vis(); if (f.exp !== 'false' || f.shown.length || f.n !== '3') bad('묶음이 접히지 않습니다 ' + JSON.stringify(f)); await shot('메뉴_접음');
        await nav('k/book'); f = await vis(); if (f.shown.join() !== '책') bad('접힌 묶음에서 지금 화면의 항목이 보이지 않습니다 ' + JSON.stringify(f));
        await p.reload(); await p.waitForSelector('.app'); await W(700); f = await vis(); if (f.exp !== 'false') bad('접힌 상태가 남지 않습니다');
        await p.focus('.ng[data-fold] .ngl'); await p.keyboard.press('Enter'); await W(600); f = await vis(); if (f.exp !== 'true' || f.shown.length < 4) bad('키보드로 묶음이 펴지지 않습니다 ' + JSON.stringify(f));
      } else {
        await nav('menu'); const mv = () => p.evaluate(() => { const b = [...document.querySelectorAll('.ghf')].find(e => e.textContent.startsWith('요리')); return { exp: b.getAttribute('aria-expanded'), h: Math.round(b.nextElementSibling.getBoundingClientRect().height), n: b.querySelector('span')?.textContent || '' }; });
        await p.evaluate(() => { [...document.querySelectorAll('.ghf')].find(e => e.textContent.startsWith('요리')).click(); }); await W(700); let m = await mv(); if (m.exp !== 'false' || m.h > 2 || m.n !== '4가지') bad('더보기에서 묶음이 접히지 않습니다 ' + JSON.stringify(m)); await shot('더보기_접음');
        await p.evaluate(() => { [...document.querySelectorAll('.ghf')].find(e => e.textContent.startsWith('요리')).click(); }); await W(700); m = await mv(); if (m.exp !== 'true' || m.h < 100) bad('더보기에서 묶음이 펴지지 않습니다 ' + JSON.stringify(m));
      }
      // 다녀와도 남는 것: 종류의 그룹과 정렬은 다른 화면에 다녀오고 새로 고쳐도 그대로다(기기에 저장). 가계부의 보고 있던 달과 고른 태그는 다녀와도 그대로이고, 새로 고치면 처음으로 돌아간다
      { const groups = () => texts('.tbx .gh .dk'), sortOn = () => p.evaluate(() => { const b = document.querySelector('.tr.h button[data-on]'); return b ? b.textContent + b.dataset.on : ''; });
        await nav('k/book'); await view('표'); await group('상태'); await click('.tr.h button', '별점', true); const g0 = await groups(), s0 = await sortOn();
        if (g0.length < 2 || !s0.startsWith('별점')) bad('그룹과 정렬이 걸리지 않습니다 ' + JSON.stringify([g0, s0]));
        await nav('today'); await nav('k/book'); if ((await groups()).join() !== g0.join() || (await sortOn()) !== s0) bad('다른 화면에 다녀오면 그룹이나 정렬이 풀립니다 ' + JSON.stringify([await groups(), await sortOn()]));
        await p.reload(); await p.waitForSelector('.app'); await W(700); if ((await groups()).join() !== g0.join() || (await sortOn()) !== s0) bad('새로 고치면 그룹이나 정렬이 풀립니다 ' + JSON.stringify([await groups(), await sortOn()]));
        await shot('그룹_유지'); await click('.lz .chip', '전체', true); if ((await groups()).length) bad('전체를 눌러도 그룹이 풀리지 않습니다'); await p.reload(); await p.waitForSelector('.app'); await W(700); if ((await groups()).length) bad('푼 그룹이 새로 고친 뒤 다시 걸립니다'); await view('갤러리');
        await nav('k/money'); await view('달마다'); const m0 = await p.evaluate(() => document.querySelector('.calnav b span')?.textContent); await click('.calnav .btn.rnd[aria-label="이전 달"]', null); const m1 = await p.evaluate(() => document.querySelector('.calnav b span')?.textContent);
        await nav('today'); await nav('k/money'); const m2 = await p.evaluate(() => document.querySelector('.calnav b span')?.textContent); if (m1 === m0 || m2 !== m1) bad('가계부에서 보고 있던 달이 다녀오면 바뀝니다 ' + [m0, m1, m2].join()); await click('.calnav .btn', '이번 달', true);
        await nav('tags'); await click('.chipg .chip', null); const t1 = await p.evaluate(() => document.querySelector('.chipg[data-on] .chip')?.textContent); await nav('today'); await nav('tags'); const t2 = await p.evaluate(() => document.querySelector('.chipg[data-on] .chip')?.textContent || ''); if (!t1 || t1 !== t2) bad('고른 태그가 다녀오면 풀립니다 ' + [t1, t2].join()); await click('.chipg[data-on] .chip', null); }
      // 10. 제텔카스텐, 수신함, 오늘의 핵심 3가지: 샘플에서 살아 보이는지, 클로드를 부르는 버튼은 안내로 바뀌어 있는지
      { await nav('today'); const cs = await p.evaluate(() => [...document.querySelectorAll('.draft')].map(e => e.dataset.card)); if (!['focus', 'recv', 'tidy'].every(x => cs.includes(x))) bad('새 카드가 오늘 화면에 없습니다 ' + cs.join());
        if (await p.evaluate(() => [...document.querySelectorAll('.draft button')].some(b => /클로드에게 (분류 맡기기|제안 요청)/.test(b.textContent)))) bad('샘플에서 클로드를 부르는 버튼이 보입니다');
        const fxs = await p.evaluate(() => [...document.querySelectorAll('.draft[data-card="focus"] .fx .o b')].map(e => e.textContent).join()); if (fxs !== '월말 보고 자료 초안,기록 앱 한글 입력 점검') bad('오늘의 핵심 예시가 보이지 않습니다 ' + fxs);
        if (!/배정 2시간/.test(await p.evaluate(() => document.querySelector('.fx-b')?.textContent || ''))) bad('배정한 시간이 보이지 않습니다');
        // 시간 재기: 다른 화면에 다녀와도 이어지고, 정지하면 멈춘다
        await p.evaluate(() => document.querySelector('.draft[data-card="focus"]').scrollIntoView({ block: 'start' })); await click('.draft[data-card="focus"] .fx-t', '시작'); await nav('k/note'); await nav('today'); await W(900);
        if (!(await has('.fx[data-run]')) || !/^40:\d\d$/.test(await p.evaluate(() => document.querySelector('.fx-ck')?.textContent || ''))) bad('다른 화면에 다녀오면 시간 재기가 끊깁니다 ' + await p.evaluate(() => document.querySelector('.fx-ck')?.textContent));
        await p.evaluate(() => document.querySelector('.draft[data-card="focus"]').scrollIntoView({ block: 'start' })); await shot('핵심_재는중'); await click('.fx[data-run] .fx-t', '정지'); if (await has('.fx[data-run]')) bad('정지해도 멈추지 않습니다');
        await click('.draft[data-card="focus"] .btn', '하루 마무리'); if (!(await has('.fx-e input'))) bad('하루 마무리에 이유를 적는 칸이 없습니다'); await p.evaluate(() => document.querySelector('.fx-e').scrollIntoView({ block: 'center' })); await shot('핵심_마무리'); await click('.fx-e .btn', '취소', true);
        await click('.fx-b .dk', null); if ((await p.evaluate(() => document.querySelector('.drill .dr-h b')?.textContent)) !== '오늘의 핵심 3가지') bad('배정한 시간을 눌러도 목록이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
        { // 데이터베이스 기능의 예시: 영화 표의 합계 줄(별점 평균), 스크랩의 관계 속성(관련 책)과 책 쪽의 반대쪽 관계
          const cur = () => p.evaluate(() => document.querySelector('.head .seg button[aria-pressed="true"]')?.textContent.trim());
          await nav('k/movie'); const v0 = await cur(); await view('표'); const f = await p.evaluate(() => document.querySelector('.tr.f')?.textContent || ''); if (!/평균/.test(f)) bad('영화 표의 합계 줄에 별점 평균이 없습니다: ' + f);
          await nav('k/clip'); const v1 = await cur(); await view('표'); const rel = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id] .dd.relpk')].map(e => e.textContent).join('|')); if (!/불변의 법칙/.test(rel)) bad('스크랩 표의 관계 칸이 제목으로 보이지 않습니다: ' + rel);
          await p.evaluate(() => { [...document.querySelectorAll('.tr.h .c')].find(e => e.textContent.trim() === '관련 책')?.querySelector('.hmn')?.click(); }); await W(300); if (!(await has('.cm-i'))) bad('표 머리의 칸 메뉴가 열리지 않습니다'); await p.keyboard.press('Escape'); await W(200); await view(v1); await nav('k/movie'); await view(v0); } // 뒤의 확인이 기대하는 처음 보기로 돌려 둔다
        await nav('k/focus'); { const ems = () => p.evaluate(() => document.querySelectorAll('.cal .day .dl em').length); let n = await ems(); if (n < 6) { await p.evaluate(() => document.querySelector('.calnav [aria-label="이전 달"]')?.click()); await W(300); n += await ems(); await p.evaluate(() => document.querySelector('.calnav [aria-label="다음 달"]')?.click()); await W(300); } if (n < 6) bad('지난 계획이 캘린더에 보이지 않습니다'); } await shot('핵심_캘린더'); // 달 초에는 지난 계획이 지난달에 있으므로 지난달까지 센다
        // 수신함: 한 건씩 보내는 버튼이 있고, 클로드에게 맡기는 자리는 안내로 바뀌어 있다. 빠른 입력은 확신하지 못한 글을 수신함으로 보낸다
        await nav('k/inbox'); if ((await p.evaluate(() => document.querySelectorAll('.tray-i').length)) !== 3 || !(await texts('.tray-i .tray-a .tool')).includes('할 일로')) bad('수신함의 예시와 보내기 버튼이 보이지 않습니다');
        if (!/샘플에서는 클로드에게 분류를 맡길 수 없습니다/.test(await p.evaluate(() => document.querySelector('.tray')?.textContent || ''))) bad('수신함에 샘플 안내가 없습니다'); await shot('수신함');
        await click((await p.evaluate(() => !!document.querySelector('.side')?.getClientRects().length)) ? '.quick' : '.tab .add', null); const pv = async t => { await p.fill('#cap-in', t); await W(250); return p.evaluate(() => document.querySelector('.cap .pv .kind')?.textContent.trim()); };
        if ((await pv('치과 예약 알아보기')) !== '수신함' || (await pv('오늘 한강 산책, 바람이 차고 맑았다')) !== '일기') bad('빠른 입력이 수신함과 일기를 가리지 못합니다'); await p.keyboard.press('Escape'); await W(250);
        // 메모: 제텔카스텐 안내, 단계별 보기, 연결 지도(점을 누르면 열리고 태그를 고르면 흐려진다), 기록 창의 정리 띠와 언급과 작은 지도
        await nav('k/note'); if ((await p.evaluate(() => document.querySelector('.head .mth')?.textContent || '')) !== '제텔카스텐' || !/메모 단계/.test(await p.evaluate(() => document.querySelector('.zk summary')?.textContent || ''))) bad('메모 화면에 제텔카스텐 안내가 없습니다');
        const st = await texts('.lz .chip'); if (!['임시 메모', '문헌 메모', '영구 메모', '구조 메모'].every(x => st.some(t => t.startsWith(x)))) bad('단계별 보기가 없습니다 ' + st.join('/'));
        await view('연결 지도'); await W(700); const dots = await p.evaluate(() => document.querySelectorAll('.zc').length); if (dots < 20) bad('연결 지도에 점이 모자랍니다 ' + dots);
        await p.evaluate(() => document.querySelector('.zmap').scrollIntoView({ block: 'center' })); await W(300); await shot('연결지도');
        const sc = () => p.evaluate(() => Number((document.querySelector('.zmap svg > g').getAttribute('transform') || '').match(/scale\(([\d.]+)\)/)?.[1] || 0)), k0 = await sc(); await click('.zctl .btn[aria-label="확대"]', null); const k1 = await sc(); if (!(k1 > k0)) bad('연결 지도가 확대되지 않습니다 ' + [k0, k1].join()); await click('.zctl .btn', '전체 보기', true);
        await click('.zleg .chip', '기록 앱'); if (!(await p.evaluate(() => document.querySelectorAll('.zc.dim').length)) || !(await has('.zleg .btn'))) bad('태그를 골라도 다른 점이 흐려지지 않거나 구조 메모 버튼이 없습니다'); await shot('연결지도_태그'); await click('.zleg .chip', '기록 앱');
        const at = await p.evaluate(() => { const c = [...document.querySelectorAll('.zc')].find(e => e.querySelector('title')?.textContent === '기록 앱 구조 메모'); const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
        await (narrow ? p.touchscreen.tap(at[0], at[1]) : p.mouse.click(at[0], at[1])); await W(500); if (!/기록 앱 구조 메모/.test(await p.evaluate(() => document.querySelector('.zfoc')?.textContent || '')) || !(await p.evaluate(() => document.querySelectorAll('.zc.dim').length))) bad('연결 지도의 점을 눌러도 이어진 점만 남지 않습니다');
        await (narrow ? p.touchscreen.tap(at[0], at[1]) : p.mouse.click(at[0], at[1])); await W(600); if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== '기록 앱 구조 메모') bad('연결 지도의 점을 한 번 더 눌러도 기록이 열리지 않습니다');
        await p.keyboard.press('Escape'); await W(300); await view('리스트');
        await click('.ncard b', '태그는 세 개까지만?', true); await W(300); const sh = await p.evaluate(() => ({ band: !!document.querySelector('.sheet .zband'), ment: [...document.querySelectorAll('.sheet .mnt b')].map(e => e.textContent).join(), ask: document.querySelector('.sheet .ask')?.textContent || '' }));
        if (!sh.band || sh.ment !== '기록이 꾸준해지려면' || !/관련 메모 연결 제안.*영구 메모로 다듬기/.test(sh.ask) || !/샘플에서는 사용할 수 없습니다/.test(sh.ask)) bad('임시 메모의 기록 창이 다릅니다 ' + JSON.stringify(sh));
        await p.evaluate(() => document.querySelector('.sheet .ment').scrollIntoView({ block: 'center' })); await shot('연결안된언급'); await p.keyboard.press('Escape'); await W(300);
        await click('.ncard b', '반복되는 하루의 힘', true); await W(400); if ((await p.evaluate(() => document.querySelectorAll('.sheet .zmini .zn').length)) < 4) bad('기록 창에 작은 연결 지도가 없습니다'); await p.evaluate(() => document.querySelector('.sheet .zmini')?.scrollIntoView({ block: 'center' })); await shot('작은지도');
        const sov = await p.evaluate(() => { const s = document.querySelector('.sheet'); return s.scrollWidth - s.clientWidth; }); if (sov > 0) bad('작은 연결 지도가 기록 창을 가로로 넘칩니다 ' + sov); await p.keyboard.press('Escape'); await W(300);
        await nav('k/book'); await click('.wcard', '스토너'); await W(300); if (!(await texts('.sheet .btns .btn')).some(t => t.includes('이 기록으로 메모 만들기'))) bad('책에 메모 만들기 버튼이 없습니다'); await p.keyboard.press('Escape'); await W(300);
        await nav('insights'); const ar = await texts('.in .in-a'); if (!ar.includes('핵심 3가지') || !ar.includes('제텔카스텐')) bad('인사이트에 새 발견이 없습니다 ' + ar.join()); }
      // 11. 하루 일정표와 넓어진 연결 지도
      { // 오늘 화면의 핵심 3가지 카드: 핵심 일 두 개와 달력 일정 예시 세 개가 블록으로 보이고, 지금 시각의 선이 있다
        await nav('today'); const fc = '.draft[data-card="focus"]', blk = t => `${fc} .tt-b[data-id]`, slotOf = t => p.evaluate(([fc, t]) => [...document.querySelectorAll(`${fc} .tt-b[data-id]`)].find(e => e.querySelector('b').textContent === t)?.querySelector('small').textContent.match(/\d{2}:\d{2}~\d{2}:\d{2}/)?.[0] || '', [fc, t]);
        const cnt = await p.evaluate(fc => [document.querySelectorAll(`${fc} .tt-b[data-id]`).length, document.querySelectorAll(`${fc} .tt-b.cal:not(.evr)`).length, document.querySelectorAll(`${fc} .tt-now`).length, document.querySelectorAll(`${fc} .tt-act`).length, document.querySelectorAll(`${fc} .tt-b.evr`).length], fc);
        if (cnt[0] !== 2 || cnt[1] !== 3 || cnt[2] !== 1 || cnt[3] < 2 || cnt[4] !== 1) bad('일정표의 블록, 달력 일정, 지금 시각 선, 실제 시간 띠, 일정 기록 블록이 다릅니다 ' + cnt.join()); // 일정 기록(지어낸 저녁 약속)도 옮길 수 없는 블록으로 보인다
        if (!/달력 일정의 예시/.test(await p.evaluate(fc => document.querySelector(`${fc} .fx-p`)?.textContent || '', fc))) bad('일정표에 샘플 안내가 없습니다');
        await p.evaluate(fc => document.querySelector(`${fc} .fx-p`).scrollIntoView({ block: 'start' }), fc); await shot('일정표');
        // 키보드: 아래 화살표로 15분 옮기고, Shift와 함께 누르면 길이가 15분 늘어난다. 되돌린다
        const T1 = '월말 보고 자료 초안', focusBlk = () => p.evaluate(([fc, t]) => [...document.querySelectorAll(`${fc} .tt-b[data-id]`)].find(e => e.querySelector('b').textContent === t)?.focus(), [fc, T1]);
        await focusBlk(); await p.keyboard.press('ArrowDown'); await W(450); if ((await slotOf(T1)) !== '09:45~11:15') bad('화살표로 블록이 옮겨지지 않습니다 ' + await slotOf(T1));
        await focusBlk(); await p.keyboard.press('Shift+ArrowDown'); await W(450); if ((await slotOf(T1)) !== '09:45~11:30' || !/시간이 겹칩니다: 달력 일정 팀 주간 회의/.test(await p.evaluate(fc => document.querySelector(`${fc} .tt-warn`)?.textContent || '', fc)) || !(await has(`${fc} .tt-b[data-clash]`))) bad('길이를 늘려도 바뀌지 않거나 달력 일정과 겹친다고 알려 주지 않습니다 ' + await slotOf(T1));
        if (!/배정 2시간 15분/.test(await p.evaluate(() => document.querySelector('.fx-b')?.textContent || ''))) bad('블록의 길이를 바꿔도 배정한 시간이 바뀌지 않습니다');
        await p.evaluate(fc => document.querySelector(`${fc} .fx-p`).scrollIntoView({ block: 'start' }), fc); await shot('일정표_겹침');
        await focusBlk(); await p.keyboard.press('Shift+ArrowUp'); await W(300); await focusBlk(); await p.keyboard.press('ArrowUp'); await W(450); if ((await slotOf(T1)) !== '09:30~11:00' || (await has(`${fc} .tt-warn`))) bad('블록이 제자리로 돌아오지 않습니다 ' + await slotOf(T1));
        // 마우스(넓은 화면): 블록을 한 시간 아래로 끌어 옮기고, 아래쪽을 끌어 30분 줄인다
        if (!narrow && !name.includes('아이패드')) { await p.evaluate(fc => document.querySelector(`${fc} .tt-col`).scrollIntoView({ block: 'center' }), fc); await W(350); const box = await p.evaluate(([fc, t]) => { const e = [...document.querySelectorAll(`${fc} .tt-b[data-id]`)].find(e => e.querySelector('b').textContent === t), b = e.getBoundingClientRect(), c = e.closest('.tt-col').getBoundingClientRect(), hrs = Number(getComputedStyle(e.closest('.tt-grid')).getPropertyValue('--hrs')); return { x: b.left + b.width / 2, y: b.top + 12, bottom: b.bottom - 3, hour: c.height / hrs }; }, [fc, T1]);
          await p.mouse.move(box.x, box.y); await p.mouse.down(); await p.mouse.move(box.x, box.y + box.hour / 2, { steps: 4 }); await p.mouse.move(box.x, box.y + box.hour, { steps: 4 }); await p.mouse.up(); await W(500); if ((await slotOf(T1)) !== '10:30~12:00') bad('끌어도 블록이 옮겨지지 않습니다 ' + await slotOf(T1));
          if (await has(`${fc} .tt-pop`)) bad('끌어 옮긴 뒤에 메뉴가 열립니다');
          // 옮긴 자리에서는 달력 일정과 겹쳐 폭이 반으로 줄어 있으므로 자리를 다시 잰다
          const b2 = await p.evaluate(([fc, t]) => { const b = [...document.querySelectorAll(`${fc} .tt-b[data-id]`)].find(e => e.querySelector('b').textContent === t).getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.bottom - 3 }; }, [fc, T1]);
          await p.mouse.move(b2.x, b2.y); await p.mouse.down(); await p.mouse.move(b2.x, b2.y - box.hour / 4, { steps: 3 }); await p.mouse.move(b2.x, b2.y - box.hour / 2, { steps: 3 }); await p.mouse.up(); await W(500); if ((await slotOf(T1)) !== '10:30~11:30') bad('아래쪽을 끌어도 길이가 바뀌지 않습니다 ' + await slotOf(T1));
          await p.evaluate(([fc, t]) => { const i = [...document.querySelectorAll(`${fc} .fx`)].find(e => e.querySelector('.o b').textContent === t).querySelector('.fx-s'); i.focus(); }, [fc, T1]); await p.keyboard.press('Meta+A'); await p.keyboard.type('09:30~11:00'); await p.keyboard.press('Enter'); await W(450); if ((await slotOf(T1)) !== '09:30~11:00') bad('시간대 칸으로 되돌리지 못했습니다 ' + await slotOf(T1)); }
        // 블록을 누르면 시작, 완료, 시간 바꾸기가 나온다. 시작 시각을 고르면 옮겨지고, 시간 지정을 해제하면 옆에 모이고, 빈 시간에 배치로 다시 놓인다
        const tapBlk = async t => { const at = await p.evaluate(([fc, t]) => { const e = [...document.querySelectorAll(`${fc} .tt-b[data-id]`)].find(e => e.querySelector('b').textContent === t); e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2]; }, [fc, t]); await W(200); const a2 = await p.evaluate(([fc, t]) => { const b = [...document.querySelectorAll(`${fc} .tt-b[data-id]`)].find(e => e.querySelector('b').textContent === t).getBoundingClientRect(); return [b.left + 40, b.top + b.height / 2]; }, [fc, t]); await (narrow || name.includes('아이패드') ? p.touchscreen.tap(a2[0], a2[1]) : p.mouse.click(a2[0], a2[1])); await W(400); };
        await tapBlk(T1); const pop = await texts(`${fc} .tt-pop .btn, ${fc} .tt-pop .tool, ${fc} .tt-pop .tt-when .dd-p`); if (!['시작', '완료', '열기', '시간 지정 해제'].every(x => pop.includes(x)) || !pop.includes('길이') || !/시간 바꾸기/.test(await p.evaluate(fc => document.querySelector(`${fc} .tt-pop`)?.textContent || '', fc))) bad('블록을 눌러도 시작, 완료, 시간 바꾸기가 나오지 않습니다 ' + pop.join('/'));
        await shot('일정표_메뉴'); { const pb = await p.evaluate(fc => { const e = document.querySelector(`${fc} .tt-pop`)?.getBoundingClientRect(); return e ? [e.left, innerWidth - e.right] : [0, 0]; }, fc); if (pb[0] < 0 || pb[1] < 0) bad('일정표의 메뉴가 화면을 벗어납니다 ' + pb.join()); }
        await click(`${fc} .tt-pop .tt-when .dd`, '시작'); await W(350); await click('.pop .opt', '15:00', true); await W(500); if ((await slotOf(T1)) !== '15:00~16:30') bad('시작 시각을 골라도 블록이 옮겨지지 않습니다 ' + await slotOf(T1));
        if (!(await has(`${fc} .tt-pop`))) await tapBlk(T1); await click(`${fc} .tt-pop .tool`, '시간 지정 해제', true); await W(450);
        if ((await p.evaluate(fc => document.querySelectorAll(`${fc} .tt-chip`).length, fc)) !== 1 || !(await texts(`${fc} .fx-ph .btn`)).includes('빈 시간에 배치')) bad('시간 지정을 해제한 일이 일정표 옆에 모이지 않습니다');
        await p.evaluate(fc => document.querySelector(`${fc} .fx-p`).scrollIntoView({ block: 'start' }), fc); await shot('일정표_시간미정');
        await click(`${fc} .fx-ph .btn`, '빈 시간에 배치', true); await W(500); const placed = await slotOf(T1), toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
        if (placed ? !/^\d\d:\d\d~\d\d:\d\d$/.test(placed) || (await has(`${fc} .tt-b[data-clash]`)) || !/빈 시간에 배치했습니다/.test(toast) : !/빈 시간이 부족해/.test(toast)) bad('빈 시간에 배치가 다르게 동작합니다 ' + JSON.stringify([placed, toast]));
        await p.evaluate(([fc, t]) => { const i = [...document.querySelectorAll(`${fc} .fx`)].find(e => e.querySelector('.o b').textContent === t).querySelector('.fx-s'); i.focus(); i.select(); }, [fc, T1]); await p.keyboard.type('09:30~11:00'); await p.keyboard.press('Enter'); await W(450); if ((await slotOf(T1)) !== '09:30~11:00') bad('시간대 칸으로 되돌리지 못했습니다 ' + await slotOf(T1));
        // 지난 날: 핵심 3가지의 캘린더에서 날짜를 누르면 그날의 계획 블록과 실제로 쓴 시간이 일정표로 보인다
        await nav('k/focus'); await view('캘린더'); const dayOf = () => p.evaluate(() => { const d = [...document.querySelectorAll('.cal .day')].find(e => e.textContent.includes('거래처 회신 정리')); if (!d) return false; d.click(); return true; });
        if (!(await dayOf())) { await click('.calnav .btn.rnd[aria-label="이전 달"]', null); await W(400); if (!(await dayOf())) bad('어제의 핵심을 캘린더에서 찾지 못했습니다'); } await W(500);
        const past = await p.evaluate(() => [document.querySelectorAll('.daybox .tt-b[data-id]').length, document.querySelectorAll('.daybox .tt-act').length, document.querySelectorAll('.daybox .tt-now, .daybox .tt-grip').length]); if (past[0] !== 3 || past[1] < 2 || past[2] !== 0) bad('지난 날의 일정표가 다릅니다 ' + past.join());
        await p.evaluate(() => document.querySelector('.daybox').scrollIntoView({ block: 'start' })); await shot('일정표_지난날'); await p.evaluate(() => { [...document.querySelectorAll('.calnav .btn')].find(e => e.textContent.trim() === '이번 달')?.click(); }); await W(200);
        // 연결 지도: 스크랩과 자료실에서도 열리고, 스크랩과 자료실끼리만 이어진 것도 보인다. 위쪽에서 종류를 골라 좁힌다
        await nav('k/clip'); const un = await p.evaluate(() => [...document.querySelectorAll('.ncard')].map(e => [e.querySelector('b').textContent, !!e.querySelector('.unmoved')])); if (un.filter(x => x[1]).length < 2 || un.find(x => x[0] === '로컬 우선 소프트웨어')?.[1] !== false) bad('메모로 옮기지 않은 스크랩의 표시가 다릅니다 ' + JSON.stringify(un));
        await shot('스크랩_출처표시'); await view('연결 지도'); await W(800); const titles = () => p.evaluate(() => [...document.querySelectorAll('.zc title')].map(e => e.textContent)), tl = await titles();
        if (!['메모 정리법 교육자료', '제텔카스텐 입문', '충돌 없이 합치는 자료 구조', '로컬 우선 소프트웨어 메모', '스토너'].every(x => tl.includes(x))) bad('스크랩의 연결 지도에 연결된 기록이 모두 보이지 않습니다 ' + tl.join('/'));
        const kc = await texts('.zkinds .chip'); if (!['전체', '메모', '스크랩', '자료실', '책'].every(x => kc.some(t => t.startsWith(x)))) bad('연결 지도에 종류 고르기가 없습니다 ' + kc.join('/'));
        await p.evaluate(() => document.querySelector('.zkinds').scrollIntoView({ block: 'start' })); await W(300); await shot('연결지도_스크랩');
        await click('.zkinds .chip', '스크랩'); await click('.zkinds .chip', '자료실'); await W(700); const t2 = await titles(); if (!t2.includes('메모 정리법 교육자료') || t2.includes('스토너') || t2.length >= tl.length || (await p.evaluate(() => document.querySelectorAll('.zmap .ze').length)) < 1) bad('종류를 골라도 지도가 좁혀지지 않습니다 ' + t2.join('/'));
        await shot('연결지도_종류'); await click('.zkinds .chip', '전체'); await W(500); if ((await titles()).length !== tl.length) bad('전체를 눌러도 지도가 돌아오지 않습니다'); await view('리스트');
        await nav('k/artifact'); if (!(await texts('.head .seg button')).includes('연결 지도')) bad('자료실에 연결 지도 보기가 없습니다');
        // 태그 화면과 검색 화면에서도 같은 지도를 연다
        await nav('tags'); await click('.chipg .chip', '기록 앱', true); await click('.bar .tool', '연결 지도로 보기', true); await W(800); if ((await p.evaluate(() => document.querySelectorAll('.zmap .zc').length)) < 5) bad('태그 화면에서 연결 지도가 열리지 않습니다'); await shot('태그_연결지도');
        await click('.bar .tool', '목록으로 보기', true); await W(300); if (!(await has('.ncard'))) bad('태그 화면이 목록으로 돌아오지 않습니다'); await click('.chipg[data-on] .chip', null);
        await nav('search'); await p.fill('#search-in', '기록'); await W(400); await click('.head .seg button', '연결 지도', true); await W(800); if ((await p.evaluate(() => document.querySelectorAll('.zmap .zc').length)) < 5) bad('검색 화면에서 연결 지도가 열리지 않습니다'); await shot('검색_연결지도');
        await click('.head .seg button', '최신순', true); await W(300); if (!(await has('.srl .sr'))) bad('검색 결과가 목록으로 돌아오지 않습니다'); await p.fill('#search-in', ''); await W(200);
        // 출처: 오늘 화면의 정리할 메모 카드와 인사이트에 "스크랩 N건 중 메모로 옮긴 것은 M건"이 보이고, 누르면 옮기지 않은 스크랩이 열린다
        await nav('today'); const sl = await p.evaluate(() => document.querySelector('.draft[data-card="tidy"] .srcs')?.textContent || ''); if (!/스크랩 \d+건 중 메모로 옮긴 기록은 \d+건/.test(sl)) bad('정리할 메모 카드에 스크랩을 메모로 옮긴 건수가 없습니다 ' + sl);
        await p.evaluate(() => document.querySelector('.draft[data-card="tidy"] .srcs').scrollIntoView({ block: 'center' })); await shot('정리할메모_출처'); await click('.draft[data-card="tidy"] .srcs .dk', '스크랩'); await W(400); if ((await p.evaluate(() => document.querySelector('.drill .dr-h b')?.textContent)) !== '메모로 옮기지 않은 스크랩') bad('옮긴 건수를 눌러도 목록이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
        await nav('insights'); if (!(await texts('.in')).some(t => /스크랩 \d+건 중 \d+건을 메모로 옮겼습니다/.test(t))) bad('인사이트에 스크랩을 메모로 옮긴 건수가 없습니다'); }
      // 9. 오늘 화면의 카드: 챙길 것이 있는 카드는 펴지고 나머지는 접혀 있다. 제목 줄을 누르면 접히고, 다시 열어도 남는다. 순서를 바꾸고 초기화 되돌린다
      await nav('today'); const card = id => p.evaluate(id => { const e = document.querySelector(`.draft[data-card="${id}"]`); return e ? { fold: e.hasAttribute('data-fold'), at: [...document.querySelectorAll('.draft')].indexOf(e) } : null; }, id);
      let ct = await card('todo'), cm = await card('month'); if (!ct || ct.fold || !cm || !cm.fold) bad('할 일 카드는 펴지고 이번 달 카드는 접혀 있어야 합니다 ' + JSON.stringify([ct, cm]));
      await click('.draft[data-card="todo"] .lab', null); await click('.draft[data-card="month"] .lab', null); ct = await card('todo'); cm = await card('month'); if (!ct.fold || cm.fold) bad('제목 줄을 눌러도 접히거나 펴지지 않습니다 ' + JSON.stringify([ct, cm]));
      if (!/화면 눌러 보고/.test(await p.evaluate(() => document.querySelector('.draft[data-card="todo"] .sum')?.textContent || ''))) bad('접힌 카드에 한 줄 요약이 보이지 않습니다');
      await p.evaluate(() => { document.querySelector('.draft[data-card="todo"]').scrollIntoView({ block: 'center' }); }); await shot('오늘_카드접음');
      await p.reload(); await p.waitForSelector('.app'); await W(700); ct = await card('todo'); if (!ct || !ct.fold) bad('접은 상태가 남지 않습니다');
      await click('.card-ed .btn', '카드 순서 바꾸기'); await click('.draft [aria-label="오늘 할 집안일 위로 이동"]', null); let cc = await card('chore'); ct = await card('todo'); if (!(cc.at < ct.at)) bad('카드 순서가 바뀌지 않습니다 ' + JSON.stringify([cc, ct]));
      await p.evaluate(() => { document.querySelector('.card-ed').scrollIntoView({ block: 'end' }); }); await shot('오늘_카드순서');
      await click('.card-ed .btn', '초기화'); await click('.card-ed .btn', '완료', true); cc = await card('chore'); ct = await card('todo'); if (!(ct.at < cc.at) || ct.fold) bad('초기화 돌아가지 않습니다 ' + JSON.stringify([cc, ct]));
      // 10. 메뉴의 묶음 순서: 넓은 화면은 옆 막대에서 생활 묶음 머리를 끌어 작품 위에 놓고, 메뉴 편집의 아래로 버튼으로 되돌린다. 아이폰 폭은 더보기의 메뉴 편집으로 한다. 옆 막대와 더보기의 차례가 함께 바뀐다
      const sideOrder = () => p.evaluate(() => [...document.querySelectorAll('.side .nav .ng')].map(e => e.dataset.g).join()), moreOrder = async () => { await nav('menu'); return p.evaluate(() => [...document.querySelectorAll('.body.menu > [data-g]')].map(e => e.dataset.g).join()); };
      const g0 = await moreOrder();
      if (!narrow && !name.includes('아이패드')) {
        await nav('today'); await p.evaluate(() => { const n = document.querySelector('.side .nav'), e = [...n.querySelectorAll('.ngl')].find(x => x.textContent.includes('작품')); n.scrollTop += e.getBoundingClientRect().top - n.getBoundingClientRect().top - 24; }); await W(200); // 작품 묶음 머리가 옆 막대 위쪽에 오게 넘긴다(위의 메뉴 줄 수와 상관없이)
        const at = g => p.evaluate(g => { const e = [...document.querySelectorAll('.side .nav .ngl')].find(x => x.textContent.includes(g)); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + 30, y: r.top + r.height / 2 }; }, g), a = await at('생활'), t = await at('작품');
        if (!a || !t) bad('옆 막대에 생활이나 작품 묶음이 없습니다');
        else { await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x, a.y - 20, { steps: 4 }); await p.mouse.move(t.x, t.y - 6, { steps: 8 }); if (!(await has('.side .nav [data-drop="before"]'))) bad('끄는 동안 놓일 자리가 보이지 않습니다'); await p.mouse.up(); await W(500); }
        const s1 = await sideOrder(); if (s1.indexOf('생활') > s1.indexOf('작품')) bad('묶음 머리를 끌어도 순서가 바뀌지 않습니다 ' + s1);
        if (!(await has('.side .nav .ng[data-g="생활"]:not([data-fold])'))) bad('끈 뒤에 묶음이 접혔습니다(끌기를 누르기로 봄)');
        const m1 = await moreOrder(); if (m1.indexOf('생활') > m1.indexOf('작품')) bad('더보기의 묶음 차례가 옆 막대를 따르지 않습니다 ' + m1);
        await click('.nav-b button', '메뉴 편집'); if (!(await has('.side .med-r'))) bad('메뉴 편집을 눌러도 위아래 버튼이 나오지 않습니다');
        await p.focus('.side [aria-label="생활 묶음 아래로 이동"]'); await p.keyboard.press('Enter'); await W(400); await shot('메뉴_편집');
        await p.focus('.side [aria-label="운동 위로 이동"]'); await p.keyboard.press('Enter'); await W(300); const kr = await p.evaluate(() => [...document.querySelectorAll('.side .ng[data-g="생활"] .med-r')].map(e => e.dataset.kid).join()); if (!/^money,workout,chore/.test(kr)) bad('키보드로 종류 순서가 바뀌지 않습니다 ' + kr); // 생활 묶음: 가계부, 집안일, 운동, 여행(2026-12-01, 일정은 매일 묶음으로 옮겼다)
        await p.focus('.side [aria-label="운동 아래로 이동"]'); await p.keyboard.press('Enter'); await click('.nav-b button', '완료');
      } else if (narrow) {
        await click('.head .btn', '메뉴 편집'); await click('.med-gh [aria-label="생활 묶음 위로 이동"]', null); await W(400);
        const m1 = await p.evaluate(() => [...document.querySelectorAll('.body.menu > [data-g]')].map(e => e.dataset.g).join()); if (m1.indexOf('생활') > m1.indexOf('작품')) bad('더보기의 메뉴 편집으로 묶음 순서가 바뀌지 않습니다 ' + m1);
        await shot('더보기_메뉴편집'); await click('.med-gh [aria-label="생활 묶음 아래로 이동"]', null); await click('.head .btn', '완료', true);
      }
      if (!name.includes('아이패드') && (await moreOrder()) !== g0) bad('묶음 순서가 처음으로 돌아오지 않습니다 ' + (await moreOrder()));
      // 11. 사진 앱에서 가져오기: 설정에서 켜면 일기 기록 창에 버튼이 생기고, 샘플은 예시 그림으로 창만 보여 준다(사진 앱에 닿지 않는다)
      if (!name.includes('아이패드')) {
        await nav('settings'); await click('.head .seg button', '기록', true); await click('.sw[aria-label="사진 앱 연결"]', null); await W(300);
        const openDiary = () => p.evaluate(() => { const t = '첫눈이 온 금요일', el = [...document.querySelectorAll('#main button, #main [data-id], #main .ti')].filter(e => e.textContent.includes(t) && e.getClientRects().length).sort((a, b) => a.textContent.length - b.textContent.length)[0]; el?.click(); return !!el; });
        await nav('k/diary'); if (!(await openDiary())) bad('일기를 열지 못했습니다'); await W(600);
        await click('.sheet .btn', '사진 앱에서 가져오기'); await W(600);
        const tiles = await p.evaluate(() => document.querySelectorAll('.pim .pim-t').length); if (!tiles) bad('가져오기 창에 예시 그림이 없습니다');
        if (!(await texts('.pim-msg')).some(t => t.includes('샘플 버전에서는 사진 앱에 연결하지 않습니다'))) bad('샘플이라 쓸 수 없다는 안내가 없습니다');
        await click('.pim-f .btn', '전체 선택'); if (!(await texts('.pim-f .btn.p')).includes(`${tiles}장 추가`)) bad('전체 선택이 되지 않습니다');
        await shot('사진앱_가져오기'); await p.keyboard.press('Escape'); await W(300); if ((await has('.pim')) || !(await has('.sheet'))) bad('Esc로 가져오기 창만 닫혀야 합니다');
        await nav('settings'); await click('.head .seg button', '기록', true); await click('.sw[aria-label="사진 앱 연결"]', null); await W(200);
        await nav('k/diary'); await openDiary(); await W(500); if (!(await has('.sheet'))) bad('일기를 다시 열지 못했습니다'); if ((await texts('.sheet .btn')).some(t => t.includes('사진 앱에서 가져오기'))) bad('설정을 끄면 가져오기 버튼이 없어야 합니다');
      }
      // 12. 관계: 온톨로지(종류가 점, 관계가 선, 누르면 목록), 사람과 장소(민준이 일기, 회의록, 여행, 할 일, 회신 대기에 함께 나온다), 기록 창의 관계 칸
      if (!name.includes('아이패드')) {
        // 온톨로지는 실체 보기로 처음 열린다(world.ts): 점이 그려지고, 많이 연결된 항목을 누르면 아래에 관련 기록이 나온다. 그다음 구조 보기로 바꿔 예전 그림을 본다
        await nav('ontology'); await p.evaluate(() => { const b = [...document.querySelectorAll('.head button')].find(x => x.textContent.trim() === '실체'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await W(500);
        const wm = await p.evaluate(() => ({ n: document.querySelectorAll('.wm .zc').length, e: document.querySelectorAll('.wm .ze').length, chips: document.querySelectorAll('.wm-n .chip').length })); if (wm.n < 10 || wm.e < 5 || !wm.chips) bad('온톨로지의 실체 보기에 점과 선이 모자랍니다 ' + JSON.stringify(wm)); await shot('온톨로지_실체');
        await p.evaluate(() => document.querySelector('.wm-n .chip')?.click()); await W(400);
        const wp = await p.evaluate(() => ({ rows: document.querySelectorAll('.wm-r .trow').length, head: document.querySelector('.wm-h b')?.textContent || '' })); if (!wp.rows || !wp.head) bad('실체 보기에서 점을 골라도 관련 기록이 나오지 않습니다 ' + JSON.stringify(wp));
        await p.evaluate(() => [...document.querySelectorAll('.head button')].find(x => x.textContent.trim() === '구조')?.click()); await W(500);
        const ot = await p.evaluate(() => ({ sub: document.querySelector('.head .sub')?.textContent || '', nodes: [...document.querySelectorAll('.on-n')].map(e => e.textContent), rows: document.querySelectorAll('.onto-r').length }));
        if (!ot.nodes.some(t => t.startsWith('업무')) || !ot.nodes.some(t => t.startsWith('사람')) || ot.rows < 10) bad('온톨로지의 점과 관계 목록이 모자랍니다 ' + JSON.stringify(ot)); await shot('온톨로지');
        await p.evaluate(() => [...document.querySelectorAll('.onto-r')].find(e => e.textContent.includes('프로젝트'))?.click()); await W(450);
        if (!/프로젝트/.test(await p.evaluate(() => document.querySelector('.drill .dr-h')?.textContent || ''))) bad('관계 목록을 눌러도 기록 목록이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
        await nav('people'); await click('.chipg .chip', '민준', true); await W(400);
        const who = await texts('.ppl .pgh b'); for (const k of ['일기', '회의록', '여행', '할 일', '업무']) if (!who.includes(k)) bad(`민준의 화면에 ${k}이(가) 없습니다 ` + who.join(','));
        await shot('사람과장소');
        await nav('k/note'); await click('.ncard b, .tr[data-id] .c.ti', '결산 일정은 거꾸로 짠다'); await W(600);
        const rl = await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || ''); if (!/본문 연결 1/.test(rl) || !/속한 곳 1/.test(rl)) bad('기록 창의 관계 칸이 다릅니다 ' + rl);
      }
      // 13. 지식 데이터베이스: PARA 화면에서 지식 표로 들어가고, 준비된 보기에 숫자가 있고, 계산 칸과 공통 속성이 한 표에 모인다. 책의 읽기 상태를 표에서 바꾸면 책의 상태가 바뀐다.
      // 여러 줄 막대의 선택 해제 단추는 아이폰 폭에서도 화면 안에 있다. 사람과 장소 화면에서 이름을 사람 기록으로 만들고, 사람 종류는 메뉴에 보이지 않는다
      if (!name.includes('아이패드')) {
        await nav('para'); await click('.head .seg button', '지식 표', true); await W(500);
        if (!(await p.evaluate(() => location.hash)).includes('know')) bad('PARA 화면에서 지식 표로 가지 못합니다');
        const chips = await texts('.lz .chip'); for (const n of ['읽을 것', '메모로 옮기지 않은 스크랩', '연결이 없는 메모', '이번 달에 추가한 것', '중요도 높은 것']) if (!chips.some(t => t.startsWith(n) && /\d/.test(t))) bad(`지식 표의 준비된 보기 ${n}에 숫자가 없습니다 ` + chips.join('/'));
        const heads = await texts('.tr.h .c'); for (const n of ['종류', '유형', '읽기 상태', '중요도', '연결 수', '메모로 옮김']) if (!heads.some(t => t.includes(n))) bad(`지식 표에 ${n} 칸이 없습니다 ` + heads.join(','));
        if ((await p.evaluate(() => document.querySelector('.sidebar [aria-current], .side [aria-current]')?.textContent || '')).trim() !== 'PARA' && !narrow) bad('지식 표에서 옆 막대의 PARA가 고른 상태가 아닙니다');
        await shot('지식표');
        await click('.lz .chip', '읽을 것'); await W(400); const rd = await texts('.tr[data-id] .c.ti'); if (!rd.includes('사피엔스') || !rd.includes('월 결산을 닷새로 줄인 이야기')) bad('읽을 것 보기에 책과 스크랩이 함께 나오지 않습니다 ' + rd.join(','));
        await click('.lz .chip', '연결이 없는 메모'); await W(400); const lone = await texts('.tr[data-id] .c.ti'); if (!lone.includes('태그는 세 개까지만?') || lone.includes('기록이 꾸준해지려면')) bad('연결이 없는 메모 보기가 다릅니다 ' + lone.join(','));
        await click('.lz .chip', '읽을 것'); await W(300);
        await p.evaluate(() => [...document.querySelectorAll('.tr[data-id]')].find(e => e.textContent.includes('사피엔스'))?.querySelector('.c .dd.sel')?.click()); await W(300); await click('.pop .opt', '읽는 중', true); await W(400);
        await nav('k/book'); await click('.head .seg button', '표', true); await W(300);
        const st = await p.evaluate(() => [...document.querySelectorAll('.tr[data-id]')].find(e => e.textContent.includes('사피엔스'))?.textContent || ''); if (!st.includes('진행 중')) bad('지식 표에서 바꾼 읽기 상태가 책의 상태로 적히지 않습니다 ' + st);
        await nav('know'); await click('.lz .chip', '전체', true); await W(300);
        await click('.kmore', null); await W(250); await click('.pop .cm-i', '여러 줄 선택'); await W(250);
        await p.evaluate(() => { const ts = [...document.querySelectorAll('.tr[data-id] .tpk')]; ts[0]?.click(); ts[1]?.click(); }); await W(300);
        const bx = await p.evaluate(() => { const r = document.querySelector('.bulk .bk-x')?.getBoundingClientRect(); return r ? [r.right, r.left, document.documentElement.clientWidth] : null; });
        if (!bx || bx[0] > bx[2] || bx[1] < 0) bad('여러 줄 막대의 선택 해제 단추가 화면 밖에 있습니다 ' + JSON.stringify(bx)); await shot('지식표_여러줄');
        await click('.bulk .bk-x', null); await W(250);
        await nav('people'); await p.evaluate(() => { const c = [...document.querySelectorAll('.chipg .chip')].find(e => e.textContent.trim() === '민준'); if (c && c.getAttribute('aria-pressed') !== 'true') c.click(); }); await W(400); // 앞에서 골라 둔 이름은 그대로 남아 있다(다시 누르면 풀린다)
        const card = await p.evaluate(() => document.querySelector('.ppl-rec')?.textContent || ''); if (!card.includes('친구') || !card.includes('디자인 스튜디오')) bad('민준의 사람 기록 카드에 속성이 없습니다 ' + card);
        await click('.chipg .chip', '서연', true); await W(300); await click('.ppl-m .btn', '사람 기록으로 만들기'); await W(400);
        if (!(await has('.ppl-rec'))) bad('사람 기록으로 만들기를 눌러도 카드가 생기지 않습니다'); await shot('사람기록');
        await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(300);
        if (await has('.ppl-rec')) bad('사람 기록 만들기를 실행 취소해도 카드가 남아 있습니다');
        if (await p.evaluate(() => document.querySelectorAll('.side [data-kid="person"], .side [data-kid="place"], .menu [data-kid="person"]').length)) bad('사람이나 장소 종류가 메뉴에 보입니다');
      }
      // 14. 관계 채우기: 기록 창의 관계 제안(승인, 실행 취소, 거절), 결재함의 관계 제안과 규칙 승인, 몰아 보기, 함께 나온 사람, 한 단계 더 보기, 관계 조건(말로 만들기)
      if (!name.includes('아이패드')) {
        const openT = t => p.evaluate(t => { const el = [...document.querySelectorAll('#main button, #main [data-id], #main .ti, #main .ncard')].filter(e => e.textContent.includes(t) && e.getClientRects().length).sort((a, b) => a.textContent.length - b.textContent.length)[0]; el?.click(); return !!el; }, t);
        const rowBtn = (who, label) => p.evaluate(([who, label]) => { const r = [...document.querySelectorAll('.sheet .sugb .sug-r')].find(e => e.textContent.includes(who)); const b = r && [...r.querySelectorAll('button')].find(x => x.textContent.trim() === label); b?.click(); return !!b; }, [who, label]);
        const undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(400); };
        await nav('k/diary'); if (!(await openT('느린 아침 식탁'))) bad('일기 느린 아침 식탁을 열지 못했습니다'); await W(600);
        const sg = await texts('.sheet .sugb .sug-x b'); if (!sg.includes('만난 사람에 하윤 추가')) bad('기록 창에 관계 제안이 없습니다 ' + sg.join(','));
        await p.evaluate(() => document.querySelector('.sheet .sugb')?.scrollIntoView({ block: 'center' })); await shot('관계제안_기록창');
        if (!(await rowBtn('하윤', '승인'))) bad('관계 제안의 승인 단추가 없습니다'); await W(400);
        if (!(await texts('.sheet .tgs .tg')).some(t => t.includes('하윤'))) bad('승인해도 만난 사람에 하윤이 들어가지 않습니다');
        await undoT(); if ((await texts('.sheet .tgs .tg')).some(t => t.includes('하윤'))) bad('승인을 실행 취소해도 하윤이 남아 있습니다');
        if (!(await rowBtn('하윤', '거절'))) bad('관계 제안의 거절 단추가 없습니다'); await W(400);
        if ((await texts('.sheet .sugb .sug-x b')).some(t => t.includes('하윤'))) bad('거절한 제안이 다시 보입니다');
        await undoT(); if (!(await texts('.sheet .sugb .sug-x b')).some(t => t.includes('하윤'))) bad('거절을 실행 취소해도 제안이 돌아오지 않습니다');
        // 결재함: 클로드가 찾아 둔 제안(샘플)과 규칙이 올린 승인 요청
        await nav('today'); await W(400);
        const ib = await p.evaluate(() => ({ sug: [...document.querySelectorAll('.inbox.sugc')].map(e => e.textContent), plan: [...document.querySelectorAll('.inbox')].some(e => e.textContent.includes('승인 필요')) }));
        if (!ib.sug.some(t => t.includes('첫눈이 온 금요일') && t.includes('할 일로 추가: 지호와 점심'))) bad('결재함에 관계 제안이 없습니다 ' + JSON.stringify(ib.sug).slice(0, 200));
        if (!ib.plan) bad('결재함에 규칙의 승인 요청이 없습니다');
        await p.evaluate(() => document.querySelector('.inbox.sugc')?.scrollIntoView({ block: 'center' })); await shot('결재함_관계제안');
        await p.evaluate(() => { const c = [...document.querySelectorAll('.inbox')].find(e => e.textContent.includes('승인 필요')); [...(c?.querySelectorAll('button') || [])].find(b => b.textContent.trim() === '승인')?.click(); }); await W(400);
        if (!/다시 보기에 추가했습니다/.test(await p.evaluate(() => document.querySelector('.toast')?.textContent || ''))) bad('규칙의 승인 요청을 승인해도 실행되지 않습니다'); await undoT();
        // 약속 제안을 승인하면 할 일이 생기고, 실행 취소하면 사라진다
        await p.evaluate(() => { const r = [...document.querySelectorAll('.inbox.sugc .sug-r')].find(e => e.textContent.includes('지호와 점심')); [...(r?.querySelectorAll('button') || [])].find(b => b.textContent.trim() === '승인')?.click(); }); await W(400);
        await nav('k/todo'); await click('.head .seg button', '표', true); await W(300); if (!(await texts('.tr[data-id] .c.ti')).includes('지호와 점심')) bad('약속 제안을 승인해도 할 일이 생기지 않습니다');
        await undoT(); await W(200); if ((await texts('.tr[data-id] .c.ti')).includes('지호와 점심')) bad('약속 승인을 실행 취소해도 할 일이 남아 있습니다');
        // 태그 제안(주기 정리의 예시): 결재함에 기록마다 카드가 아니라 묶음 한 줄로 접혀 있다. 펼치면 기록마다 제안한 태그가 보이고, 승인하면 태그가 붙고, 거절한 태그는 사라진다. 모두 실행 취소 한 번으로 돌아간다
        { await nav('today'); await W(400);
          const tq = () => p.evaluate(() => { const h = document.querySelector('.tsg .rvw-h .dk'); return { n: Number((h?.textContent.match(/^태그 제안 (\d+)건$/) || [])[1] || 0), open: h?.getAttribute('aria-expanded') || '', rows: [...document.querySelectorAll('.tsg .tsg-r')].map(e => (e.querySelector('.rvw-t b')?.textContent || '') + ':' + [...e.querySelectorAll('.tg')].map(t => t.firstChild?.textContent || '').join('/')) }; });
          const toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), tagBtn = (title, label) => p.evaluate(([title, label]) => { const r = [...document.querySelectorAll('.tsg .tsg-r')].find(e => e.querySelector('.rvw-t b')?.textContent === title); const b = r && r.querySelector(`button[aria-label="${label}"]`); b?.click(); return !!b; }, [title, label]);
          const t0 = await tq(); if (t0.n < 2 || t0.open !== 'false' || t0.rows.length) bad('결재함의 태그 제안이 묶음 한 줄로 접혀 있지 않습니다 ' + JSON.stringify(t0));
          const order = await p.evaluate(() => { const c = document.querySelector('.tsg')?.parentElement; return c ? [...c.children].map(e => e.classList.contains('tsg') ? '태그' : e.classList.contains('sugc') ? '관계' : e.classList.contains('rvw') ? '지출' : e.classList.contains('inbox') ? '요청' : '').filter(Boolean).join() : ''; });
          if (!/^(요청,)*(관계,)*태그(,지출)?$/.test(order)) bad('결재함의 차례가 클로드 요청, 관계 제안, 태그 제안, 확인할 지출이 아닙니다 ' + order);
          await click('.tsg .rvw-h .dk', '태그 제안'); const t1 = await tq(); if (t1.open !== 'true' || t1.rows.length !== t1.n || !t1.rows.includes('여행 짐 싸기:여행')) bad('태그 제안을 펼쳐도 기록과 태그가 보이지 않습니다 ' + JSON.stringify(t1));
          await p.evaluate(() => document.querySelector('.tsg')?.scrollIntoView({ block: 'center' })); await shot('결재함_태그제안');
          if (!(await tagBtn('여행 짐 싸기', '여행 태그 승인'))) bad('태그마다의 승인 단추가 없습니다'); await W(400);
          if ((await toastT()).indexOf('여행 태그를 추가했습니다') < 0 || (await tq()).n !== t1.n - 1) bad('태그를 승인해도 추가되지 않습니다 ' + (await toastT()));
          await undoT(); if ((await tq()).n !== t1.n) bad('태그 승인을 실행 취소해도 제안이 돌아오지 않습니다');
          if (!(await tagBtn('여행 짐 싸기', '여행 태그 거절'))) bad('태그마다의 거절 단추가 없습니다'); await W(400);
          if (!/거절했습니다/.test(await toastT()) || (await tq()).rows.some(x => x.startsWith('여행 짐 싸기:'))) bad('거절한 태그 제안이 남아 있습니다'); await undoT();
          await click('.tsg .rvw-h .btn', '모두 승인', true); if ((await has('.tsg')) || !/기록 \d+건에 태그 \d+개를 추가했습니다/.test(await toastT())) bad('모두 승인해도 태그 제안이 남아 있습니다 ' + (await toastT()));
          await undoT(); await W(200); if ((await tq()).n !== t1.n) bad('모두 승인을 실행 취소해도 제안이 돌아오지 않습니다');
          // 설정 > 자동화의 주기 정리: 기본은 꺼짐, 일요일 밤 10시, 30건. 샘플 판의 지금 정리는 클로드를 부르지 않고 알리기만 한다
          await nav('settings'); await click('.head .seg button', '자동화', true);
          const sv = await p.evaluate(() => { const sec = [...document.querySelectorAll('.set section')].find(e => e.querySelector('h2')?.textContent === '주기 정리'); return sec ? { sw: sec.querySelector('.sw')?.getAttribute('aria-pressed'), vals: [...sec.querySelectorAll('.dd')].map(e => e.textContent.trim()).join('|'), use: /구독 사용량/.test(sec.textContent) } : null; });
          if (!sv || sv.sw !== 'false' || !sv.use || !sv.vals.includes('일요일') || !sv.vals.includes('밤 10시') || !sv.vals.includes('30건')) bad('설정의 주기 정리가 기본값(꺼짐, 일요일 밤 10시, 30건)으로 보이지 않습니다 ' + JSON.stringify(sv));
          await p.evaluate(() => [...document.querySelectorAll('.set section')].find(e => e.querySelector('h2')?.textContent === '주기 정리')?.scrollIntoView({ block: 'start' })); await shot('설정_주기정리');
          await click('.set .btn', '지금 정리', true); if (!/클로드를 사용하지 않습니다/.test(await toastT())) bad('샘플 판의 지금 정리가 안내를 띄우지 않습니다 ' + (await toastT()));
          await click('.head .seg button', '화면', true); }
        // 몰아 보기와 함께 나온 사람
        await nav('people'); const sb = await p.evaluate(() => document.querySelector('.sugbulk .sug-h')?.textContent || ''); if (!/관계 제안 \d+건/.test(sb)) bad('사람과 장소 화면에 관계 제안이 없습니다 ' + sb);
        await click('.sugbulk .btn', '보기'); await W(300); if (!(await texts('.sugl .sug-r')).length) bad('관계 제안을 펴도 목록이 없습니다'); await shot('관계제안_몰아보기'); await click('.sugbulk .btn', '접기');
        await p.evaluate(() => { const c = [...document.querySelectorAll('.chipg .chip')].find(e => e.textContent.trim() === '민준'); if (c && c.getAttribute('aria-pressed') !== 'true') c.click(); }); await W(400);
        const tg = await texts('.tgt .pgh b'); if (!tg.includes('함께 나온 사람')) bad('민준의 화면에 함께 나온 사람이 없습니다 ' + tg.join(','));
        await p.evaluate(() => document.querySelector('.tgt')?.scrollIntoView({ block: 'center' })); await shot('함께나온사람');
        await nav('ontology'); if (!(await has('.sugbulk'))) bad('온톨로지 화면에 관계 제안이 없습니다');
        // 한 단계 더 보기: 민준의 사람 기록에서 두 단계 떨어진 기록
        await nav('people'); await p.evaluate(() => { const c = [...document.querySelectorAll('.chipg .chip')].find(e => e.textContent.trim() === '민준'); if (c && c.getAttribute('aria-pressed') !== 'true') c.click(); }); await W(300); await click('.ppl-rec .btn', '열기'); await W(600);
        await p.evaluate(() => { const s = document.querySelector('.sheet .rel summary'); if (s && !s.parentElement.open) s.click(); }); await W(300); await click('.sheet .rel-more .btn', '한 단계 더 보기'); await W(400);
        const h2 = await p.evaluate(() => document.querySelector('.sheet .hop2')?.textContent || ''); if (!/두 단계 떨어진 기록 [1-9]/.test(h2) || !h2.includes('거친 기록')) bad('한 단계 더 보기에 기록이 없습니다 ' + h2.slice(0, 120));
        await p.evaluate(() => document.querySelector('.sheet .hop2')?.scrollIntoView({ block: 'center' })); await shot('한단계더보기');
        // 관계 조건: 말로 만들기의 "관계가 없는 메모"
        await nav('k/note'); await click('.head .seg button', '표', true); await click('.lz .tool', '말로 만들기'); await p.fill('.words .kin', '관계가 없는 메모'); await W(300);
        if ((await texts('.wpv .pchip')).join() !== '관계 없음') bad('관계가 없는 메모를 알아듣지 못했습니다 ' + (await texts('.wpv .pchip')).join()); await p.keyboard.press('Enter'); await W(400);
        const lone2 = await texts('.tr[data-id] .c.ti'); if (!lone2.includes('태그는 세 개까지만?') || lone2.includes('기록이 꾸준해지려면')) bad('관계 없음 필터가 다릅니다 ' + lone2.join(','));
        await click('.lz .chip', '전체', true);
      }
      // 15. 섬을 줄기에 잇기: 집안일과 운동을 일정표로(완료가 함께 가고 실행 취소 한 번으로 돌아온다), 달력 일정의 회의록, 장보기 지출과 중복, 여행 경비와 빼기, 프로젝트의 지식, 할 일 만들기, 그날의 발자취
      {
        const fc = '.draft[data-card="focus"]', undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(400); };
        const toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), chip = t => p.evaluate(([fc, t]) => { const e = [...document.querySelectorAll(`${fc} .tt-chip`)].find(e => e.textContent.includes(t)); e?.scrollIntoView({ block: 'center' }); e?.click(); return !!e; }, [fc, t]);
        const doneCol = () => p.evaluate(() => [...document.querySelectorAll('.kcol')].find(e => e.textContent.includes('오늘 마친 일'))?.textContent || '');
        const openRow = async (route, t) => { await nav(route); await view('표'); await click('.tr[data-id] .c.ti', t, true); await W(600); };
        await nav('today'); const ch = await texts(`${fc} .fx-ch .trow .o b`), c0 = ch[0];
        if (!c0) bad('핵심 카드에 오늘 할 집안일이 없습니다');
        else {
          await p.evaluate(fc => document.querySelector(`${fc} .fx-ch`).scrollIntoView({ block: 'start' }), fc); await shot('잇기_집안일후보');
          await click(`${fc} .fx-ch .btn`, '일정표에 추가'); if (!(await texts(`${fc} .tt-chip`)).some(t => t.includes(c0) && t.includes('집안일'))) bad('일정표에 추가한 집안일이 시간을 정하지 않은 일에 없습니다 ' + (await texts(`${fc} .tt-chip`)).join('/'));
          if ((await texts(`${fc} .fx .o b`)).length !== 2) bad('일정표에만 놓은 집안일이 핵심으로 세어집니다');
          await chip(c0); await W(300); if (!(await texts(`${fc} .tt-pop .btn`)).includes('일정표에서 빼기')) bad('일정표에만 놓은 집안일의 메뉴에 빼기가 없습니다');
          await click(`${fc} .tt-pop .btn`, '완료', true); if (!/다음은/.test(await toastT())) bad('일정표에서 완료해도 집안일의 다음 날짜를 알려 주지 않습니다 ' + await toastT());
          await nav('k/chore'); if (!(await doneCol()).includes(c0)) bad('일정표에서 완료한 집안일이 오늘 마친 일에 없습니다');
          await nav('today'); if (!(await p.evaluate(([fc, t]) => !![...document.querySelectorAll(`${fc} .tt-chip[data-done]`)].find(e => e.textContent.includes(t)), [fc, c0]))) bad('완료한 블록이 완료로 보이지 않습니다');
          await chip(c0); await W(300); await click(`${fc} .tt-pop .btn`, '완료 취소', true); await nav('k/chore'); if ((await doneCol()).includes(c0)) bad('블록의 완료를 취소해도 집안일이 마친 일에 남아 있습니다');
          // 반대로 집안일 화면에서 완료하면 블록도 완료로 보이고, 실행 취소 한 번으로 둘 다 돌아온다
          await p.evaluate(t => { const c = [...document.querySelectorAll('.ccard')].find(e => e.querySelector('.o b')?.textContent.includes(t)); c?.querySelector('.ck')?.click(); }, c0); await W(500);
          if (!/일정표에서도 완료로/.test(await toastT())) bad('집안일 화면의 완료가 일정표에 닿지 않습니다 ' + await toastT());
          await undoT(); await nav('today'); if (await p.evaluate(([fc, t]) => !![...document.querySelectorAll(`${fc} .tt-chip[data-done]`)].find(e => e.textContent.includes(t)), [fc, c0])) bad('집안일 완료를 실행 취소해도 블록이 완료로 남아 있습니다');
          await chip(c0); await W(300); await click(`${fc} .tt-pop .btn`, '일정표에서 빼기', true); if ((await texts(`${fc} .tt-chip`)).some(t => t.includes(c0))) bad('일정표에서 빼도 블록이 남아 있습니다');
        }
        // 운동 블록: 완료 단추로 운동 기록이 생기고, 실행 취소하면 사라진다
        await click(`${fc} .fx-ph .btn`, '운동 블록'); const wk = (await texts(`${fc} .tt-chip`)).find(t => t.includes('운동'));
        if (!wk) bad('운동 블록이 일정표에 생기지 않습니다');
        else { await p.evaluate(fc => document.querySelector(`${fc} .fx-p`).scrollIntoView({ block: 'start' }), fc); await shot('잇기_운동블록');
          await chip('운동'); await W(300); await click(`${fc} .tt-pop .btn`, '완료', true); if (!/운동 기록을 추가했습니다/.test(await toastT())) bad('운동 블록을 완료해도 운동 기록이 생기지 않습니다 ' + await toastT());
          await nav('k/workout'); await view('표'); const wr = await texts('.tr[data-id] .c.ti'); if (!wr.some(t => /30분$/.test(t))) bad('블록의 시간으로 만든 운동 기록이 없습니다 ' + wr.slice(0, 3).join());
          await nav('today'); await chip('운동'); await W(300); await click(`${fc} .tt-pop .btn`, '완료 취소', true); await nav('k/workout'); if ((await texts('.tr[data-id] .c.ti')).some(t => /30분$/.test(t))) bad('운동 블록의 완료를 취소해도 운동 기록이 남아 있습니다');
          await nav('today'); await chip('운동'); await W(300); await click(`${fc} .tt-pop .btn`, '일정표에서 빼기', true); }
        // 달력 일정의 회의록: 만들면 제목, 참석자, 시간이 채워지고, 다시 누르면 그 회의록을 연다
        await p.evaluate(fc => { const e = [...document.querySelectorAll(`${fc} .tt-b.cal`)].find(e => e.textContent.includes('팀 주간 회의')); e?.scrollIntoView({ block: 'center' }); e?.click(); }, fc); await W(350);
        if (!(await texts(`${fc} .tt-pop .btn`)).includes('회의록 만들기')) bad('달력 일정의 메뉴에 회의록 만들기가 없습니다'); await shot('잇기_달력일정');
        await click(`${fc} .tt-pop .btn`, '회의록 만들기', true); await W(400);
        const mt = await p.evaluate(() => ({ t: document.querySelector('.sheet .stitle')?.value, ppl: [...document.querySelectorAll('.sheet .tgs .tg')].map(e => e.textContent).join(), body: document.querySelector('.sheet textarea.sbody')?.value || '' }));
        if (mt.t !== '팀 주간 회의' || !mt.ppl.includes('민준') || !mt.body.includes('11:00~12:00')) bad('달력 일정으로 만든 회의록의 값이 다릅니다 ' + JSON.stringify(mt));
        await nav('today'); await p.evaluate(fc => { const e = [...document.querySelectorAll(`${fc} .tt-b.cal`)].find(e => e.textContent.includes('팀 주간 회의')); e?.scrollIntoView({ block: 'center' }); e?.click(); }, fc); await W(350);
        if (!(await texts(`${fc} .tt-pop .btn`)).includes('회의록 열기')) bad('이미 만든 회의록이 있는데 다시 만들려고 합니다'); await p.keyboard.press('Escape'); await W(200);
        // 장보기: 금액을 적고 마치면 가계부에 장보기 지출이 생기고, 같은 날 같은 금액이면 묻는다
        await nav('k/shop'); await p.evaluate(() => { for (const r of [...document.querySelectorAll('.srow')].slice(0, 2)) r.querySelector('.ck')?.click(); }); await W(500);
        if (!(await has('.spay .cin'))) bad('장보기를 마칠 때 금액 칸이 없습니다');
        else { await p.fill('.spay .cin', '25,000'); await p.evaluate(() => document.querySelector('.sbar')?.scrollIntoView({ block: 'center' })); await shot('잇기_장보기금액'); await click('.sbar .btn', '재료에 추가', true);
          if (!/장보기 지출 25,000원/.test(await toastT())) bad('장보기 금액이 가계부에 기록되지 않습니다 ' + await toastT());
          await p.evaluate(() => document.querySelector('.srow:not(.on) .ck')?.click()); await W(400); await p.fill('.spay .cin', '25000'); await click('.sbar .btn', '재료에 추가', true);
          if (!(await has('.sdup'))) bad('같은 날 같은 금액의 장보기 지출을 묻지 않습니다'); else { await shot('잇기_장보기중복'); await click('.sdup .btn', '취소', true); } }
        // 여행 경비: 기간 지출에서 구독을 뺀 금액, 분류로 빼기와 실행 취소
        await openRow('k/trip', '제주 3박 4일'); const tb = () => p.evaluate(() => document.querySelector('.sheet .tbox')?.textContent || '');
        if (!/158,000원/.test(await tb()) || !/뺀 지출 1건/.test(await tb())) bad('여행 경비가 다릅니다 ' + (await tb()).slice(0, 120));
        await p.evaluate(() => document.querySelector('.sheet .tbox')?.scrollIntoView({ block: 'start' })); await shot('잇기_여행경비');
        await click('.sheet .tbox .btn', '여행과 상관없는 지출 빼기'); await click('.sheet .tout .tool', '쇼핑 빼기', true); if (!/126,000원/.test(await tb())) bad('분류를 빼도 여행 경비가 바뀌지 않습니다 ' + (await tb()).slice(0, 80));
        await undoT(); if (!/158,000원/.test(await tb())) bad('빼기를 실행 취소해도 여행 경비가 돌아오지 않습니다');
        await click('.sheet .tbox .wstat .dk', '여행 경비'); if ((await p.evaluate(() => document.querySelectorAll('.drill .dr-row, .drill .dr-g').length)) < 2) bad('여행 경비를 눌러도 지출이 열리지 않습니다'); await p.keyboard.press('Escape'); await W(250);
        // 프로젝트에 모인 지식(업무 공간의 프로젝트와 PARA 화면)
        await openRow('k/wproject', '11월 결산'); const pk = await p.evaluate(() => document.querySelector('.sheet .pknow')?.textContent || '');
        if (!pk.includes('결산 일정은 거꾸로 짠다') || !pk.includes('월 결산을 닷새로 줄인 이야기')) bad('프로젝트 화면에 지식과 연결된 기록이 없습니다 ' + pk.slice(0, 120));
        await p.evaluate(() => document.querySelector('.sheet .pknow')?.scrollIntoView({ block: 'center' })); await shot('잇기_프로젝트지식');
        await nav('para'); await click('.pa-r', '11월 결산'); await W(300); const pd = await p.evaluate(() => document.querySelector('.drill')?.textContent || ''); if (!/이 프로젝트와 연결된 기록/.test(pd) || !/업무/.test(pd)) bad('PARA의 프로젝트 묶음에 연결된 기록이 없습니다 ' + pd.slice(0, 120)); await p.keyboard.press('Escape'); await W(250);
        // 메모에서 할 일 만들기: 본문의 줄을 골라 만들고, 관계 칸에 보이고, 실행 취소하면 사라진다
        await openRow('k/note', '결산 일정은 거꾸로 짠다'); await click('.sheet .btns .btn', '할 일 만들기', true); await W(300);
        if (!(await has('.pop .mkt-l .lk'))) bad('할 일 만들기 창에 본문의 줄이 없습니다');
        else { await click('.pop .mkt-l .lk', null); const tv = await p.evaluate(() => document.querySelector('.pop .mkt-c input')?.value || ''); if (!tv.startsWith('보고일에서')) bad('본문의 줄을 골라도 제목이 바뀌지 않습니다 ' + tv);
          await shot('잇기_할일만들기'); await click('.pop .pe-b .btn', '할 일로 만들기', true); await W(300);
          if (!/관계 \d+건/.test(await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || '')) || !/할 일 1/.test(await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || ''))) bad('만든 할 일이 관계 칸에 보이지 않습니다 ' + await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || ''));
          await undoT(); if (/할 일 1/.test(await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || ''))) bad('할 일 만들기를 실행 취소해도 관계 칸에 남아 있습니다'); }
        // 그날의 발자취: 미리 보고 넣고, 이미 넣은 날은 바꿔 넣기, 실행 취소
        await openRow('k/diary', '첫눈이 온 금요일'); await click('.sheet .btns .btn', '그날의 발자취 넣기'); const tl = await texts('.sheet .trc-l li b');
        if (!['완료한 일', '지출', '운동', '작성한 메모'].every(x => tl.includes(x))) bad('그날의 발자취 미리 보기가 다릅니다 ' + tl.join());
        await p.evaluate(() => document.querySelector('.sheet .trc')?.scrollIntoView({ block: 'center' })); await shot('잇기_발자취');
        await click('.sheet .trc .btn', '본문에 넣기', true); const bv = () => p.evaluate(() => document.querySelector('.sheet textarea.sbody')?.value || '');
        if (!(await bv()).includes('## 그날의 발자취\n- 완료한 일')) bad('그날의 발자취가 본문에 들어가지 않습니다');
        await click('.sheet .btns .btn', '그날의 발자취 넣기'); if (!(await texts('.sheet .trc .btn')).includes('바꿔 넣기')) bad('이미 넣은 날인데 바꿔 넣을지 묻지 않습니다'); await click('.sheet .trc .btn', '취소', true);
        await undoT(); if ((await bv()).includes('그날의 발자취')) bad('발자취 넣기를 실행 취소해도 본문에 남아 있습니다');
      }
      // 16. 제텔카스텐 깊이: [[ 자동 완성(키 조작과 한글 조합), 연결 미리 보기, 백링크와 언급의 문맥, 새 메모로 나누기, 다른 메모에 합치기, 지도의 필터와 고른 점, 옵시디언에서 가져오기
      {
        const TA = '.sheet textarea.sbody', val = () => p.$eval(TA, e => e.value), opts = () => p.evaluate(() => [...document.querySelectorAll('.lac .lac-o')].map(e => (e.getAttribute('aria-selected') === 'true' ? '>' : '') + e.querySelector('b').textContent));
        const toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(450); };
        const openNote = async t => { await nav('k/note'); await view('리스트'); await click('.ncard b', t, true); await W(500); };
        const toEnd = () => p.evaluate(() => { const t = document.querySelector('.sheet textarea.sbody'); t.setSelectionRange(t.value.length, t.value.length); });
        await openNote('태그는 세 개까지만?'); await p.click('.sheet .mdv'); await W(200); await toEnd();
        await p.keyboard.type(' [['); await W(300); let o = await opts();
        if (o.length < 5 || !o[0].startsWith('>')) bad('[[를 쳐도 기록 제목 목록이 뜨지 않습니다 ' + o.join('/'));
        const cdp = await ctx.newCDPSession(p), seen = [];
        for (const t of ['ㄱ', '기', '길']) { await cdp.send('Input.imeSetComposition', { text: t, selectionStart: 1, selectionEnd: 1 }); await W(120); o = await opts(); seen.push(o.length); if (!o.some(x => x.includes('기록이 꾸준해지려면'))) bad(`조합 중(${t})에 목록이 좁혀지지 않거나 비었습니다 ` + o.join('/')); }
        await cdp.send('Input.insertText', { text: '기록' }); await W(250); o = await opts();
        if (!o.slice(0, 3).some(x => x.includes('기록이 꾸준해지려면')) || !o.slice(0, 3).some(x => x.includes('기록 앱 구조 메모')) || !o[0].startsWith('>')) bad('기록으로 좁힌 목록이 다릅니다 ' + o.join('/'));
        await shot('제텔_자동완성');
        await p.keyboard.press('ArrowDown'); await W(100); o = await opts(); if (!o[1]?.startsWith('>')) bad('아래 화살표로 다음 줄을 고르지 못합니다');
        const second = (o[1] || '').slice(1); await p.keyboard.press('Enter'); await W(300); let v = await val();
        if (!v.endsWith(`하지 않을까. [[${second}]]`) || v.split(`[[${second}]]`).length !== 2 || /기록기록|\[\[기록\[\[/.test(v) || (await has('.lac'))) bad('Enter로 고른 제목이 한 번만 들어가지 않습니다 ' + JSON.stringify([second, v.slice(-40)]));
        const LINKED = second;
        // 없는 제목: 아무것도 고르지 않은 상태라 Enter는 적은 그대로 닫고, 맨 아래의 새 메모 만들기를 고르면 메모가 생긴다
        await p.keyboard.type(' [['); await cdp.send('Input.insertText', { text: '아직 없는 생각' }); await W(250); o = await opts();
        if (o.length !== 1 || o[0].startsWith('>')) bad('없는 제목에서 새 메모 만들기만 고르지 않은 채로 보여야 합니다 ' + o.join('/'));
        await p.keyboard.press('Escape'); await W(200); if ((await has('.lac')) || !(await has('.sheet'))) bad('Esc로 목록만 닫히지 않습니다');
        await p.keyboard.type(' [['); await cdp.send('Input.insertText', { text: '새로 만든 생각' }); await W(250); await p.keyboard.press('ArrowDown'); await W(100); await p.keyboard.press('Tab'); await W(400);
        v = await val(); if (!v.endsWith('[[아직 없는 생각 [[새로 만든 생각]]') || !/새 메모를 만들었습니다/.test(await toastT())) bad('새 메모 만들기가 다르게 동작합니다 ' + JSON.stringify(v.slice(-40)) + ' ' + await toastT());
        // 조합 중에 Enter: 크롬은 조합 중인 keydown(넘긴다) 뒤에 조합이 끝나고 keydown이 한 번 더 온다. 사파리는 조합이 끝난 뒤 229로 한 번 온다. 어느 쪽이든 고른 제목이 한 번만 들어가고 줄바꿈이 남지 않는다
        const kd = (o) => p.evaluate(o => document.querySelector('.sheet textarea.sbody').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true, ...o })), o);
        await p.keyboard.type(' [['); await cdp.send('Input.imeSetComposition', { text: '퍼', selectionStart: 1, selectionEnd: 1 }); await W(150); await kd({ isComposing: true, keyCode: 229 }); await cdp.send('Input.insertText', { text: '퍼' }); await p.keyboard.press('Enter'); await W(300);
        v = await val(); if (!v.endsWith(' [[퍼펙트 데이즈 메모]]') || /퍼퍼/.test(v) || (await has('.lac'))) bad('조합 중의 Enter(크롬)로 고르면 글이 깨집니다 ' + JSON.stringify(v.slice(-30)));
        await p.keyboard.type(' [['); await cdp.send('Input.imeSetComposition', { text: '반', selectionStart: 1, selectionEnd: 1 }); await W(150); await cdp.send('Input.insertText', { text: '반' }); await kd({ keyCode: 229 }); await W(300);
        v = await val(); if (!v.endsWith(' [[반복되는 하루의 힘]]') || /반반/.test(v) || (await has('.lac'))) bad('조합 중의 Enter(사파리)로 고르면 글이 깨집니다 ' + JSON.stringify(v.slice(-30)));
        await p.keyboard.type(' [['); await cdp.send('Input.imeSetComposition', { text: '스', selectionStart: 1, selectionEnd: 1 }); await W(150); await kd({ isComposing: true, keyCode: 229 }); await cdp.send('Input.insertText', { text: '스' }); await W(300);
        v = await val(); if (!/ \[\[스[^\]]+\]\]$/.test(v) || (await has('.lac'))) bad('조합이 끝난 뒤 Enter가 다시 오지 않아도 고른 제목이 들어가야 합니다 ' + JSON.stringify(v.slice(-30)));
        await cdp.detach();
        // 미리 보기: 넓은 화면은 올리면, 손가락은 누르면 뜨고 한 번 더 누르면 열린다
        await p.click('.sheet .kind'); await W(700);
        const mlk = async () => p.evaluate(t => { const e = [...document.querySelectorAll('.sheet .mdv button.mlk')].find(x => x.textContent === t); if (!e) return null; e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return [r.left + 12, r.top + r.height / 2]; }, LINKED);
        let at = await mlk(); if (!at) bad('보기 상태에 연결이 없습니다');
        else { await W(200); at = await mlk(); const hov = await p.evaluate(() => matchMedia('(hover: hover) and (pointer: fine)').matches);
          if (hov) { await p.mouse.move(at[0], at[1]); await W(700); } else { await p.touchscreen.tap(at[0], at[1]); await W(500); }
          const pk = await p.evaluate(() => document.querySelector('.lpk')?.textContent || '');
          if (!pk.includes(LINKED) || !/메모|회의록/.test(pk) || (await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== '태그는 세 개까지만?') bad('연결 미리 보기가 뜨지 않거나 바로 열립니다 ' + pk.slice(0, 60));
          await shot('제텔_미리보기');
          if (hov) await p.mouse.click(at[0], at[1]); else await p.touchscreen.tap(at[0], at[1]); await W(600);
          if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== LINKED) bad('미리 보기 뒤에 누르면 그 기록이 열리지 않습니다'); }
        // 백링크와 언급의 문맥
        await openNote('기록이 꾸준해지려면'); await p.evaluate(() => { const s = document.querySelector('.sheet .rel summary'); if (s && !s.parentElement.open) s.click(); }); await W(300);
        const marks = await texts('.sheet .rel .ctx mark'); if (!marks.length || !marks.every(m => m === '기록이 꾸준해지려면')) bad('관계 칸의 본문 연결에 문맥이 없습니다 ' + marks.join('/'));
        await p.evaluate(() => document.querySelector('.sheet .rel .ctx')?.scrollIntoView({ block: 'center' })); await shot('제텔_백링크문맥');
        await openNote('아침 산책 때 든 생각'); if ((await texts('.sheet .ment .ctx mark')).join() !== '스토너') bad('연결 안 된 언급에 문맥이 없습니다');
        await click('.sheet .ment .btn', '연결하기', true); if (!(await val()).includes('한 줄만 적는다. [[스토너]]를 다시')) bad('연결하기가 그 문장의 낱말을 바꾸지 않습니다 ' + await val());
        await undoT(); if ((await val()).includes('[[스토너]]')) bad('연결하기를 실행 취소해도 돌아오지 않습니다');
        // 새 메모로 나누기: 고른 글이 새 메모가 되고 원래 자리에 연결이 남는다. 실행 취소 한 번으로 둘 다 돌아온다
        await openNote('입력은 두 번 안에 끝낸다'); const before = await val(); await p.click('.sheet .mdv'); await W(200);
        await p.evaluate(() => { const t = document.querySelector('.sheet textarea.sbody'), s = t.value.indexOf('빠른 입력'), e = t.value.indexOf('된다.', s) + 3; t.focus(); t.setSelectionRange(s, e); t.dispatchEvent(new Event('select')); }); await W(200);
        await click('.sheet .fmt .fb', '나누기'); await W(300); const st = await p.evaluate(() => document.querySelector('.pop.spl input')?.value);
        if (st !== '빠른 입력 한 줄이 기본이고, 속성은 나중에 채워도 된다') bad('나누기 창의 제목이 고른 글의 첫 줄이 아닙니다 ' + st); await shot('제텔_나누기');
        await click('.pop.spl .btn', '나누기', true); await W(400);
        if (!(await val()).includes('미루게 된다. [[빠른 입력 한 줄이 기본이고, 속성은 나중에 채워도 된다]]\n')) bad('나눈 자리에 연결이 남지 않습니다 ' + JSON.stringify(await val()));
        await undoT(); if ((await val()) !== before) bad('나누기를 실행 취소해도 본문이 돌아오지 않습니다');
        await nav('k/note'); await view('리스트'); if ((await texts('.ncard b')).includes('빠른 입력 한 줄이 기본이고, 속성은 나중에 채워도 된다')) bad('나누기를 실행 취소해도 새 메모가 남아 있습니다');
        // 다른 메모에 합치기(영구 메모의 기록 창): 합친 쪽이 열리고, 실행 취소하면 둘 다 돌아온다
        await openNote('예산은 속도로 본다'); await click('.sheet .btns .dd.mv', '다른 메모에 합치기'); await click('.pop .opt', '10월 결산에서 배운 것', true); await W(500);
        if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== '10월 결산에서 배운 것' || !(await val()).includes('## 예산은 속도로 본다')) bad('기록 창에서 다른 메모에 합치지 못합니다');
        await undoT(); await nav('k/note'); await view('리스트'); if (!(await texts('.ncard b')).includes('예산은 속도로 본다')) bad('합치기를 실행 취소해도 메모가 돌아오지 않습니다');
        // 지도: 단계 필터(구조 메모는 고리), 연결 수 필터, 점을 눌러 한 단계 더 넓히기
        await view('연결 지도'); await W(600); if (!(await has('.zfl'))) bad('연결 지도에 필터 줄이 없습니다');
        const titlesM = () => p.evaluate(() => [...document.querySelectorAll('.zc title')].map(e => e.textContent));
        await click('.zfl .dd.tool', '단계'); await click('.pop .opt', '구조 메모', true); await W(500);
        if ((await titlesM()).join() !== '기록 앱 구조 메모' || (await p.evaluate(() => document.querySelectorAll('.zring').length)) !== 1) bad('단계 필터가 다르게 동작합니다 ' + (await titlesM()).join());
        await p.evaluate(() => document.querySelector('.zfl')?.scrollIntoView({ block: 'start' })); await shot('제텔_지도필터');
        await click('.zfl .tool', '필터 해제'); await click('.zfl .dd.tool', '연결 수'); await click('.pop .opt', '연결이 없는 기록만', true); await W(500); const lone = await titlesM();
        if (!lone.includes('예산은 속도로 본다') || lone.includes('기록 앱 구조 메모')) bad('연결 수 필터가 다르게 동작합니다 ' + lone.join());
        await click('.zfl .tool', '필터 해제'); await W(400);
        const zat = await p.evaluate(() => { const c = [...document.querySelectorAll('.zc')].find(e => e.querySelector('title')?.textContent === '반복되는 하루의 힘'); c.scrollIntoView({ block: 'center' }); const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
        await (narrow ? p.touchscreen.tap(zat[0], zat[1]) : p.mouse.click(zat[0], zat[1])); await W(400); const f1 = await p.evaluate(() => document.querySelector('.zfoc')?.textContent || '');
        await click('.zfoc .btn', '한 단계 더 보기'); await W(300); const f2 = await p.evaluate(() => document.querySelector('.zfoc')?.textContent || '');
        const n1 = Number(f1.match(/(\d+)건/)?.[1]), n2 = Number(f2.match(/(\d+)건/)?.[1]); if (!/직접 연결된 기록/.test(f1) || !/2단계 이내의 기록/.test(f2) || !(n2 > n1)) bad('고른 점을 한 단계 더 넓히지 못합니다 ' + [f1, f2].join(' / '));
        await shot('제텔_지도고른점'); await click('.zfoc .btn[aria-label="기록 선택 해제"]', null);
        // 옵시디언에서 가져오기: 시험이 만든 파일로 미리 보기, 가져오기, 실행 취소
        await nav('settings'); await click('.head .seg button', '자료', true);
        const md = [['새 습관 메모.md', '---\ntags: [습관, 아침]\ndate: 2026-11-20\n---\n[[반복되는 하루의 힘]]과 이어진다. #메모법\n![[사진.png]]\n'], ['기록이 꾸준해지려면.md', '같은 제목'], ['폴더/읽은 책 정리.md', '# 정리\n스토너를 읽었다. #독서'], ['사진.png', 'x']];
        await p.setInputFiles('.oimp input[accept]', md.map(([n, t]) => ({ name: n, mimeType: n.endsWith('.md') ? 'text/markdown' : 'image/png', buffer: Buffer.from(t) }))); await W(600);
        const ps = await texts('.oimp-s div'); if (!ps.some(t => /^2건가져올 파일/.test(t)) || !ps.some(t => /^1건제목이 같은/.test(t)) || !ps.some(t => /^2개그림/.test(t))) bad('가져오기 미리 보기가 다릅니다 ' + ps.join('/'));
        await p.evaluate(() => document.querySelector('.oimp')?.scrollIntoView({ block: 'center' })); await shot('제텔_가져오기');
        await click('.oimp .btn.p', '가져오기'); if (!/메모 2건을 가져왔습니다/.test(await toastT())) bad('가져오기 알림이 없습니다 ' + await toastT());
        await openNote('새 습관 메모'); const imp = await p.evaluate(() => ({ body: document.querySelector('.sheet textarea.sbody')?.value, tags: [...document.querySelectorAll('.sheet .tg')].map(e => e.textContent.replace('×', '')).join() }));
        if (imp.body !== '[[반복되는 하루의 힘]]과 이어진다. #메모법\n(그림: 사진.png)\n' || imp.tags !== '습관,아침,메모법') bad('가져온 메모가 다릅니다 ' + JSON.stringify(imp));
        await p.keyboard.press('Escape'); await W(300); await p.keyboard.press('Control+z'); await W(500); await view('리스트'); if ((await texts('.ncard b')).includes('새 습관 메모')) bad('가져오기를 실행 취소해도 메모가 남아 있습니다');
      }
      // 17. 실행 깊이와 가계부: 체크 목록 진행률(표, 칸반, 기록 창), 반복 할 일(완료하면 다음 할 일, 실행 취소, 빠른 입력), 주간 일정표(루틴 묶음, 다른 요일로 옮기기), 루틴 놓기, 고정 지출, 카드 내역 가져오기
      {
        const toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(450); };
        const count = async () => Number(((await p.evaluate(() => document.querySelector('.head .sub')?.textContent || '')).match(/^([\d,]+)건/)?.[1] || '0').replace(/,/g, ''));
        // 할 일 표: 진행률 칸과 반복 칸. 줄을 찾을 때 제목과 진행률을 함께 본다(같은 제목의 지난 회차가 있다)
        await nav('k/todo'); await view('표'); await W(400);
        const heads = await texts('.thd .tr.h .c'); if (!heads.includes('체크 진행률') || !heads.includes('반복')) bad('할 일 표에 체크 진행률이나 반복 칸이 없습니다 ' + heads.join(','));
        const row = (t, chk) => p.evaluate(([t, chk]) => { const r = [...document.querySelectorAll('.tr[data-id]')].find(e => e.querySelector('.c.ti')?.textContent === t && (chk == null || e.querySelector('.chkb')?.textContent === chk)); return r ? r.dataset.id : null; }, [t, chk]);
        const wk = await row('주간 보고 작성', '2/4'); if (!wk) bad('진행률 2/4인 주간 보고 작성 줄이 없습니다'); await shot('실행_할일표');
        const n0 = await count();
        if (wk) {
          await p.evaluate(id => document.querySelector(`.tr[data-id="${id}"] .c.ti`).click(), wk); await W(600);
          const rep = await p.evaluate(() => document.querySelector('.sheet .rep')?.textContent || ''); if (!/매주/.test(rep) || !/완료하면 12월|완료하면 \d+월 \d+일 \w요일 할 일이 추가됩니다|완료하면/.test(rep)) bad('기록 창의 반복 칸이 다릅니다 ' + rep);
          if (!/2\/4/.test(await p.evaluate(() => document.querySelector('.sheet .sh-chk')?.textContent || ''))) bad('기록 창에 체크 목록 진행률이 없습니다');
          await shot('실행_기록창_반복');
          await p.evaluate(() => { const d = [...document.querySelectorAll('.sheet .props dt')].find(e => e.textContent.trim() === '상태'); [...(d?.nextElementSibling?.querySelectorAll('button') || [])].find(e => e.textContent.trim() === '완료')?.click(); }); await W(500);
          if (!/다음 할 일을 \d+월 \d+일 월요일로 추가했습니다/.test(await toastT())) bad('반복 할 일을 완료해도 다음 할 일 알림이 없습니다 ' + await toastT());
          await p.keyboard.press('Escape'); await W(300); if ((await count()) !== n0 + 1) bad(`완료하면 할 일이 하나 늘어야 합니다 ${n0} → ${await count()}`);
          if (!(await row('주간 보고 작성', '0/4'))) bad('다음 회차의 체크 목록이 비어 있지 않습니다');
          await p.keyboard.press('Control+z'); await W(500); if ((await count()) !== n0) bad(`실행 취소 한 번으로 다음 할 일이 사라지지 않습니다 ${n0} → ${await count()}`);
          if (!(await row('주간 보고 작성', '2/4'))) bad('실행 취소 뒤 원래 할 일이 돌아오지 않습니다');
        }
        // 칸반의 진행률과 반복 표시
        await view('칸반'); await W(400); const kc = await p.evaluate(() => [...document.querySelectorAll('.kcard')].filter(e => e.querySelector('.chkb')).map(e => e.textContent).join('|'));
        if (!/여행 짐 싸기.*3\/5/.test(kc) || !/매주 월요일/.test(kc)) bad('칸반 카드에 진행률이나 반복이 보이지 않습니다 ' + kc.slice(0, 120));
        // 빠른 입력: 반복 할 일
        await p.evaluate(() => [...document.querySelectorAll('button.quick, button.add[aria-label="빠른 입력"]')].find(e => e.getClientRects().length)?.click()); await W(400);
        if (await has('#cap-in')) { await p.fill('#cap-in', '매월 25일 카드값 정리'); await W(300); const pv = await p.evaluate(() => document.querySelector('.cap .pv')?.textContent || ''); if (!/반복 할 일로 추가합니다. 매월 25일/.test(pv)) bad('빠른 입력이 반복 할 일을 알아듣지 못합니다 ' + pv); await shot('실행_빠른입력'); await p.keyboard.press('Escape'); await W(300); } else bad('빠른 입력 칸이 열리지 않습니다');
        // 주간 일정표: 칸, 루틴 묶음, 블록 창에서 요일 바꾸기와 실행 취소
        await nav('k/focus'); await view('주간 일정표'); await W(500);
        const cols = await p.evaluate(() => document.querySelectorAll('.wk-col').length); if (cols !== (narrow ? 1 : 7)) bad('주간 일정표의 요일 칸 수가 다릅니다 ' + cols);
        if (narrow && (await p.evaluate(() => document.querySelectorAll('.wk-strip button').length)) !== 7) bad('아이폰 폭에 요일 막대가 없습니다');
        await shot('실행_주간');
        if (!(await p.evaluate(() => { const g = document.querySelector('.wk .tt-b.rtg'); g?.click(); return !!g; }))) bad('주간 일정표에 루틴 묶음 블록이 없습니다');
        await W(400); const gp = await p.evaluate(() => document.querySelector('.pop.wk-pop')?.textContent || ''); if (!/스트레칭/.test(gp) || !/일기 쓰기/.test(gp)) bad('루틴 묶음 창에 블록이 없습니다 ' + gp.slice(0, 80)); await shot('실행_루틴묶음'); await p.keyboard.press('Escape'); await W(300);
        // 분기 결산 블록은 내일에 놓인다(samples.ts). 요일을 박아 두면 다른 요일에 돌릴 때 어긋나므로 내일의 요일로 찾고, 옮길 곳은 창이 내놓는 요일 가운데 그 블록의 날과 오늘이 아닌 첫 요일로 고른다
        const DN = ['일', '월', '화', '수', '목', '금', '토'], tomorrow = DN[new Date(Date.now() + 86400000).getDay()], weekEnd = [0, 6].includes(new Date().getDay());
        if (narrow) { await p.evaluate(d => [...document.querySelectorAll('.wk-strip button')].find(e => e.textContent.trim().startsWith(d))?.click(), tomorrow); await W(300); }
        const moved = await p.evaluate(() => { const b = [...document.querySelectorAll('.wk .tt-b[data-id]')].find(e => e.textContent.includes('분기 결산')); b?.click(); return !!b; }); await W(400);
        if (!moved) { if (!weekEnd) bad('주간 일정표에 분기 결산 블록이 없습니다'); } // 주의 마지막 날에는 내일이 다음 주라 이 주의 표에 없다
        else {
          await p.evaluate(() => [...document.querySelectorAll('.wk-pb .dd.tool')][0]?.click()); await W(300);
          const to = await p.evaluate(([tm, td]) => { const o = [...document.querySelectorAll('.pop .opt')].map(e => e.textContent.trim()), pick = o.find(t => /^.요일/.test(t) && t[0] !== tm && t[0] !== td) || o.find(t => /^.요일/.test(t) && t[0] !== tm); [...document.querySelectorAll('.pop .opt')].find(e => e.textContent.trim() === pick)?.click(); return pick ? pick[0] : ''; }, [tomorrow, DN[new Date().getDay()]]); await W(500);
          if (to && !new RegExp(to + '요일 10:00~11:30으로 옮겼습니다').test(await toastT())) bad('블록 창에서 요일을 바꾸지 못했습니다 ' + to + ' ' + await toastT());
          await p.keyboard.press('Escape'); await W(200); await undoT();
        }
        // 루틴 놓기: 오늘 화면의 하루 일정표에서 저녁 정리를 놓고 실행 취소
        await nav('today'); await W(300); const fc = '.draft[data-card="focus"]';
        await p.evaluate(fc => { const h = document.querySelector(`${fc} .card-h .lab`); if (h?.getAttribute('aria-expanded') === 'false') h.click(); }, fc); await W(300);
        if (!(await click(`${fc} .fx-ph .btn`, '루틴'))) bad('하루 일정표에 루틴 버튼이 없습니다');
        else { await W(300); await shot('실행_루틴창');
          await p.evaluate(() => { const it = [...document.querySelectorAll('.rt-i')].find(e => e.textContent.includes('저녁 정리')); [...(it?.querySelectorAll('.btn') || [])].find(e => e.textContent.includes('일정표에 추가'))?.click(); }); await W(500);
          if (!/저녁 정리 블록 3개를 오늘 \d\d:\d\d부터 추가했습니다/.test(await toastT())) bad('루틴을 놓지 못했습니다 ' + await toastT());
          const g = await texts(`${fc} .tt-b.rtg b`); if (!g.includes('저녁 정리')) bad('놓은 루틴이 일정표에 묶음으로 보이지 않습니다 ' + g.join(','));
          if ((await texts(`${fc} .fx .o b`)).length !== 2) bad('루틴 블록이 핵심 3가지로 세어집니다');
          await undoT(); if ((await texts(`${fc} .tt-b.rtg b`)).includes('저녁 정리')) bad('루틴 놓기를 실행 취소해도 남아 있습니다'); }
        // 가계부: 고정 지출과 카드 내역 가져오기
        await nav('k/money'); await view('달마다'); await W(400);
        // 남은 건수는 날짜에 따라 다르다: 샘플 지출의 날짜가 오늘 기준이라 달이 바뀐 지 며칠 지나면 구독료 같은 지출이 이번 달에 들어와 짝이 하나 더 맞는다(2026-12-06에 3건이 아닌 2건, 2026-12-10에는 1건이었다)
        const fs0 = await p.evaluate(() => document.querySelector('.fix-sum')?.textContent || ''), left0 = Number((fs0.match(/4건 중 (\d)건 남음/) || [])[1]); if (!(left0 >= 1 && left0 <= 3)) bad('고정 지출 요약이 다릅니다 ' + fs0);
        await p.evaluate(() => document.querySelector('.fixb')?.scrollIntoView({ block: 'center' })); await shot('실행_고정지출');
        const m0 = await count();
        await p.evaluate(() => { [...document.querySelectorAll('.fixr .btn')].find(e => e.textContent.includes('지출로 기록'))?.click(); }); await W(400); // 아직 나가지 않은 첫 줄(어느 줄이 남는지는 날짜에 따라 다르다)
        if (!new RegExp(left0 > 1 ? `4건 중 ${left0 - 1}건 남음` : '4건 모두 지출 완료').test(await p.evaluate(() => document.querySelector('.fix-sum')?.textContent || '')) || (await count()) !== m0 + 1) bad('지출로 기록해도 고정 지출이 나간 것으로 바뀌지 않습니다');
        await undoT(); if ((await count()) !== m0) bad('지출로 기록을 실행 취소해도 지출이 남아 있습니다');
        const csv = require('child_process').execFileSync('iconv', ['-f', 'UTF-8', '-t', 'EUC-KR'], { input: '가나카드 이용내역\n이용일자,가맹점명,이용금액,취소여부\n2026.11.20,빵집 오월,"8,400",\n2026.11.21,온라인 서점,"21,000",\n2026.11.22,온라인 서점,"-21,000",취소\n2026.11.23,적립 포인트,0,\n' });
        await click('.lmore .btn', '카드 내역 가져오기'); await p.setInputFiles('.cimp input[type=file]', { name: '카드.csv', mimeType: 'text/csv', buffer: csv }); await W(600);
        const cs = await texts('.cimp .oimp-s div'); if (!cs.some(t => /^1건가져올 지출, 8,400원/.test(t)) || !cs.some(t => /^2건취소 또는 환불/.test(t)) || !cs.some(t => /^1건금액이 0원/.test(t))) bad('카드 내역 미리 보기가 다릅니다 ' + cs.join('/'));
        await p.evaluate(() => document.querySelector('.cimp .oimp-s')?.scrollIntoView({ block: 'center' })); await shot('실행_카드내역');
        await click('.cimp .btn.p', '가져오기'); if (!/지출 1건\(8,400원\)을 가져왔습니다/.test(await toastT())) bad('카드 내역을 가져오지 못했습니다 ' + await toastT());
        if ((await count()) !== m0 + 1) bad('가져온 지출의 수가 다릅니다'); await undoT(); if ((await count()) !== m0) bad('카드 내역 가져오기를 실행 취소해도 지출이 남아 있습니다');
      }
      // 18. 기록 안의 표: 자료실 리스트와 표의 표시, 표가 든 기록 창, 표 추가(본보기), 칸 추가, 새 줄과 고치기, 정렬과 합계 줄, 크게 보기, 줄의 기록 창과 돌아오기, 관계 칸과 온톨로지와 검색, 부모 삭제와 실행 취소, 390 폭 넘침
      // 기록은 제목만으로 찾지 않고 종류(자료실, 표 종류 id)까지 본다. 샘플의 표는 지어낸 "독서 모임 자료"와 "글쓰기 모임 기록"의 회차별 자료(tbsample1)다
      {
        const tbad = m => bad('기록 안의 표: ' + m), toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(450); };
        const sheetW = () => p.evaluate(() => { const s = document.querySelector('.sheet'); return s ? s.scrollWidth - s.clientWidth : 0; });
        const openArt = async t => { await nav('k/artifact'); await view('리스트'); await W(300); if (!(await p.evaluate(t => { const c = [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === t); c?.click(); return !!c; }, t))) tbad(t + ' 카드가 없습니다'); await W(600); };
        const cellIn = (blk, rowT, col) => p.evaluate(([blk, rowT, col]) => { const b = document.querySelector(blk), hs = [...b.querySelectorAll('.thd .tr.h > .c')], i = hs.findIndex(e => e.textContent.trim() === col), r = [...b.querySelectorAll('.tbx .tr[data-id]')].find(e => e.querySelector('.c.ti')?.textContent === rowT), c = r?.children[i]; (c?.querySelector('.ce') || c)?.click(); return !!c; }, [blk, rowT, col]);
        await nav('k/artifact'); await view('리스트'); await W(300);
        const notes = await p.evaluate(() => Object.fromEntries([...document.querySelectorAll('.ncard')].map(e => [e.querySelector('b').textContent, e.querySelector('.rtn')?.textContent || ''])));
        if (notes['독서 모임 자료'] !== '표 6줄' || notes['글쓰기 모임 기록'] !== '표 3줄' || notes['메모 정리법 교육자료']) tbad('자료실 리스트의 표 표시가 다릅니다 ' + JSON.stringify(notes));
        await view('표'); await W(400);
        const th = await texts('.thd .tr.h .c'); const tv = await p.evaluate(() => { const hs = [...document.querySelectorAll('.thd .tr.h > .c')], i = hs.findIndex(e => e.textContent.trim() === '표'), r = [...document.querySelectorAll('.tbx .tr[data-id]')].find(e => e.querySelector('.c.ti')?.textContent === '독서 모임 자료'); return r?.children[i]?.textContent; });
        if (!th.includes('표') || tv !== '6줄') tbad('자료실 표에 표의 줄 수 칸이 없습니다 ' + th.join(',') + ' / ' + tv);
        const side = await p.evaluate(() => [...document.querySelectorAll('.nav button:not(.fv), .mrow:not(.fvm-r) b')].map(e => e.textContent)); if (side.some(t => t.includes('회차별 자료'))) tbad('표 종류가 메뉴에 보입니다'); // 즐겨찾기(.fv, .fvm-r)의 표는 뺀다
        // 표가 든 기록 창: 회차 차례로 6줄, 칸 머리, 위쪽에 붙지 않는 머리 줄
        await openArt('독서 모임 자료'); const B = '#rt-tbsample1';
        const b0 = await p.evaluate(B => ({ n: document.querySelector(B + ' .rtb-n')?.textContent, rows: [...document.querySelectorAll(B + ' .tbx .tr[data-id] .c.ti')].map(e => e.textContent), heads: [...document.querySelectorAll(B + ' .thd .tr.h > .c')].map(e => e.textContent.trim()) }), B);
        if (b0.n !== '6줄' || b0.rows[0] !== '1회 이처럼 사소한 것들' || b0.rows.length !== 6 || b0.heads.join() !== '제목,회차,날짜,발표자,형식,주소,메모') tbad('기록 창의 표가 다릅니다 ' + JSON.stringify(b0));
        await p.evaluate(B => document.querySelector(B)?.scrollIntoView({ block: 'center' }), B); await shot('표_기록창');
        const rel = await p.evaluate(() => document.querySelector('.sheet .rel summary')?.textContent || ''); if (!/표: 회차별 자료 6줄/.test(rel)) tbad('관계 칸에 표가 묶여 보이지 않습니다 ' + rel);
        await p.evaluate(() => { const d = document.querySelector('.sheet .rel details'); if (d && !d.open) d.querySelector('summary').click(); }); await W(200); await p.evaluate(() => document.querySelector('.sheet .rel-tbh')?.click()); await W(200);
        const relRows = await texts('.sheet .rel-tb .lk b'); if (relRows.length !== 6) tbad('관계 칸의 표를 펼쳐도 줄이 보이지 않습니다 ' + relRows.join(','));
        // 표 추가: 자료실 기록은 회차별 자료 본보기가 먼저 골라져 있다. 이름을 바꾸어 추가한다
        await click('.sheet .rt-add', '표 추가'); await W(300);
        const tp = await p.evaluate(() => document.querySelector('.pop .rt-tpl[aria-checked="true"] b')?.textContent); if (tp !== '회차별 자료') tbad('자료실 기록의 기본 본보기가 다릅니다 ' + tp);
        await shot('표_추가창');
        await p.evaluate(() => [...document.querySelectorAll('.pop .rt-tpl')].find(e => e.textContent.includes('빈 표'))?.click()); await W(200);
        await p.fill('.pop .rtadd input[aria-label="표 이름"]', '시험 표'); await click('.pop .rtadd .btn.p', '표 추가'); await W(500);
        if (!/시험 표를 추가했습니다/.test(await toastT())) tbad('표를 추가하지 못했습니다 ' + await toastT());
        const NB = await p.evaluate(() => { const s = [...document.querySelectorAll('.sheet .rtb')].find(e => e.querySelector('.rtb-t')?.textContent === '시험 표'); return s ? '#' + CSS.escape(s.id) : null; });
        if (!NB) tbad('새 표가 기록 창에 없습니다');
        else {
          // 칸 추가: + 버튼으로 숫자 칸
          await p.evaluate(NB => { const b = document.querySelector(NB + ' .padd'); b?.scrollIntoView({ block: 'center' }); b?.click(); }, NB); await W(300);
          await p.fill(NB + ' .form input[aria-label="속성 이름"]', '금액'); await click(NB + ' .form .dd', '글자'); await click('.pop .opt', '숫자', true); await click(NB + ' .form .btn.p', '속성 추가'); await W(300);
          if (!(await texts(NB + ' .thd .tr.h .c')).includes('금액')) tbad('표에 칸을 추가하지 못했습니다');
          // 새 줄 둘과 고치기
          for (const [t, v] of [['가 줄', '100'], ['나 줄', '250']]) { await click(NB + ' .radd', '새 줄'); await W(250); await p.keyboard.type(t); await p.keyboard.press('Enter'); await W(300); await cellIn(NB, t, '금액'); await W(200); await p.keyboard.type(v); await p.keyboard.press('Enter'); await W(300); }
          const f = await p.evaluate(NB => document.querySelector(NB + ' .tr.f')?.textContent || '', NB); if (!/합계, 2줄/.test(f) || !/350/.test(f)) tbad('새 줄과 합계 줄이 다릅니다 ' + f);
          // 정렬: 금액을 두 번 눌러 내림차순
          for (let i = 0; i < 2; i++) await p.evaluate(NB => [...document.querySelectorAll(NB + ' .thd .tr.h .c button')].find(e => e.textContent.trim() === '금액')?.click(), NB);
          await W(300); const first = await p.evaluate(NB => document.querySelector(NB + ' .tbx .tr[data-id] .c.ti')?.textContent, NB); if (first !== '나 줄') tbad('표 안에서 정렬되지 않습니다 ' + first);
          await p.evaluate(NB => document.querySelector(NB)?.scrollIntoView({ block: 'center' }), NB); await shot('표_새표_합계');
          if ((await sheetW()) > 0) tbad('기록 창이 옆으로 넘칩니다 ' + await sheetW());
          // 줄의 기록 창과 돌아오기
          await p.evaluate(NB => [...document.querySelectorAll(NB + ' .tbx .tr[data-id] .c.ti')].find(e => e.textContent === '가 줄')?.click(), NB); await W(600);
          const tr = await p.evaluate(() => [document.querySelector('.sheet .rtrail')?.textContent, document.querySelector('.sheet .kind')?.textContent, document.querySelector('.sheet .stitle')?.value]);
          if (tr[0] !== '독서 모임 자료시험 표 표의 줄' || tr[1] !== '시험 표' || tr[2] !== '가 줄') tbad('줄의 기록 창이 다릅니다 ' + JSON.stringify(tr));
          if (await p.evaluate(() => [...document.querySelectorAll('.sheet .btn.mv')].some(e => e.textContent.includes('다른 종류로 옮기기')))) tbad('줄의 기록 창에 다른 종류로 옮기기가 있습니다');
          await shot('표_줄_기록창');
          await click('.sheet .rtrail .btn', '독서 모임 자료'); await W(700);
          if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== '독서 모임 자료' || !(await has('.sheet ' + NB))) tbad('줄에서 부모 기록으로 돌아가지 못했습니다');
          // 크게 보기: 그 표만 전체 화면에서, 부모로 거른 채로
          await p.evaluate(NB => { const b = document.querySelector(NB + ' .kmore'); b?.scrollIntoView({ block: 'center' }); b?.click(); }, NB); await W(300); await click('.pop .cm-i', '크게 보기'); await W(700);
          const big = await p.evaluate(() => ({ h: document.querySelector('.head h1')?.textContent, sub: document.querySelector('.head .sub')?.textContent, rows: document.querySelectorAll('.tr[data-id]').length, chip: [...document.querySelectorAll('.fchip')].map(e => e.textContent).join(), sheet: !!document.querySelector('.sheet') }));
          if (big.h !== '시험 표' || !/독서 모임 자료의 표, 2줄/.test(big.sub || '') || big.rows !== 2 || !/기록: 독서 모임 자료/.test(big.chip) || big.sheet) tbad('크게 보기가 다릅니다 ' + JSON.stringify(big));
          await shot('표_크게보기');
          await click('.head .tools .btn', '독서 모임 자료 열기'); await W(600); if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== '독서 모임 자료') tbad('크게 보기에서 부모 기록을 열지 못했습니다');
        }
        // 검색과 온톨로지
        await nav('search'); await p.fill('#search-in', '스토너'); await W(500);
        const sr = await p.evaluate(() => [...document.querySelectorAll('.sr')].map(e => [e.querySelector('b')?.textContent, e.querySelector('.sr-tb')?.textContent || '']).find(x => x[0] === '2회 스토너'));
        if (!sr || sr[1] !== '독서 모임 자료의 회차별 자료') tbad('검색에서 줄의 자리가 보이지 않습니다 ' + JSON.stringify(sr));
        await nav('ontology'); await W(600); await p.evaluate(() => { const b = [...document.querySelectorAll('.head button')].find(x => x.textContent.trim() === '구조'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); }); await W(500);
        const on = await p.evaluate(() => ({ sb: [...document.querySelectorAll('.on-n.sb')].map(e => e.textContent), r: [...document.querySelectorAll('.onto-r')].map(e => e.textContent).filter(t => t.startsWith('회차별 자료')) }));
        if (!on.sb.some(t => t.startsWith('회차별 자료')) || !on.r.some(t => /자료실속한 기록\d+/.test(t))) tbad('온톨로지에 표와 부모의 관계가 없습니다 ' + JSON.stringify(on));
        await click('.onto-f .chip', '기록 안의 표'); await W(300); if (await has('.on-n.sb')) tbad('온톨로지에서 기록 안의 표를 끄지 못합니다'); await click('.onto-f .chip', '기록 안의 표'); await W(300);
        // 부모 삭제와 실행 취소: 딸린 줄(회차별 자료 6줄과 시험 표 2줄)이 함께 지워지고 한 번에 돌아온다
        await openArt('독서 모임 자료'); await click('.sheet .btns .btn', '삭제'); await W(500);
        const dt = await toastT(); if (!/독서 모임 자료를 삭제했습니다. 기록 안의 표의 줄 8줄도 함께 삭제했습니다/.test(dt)) tbad('부모 삭제 알림이 다릅니다 ' + dt);
        await nav('search'); await p.fill('#search-in', '스토너'); await W(400); if ((await texts('.sr b')).includes('2회 스토너')) tbad('부모를 지워도 줄이 검색에 남습니다');
        await p.keyboard.press('Escape'); await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(narrow ? 'Control+z' : 'Meta+z'); await W(500);
        await nav('k/artifact'); await view('리스트'); await W(300); const back = await p.evaluate(() => [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === '독서 모임 자료')?.querySelector('.rtn')?.textContent);
        if (back !== '표 8줄') tbad('실행 취소 한 번으로 부모와 줄이 돌아오지 않았습니다 ' + back);
      }
      // 18-2. 기록 안의 표의 보기(2026-12-01): 표 머리의 보기 전환(표, 칸반, 캘린더, 리스트), 같은 칸 구성을 쓰는 기록이 함께 쓰는 보기 설정, 칸반에서 카드 옮기기와 실행 취소,
      // 칸반의 칸마다 새 줄, 캘린더, 말로 만들기(규칙 해석과 한 줄 보기, 적용, 실행 취소), 크게 보기가 보기를 가져가는지, 390 폭 넘침. 지어낸 샘플(글쓰기 모임 기록, 독서 모임 자료의 회차별 자료)만 쓴다
      {
        const vbad = m => bad('표의 보기: ' + m), toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(450); };
        const openArt = async t => { await nav('k/artifact'); await view('리스트'); await W(300); if (!(await p.evaluate(t => { const c = [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === t); c?.click(); return !!c; }, t))) vbad(t + ' 카드가 없습니다'); await W(600); };
        const B = '#rt-tbsample1', seg = async v => { await p.evaluate(([B, v]) => { const b = [...document.querySelectorAll(B + ' .rtv .seg button')].find(e => e.textContent.trim() === v); b?.scrollIntoView({ block: 'center' }); b?.click(); }, [B, v]); await W(450); };
        const vNow = () => p.evaluate(B => document.querySelector(B)?.getAttribute('data-view'), B), sheetW = () => p.evaluate(() => { const s = document.querySelector('.sheet'); return s ? s.scrollWidth - s.clientWidth : 0; });
        const cols = () => p.evaluate(B => Object.fromEntries([...document.querySelectorAll(B + ' .kcol')].map(c => [c.querySelector('h3').firstChild?.nextSibling?.textContent || c.querySelector('h3').textContent, [...c.querySelectorAll('.kcard b')].map(e => e.textContent)])), B);
        await openArt('글쓰기 모임 기록');
        const opts = await p.evaluate(B => [...document.querySelectorAll(B + ' .rtv .seg button')].map(e => e.textContent), B);
        if (opts.join() !== '표,칸반,캘린더,리스트') vbad('표 머리의 보기 전환이 다릅니다 ' + opts.join());
        await seg('칸반'); const t1 = await toastT();
        if ((await vNow()) !== 'board' || !/보기를 칸반으로 바꿨습니다. 같은 칸 구성을 쓰는 기록 2건에도 적용됩니다/.test(t1)) vbad('칸반으로 바뀌지 않았거나 함께 쓰는 기록 안내가 없습니다 ' + t1);
        const c0 = await cols(); if (!c0['레터'] || !c0['기타'] || Object.values(c0).flat().length !== 3) vbad('칸반의 칸(형식)이 다릅니다 ' + JSON.stringify(c0));
        await shot('표보기_칸반');
        if ((await sheetW()) > 0) vbad('칸반 보기에서 기록 창이 옆으로 넘칩니다 ' + await sheetW());
        // 카드를 다음 칸으로 옮기고 실행 취소 한 번
        const mv = Object.entries(c0).find(([, v]) => v.length)?.[1][0];
        await p.evaluate(([B, t]) => [...document.querySelectorAll(B + ' .kcard')].find(e => e.querySelector('b')?.textContent === t)?.querySelector('.nx')?.click(), [B, mv]); await W(500);
        const moved = await cols(), t2 = await toastT(); if (JSON.stringify(moved) === JSON.stringify(c0) || !/실행 취소/.test(t2)) vbad('카드를 옮기지 못했거나 실행 취소가 없습니다 ' + t2);
        await undoT(); if (JSON.stringify(await cols()) !== JSON.stringify(c0)) vbad('실행 취소 한 번으로 카드가 돌아오지 않았습니다 ' + JSON.stringify(await cols()));
        // 칸마다 새 줄: 기타 칸에서 제목 한 줄로 추가하면 형식이 기타인 줄이 생긴다
        await p.evaluate(B => [...document.querySelectorAll(B + ' .kcol')].find(c => c.querySelector('h3').textContent.startsWith('기타'))?.querySelector('.radd.qa')?.click(), B); await W(250);
        await p.keyboard.type('시험 칸반 줄'); await p.keyboard.press('Enter'); await W(400); await p.keyboard.press('Escape'); await W(200);
        const c1 = await cols(); if (!(c1['기타'] || []).includes('시험 칸반 줄') || (await p.evaluate(B => document.querySelector(B + ' .rtb-n')?.textContent, B)) !== '4줄') vbad('칸반의 칸에서 새 줄을 추가하지 못했습니다 ' + JSON.stringify(c1));
        // 다음 시험(즐겨찾기의 줄 수)을 위해 실행 취소로 지운다
        await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(narrow ? 'Control+z' : 'Meta+z'); await W(400);
        if ((await p.evaluate(B => document.querySelector(B + ' .rtb-n')?.textContent, B)) !== '3줄') vbad('칸반에서 만든 줄을 실행 취소로 지우지 못했습니다');
        // 캘린더: 낮은 월 격자
        await seg('캘린더'); if ((await vNow()) !== 'calendar' || !(await has(B + ' .cal.inl'))) vbad('캘린더로 바뀌지 않습니다');
        await shot('표보기_캘린더');
        // 말로 만들기: 규칙이 해석한 한 줄을 보여 주고 적용한다. 실행 취소 한 번으로 돌아온다
        await p.evaluate(B => document.querySelector(B + ' .rtw')?.click(), B); await W(300); await p.keyboard.type('형식별 칸반으로 보여 줘'); await W(300);
        const wl = await p.evaluate(B => document.querySelector(B + ' .rtwd .wline')?.textContent, B); if (wl !== '칸반(형식별)') vbad('말로 만들기의 해석이 다릅니다 ' + wl);
        await shot('표보기_말로만들기'); await p.keyboard.press('Enter'); await W(500);
        if ((await vNow()) !== 'board') vbad('말로 만들기를 적용해도 칸반이 아닙니다');
        await p.evaluate(B => document.querySelector(B + ' .rtw')?.click(), B); await W(300); await p.keyboard.type('리스트로'); await W(200); await p.keyboard.press('Enter'); await W(500);
        if ((await vNow()) !== 'list' || !(await has(B + ' .ngrid.inl'))) vbad('말로 리스트로 바꾸지 못했습니다');
        await undoT(); if ((await vNow()) !== 'board') vbad('말로 바꾼 보기를 실행 취소 한 번으로 되돌리지 못했습니다 ' + await vNow());
        // 같은 칸 구성을 쓰는 다른 기록(독서 모임 자료)의 표도 칸반으로 보인다
        await openArt('독서 모임 자료'); if ((await vNow()) !== 'board') vbad('같은 칸 구성을 쓰는 기록의 표에 보기가 함께 적용되지 않습니다');
        // 크게 보기는 칸반을 가져간다
        await p.evaluate(B => { const b = document.querySelector(B + ' .kmore'); b?.scrollIntoView({ block: 'center' }); b?.click(); }, B); await W(300);
        const menu = await p.evaluate(() => [...document.querySelectorAll('.pop .cm > *')].map(e => e.classList.contains('cm-h') ? '[' + e.textContent + ']' : e.textContent + (e.getAttribute('aria-checked') === 'true' ? '*' : '')).join(','));
        if (!menu.includes('[기록 2건이 함께 쓰는 보기],표,칸반*,캘린더,리스트,말로 만들기,[표]')) vbad('더보기 메뉴의 보기 묶음이 다릅니다 ' + menu);
        await click('.pop .cm-i', '크게 보기'); await W(700);
        const bg = await p.evaluate(() => ({ v: document.querySelector('.head .seg button[aria-pressed="true"]')?.textContent, n: document.querySelectorAll('.kcol').length }));
        if (bg.v !== '칸반' || bg.n < 2) vbad('크게 보기가 칸반을 가져가지 않습니다 ' + JSON.stringify(bg));
        // 다음 시험을 위해 표로 돌려 둔다(크게 보기에서 바꾸면 기록 창의 표도 표로 돌아온다)
        await p.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '표')?.click()); await W(400);
        await openArt('독서 모임 자료'); if ((await vNow()) !== 'table') vbad('크게 보기에서 바꾼 보기가 기록 창에 따라오지 않습니다 ' + await vNow());
        await p.keyboard.press('Escape');
      }
      // 19. 즐겨찾기와 표 모아 보기: 샘플의 즐겨찾기(독서 모임 자료의 회차별 자료)와 눌러서 크게 보기, 표 머리의 별과 더보기 메뉴, 기록 창의 별, 메뉴 편집에서 차례와 제거, 표 모아 보기와 찾기, 많을 때 처음 6개, 넘침
      // 옆 막대가 있는 폭은 옆 막대의 즐겨찾기 묶음(.fvg), 없는 폭(아이폰, 아이패드 세로)은 더보기 맨 위(.fvm)를 본다. 기록은 제목과 종류(설명 줄의 종류 이름, 기록 창의 종류)를 함께 본다
      {
        const fbad = m => bad('즐겨찾기: ' + m), toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || '');
        const sideOn = await p.evaluate(() => { const s = document.querySelector('.side'); return !!s && getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().width > 0; });
        const favs = async () => { if (!sideOn) await nav('menu'); return p.evaluate(on => [...document.querySelectorAll(on ? '.fvg .fv' : '.fvm .fvm-r')].map(e => e.querySelector('.fv-t > :first-child').textContent + '|' + e.querySelector('.fv-t small').textContent), sideOn); };
        const openFav = async (name, note) => { if (!sideOn) await nav('menu'); if (!(await p.evaluate(([on, t]) => { const e = [...document.querySelectorAll(on ? '.fvg .fv' : '.fvm .fvm-r')].find(e => e.querySelector('.fv-t > :first-child').textContent + '|' + e.querySelector('.fv-t small').textContent === t); e?.click(); return !!e; }, [sideOn, name + '|' + note]))) fbad(`${name} ${note} 즐겨찾기를 찾지 못했습니다`); await W(700); };
        const openArt = async t => { await nav('k/artifact'); await view('리스트'); await W(300); if (!(await p.evaluate(t => { const c = [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === t); c?.click(); return !!c; }, t))) fbad(t + ' 카드가 없습니다'); await W(600); };
        let f0 = await favs(); if (f0.join() !== '회차별 자료|독서 모임 자료, 6줄') fbad('샘플의 즐겨찾기가 다릅니다 ' + f0.join());
        if (!(await texts(sideOn ? '.fvg .fv-tb' : '.fvm .fvm-tb')).some(t => /^표 모아 보기3/.test(t))) fbad('즐겨찾기 묶음 아래에 표 모아 보기가 없습니다 ' + (await texts(sideOn ? '.fvg .fv-tb' : '.fvm .fvm-tb')).join());
        // 누르면 크게 보기로: 부모로 걸러진 표 종류 화면, 머리의 별이 켜져 있다
        await openFav('회차별 자료', '독서 모임 자료, 6줄');
        const bg = await p.evaluate(() => ({ r: location.hash, h: document.querySelector('.head h1')?.textContent, sub: document.querySelector('.head .sub')?.textContent, star: document.querySelector('.head .favb')?.getAttribute('aria-pressed'), rows: document.querySelectorAll('.tr[data-id]').length }));
        if (bg.r !== '#k/tbsample1' || bg.h !== '회차별 자료' || !/독서 모임 자료의 표, 6줄/.test(bg.sub || '') || bg.star !== 'true' || bg.rows !== 6) fbad('즐겨찾기를 눌러 간 크게 보기가 다릅니다 ' + JSON.stringify(bg));
        await shot('즐겨찾기_크게보기');
        // 표 머리의 별: 글쓰기 모임 기록의 회차별 자료를 넣는다. 더보기 메뉴의 글도 바뀐다
        await openArt('글쓰기 모임 기록'); await p.evaluate(() => document.querySelector('#rt-tbsample1')?.scrollIntoView({ block: 'center' }));
        if ((await p.evaluate(() => document.querySelector('#rt-tbsample1 .rtb-h .favb')?.getAttribute('aria-pressed'))) !== 'false') fbad('표 머리에 꺼진 별이 없습니다');
        await click('#rt-tbsample1 .rtb-h .favb'); if (!/회차별 자료 표를 즐겨찾기에 추가했습니다/.test(await toastT())) fbad('표의 별을 눌러도 추가 알림이 없습니다 ' + await toastT());
        await p.evaluate(() => document.querySelector('#rt-tbsample1 .kmore')?.click()); await W(300);
        if (!(await texts('.pop .cm-i')).includes('즐겨찾기에서 제거')) fbad('표의 더보기 메뉴에 즐겨찾기에서 제거가 없습니다 ' + (await texts('.pop .cm-i')).join());
        await p.keyboard.press('Escape'); await W(200); await shot('즐겨찾기_표머리_별');
        // 기록 창의 별: 기록 하나를 넣는다
        await p.evaluate(() => document.querySelector('.sheet')?.scrollTo(0, 0)); await click('.sheet .shfav');
        if ((await p.evaluate(() => document.querySelector('.sheet .shfav')?.getAttribute('aria-pressed'))) !== 'true') fbad('기록 창의 별이 켜지지 않았습니다');
        await shot('즐겨찾기_기록창_별');
        f0 = await favs(); if (f0.join() !== '회차별 자료|독서 모임 자료, 6줄,회차별 자료|글쓰기 모임 기록, 3줄,글쓰기 모임 기록|자료실') fbad('별로 넣은 즐겨찾기가 메뉴에 없습니다 ' + f0.join());
        await shot('즐겨찾기_메뉴');
        // 기록 즐겨찾기를 누르면 그 기록 창(제목과 종류)
        await openFav('글쓰기 모임 기록', '자료실');
        const sh = await p.evaluate(() => [document.querySelector('.sheet .stitle')?.value, document.querySelector('.sheet .kind')?.textContent]); if (sh[0] !== '글쓰기 모임 기록' || !/^자료실/.test(sh[1] || '')) fbad('기록 즐겨찾기가 그 기록 창을 열지 않습니다 ' + sh.join());
        await p.keyboard.press('Escape'); await W(300);
        // 메뉴 편집: 첫 줄을 아래로, 기록 즐겨찾기 제거
        if (sideOn) await click('.nav-b .med-on', '메뉴 편집'); else { await nav('menu'); await click('.head .btn', '메뉴 편집'); }
        const R = sideOn ? '.fvg .fv-r' : '.fvm .med-m';
        await p.evaluate(R => document.querySelector(R + ' .med-i[aria-label$="아래로 이동"]')?.click(), R); await W(300);
        await shot('즐겨찾기_메뉴편집');
        await p.evaluate(R => [...document.querySelectorAll(R)].find(e => e.querySelector('.fv-t')?.textContent === '글쓰기 모임 기록자료실')?.querySelector('.med-i[aria-label$="즐겨찾기에서 제거"]')?.click(), R); await W(300);
        if (sideOn) await click('.nav-b .med-done', '완료'); else await click('.head .btn', '완료');
        f0 = await favs(); if (f0.join() !== '회차별 자료|글쓰기 모임 기록, 3줄,회차별 자료|독서 모임 자료, 6줄') fbad('메뉴 편집의 차례 바꾸기와 제거가 다릅니다 ' + f0.join());
        // 표 모아 보기: 모든 기록 안의 표, 찾기, 표 이름은 크게 보기로, 기록 이름은 기록 창으로
        await nav('tables');
        const tl = await p.evaluate(() => [...document.querySelectorAll('.tbl-i')].map(e => [e.querySelector('.tbl-o b').textContent, e.querySelector('.tbl-p').textContent, e.querySelector('.tbl-n').textContent, e.querySelector('.favb')?.getAttribute('aria-pressed') || '']));
        const want = [['회차별 자료', '자료실독서 모임 자료', '6줄', 'true'], ['회차별 자료', '자료실글쓰기 모임 기록', '3줄', 'true'], ['시험 표', '자료실독서 모임 자료', '2줄', 'false']];
        if (tl.length !== 3 || !want.every(w => tl.some(t => t.join() === w.join()))) fbad('표 모아 보기의 목록이 다릅니다 ' + JSON.stringify(tl));
        await shot('표모아보기');
        await p.fill('#tables-in', '글쓰기'); await W(300); const one = await texts('.tbl-i .tbl-p'); if (one.join() !== '자료실글쓰기 모임 기록') fbad('표 모아 보기의 찾기가 다릅니다 ' + one.join());
        await shot('표모아보기_찾기');
        await click('.tbl-i .tbl-o'); await W(400);
        const tb = await p.evaluate(() => [location.hash, document.querySelector('.head .sub')?.textContent]); if (tb[0] !== '#k/tbsample1' || !/글쓰기 모임 기록의 표, 3줄/.test(tb[1] || '')) fbad('표 모아 보기에서 크게 보기로 가지 않습니다 ' + tb.join());
        await nav('tables'); await p.fill('#tables-in', ''); await W(200); await p.evaluate(() => [...document.querySelectorAll('.tbl-i .tbl-p')].find(e => e.textContent === '자료실독서 모임 자료')?.click()); await W(600);
        const tp = await p.evaluate(() => [document.querySelector('.sheet .stitle')?.value, document.querySelector('.sheet .kind')?.textContent]); if (tp[0] !== '독서 모임 자료' || !/^자료실/.test(tp[1] || '')) fbad('표 모아 보기에서 기록 창이 열리지 않습니다 ' + tp.join());
        await nav('search'); if (!(await texts('.sfc-tb .chip')).some(t => /^표 모아 보기3/.test(t))) fbad('검색 화면에 표 모아 보기로 가는 길이 없습니다');
        // 많을 때: 영화, 책, 메모 기록 여덟 건을 더해 열 개가 되면 처음 6개와 모두 보기
        let added = 0;
        for (const k of ['movie', 'book', 'note']) { if (added >= 8) break; await nav('k/' + k); await view('표'); await W(400);
          for (let i = 0; i < 6 && added < 8; i++) { if (!(await p.evaluate(i => { const c = document.querySelectorAll('.tbx .tr[data-id] .c.ti')[i]; c?.click(); return !!c; }, i))) break; await W(450); if (await p.evaluate(() => { const b = document.querySelector('.sheet .shfav[aria-pressed="false"]'); b?.click(); return !!b; })) added++; await W(200); await p.keyboard.press('Escape'); await W(250); } }
        if (sideOn) await nav('today'); else await nav('menu');
        const many = await texts(sideOn ? '.fvg .ngb > *' : '.fvm .mgrid > *'); if (many.length !== 8 || !/^모두 보기10/.test(many[6] || '')) fbad('즐겨찾기가 많을 때 처음 6개와 모두 보기가 아닙니다 ' + many.length + ' ' + many.slice(-2).join());
        await shot('즐겨찾기_많을때');
        await click(sideOn ? '.fvg .fv-all' : '.fvm .mrow', '모두 보기'); if ((await texts(sideOn ? '.fvg .fv' : '.fvm .fvm-r')).length !== 10) fbad('모두 보기를 눌러도 열 개가 보이지 않습니다');
        await shot('즐겨찾기_모두보기');
      }
      // 20. 자료 넣기: 빠른 입력의 자료 넣기에서 표 파일을 넣어 미리 보기(칸과 유형), 칸 고치기, 새 종류로 추가와 실행 취소, 같은 파일을 다시 넣으면 이미 있는 것 건너뛰기,
      // 읽지 못하는 형식의 안내, 여러 줄 붙여 넣기에서 글을 여러 기록으로 나누기, 기록 창의 표 추가에서 자료로 기록 안의 표 만들기, 더보기의 자료로 줄 추가. 자료는 모두 지어낸 것이다
      {
        const ibad = m => bad('자료 넣기: ' + m), toastT = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), undoT = async () => { await p.evaluate(() => [...document.querySelectorAll('.toast button')].find(e => e.textContent.includes('실행 취소'))?.click()); await W(500); };
        const sheetW = sel => p.evaluate(sel => { const s = document.querySelector(sel); return s ? s.scrollWidth - s.clientWidth : 0; }, sel);
        const colsNow = () => p.evaluate(() => [...document.querySelectorAll('.ing .ingc:not(.ingc-h)')].map(r => { const t = r.querySelector('.ingc-t .dd .dd-v, .ingc-t .dd')?.textContent?.trim() || r.querySelector('.ingc-t')?.textContent.trim() || ''; return [r.querySelector('.ingc-s b')?.textContent, r.dataset.title != null ? '제목' : r.dataset.off != null ? '넣지 않음' : t]; }));
        const WINE = '﻿이름,산지,가격,별점,마신 날,함께,메모\n' + [['지어낸 레드 하나', '프랑스', '32,000', '4', '2026.10.3', '민서, 하준', '부드러움'], ['지어낸 화이트 둘', '칠레', '18,500', '3.5', '2026.10.11', '하준', ''], ['지어낸 로제 셋', '프랑스', '27,000', '4', '2026.10.19', '민서', '산뜻함'], ['지어낸 레드 넷', '이탈리아', '41,000', '5', '2026.11.2', '민서, 하준, 지아', ''], ['지어낸 스파클링 다섯', '스페인', '22,000', '3', '2026.11.8', '지아', '선물 받음'], ['지어낸 화이트 여섯', '칠레', '15,000', '3', '2026.11.15', '하준', ''], ['지어낸 레드 일곱', '이탈리아', '36,000', '4.5', '2026.11.22', '민서', ''], ['지어낸 로제 여덟', '프랑스', '24,000', '4', '2026.11.29', '지아, 민서', '']].map(r => r.map(x => /[,"]/.test(x) ? `"${x}"` : x).join(',')).join('\n') + '\n';
        const wine = { name: '지어낸 와인 목록.csv', mimeType: 'text/csv', buffer: Buffer.from(WINE) };
        const openSheet = async () => { await nav('today'); await p.keyboard.press('Meta+k'); await W(350); await click('.cap .cap-x .tool', '자료 넣기'); await W(450); if (!(await has('.ingsh .ing-drop'))) ibad('빠른 입력의 자료 넣기에서 창이 열리지 않습니다'); };
        await openSheet(); if (name === '샘플_넓은_밝은' || narrow) await shot('자료_넣는곳');
        // 읽지 못하는 형식
        await p.setInputFiles('.ingsh input[type=file]', { name: '지어낸 보고서.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }); await W(400);
        const er = await p.evaluate(() => document.querySelector('.ingsh .ing-err')?.textContent || ''); if (er !== '아직 읽을 수 없는 형식입니다. 글이나 CSV, 엑셀로 넣어 주세요') ibad('PDF 안내가 다릅니다 ' + er);
        // 표 파일: 규칙으로 바로 미리 보기(샘플은 클로드 없이)
        let t0 = Date.now(); await p.setInputFiles('.ingsh input[type=file]', wine); await p.waitForSelector('.ingsh .ing-cols', { timeout: 5000 }).catch(() => {});
        const ai = await p.evaluate(() => document.querySelector('.ingsh .ing-ai')?.textContent || ''); if (ai !== '샘플에서는 클로드 없이 규칙으로 정합니다.') ibad('샘플의 안내가 다릅니다 ' + ai);
        let cs = await colsNow(); const want = [['이름', '제목'], ['산지', '선택'], ['가격', '숫자'], ['별점', '별점'], ['마신 날', '날짜'], ['함께', '태그'], ['메모', '글자']];
        if (JSON.stringify(cs) !== JSON.stringify(want)) ibad('칸과 유형의 짐작이 다릅니다 ' + JSON.stringify(cs));
        const pv0 = await texts('.ingsh .ingp th'); if (pv0.join() !== '제목,산지,가격,별점,마신 날,함께,메모' || (await p.evaluate(() => document.querySelectorAll('.ingsh .ingp tbody tr').length)) !== 5) ibad('미리 보기 표가 다릅니다 ' + pv0.join());
        // 넣을 곳의 기본값: 자료실이 메뉴에 보이면 자료실의 새 기록 안의 표(전부 보기를 누른 넓은 밝은 판), 아니면 새 종류. 이 와인 목록은 새 종류로 바꿔 넣는다
        const whereNow = () => p.evaluate(() => document.querySelector('.ingsh .ing-where .dd')?.textContent || ''), pickWhere = async t => { await click('.ingsh .ing-where .dd'); await W(250); await click('.pop .opt', t, true); await W(350); };
        const where0 = await whereNow(); if (!/자료실의 새 기록 안에 표로|새 종류/.test(where0) || (name === '샘플_넓은_밝은' && !where0.includes('자료실의 새 기록 안에 표로'))) ibad('넣을 곳의 기본값이 다릅니다 ' + where0);
        if (where0.includes('새 기록 안에 표로') && !(await has('.ingsh input[aria-label="기록 제목"]'))) ibad('새 기록 안의 표인데 기록 제목 칸이 없습니다');
        if (!where0.includes('새 종류')) await pickWhere('새 종류');
        if (!(await whereNow()).includes('새 종류')) ibad('넣을 곳을 새 종류로 바꾸지 못했습니다');
        if (await sheetW('.ingsh')) ibad('자료 넣기 창이 옆으로 넘칩니다 ' + await sheetW('.ingsh'));
        await shot('자료_미리보기');
        // 칸 고치기: 이름 바꾸기, 넣지 않기, 유형 바꾸기(별점을 숫자로)
        await p.fill('.ingsh .ingc:nth-child(4) .ingc-n input', '구입가'); await p.keyboard.press('Enter'); await W(250);
        await p.evaluate(() => { const r = [...document.querySelectorAll('.ingsh .ingc')].find(e => e.querySelector('.ingc-s b')?.textContent === '메모'); [...(r?.querySelectorAll('.chip') || [])].find(e => e.textContent === '넣지 않기')?.click(); }); await W(250);
        await p.evaluate(() => { const r = [...document.querySelectorAll('.ingsh .ingc')].find(e => e.querySelector('.ingc-s b')?.textContent === '별점'); r?.querySelector('.ingc-t .dd')?.click(); }); await W(250); await click('.pop .opt', '숫자', true); await W(250);
        cs = await colsNow(); const pv1 = await texts('.ingsh .ingp th');
        if (!pv1.includes('구입가') || pv1.includes('메모') || cs.find(c => c[0] === '메모')?.[1] !== '넣지 않음' || cs.find(c => c[0] === '별점')?.[1] !== '숫자') ibad('칸을 고쳐도 미리 보기에 반영되지 않습니다 ' + pv1.join() + ' ' + JSON.stringify(cs));
        await p.evaluate(() => { const r = [...document.querySelectorAll('.ingsh .ingc')].find(e => e.querySelector('.ingc-s b')?.textContent === '산지'); r?.scrollIntoView({ block: 'center' }); [...(r?.querySelectorAll('.btn') || [])].find(e => e.textContent === '편집')?.click(); }); await W(250);
        await shot('자료_칸고치기');
        const goT = await p.evaluate(() => document.querySelector('.ingsh .ing-go .btn.p')?.textContent); if (goT !== '새 종류를 만들어 8건 추가') ibad('추가 버튼의 글이 다릅니다 ' + goT);
        await click('.ingsh .ing-go .btn.p'); await W(800);
        const made = await p.evaluate(() => ({ r: location.hash, h: document.querySelector('.head h1')?.textContent, sub: document.querySelector('.head .sub')?.textContent, sheet: !!document.querySelector('.ingsh') }));
        if (!/^#k\/k/.test(made.r) || made.h !== '지어낸 와인 목록' || !/^8건/.test(made.sub || '') || made.sheet) ibad('추가한 뒤 새 종류 화면으로 가지 않았습니다 ' + JSON.stringify(made));
        if (!/새 종류 지어낸 와인 목록을 만들고 8건을 추가했습니다/.test(await toastT())) ibad('추가 알림이 다릅니다 ' + await toastT());
        await view('표'); await W(400); const th = await texts('.thd .tr.h .c'); if (!th.includes('구입가') || th.includes('메모') || !th.includes('마신 날')) ibad('만든 표의 칸이 다릅니다 ' + th.join());
        const v1 = await p.evaluate(() => { const hs = [...document.querySelectorAll('.thd .tr.h > .c')].map(e => e.textContent.trim()), r = [...document.querySelectorAll('.tbx .tr[data-id]')].find(e => e.querySelector('.c.ti')?.textContent === '지어낸 레드 넷'); return r ? [...r.children].map((c, i) => [hs[i], c.textContent.trim()]) : null; });
        if (!v1 || !v1.some(([h, v]) => h === '구입가' && /41,000/.test(v)) || !v1.some(([h, v]) => h === '산지' && v === '이탈리아')) ibad('만든 표의 값이 원본과 다릅니다 ' + JSON.stringify(v1));
        await shot('자료_넣은뒤');
        const kid = made.r.slice(3);
        if (name === '샘플_넓은_밝은') {
          // 같은 파일을 다시 넣으면 그 표에 추가를 권하고 이미 있는 것은 건너뛴다
          await openSheet(); await p.setInputFiles('.ingsh input[type=file]', wine); await W(600);
          const again = await p.evaluate(() => ({ why: document.querySelector('.ingsh .ing-why')?.textContent || '', where: document.querySelector('.ingsh .ing-where .dd')?.textContent || '', s: [...document.querySelectorAll('.ingsh .oimp-s div')].map(e => e.textContent) }));
          if (!/같은 파일 이름으로 만든 지어낸 와인 목록 표가 있어/.test(again.why) || !again.where.includes('지어낸 와인 목록에 추가') || !again.s.includes('8이미 있어 건너뜀')) ibad('같은 파일을 다시 넣을 때의 계획이 다릅니다 ' + JSON.stringify(again));
          await shot('자료_다시넣기'); await click('.ingsh .ing-go .btn.p'); await W(500); if (!/이미 있는 기록만 있어 추가할 내용이 없습니다/.test(await toastT())) ibad('이미 있는 것뿐일 때의 안내가 다릅니다 ' + await toastT());
          await p.keyboard.press('Escape'); await W(300);
          // 5만 줄 표: 읽기와 유형 짐작, 미리 보기까지(넣지는 않는다)
          const big = Buffer.from('날짜,가맹점,금액,분류,메모\n' + Array.from({ length: 50000 }, (_, i) => `2026-${String(1 + (i % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')},지어낸 가게 ${i % 900},${1000 + (i % 977) * 10},${['식비', '교통', '생활'][i % 3]},${i % 5 ? '' : '메모 ' + i}`).join('\n'));
          await openSheet(); t0 = Date.now(); await p.setInputFiles('.ingsh input[type=file]', { name: '지어낸 오만 줄.csv', mimeType: 'text/csv', buffer: big }); await p.waitForSelector('.ingsh .ing-cols', { timeout: 20000 }).catch(() => {}); const ms = Date.now() - t0;
          const bs = await p.evaluate(() => document.querySelector('.ingsh .ing-src span')?.textContent || ''); console.log(`  자료 넣기 5만 줄(${(big.length / 1048576).toFixed(1)}MB): 파일 선택부터 미리 보기까지 ${ms}ms`);
          if (!/^50,000줄, 칸 5개/.test(bs) || ms > 8000) ibad('5만 줄 표의 미리 보기가 늦거나 다릅니다 ' + bs + ' ' + ms + 'ms');
          await p.keyboard.press('Escape'); await W(300);
        }
        // 실행 취소 한 번으로 새 종류와 기록이 모두 돌아간다
        await nav('k/' + kid); await W(200); await p.keyboard.press(narrow ? 'Control+z' : 'Meta+z'); await W(600);
        const gone = await p.evaluate(() => document.querySelector('.head h1')?.textContent); if (gone !== '종류를 찾을 수 없음') ibad('실행 취소해도 새 종류가 남아 있습니다 ' + gone);
        const side0 = await p.evaluate(() => [...document.querySelectorAll('.nav button, .mrow b')].map(e => e.textContent)); if (side0.some(t => t.includes('지어낸 와인 목록'))) ibad('실행 취소해도 메뉴에 새 종류가 남아 있습니다');
        // 새 기록 안의 표: 지어낸 요청 목록(요청일은 엑셀 일련번호로 온 날짜, 「-」는 빈 값). 자료실에 새 기록 하나와 그 안의 표 12줄을 만들고 기록 창을 연다
        {
          const REQ = 'No.,상태,인덱스,요청일,구분,구분2,담당,요청 내용\n' + Array.from({ length: 12 }, (_, i) => [i + 1, i % 4 ? '진행 중' : '완료', i % 3 === 0 ? '-' : 1 + (i % 2), 46340 + i, ['일반', '주식등', '조직', '재무'][i % 4], i % 5 === 0 ? '히스토리' : '-', ['가람', '누리', '다온'][i % 3], `지어낸 요청 ${i + 1} 자료를 보내 주세요`].join(',')).join('\n') + '\n';
          await openSheet(); await p.setInputFiles('.ingsh input[type=file]', { name: '지어낸 요청 목록.csv', mimeType: 'text/csv', buffer: Buffer.from(REQ) }); await W(600);
          if (!(await whereNow()).includes('새 기록 안에 표로')) await pickWhere('자료실의 새 기록 안에 표로');
          const hv = await p.evaluate(() => ({ title: document.querySelector('.ingsh input[aria-label="기록 제목"]')?.value, cols: Object.fromEntries([...document.querySelectorAll('.ingsh .ingc:not(.ingc-h)')].map(r => [r.querySelector('.ingc-s b').textContent, [r.dataset.title != null ? '제목' : (r.querySelector('.ingc-t .dd .dd-v')?.textContent || r.querySelector('.ingc-t')?.textContent || '').trim(), r.querySelector('.ingc-s small')?.textContent]])), go: document.querySelector('.ingsh .ing-go .btn.p')?.textContent }));
          if (hv.title !== '지어낸 요청 목록' || hv.cols['요청 내용']?.[0] !== '제목' || hv.cols['요청일']?.[0] !== '날짜' || !/^2026-11-14/.test(hv.cols['요청일']?.[1] || '') || hv.cols['인덱스']?.[0] !== '선택' || hv.cols['상태']?.[0] !== '선택' || hv.go !== '새 기록을 만들고 12줄 추가') ibad('새 기록 안의 표 미리 보기가 다릅니다 ' + JSON.stringify(hv));
          await shot('자료_새기록_미리보기');
          await click('.ingsh .ing-go .btn.p'); await W(1000);
          const hs = await p.evaluate(() => { const b = [...document.querySelectorAll('.sheet .rtb')].find(e => e.querySelector('.rtb-t')?.textContent === '지어낸 요청 목록'); return { t: document.querySelector('.sheet .stitle')?.value, k: document.querySelector('.sheet .kind')?.textContent || '', n: b?.querySelector('.rtb-n')?.textContent, rows: b ? b.querySelectorAll('.tr[data-id]').length : 0, ing: !!document.querySelector('.ingsh') }; });
          if (hs.t !== '지어낸 요청 목록' || !/^자료실/.test(hs.k) || hs.n !== '12줄' || hs.rows !== 12 || hs.ing) ibad('넣은 뒤 새 기록의 기록 창과 표가 열리지 않았습니다 ' + JSON.stringify(hs));
          if (!/자료실에 지어낸 요청 목록을 만들고 그 안의 표에 12줄을 추가했습니다/.test(await toastT())) ibad('새 기록 안의 표 알림이 다릅니다 ' + await toastT());
          await p.evaluate(() => [...document.querySelectorAll('.sheet .rtb')].find(e => e.querySelector('.rtb-t')?.textContent === '지어낸 요청 목록')?.scrollIntoView({ block: 'center' })); await shot('자료_새기록_기록창');
          if (await sheetW('.sheet')) ibad('새 기록의 기록 창이 옆으로 넘칩니다');
          await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(narrow ? 'Control+z' : 'Meta+z'); await W(600); await p.keyboard.press('Escape'); await W(300);
          await nav('k/artifact'); await view('리스트'); await W(300);
          if (await p.evaluate(() => [...document.querySelectorAll('.ncard b')].some(e => e.textContent === '지어낸 요청 목록'))) ibad('실행 취소해도 새 기록이 자료실에 남아 있습니다');
        }
        // 여러 줄 붙여 넣기: 빠른 입력이 자료로 넣기를 권하고, 글은 체크 칸 줄을 할 일로 나눈다
        await nav('today'); await p.keyboard.press('Meta+k'); await W(350);
        const memo = '지어낸 주간 회의\n참석: 서준, 하린\n- [ ] 견적서 다시 보내기\n- [ ] 12월 3일까지 자료 정리\n점심 회식비 48,000원';
        await p.evaluate(t => { const dt = new DataTransfer(); dt.setData('text/plain', t); document.querySelector('#cap-in').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }, memo); await W(300);
        const cp = await p.evaluate(() => document.querySelector('.cap .cap-paste')?.textContent || ''); if (!/붙여 넣은 글이 5줄입니다/.test(cp)) ibad('여러 줄을 붙여 넣어도 자료로 넣기를 권하지 않습니다 ' + cp);
        await click('.cap .cap-paste .btn', '자료로 넣기'); await W(500);
        const items = () => p.evaluate(() => [...document.querySelectorAll('.ingsh .ingi li')].map(li => [li.querySelector('.ingi-h .dd')?.textContent.trim(), li.querySelector('.ingi-h input')?.value, li.querySelector('.ingi-by')?.textContent]));
        let it = await items(); if (JSON.stringify(it) !== JSON.stringify([['할 일', '견적서 다시 보내기', '체크 목록에서 나눔'], ['할 일', '12월 3일까지 자료 정리', '체크 목록에서 나눔'], ['회의록', '지어낸 주간 회의', '원문 그대로']])) ibad('글 나누기 미리 보기가 다릅니다 ' + JSON.stringify(it));
        if (await sheetW('.ingsh')) ibad('글 나누기 창이 옆으로 넘칩니다');
        await shot('자료_글나누기');
        await click('.ingsh .ing-mode .seg button', '기록 하나로', true); await W(250); it = await items(); if (it.length !== 1 || it[0][0] !== '회의록') ibad('기록 하나로 바꾸지 못했습니다 ' + JSON.stringify(it));
        await click('.ingsh .ing-mode .seg button', '여러 기록으로 나누기', true); await W(250);
        await p.evaluate(() => document.querySelector('.ingsh .ingi li .ck')?.click()); await W(450);
        const g2 = await p.evaluate(() => document.querySelector('.ingsh .ing-go .btn.p')?.textContent); if (g2 !== '2건 추가') ibad('하나를 빼도 추가할 수가 줄지 않습니다 ' + g2);
        await click('.ingsh .ing-go .btn.p'); await W(700); const tt = await toastT(); if (!/할 일 1건, 회의록 1건을 추가했습니다/.test(tt)) ibad('글을 나눠 넣은 알림이 다릅니다 ' + tt);
        await nav('search'); await p.fill('#search-in', '자료 정리'); await W(500); if (!(await texts('.sr b')).includes('12월 3일까지 자료 정리')) ibad('나눠 넣은 할 일이 검색에 없습니다');
        await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(narrow ? 'Control+z' : 'Meta+z'); await W(500); await p.fill('#search-in', '자료 정리 '); await W(500); if ((await texts('.sr b')).includes('12월 3일까지 자료 정리')) ibad('글 나누기를 실행 취소해도 할 일이 남습니다');
        // 기록 창의 표 추가: 자료로 만들기로 이 기록 안의 표를 만든다
        await nav('k/artifact'); await view('리스트'); await W(300);
        await p.evaluate(() => [...document.querySelectorAll('.ncard')].find(e => e.querySelector('b')?.textContent === '글쓰기 모임 기록')?.click()); await W(600);
        // 기록 창 아래 버튼 줄: 사진 추가와 같은 줄에 표 추가와 자료로 표 만들기. 자료로 표 만들기는 표 추가 창을 거치지 않고 바로 자료 넣기 칸을 연다
        const brow = await p.evaluate(() => { const b = document.querySelector('.sheet .rt-add'); return b ? [...b.parentElement.querySelectorAll(':scope > .btn')].map(e => e.textContent.trim()) : []; });
        if (!brow.includes('사진 추가') || !brow.includes('표 추가') || !brow.includes('자료로 표 만들기')) ibad('기록 창 버튼 줄에 표 추가와 자료로 표 만들기가 없습니다 ' + brow.join());
        await p.evaluate(() => document.querySelector('.sheet .rt-add')?.scrollIntoView({ block: 'center' })); await shot('자료_기록창_버튼줄');
        await click('.sheet .rt-ing', '자료로 표 만들기'); await W(400); if (!(await has('.sheet .rtabs .ing .ing-drop'))) ibad('자료로 표 만들기가 자료 넣기 칸을 바로 열지 않습니다');
        await click('.sheet .rt-ing', '자료로 표 만들기'); await W(300); if (await has('.sheet .rtabs .ing')) ibad('자료로 표 만들기를 다시 눌러도 닫히지 않습니다');
        await p.evaluate(() => document.querySelector('.sheet .rt-add')?.scrollIntoView({ block: 'center' })); await click('.sheet .rt-add', '표 추가'); await W(300); await click('.pop .rt-data', '자료로 만들기'); await W(400);
        if (!(await has('.sheet .rtabs .ing .ing-drop'))) ibad('표 추가의 자료로 만들기가 열리지 않습니다');
        const PART = '회차,참가자,낭독한 글,분량(쪽)\n1,하린,지어낸 산문 하나,3\n2,서준,지어낸 시 둘,1\n3,하린,지어낸 산문 셋,4\n4,도윤,지어낸 산문 넷,2\n';
        await p.setInputFiles('.sheet .rtabs .ing input[type=file]', { name: '지어낸 낭독 기록.csv', mimeType: 'text/csv', buffer: Buffer.from(PART) }); await W(600);
        const hw = await p.evaluate(() => ({ where: document.querySelector('.sheet .ing .ing-where .dd')?.textContent || '', name: document.querySelector('.sheet .ing .ing-where input')?.value, go: document.querySelector('.sheet .ing .ing-go .btn.p')?.textContent }));
        if (!hw.where.includes('이 기록 안의 새 표') || hw.name !== '지어낸 낭독 기록' || hw.go !== '4줄 추가') ibad('기록 안의 표로 만들기의 계획이 다릅니다 ' + JSON.stringify(hw));
        await p.evaluate(() => document.querySelector('.sheet .ing')?.scrollIntoView({ block: 'start' })); await shot('자료_기록안의표_미리보기');
        if (await sheetW('.sheet')) ibad('기록 창이 옆으로 넘칩니다 ' + await sheetW('.sheet'));
        await click('.sheet .ing .ing-go .btn.p'); await W(700);
        if (!/지어낸 낭독 기록을 표로 만들고 4줄을 추가했습니다/.test(await toastT())) ibad('기록 안의 표를 만든 알림이 다릅니다 ' + await toastT());
        const NB = await p.evaluate(() => { const s = [...document.querySelectorAll('.sheet .rtb')].find(e => e.querySelector('.rtb-t')?.textContent === '지어낸 낭독 기록'); return s ? '#' + CSS.escape(s.id) : null; });
        if (!NB) ibad('만든 표가 기록 창에 없습니다');
        else {
          const rows = await p.evaluate(NB => [...document.querySelectorAll(NB + ' .tbx .tr[data-id] .c.ti')].map(e => e.textContent), NB); if (rows.length !== 4 || !rows.includes('지어낸 시 둘')) ibad('만든 표의 줄이 다릅니다 ' + rows.join());
          await p.evaluate(NB => document.querySelector(NB)?.scrollIntoView({ block: 'center' }), NB); await shot('자료_기록안의표');
          await p.evaluate(NB => document.querySelector(NB + ' .kmore')?.click(), NB); await W(300); if (!(await texts('.pop .cm-i')).includes('자료로 줄 추가')) ibad('표의 더보기에 자료로 줄 추가가 없습니다'); await p.keyboard.press('Escape'); await W(200);
          await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press(narrow ? 'Control+z' : 'Meta+z'); await W(600);
          if (await p.evaluate(() => [...document.querySelectorAll('.sheet .rtb-t')].some(e => e.textContent === '지어낸 낭독 기록'))) ibad('실행 취소해도 만든 표가 기록 창에 남아 있습니다');
        }
        // 종류 화면의 더보기에 자료로 줄 추가
        await nav('k/book'); await view('표'); await W(300); await p.evaluate(() => document.querySelector('.bar .kmore')?.click()); await W(300);
        if (!(await texts('.pop .cm-i')).includes('자료로 줄 추가')) ibad('종류 화면의 더보기에 자료로 줄 추가가 없습니다');
        else { await click('.pop .cm-i', '자료로 줄 추가'); await W(300); if (!(await has('.body .ing .ing-drop'))) ibad('자료로 줄 추가 창이 열리지 않습니다'); }
      }
      await nav('settings');
    }
    // 다시 열어도 샘플이 두 번 들어가지 않는지
    const c1 = await p.evaluate(() => document.querySelector('.head .sub')?.textContent); await p.reload(); await p.waitForSelector('.app'); await p.waitForTimeout(700);
    const c2 = await p.evaluate(() => document.querySelector('.head .sub')?.textContent); if (c1 !== c2) errs.push(`${name}: 다시 열면 건수가 달라집니다 ${c1} / ${c2}`);
    open.push({ p, name, ctx });
  }));
  // 둘러보기: 모든 화면을 폭과 밝기마다 한 번씩 찍는다(시험/둘러보기.cjs). 열어서 찍기만 하므로 네 창씩 함께 돌린다
  for (let i = 0; i < open.length; i += 4) await Promise.all(open.slice(i, i + 4).map(async o => { if (TOUR) { await o.p.waitForTimeout(4700); errs.push(...await tour(o.p, o.name, OUT)); } await o.ctx.close(); }));
  await b.close(); srv.close();
  console.log(errs.length ? '문제:\n' + errs.join('\n') : '샘플 판 통과: 오류와 가로 넘침 없음' + (TOUR ? ' (둘러보기 포함)' : ''));
  process.exit(errs.length ? 1 : 0);
})();
