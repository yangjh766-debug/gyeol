// 업무 공간: 운영 데스크의 프로젝트, 회사, 업무, 결정 기록, 반복 업무를 종류로 받는다. 화면과 서버가 함께 쓴다.
// 이미 업무 공간을 만든 사람의 종류는 저장된 것을 쓰고, 새 판에서 생긴 속성과 상태는 workday.ts의 upgradeWorkKind가 채운다
import { Kind, Prop, PropType } from './model';
import { addDays } from './chores';
import { packPlan } from './workday';

const p = (key: string, name: string, type: PropType, options?: string[], from?: string): Prop => ({ key, name, type, ...(options ? { options } : {}), ...(from ? { from } : {}) });
export function workKinds(now = Date.now()): Kind[] {
  const tags = p('tags', '태그', 'tags'), base = { cover: 'none' as const, space: 'work' as const, group: '업무', updatedAt: now };
  return [
    { ...base, id: 'wtask', name: '업무', views: ['quad', 'board', 'table', 'calendar'], quad: ['즉시 실행', '계획 수립', '위임', '제거'], quadNote: ['중요하고 긴급한 일', '중요하지만 긴급하지 않은 일', '긴급하지만 중요하지 않은 일', '중요하지도 긴급하지도 않은 일'],
      props: [p('imp', '중요', 'check'), p('urg', '긴급', 'check'), p('status', '상태', 'select', ['대기', '진행 중', '검토 대기', '회신 대기', '완료']),
        // 회신 대기: 기다리는 상대와 요청한 날. 며칠째 기다리는지는 요청한 날로 센다
        p('waitWho', '기다리는 상대', 'text'), p('asked', '요청한 날', 'date'), p('proj', '프로젝트', 'select', [], 'wproject'), p('who', '담당', 'select', ['나', '클로드', '팀', '외부']), p('date', '기한', 'date'), tags] },
    // 시작일(start, 2026-12-01): 캘린더 화면이 시작일부터 마감까지를 막대로 그린다. 비어 있으면 마감만 보인다
    { ...base, id: 'wproject', name: '프로젝트', views: ['board', 'table', 'calendar'], props: [p('status', '단계', 'select', ['검토', '진행', '마무리', '종료']), p('start', '시작일', 'date'), p('date', '마감', 'date'), p('org', '회사', 'select', [], 'worg'), tags],
      // 기본 계산 칸: 프로젝트마다 남은 업무 수와 완료율
      rollups: [{ key: 'ru-open', name: '남은 업무', from: 'wtask', link: { prop: 'proj' }, fn: 'count', where: [{ key: 'status', op: 'not', value: '@done' }] }, { key: 'ru-rate', name: '완료율', from: 'wtask', link: { prop: 'proj' }, fn: 'rate' }] },
    { ...base, id: 'worg', name: '회사', views: ['table', 'list'], props: [p('role', '구분', 'select', ['투자사', '거래처', '자문사', '관계사', '기타']), p('person', '담당자', 'text'), tags] },
    { ...base, id: 'wdecision', name: '결정 기록', views: ['list', 'table'], props: [p('proj', '프로젝트', 'select', [], 'wproject'), p('date', '날짜', 'date'), tags] },
    // 반복 업무 묶음: 항목은 본문의 목록 줄("- 항목, 3일, 담당")로 적는다. 대상 기간이 지난 기간이면 업무 제목에 앞 기간의 이름이 붙는다(월 결산)
    { ...base, id: 'wpack', name: '반복 업무', views: ['list', 'table'], props: [p('cycle', '주기', 'select', ['매월', '매주']), p('of', '대상 기간', 'select', ['이번 기간', '지난 기간']), p('proj', '프로젝트', 'select', [], 'wproject'), p('auto', '자동 시작', 'check'), tags] },
  ];
}
// 예시 데이터. 회사와 사람은 모두 지어낸 것이고 실제 일이 아니다
export const CLOSE_PACK = `매월 1일을 기준일로, 지난달 결산을 아래 순서로 진행합니다. 목록 한 줄이 업무 하나이고 "항목, 기준일에서 며칠 뒤, 담당" 순서로 적습니다.

- 은행 잔액과 장부 대사, 1일, 팀
- 매출 마감과 매출채권 대사, 2일, 팀
- 매입 마감과 미지급금 대사, 2일, 팀
- 법인카드 사용 내역 정리, 3일, 팀
- 재고 실사 결과 반영, 3일, 팀
- 선급비용과 미지급비용 정리, 4일, 나
- 감가상각비 계상, 4일, 클로드
- 급여와 4대보험 대사, 4일, 팀
- 부가세 예수금과 대급금 대사, 5일, 팀
- 시산표 검토, 6일, 나
- 월 결산 보고서 작성, 7일, 나
- 경영진 보고, 8일, 나
`;
export const WEEKLY_PACK = `한 주의 첫날을 기준일로, 지난주 숫자를 모아 보고합니다.

- 지난주 매출과 수금 실적 취합, 0일, 팀
- 자금 일보와 주간 자금 계획 정리, 0일, 나
- 이번 주 지급 예정 목록 확인, 1일, 팀
- 주간 보고서 작성, 1일, 나
- 경영 회의 보고, 2일, 나
`;
export function workSamples(T: string): { kind: string; title: string; body: string; props: Record<string, any>; id?: string }[] {
  const d = (n: number) => addDays(T, n);
  const org = (title: string, role: string, person: string, body = '') => ({ kind: 'worg', title, body, props: { role, person, tags: [] } });
  const proj = (title: string, status: string, date: string, o: string | null, body = '', start: string | null = null) => ({ kind: 'wproject', title, body, props: { status, start, date, org: o, tags: [] } });
  const task = (title: string, imp: boolean, urg: boolean, status: string, pr: string | null, who: string, date: string | null, body = '', extra: Record<string, any> = {}) => ({ kind: 'wtask', title, body, props: { imp, urg, status, proj: pr, who, date, tags: [], ...extra } });
  return [
    org('A회계법인', '자문사', '김 이사', '결산 검토와 세무 조정을 맡는다.'), org('B벤처스', '투자사', '박 심사역', '시리즈 B 주관 검토 중.'), org('C물류', '거래처', '이 팀장'), org('D패키지', '거래처', '최 과장'),
    proj('11월 결산', '진행', d(6), 'A회계법인', '마감 순서: 매출과 채권, 재고, 고정자산, 비용 귀속, 보고.', d(-3)), proj('시리즈 B 투자 유치', '진행', d(40), 'B벤처스', '실사 질의 대응과 재무 모델 갱신.', d(-20)),
    proj('물류센터 이전 검토', '검토', d(25), 'C물류'), proj('내년 사업계획', '검토', d(18), null, '', d(9)),
    // 끝난 프로젝트: 이 프로젝트에 속한 메모가 있으면 PARA 화면이 보관으로 옮기기를 제안한다
    proj('10월 결산', '종료', d(-18), 'A회계법인', '10월 결산을 마치고 경영진에 보고했다.'),
    task('매출채권 연령 분석 검토', true, true, '진행 중', '11월 결산', '나', d(1), '90일 넘은 채권 세 건의 회수 계획을 영업에 확인한다.'),
    task('재고 실사 차이 원인 확인', true, true, '대기', '11월 결산', '팀', d(2)),
    task('투자자 질의 답변 초안', true, true, '검토 대기', '시리즈 B 투자 유치', '클로드', d(1), '클로드가 쓴 초안을 검토한다. 7번 질의는 기준을 정해야 한다.'),
    task('감가상각비 명세 대조', true, false, '대기', '11월 결산', '클로드', d(4)),
    task('재무 모델 월별 가정 갱신', true, false, '진행 중', '시리즈 B 투자 유치', '나', d(9)),
    task('물류 견적 세 곳 비교표', true, false, '대기', '물류센터 이전 검토', '클로드', d(7)),
    task('임차 계약 해지 조건 확인', true, false, '회신 대기', '물류센터 이전 검토', '외부', d(12), '## 회신 기록\n- 임대인 측에 해지 통보 기한과 원상복구 범위를 물었다.\n', { waitWho: 'E빌딩관리', asked: d(-6) }),
    task('부서별 예산 요청 취합', true, false, '진행 중', '내년 사업계획', '팀', d(10)),
    task('실사 자료 목록 정리', false, true, '회신 대기', '시리즈 B 투자 유치', '외부', d(3), '', { waitWho: '박 심사역', asked: d(-2) }),
    // 회신 대기의 상대가 개인 공간의 일기와 회의록에도 나오는 사람(민준)이라 사람과 장소 화면에서 한자리에 모인다
    task('견적 비교 기준 의견 회신', false, false, '회신 대기', '물류센터 이전 검토', '팀', d(4), '견적 비교표에 넣을 기준(단가, 이전 일정, 보관 면적)을 민준에게 물었다.', { waitWho: '민준', asked: d(-1) }),
    task('외부감사 계약서 날인본 회신', true, false, '회신 대기', null, '외부', d(5), '', { waitWho: 'A회계법인', asked: d(-4) }),
    task('법인카드 한도 조정 요청 회신', false, true, '대기', null, '나', d(0)),
    task('구독 서비스 계정 정리', false, false, '대기', null, '나', null),
    task('10월 결산 보고', true, false, '완료', '11월 결산', '나', d(-12)),
    { kind: 'wdecision', title: '재고 평가는 이동평균법을 유지한다', body: '선입선출법으로 바꾸는 안을 검토했으나 올해는 유지한다. 이유: 원가 변동이 작고, 바꾸면 전기 비교 수치를 다시 만들어야 한다.', props: { proj: '11월 결산', date: d(-3), tags: ['회계 정책'] } },
    { kind: 'wdecision', title: '물류 이전은 견적 세 곳을 받은 뒤 정한다', body: '한 곳 견적만으로 정하지 않는다. 비교표가 나오면 다시 논의한다.', props: { proj: '물류센터 이전 검토', date: d(-1), tags: [] } },
    // 프로젝트를 [[제목]]으로 가리키는 회의록: 프로젝트 화면의 회의록에 보인다
    { kind: 'meeting', title: '11월 결산 진행 점검', body: '[[11월 결산]] 진행 상황을 점검했다.\n\n## 결정\n- 재고 실사 차이는 이번 주 안에 원인을 확인한다\n\n## 할 일\n- 매출채권 연령 분석 검토\n\n## 메모\n- 90일 넘은 채권 세 건은 영업과 따로 확인한다\n', props: { date: T, people: ['김 이사', '이 팀장'], tags: ['업무'] } },
    ...packSamples(T),
    { kind: 'ask', title: '투자자 질의 답변 초안 작성', body: '7번 질의의 재고 회전일수는 기준이 둘입니다. 기말 재고로 계산하는 방식과 평균 재고로 계산하는 방식 가운데 어느 쪽으로 답할지 정해 주세요. 정해 주시면 나머지 답변과 숫자를 맞추겠습니다.', props: { status: '확인 필요', target: '투자자 질의 답변 초안', targetId: null, date: T } },
  ];
}

// 반복 업무의 예시: 월 결산(이번 달을 이미 시작해 진행률이 보인다)과 주간 보고(아직 시작하지 않아 시작 버튼이 보인다)
function packSamples(T: string): { kind: string; title: string; body: string; props: Record<string, any>; id?: string }[] {
  const close = { id: 'sample-pack-close', kind: 'wpack', title: '월 결산', body: CLOSE_PACK, props: { cycle: '매월', of: '지난 기간', proj: null, auto: false, tags: ['결산'] } };
  const weekly = { id: 'sample-pack-weekly', kind: 'wpack', title: '주간 보고', body: WEEKLY_PACK, props: { cycle: '매주', of: '지난 기간', proj: null, auto: false, tags: [] } };
  const run = packPlan({ ...close, photos: [], createdAt: 0, updatedAt: 0, owner: 'me', space: 'home' }, T, 0, []).add
    .map(x => ({ ...x, props: { ...x.props, status: x.props.date < T ? '완료' : x.props.date === T ? '진행 중' : '대기' } }));
  return [close, weekly, ...run];
}
