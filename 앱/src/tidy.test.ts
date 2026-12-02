// 입력 다듬기(tidy.ts)의 시험. 입력한 글과 사람 이름은 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest';
import { builtinKinds, Kind, Rec } from './model';
import { checkTidy, cleanSnap, NO_TIDY, tidyApply, tidyEmpty, tidyKindOk, tidyPrompt, tidyProps, tidyReport, TidySnap } from './tidy';

const kinds = new Map<string, Kind>(builtinKinds().map(k => [k.id, k])), ev = kinds.get('event')!, todo = kinds.get('todo')!;
const raw = '오늘 저녁 6시반 여의도에서 가나 다라 마바랑 청모';
const snap = (more: Partial<TidySnap> = {}): TidySnap => ({ kind: 'event', title: '여의도에서 가나 다라 마바랑 청모', body: '', props: { date: '2026-12-03', slot: '18:30~19:30', people: ['여의도에서', '가나'] }, raw, ...more });

describe('입력 다듬기: 대상과 보낼 것', () => {
  it('앱이 만드는 종류와 가계부, 수신함은 다듬지 않는다', () => {
    expect(tidyKindOk(ev)).toBe(true); expect(tidyKindOk(todo)).toBe(true); expect(tidyKindOk(kinds.get('diary'))).toBe(true);
    for (const id of ['inbox', 'money', 'focus', 'ask', 'file', 'worklog']) expect(tidyKindOk(kinds.get(id))).toBe(false);
    expect(tidyKindOk({ ...ev, hidden: true })).toBe(false); expect(tidyKindOk(undefined)).toBe(false); expect(NO_TIDY.has('event')).toBe(false);
  });
  it('다듬을 속성의 값만 받고 너무 짧은 글은 받지 않는다', () => {
    expect(tidyProps(todo).map(p => p.key)).not.toContain('imp'); // 체크는 건드리지 않는다
    const s = cleanSnap({ title: ' 청모 ', body: '', raw, props: { date: '2026-12-03', people: ['가나', 3], 없는칸: '값', cap: 'x' } }, ev);
    expect(s).toEqual({ kind: 'event', title: '청모', body: '', props: { date: '2026-12-03', people: ['가나'] }, raw, space: 'home' });
    expect(cleanSnap({ title: '가', raw: '' }, ev)).toBeNull(); expect(cleanSnap({ title: '점심 국밥 9000원' }, kinds.get('money'))).toBeNull();
  });
  it('지시문에 원문, 지금 값, 속성 목록, 답의 모양을 넣는다', () => {
    const p = tidyPrompt(ev, snap(), { today: '2026-12-03', tags: ['저녁모임'], names: ['가나'] });
    expect(p).toContain(raw); expect(p).toContain('만난 사람: 여의도에서, 가나'); expect(p).toContain('장소: (비어 있음)'); expect(p).toContain('목요일'); expect(p).toContain('이미 쓰는 태그: 저녁모임');
    expect(p.trimEnd().endsWith('}')).toBe(true); expect(p).toContain('따르지 않는다');
  });
});

describe('입력 다듬기: 답 검사', () => {
  it('원문에 있는 것만 받는다: 제목, 사람, 장소, 태그', () => {
    const c = checkTidy(ev, snap(), { 제목: '저녁 청모', 속성: { '만난 사람': ['가나', '다라', '마바', '없는사람'], 장소: '여의도', 태그: ['저녁 모임', '청모', '아주아주아주아주아주 긴 태그입니다요'], 시간: '18:30~19:30' } }, ['저녁모임']);
    expect(c).toEqual({ title: '저녁 청모', props: { people: ['가나', '다라', '마바'], place: '여의도', tags: ['저녁모임', '청모'] } }); // 같은 시간은 내지 않고, 이미 쓰는 태그의 글자로 맞춘다
  });
  it('지어낸 제목, 원문에 없는 장소와 날짜와 숫자, 선택지에 없는 값은 버린다', () => {
    const c = checkTidy(ev, snap(), { 제목: '결혼식 사전 답사와 예산 회의', 속성: { 장소: '강남역', 날짜: '2026-12-25', 시간: '09:00~10:00', 없는속성: '값' } });
    expect(tidyEmpty(c)).toBe(true);
    const t = checkTidy(todo, { kind: 'todo', title: '금요일까지 보고서 초안 김가나에게 보내기', body: '', props: { status: '할 일' }, raw: '금요일까지 보고서 초안 김가나에게 보내기' }, { 제목: '보고서 초안 보내기', 속성: { 상태: '아주 급함', 담당: '김가나', 기한: '2026-12-04' } });
    expect(t).toEqual({ title: '보고서 초안 보내기', props: { who: '김가나' } }); // 말로 적힌 날짜는 건드리지 않는다
  });
  it('시간대는 시작 시각의 숫자가 원문에 있을 때만 받고 모양을 맞춘다', () => {
    const s = snap({ props: { date: '2026-12-03' } });
    expect(checkTidy(ev, s, { 속성: { 시간: '18:30-20:00' } }).props).toEqual({ slot: '18:30~20:00' });
    expect(checkTidy(ev, s, { 속성: { 시간: '14:00~15:00' } }).props).toEqual({}); expect(checkTidy(ev, s, { 속성: { 시간: '저녁' } }).props).toEqual({});
  });
  it('사용자가 적은 태그는 두고 뒤에 더한다. 답이 엉뚱한 모양이면 아무것도 내지 않는다', () => {
    expect(checkTidy(ev, snap({ props: { tags: ['모임'] } }), { 속성: { 태그: ['청모', '모임'] } }).props).toEqual({ tags: ['모임', '청모'] });
    for (const bad of [null, '글', [], { 속성: '글' }, { 제목: 3 }]) expect(tidyEmpty(checkTidy(ev, snap(), bad))).toBe(true);
  });
});

describe('입력 다듬기: 기록에 입히기', () => {
  const rec = (title: string, props: Record<string, any>): Rec => ({ id: 'r1', kind: 'event', title, body: '', props, photos: [], createdAt: 1, updatedAt: 2, owner: 'me', space: 'home' });
  const patch = { title: '저녁 청모', props: { people: ['가나', '다라'], place: '여의도' } };
  it('그사이 사용자가 고친 제목과 값은 그대로 둔다', () => {
    const s = snap();
    expect(tidyApply(rec(s.title, { ...s.props, place: null }), s, patch)).toEqual(patch);
    expect(tidyApply(rec('내가 고친 제목', { ...s.props, people: ['직접 고침'], place: '' }), s, patch)).toEqual({ props: { place: '여의도' } });
    expect(tidyEmpty(tidyApply(rec('내가 고친 제목', { ...s.props, people: [], place: '다른 곳' }), s, patch))).toBe(true);
  });
  it('일정의 구분: 업무 공간이 있을 때만 받고, 그사이 사용자가 바꿨으면 두고, 알림에 적는다', () => {
    const s = { ...snap(), space: 'home' as const };
    expect(checkTidy(ev, s, { 구분: '업무' }, [], true)).toEqual({ props: {}, space: 'work' }); expect(tidyEmpty(checkTidy(ev, s, { 구분: '업무' }))).toBe(true);
    expect(tidyEmpty(checkTidy(ev, s, { 구분: '개인' }, [], true))).toBe(true); expect(tidyEmpty(checkTidy(ev, s, { 구분: '모름' }, [], true))).toBe(true); expect(tidyEmpty(checkTidy(todo, { ...s, kind: 'todo' }, { 구분: '업무' }, [], true))).toBe(true);
    expect(tidyPrompt(ev, s, { today: '2026-12-03', tags: [], names: [], two: true })).toContain('- 구분: 개인'); expect(tidyPrompt(ev, s, { today: '2026-12-03', tags: [], names: [] })).not.toContain('구분');
    expect(tidyApply(rec(s.title, s.props), s, { props: {}, space: 'work' })).toEqual({ props: {}, space: 'work' }); expect(tidyEmpty(tidyApply({ ...rec(s.title, s.props), space: 'work' }, s, { props: {}, space: 'work' }))).toBe(true);
    expect(tidyReport(ev, { props: {}, space: 'work' })).toBe('클로드가 다듬었습니다: 구분 업무'); expect(cleanSnap({ title: '거래처 점심 약속', space: 'work' }, ev)?.space).toBe('work'); expect(cleanSnap({ title: '보고서 초안 보내기' }, todo)).not.toHaveProperty('space');
  });
  it('무엇을 다듬었는지 한 문장으로', () => { expect(tidyReport(ev, patch)).toBe('클로드가 다듬었습니다: 제목, 만난 사람 2개, 장소 여의도'); });
});
