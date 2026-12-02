// 클로드 요청의 결과(askres.ts)의 시험. 보고 글은 모두 지어낸 것이다.
import { describe, expect, it } from 'vitest';
import { builtinKinds } from './model';
import { ASK_RES, askOutcome, RES_KEY } from './askres';

describe('클로드 요청의 결과(askres.ts)', () => {
  const ask = builtinKinds().find(k => k.id === 'ask')!;
  it('선택지는 클로드 요청 종류의 결과 속성과 같다', () => {
    const p = ask.props.find(x => x.key === RES_KEY)!; expect(p).toMatchObject({ name: '결과', type: 'select' }); expect(p.options).toEqual(ASK_RES);
  });
  it('보고의 첫머리로 처리함, 확인 필요, 할 수 없음을 가린다', () => {
    expect(askOutcome('영화 기록에 감독과 연도를 채웠습니다.', true)).toEqual({ status: '완료', res: '처리함', body: '영화 기록에 감독과 연도를 채웠습니다.' });
    expect(askOutcome('확인 필요: 같은 제목의 책이 둘입니다. 어느 쪽인지 알려 주세요.', true)).toEqual({ status: '확인 필요', res: '확인 필요', body: '같은 제목의 책이 둘입니다. 어느 쪽인지 알려 주세요.' });
    expect(askOutcome('**확인 필요** 날짜를 알 수 없습니다.', true).res).toBe('확인 필요');
    expect(askOutcome('할 수 없음: 메일을 보내는 도구가 없어 보내지 못했습니다.', true)).toEqual({ status: '완료', res: '할 수 없음', body: '메일을 보내는 도구가 없어 보내지 못했습니다.' });
    expect(askOutcome('> 할 수 없음： 파일을 여는 도구가 없습니다.', true)).toMatchObject({ status: '완료', res: '할 수 없음', body: '파일을 여는 도구가 없습니다.' });
  });
  it('문장 가운데의 말이나 쌍점 없는 말은 할 수 없음으로 보지 않고, 실패와 빈 결과는 확인 필요다', () => {
    expect(askOutcome('할 수 없음을 확인했지만 다른 방법으로 처리했습니다.', true).res).toBe('처리함'); expect(askOutcome('표지를 붙였습니다. 연도는 할 수 없음: 자료가 없습니다.', true).res).toBe('처리함');
    expect(askOutcome('Claude Code를 실행하지 못했습니다.', false)).toMatchObject({ status: '확인 필요', res: '확인 필요' }); expect(askOutcome('할 수 없음: 도구가 없습니다.', false).res).toBe('확인 필요');
    expect(askOutcome('레시피를 채웠습니다.', true, true)).toMatchObject({ status: '확인 필요', res: '확인 필요' });
  });
});
