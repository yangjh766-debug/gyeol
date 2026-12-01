// 실제 앱을 브라우저로 열어 주요 흐름을 눌러 보는 검사
const { chromium } = require('playwright-core');
const URL = process.env.JACHWI_URL || 'http://127.0.0.1:8799/', OUT = __dirname + '/화면캡처/';
require('fs').mkdirSync(OUT, { recursive: true });
(async () => {
  const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
  const errs = [], log = [];
  for (const [name, w, h, scheme] of [['넓은_밝은', 1440, 900, 'light'], ['좁은_어두운', 390, 844, 'dark']]) {
    const narrow = name.startsWith('좁은');
    const ctx = await b.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, deviceScaleFactor: narrow ? 2 : 1, hasTouch: narrow, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
    const p = await ctx.newPage();
    p.on('console', m => { if (m.type() === 'error' && !/api\/(ping|sync)/.test(m.text()) && !/Failed to load resource/.test(m.text())) errs.push(name + ': ' + m.text()); });
    p.on('pageerror', e => errs.push(name + ' 오류: ' + e.message));
    await p.goto(URL); await p.waitForSelector('.app', { timeout: 15000 });
    const W = (ms = 450) => p.waitForTimeout(ms);
    const shot = async n => { await W(); await p.screenshot({ path: `${OUT}${name}_${n}.png` });
      const ov = await p.evaluate(() => { const d = document.documentElement, m = document.querySelector('#main'); return [d.scrollWidth - d.clientWidth, m.scrollWidth - m.clientWidth]; });
      if (ov[0] > 0 || ov[1] > 0) errs.push(`${name}_${n}: 가로 넘침 ${ov}`); };
    const nav = async r => { await p.evaluate(r => { location.hash = r; }, r); await W(); };
    const clickText = async (sel, text) => { const ok = await p.evaluate(([sel, text]) => { const el = [...document.querySelectorAll(sel)].find(e => (sel.includes('.seg') ? e.textContent.trim() === text : e.textContent.trim().includes(text)) && e.getClientRects().length); if (!el) return false; el.click(); return true; }, [sel, text]); if (!ok) errs.push(`${name}: 못 찾음 ${sel} "${text}"`); await W(); };
    // 처음 열 때 고르기: 기록이 없는 첫 기기에서만 뜬다. 요리를 더 골라 시작하면 고른 것만 메뉴에 보이고, 설정에서 다시 열어 전부 켤 수 있다.
    // 둘째 기기(좁은 화면)는 서버에서 기록을 받아 오므로 묻지 않아야 한다
    const wbad = m => errs.push(`${name} 처음 고르기: ${m}`), navNames = () => p.evaluate(() => [...document.querySelectorAll('.nav button')].map(e => e.textContent.replace(/\d+$/, '').trim()));
    if (!narrow) {
      await p.waitForSelector('.wel', { timeout: 10000 }).catch(() => wbad('기록이 없는데 뜨지 않습니다'));
      if (await p.$('.wel')) {
        const on = await p.evaluate(() => [...document.querySelectorAll('.wopt[aria-pressed="true"] b')].map(e => e.textContent).join()); if (on !== '일기와 사진추천,할 일추천,메모추천') wbad('기본으로 권하는 묶음이 다릅니다 ' + on);
        await clickText('.wopt', '요리'); await shot('00처음_고르기'); await clickText('.wel .btn', '시작하기'); await W(500);
        let nv = await navNames(); if (!['일기', '할 일', '메모', '재료', '장보기'].every(x => nv.includes(x)) || ['영화', '가계부', '집안일', '운동', '여행', '하루 한 문제', '회의록', '클로드 요청'].some(x => nv.includes(x))) wbad('고른 것만 메뉴에 보여야 합니다 ' + nv.join());
        const cards = await p.evaluate(() => [...document.querySelectorAll('.draft')].map(e => e.dataset.card).join()); if (/chore|quiz/.test(cards) || !/todo/.test(cards) || !/diary/.test(cards)) wbad('꺼 둔 묶음의 카드가 오늘 화면에 보입니다 ' + cards);
        await shot('01빈_오늘');
        await p.reload(); await p.waitForSelector('.app'); await W(1500); if (await p.$('.wel')) wbad('고른 뒤에 다시 묻습니다');
        await nav('settings'); await clickText('.set .btn', '기록할 항목 다시 선택'); const again = await p.evaluate(() => [...document.querySelectorAll('.wopt[aria-pressed="true"] b')].map(e => e.textContent).join()); if (again !== '일기와 사진,할 일,메모,요리') wbad('다시 열었을 때 켜 둔 묶음이 다릅니다 ' + again);
        await p.keyboard.press('Escape'); await W(); nv = await navNames(); if (nv.includes('집안일')) wbad('설정에서 연 창을 닫았는데 메뉴가 바뀌었습니다');
        await clickText('.set .btn', '기록할 항목 다시 선택'); await clickText('.wel .btn', '전부 보기'); nv = await navNames(); if (!['집안일', '운동', '여행', '하루 한 문제', '회의록'].every(x => nv.includes(x))) wbad('전부 보기를 눌러도 메뉴에 다 보이지 않습니다 ' + nv.join());
        await nav('today');
      }
    } else { await W(1500); if (await p.$('.wel')) { wbad('기록이 있는데 묻습니다'); await p.keyboard.press('Escape'); await W(); } await shot('01빈_오늘'); }
    await nav('settings'); await shot('02설정_화면'); await clickText('.seg button', '자료'); await clickText('button', '샘플 추가'); await W(800); await shot('02설정');
    await nav('today'); await shot('03오늘');
    await nav('works'); await shot('04작품_벽');
    await clickText('.seg button', '표'); await shot('05작품_표');
    await clickText('.seg button', '칸반'); await shot('06작품_칸반');
    await nav('k/diary'); await shot('07일기');
    await clickText('.seg button', '캘린더'); await shot('08일기_달력');
    await nav('k/todo'); await shot('09할일_사분면');
    await nav('k/chore'); await shot('10집안일');
    await clickText('.ccard .ck', ''); await shot('11집안일_마침뒤');
    await clickText('.seg button', '캘린더'); await shot('12집안일_달력');
    await nav('k/money'); await shot('13가계부');
    await p.fill('.ladd input[aria-label="내용"]', '저녁 치킨'); await p.fill('.ladd input[aria-label="금액"]', '23000'); await p.keyboard.press('Enter'); await shot('14가계부_추가');
    await clickText('.seg button', '표'); await shot('15가계부_표');
    await nav('k/note'); await shot('16메모');
    await clickText('.ncard', '기록이 꾸준'); await shot('17메모_열기');
    await p.keyboard.press('Escape'); await W();
    // 빠른 입력
    await p.keyboard.press(narrow ? 'Control+k' : 'Meta+k'); await W();
    await p.fill('#cap-in', '오펜하이머 봤다 별 넷 반'); await shot('18빠른입력');
    await p.keyboard.press('Enter'); await shot('19영화_저장뒤');
    await p.keyboard.press(narrow ? 'Control+k' : 'Meta+k'); await W(); await p.fill('#cap-in', '커피 4500원'); await p.keyboard.press('Enter'); await W();
    // 표에서 칸 고치기와 새 종류
    await nav('k/movie'); await clickText('.seg button', '표'); await clickText('.tr .ce.text', '드니 빌뇌브'); await p.keyboard.type(' 감독'); await p.keyboard.press('Enter'); await shot('20영화_표');
    await nav('menu'); await shot('21모음');
    await clickText('.mrow', '새 종류 만들기'); await p.fill('.kin', '전시 기록 만들어 줘, 장소와 동행과 별점 넣어서'); await shot('22새종류'); await p.keyboard.press('Enter'); await W(700);
    // 기록이 없는 종류에는 안내와 버튼 하나가 보이고, 누르면 첫 기록이 열려 제목부터 적는다(둘째 기기에서는 이미 기록이 있어 표의 새 기록을 쓴다)
    if (await p.$('.empty .btn')) { await shot('23전시_빈'); await clickText('.empty .btn', '새 기록'); if (!(await p.evaluate(() => document.activeElement?.classList.contains('stitle')))) errs.push(name + ': 새 기록의 제목 칸에 초점이 가지 않습니다'); await p.keyboard.type('새로 본 전시'); await p.keyboard.press('Enter'); await W(); await p.keyboard.press('Escape'); await W(); }
    else { await clickText('.radd', '새 기록'); await p.keyboard.type('새로 본 전시'); await p.keyboard.press('Enter'); }
    await shot('23전시_표');
    // 직접 만든 선택 상자와 날짜 고르기: 키보드로 열고 화살표로 옮기고, Esc로 닫으면 값이 그대로다
    await nav('k/movie'); await clickText('.seg button', '표');
    await p.focus('.tr[data-id] .dd.sel'); await p.keyboard.press('Enter'); await W(300);
    if (!(await p.evaluate(() => document.activeElement?.getAttribute('role') === 'listbox'))) errs.push(name + ': 선택 상자가 열려 초점을 받지 않습니다');
    await p.keyboard.press('ArrowDown'); await shot('24선택상자'); await p.keyboard.press('Escape'); await W(300);
    if (await p.$('.pop')) errs.push(name + ': Esc로 선택 상자가 닫히지 않습니다');
    await p.click('.tr[data-id] .dd.date'); await W(300);
    if (!(await p.$('.pop.dp .dp-d[tabindex="0"]'))) errs.push(name + ': 날짜 고르기가 열리지 않습니다');
    await p.keyboard.press('ArrowLeft'); await shot('25날짜고르기'); await p.keyboard.press('Escape'); await W(300);
    if (await p.$('.pop')) errs.push(name + ': Esc로 날짜 고르기가 닫히지 않습니다');
    // 요리: 재료를 다 씀으로 바꾸고, 장보기에 넣고 체크해 재료로 옮기고, 오늘 저녁을 요리 완료로 마친다
    const bad = m => errs.push(`${name} 요리: ${m}`), count = sel => p.evaluate(sel => document.querySelectorAll(sel).length, sel);
    await nav('k/food'); await shot('26재료');
    // 기기 두 대가 같은 서버를 쓰므로 기록을 바꾸는 확인은 첫 기기(넓은 화면)에서만 하고, 좁은 화면에서는 모습만 찍는다
    if (narrow) { await clickText('.bar .tool', '사진으로 등록'); await shot('27재료_사진등록'); await nav('k/shop'); await shot('29장보기'); await nav('today'); await shot('30오늘_저녁'); } else {
    const f0 = await count('.fcard'); if (f0 < 10) bad('샘플 재료가 보이지 않습니다 ' + f0);
    if ((await p.evaluate(() => document.querySelector('.fcard .exp')?.textContent)) !== '1일 지남추정') bad('유통기한이 지난 재료가 맨 앞에 오지 않습니다');
    await clickText('.bar .tool', '재료 추가'); await p.fill('.form input[aria-label="재료 이름"]', '새우 200g'); await p.keyboard.press('Enter'); await W();
    if ((await count('.fcard')) !== f0 + 1) bad('재료가 추가되지 않습니다');
    await clickText('.bar .tool', '사진으로 등록'); await shot('27재료_사진등록'); if (!(await p.$('.pphoto .btn.p'))) bad('사진으로 등록 칸이 없습니다');
    await clickText('.seg button', '캘린더'); await shot('28재료_캘린더'); await clickText('.seg button', '유통기한순');
    await nav('k/shop'); await p.fill('.shop input[aria-label="살 것"]', '양배추 1통, 바지락'); await p.keyboard.press('Enter'); await W();
    const s0 = await count('.srow:not(.on)'); if (s0 !== 5) bad('장보기에 새 항목만 들어가야 합니다(바지락은 이미 있음) ' + s0);
    await p.click('.srow:not(.on) .ck'); await W(700); await shot('29장보기');
    if (!(await p.$('.sbar'))) bad('체크한 뒤 재료에 추가할지 묻지 않습니다');
    await clickText('.sbar .btn', '재료에 추가'); await W();
    if ((await count('.srow.on')) !== 0 || (await count('.srow')) !== 4) bad('재료로 옮긴 항목이 장보기에 남아 있습니다');
    await nav('today'); await shot('30오늘_저녁');
    if (!/두부 애호박 된장찌개/.test(await p.evaluate(() => document.querySelector('.draft.dn')?.textContent || ''))) bad('오늘 저녁 카드가 없습니다');
    await clickText('.draft.dn .btn', '요리 완료'); await shot('31요리완료');
    const uses = await p.evaluate(() => [...document.querySelectorAll('.fin .trow b')].map(e => e.textContent)); if (!['두부', '애호박', '된장'].every(x => uses.includes(x))) bad('쓴 재료가 잡히지 않습니다 ' + uses.join(','));
    await p.click('.fin .rate button:nth-child(4)'); await clickText('.fin .btn.p', '완료'); await W();
    const cooked = await p.evaluate(async () => { const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }); const all = await new Promise(res => { const q = db.transaction('recs').objectStore('recs').getAll(); q.onsuccess = () => res(q.result); });
      const live = all.filter(r => !r.deleted), d = live.find(r => r.kind === 'dinner' && r.props.state === '완료' && r.props.rating === 4), rc = live.find(r => r.kind === 'recipe' && r.title === '두부 애호박 된장찌개'), tofu = live.find(r => r.kind === 'food' && r.title === '두부'), zu = live.find(r => r.kind === 'food' && r.title === '애호박');
      return { dinner: !!d, times: (rc?.props.cooked || []).length, rating: rc?.props.rating, tofu: tofu?.props.qty, zu: zu?.props.qty, shopLeft: live.filter(r => r.kind === 'shop' && /오늘 저녁/.test(r.props.src || '')).length }; });
    if (!cooked.dinner || cooked.times !== 4 || cooked.rating !== 4 || cooked.tofu !== 0.5 || cooked.zu !== 0.5 || cooked.shopLeft !== 0) bad('요리 완료가 재료와 레시피에 반영되지 않았습니다 ' + JSON.stringify(cooked));
    }
    // 다른 종류로 옮기기: 메모를 스크랩으로 옮기면 날짜와 태그를 가져가고, 실행 취소로 돌아온다
    if (!narrow) {
      const mbad = m => errs.push(`${name} 옮기기: ${m}`), kindOf = title => p.evaluate(async title => { const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }); const all = await new Promise(res => { const q = db.transaction('recs').objectStore('recs').getAll(); q.onsuccess = () => res(q.result); }); const r = all.find(x => !x.deleted && x.title === title); return r ? { kind: r.kind, tags: (r.props.tags || []).join(), date: r.props.date, src: r.props.src ?? null } : null; }, title);
      await nav('k/note'); await clickText('.ncard', '한강 소설을 읽는 순서'); const before = await kindOf('한강 소설을 읽는 순서');
      await p.evaluate(() => [...document.querySelectorAll('.sheet .dd.mv')].find(e => e.textContent.includes('다른 종류로 옮기기'))?.click()); await W(300); await shot('40옮기기'); await clickText('.pop .opt', '스크랩'); await W(600); // 메모에는 다른 메모에 합치기 선택 상자도 있어 글로 찾는다
      const after = await kindOf('한강 소설을 읽는 순서'), label = await p.evaluate(() => document.querySelector('.sheet .kind')?.textContent || '');
      if (!after || after.kind !== 'clip' || after.tags !== before.tags || after.date !== before.date || !label.startsWith('스크랩')) mbad('스크랩으로 옮겨지지 않았거나 날짜와 태그를 가져가지 못했습니다 ' + JSON.stringify([before, after, label]));
      if (!/메모에서 스크랩으로 옮겼습니다/.test(await p.evaluate(() => document.querySelector('.toast')?.textContent || ''))) mbad('옮긴 뒤 알림이 보이지 않습니다');
      await clickText('.toast button', '실행 취소'); await W(500); const back = await kindOf('한강 소설을 읽는 순서'); if (!back || back.kind !== 'note' || back.tags !== before.tags) mbad('실행 취소로 돌아오지 않습니다 ' + JSON.stringify(back));
      await p.keyboard.press('Escape'); await W();
    }
    // 제텔카스텐, 수신함, 오늘의 핵심 3가지. 기록을 바꾸는 확인은 첫 기기(넓은 화면)에서만 하고, 좁은 화면에서는 모습만 찍는다
    { const all = () => p.evaluate(async () => { const db = await new Promise(res => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); }); const l = await new Promise(res => { const q = db.transaction('recs').objectStore('recs').getAll(); q.onsuccess = () => res(q.result); }); return l.filter(r => !r.deleted).map(r => ({ id: r.id, kind: r.kind, title: r.title, body: r.body, props: r.props })); });
      const one = async (title, kind) => (await all()).find(r => r.title === title && (!kind || r.kind === kind)), toast = () => p.evaluate(() => document.querySelector('.toast')?.textContent || ''), esc = async () => { await p.keyboard.press('Escape'); await W(350); };
      const zbad = m => errs.push(`${name} 제텔카스텐: ${m}`), ibad = m => errs.push(`${name} 수신함: ${m}`), fbad = m => errs.push(`${name} 핵심 3가지: ${m}`);
      if (narrow) {
        await nav('today'); await shot('50오늘_새카드'); await nav('k/note'); await shot('51메모'); await clickText('.head .seg button', '연결 지도'); await W(600); await p.evaluate(() => document.querySelector('.zmap')?.scrollIntoView({ block: 'center' })); await shot('52연결지도');
        if ((await count('.zc')) < 10) zbad('좁은 화면의 연결 지도에 점이 보이지 않습니다'); await clickText('.head .seg button', '리스트'); await nav('k/inbox'); await shot('53수신함'); await nav('k/focus'); await shot('54핵심_캘린더');
      } else {
      // 메모 화면: 제텔카스텐 안내와 단계별 보기
      await nav('k/note'); if ((await p.evaluate(() => document.querySelector('.head .mth')?.textContent || '')) !== '제텔카스텐' || !/떠오른 생각은 임시 메모로/.test(await p.evaluate(() => document.querySelector('.zk')?.textContent || ''))) zbad('메모 화면에 제텔카스텐 안내가 없습니다');
      const chips = await p.evaluate(() => [...document.querySelectorAll('.lz .chip')].map(e => e.textContent).join()); if (chips !== '전체,임시 메모4,문헌 메모3,영구 메모9,구조 메모1') zbad('단계별 보기가 다릅니다 ' + chips);
      await clickText('.lz .chip', '임시 메모'); if ((await count('.ncard')) !== 4) zbad('임시 메모만 모아 보이지 않습니다'); await clickText('.lz .chip', '전체');
      await clickText('.head .seg button', '칸반'); const cols = await p.evaluate(() => [...document.querySelectorAll('.kcol h3')].map(e => e.textContent).join()); if (cols !== '임시4,문헌3,영구9,구조1') zbad('칸반이 단계로 나뉘지 않습니다 ' + cols); await shot('51메모_칸반'); await clickText('.head .seg button', '리스트');
      // 임시 메모를 열면 정리 띠와 연결 안 된 언급이 보이고, 한 번 눌러 연결한다
      await clickText('.ncard b', '태그는 세 개까지만?'); await W(400); if (!(await p.$('.sheet .zband'))) zbad('임시 메모에 정리 띠가 없습니다');
      const ment = await p.evaluate(() => [...document.querySelectorAll('.sheet .mnt b')].map(e => e.textContent).join()); if (ment !== '기록이 꾸준해지려면') zbad('연결 안 된 언급을 찾지 못했습니다 ' + ment);
      await p.evaluate(() => document.querySelector('.sheet .ment')?.scrollIntoView({ block: 'center' })); await shot('52연결안된언급'); await clickText('.sheet .mnt .btn', '연결'); await W(400);
      let r = await one('태그는 세 개까지만?'); if (!r.body.includes('[[기록이 꾸준해지려면]] 태그도')) zbad('언급이 연결로 바뀌지 않았습니다 ' + r.body);
      if ((await p.evaluate(() => document.querySelector('.sheet textarea.sbody')?.value || '')) !== r.body) zbad('본문 입력 칸이 바뀐 글을 따라가지 않습니다'); if (await p.$('.sheet .ment')) zbad('연결한 뒤에도 언급이 남아 있습니다');
      if (!(await p.$('.sheet .zmini .zn[role="button"]'))) zbad('기록 창에 작은 연결 지도가 없습니다'); await p.evaluate(() => document.querySelector('.sheet .zmini')?.scrollIntoView({ block: 'center' })); await shot('53작은지도');
      await p.evaluate(() => { document.querySelector('.sheet').scrollTop = 0; }); await clickText('.sheet .zband .btn', '영구 메모로 바꾸기'); r = await one('태그는 세 개까지만?'); if (r.props.stage !== '영구') zbad('영구 메모로 바뀌지 않았습니다'); await esc();
      // 정리할 메모: 임시 메모를 다른 메모에 합친다(실행 취소 한 번으로 돌아온다)
      await nav('today'); if (!(await p.$('.draft[data-card="tidy"]'))) zbad('오늘 화면에 정리할 메모 카드가 없습니다'); await clickText('.draft[data-card="tidy"] .btn', '정리 시작'); await W(400);
      const first = await p.evaluate(() => document.querySelector('.sheet .stitle')?.value); if (first !== '서점에서 찾아볼 책') zbad('가장 오래된 임시 메모부터 열리지 않습니다 ' + first); await shot('54정리');
      await p.click('.sheet .zband .dd.mv'); await W(300); await clickText('.pop .opt', '한강 소설을 읽는 순서'); await W(500);
      r = await one('한강 소설을 읽는 순서'); if (!r.body.includes('## 서점에서 찾아볼 책\n클레어 키건') || (await one('서점에서 찾아볼 책'))) zbad('메모가 합쳐지지 않았습니다'); if (!/독서/.test((r.props.tags || []).join())) zbad('합친 메모의 태그가 사라졌습니다');
      if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) === '서점에서 찾아볼 책') zbad('합친 뒤 다음 메모로 넘어가지 않습니다');
      await clickText('.toast button', '실행 취소'); await W(500); if (!(await one('서점에서 찾아볼 책')) || (await one('한강 소설을 읽는 순서')).body.includes('서점에서')) zbad('합치기가 실행 취소로 돌아오지 않습니다'); await esc();
      // 제목을 바꾸면 그 제목을 가리키던 연결도 함께 바뀐다
      await nav('k/note'); await clickText('.ncard b', '유리 질감은 탐색 층에만'); await W(400); await p.fill('.sheet .stitle', '유리 질감은 탐색 층에만 쓴다'); await p.keyboard.press('Enter'); await W(500);
      if (!/연결도 함께 바꿨습니다/.test(await toast())) zbad('연결을 함께 바꿨다는 알림이 없습니다 ' + await toast());
      r = await one('기록이 꾸준해지려면'); if (!r.body.includes('[[유리 질감은 탐색 층에만 쓴다]]')) zbad('가리키던 기록의 연결이 바뀌지 않았습니다');
      await clickText('.toast button', '실행 취소'); await W(500); r = await one('기록이 꾸준해지려면'); if (!r.body.includes('[[유리 질감은 탐색 층에만]]') || !(await one('유리 질감은 탐색 층에만'))) zbad('제목 바꾸기가 실행 취소로 돌아오지 않습니다'); await esc();
      // 연결 지도: 점을 누르면 기록이 열리고, 태그를 고르면 구조 메모를 만들 수 있다
      await nav('k/note'); await clickText('.head .seg button', '연결 지도'); await W(700); const dots = await count('.zc'), lines = await count('.zes .ze'); if (dots < 20 || lines < 15) zbad(`연결 지도에 점과 선이 모자랍니다 ${dots}, ${lines}`);
      await p.evaluate(() => document.querySelector('.zmap').scrollIntoView({ block: 'center' })); await W(300); await shot('55연결지도');
      const at = await p.evaluate(() => { const c = [...document.querySelectorAll('.zc')].find(e => e.querySelector('title')?.textContent === '스토너'); if (!c) return null; const b = c.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2]; });
      if (!at) zbad('지도에 책(스토너)이 보이지 않습니다'); else { await p.mouse.click(at[0], at[1]); await W(400); if (!/스토너/.test(await p.evaluate(() => document.querySelector('.zfoc')?.textContent || ''))) zbad('점을 눌러도 이어진 점만 남지 않습니다'); await p.mouse.click(at[0], at[1]); await W(500); if ((await p.evaluate(() => document.querySelector('.sheet .stitle')?.value)) !== '스토너') zbad('점을 한 번 더 눌러도 기록이 열리지 않습니다'); }
      // 책에서 문헌 메모 만들기
      if (await p.$('.sheet')) { await clickText('.sheet .btns .btn', '이 기록으로 메모 만들기'); await W(500); r = await one('스토너 메모'); if (!r || r.props.stage !== '문헌' || !r.body.startsWith('출처: [[스토너]] (존 윌리엄스)')) zbad('문헌 메모가 만들어지지 않았습니다 ' + JSON.stringify(r)); await shot('56문헌메모'); await esc(); }
      await clickText('.zleg .chip', '독서'); await clickText('.zleg .btn', '이 태그로 구조 메모 만들기'); await W(500); r = await one('독서 구조 메모'); if (!r || r.props.stage !== '구조' || !r.body.includes('- [[한강 소설을 읽는 순서]]')) zbad('구조 메모가 만들어지지 않았습니다 ' + JSON.stringify(r)); await esc();
      await nav('tags'); await clickText('.chipg .chip', '습관'); if (!(await p.evaluate(() => [...document.querySelectorAll('.bar .btn')].some(e => e.textContent.includes('이 태그로 구조 메모 만들기'))))) zbad('태그 화면에 구조 메모 만들기 버튼이 없습니다'); await clickText('.chipg[data-on] .chip', '습관');
      await nav('k/note'); await clickText('.head .seg button', '리스트');
      // 수신함: 종류를 알 수 없는 글은 수신함으로, 일기처럼 보이는 글은 일기로 들어간다
      const cap = async t => { await p.keyboard.press('Meta+k'); await W(300); await p.fill('#cap-in', t); await W(200); const k = await p.evaluate(() => document.querySelector('.cap .pv .kind')?.textContent.trim()); await p.keyboard.press('Enter'); await W(500); return k; };
      if ((await cap('엄마 생신 케이크 주문')) !== '수신함') ibad('종류를 알 수 없는 글이 수신함으로 가지 않습니다'); if (decodeURIComponent(await p.evaluate(() => location.hash)) !== '#k/inbox') ibad('넣은 뒤 수신함이 열리지 않습니다');
      if ((await cap('오늘은 일찍 퇴근해서 한강을 걸었다')) !== '일기') ibad('일기처럼 보이는 글이 일기로 가지 않습니다');
      await nav('today'); const n0 = await p.evaluate(() => document.querySelector('.draft[data-card="recv"] .cn')?.textContent); if (n0 !== '4') ibad('오늘 화면의 수신함 카드 건수가 다릅니다 ' + n0); await p.evaluate(() => document.querySelector('.draft[data-card="recv"]').scrollIntoView({ block: 'center' })); await shot('57수신함_카드');
      await nav('k/inbox'); await shot('58수신함'); await p.click('.tray-i:has(b:text-is("엄마 생신 케이크 주문")) .tray-a .tool:text-is("할 일로")'); await W(500);
      r = await one('엄마 생신 케이크 주문'); if (!r || r.kind !== 'todo' || r.props.status !== '할 일' || r.props.date != null) ibad('할 일로 보내지지 않았습니다 ' + JSON.stringify(r)); if (!/할 일로 옮겼습니다/.test(await toast())) ibad('보낸 뒤 알림이 없습니다');
      await clickText('.toast button', '실행 취소'); await W(500); r = await one('엄마 생신 케이크 주문'); if (!r || r.kind !== 'inbox') ibad('보내기가 실행 취소로 돌아오지 않습니다');
      await p.click('.tray-i:has(b:text-is("엄마 생신 케이크 주문")) .tray-a .tool:text-is("메모로")'); await W(500); r = await one('엄마 생신 케이크 주문'); if (!r || r.kind !== 'note' || r.props.stage !== '임시') ibad('메모로 보내지지 않았습니다');
      await p.click('.tray-i:has(b:text-is("겨울 코트 드라이 맡길 곳")) .tool.del'); await W(400); if (await one('겨울 코트 드라이 맡길 곳')) ibad('수신함에서 삭제되지 않습니다'); if ((await count('.tray-i')) !== 2) ibad('수신함에 남은 건수가 다릅니다');
      // 인사이트: 핵심 3가지와 제텔카스텐의 발견이 나오고, 숫자를 누르면 그 기록이 열린다
      await nav('insights'); const areas = await p.evaluate(() => [...document.querySelectorAll('.in .in-a')].map(e => e.textContent)); if (!areas.includes('핵심 3가지') || !areas.includes('제텔카스텐')) fbad('인사이트에 새 발견이 없습니다 ' + areas.join());
      const txt = await p.evaluate(() => [...document.querySelectorAll('.in')].filter(e => e.querySelector('.in-a').textContent === '핵심 3가지').map(e => e.textContent).join(' ')); if (!/업무 태그가 붙은 일은 예상보다 평균 \d+% 오래 걸립니다/.test(txt) || !/다음에는 1시간 30분 대신 2시간을 잡으세요/.test(txt)) fbad('예상 대비 실제 시간의 제안이 다릅니다 ' + txt.slice(0, 300));
      await p.evaluate(() => { const e = [...document.querySelectorAll('.in')].find(x => x.querySelector('.in-a').textContent === '핵심 3가지'); e.scrollIntoView({ block: 'center' }); }); await shot('63인사이트_핵심');
      await p.evaluate(() => { const e = [...document.querySelectorAll('.in')].find(x => x.querySelector('.in-a').textContent === '제텔카스텐'); e.scrollIntoView({ block: 'center' }); e.querySelector('.lbar.dk').click(); }); await W(450);
      if (!/연결되지 않은 영구 메모/.test(await p.evaluate(() => document.querySelector('.drill .dr-h')?.textContent || '')) || !(await count('.drill .dr-row'))) zbad('고아 메모의 목록이 열리지 않습니다'); await shot('64인사이트_고아메모'); await esc();
      // 오늘의 핵심 3가지: 후보에서 추가하고, 시간을 재고, 완료하고, 하루를 마무리한다
      await nav('today'); const fx = () => p.evaluate(() => [...document.querySelectorAll('.draft[data-card="focus"] .fx')].map(e => ({ t: e.querySelector('.o b').textContent, done: e.hasAttribute('data-done'), run: e.hasAttribute('data-run') })));
      let f = await fx(); if (f.length !== 2 || !f.some(x => x.t === '기록 앱 한글 입력 점검' && x.done)) fbad('오늘의 핵심이 보이지 않습니다 ' + JSON.stringify(f));
      const cand = await p.evaluate(() => [...document.querySelectorAll('.draft[data-card="focus"] .fx-c .trow b')].map(e => e.textContent).join()); if (!cand.startsWith('화면 눌러 보고 느낌 전하기')) fbad('즉시 실행 칸의 일이 먼저 후보로 뜨지 않습니다 ' + cand);
      await clickText('.draft[data-card="focus"] .fx-c .trow .btn', '추가'); f = await fx(); if (f.length !== 3 || (await p.$('.draft[data-card="focus"] .fx-c'))) fbad('세 개를 고른 뒤에도 후보가 보입니다');
      if (!/배정 3시간/.test(await p.evaluate(() => document.querySelector('.fx-b')?.textContent || '')) || !/근무 8시간 중 여유 5시간/.test(await p.evaluate(() => document.querySelector('.fx-b')?.textContent || ''))) fbad('배정한 시간과 여유 시간이 다릅니다 ' + await p.evaluate(() => document.querySelector('.fx-b')?.textContent));
      // 설정의 하루 근무 시간이 여유 시간에 반영된다
      await nav('settings'); await clickText('.head .seg button', '자동화'); if (!(await p.evaluate(() => [...document.querySelectorAll('.set h2')].some(e => e.textContent === '오늘의 핵심 3가지 제안')))) fbad('자동화에 핵심 3가지 제안이 없습니다');
      await p.click('.dd[aria-label^="하루 근무 시간"]'); await W(300); await clickText('.pop .opt', '6시간'); await nav('today'); if (!/근무 6시간 중/.test(await p.evaluate(() => document.querySelector('.fx-b')?.textContent || ''))) fbad('하루 근무 시간이 카드에 반영되지 않습니다');
      await nav('settings'); await clickText('.head .seg button', '자동화'); await p.click('.dd[aria-label^="하루 근무 시간"]'); await W(300); await clickText('.pop .opt', '8시간'); await clickText('.head .seg button', '화면'); await nav('today');
      // 시간 재기: 한 번에 하나만 재고, 다른 화면에 다녀오거나 새로 고쳐도 이어진다
      await p.click('.fx:has(b:text-is("화면 눌러 보고 느낌 전하기")) .fx-t'); await W(300); await p.click('.fx:has(b:text-is("월말 보고 자료 초안")) .fx-t'); await W(1300);
      f = await fx(); if (f.filter(x => x.run).length !== 1 || !f.find(x => x.t === '월말 보고 자료 초안').run) fbad('한 번에 하나만 재야 합니다 ' + JSON.stringify(f)); await shot('59핵심_재는중');
      await nav('k/todo'); await nav('today'); await p.reload(); await p.waitForSelector('.app'); await W(900); f = await fx(); if (!f.find(x => x.t === '월말 보고 자료 초안')?.run) fbad('새로 고치면 재던 시간이 끊깁니다');
      await p.click('.fx:has(b:text-is("월말 보고 자료 초안")) .fx-t'); await W(400); r = await one('월말 보고 자료 초안', 'focus'); if (!(r.props.sec > 2400) || r.props.status !== '진행 중') fbad('정지해도 실제 시간이 쌓이지 않습니다 ' + JSON.stringify(r.props));
      // 완료를 누르면 고른 할 일도 완료가 된다
      await p.click('.fx:has(b:text-is("월말 보고 자료 초안")) .ck'); await W(500); r = await one('월말 보고 자료 초안', 'focus'); const td = await one('월말 보고 자료 초안', 'todo'); if (r.props.status !== '완료' || td.props.status !== '완료') fbad('완료가 할 일에 반영되지 않습니다 ' + JSON.stringify([r.props.status, td.props.status]));
      // 하루 마무리: 못 끝낸 일에 이유를 적고 내일로 넘긴다
      await clickText('.draft[data-card="focus"] .btn', '하루 마무리'); await p.fill('.fx-e .fx-w input', '회의가 길어짐'); await p.click('.fx-e .fx-nx .ck'); await W(450); await shot('60핵심_마무리'); await clickText('.fx-e .btn', '마무리 저장'); await W(500);
      const fl = (await all()).filter(x => x.kind === 'focus' && x.title === '화면 눌러 보고 느낌 전하기'), today = fl.find(x => x.props.status === '미완료'), next = fl.find(x => x.props.carried);
      if (!today || today.props.why !== '회의가 길어짐' || !next || next.props.date <= today.props.date || next.props.status !== '예정') fbad('하루 마무리가 기록되지 않았습니다 ' + JSON.stringify(fl.map(x => x.props)));
      await nav('k/focus'); await shot('61핵심_캘린더'); await clickText('.head .seg button', '표'); await shot('62핵심_표'); if ((await count('.tr[data-id]')) < 20) fbad('지난 계획이 표에 보이지 않습니다'); await clickText('.head .seg button', '캘린더'); await nav('today');
      } }
    await nav('k/recipe'); await shot('32레시피'); await clickText('.wcard', '달걀 볶음밥'); await W(500); await shot('33레시피_열기');
    if ((await count('.sheet .ilist li')) !== 6) bad('레시피의 재료 목록이 보이지 않습니다');
    await p.keyboard.press('Escape'); await W();
    // 설정: 바꾼 값이 화면에 바로 반영되는지
    const sbad = m => errs.push(`${name} 설정: ${m}`), root = k => p.evaluate(k => document.documentElement.dataset[k] || '', k);
    await nav('settings'); await clickText('.seg button', '화면');
    await clickText('.trow .seg button', narrow ? '밝게' : '어둡게'); if ((await root('theme')) !== (narrow ? 'light' : 'dark')) sbad('밝기가 바뀌지 않습니다');
    // 기본 모양은 깔끔이다(흰 바탕, 고딕 제목, 파랑)
    const look = () => p.evaluate(() => ({ look: document.documentElement.dataset.look || '', font: getComputedStyle(document.querySelector('.head h1')).fontFamily, accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase(), bg: getComputedStyle(document.body).backgroundImage }));
    let lk = await look(); if (lk.look !== 'clean' || /Newsreader|Hahmlet/.test(lk.font) || !/^#(2b7af5|3d87fa)$/.test(lk.accent) || lk.bg !== 'none') sbad('기본 모양이 깔끔이 아닙니다 ' + JSON.stringify(lk));
    const fz0 = await p.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.head h1')).fontSize));
    await clickText('.trow .seg button', '크게'); const fz = await p.evaluate(() => getComputedStyle(document.querySelector('.head h1')).fontSize); if ((await root('font')) !== 'l' || parseFloat(fz) < fz0 * 1.08) sbad('글자 크기가 바뀌지 않습니다 ' + fz0 + ' → ' + fz);
    await p.click('.swatch[data-a="jjok"]'); await W(200); const ac = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()); if (!ac || /c63f28|ff7d5c/i.test(ac)) sbad('강조색이 바뀌지 않습니다 ' + ac);
    await shot('34설정_화면_바꾼뒤');
    await clickText('.trow .seg button', '기기 설정'); await clickText('.trow .seg button', '보통'); await p.click('.swatch[data-a="blue"]'); await W(200);
    // 한지 모양을 고르면 예전 그대로(명조 제목, 인주색, 번짐 바탕) 보이고, 강조색도 한지의 기본색을 따른다. 깔끔으로 돌아오면 파랑이다
    await clickText('.trow .seg button', '한지'); await W(250); lk = await look();
    if (lk.look !== 'hanji' || !/Newsreader/.test(lk.font) || !/^#(c63f28|ff7d5c)$/.test(lk.accent) || !/radial-gradient/.test(lk.bg) || (await root('accent'))) sbad('한지 모양이 예전 값으로 보이지 않습니다 ' + JSON.stringify(lk));
    await shot('34설정_한지모양');
    await clickText('.trow .seg button', '깔끔'); await W(250); lk = await look(); if (lk.look !== 'clean' || !/^#(2b7af5|3d87fa)$/.test(lk.accent)) sbad('깔끔으로 돌아와도 파랑이 아닙니다 ' + JSON.stringify(lk));
    if (!narrow) { const sw = '.nrow:has(b:text-is("음악")) .sw'; await p.click(sw); await W(300); if (await p.evaluate(() => [...document.querySelectorAll('.nav button')].some(e => e.textContent.trim().startsWith('음악')))) sbad('숨긴 종류가 메뉴에 남아 있습니다');
      await p.click('.nrow:has(b:text-is("책")) [aria-label="책 위로"]'); await W(300); const order = await p.evaluate(() => [...document.querySelectorAll('.nav button')].map(e => e.textContent.replace(/\d+$/, '').trim()).filter(t => ['영화', '책'].includes(t)).join()); if (order !== '책,영화') sbad('메뉴 순서가 바뀌지 않습니다 ' + order);
      await p.click(sw); await p.click('.nrow:has(b:text-is("책")) [aria-label="책 아래로"]'); await W(200); }
    await clickText('.seg button', '기록'); await shot('35설정_기록'); await clickText('.trow .seg button', '월요일'); await nav('k/diary'); await clickText('.seg button', '캘린더');
    if ((await p.evaluate(() => document.querySelector('.cal .wd')?.textContent)) !== '월') sbad('한 주의 시작이 캘린더에 반영되지 않습니다'); await shot('36캘린더_월요일시작');
    await nav('settings'); await clickText('.trow .seg button', '일요일');
    await clickText('.seg button', '자동화'); await shot('37설정_자동화'); if ((await count('.set .sw')) < 5) sbad('자동화 항목이 모자랍니다');
    await clickText('.seg button', '가계부'); await p.fill('input[aria-label="월 예산(원)"]', '1500000'); await p.keyboard.press('Enter'); await W(); await shot('38설정_가계부');
    await nav('k/money'); await clickText('.seg button', '달마다'); if (!/1,500,000원 중/.test(await p.evaluate(() => document.querySelector('.lsum')?.textContent || ''))) sbad('월 예산이 가계부에 반영되지 않습니다');
    await nav('settings'); await clickText('.seg button', '자료'); await shot('39설정_자료'); await clickText('.seg button', '화면');
    log.push(name + ' 상태: ' + await p.evaluate(async () => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const all = await new Promise(res => { const q = db.transaction('recs').objectStore('recs').getAll(); q.onsuccess = () => res(q.result); });
      const by = {}; for (const r of all) if (!r.deleted) by[r.kind] = (by[r.kind] || 0) + 1;
      const m = all.find(r => r.title === '오펜하이머'), d = all.find(r => r.title === '듄: 파트 2'), c = all.find(r => r.title === '커피'), ex = all.find(r => r.title === '새로 본 전시');
      return JSON.stringify(by) + ' | 오펜하이머 ' + (m ? [m.props.rating, m.props.status, m.props.date].join('/') : '없음') + ' | 듄 ' + (d ? d.props.by : '없음') + ' | 커피 ' + (c ? [c.kind, c.props.amount, c.props.cat].join('/') : '없음') + ' | 전시 ' + (ex ? ex.kind : '없음');
    }));
    // 새로 고쳐도 남는지
    await p.reload(); await p.waitForSelector('.app'); await nav('k/movie'); await W();
    log.push(name + ' 새로 고침 뒤 영화 수: ' + await p.evaluate(() => document.querySelectorAll('.tr[data-id], .wcard').length));
    await ctx.close();
  }
  console.log(log.join('\n')); console.log(errs.length ? '문제:\n' + [...new Set(errs)].join('\n') : '콘솔 오류와 가로 넘침 없음');
  await b.close(); process.exitCode = errs.length ? 1 : 0;
})();
