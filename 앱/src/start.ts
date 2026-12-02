// 처음 열 때 고르는 묶음과, 그 선택을 따르는 것들: 메뉴에서 숨길 종류, 아래 탭 막대의 칸, 오늘 화면의 카드 순서.
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 고른 결과는 설정의 "메뉴에서 종류 숨기기"(nav.hidden)에 그대로 적는다.

// 묶음: 처음 열 때 "무엇을 기록할까요?"에서 고르는 단위. 묶음 하나가 종류 여럿을 켜고 끈다
export interface Bundle { id: string; name: string; note: string; icon: string; hue: number; kinds: string[] }
export const BUNDLES: Bundle[] = [
  { id: 'diary', name: '일기와 사진', note: '하루를 글과 사진으로 기록합니다', icon: 'diary', hue: 48, kinds: ['diary'] },
  { id: 'works', name: '본 것과 읽은 것', note: '영화, 책, 음악에 별점을 매깁니다', icon: 'film', hue: 272, kinds: ['movie', 'book', 'music'] },
  { id: 'todo', name: '할 일', note: '중요도와 긴급도, 핵심 3가지와 하루 일정표', icon: 'todo', hue: 240, kinds: ['todo'] },
  { id: 'money', name: '가계부', note: '지출과 수입, 한 달 예산', icon: 'coin', hue: 82, kinds: ['money'] },
  { id: 'note', name: '메모', note: '제텔카스텐 방식으로 메모를 연결합니다', icon: 'note', hue: 22, kinds: ['note', 'clip'] },
  // 일정과 약속(2026-12-01): 권하는 묶음에는 넣지 않았다. 이미 고른 사람에게는 prefs.ts의 MENU_FOLLOW가 할 일을 따라 보인다(일정은 매일 묶음)
  { id: 'event', name: '일정과 약속', note: '약속, 미팅, 예약을 날짜와 시간에 맞춰 기록', icon: 'cal', hue: 262, kinds: ['event'] },
  { id: 'chore', name: '집안일', note: '주기적으로 해야 하는 일을 챙깁니다', icon: 'home', hue: 172, kinds: ['chore'] },
  { id: 'cook', name: '요리', note: '재료, 레시피, 저녁 메뉴, 장보기', icon: 'pot', hue: 22, kinds: ['food', 'recipe', 'dinner', 'shop'] },
  { id: 'workout', name: '운동', note: '달린 거리와 시간', icon: 'run', hue: 140, kinds: ['workout'] },
  { id: 'trip', name: '여행', note: '다녀온 곳과 경비', icon: 'pin', hue: 205, kinds: ['trip'] },
  { id: 'study', name: '공부', note: '하루 한 문제와 자료실', icon: 'check', hue: 308, kinds: ['quiz', 'artifact'] },
  { id: 'work', name: '업무', note: '회의록', icon: 'people', hue: 205, kinds: ['meeting'] },
];
// 처음 고르기에서 권하는 묶음(미리 선택해 두고, 고르지 않고 닫았을 때도 이것만 켠다). 날마다 쓰는 줄기만 둔다:
// 일기, 할 일(핵심 3가지와 하루 일정표가 따라 켜진다), 메모(스크랩 포함). 2026-12-01에 일기, 작품, 할 일, 가계부, 메모에서 줄였다.
// 처음 고르기를 아직 하지 않은 기기와 저장소에만 쓰인다(shouldAsk). 이미 고른 사람의 메뉴(nav.hidden)는 바꾸지 않는다
export const DEFAULT_PICKS = ['diary', 'todo', 'note'];
const BUNDLE_KINDS = new Set(BUNDLES.flatMap(b => b.kinds));

// 다른 종류를 따라 켜지고 꺼지는 종류: 핵심 3가지는 할 일을 꺼 두면 메뉴와 오늘 화면에서 함께 사라진다(묶음에는 넣지 않아, 이미 고른 사람의 묶음 표시가 달라지지 않는다)
export const FOLLOWS: Record<string, string> = { focus: 'todo' };
export const shownIn = (id: string, hidden: string[]): boolean => !hidden.includes(id) && !(FOLLOWS[id] && hidden.includes(FOLLOWS[id]));
// 묶음이 켜져 있는지: 묶음의 종류 가운데 하나라도 메뉴에 보이면 켜진 것으로 본다
export const bundleOn = (id: string, hidden: string[]): boolean => { const b = BUNDLES.find(x => x.id === id); return !!b && b.kinds.some(k => !hidden.includes(k)); };
export const picksOf = (hidden: string[]): string[] => BUNDLES.filter(b => bundleOn(b.id, hidden)).map(b => b.id);
// 고른 묶음에 맞춘 "숨긴 종류" 목록. 끈 묶음의 종류는 모두 숨기고, 새로 켠 묶음의 종류는 모두 보인다.
// 켜진 채로 둔 묶음은 건드리지 않아(그 안에서 하나만 숨겨 둔 것이 유지된다), 묶음에 들지 않는 종류(내가 만든 종류)의 숨김도 그대로 둔다
export function hiddenFor(picks: string[], hidden: string[]): string[] {
  const out = new Set(hidden);
  for (const b of BUNDLES) {
    const was = b.kinds.some(k => !hidden.includes(k)), now = picks.includes(b.id);
    if (!now) b.kinds.forEach(k => out.add(k)); else if (!was) b.kinds.forEach(k => out.delete(k));
  }
  return [...out];
}
// 메뉴에서 꺼 둔 종류에 새로 생긴 기록(빠른 입력이나 아이폰 단축어로 넣은 것). 메뉴 아래 "숨긴 종류에 새 기록 N건" 한 줄로 알린다.
// off는 꺼 둔 종류, since 뒤에 만든 기록만 센다(샘플 제외, 최근 것부터). 화면은 본 때와 7일 전 가운데 늦은 때를 since로 준다
export const HIDDEN_NEW_DAYS = 7;
export function hiddenNew<T extends { kind: string; createdAt: number; sample?: boolean }>(recs: Iterable<T>, off: Set<string>, since: number): T[] {
  const out: T[] = [];
  for (const r of recs) if (off.has(r.kind) && !r.sample && r.createdAt > since) out.push(r);
  return out.sort((a, b) => b.createdAt - a.createdAt);
}
// 처음 고르기를 물을지. 이미 고른 적이 있으면 묻지 않는다. 샘플 판에서는 기록이 들어 있어도 처음 한 번 보여 준다.
// 실제 판에서는 서버와 한 번 동기화를 마친 뒤에도 기록이 하나도 없고 메뉴를 손댄 적도 없을 때만 묻는다(이미 쓰던 사람의 메뉴는 건드리지 않는다)
export function shouldAsk(s: { sample: boolean; started: boolean; synced: boolean; recs: number; custom: boolean }): boolean {
  if (s.started) return false;
  if (s.sample) return true;
  return s.synced && s.recs === 0 && !s.custom;
}

// 아이폰 아래 탭 막대의 가운데 세 칸(오늘과 더보기 사이). 켜 둔 종류 가운데 자주 쓰는 순서로 고르고, 모자라면 인사이트와 검색으로 채운다.
// works는 작품 모아 보기(영화, 책, 음악 가운데 하나라도 켜져 있을 때)
const TAB_PRIORITY = ['diary', 'todo', 'money', 'note', 'works', 'chore', 'shop', 'workout', 'trip', 'quiz', 'meeting', 'recipe', 'food', 'clip', 'artifact', 'dinner'];
// more: 칸이 모자랄 때 채울 화면(메뉴 편집에서 숨긴 인사이트와 검색은 뺀다)
export function tabsFor(visible: string[], more: string[] = ['insights', 'search']): string[] {
  const on = new Set(visible), works = ['movie', 'book', 'music'].some(k => on.has(k)), out: string[] = [];
  for (const k of TAB_PRIORITY) { if (out.length >= 3) break; if (k === 'works' ? works : on.has(k)) out.push(k === 'works' ? 'works' : 'k/' + k); }
  // 묶음에 들지 않는 종류(내가 만든 종류)는 그다음에, 그래도 모자라면 인사이트와 검색
  for (const k of visible) { if (out.length >= 3) break; if (!BUNDLE_KINDS.has(k) && !out.includes('k/' + k)) out.push('k/' + k); }
  for (const r of more) { if (out.length >= 3) break; out.push(r); }
  return out;
}

// 오늘 화면의 카드. now는 지금 챙길 것이 있는지(남은 할 일, 아직 안 쓴 일기, 풀지 않은 문제)
export interface CardState { id: string; now: boolean }
// focus: 오늘의 핵심 3가지, recv: 수신함, tidy: 정리할 메모(임시 메모), revisit: 다시 보기(간격 반복)
// w로 시작하는 것은 업무 공간의 카드다(오늘 할 업무, 회신 대기, 이번 주 마감, 진행 중인 프로젝트, 회의록과 결정, 반복 업무). 개인 공간에서는 나오지 않는다
export const CARD_ORDER = ['inbox', 'spend', 'focus', 'wtoday', 'wwait', 'wweek', 'wproj', 'wmeet', 'wpack', 'todo', 'chore', 'recv', 'tidy', 'revisit', 'dinner', 'diary', 'quiz', 'ask', 'ago', 'month'];
// 사용자가 정한 순서 뒤에, 순서에 없는 카드를 기본 순서로 붙인다
export const cardOrder = (order: string[]): string[] => { const mine = order.filter((id, i) => CARD_ORDER.includes(id) && order.indexOf(id) === i); return [...mine, ...CARD_ORDER.filter(id => !mine.includes(id))]; };
// 카드를 늘어놓는다. 지금 챙길 것이 있는 카드가 위로 오고 나머지는 아래에 접힌다. 접고 편 것을 사용자가 정해 두었으면(fold) 그 값을 따른다
export function layoutCards(cards: CardState[], order: string[], fold: Record<string, boolean>): { id: string; now: boolean; open: boolean }[] {
  const at = cardOrder(order), pos = (id: string) => { const i = at.indexOf(id); return i < 0 ? at.length : i; };
  return cards.map((c, i) => ({ c, i })).sort((a, b) => Number(b.c.now) - Number(a.c.now) || pos(a.c.id) - pos(b.c.id) || a.i - b.i)
    .map(({ c }) => ({ id: c.id, now: c.now, open: typeof fold[c.id] === 'boolean' ? !fold[c.id] : c.now }));
}
// 카드를 한 칸 위나 아래로 옮긴 뒤의 순서. 화면에서 바로 이웃한 카드(shown에서의 앞뒤)와 자리를 바꾼다
export function moveCard(order: string[], shown: string[], id: string, dir: 1 | -1): string[] {
  const at = cardOrder(order), i = shown.indexOf(id), other = shown[i + dir];
  if (i < 0 || !other) return at;
  const a = at.indexOf(id), b = at.indexOf(other); if (a < 0 || b < 0) return at;
  const out = [...at]; [out[a], out[b]] = [out[b], out[a]]; return out;
}
