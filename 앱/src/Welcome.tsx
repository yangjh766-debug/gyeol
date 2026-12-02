// 무엇을 기록할지 고르는 창. 처음 열었을 때 한 번 뜨고, 설정과 더보기에서 다시 열 수 있다.
// 고른 묶음의 종류만 메뉴에 보이고 나머지는 숨긴다. 숨김은 설정의 "메뉴에서 종류 숨기기"와 같은 값(nav.hidden)이라 거기서 하나씩 다시 켤 수 있다. 기록은 지워지지 않는다.
// 처음 열었을 때는 날마다 쓰는 줄기(DEFAULT_PICKS: 일기, 할 일, 메모)만 미리 선택해 권한다. 직접 고르거나 전부 볼 수도 있다
import { useState } from 'react';
import { BUNDLES, DEFAULT_PICKS, hiddenFor, picksOf } from './start';
import { menuHidden, prefsOf } from './prefs';
import { S, saveSettings, showToast } from './store';
import { Ico, SAMPLE, setUI, UI, useDragClose, useUI } from './ui';

const ALL = BUNDLES.flatMap(b => b.kinds);
// 클로드를 부르는 자동화: 하루 한 문제, 핵심 3가지 제안, 오늘 저녁, 일기 초안, 주간 돌아보기
export const AUTO_OFF: Record<string, boolean> = { quiz: false, focus: false, dinner: false, diary: false, review: false };
const same = (a: string[], b: string[]) => a.length === b.length && a.every(x => b.includes(x));
// 고른 묶음을 설정에 적고 창을 닫는다. picks가 null이면 전부 켠다
function apply(picks: string[] | null, msg: string) {
  const p = prefsOf(S.settings);
  // 일정은 할 일을 따라 보이므로(prefs.ts의 MENU_FOLLOW) 고른 것은 nav.shown에도 적어 따로 켠다
  const ev = !picks || picks.includes('event'), shown = ev ? [...new Set([...p.shown, 'event'])] : p.shown.filter(x => x !== 'event');
  // 새로 시작하는 사람은 클로드를 부르는 자동화를 꺼 둔 채로 시작한다(2026-12-02). 켜 두면 받은 사람의 구독 사용량을 묻지 않고 쓰게 된다. 설정의 자동화에서 켠다.
  // 이미 쓰던 사람(시작한 표시가 있거나 자동화를 손댄 적이 있다)의 값은 건드리지 않는다
  const fresh = !S.settings.started && !S.settings.auto;
  saveSettings({ nav: { ...(S.settings.nav || {}), order: p.order, shown, hidden: picks ? hiddenFor(picks, p.hidden) : p.hidden.filter(k => !ALL.includes(k)) }, started: S.settings.started || Date.now(), ...(fresh ? { auto: { ...AUTO_OFF } } : {}) });
  setUI({ welcome: null }, true); showToast(msg);
}
// 고르지 않고 닫기: 처음 열었을 때는 권하는 묶음만 켜고, 설정에서 다시 연 것이면 아무것도 바꾸지 않는다
export function closeWelcome() {
  if (UI.welcome === 'first') apply(DEFAULT_PICKS, '일기, 할 일, 메모만 켰습니다. 다른 항목은 메뉴 편집이나 설정의 화면에서 켤 수 있습니다.');
  else setUI({ welcome: null }, true);
}

export function Welcome() {
  const first = useUI().welcome === 'first', [picks, setPicks] = useState<string[]>(() => first ? DEFAULT_PICKS : picksOf(prefsOf(S.settings).hidden).filter(b => b !== 'event' || !menuHidden(prefsOf(S.settings), 'event'))), drag = useDragClose(closeWelcome);
  const toggle = (id: string) => setPicks(picks.includes(id) ? picks.filter(x => x !== id) : [...picks, id]);
  const rec = first && same(picks, DEFAULT_PICKS);
  return <>
    <div className="scrim" onClick={closeWelcome} />
    <div className="sheet wel" role="dialog" aria-modal="true" aria-label="기록할 항목 선택">
      <i className="grab" aria-hidden="true" {...drag} /><button className="x" onClick={closeWelcome} aria-label="닫기"><Ico k="x" /></button>
      <div className="kind">{first ? '시작하기' : '메뉴'}</div><h2>무엇을 기록할까요?</h2>
      {first ? <p className="kp">처음에는 매일 쓰는 일기, 할 일, 메모만 켜 두기를 권합니다. 할 일을 켜면 핵심 3가지와 하루 일정표도 함께 켜집니다. 다른 항목은 직접 선택하거나 전부 볼 수 있습니다.</p>
        : <p className="kp">선택한 항목만 메뉴에 표시됩니다.</p>}
      <p className="kp wkeep"><Ico k="eyeoff" />꺼 둔 항목의 기록은 삭제되지 않습니다. 메뉴 편집이나 설정의 화면에서 언제든 다시 켤 수 있습니다.</p>
      <div className="wgrid" role="group" aria-label="기록할 항목">{BUNDLES.map(b => <button key={b.id} type="button" className="wopt" aria-pressed={picks.includes(b.id)} style={{ '--th': b.hue } as any} onClick={e => { e.currentTarget.dataset.hit = ''; toggle(b.id); }}>
        <span className="mi"><Ico k={b.icon} /></span><span className="o"><b>{b.name}{first && DEFAULT_PICKS.includes(b.id) ? <em className="wrec">추천</em> : null}</b><small>{b.note}</small></span><span className="bx" aria-hidden="true"><Ico k="check" /></span></button>)}</div>
      <div className="wfoot">{SAMPLE && first ? <p className="note-ex">샘플에는 예시 기록이 들어 있습니다. 전부 보기를 누르면 모든 화면을 살펴볼 수 있습니다.</p> : null}
        <div className="btns"><button className="btn p" disabled={!picks.length} onClick={() => apply(picks, first ? (rec ? '일기, 할 일, 메모만 켰습니다. 다른 항목은 메뉴 편집이나 설정의 화면에서 켤 수 있습니다.' : '선택한 항목만 메뉴에 표시했습니다. 메뉴 편집이나 설정의 화면에서 바꿀 수 있습니다.') : '메뉴에 표시할 항목을 바꿨습니다')}>{first ? (rec ? '추천대로 시작하기' : '선택한 항목으로 시작하기') : '적용'}</button>
          <button className="btn" onClick={() => apply(null, '모든 종류를 메뉴에 표시했습니다')}>전부 보기</button>
          {first && !rec ? <button className="btn q" onClick={() => setPicks(DEFAULT_PICKS)}>추천 설정으로 되돌리기</button> : null}
          <span className="note-ex">{picks.length}가지 선택</span></div></div>
    </div>
  </>;
}
