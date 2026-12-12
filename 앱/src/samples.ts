// 처음 열었을 때 화면을 가늠해 볼 수 있게 넣는 예시 기록. 모두 예시 표시가 붙어 있어 설정에서 한 번에 지울 수 있다.
import { addDays, rollToRest } from './chores';
import { builtinKinds, Kind, parseD, Prop, today } from './model';
import { parseRule, Rule } from './rules';
import { RecInput } from './store';
import type { Agenda } from './plan';
import type { FixedCost, Routine } from './prefs';
import { firstFrom, repOf } from './repeat';
import type { RawSms } from './cardsms';
import type { RawNote } from './notesdb';
import type { InItem } from './inbound';

type In = RecInput & { kind: string; id?: string };
// 여행일지 예시(제주 3박 4일)가 며칠 전인지, 그리고 샘플 판만 붙이는 예시 사진(실제 그림이 없는 id와 찍은 때. 여행일지가 그려 넣은 그림으로 보여 준다)
const TRIP_AGO = 38;
export function sampleTripShots(T = today()): { title: string; shots: [string, { at: number; v?: 1 }][] }[] {
  const day = (i: number) => addDays(T, -(TRIP_AGO - i)), jshot = (i: number, n: number, h: number, m: number, v = false): [string, { at: number; v?: 1 }] => [`pa-5A3B${i}C${n}D-11E${n}-4F${i}2-8A${n}B-C0FFEE00${i}${n}A1`, { at: new Date(`${day(i)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`).getTime(), ...(v ? { v: 1 as const } : {}) }];
  return [{ title: '제주 1일차', shots: [jshot(0, 1, 11, 40), jshot(0, 2, 13, 5), jshot(0, 3, 15, 20), jshot(0, 4, 17, 48, true), jshot(0, 5, 17, 55), jshot(0, 6, 19, 30)] },
    { title: '제주 2일차', shots: [jshot(1, 1, 10, 15), jshot(1, 2, 12, 30), jshot(1, 3, 16, 10)] },
    { title: '제주 3일차', shots: [jshot(2, 1, 6, 50), jshot(2, 2, 7, 5), jshot(2, 3, 9, 40), jshot(2, 4, 12, 20), jshot(2, 5, 14, 0, true), jshot(2, 6, 15, 30), jshot(2, 7, 18, 10)] }];
}
// 날짜(YYYY-MM-DD)의 다음 주 수요일(한 주는 월요일부터)
const nextWed = (day: string) => { const w = parseD(day).getDay(); return addDays(day, 7 - ((w + 6) % 7) + 2); };
export function sampleRecs(): In[] {
  const T = today(), d = (n: number) => addDays(T, -n);
  const w = (kind: string, title: string, by: string, year: number, rating: number | null, status: string, date: string | null, tags: string[] = [], body = ''): In => ({ kind, title, body, props: { by, year, rating, status, date, tags } });
  const list: In[] = [
    w('movie', '퍼펙트 데이즈', '빔 벤더스', 2023, 4.5, '완료', d(0), ['일상', '도쿄'], '같은 하루를 반복하는 사람의 얼굴이 오래 남는다.'),
    w('movie', '듄: 파트 2', '드니 빌뇌브', 2024, 4, '완료', d(15), ['SF']), w('movie', '패스트 라이브즈', '셀린 송', 2023, 4.5, '완료', d(35), ['인연']),
    w('movie', '헤어질 결심', '박찬욱', 2022, 5, '완료', d(77), ['다시 봄'], '마침내.'), w('movie', '추락의 해부', '쥐스틴 트리에', 2023, 4, '완료', d(91), ['법정']),
    w('movie', '존 오브 인터레스트', '조너선 글레이저', 2023, null, '예정', null), w('movie', '서브스턴스', '코랄리 파르자', 2024, null, '예정', null),
    { ...w('book', '소년이 온다', '한강', 2014, null, '진행 중', null, ['한국 소설'], '3장까지. 천천히 읽게 된다.'), props: { by: '한강', year: 2014, rating: null, status: '진행 중', date: null, tags: ['한국 소설'], prio: '높음', gist: '한 사람씩 다른 목소리로 이어지는 이야기' } }, w('book', '작별하지 않는다', '한강', 2021, 5, '완료', d(57), ['한국 소설']),
    w('book', '이처럼 사소한 것들', '클레어 키건', 2021, 4.5, '완료', d(21), ['소설'], '짧아서 두 번 읽었다.'), w('book', '스토너', '존 윌리엄스', 1965, 5, '완료', d(161), ['소설']),
    w('book', '불변의 법칙', '모건 하우절', 2023, 3.5, '완료', d(196), ['경제']), { ...w('book', '사피엔스', '유발 하라리', 2011, null, '예정', null, ['역사']), props: { by: '유발 하라리', year: 2011, rating: null, status: '예정', date: null, tags: ['역사'], prio: '보통' } },
    w('music', '12', '사카모토 류이치', 2023, 4.5, '완료', d(0), ['피아노']), w('music', 'TEAM BABY', '검정치마', 2017, 5, '완료', d(27), ['밤']),
    w('music', 'Bewitched', 'Laufey', 2023, 4, '완료', d(49), ['재즈']), w('music', 'Get Up', 'NewJeans', 2023, 4, '진행 중', null), w('music', 'Kind of Blue', 'Miles Davis', 1959, null, '예정', null, ['재즈']),
    // 관계 제안의 예: 클로드가 이 일기에서 처음 보는 사람과 약속을 찾아 둔 것(결재함에 올라온다). 약속의 날짜는 일기 날짜의 다음 주 수요일이다
    { kind: 'diary', title: '첫눈이 온 금요일', body: '퇴근길에 눈이 오기 시작했다. 우산 없이 조금 걸었다. 편의점 앞에서 지호를 우연히 만났다. 따뜻한 캔커피를 하나씩 들고 눈 쌓이는 소리를 들었다. 다음 주 수요일에 같이 점심을 먹기로 했다.', props: { date: d(2), tags: ['겨울'], sug: [{ t: 'person', name: '지호', by: 'claude' }, { t: 'todo', name: '지호와 점심', by: 'claude', date: nextWed(d(2)), quote: '다음 주 수요일에 같이 점심을 먹기로 했다' }] } },
    { kind: 'diary', title: '제주, 바람이 좋았다', body: '협재에서 해 지는 걸 끝까지 봤다. 바람이 세서 말이 잘 안 들렸는데 그게 오히려 좋았다.', props: { date: d(7), tags: ['여행'] } },
    { kind: 'diary', title: '느린 아침 식탁', body: '늦게 일어나 커피를 내리고 토스트를 구웠다. 아무 계획 없는 일요일이 얼마 만인지. 저녁에는 하윤이랑 동네 국숫집에 갔다.', props: { date: d(14), tags: ['집'] } },
    { kind: 'diary', title: '북촌 산책', body: '민준이랑 북촌 골목을 걸었다. 은행잎이 거의 다 떨어졌다. 골목 끝 책방에서 [[이처럼 사소한 것들]]을 샀다.', props: { date: d(21), people: ['민준'], tags: ['산책'] } },
    { kind: 'meeting', title: '기록 앱 기획 회의', body: '## 결정\n- 쓰는 기기는 **맥, 아이폰, 아이패드**\n- 혼자 쓰는 도구로 시작하고 공유는 링크부터\n- 세팅 없이 처음부터 완성된 화면을 기본으로\n\n## 할 일\n- [x] 한글 입력, 만 건, 기기 두 대 시험\n- [ ] 화면 눌러 보고 느낌 전하기\n\n## 메모\n> 노션에서 아쉬웠던 점은 느리다는 것과 세팅에 품이 든다는 것.\n\n서연도 잠깐 들어와 아이패드 화면 의견을 냈다. [[기록이 꾸준해지려면]]에 이어서 적는다.', props: { date: d(0), people: ['나', '클로드', '김민준'], tags: ['기록 앱'] } },
    // 사람과 장소: 민준은 일기(만난 사람), 회의록(참석), 할 일(담당), 여행(동행), 업무 공간의 회신 대기(기다리는 상대)에 함께 나온다. 기획 회의의 김민준은 사람과 장소 화면에서 합치기를 제안받는 이름이다
    // 회의 정리의 예: 정리를 마친 회의록 하나와 거기서 나온 할 일 셋(담당과 기한이 빈 것 포함). 할 일의 숨은 값 meet이 회의록을 가리킨다
    { kind: 'meeting', id: 'sample-meeting-1', title: '기록 앱 1차 점검 회의', body: '> **회의 요약** 아이폰에서 쓰는 방법과 가계부 분류를 점검했습니다. 홈 화면 추가 안내를 먼저 쓰기로 했고, 백업 파일로 되살려 보는 일은 담당을 정하지 못했습니다.\n\n## 결정\n- 아이폰은 홈 화면에 추가해서 쓴다\n- 가계부 분류는 열두 개를 넘기지 않는다\n\n## 할 일\n- 홈 화면 추가 안내 쓰기(나, 이번 주 안에)\n- 가계부 분류 이름 다시 정하기(민준)\n- 백업 파일로 되살려 보기\n\n## 다음에 다시 볼 것\n- 사진을 백업에 넣을지', props: { date: d(3), people: ['나', '민준'], tags: ['기록 앱'], tidied: 1 } },
    ...([['홈 화면 추가 안내 쓰기', '진행 중', '나', addDays(T, 4)], ['가계부 분류 이름 다시 정하기', '할 일', '민준', null], ['백업 파일로 되살려 보기', '할 일', null, null]] as [string, string, string | null, string | null][])
      .map(([title, status, who, date], i): In => ({ kind: 'todo', id: 'sample-todo-m' + i, title, body: '회의: [[기록 앱 1차 점검 회의]]', props: { imp: false, urg: false, status, who, date, tags: ['기록 앱'], meet: 'sample-meeting-1' } })),
    // 메모: 제텔카스텐의 네 단계(임시, 문헌, 영구, 구조)가 서로 연결된 모습. 연결되지 않은 영구 메모 하나와 오래된 임시 메모 하나는 인사이트의 고아 메모로 잡힌다
    { kind: 'note', title: '기록이 꾸준해지려면', body: '남기는 데 드는 동작이 두 번을 넘으면 안 쓰게 된다. 꾸미는 일이 기록을 대신하지 않게 한다. [[유리 질감은 탐색 층에만]]\n\n근거는 [[입력은 두 번 안에 끝낸다]]에 적었다.', props: { stage: '영구', prio: '높음', gist: '입력 동작이 두 번을 넘지 않게 한다', date: d(1), tags: ['기록 앱', '습관'] } },
    { kind: 'note', title: '유리 질감은 탐색 층에만', body: '본문과 표는 불투명한 면에 둔다. 유리 위 글자는 가장 복잡한 배경에서도 읽혀야 한다.', props: { stage: '영구', date: d(0), tags: ['디자인', '기록 앱'] } },
    { kind: 'note', title: '한강 소설을 읽는 순서', body: '[[작별하지 않는다]]를 먼저 읽고 [[소년이 온다]]로 넘어왔다. 반대로 읽었다면 어땠을까.', props: { stage: '영구', date: d(55), tags: ['독서'] } },
    { kind: 'note', title: '입력은 두 번 안에 끝낸다', body: '기록 하나를 남기는 데 누르는 횟수가 두 번을 넘으면 미루게 된다. 빠른 입력 한 줄이 기본이고, 속성은 나중에 채워도 된다.\n\n[[로컬 우선 소프트웨어 메모]]의 기다림 없는 화면과 같은 이야기다.', props: { stage: '영구', date: d(4), tags: ['기록 앱', '습관'] } },
    { kind: 'note', title: '로컬 우선 소프트웨어 메모', body: '출처: [[로컬 우선 소프트웨어]]\n\n- 기기에 있는 사본이 원본이면 기다림 표시가 필요 없다\n- 서비스가 사라져도 기록은 남는다\n- 여러 기기는 나중에 맞추면 된다', props: { stage: '문헌', date: d(5), tags: ['기록 앱', '구조'] } },
    { kind: 'note', title: '이처럼 사소한 것들 메모', body: '출처: [[이처럼 사소한 것들]] (클레어 키건)\n\n> 가장 힘든 일은 하지 않은 일을 안고 사는 것이다.\n\n주인공은 큰 결심을 하지 않는다. 눈앞의 한 사람을 지나치지 않았을 뿐이다.', props: { stage: '문헌', date: d(20), tags: ['독서'] } },
    { kind: 'note', title: '사소한 선택이 사람을 만든다', body: '사람은 큰 결심보다 날마다의 작은 선택으로 정해진다. [[이처럼 사소한 것들 메모]]의 주인공도, [[스토너]]도 그렇다.\n\n[[반복되는 하루의 힘]]과 이어진다.', props: { stage: '영구', date: d(18), tags: ['독서', '습관'] } },
    { kind: 'note', title: '퍼펙트 데이즈 메모', body: '출처: [[퍼펙트 데이즈]] (빔 벤더스)\n\n같은 하루를 되풀이하지만 날마다 나뭇잎 사이의 빛이 다르다. 주인공은 그 차이를 사진으로 찍어 둔다.', props: { stage: '문헌', date: d(0), tags: ['일상'] } },
    { kind: 'note', title: '반복되는 하루의 힘', body: '같은 일을 되풀이하는 하루가 지루하지 않으려면 그날의 작은 차이를 적어 두면 된다. [[퍼펙트 데이즈 메모]]에서 얻은 생각이고, [[기록이 꾸준해지려면]]의 이유이기도 하다.', props: { stage: '영구', date: d(0), tags: ['일상', '습관'] } },
    { kind: 'note', title: '예산은 속도로 본다', body: '남은 돈이 아니라 쓰는 속도를 본다. 달의 절반이 지났을 때 예산의 절반을 넘겼는지가 먼저다.', props: { stage: '영구', prio: '높음', gist: '예산은 남은 돈보다 쓰는 속도로 본다', date: d(12), tags: ['가계부'] } },
    { kind: 'note', title: '기록 앱 구조 메모', body: '## 원칙\n- [[기록이 꾸준해지려면]]\n- [[입력은 두 번 안에 끝낸다]]\n- [[유리 질감은 탐색 층에만]]\n\n## 읽은 것\n- [[로컬 우선 소프트웨어 메모]]\n- [[기록 앱 기획 회의]]', props: { stage: '구조', date: d(2), tags: ['기록 앱'] } },
    // 업무 공간 예시의 프로젝트와 이어진 메모: 하나는 진행 중인 11월 결산, 하나는 끝난 10월 결산(PARA 화면이 보관으로 옮기기를 제안한다)
    { kind: 'note', title: '결산 일정은 거꾸로 짠다', body: '보고일에서 거꾸로 세어 마감 순서를 정한다. [[11월 결산]]도 경영진 보고일부터 거꾸로 일정을 잡았다.', props: { stage: '영구', date: d(6), tags: ['결산'] } },
    { kind: 'note', title: '10월 결산에서 배운 것', body: '재고 실사 차이는 마감 전 주에 미리 맞춰 둔다. 마감 주에 찾으면 보고가 밀린다.', props: { stage: '영구', date: d(15), tags: ['결산'] } },
    // 태그 제안의 예(sweep.ts): 주기 정리가 태그 없는 기록을 읽고 올려 둔 것처럼 지어 넣은 제안(숨은 값 tagSug). 결재함에 「태그 제안 3건」 묶음으로 보인다. 아래의 메모 둘과 할 일 「여행 짐 싸기」
    { kind: 'note', title: '태그는 세 개까지만?', body: '고를 것이 많으면 안 붙이게 된다. 기록이 꾸준해지려면 태그도 적어야 하지 않을까.', props: { stage: '임시', date: d(2), tags: [], tagSug: ['기록 앱', '습관'] } },
    { kind: 'note', title: '보기마다 정렬을 기억하기', body: '표에서 고른 정렬이 다른 화면에 다녀오면 풀리는 것이 불편했다.', props: { stage: '임시', date: d(3), tags: ['기록 앱'] } },
    { kind: 'note', title: '아침 산책 때 든 생각', body: '민준이랑 걷다가 든 생각. 걷는 동안에는 메모를 못 하니 돌아와서 한 줄만 적는다. 스토너를 다시 읽고 싶어졌다.', props: { stage: '임시', date: d(9), tags: [], tagSug: ['산책', '독서'] } },
    { kind: 'note', title: '서점에서 찾아볼 책', body: '클레어 키건의 다른 소설, 모건 하우절의 새 책.', props: { stage: '임시', date: d(17), tags: ['독서'] } },
    // 수신함: 빠른 입력이 종류를 알 수 없었던 글
    { kind: 'inbox', title: '민준 생일 선물 알아보기', props: { date: d(0), tags: [] } },
    { kind: 'inbox', title: '보기마다 기본 정렬을 정해 두면 어떨까', props: { date: d(0), tags: [] } },
    { kind: 'inbox', title: '겨울 코트 드라이 맡길 곳', props: { date: d(1), tags: [] } },
    // 스크랩과 자료실끼리 이어진 것도 연결 지도에 보인다. 메모가 연결하지 않은 스크랩에는 "메모로 옮기지 않음" 표시가 붙는다
    { kind: 'clip', title: '충돌 없이 합치는 자료 구조', body: '여러 기기에서 따로 고친 내용을 나중에 합쳐도 어긋나지 않게 하는 방법을 정리한 글. [[로컬 우선 소프트웨어]]의 바탕이 되는 기술이다.', props: { src: 'https://crdt.tech/', type: '글', by: 'crdt.tech', status: '읽음', prio: '보통', gist: '따로 고친 내용을 나중에 합쳐도 어긋나지 않는 자료 구조', date: d(3), tags: ['기록 앱', '구조'] } },
    { kind: 'clip', title: '제텔카스텐 입문', body: '메모 하나에 생각 하나를 적고 메모끼리 연결하는 방법을 소개한 글. 자료실의 [[메모 정리법 교육자료]]에 넣을 내용이다.', props: { src: 'https://zettelkasten.de/introduction/', type: '글', by: 'zettelkasten.de', status: '읽는 중', prio: '높음', gist: '메모 하나에 생각 하나, 메모끼리 연결한다', date: d(6), tags: ['메모', '습관'] } },
    { kind: 'clip', title: '예산을 속도로 보는 법', body: '남은 금액보다 쓰는 속도를 먼저 보라는 글.', props: { src: 'https://example.com/budget-pace', type: '글', status: '읽음', prio: '보통', gist: '남은 금액보다 쓰는 속도를 먼저 본다', date: d(13), tags: ['가계부'] } },
    { kind: 'artifact', title: '메모 정리법 교육자료', body: '팀에 소개한 메모 정리법. 임시 메모, 문헌 메모, 영구 메모의 차이와 연결하는 법을 다룬다.', props: { series: '교육자료', form: '교육자료', issue: null, src: null, by: '나', prio: '보통', gist: '임시, 문헌, 영구 메모의 차이와 연결하는 법', date: d(8), tags: ['메모'] } },
    { kind: 'clip', title: '로컬 우선 소프트웨어', body: '기기에 있는 사본을 원본으로 두면 기다림 표시가 필요 없고, 서비스가 사라져도 기록이 남는다는 글.', props: { src: 'https://www.inkandswitch.com/essay/local-first/', type: '논문', by: 'Ink & Switch', status: '읽음', prio: '높음', gist: '기기의 사본을 원본으로 두는 소프트웨어', date: d(0), tags: ['기록 앱', '구조'] } },
    // 아직 읽지 않은 스크랩: 지식 표의 읽을 것과 메모로 옮기지 않은 스크랩 보기에 보인다
    { kind: 'clip', title: '월 결산을 닷새로 줄인 이야기', body: '재무팀 세미나 발표 영상. 마감 순서를 거꾸로 짜는 법을 다룬다고 해서 담아 두었다.', props: { src: 'https://www.youtube.com/watch?v=sample-close', type: '영상', by: '재무팀 세미나', status: '읽을 것', prio: '높음', gist: null, date: d(2), tags: ['결산'] } },
    { kind: 'clip', title: '숫자로 말하는 팀', body: '', props: { src: 'https://podcasts.apple.com/kr/podcast/sample', type: '팟캐스트', by: '어느 재무 팟캐스트', status: '읽을 것', prio: '보통', gist: null, date: d(4), tags: ['업무'] } },
    // 기록 안의 표의 예(지어낸 모임): 자료실 기록 둘이 같은 칸 구성의 "회차별 자료" 표를 쓰고, 줄은 기록마다 따로 보인다. 줄 본문의 [[제목]]은 연결 지도에서 부모 기록의 점에 이어진다
    ...sampleTableRecs(d),
    // 사람과 장소 화면에서 이름을 기록으로 만든 예: 만난 사람과 동행에 적힌 민준, 여행지 제주
    { kind: 'person', id: 'sample-person-1', title: '민준', body: '대학 때부터 친구. 산책과 여행을 자주 같이 간다.', props: { tie: '친구', org: '디자인 스튜디오', gist: '북촌 산책과 제주 여행을 같이 간 친구' } },
    { kind: 'place', title: '제주', body: '애월은 바다 앞 카페가 많고, 성산은 아침 일찍 가야 덜 붐빈다.', props: { cat: '여행지', gist: '세 번 다녀온 곳' } },
    ...([['화면 눌러 보고 느낌 전하기', 1, 1, '진행 중', addDays(T, 1), ['기록 앱']], ['월말 보고 자료 초안', 1, 1, '할 일', addDays(T, 2), ['업무']], ['한글 입력 시험', 1, 0, '할 일', addDays(T, 3), ['기록 앱']], ['독서 모임 책 고르기', 1, 0, '할 일', addDays(T, 6), []],
      ['세탁소에 코트 맡기기', 0, 1, '할 일', addDays(T, 1), []], ['구독 서비스 정리', 0, 0, '할 일', null, []]] as any[]).map(([title, imp, urg, status, date, tags], i): In => ({ kind: 'todo', id: 'sample-todo-' + i, title, props: { imp: !!imp, urg: !!urg, status, date, tags } })),
    ...([['속옷과 수건 빨래', '베란다', '매일', '높음', 0, false, '출근 전에 돌리기'], ['침구류 빨래', '침실', '매주', '보통', -2, true, ''], ['세탁기 통세척', '베란다', '격주', '보통', 9, false, ''], ['화장실 청소', '화장실', '매주', '보통', 3, false, ''],
      ['분리수거 배출', '기타', '매주', '보통', 0, false, ''], ['에어컨 필터 청소', '거실', '매월', '보통', -12, false, ''], ['냉장고 정리', '주방', '격월', '낮음', -20, false, '']] as any[]).map(([title, loc, freq, prio, ago, rest, body]): In => ({ kind: 'chore', title, body, props: { loc, freq, prio, rest, who: '나', date: rest ? rollToRest(d(ago), new Set()) : d(ago), every: null } })),
    ...([['점심 국밥', 9000, '식비', 0], ['아메리카노', 4500, '카페', 0], ['영화 예매', 15000, '문화', 0], ['장보기', 43200, '장보기', 1], ['택시', 12800, '교통', 2], ['저녁 약속', 38000, '식비', 3], ['관리비', 185000, '주거', 4], ['책 두 권', 31500, '문화', 6], ['음악 구독', 10900, '구독', 8], ['세제와 휴지', 22400, '생활', 9]] as any[])
      .map(([title, amount, cat, ago]): In => ({ kind: 'money', title, props: { amount, flow: '지출', cat, pay: '카드', date: d(ago), tags: [] } })),
    { kind: 'money', title: '월급', props: { amount: 3200000, flow: '수입', cat: '월급', pay: '이체', date: T.slice(0, 8) + '01', tags: [] } },
  ];
  const quiz = (title: string, type: string, date: string, status: string, miss: string | null, body: string, q: string, ans: string, sol: string): In => ({ kind: 'quiz', title, body, props: { type, level: '중', status, miss, date, src: '샘플', time: '5~10분', q, ans, sol, seen: status !== '풀기 전', checked: '' } });
  list.push(
    quiz('자리를 바꾼 두 자리 수', '조건 추론', T, '풀기 전', null, '', '두 자리 수가 있어요. 이 수의 십의 자리와 일의 자리를 바꾼 수를 원래 수에 더하면 132가 되고, 원래 수에서 빼면 18이 돼요.\n\n원래 수를 구하고, 다른 답이 없는 이유까지 설명해 보세요.', '75', '십의 자리를 a, 일의 자리를 b라고 하면 두 수의 합은 11(a+b)=132이므로 a+b=12, 차는 9(a-b)=18이므로 a-b=2예요. 따라서 a=7, b=5이고 원래 수는 75예요. 두 식이 a와 b를 하나로 정하므로 다른 답은 없어요.\n\n함정: 합이 11의 배수, 차가 9의 배수라는 구조를 보지 않고 수를 하나씩 넣어 보면 오래 걸려요.'),
    quiz('세 번 던진 동전', '확률과 통계', d(1), '맞음', '경우를 세기 전에 전체 경우의 수부터 적기', '앞면이 정확히 두 번인 경우는 3가지, 전체는 8가지라서 3/8.', '공정한 동전을 세 번 던질 때 앞면이 정확히 두 번 나올 확률을 구하세요.', '3/8', '전체 경우는 2×2×2=8가지이고, 앞면이 두 번인 경우는 뒷면의 자리를 고르는 3가지예요. 따라서 3/8이에요.'),
    quiz('가장 무거운 공 찾기', '수학 퍼즐', d(2), '틀림', '셋으로 나누면 한 번에 후보가 3분의 1로 준다는 점', '반씩 나눠 재면 세 번이 필요하다고 답함.', '겉모습이 같은 공 9개 가운데 하나만 조금 더 무거워요. 양팔 저울을 가장 적게 써서 무거운 공을 찾으려면 몇 번 재야 할까요?', '2번', '3개씩 세 묶음으로 나눠 두 묶음을 재면 무거운 묶음을 알 수 있어요(평형이면 남은 묶음). 그 묶음의 3개 가운데 2개를 다시 재면 돼요. 한 번 잴 때 결과가 셋으로 갈리므로 2번이면 9개까지 가려낼 수 있어요.'),
  );
  const trip = (title: string, place: string, country: string, from: number, days: number, people: string[], rating: number, amount: number, tags: string[], body: string): In => ({ kind: 'trip', title, body, props: { place, country, date: d(from), end: d(from - days), people, rating, amount, tags } });
  list.push(
    trip('제주 3박 4일', '제주', '대한민국', TRIP_AGO, 3, ['민준', '서연'], 4.5, 620000, ['바다', '휴식'], '애월에서 이틀, 성산에서 하루. 비가 온 둘째 날에는 카페에서 책을 읽었다.'),
    trip('도쿄 주말 여행', '도쿄', '일본', 130, 2, [], 4, 780000, ['도시', '전시'], '시모키타자와의 레코드 가게와 국립신미술관.'),
    trip('강릉 당일치기', '강릉', '대한민국', 210, 0, ['서연', '하윤'], 3.5, 95000, ['바다'], '아침 기차로 가서 저녁 기차로 돌아왔다.'),
    // 여행일지의 예(2026-12-12): 제주 여행의 날마다의 일기와 일정(지출은 아래의 여행 지출 예시를 함께 쓴다). 사진은 여기에 넣지 않는다:
    // 예시 기록은 실제 앱에도 넣을 수 있어서, 없는 사진을 가리키면 빈 칸이 생기고 사진 포함 백업이 어긋난다. 샘플 판만 처음 열 때 예시 사진 id를 붙인다(sampleTripShots, main.tsx)
    ...(() => { const day = (i: number) => d(TRIP_AGO - i);
      const entry = (i: number, title: string, body: string, weather: string | null): In => ({ kind: 'diary', title, body, props: { date: day(i), people: i === 0 ? ['민준', '서연'] : [], tags: ['여행'], weather } });
      const ev = (i: number, slot: string, title: string, place: string): In => ({ kind: 'event', title, props: { date: day(i), slot, place, people: [], tags: [] } });
      return [
        entry(0, '제주 1일차', '공항에서 차를 받아 곧장 애월로 갔다. 바람이 세서 모자를 손에 들고 걸었다.\n\n### 오늘 가장 기억에 남는 순간\n해가 지기 전에 숙소 옥상에 올라가 본 바다. 셋이 말없이 한참 서 있었다.\n\n저녁은 흑돼지. 민준이 굽는 것을 맡았다.', '바람'),
        entry(1, '제주 2일차', '아침부터 비가 왔다. 오름에 가려던 계획을 접고 카페에서 책을 읽었다.\n\n- 창가 자리에서 세 시간\n- 오후에는 비가 그쳐 해안 도로를 조금 걸었다', '비'),
        entry(2, '제주 3일차', '', '맑음'),
        ev(0, '11:30~12:00', '렌터카 받기', '제주공항'), ev(0, '18:30~20:00', '흑돼지 저녁', '애월'), ev(2, '06:30~08:00', '성산 일출봉', '성산'), ev(3, '13:00~14:00', '렌터카 반납', '제주공항'),
      ]; })(),
    // 일정(event): 이번 주와 다음 주의 약속과 예약(개인)과 미팅(업무 공간, space: work). 모두 지어낸 것이다
    ...([[0, '18:30~19:30', '지어낸 저녁 약속', '동네 식당', ['지호'], 'home'], [-2, '15:00~16:00', '미용실 예약', '지어낸 미용실', [], 'home'], [-5, null, '지어낸 가족 모임', null, [], 'home'], [-9, '19:00~21:00', '지어낸 동창 모임', '지어낸 술집', ['하윤', '도윤'], 'home'],
      [-1, '14:00~15:00', '지어낸 거래처 미팅', '3층 회의실', ['이 팀장'], 'work'], [-3, '10:00~11:00', '분기 예산 검토', '대회의실', [], 'work'], [-8, '16:00~17:00', '외부감사 착수 회의', null, ['김 이사'], 'work']] as [number, string | null, string, string | null, string[], 'home' | 'work'][])
      .map(([n, slot, title, place, people, space]): In => ({ kind: 'event', title, ...(space === 'work' ? { space } : {}), props: { date: d(n), slot, place, people, tags: [] } })),
    // 앞으로의 여행: 캘린더 화면에 시작일부터 종료일까지 막대로 보인다
    { kind: 'trip', title: '부산 2박 3일', body: '해운대 쪽 숙소를 잡아 두었다. 둘째 날은 영도에 간다.', props: { place: '부산', country: '대한민국', date: addDays(T, 10), end: addDays(T, 12), people: [], rating: null, amount: null, tags: ['바다'] } },
  );
  // 요리: 재료(임박한 것과 지난 것 포함), 레시피 셋, 오늘 저녁 하나, 장보기
  const food = (title: string, cat: string, store: string, qty: number | null, unit: string | null, left: number | null, est = false, state = '있음'): In => ({ kind: 'food', title, props: { cat, store, qty, unit, date: left == null ? null : addDays(T, left), est, state } });
  list.push(
    food('두부', '가공식품', '냉장', 1, '모', 1), food('애호박', '채소', '냉장', 1, '개', 2, true), food('우유', '유제품과 달걀', '냉장', 1, '팩', 0), food('콩나물', '채소', '냉장', 1, '봉지', -1, true),
    food('달걀', '유제품과 달걀', '냉장', 8, '개', 12), food('대파', '채소', '냉장', 2, '대', 5, true), food('양파', '채소', '실온', 3, '개', 16, true), food('김치', '반찬', '냉장', 1, '통', 40, true),
    food('돼지고기 앞다리살', '육류', '냉동', 300, 'g', 60, true), food('된장', '양념과 소스', '냉장', 1, '통', 150), food('쌀', '곡물과 면', '실온', 4, 'kg', null), food('버터', '유제품과 달걀', '냉장', 1, '개', 25),
    food('시금치', '채소', '냉장', 1, '단', -6, true, '버림'), food('닭가슴살', '육류', '냉장', 2, '팩', -9, false, '다 씀'), food('식빵', '곡물과 면', '실온', 1, '봉지', -4, true, '버림'), food('감자', '채소', '실온', 4, '개', -3, true, '다 씀'), food('요거트', '유제품과 달걀', '냉장', 4, '개', -2, false, '다 씀'),
  );
  const recipe = (title: string, ing: string, min: number, rating: number, cooked: number[], tags: string[], body: string): In => ({ kind: 'recipe', title, body, props: { ing, src: null, min, serves: 2, rating, date: cooked.length ? d(cooked[0]) : null, cooked: cooked.map(d), tags } });
  const stew = '1. 냄비에 물 500ml와 된장 2큰술을 넣고 센 불에서 풀어 가며 끓입니다.\n2. 애호박과 양파는 한입 크기로, 두부는 사방 2cm로 썹니다.\n3. 국물이 끓으면 양파와 애호박을 넣고 중간 불에서 5분 끓입니다.\n4. 두부와 다진 마늘을 넣고 3분 더 끓입니다.\n5. 어슷하게 썬 대파를 올리고 불을 끕니다.';
  list.push(
    recipe('두부 애호박 된장찌개', '두부 반 모, 애호박 1/2개, 양파 1/2개, 대파 1대, 된장 2큰술, 다진 마늘 1작은술, 물 500ml', 25, 4.5, [9, 23, 44], ['찌개', '평일'], stew),
    recipe('돼지고기 김치찌개', '돼지고기 앞다리살 200g, 김치 1/4포기, 두부 반 모, 양파 1/2개, 대파 1대, 고춧가루 1큰술, 물 500ml', 35, 4, [4, 30], ['찌개'], '1. 냄비를 중간 불에 올리고 돼지고기를 3분 볶습니다.\n2. 한입 크기로 썬 김치를 넣고 5분 더 볶습니다.\n3. 물 500ml와 고춧가루를 넣고 센 불에서 끓입니다.\n4. 끓어오르면 약한 불로 줄여 15분 끓입니다.\n5. 두부와 양파를 넣고 5분 끓인 뒤 대파를 올립니다.'),
    recipe('달걀 볶음밥', '밥 2공기, 달걀 3개, 대파 1대, 간장 1큰술, 식용유 2큰술, 소금 약간', 15, 3.5, [], ['한 그릇'], '1. 팬에 식용유를 두르고 송송 썬 대파를 약한 불에서 1분 볶습니다.\n2. 달걀을 풀어 넣고 젓가락으로 저어 반쯤 익힙니다.\n3. 밥을 넣고 센 불에서 2분 볶습니다.\n4. 팬 가장자리에 간장을 둘러 향을 내고 소금으로 간을 맞춥니다.'),
    { kind: 'dinner', title: '두부 애호박 된장찌개', body: stew, props: { date: T, state: '추천', recipe: '두부 애호박 된장찌개', why: '유통기한이 내일까지인 두부와 모레까지인 애호박을 먼저 씁니다. 지난번에 4.5점을 준 레시피입니다.', have: '두부 반 모, 애호박 1/2개, 양파 1/2개, 대파 1대, 된장 2큰술', buy: '바지락 1봉지, 청양고추 2개', basic: '다진 마늘, 물', min: 25, serves: 2, rating: null,
      ing: '두부 반 모, 애호박 1/2개, 양파 1/2개, 대파 1대, 된장 2큰술, 바지락 1봉지, 청양고추 2개, 다진 마늘 1작은술, 물 500ml' } },
    { kind: 'dinner', title: '돼지고기 김치찌개', body: '', props: { date: d(4), state: '완료', recipe: '돼지고기 김치찌개', why: null, have: null, buy: null, basic: null, min: 35, serves: 2, rating: 4 } },
    ...([['바지락', '1봉지', '오늘 저녁: 두부 애호박 된장찌개'], ['청양고추', '2개', '오늘 저녁: 두부 애호박 된장찌개'], ['우유', '1팩', null], ['김', '1봉지', null]] as [string, string | null, string | null][]).map(([title, qty, src]): In => ({ kind: 'shop', title, props: { qty, done: false, src, date: T } })),
  );
  // 계산 칸과 시뮬레이션이 빈 값으로 보이지 않게: 레시피로 해 먹은 저녁들, 제주 여행 중의 지출, 달리기 기록
  const ate = (title: string, ago: number, rating: number): In => ({ kind: 'dinner', title, body: '', props: { date: d(ago), state: '완료', recipe: title, why: null, have: null, buy: null, basic: null, min: null, serves: 2, rating } });
  list.push(ate('두부 애호박 된장찌개', 9, 4.5), ate('두부 애호박 된장찌개', 23, 4.5), ate('두부 애호박 된장찌개', 44, 4), ate('돼지고기 김치찌개', 30, 4));
  list.push(...([['흑돼지 구이', 68000, '식비', 37], ['렌터카 주유', 45000, '교통', 36], ['바다 앞 카페', 13000, '카페', 36], ['감귤 초콜릿', 32000, '쇼핑', 35]] as [string, number, string, number][]).map(([title, amount, cat, ago]): In => ({ kind: 'money', title, props: { amount, flow: '지출', cat, pay: '카드', date: d(ago), tags: ['여행'] } })));
  // 여행 기간에 빠져나간 고정 지출: 제주 여행이 구독 분류를 경비에서 빼 두어(숨은 값 skip) 여행 경비와 표의 기간 지출에 들지 않는다
  list.push({ kind: 'money', title: '영상 구독', props: { amount: 13900, flow: '지출', cat: '구독', pay: '카드', date: d(36), tags: [] } });
  { const jeju = list.find(x => x.kind === 'trip' && x.title === '제주 3박 4일'); if (jeju) jeju.props = { ...jeju.props, skip: { ids: [], cats: ['구독'] } }; }
  list.push(...([[2, 5.2, 31], [6, 4.8, 29], [11, 6, 37], [17, 5, 30], [24, 5.5, 34], [33, 4, 25], [41, 5, 32], [50, 4.2, 27]] as [number, number, number][]).map(([ago, km, min]): In => ({ kind: 'workout', title: `달리기 ${km.toFixed(2)}km`, props: { type: '달리기', km, min, pace: `${Math.floor(min / km)}분 ${String(Math.round((min / km % 1) * 60)).padStart(2, '0')}초`, bpm: null, kcal: null, date: d(ago), tags: [] } })));
  // 오늘의 핵심 3가지: 오늘은 두 개를 골라 하나를 재는 중이고, 지난 며칠의 계획과 실제 시간이 쌓여 있다(업무 태그의 일은 예상보다 오래 걸렸다)
  const fx = (ago: number, title: string, est: number, spent: number | null, status: string, tags: string[] = [], extra: Record<string, any> = {}): In => ({ kind: 'focus', title, props: { date: d(ago), est, spent, sec: spent ? spent * 60 : 0, status, slot: null, proj: null, why: null, tags, ...extra } });
  list.push(
    // 오늘의 블록: 하나는 오전에 재는 중이고 하나는 끝냈다(잰 구간 ran이 일정표의 실제 시간 띠가 된다). 어제와 그저께는 계획과 실제가 어긋난 모습이 보이게 넣는다
    fx(0, '월말 보고 자료 초안', 90, 40, '진행 중', ['업무'], { slot: '09:30~11:00', ref: 'sample-todo-1', ran: [[570, 610]] }), fx(0, '기록 앱 한글 입력 점검', 30, 35, '완료', ['기록 앱'], { slot: '14:00~14:30', ran: [[845, 880]] }),
    fx(1, '거래처 회신 정리', 60, 80, '완료', ['업무'], { slot: '09:00~10:00', ran: [[545, 625]] }), fx(1, '기록 앱 필터 점검', 60, 55, '완료', ['기록 앱'], { slot: '13:30~14:30', ran: [[820, 875]] }), fx(1, '운동 30분', 30, null, '미완료', ['운동'], { slot: '19:00~19:30', why: '야근으로 시간이 없었음' }),
    fx(2, '주간 보고 초안', 90, 130, '완료', ['업무'], { slot: '10:00~11:30' }), fx(2, '책 반납', 30, 20, '완료', [], { slot: '12:30~13:00', ran: [[760, 780]] }), fx(2, '영수증 정리', 30, null, '미완료', [], { why: '보고 초안이 길어짐', next: true }),
    fx(3, '예산표 검토', 90, 120, '완료', ['업무']), fx(3, '영수증 정리', 30, 35, '완료', [], { carried: true }), fx(3, '기록 앱 캘린더 점검', 60, 60, '완료', ['기록 앱']),
    fx(6, '회의 자료 준비', 90, 125, '완료', ['업무']), fx(6, '독서 모임 발제문', 60, 70, '완료', ['독서']), fx(6, '세탁기 통세척 예약', 30, null, '미완료', [], { why: '보고 초안이 길어짐' }),
    fx(7, '견적 비교표', 60, 85, '완료', ['업무']), fx(7, '기록 앱 가져오기 시험', 60, 50, '완료', ['기록 앱']), fx(7, '운동 30분', 30, 30, '완료', ['운동']),
    fx(8, '분기 정산 메일', 60, 90, '완료', ['업무']), fx(8, '사진 정리', 30, 25, '완료'),
  );
  // PARA: 구분을 정한 기록과 정하지 않은 기록이 섞여 있다. 정하지 않은 기록에는 PARA 화면과 기록 창이 태그와 연결로 짐작한 제안을 보여 준다
  const PARA_OF: Record<string, [string, string]> = {
    '기록이 꾸준해지려면': ['영역', '기록 습관'], '반복되는 하루의 힘': ['영역', '기록 습관'], '사소한 선택이 사람을 만든다': ['영역', '독서'], '예산은 속도로 본다': ['영역', '가계 관리'], '예산을 속도로 보는 법': ['영역', '가계 관리'], '메모 정리법 교육자료': ['영역', '사내 교육'],
    '유리 질감은 탐색 층에만': ['프로젝트', '기록 앱 만들기'], '입력은 두 번 안에 끝낸다': ['프로젝트', '기록 앱 만들기'], '기록 앱 구조 메모': ['프로젝트', '기록 앱 만들기'], '결산 일정은 거꾸로 짠다': ['프로젝트', '11월 결산'], '월 결산을 닷새로 줄인 이야기': ['프로젝트', '11월 결산'], '10월 결산에서 배운 것': ['프로젝트', '10월 결산'],
    '로컬 우선 소프트웨어 메모': ['자료', '소프트웨어 설계'], '로컬 우선 소프트웨어': ['자료', '소프트웨어 설계'], '한강 소설을 읽는 순서': ['자료', '한국 소설'], '작별하지 않는다': ['자료', '한국 소설'], '소년이 온다': ['자료', '한국 소설'],
    '불변의 법칙': ['보관', '투자 공부'],
  };
  // 다시 보기: 오늘 볼 것(자동 대상인 영구 메모와 틀린 문제, 직접 추가한 스크랩)과 최근 7일에 본 흔적(인사이트의 재료). 보관한 책에 남은 값은 대상에서 빠지는 예다
  type G = 'good' | 'hard' | 'again';
  const rv = (step: number, due: number, log: [number, G][], extra: Record<string, any> = {}) => ({ step, due: d(due), ...(log.length ? { last: d(log[log.length - 1][0]) } : {}), n: log.length, lapse: log.filter(x => x[1] === 'again').length, log: log.map(([a, g]) => [d(a), g]), ...extra });
  const RV: Record<string, any> = {
    '한강 소설을 읽는 순서': rv(0, 1, [[40, 'good'], [30, 'again'], [20, 'hard'], [6, 'again'], [2, 'again']]),
    '사소한 선택이 사람을 만든다': rv(2, -5, [[17, 'good'], [14, 'again'], [13, 'again'], [12, 'good'], [9, 'good'], [2, 'hard']]),
    '예산은 속도로 본다': rv(2, -6, [[11, 'good'], [8, 'good'], [1, 'hard']]),
    '입력은 두 번 안에 끝낸다': rv(1, 0, [[3, 'good']]),
    '결산 일정은 거꾸로 짠다': rv(1, 2, [[5, 'good']]),
    '10월 결산에서 배운 것': rv(2, -3, [[14, 'good'], [11, 'good'], [4, 'hard']]),
    '로컬 우선 소프트웨어': rv(0, 0, [], { on: true }),
    '불변의 법칙': rv(0, 3, [], { on: true }),
  };
  for (const x of list) { const pa = PARA_OF[x.title || ''], r = RV[x.title || '']; if (pa || r) x.props = { ...x.props, ...(pa ? { para: pa[0], paraIn: pa[1] } : {}), ...(r ? { revisit: r } : {}) }; }
  // 실행 깊이: 반복 할 일(지난주에 완료해 이번 회차가 생긴 주간 보고, 매월 카드값 확인), 체크 목록이 든 할 일, 오늘 놓은 아침 루틴, 앞날의 블록(주간 일정표), 고정 지출과 짝이 되는 통신비
  { const mon = firstFrom(repOf({ rep: '매주', repOn: [1] }, T)!, T, new Set())!, card = firstFrom(repOf({ rep: '매월', repOn: 25 }, T)!, T, new Set())!, CK = '- [x] 지난주 실적 정리\n- [x] 이번 주 일정 확인\n- [ ] 이슈와 요청 사항 정리\n- [ ] 팀장님께 공유';
    list.push({ kind: 'todo', id: 'sample-rep-0', title: '주간 보고 작성', body: CK.replace(/\[ \]/g, '[x]'), props: { imp: true, urg: false, status: '완료', date: addDays(mon, -7), rep: '매주', repOn: [1], repNext: 'sample-rep-1', tags: ['업무'] } },
      { kind: 'todo', id: 'sample-rep-1', title: '주간 보고 작성', body: CK, props: { imp: true, urg: false, status: '할 일', date: mon, rep: '매주', repOn: [1], tags: ['업무'] } },
      { kind: 'todo', id: 'sample-rep-2', title: '카드값 확인', body: '', props: { imp: true, urg: false, status: '할 일', date: card, rep: '매월', repOn: 25, repShift: true, tags: [] } },
      { kind: 'todo', id: 'sample-chk-1', title: '여행 짐 싸기', body: '- [x] 여권\n- [x] 충전기\n- [x] 상비약\n- [ ] 우산\n- [ ] 선글라스', props: { imp: false, urg: true, status: '진행 중', date: addDays(T, 4), tags: [], tagSug: ['여행'] } },
      // 작업 기록(worklog.ts): 다른 폴더의 Claude Code에서 한 일. 할 일 「월말 보고 자료 초안」의 기록 창에 「클로드와 한 작업」으로 보인다. 폴더와 파일 이름은 지어낸 것이다
      { kind: 'worklog', id: 'sample-worklog-1', title: '월말 보고 자료의 차례와 숫자 잡기', body: '## 무엇을 왜 했나\n월말 보고에 넣을 숫자를 모으고 장표의 차례를 잡았다. 모레까지 초안을 내야 한다.\n\n## 어떻게 했나\n1. 지난달 보고서의 차례를 그대로 두고 이번 달 숫자만 바꿀 곳을 표시했다.\n2. 매출과 비용은 내보내기 파일에서 다시 합계를 내어 맞췄다.\n3. 바뀐 폭이 큰 항목 세 개에는 까닭을 한 줄씩 달았다.\n\n## 결정한 것과 근거\n- 전월 대비 표는 금액과 비율을 함께 보인다. 지난달 회의에서 비율만으로는 크기가 안 보인다는 말이 나왔다.\n\n## 남은 일\n- 광고비가 늘어난 까닭을 담당자에게 확인한다.\n- 표지와 요약 장표를 쓴다.\n\n## 다룬 파일\n- `~/문서/월말 보고/11월 보고 초안.pptx` (고침): 차례와 숫자 자리 잡기\n- `~/문서/월말 보고/11월 내보내기.csv` (읽음): 숫자의 근거로 읽음',
        props: { date: T, slot: '10:00~11:20', type: '문서 작성', status: '진행 중', outs: ['11월 보고 초안.pptx'], orgs: [], nfile: 2, dir: '월말 보고', tool: 'Claude Code', gist: '지난달 차례에 이번 달 숫자를 맞추고 크게 바뀐 항목 세 개에 까닭을 달았다', people: [], tags: ['업무'], wdir: '~/문서/월말 보고', wfiles: [{ p: '~/문서/월말 보고/11월 보고 초안.pptx', n: '차례와 숫자 자리 잡기', r: '고침' }, { p: '~/문서/월말 보고/11월 내보내기.csv', n: '숫자의 근거로 읽음', r: '읽음' }], wtasks: ['sample-todo-1'], wdocs: [] } },
      ...[['스트레칭', '07:00~07:10', '완료'], ['일기 쓰기', '07:10~07:20', '완료'], ['하루 계획', '07:20~07:30', '예정']].map(([title, slot, status]): In => ({ kind: 'focus', title, props: { date: T, est: 10, spent: status === '완료' ? 10 : null, sec: status === '완료' ? 600 : 0, status, slot, proj: null, why: null, tags: [], side: true, src: 'routine', rt: 'sample-rt-1', rtn: '아침 루틴' } })),
      fx(-1, '분기 결산 일정표 만들기', 90, null, '예정', ['업무'], { slot: '10:00~11:30' }), fx(-2, '독서 모임 발제문 다듬기', 60, null, '예정', ['독서'], { slot: '20:00~21:00' }), fx(-3, '거래처 미팅 자료', 60, null, '예정', ['업무'], { slot: '14:00~15:00' }),
      { kind: 'money', title: '통신비', props: { amount: 55000, flow: '지출', cat: '주거', pay: '이체', date: T.slice(0, 8) + '01', tags: [] } }); }
  return list.map(x => ({ ...x, sample: true }));
}
// 샘플 판의 루틴과 고정 지출(설정에 둔다). 실제 판의 샘플 추가에는 넣지 않는다(샘플을 지워도 설정은 남기 때문이다)
export const sampleRoutines = (): Routine[] => [{ id: 'sample-rt-1', name: '아침 루틴', items: [{ title: '스트레칭', min: 10 }, { title: '일기 쓰기', min: 10 }, { title: '하루 계획', min: 10 }] }, { id: 'sample-rt-2', name: '저녁 정리', items: [{ title: '설거지', min: 15 }, { title: '내일 준비', min: 10 }, { title: '독서', min: 30 }] }];
export const sampleFixed = (): FixedCost[] => [{ id: 'sample-fx-1', name: '통신비', amount: 55000, day: 1, cat: '주거', pay: '이체' }, { id: 'sample-fx-2', name: '관리비', amount: 185000, day: 10, cat: '주거', pay: '이체' }, { id: 'sample-fx-3', name: '음악 구독', amount: 10900, day: 15, cat: '구독', pay: '카드' }, { id: 'sample-fx-4', name: '월세', amount: 650000, day: 25, cat: '주거', pay: '이체' }];
// 샘플 판의 달력 일정: 하루 일정표에 옮길 수 없는 블록으로 보인다(실제 판에서는 설정에서 달력을 켜면 오늘 일정을 가져온다)
export const sampleAgenda = (date: string): Agenda => ({ date, at: 0, updatedAt: 0, events: [{ title: '팀 주간 회의', from: 11 * 60, to: 12 * 60, people: ['민준', '서연'] }, { title: '점심 약속', from: 12 * 60 + 30, to: 13 * 60 + 30 }, { title: '거래처 통화', from: 16 * 60, to: 16 * 60 + 30 }] });
// 캘린더 화면의 달력 일정 예시(샘플 판은 구글 캘린더를 부르지 않는다). 오늘은 하루 일정표와 같은 일정이고, 앞뒤 몇 날에만 둔다. 모두 지어낸 것이다
export function sampleCalAgenda(date: string, T = today()): Agenda | null {
  const n = Math.round((Date.parse(date + 'T00:00:00Z') - Date.parse(T + 'T00:00:00Z')) / 86400000), h = (x: number) => Math.round(x * 60);
  const ev = (title: string, f: number, t: number, more: { people?: string[]; place?: string } = {}) => ({ title, from: h(f), to: h(t), ...more });
  const plan: Record<number, { events?: ReturnType<typeof ev>[]; allDay?: string[] }> = {
    [-2]: { events: [ev('점심 약속', 12.5, 13.5, { place: '회사 앞 국숫집' })] },
    2: { events: [ev('치과 정기 검진', 9.5, 10.5, { place: '동네 치과' })] },
    3: { events: [ev('분기 실적 공유', 14, 15, { place: '대회의실', people: ['민준', '하린'] })] },
    7: { allDay: ['연차'] },
    9: { events: [ev('독서 모임', 19.5, 21.5, { place: '책방 마당' })] },
    16: { events: [ev('송년회', 19, 21, { place: '지어낸 식당' })] },
  };
  if (n === 0) { const a = sampleAgenda(date); return { ...a, events: a.events.map((e, i) => i === 0 ? { ...e, place: '3층 회의실' } : e) }; }
  const x = plan[n]; return x ? { date, at: 0, updatedAt: 0, events: x.events || [], ...(x.allDay ? { allDay: x.allDay } : {}) } : null;
}
// 샘플 판의 규칙: 말로 적은 것을 실제 해석(parseRule)에 넣어 만든다. 샘플 판에서는 실행되지 않고 화면만 가늠해 본다
export function sampleRules(): Rule[] {
  const ks = builtinKinds(), now = Date.now();
  return ([['sample-rule-1', '책을 다 읽었다고 표시하면 문헌 메모 초안을 만들어 줘', true], ['sample-rule-2', '스크랩을 추가하면 세 줄로 요약해 줘', true], ['sample-rule-3', '매주 금요일 저녁에 이번 주 회의에서 나온 할 일 중 안 끝난 것을 정리해 줘', false], ['sample-rule-4', '회의록이 생기면 참석한 사람의 사람 기록에 다시 보기를 걸어 줘', false]] as [string, string, boolean][])
    .flatMap(([id, name, on]) => { const p = parseRule(name, ks); return 'error' in p ? [] : [{ id, name, when: p.when, job: p.job, on, at: now, ...(p.scope ? { scope: p.scope } : {}), ...(p.act ? { act: p.act } : {}) }]; });
}
// 규칙이 돈 흔적의 예(클로드 요청에 쌓인 보고)
export function sampleRuleRuns(): In[] {
  const T = today();
  return [{ kind: 'ask', title: '규칙: 스크랩을 추가하면 세 줄로 요약해 줘', body: '스크랩 "로컬 우선 소프트웨어"를 세 줄로 요약해 본문 위에 적었습니다.', props: { status: '완료', target: '로컬 우선 소프트웨어', targetId: null, date: T, rule: 'sample-rule-2' }, sample: true },
    // 관계를 대상으로 하는 규칙이 결재함에 올린 일: 승인하면 앱이 민준의 사람 기록을 다시 보기에 추가한다
    { kind: 'ask', title: '규칙: 회의록이 생기면 참석한 사람의 사람 기록에 다시 보기를 걸어 줘', body: '회의록을 추가하면: "기록 앱 1차 점검 회의". 참석에 적힌 사람의 사람 기록 1건을 다시 보기에 추가하려고 합니다. 승인하면 실행하고, 실행 취소로 되돌릴 수 있습니다.\n- 사람: 민준', props: { status: '확인 필요', target: '기록 앱 1차 점검 회의', targetId: 'sample-meeting-1', date: T, auto: 'rule', rule: 'sample-rule-4', plan: { act: 'revisit', ids: ['sample-person-1'] } }, sample: true },
    { kind: 'ask', title: '규칙: 책을 다 읽었다고 표시하면 문헌 메모 초안을 만들어 줘', body: '"이처럼 사소한 것들"의 문헌 메모 초안을 메모에 만들고 책과 연결했습니다. 인상 깊은 문장은 직접 채워 주세요.', props: { status: '완료', target: '이처럼 사소한 것들', targetId: null, date: addDays(T, -21), rule: 'sample-rule-1' }, sample: true }];
}
export function stressRecs(n = 10000): (In & { createdAt: number })[] {
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, T = today(), now = Date.now();
  return Array.from({ length: n }, (_, i) => { const st = rnd() < 0.7 ? '완료' : rnd() < 0.5 ? '진행 중' : '예정';
    return { kind: 'stress', title: `시험 기록 ${String(i + 1).padStart(5, '0')}`, body: '속도 테스트을 위해 만든 기록입니다.', sample: true, createdAt: now + i, props: { by: `만든 사람 ${'가나다라마바사아'[i % 8]}`, year: 2000 + (i % 26), rating: st === '완료' ? Math.round(rnd() * 8 + 2) / 2 : null, status: st, date: st === '완료' ? addDays(T, -Math.floor(rnd() * 700)) : null, tags: ['시험용'] } }; });
}

// 기록 안의 표의 샘플: 표 종류(회차별 자료)와 그 표가 든 자료실 기록 둘, 줄 아홉(모두 지어낸 내용). 표 종류는 샘플 판(main.tsx)이 처음 열 때 저장한다
export const SAMPLE_TABLE: Kind = { id: 'tbsample1', name: '회차별 자료', group: '표', sub: true, cover: 'none', views: ['table'], updatedAt: 0,
  props: [{ key: 'no', name: '회차', type: 'number' }, { key: 'date', name: '날짜', type: 'date' }, { key: 'people', name: '발표자', type: 'tags' }, { key: 'form', name: '형식', type: 'select', options: ['레터', '기록', '발표', '기타'] }, { key: 'src', name: '주소', type: 'text' }, { key: 'memo', name: '메모', type: 'text' }] };
export const SAMPLE_TABLE_PARENTS = ['sample-art-read', 'sample-art-write'];
function sampleTableRecs(d: (n: number) => string): In[] {
  const [read, write] = SAMPLE_TABLE_PARENTS, k = SAMPLE_TABLE.id;
  const row = (parent: string, no: number, title: string, ago: number, people: string[], form: string, memo: string, body = '', src: string | null = null): In => ({ kind: k, title, body, props: { parent, no, date: d(ago), people, form, src, memo } });
  return [
    { kind: 'artifact', id: read, title: '독서 모임 자료', body: '격주 목요일 저녁에 모이는 동네 독서 모임. 회차마다 고른 책, 발표한 사람, 남긴 기록을 아래 표에 모은다.', props: { series: null, form: '기록', issue: null, src: null, by: '나', prio: '보통', gist: '회차별로 읽은 책과 발표 기록', date: d(3), tags: ['독서 모임'], tables: [k] } },
    row(read, 1, '1회 이처럼 사소한 것들', 84, ['서연'], '발표', '첫 모임. 짧은 소설이라 두 번 읽고 왔다는 사람이 많았다', '[[이처럼 사소한 것들]]을 함께 읽었다. 펄롱이 마지막에 한 선택을 두고 이야기가 길어졌다.'),
    row(read, 2, '2회 스토너', 70, ['도윤'], '발표', '평범한 삶을 어떻게 보느냐로 의견이 갈렸다', '[[스토너]]. 도윤이 인물의 연보를 한 장으로 정리해 왔다.'),
    row(read, 3, '3회 작별하지 않는다', 56, ['하린'], '기록', '눈 내리는 장면을 각자 소리 내어 읽었다', '', 'https://example.com/reading/3'),
    row(read, 4, '4회 불변의 법칙', 42, ['서연', '도윤'], '발표', '돈 이야기가 나와서 평소보다 길어졌다'),
    row(read, 5, '5회 자유 주제', 28, ['하린'], '레터', '각자 올해 읽은 책 한 권씩 소개', '', 'https://example.com/reading/5'),
    row(read, 6, '6회 사피엔스 1부', 14, ['도윤'], '기록', '2부는 다음 회차로 미뤘다'),
    { kind: 'artifact', id: write, title: '글쓰기 모임 기록', body: '한 달에 한 번 짧은 글을 써 와서 돌려 읽는 모임. 독서 모임과 같은 칸 구성의 표를 쓴다.', props: { series: null, form: '기록', issue: null, src: null, by: '나', prio: '낮음', gist: '회차별 주제와 합평 기록', date: d(9), tags: ['글쓰기'], tables: [k] } },
    row(write, 1, '1회 첫 문장', 60, ['서연'], '기록', '첫 문장만 열 개 써 오기'),
    row(write, 2, '2회 장소 묘사', 30, ['하린'], '기록', '동네 한 곳을 정해 한 쪽 분량으로'),
    row(write, 3, '3회 편지', 9, ['도윤'], '레터', '보내지 않을 편지 쓰기'),
  ];
}

// 샘플 판에서 데이터베이스 기능을 보여 주는 예시: 스크랩의 관계 속성(관련 책)과, 합계 줄을 켠 영화 표(별점 평균, 태그 채워진 비율).
// 이미 기록이 있는 사람의 종류는 바꾸지 않는다. 샘플 판(main.tsx)이 처음 열 때만 넣는다
export const SAMPLE_REL: { kind: string; prop: Prop; links: [string, string[]][] } = {
  kind: 'clip', prop: { key: 'pbook', name: '관련 책', type: 'rel', to: 'book', many: true, back: '이 책을 다룬 스크랩' },
  links: [['예산을 속도로 보는 법', ['불변의 법칙']], ['제텔카스텐 입문', ['스토너', '사피엔스']]],
};
export const SAMPLE_COLS: Record<string, unknown> = { movie: { cs: { calc: { rating: 'avg', tags: 'filled' } } } };

/* ---------- 끌어오기의 예시(샘플 판) ----------
   샘플 판은 문자 보관함과 메모 보관함을 읽지 않는다. 아래의 지어낸 문자와 메모로 같은 계산(pull.ts)을 돌려 어떻게 들어오는지만 보여 준다.
   번호, 카드 이름, 가맹점, 금액, 이름은 모두 지어낸 것이다(실제 문자와 메모를 옮겨 적지 않는다) */
export const SAMPLE_SENDERS: { num: string; name: string; count: number; budget: boolean }[] = [{ num: '+8215550100', name: '가나카드', count: 42, budget: true }, { num: '+8215550199', name: '다라카드', count: 17, budget: false }];
export function sampleSms(T = today()): RawSms[] {
  const md = `${T.slice(5, 7)}/${T.slice(8, 10)}`, at = (hm: string) => Date.parse(`${T}T${hm}:00+09:00`), [a, b] = SAMPLE_SENDERS;
  const A = (hm: string, kind: string, won: string, plan: string, shop: string): RawSms => ({ key: `sample-a-${T}-${hm}-${kind}`, num: a.num, at: at(hm), text: `[Web발신]\n가나카드(1234)${kind} 김*수 ${won}원(${plan})${md} ${hm} ${shop} 누적1,204,500원` });
  const B = (hm: string, won: string, shop: string): RawSms => ({ key: `sample-b-${T}-${hm}`, num: b.num, at: at(hm), text: `[Web발신]\n다라1*2*승인 김*수 ${won}원 일시불 ${md} ${hm} ${shop} 누적233,800원` });
  return [
    A('08:40', '승인', '4,500', '일시불', '모퉁이커피'), A('12:10', '승인', '12,300', '일시불', '동네빵집'), B('13:05', '27,000', '을지면옥'),
    A('14:02', '승인', '9,900', '일시불', '구름문구'), A('14:20', '취소', '9,900', '일시불', '구름문구'), B('15:20', '6,800', '역앞택시'),
    { key: `sample-a-${T}-ad`, num: a.num, at: at('16:00'), text: '(광고)[가나카드] 12월 무이자 할부 안내\n자세한 내용은 앱에서 확인해 주세요.' },
    { key: `sample-a-${T}-abroad`, num: a.num, at: at('17:11'), text: `[Web발신]\n가나(1234)해외승인 김*수 12.50 달러      (US)${md} 17:11 SAMPLE SHOP 누적1,204,500원` },
    A('19:30', '승인', '38,000', '03개월', '한강서점'),
  ];
}
export const SAMPLE_NOTE_FOLDERS: { name: string; count: number }[] = [{ name: '결', count: 3 }, { name: '메모', count: 24 }, { name: '여행 준비', count: 5 }];
export function sampleNotes(now = Date.now()): RawNote[] {
  const h = 3600000;
  return [
    { id: 'sample-note-0001', mod: now - 5 * h, made: now - 5 * h, text: '치약이랑 건전지 사기' },
    { id: 'sample-note-0002', mod: now - 3 * h, made: now - 4 * h, text: '점심 김밥 4,500원\n할 일: 세탁소 들르기\n메모: 발표 첫 장은 질문으로 시작' },
    { id: 'sample-note-0003', mod: now - 1 * h, made: now - 2 * h, text: '주말 나들이 생각\n수목원은 오전에 가야 한적하다\n도시락은 전날 준비' },
  ];
}

// 폴더의 문서 넣기의 예시(docs.ts): 샘플 판은 폴더를 읽지 않고 이 지어낸 문서 여덟 개로 파일 화면의 표와 지도, 관계가 어떻게 보이는지만 보여 준다(main.tsx가 이 브라우저에만 넣는다).
// 폴더, 파일 이름, 사람과 모임 이름은 모두 지어낸 것이다. 문서끼리의 연결(flinks)과 다른 기록과의 연결(frefs), 규칙과 클로드가 넣은 값(fauto)까지 실제와 같은 모양으로 둔다
export function sampleDocs(now = Date.now()): In[] {
  const T = today(), d = (n: number) => addDays(T, -n), root = '/Users/sample/Documents/글쓰기 자료', id = (n: number) => 'sample-doc-' + n;
  const doc = (n: number, rel: string, form: string, days: number, st: 0 | 1 | 2, o: { gist?: string; type?: string; tags?: string[]; people?: string[]; orgs?: string[]; links?: number[]; refs?: string[]; body?: string; rule?: string[]; why?: string; redo?: boolean } = {}): In => {
    const name = rel.slice(rel.lastIndexOf('/') + 1), dir = '글쓰기 자료' + (rel.includes('/') ? '/' + rel.slice(0, rel.lastIndexOf('/')) : '');
    return { kind: 'file', id: id(n), sample: true, title: name.slice(0, name.lastIndexOf('.')), body: o.body || '',
      props: { dir, form, type: o.type || null, date: d(days), gist: o.gist || null, tags: o.tags || [], people: o.people || [], orgs: o.orgs || [], flinks: (o.links || []).map(id), frefs: o.refs || [],
        fsrc: { root, rel, size: 1800 + n * 2300, mt: now - days * 86400000, h: 'sample' + n, st, ...(st === 2 ? { ch: 'sample' + n } : {}), ...(o.why ? { why: o.why } : {}), ...(o.redo ? { redo: true } : {}) },
        fauto: st === 2 ? { tc: (o.tags || []).filter(t => !o.rule?.includes(t)), tr: o.rule || [], pc: (o.people || []).filter(p => p !== '민준'), pr: (o.people || []).filter(p => p === '민준'), oc: o.orgs || [], g: o.gist, ty: o.type } : { tr: o.tags || [], pr: o.people || [] } } };
  };
  return [
    doc(1, '기록 습관 연구 노트.md', '마크다운', 3, 2, { gist: '기록을 꾸준히 남기려면 입력에 드는 동작을 줄여야 한다는 관찰을 정리한 노트', type: '메모', tags: ['기록 습관', '글쓰기'], people: ['민준'], links: [3, 4], rule: ['글쓰기'], body: '기록이 끊기는 때를 살펴보면 대개 입력이 번거로운 날이다. 민준과 이야기하며 정리한 내용을 적어 둔다. 빠른 입력 설계 메모와 주간 돌아보기 양식을 함께 본다.' }),
    doc(2, '모임/독서 모임 운영 안내.md', '마크다운', 12, 2, { gist: '독서 모임의 진행 순서와 책 고르는 방법, 장소를 안내하는 문서', type: '안내와 지침', tags: ['독서 모임', '운영'], people: ['민준', '서연'], orgs: ['동네 책방'], links: [5], refs: ['sample-art-read'], body: '매달 둘째 주 토요일에 동네 책방에서 모인다. 진행은 서연이 맡고 책은 돌아가며 고른다. 지난 기록은 11월 모임 회의록에 있다.' }),
    doc(3, '초안/빠른 입력 설계 메모.md', '마크다운', 5, 2, { gist: '한 줄로 적으면 종류와 속성을 알아서 나누는 빠른 입력의 설계를 적은 메모', type: '메모', tags: ['기록 습관', '화면 설계'], links: [1], body: '입력은 두 번 안에 끝낸다. 기록 습관 연구 노트에서 나온 결론을 화면으로 옮긴다.' }),
    doc(4, '주간 돌아보기 양식.txt', '텍스트', 20, 2, { gist: '한 주의 기록을 돌아볼 때 쓰는 질문 세 가지를 담은 양식', type: '자료', tags: ['돌아보기', '기록 습관'], body: '이번 주에 가장 오래 남은 일은 무엇인가. 미룬 일은 왜 미뤘는가. 다음 주에 하나만 바꾼다면 무엇인가.' }),
    doc(5, '모임/11월 모임 회의록.docx', '워드', 9, 2, { gist: '11월 독서 모임에서 다음 책과 발제 순서를 정한 회의록', type: '회의록', tags: ['독서 모임'], people: ['서연', '지호'], orgs: ['동네 책방'], links: [2], redo: true, body: '다음 책은 소설로 정했다. 발제는 지호가 맡는다. 장소는 동네 책방 2층.' }),
    doc(6, '겨울 여행 준비 목록.md', '마크다운', 2, 1, { tags: ['여행'], people: ['민준'], body: '민준과 가는 겨울 여행의 준비물과 예약할 것을 적은 목록. 숙소, 기차표, 두꺼운 양말.' }),
    doc(7, '초안/예산 계획표.xlsx', '엑셀', 30, 1, { body: '항목 금액 비고 모임 장소 대관 간식 책 구입' }),
    doc(8, '참고 논문 모음.pdf', 'PDF', 45, 0, { why: 'name' }),
  ];
}

// 업무 연동의 샘플(모두 지어낸 것). 샘플 판은 메일과 메신저, 드라이브를 읽지 않고 이 후보로 같은 화면을 보여 준다(InboundViews.tsx)
export function sampleInbound(T: string): InItem[] {
  return [
    { id: 'mail:sample-1', src: 'mail', kind: 'ask', title: '11월 결산 전표 목록 보내기', who: '김가나', date: addDays(T, -1), note: '감사 준비에 필요하니 이번 주 금요일까지 전표 목록을 보내 달라는 요청', link: '' },
    { id: 'slack:sample-2', src: 'slack', kind: 'ask', title: '법인카드 한도 변경 승인', who: '박다라', date: T, note: '출장 일정 때문에 이번 주 안에 한도를 올려 달라는 요청', link: '' },
    { id: 'kakao:sample-3', src: 'kakao', kind: 'ask', title: '물류 견적서 수정본 확인', who: '최 과장', date: T, note: '수정한 견적서를 보냈으니 단가를 확인해 달라는 요청', link: '' },
    { id: 'mail:sample-4', src: 'mail', kind: 'wait', title: '외부감사 착수 회의 날짜 회신', who: 'A회계법인', date: addDays(T, -3), note: '착수 회의 날짜를 물었고 아직 답을 받지 못함', link: '' },
  ];
}
export function sampleFind(title: string, T: string): InItem[] {
  const t = (title || '업무').replace(/\s+/g, ' ').trim().slice(0, 24);
  return [
    { id: 'drive:sample-f1', src: 'drive', kind: 'file', title: `${t} 검토 자료`, who: '이 팀장', date: addDays(T, -2), note: '제목에 같은 말이 들어 있는 스프레드시트', link: '' },
    { id: 'mail:sample-f2', src: 'mail', kind: 'file', title: `Re: ${t} 관련 문의`, who: '김가나', date: addDays(T, -4), note: '이 업무를 두고 주고받은 메일', link: '' },
    { id: 'slack:sample-f3', src: 'slack', kind: 'file', title: `${t} 진행 상황 공유`, who: '박다라', date: addDays(T, -1), note: '진행 상황을 물은 메시지', link: '' },
  ];
}
