// 샘플 판의 모든 화면을 차례로 열어 찍는다. 시험/샘플.cjs가 폭과 밝기마다 한 번씩 부른다(눈으로 훑어볼 그림을 남기는 일이라 기록은 바꾸지 않는다).
// 찍는 것: 오늘, 인사이트, 검색, 태그, 종류마다의 보기(표, 갤러리, 칸반, 매트릭스, 캘린더, 리스트, 사진 일기, 집안일, 가계부, 재료, 장보기), 업무 공간, 설정의 다섯 묶음, 더보기,
// 떠 있는 창(빠른 입력, 새 종류, 기록 창, 선택 상자, 날짜 고르기, 필터, 말로 만들기, 드릴다운, 다른 종류로 옮기기, 기록할 항목 선택), 빈 상태.
// 제텔카스텐(메모의 칸반과 연결 지도, 임시 메모와 영구 메모의 기록 창), 수신함, 핵심 3가지(오늘 화면의 카드와 하루 마무리, 지난 계획의 캘린더와 표).
// 돌려주는 것: 가로로 넘친 화면과 찾지 못한 버튼의 목록
module.exports = async function tour(p, name, OUT) {
  const errs = [], bad = m => errs.push(`${name} 둘러보기: ${m}`), W = (ms = 380) => p.waitForTimeout(ms);
  let n = 0;
  const shot = async label => { await W(280); await p.screenshot({ path: `${OUT}${name}_둘러보기_${String(++n).padStart(2, '0')}_${label}.png` });
    const ov = await p.evaluate(() => { const d = document.documentElement, m = document.querySelector('#main'), s = document.querySelector('.sheet'); return [d.scrollWidth - d.clientWidth, m.scrollWidth - m.clientWidth, s ? s.scrollWidth - s.clientWidth : 0]; }); if (ov.some(x => x > 0)) bad(`${label}: 가로 넘침 ${ov}`); };
  const esc = async () => { for (let i = 0; i < 3; i++) { if (!(await p.evaluate(() => !!document.querySelector('.sheet, .cap, .pop')))) break; await p.keyboard.press('Escape'); await W(260); } };
  const nav = async r => { await esc(); await p.evaluate(r => { location.hash = r; }, r); await W(520); };
  const click = async (sel, text, exact = false) => { const ok = await p.evaluate(([sel, text, exact]) => { const el = [...document.querySelectorAll(sel)].find(e => (text == null || (exact ? e.textContent.trim() === text : e.textContent.includes(text))) && e.getClientRects().length); if (!el) return false; el.click(); return true; }, [sel, text, exact]); if (!ok) bad(`못 찾음 ${sel} "${text ?? ''}"`); await W(); return ok; };
  const view = v => click('.head .seg button', v, true), top = () => p.evaluate(() => { document.getElementById('main').scrollTo(0, 0); }), down = () => p.evaluate(() => { const m = document.getElementById('main'); m.scrollTo(0, m.scrollHeight); });
  const side = await p.evaluate(() => !!document.querySelector('.side')?.getClientRects().length);
  // 종류 하나의 보기들을 차례로 찍고 첫 보기로 돌아온다
  const kind = async (route, label, views) => { await nav(route); if (!views) { await shot(label); return; } for (const v of views) { await view(v); await top(); await shot(`${label}_${v.replace(/\s/g, '')}`); } await view(views[0]); };
  const space = async s => { if (side) { await click('.space .seg button', s, true); } else { await nav('menu'); await click('.head .seg button', s, true); } await W(300); };

  await nav('today'); await shot('오늘'); await p.evaluate(() => { document.querySelector('.draft[data-card="recv"]')?.scrollIntoView({ block: 'center' }); }); await shot('오늘_수신함과_정리'); await down(); await shot('오늘_아래'); await top();
  if (await click('.draft[data-card="focus"] .btn', '하루 마무리')) { await p.evaluate(() => { document.querySelector('.fx-e')?.scrollIntoView({ block: 'center' }); }); await shot('오늘_하루마무리'); await click('.fx-e .btn', '취소', true); await top(); }
  await nav('insights'); await shot('인사이트'); await down(); await shot('인사이트_아래');
  await nav('search'); await shot('검색_처음'); await p.fill('#search-in', '어디에도 없는 말'); await W(); await shot('검색_없음'); await p.fill('#search-in', ''); await W(200);
  await nav('tags'); await shot('태그'); await click('.chipg .chip', null); await shot('태그_고름');
  await kind('k/diary', '일기', ['사진 일기', '캘린더', '표']);
  await kind('works', '작품', ['갤러리', '표', '칸반', '캘린더']);
  await kind('k/book', '책'); await kind('k/music', '음악');
  await kind('k/todo', '할일', ['매트릭스', '칸반', '표', '캘린더']);
  await kind('k/money', '가계부', ['달마다', '표', '캘린더']); await view('달마다'); await down(); await shot('가계부_달마다_아래');
  await kind('k/note', '메모', ['리스트', '칸반', '표', '연결 지도']); await view('연결 지도'); await W(500); await p.evaluate(() => { document.querySelector('.zmap')?.scrollIntoView({ block: 'center' }); }); await shot('메모_연결지도_가운데'); if (await click('.zleg .chip', null)) { await shot('메모_연결지도_태그'); await click('.zleg .chip[aria-pressed="true"]', null); } await view('리스트');
  await kind('k/inbox', '수신함', ['분류', '표']); await kind('k/focus', '핵심', ['캘린더', '표', '칸반']); await kind('k/clip', '스크랩'); await kind('k/meeting', '회의록');
  await kind('k/chore', '집안일', ['오늘 할 일', '표', '캘린더', '칸반']);
  await kind('k/workout', '운동', ['표', '캘린더', '리스트']); await kind('k/trip', '여행', ['갤러리', '표']);
  await kind('k/food', '재료', ['유통기한순', '캘린더', '표']); await kind('k/recipe', '레시피', ['갤러리', '표', '리스트']); await kind('k/dinner', '저녁메뉴', ['리스트', '캘린더']); await kind('k/shop', '장보기');
  await kind('k/quiz', '문제', ['리스트', '칸반']); await kind('k/artifact', '자료실'); await kind('k/ask', '클로드요청');
  // 업무 공간
  await space('업무'); await nav('today'); await shot('업무_오늘'); if (!side) { await nav('menu'); await shot('업무_더보기'); }
  await kind('k/wtask', '업무_업무', ['매트릭스', '칸반', '표']); await kind('k/wproject', '업무_프로젝트', ['칸반', '표']); await kind('k/worg', '업무_회사'); await kind('k/wdecision', '업무_결정');
  await space('개인');
  // 설정과 더보기
  await nav('settings'); for (const t of ['화면', '기록', '자동화', '가계부', '자료']) { await view(t); await top(); await shot(`설정_${t}`); if (t === '화면' || t === '자동화') { await down(); await shot(`설정_${t}_아래`); } } await view('화면');
  await nav('menu'); await shot('더보기'); await down(); await shot('더보기_아래');
  // 떠 있는 창: 빠른 입력, 새 종류와 빈 종류
  await nav('today'); await p.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k'); await W(); if (!(await p.$('#cap-in'))) { await click(side ? '.quick' : '.tab .add', null); } await shot('빠른입력'); await p.fill('#cap-in', '점심 국밥 9,000원'); await W(250); await shot('빠른입력_입력'); await esc();
  if (side) await click('.nav button', '새 종류', true); else { await nav('menu'); await click('.mrow', '새 종류 만들기'); }
  await shot('새종류'); await p.fill('.sheet .kin', '전시 기록 만들어 줘, 장소와 동행과 별점 넣어서'); await W(250); await shot('새종류_입력'); await p.press('.sheet .kin', 'Enter'); await W(700);
  if ((await p.evaluate(() => document.querySelector('.head h1')?.textContent)) === '전시') { await shot('빈_종류'); await view('표'); await shot('빈_종류_표'); await click('.kdel', null); await click('.kdel', null); await W(500); } else bad('새 종류가 만들어지지 않았습니다');
  // 기록 창: 종류마다의 모습, 아래쪽, 다른 종류로 옮기기, 선택 상자와 날짜 고르기
  const sheet = async (label, route, sel, v) => { await nav(route); if (v) await view(v); if (!(await click(sel, null))) return false; await W(450); await shot(`기록창_${label}`); return true; };
  if (await sheet('영화', 'k/movie', '.wcard', '갤러리')) { await p.evaluate(() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; }); await shot('기록창_영화_아래'); if (await click('.sheet .dd.mv', null)) { await shot('옮기기'); await p.keyboard.press('Escape'); await W(250); } }
  await sheet('일기', 'k/diary', '.lead, .dcard', '사진 일기');
  await nav('k/note'); if (await click('.ncard b', '태그는 세 개까지만?', true)) { await W(450); await shot('기록창_임시메모'); await p.evaluate(() => { const s = document.querySelector('.sheet'); s.scrollTop = s.scrollHeight; }); await shot('기록창_임시메모_아래'); }
  await nav('k/note'); if (await click('.ncard b', '반복되는 하루의 힘', true)) { await W(450); await p.evaluate(() => { document.querySelector('.sheet .zmini')?.scrollIntoView({ block: 'center' }); }); await shot('기록창_영구메모_작은지도'); }
  if (await sheet('가계부', 'k/money', '.tr[data-id] .c.ti', '표')) { if (await click('.sheet .props .dd.pin:not(.date)', null)) { await shot('선택상자'); await p.keyboard.press('Escape'); await W(250); } if (await click('.sheet .props .dd.pin.date', null)) { await shot('날짜고르기'); await p.keyboard.press('Escape'); await W(250); } }
  await esc(); await view('달마다');
  await sheet('할일', 'k/todo', '.kcard .o', '매트릭스'); await sheet('집안일', 'k/chore', '.ccard .o', '오늘 할 일'); await sheet('재료', 'k/food', '.fcard .o', '유통기한순'); await sheet('저녁메뉴', 'k/dinner', '.ncard', '리스트'); await sheet('회의록', 'k/meeting', '.ncard');
  // 자료 정리: 정리를 마친 회의록의 회의 정리 칸, 일기 화면의 손글씨 사진 올리기, 설정의 규칙
  await nav('k/meeting'); if (await click('.ncard', '기록 앱 1차 점검 회의')) { await W(450); await p.evaluate(() => document.querySelector('.sheet .mbox')?.scrollIntoView({ block: 'center' })); await shot('기록창_회의정리'); }
  await nav('k/inbox'); if (await click('.bar .tool', '손글씨 사진 올리기', true)) { await shot('수신함_손글씨사진'); await click('.bar .tool', '손글씨 사진 올리기', true); }
  await nav('settings'); await view('자동화'); await p.evaluate(() => document.querySelector('.set .words')?.scrollIntoView({ block: 'start' })); await shot('설정_규칙'); if (await click('.set .wex .tool', '책을 다 읽었다고 표시하면')) { await shot('설정_규칙_미리보기'); await click('.set .words .btn', '지우기', true); } await view('화면');
  await sheet('클로드요청', 'k/ask', '.ncard');
  // 표의 도구: 필터, 속성 추가, 말로 만들기. 드릴다운과 기록할 항목 선택
  await nav('k/movie'); await view('표'); await click('.bar .tool', '필터', true); await shot('필터'); await click('.form .btn', '닫기', true); await click('.padd', null); await shot('속성추가'); await click('.form .btn', '닫기', true);
  await click('.lz .tool', '말로 만들기'); await shot('말로만들기_처음'); await p.keyboard.press('Escape'); await W(200); await view('갤러리');
  await nav('k/money'); await view('달마다'); if (await click('.lsum .dk', null)) { await shot('드릴다운'); await p.keyboard.press('Escape'); await W(250); }
  await nav('settings'); await view('화면'); if (await click('.set .btn', '기록할 항목 다시 선택')) { await shot('고르기_다시'); await p.keyboard.press('Escape'); await W(300); }
  await nav('today');
  return errs;
};
