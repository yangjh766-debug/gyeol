// 클로드 요청의 결과(2026-12-02, 사용자 요청): 요청이 어떻게 끝났는지를 클로드 요청의 선택 속성 「결과」(res)에 적는다.
// 처리함, 확인 필요(사용자가 정해야 한다. 상태도 확인 필요라 결재함에 올라온다), 할 수 없음(도구가 없어 하지 못했다. 이것만 모으면 사용자의 개선점 목록이 된다).
// 다리의 지시문(도구/클로드다리.mjs의 RULES)이 보고의 첫머리를 "확인 필요:"나 "할 수 없음:"으로 시작하게 하고, 서버가 보고를 받을 때(worker.ts의 finishAsk) 여기서 가린다.
// 화면과 떨어진 계산이라 askres.test.ts로 시험한다. 선택지는 model.ts의 클로드 요청 종류에 적은 것과 같아야 한다(시험이 견준다)
export const ASK_RES = ['처리함', '확인 필요', '할 수 없음'];
export const RES_KEY = 'res', RES_CANT = '할 수 없음';
// 첫머리에 꾸밈 기호가 붙거나 한자가 섞여도("確인 필요") 알아본다. 할 수 없음은 쌍점이 있어야 한다("할 수 없음을 알립니다" 같은 문장과 가리려고)
const NEED = /^[\s*#>_-]*(?:확인|確인|確認)\s*필요[\s*_]*[:：]?\s*/, CANT = /^[\s*#>_-]*할\s*수\s*없음[\s*_]*[:：]\s*/;
// ok: 다리가 일을 끝냈는지, empty: 끝났어도 결과가 비어 확인이 필요한지(링크에서 레시피를 가져오지 못한 때).
// 할 수 없는 일은 사용자가 정할 것이 없으므로 요청을 완료로 닫는다(결재함에 올리지 않는다). 본문에는 첫머리 표시를 뗀 보고를 둔다
export function askOutcome(text: string, ok: boolean, empty = false): { status: '확인 필요' | '완료'; res: string; body: string } {
  if (!ok || empty || NEED.test(text)) return { status: '확인 필요', res: '확인 필요', body: text.replace(NEED, '') };
  if (CANT.test(text)) return { status: '완료', res: RES_CANT, body: text.replace(CANT, '') };
  return { status: '완료', res: '처리함', body: text };
}
