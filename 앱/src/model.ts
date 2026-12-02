// 기록의 구조. 종류와 속성은 코드에 박지 않고 데이터로 둔다.
export type PropType = 'text' | 'number' | 'rating' | 'select' | 'date' | 'check' | 'tags' | 'rel';
// from: 선택지를 다른 종류의 기록 제목에서 가져오는 선택 속성(예: 업무의 프로젝트). 값은 제목이다
// def: 값이 비어 있을 때 이 선택지로 본다(메모의 단계. 단계가 생기기 전에 쓴 메모는 임시 메모로 본다)
// rel(관계): 다른 기록을 가리키는 속성. to는 가리킬 종류, many는 여럿을 가리킬 수 있는지, back은 가리켜지는 쪽의 관계 칸에 보일 이름. 값은 가리키는 기록 id의 배열이라 제목이 바뀌어도 끊기지 않는다
// named: 기본 속성의 이름을 사용자가 바꿨다는 표시(새 판의 기본 이름으로 되돌리지 않는다)
// ro: 기록에 적힌 값이 아니라 계산한 값을 보여 주는 칸(지식 표의 연결 수 따위). 표에서 고칠 수 없고 종류 정의에는 두지 않는다
export interface Prop { key: string; name: string; type: PropType; options?: string[]; from?: string; def?: string; to?: string; many?: boolean; back?: string; named?: boolean; ro?: boolean }
export type ViewId = 'wall' | 'table' | 'board' | 'quad' | 'calendar' | 'photo' | 'list' | 'chores' | 'ledger' | 'pantry' | 'shop' | 'graph' | 'tray' | 'week' | 'fmap';
export type CoverStyle = 'poster' | 'square' | 'photo' | 'none';
// 필터 하나. or는 or 안의 조건 가운데 하나라도 맞으면 통과한다(한 단계까지. or 안에 또 or를 두지 않는다). in은 날짜가 기간 안에 드는지(값은 @year 같은 상대 기간이나 2026-11-01..2026-11-30 같은 범위), not은 선택 값이 다른지, none과 any는 값이 비었는지를 본다
export type Op = 'has' | 'gte' | 'lte' | 'is' | 'not' | 'after' | 'before' | 'in' | 'on' | 'off' | 'none' | 'any' | 'or';
export interface Filter { key: string; op: Op; value: string; or?: Filter[] }
// 롤업: 다른 종류(from)의 기록을 모아 계산하는 칸. 잇는 방법은 둘이다.
// link.prop: 그 종류의 속성 값이 이 기록의 제목과 같은 것(업무의 프로젝트 칸). link.start와 end와 date: 그 종류의 날짜가 이 기록의 기간 안에 드는 것(여행 기간의 지출)
export type RollFn = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'rate';
export interface Rollup { key: string; name: string; from: string; link: { prop: string } | { start: string; end: string; date: string }; fn: RollFn; of?: string; where?: Filter[] }
// 수식 칸: 같은 기록의 숫자와 날짜 속성으로 계산하는 칸. expr은 속성을 {키}로 적은 식이다(formula.ts가 정해진 연산만 해석한다). 계산 칸과 같은 자리에 보인다
export interface Formula { key: string; name: string; expr: string }
// 템플릿: 새 기록을 만들 때 미리 채울 본문과 속성 값
export interface Template { body?: string; props?: Record<string, any> }
// 보기 설정(tview.ts, 2026-12-01): 종류 정의에 두어 다른 기기에서도 같게 보인다.
// v는 보기, by는 칸반을 나누는 선택 칸, date는 캘린더에 쓸 날짜 칸이고 at은 이 셋을 마지막으로 정한 때다.
// sort, filters, group은 말로 만들기나 클로드(set_view)가 정한 것만 담고 lat은 그때다. 기기에 둔 정렬과 필터보다 lat이 늦으면 기기가 한 번 따른다
export interface TableView { v: ViewId; by?: string; date?: string; at: number; sort?: { key: string; dir: 1 | -1 } | null; filters?: Filter[]; group?: string; lat?: number }
export interface Kind {
  id: string; name: string; group: string; props: Prop[]; cover: CoverStyle; views: ViewId[];
  quad?: string[]; quadNote?: string[]; space?: 'work'; hidden?: boolean; builtin?: boolean; updatedAt: number;
  rollups?: Rollup[]; formulas?: Formula[]; tpl?: Template;
  gone?: string[]; // 사용자가 지운 기본 속성의 키. 새 판에서 다시 채우지 않는다(schema.ts의 mergeBuiltin, workday.ts의 upgradeWorkKind)
  // 기록 안의 표(rectable.ts): 메뉴에 보이지 않는 종류다. 줄은 이 종류의 기록이고 숨은 값 parent에 부모 기록의 id를 담는다. 부모 기록은 숨은 값 tables에 표 종류의 id를 차례대로 담는다
  sub?: boolean;
  // 자료 넣기(ingest.ts)로 만든 표나 종류: 원본 파일 이름과 넣은 때, 원본 칸(머리글)마다 넣은 곳(속성 키, title, skip). 같은 파일을 다시 넣으면 이 표에 같은 칸 맞춤으로 추가하기를 권한다
  origin?: { file: string; at: number; map?: Record<string, string>; host?: string }; // host: 새 기록 안의 표로 만들었을 때 그 기록의 id
  // 보기 설정. 기록 안의 표는 이것이 원본이고(같은 표 종류를 쓰는 기록이 함께 쓴다), 다른 종류는 말로 만들기나 클로드가 정한 보기를 기기가 한 번 따른다
  tv?: TableView;
}
export interface Rec {
  id: string; kind: string; title: string; body: string; props: Record<string, any>;
  photos: string[]; createdAt: number; updatedAt: number;
  owner: string; space: string; // 나중에 여러 사람이 쓰게 될 때를 위해 처음부터 둔다
  sample?: boolean; deleted?: boolean;
  cAt?: number; // 클로드가 도구로 마지막에 고친 때. updatedAt과 같으면 마지막 수정이 클로드의 것이다(자동화 규칙이 제 결과에 다시 돌지 않게 하는 데 쓴다)
}

export const TYPE_LABEL: Record<PropType, string> = { text: '글자', number: '숫자', rating: '별점', select: '선택', date: '날짜', check: '체크', tags: '태그', rel: '관계' };
export const VIEW_LABEL: Record<ViewId, string> = { wall: '갤러리', table: '표', board: '칸반', quad: '매트릭스', calendar: '캘린더', photo: '사진 일기', list: '리스트', chores: '오늘 할 일', ledger: '이번 달', pantry: '유통기한순', shop: '살 것', graph: '연결 지도', tray: '분류', week: '주간 일정표', fmap: '지도' };
export const TITLE: Prop = { key: 'title', name: '제목', type: 'text' };
export const KIND_PROP: Prop = { key: 'kind', name: '종류', type: 'select' };

const p = (key: string, name: string, type: PropType, options?: string[]): Prop => (options ? { key, name, type, options } : { key, name, type });
const DATE = p('date', '날짜', 'date'), TAGS = p('tags', '태그', 'tags');
const work = (): Prop[] => [p('by', '만든 사람', 'text'), p('year', '연도', 'number'), p('rating', '별점', 'rating'), p('status', '상태', 'select', ['예정', '진행 중', '완료']), DATE, TAGS];
export const FREQS = ['매일', '매주', '격주', '매월', '격월', '분기', '직접 지정'];
// 할 일의 반복(repeat.ts). 매주의 요일, 매월의 날짜, 매년의 날짜, 휴일 미루기는 숨은 값 repOn과 repShift에 둔다
export const REPEATS = ['매일', '평일', '매주', '매월', '매년'];
export const CATS = ['식비', '카페', '장보기', '교통', '생활', '문화', '쇼핑', '건강', '주거', '구독', '경조사', '기타', '월급', '그 밖의 수입'];
export const LOCATIONS = ['침실', '주방', '거실', '화장실', '서재', '옷방', '베란다', '개인', '기타'];
// 요리: 재료의 분류와 보관 위치, 재료와 저녁 메뉴의 상태
export const FOOD_CATS = ['채소', '과일', '육류', '해산물', '유제품과 달걀', '곡물과 면', '양념과 소스', '가공식품', '냉동식품', '반찬', '음료', '기타'];
export const STORES = ['냉장', '냉동', '실온'];
export const FOOD_STATES = ['있음', '다 씀', '버림'];
export const DINNER_STATES = ['추천', '건너뜀', '완료'];
// 메모의 단계: 떠오른 생각(임시), 책이나 글에서 얻은 것(문헌), 내 말로 정리한 것(영구), 주제별 목차(구조)
export const STAGES = ['임시', '문헌', '영구', '구조'];
// 핵심 3가지의 상태. 마지막이 완료라서 isDone과 @done이 그대로 통한다
export const FOCUS_STATES = ['예정', '진행 중', '미완료', '완료'];
// PARA(프로젝트, 영역, 자료, 보관): 지식을 담는 종류(메모, 스크랩, 자료실, 책)에 둔다. 비어 있으면 정하지 않은 기록이다(def를 두지 않는다).
// 속한 곳(paraIn)은 프로젝트 이름, 영역 이름, 자료 주제다. 업무 공간의 프로젝트 제목이 선택지로 채워지고(from), 없는 이름은 기록 창에서 직접 입력한다. 계산은 para.ts
export const PARA = ['프로젝트', '영역', '자료', '보관'];
export const PARA_PROPS: Prop[] = [{ key: 'para', name: 'PARA', type: 'select', options: PARA }, { key: 'paraIn', name: '속한 곳', type: 'select', from: 'wproject' }];
// 지식 종류(메모, 스크랩, 자료실, 책)의 공통 속성. 같은 뜻은 같은 키로 두어 지식 표(knowledge.ts)에서 한 칸으로 모인다.
// 유형(type, 자료실은 원래 있던 형식 form을 쓴다), 저자와 매체(by, 책은 원래 있던 만든 사람), 읽기 상태(status, 책은 원래 있던 상태), 중요도(prio, 집안일과 같은 선택지), 한 줄 요약(gist)
export const CLIP_TYPES = ['글', '영상', '논문', '팟캐스트', '기타'];
export const READ_STATES = ['읽을 것', '읽는 중', '읽음'];
export const PRIOS = ['높음', '보통', '낮음'];
const KNOW_TAIL: Prop[] = [{ key: 'prio', name: '중요도', type: 'select', options: PRIOS }, { key: 'gist', name: '한 줄 요약', type: 'text' }];
const READING: Prop[] = [{ key: 'by', name: '저자와 매체', type: 'text' }, { key: 'status', name: '읽기 상태', type: 'select', options: READ_STATES }];

export function builtinKinds(): Kind[] {
  const k = (id: string, name: string, group: string, cover: CoverStyle, views: ViewId[], props: Prop[], extra: Partial<Kind> = {}): Kind =>
    ({ id, name, group, cover, views, props, builtin: true, updatedAt: 0, ...extra });
  return [
    // 묶음의 차례: 매일(일기, 할 일, 일정, 핵심 3가지, 메모, 수신함), 작품, 생활(가계부, 집안일, 운동, 여행), 요리, 지식, 업무. 메뉴가 이 차례로 늘어선다
    k('diary', '일기', '매일', 'photo', ['photo', 'calendar', 'table'], [DATE, p('people', '만난 사람', 'tags'), TAGS]),
    // 숨은 값: meet(회의 정리가 이 할 일을 뽑아낸 회의록의 id). 업무와 결정 기록에도 같은 값이 붙는다
    // 반복(rep): 완료하면 다음 날짜의 할 일이 하나 생긴다(repeat.ts). 숨은 값 repOn(요일이나 날짜), repShift(휴일이면 다음 평일로), repNext(만든 다음 할 일의 id)
    k('todo', '할 일', '매일', 'none', ['quad', 'board', 'table', 'calendar'],
      [p('imp', '중요', 'check'), p('urg', '긴급', 'check'), p('status', '상태', 'select', ['할 일', '진행 중', '완료']), p('who', '담당', 'text'), p('date', '기한', 'date'), p('rep', '반복', 'select', REPEATS), TAGS],
      // 아이젠하워 매트릭스: 칸마다 취할 행동을 이름으로 둔다
      { quad: ['즉시 실행', '계획 수립', '위임', '제거'], quadNote: ['중요하고 긴급한 일', '중요하지만 긴급하지 않은 일', '긴급하지만 중요하지 않은 일', '중요하지도 긴급하지도 않은 일'] }),
    // 일정(2026-12-01): 약속, 미팅, 예약처럼 정해진 때에 있는 일. 시간(slot)은 핵심 3가지 블록의 시간대와 같은 모양("10:00~11:00", 종일이면 비움)이라 일정표 계산을 그대로 쓴다.
    // 만난 사람(people)은 태그라 사람과 장소 화면과 관계에 잡힌다. 숨은 값: cal(구글 캘린더 일정에서 가져왔으면 그 일정의 열쇠). 업무 공간에서는 업무 묶음에 보인다(pages.tsx)
    // 묶음은 2026-12-01에 생활에서 매일로 옮겼다(사용자 지시). 메뉴의 차례가 일기, 할 일, 일정, 핵심 3가지 순이 되도록 할 일 바로 뒤에 둔다. 저장된 기본 종류는 mergeBuiltin이 이 정의의 묶음을 따른다
    k('event', '일정', '매일', 'none', ['list', 'calendar', 'table'], [DATE, p('slot', '시간', 'text'), p('place', '장소', 'text'), p('people', '만난 사람', 'tags'), TAGS]),
    // 오늘의 핵심 3가지: 하루에 꼭 끝낼 일 하나가 기록 하나다. 날짜, 예상 시간, 실제 시간, 상태, 못 끝낸 이유를 둔다
    // 숨은 값: ref(고른 할 일이나 업무의 id), sec(잰 시간, 초), ran(시간을 잰 구간들, 하루 일정표의 실제 시간), by와 pick(클로드가 제안했을 때의 표시와 이유), carried(전날에서 넘어온 일)
    // 시간대(slot, "09:00~10:30")가 하루 일정표의 블록이다
    // 주간 일정표(week): 하루 일정표를 한 주로 넓힌 보기(WeekPlan.tsx). 블록을 다른 요일과 시간으로 옮긴다
    k('focus', '핵심 3가지', '매일', 'none', ['calendar', 'week', 'table', 'board'],
      [DATE, p('est', '예상(분)', 'number'), p('spent', '실제(분)', 'number'), p('status', '상태', 'select', FOCUS_STATES), p('slot', '시간대', 'text'), p('proj', '프로젝트', 'text'), p('why', '못 끝낸 이유', 'text'), TAGS]),
    // 가계부는 2026-12-01에 매일 묶음에서 생활 묶음으로 옮겼다(사용자 지시). 저장된 기본 종류는 mergeBuiltin이 이 정의의 묶음을 따른다
    k('money', '가계부', '생활', 'none', ['ledger', 'table', 'calendar'],
      [p('amount', '금액', 'number'), p('flow', '구분', 'select', ['지출', '수입']), p('cat', '분류', 'select', CATS), p('pay', '수단', 'select', ['카드', '현금', '이체']), DATE, TAGS]),
    // 메모: 제텔카스텐 방식으로 쓴다. 단계가 비어 있으면 임시 메모로 본다. 연결 지도는 [[제목]] 연결을 점과 선으로 그린다. 숨은 값: of(문헌 메모를 만든 출처 기록의 id)
    k('note', '메모', '매일', 'none', ['list', 'board', 'table', 'graph'], [{ key: 'stage', name: '단계', type: 'select', options: STAGES, def: '임시' }, ...KNOW_TAIL, DATE, TAGS, ...PARA_PROPS]),
    // 수신함: 빠른 입력이 종류를 확신하지 못한 글이 모인다. 여기서 일기, 할 일, 메모로 보낸다
    k('inbox', '수신함', '매일', 'none', ['tray', 'table'], [DATE, TAGS]),
    k('movie', '영화', '작품', 'poster', ['wall', 'table', 'board', 'calendar'], work()),
    k('book', '책', '작품', 'poster', ['wall', 'table', 'board', 'calendar'], [...work(), ...KNOW_TAIL, ...PARA_PROPS]),
    k('music', '음악', '작품', 'square', ['wall', 'table', 'board', 'calendar'], work()),
    k('chore', '집안일', '생활', 'none', ['chores', 'table', 'calendar', 'board'],
      [p('loc', '위치', 'select', LOCATIONS), p('freq', '주기', 'select', FREQS), p('every', '간격(일)', 'number'), p('who', '담당', 'select', ['나', '함께 사는 사람']),
        p('prio', '중요도', 'select', ['높음', '보통', '낮음']), p('rest', '휴일에만', 'check'), p('date', '다음 예정일', 'date'), p('last', '마지막 완료일', 'date'),
        p('paused', '일시중지', 'check'), p('issue', '보류 사유', 'text')]),
    // 운동: 애플 건강의 운동 기록을 받아 둔다. 시작 시각(start)은 겹침을 가리는 숨은 값이다
    k('workout', '운동', '생활', 'none', ['table', 'calendar', 'list'], [p('type', '종목', 'select', ['달리기', '걷기', '자전거', '수영', '근력', '등산', '기타']), p('km', '거리(km)', 'number'), p('min', '시간(분)', 'number'), p('pace', '페이스', 'text'), p('bpm', '평균 심박', 'number'), p('kcal', '칼로리', 'number'), DATE, TAGS]),
    // 여행: 어디를 언제 누구와 다녀왔는지. 표지 사진을 붙이면 갤러리가 여행 앨범처럼 보인다
    k('trip', '여행', '생활', 'poster', ['wall', 'table', 'calendar'], [p('place', '여행지', 'text'), p('country', '나라', 'text'), p('date', '시작일', 'date'), p('end', '종료일', 'date'), p('people', '동행', 'tags'), p('rating', '별점', 'rating'), p('amount', '경비', 'number'), TAGS],
      // 기본 계산 칸: 여행 기간에 가계부에 적은 지출의 합계(기간으로 잇는다)
      { rollups: [{ key: 'ru-spent', name: '기간 지출', from: 'money', link: { start: 'date', end: 'end', date: 'date' }, fn: 'sum', of: 'amount', where: [{ key: 'flow', op: 'not', value: '수입' }] }] }),
    // 요리: 재료(유통기한이 date라 캘린더에 그대로 보인다), 레시피(재료 목록은 "이름 분량"을 쉼표로 이은 글, 본문은 조리 순서), 저녁 메뉴(그날의 추천과 결과), 장보기
    // 숨은 값: 재료의 endAt(다 쓰거나 버린 날), 레시피의 cooked(해 먹은 날들), 저녁 메뉴의 ing(재료 전체)와 use(사용한 재료의 id)와 tried(바꾸기 전 메뉴), 장보기의 from(넣은 저녁 메뉴의 id)
    k('food', '재료', '요리', 'none', ['pantry', 'calendar', 'table'], [p('cat', '분류', 'select', FOOD_CATS), p('store', '보관', 'select', STORES), p('qty', '수량', 'number'), p('unit', '단위', 'text'), p('date', '유통기한', 'date'), p('est', '유통기한 추정', 'check'), p('state', '상태', 'select', FOOD_STATES)]),
    k('recipe', '레시피', '요리', 'square', ['wall', 'table', 'list'], [p('ing', '재료', 'text'), p('src', '링크', 'text'), p('min', '시간(분)', 'number'), p('serves', '인분', 'number'), p('rating', '맛 점수', 'rating'), p('date', '최근에 만든 날짜', 'date'), TAGS],
      // 기본 계산 칸: 이 레시피로 요리를 마친 저녁 메뉴의 수
      { rollups: [{ key: 'ru-cooked', name: '해 먹은 횟수', from: 'dinner', link: { prop: 'recipe' }, fn: 'count', where: [{ key: 'state', op: 'is', value: '완료' }] }] }),
    k('dinner', '저녁 메뉴', '요리', 'none', ['list', 'calendar', 'table'], [DATE, p('state', '상태', 'select', DINNER_STATES), { key: 'recipe', name: '레시피', type: 'select', from: 'recipe' }, p('why', '고른 이유', 'text'), p('have', '집에 있는 재료', 'text'), p('buy', '사야 할 재료', 'text'), p('basic', '기본 양념', 'text'), p('min', '시간(분)', 'number'), p('serves', '인분', 'number'), p('rating', '맛 점수', 'rating')]),
    k('shop', '장보기', '요리', 'none', ['shop', 'table'], [p('qty', '수량', 'text'), p('done', '구매', 'check'), p('src', '메모', 'text'), p('date', '추가한 날', 'date')]),
    // 스크랩과 자료실은 제텔카스텐의 출처다. 연결 지도에서 메모, 책, 다른 자료와 이어진 모습을 본다(단계는 메모에만 둔다)
    k('clip', '스크랩', '지식', 'none', ['list', 'table', 'graph'], [p('src', '출처', 'text'), p('type', '유형', 'select', CLIP_TYPES), ...READING, ...KNOW_TAIL, DATE, TAGS, ...PARA_PROPS]),
    // 하루 한 문제: 문제(q), 정답(ans), 해설(sol)은 속성 목록에 없는 숨은 값이고, 본문은 내 답과 이유다. 해설은 답을 적은 뒤에만 연다
    k('quiz', '하루 한 문제', '지식', 'none', ['list', 'table', 'calendar', 'board'], [p('type', '분야', 'select', ['조건 추론', '수학 퍼즐', '확률과 통계', '추리논증', '기타']), p('level', '난이도', 'select', ['하', '중', '중상', '상']), p('status', '결과', 'select', ['풀기 전', '틀림', '부분 정답', '맞음']), p('miss', '놓친 점', 'text'), DATE, p('src', '출처', 'text')]),
    // 자료실: 모임의 레터와 기록, 내가 만든 교육자료처럼 묶음으로 쌓이는 자료. 본문에 내용을 담고 주소로 원본을 연다
    k('artifact', '자료실', '지식', 'none', ['list', 'table', 'board', 'graph'], [p('series', '묶음', 'select', ['독서 모임', '교육자료']), p('form', '형식', 'select', ['레터', '기록', '교육자료', '발표', '기타']), p('issue', '회차', 'text'), p('src', '주소', 'text'), ...READING, ...KNOW_TAIL, DATE, TAGS, ...PARA_PROPS]),
    // 사람과 장소: 사람과 장소 화면에서 이름을 기록으로 만들 때 쓰는 종류. 메뉴에는 기본으로 내놓지 않는다(pages.tsx의 OFF_MENU). 연락처나 생일 같은 칸은 두지 않는다(필요하면 사용자가 속성을 추가한다).
    // 이름 칸(relations.ts의 NAME_FIELDS)의 글자가 이 기록의 제목과 같으면 관계 색인이 잇는다
    k('person', '사람', '지식', 'none', ['table', 'list'], [p('tie', '관계', 'select', ['가족', '친구', '동료', '거래처', '기타']), p('org', '소속', 'text'), { key: 'gist', name: '한 줄 메모', type: 'text' }]),
    k('place', '장소', '지식', 'none', ['table', 'list'], [p('cat', '분류', 'select', ['식당', '카페', '여행지', '동네', '기타']), { key: 'gist', name: '한 줄 메모', type: 'text' }]),
    // 형식과 유형의 선택지는 docfiles.ts의 DOC_FORMS, DOC_TYPES와 같아야 한다(docs.test.ts가 견준다). 이 파일은 node가 바로 불러 쓰는 도구(도구/옵시디언.mjs 따위)가 있어 다른 파일을 불러오지 않는다
    // 파일(2026-12-01, docs.ts): 이 맥의 폴더에 있는 문서 하나가 기록 하나다. 설정에 넣은 폴더를 다리가 읽어 서버가 만든다(사용자가 직접 만들지 않는다). 메뉴에는 기록이 생긴 뒤에만 보인다(pages.tsx의 LAZY).
    // 제목은 파일 이름, 본문은 앞부분 발췌다. 주제는 키 tags라 태그 화면에, 사람은 키 people이라 사람과 장소 화면에 잡힌다. 지도(fmap)는 문서와 주제와 사람을 점으로 그린다(DocViews.tsx).
    // 숨은 값: fsrc(원본 파일의 경로와 크기, 고친 때, 내용 지문, 읽은 단계), flinks(이어진 문서), frefs(이어진 다른 기록), fauto(규칙과 클로드가 넣은 값)
    k('file', '파일', '지식', 'none', ['table', 'list', 'fmap'], [p('dir', '폴더', 'select', []), p('form', '형식', 'select', ['마크다운', '텍스트', '웹 문서', '워드', '파워포인트', '엑셀', '한글', 'PDF']), p('type', '유형', 'select', ['보고서', '회의록', '계획', '안내와 지침', '메모', '자료', '기록', '기타']), p('date', '수정일', 'date'), { key: 'gist', name: '한 줄 요약', type: 'text' }, p('tags', '주제', 'tags'), p('people', '사람', 'tags'), p('orgs', '조직', 'tags')]),
    k('meeting', '회의록', '업무', 'none', ['list', 'table', 'calendar'], [DATE, p('people', '참석', 'tags'), TAGS]),
    // 앱에서 클로드에게 보낸 요청과 클로드의 보고. 제목이 요청, 본문이 보고다
    // 결과(res, 2026-12-02): 요청이 어떻게 끝났는지. 서버가 보고를 받을 때 채운다(askres.ts. 선택지는 그곳의 ASK_RES와 같아야 한다). 할 수 없음만 모으면 도구가 없어 하지 못한 일의 목록이 된다
    k('ask', '클로드 요청', '클로드', 'none', ['list', 'table', 'board'], [p('status', '상태', 'select', ['대기', '진행 중', '확인 필요', '완료']), p('target', '대상', 'text'), DATE, p('res', '결과', 'select', ['처리함', '확인 필요', '할 수 없음'])]),
    // 작업 기록(2026-12-02, worklog.ts): 다른 폴더의 Claude Code 세션에서 클로드와 한 일. 세션이 서버의 /mcp/work로 넣는다. 제목이 한 일, 본문이 어떻게 했는지다.
    // 숨은 값: wdir(일한 폴더의 경로), wfiles(다룬 파일), wtasks(이은 할 일, 업무, 프로젝트), wdocs(다룬 파일 가운데 파일 기록). 클로드 요청처럼 두 공간에 보이고 기록이 생긴 뒤에만 메뉴에 나온다
    // 속성(2026-12-03, 사용자 요청: 태그 말고도 거르고 묶을 속성을): 유형과 상태(마지막이 완료라 isDone과 칸반이 통한다), 프로젝트(업무 공간의 프로젝트 제목. from이라 관계로 잡힌다), 산출물(만들거나 고친 파일의 이름. 서버가 다룬 파일에서 뽑는다), 조직, 파일 수. 선택지는 worklog.ts의 WORK_TYPES, WORK_STATUS와 같아야 한다(시험이 견준다)
    k('worklog', '작업 기록', '클로드', 'none', ['list', 'table', 'board', 'calendar'], [DATE, p('slot', '시간', 'text'), p('type', '유형', 'select', ['문서 작성', '분석과 계산', '자료 조사', '검토와 수정', '정리', '개발', '연락', '기타']), p('status', '상태', 'select', ['진행 중', '확인 필요', '완료']), { key: 'project', name: '프로젝트', type: 'select', options: [], from: 'wproject' }, p('dir', '폴더', 'text'), p('outs', '산출물', 'tags'), { key: 'gist', name: '한 줄 요약', type: 'text' }, p('people', '사람', 'tags'), p('orgs', '조직', 'tags'), TAGS, p('tool', '도구', 'select', ['Claude Code', 'Claude', '코덱스', '기타']), p('nfile', '파일 수', 'number')]),
  ];
}

export const WORKS = ['movie', 'book', 'music'];
export const today = (): string => { const d = new Date(); return ymd(d); };
export const ymd = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const parseD = (s: string): Date => new Date(s + 'T00:00:00');
export const fmt = (s?: string | null): string => { if (!s) return ''; const [, m, d] = s.split('-'); return `${+m}월 ${+d}일`; };
export const wday = (s: string): string => '일월화수목금토'[parseD(s).getDay()];
export const hashHue = (s: string): number => { let h = 0; for (const c of s) h = (h * 37 + c.charCodeAt(0)) % 360; return h; };
export const uid = (): string => (globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36));
export const isDone = (kind: Kind | undefined, rec: Rec): boolean => {
  const sp = kind?.props.find(x => x.key === 'status' && x.type === 'select');
  return !!sp && !!sp.options && rec.props.status === sp.options[sp.options.length - 1];
};

// 관계 속성의 값(기록 id)을 화면에 보일 제목으로. 지운 기록이나 모르는 id는 뺀다
export const relIds = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : typeof v === 'string' && v ? [v] : [];
// 옵시디언으로 보낼 때의 형태: 머리말에 속성, 아래에 본문. title을 주면 관계 속성의 id를 제목으로 적는다
export function toMarkdown(rec: Rec, kind: Kind | undefined, title?: (id: string) => string | undefined): string {
  const y: [string, any][] = [['종류', kind?.name ?? rec.kind], ['제목', rec.title]];
  for (const pr of kind?.props ?? []) {
    const v = rec.props[pr.key];
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) continue;
    if (pr.type === 'rel') { const ts = relIds(v).map(id => title?.(id)).filter(Boolean); if (ts.length) y.push([pr.name, '[' + ts.map(t => `[[${t}]]`).join(', ') + ']']); continue; }
    y.push([pr.name, pr.type === 'tags' ? '[' + v.join(', ') + ']' : v]);
  }
  y.push(['id', rec.id]);
  y.push(['수정', new Date(rec.updatedAt).toISOString()]);
  return `---\n${y.map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n\n${rec.body || ''}\n`;
}
// 본문 안의 [[제목]] 연결
export const linkTitles = (body: string): string[] => [...new Set([...body.matchAll(/\[\[([^\]\n]+)\]\]/g)].map(m => m[1].trim()))];

// 받침에 따라 조사를 골라 붙인다: josa('식비', '으로')는 '식비로', josa('책', '을')은 '책을'. 한글로 끝나지 않으면 '(으)로'처럼 둘 다 적는다
const JOSA: Record<string, [string, string, string]> = { 으로: ['으로', '로', '(으)로'], 을: ['을', '를', '을(를)'], 은: ['은', '는', '은(는)'], 이: ['이', '가', '이(가)'] };
export function josa(word: string, kind: '으로' | '을' | '은' | '이'): string {
  const last = word.trim().slice(-1), [a, b, both] = JOSA[kind];
  // 숫자로 끝나면 읽는 소리(영 일 이 삼 사 오 육 칠 팔 구)의 받침을 따른다
  const digit = '0123456789'.indexOf(last);
  const c = (digit >= 0 ? '영일이삼사오육칠팔구'[digit] : last).charCodeAt(0) - 0xac00;
  if (!(c >= 0 && c < 11172)) return word + both;
  const jong = c % 28;
  return word + (jong === 0 || (kind === '으로' && jong === 8) ? b : a);
}
export const won = (n: number): string => Math.round(n).toLocaleString('ko-KR') + '원';
// 가계부의 숨은 값 nob: 예산에 넣지 않는 지출(카드 문자 가져오기에서 「예산에 포함」을 끈 번호의 지출, pull.ts). 가계부에는 보이되
// 가계부 화면의 월 합계와 예산과 분류별 지출, 오늘 화면의 지출, 인사이트, 시뮬레이션에서 뺀다. 표의 합계 줄과 여행 경비, 고정 지출의 짝은 빼지 않는다(보이는 줄을 그대로 센다)
export const NOB = 'nob';
// 미분류(2026-12-01, 사용자 요청): 카드 문자나 카드 내역 파일로 들어오며 분류를 맞히지 못해 기타로 둔 지출의 숨은 값. 분류를 고치면 미분류로 보지 않는다
export const CATQ = 'catq';
// 확인 전(2026-12-01 밤): catq의 값은 앱이 짐작한 분류다(처음 넣었을 때의 값 true는 기타). 분류가 그 값 그대로면 확인 전이고, 사용자가 분류를 바꾸면 저절로 풀리며 확인을 누르면 false로 둔다
export const guessedCat = (r: Rec): string | null => { const q = r.props[CATQ]; return q === true ? '기타' : typeof q === 'string' && q ? q : null; };
export const toReview = (r: Rec): boolean => { const g = guessedCat(r); return g != null && !r.deleted && r.props.flow !== '수입' && (r.props.cat || '기타') === g; };
export const uncat = (r: Rec): boolean => toReview(r) && (r.props.cat || '기타') === '기타';
export const inBudget = (r: Rec): boolean => r.props.flow !== '수입' && !r.props[NOB];
export const NOB_OFF: Filter = { key: NOB, op: 'off', value: '' };
