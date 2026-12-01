// 글을 쓰는 대로 태그와 만난 사람을 뽑는다. 기기 안에서 규칙으로 바로 계산하고(클로드를 부르지 않는다), 화면과 떨어져 있어 logic.test.ts로 시험한다.
// 근거: 이미 쓰던 태그와 이름이 글에 나오면 붙이고, 자주 쓰는 낱말은 정해 둔 태그로 묶고, "누구랑 무엇을 했다" 꼴에서 새 이름을 찾는다.
const LEX: [RegExp, string][] = [[/산책|걸었/, '산책'], [/달리기|러닝|뛰었|헬스|운동했|수영|요가/, '운동'], [/영화|극장/, '영화'], [/읽었|독서|책을/, '독서'], [/카페|커피/, '카페'], [/여행|공항|숙소/, '여행'],
  [/출근|퇴근|야근|회사|회의/, '회사'], [/엄마|아빠|부모님|동생|가족/, '가족'], [/맥주|와인|소주|술자리|한잔/, '술자리'], [/요리|만들어 먹/, '요리'], [/병원|감기|약국|몸살/, '건강'], [/첫눈|눈이 |눈 오|한파/, '겨울'], [/장마|소나기|비가 /, '비']];
const NOT_PEOPLE = new Set(['커피', '밥', '빵', '술', '친구들', '사람들', '우리', '혼자', '오늘', '어제', '내일', '회사', '집', '영화', '책', '음악', '노래', '저녁', '점심', '아침', '가족', '그것', '이것', '누구', '모두', '서로', '선배', '후배', '팀장', '대리', '과장', '부장', '대표', '동료', '사람', '고객']);
const WITH = /([가-힣]{2,4}?)(?:이)?(?:랑|하고|와|과)\s*(?:같이\s*|함께\s*|둘이\s*)?(?:만나|만났|먹|마시|마셨|갔|가서|봤|보고|보러|통화|놀|걸|산책|저녁|점심|술|이야기|얘기|수다|한잔)/g;
const MET = /([가-힣]{2,4}?)(?:이를|를|을)\s*(?:만났|만나서|만나고)/g;
const TITLED = /([가-힣]{2,4})\s?(?:씨|님|선배|팀장|대리|과장|부장|대표)(?=[\s,.]|[과와랑이가을를은는도에]|$)/g;

export function suggest(text: string, vocab: { tags: string[]; people: string[] }): { tags: string[]; people: string[] } {
  const tags = new Set<string>(), people = new Set<string>();
  for (const t of vocab.tags) if (t.length >= 2 && t !== '클로드' && text.includes(t)) tags.add(t);
  for (const [re, tag] of LEX) if (re.test(text)) tags.add(tag);
  for (const n of vocab.people) if (n.length >= 2 && text.includes(n)) people.add(n);
  for (const re of [WITH, MET, TITLED]) { re.lastIndex = 0; let m; while ((m = re.exec(text))) if (!NOT_PEOPLE.has(m[1]) && !tags.has(m[1])) people.add(m[1]); }
  // 이미 아는 이름의 일부만 잡힌 것은 뺀다(예: "민준"을 아는데 "민준이"가 잡힌 경우)
  for (const n of [...people]) if ([...people].some(o => o !== n && n.startsWith(o) && n.length === o.length + 1 && n.endsWith('이'))) people.delete(n);
  return { tags: [...tags], people: [...people] };
}
