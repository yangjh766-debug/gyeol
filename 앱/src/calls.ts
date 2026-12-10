// 통화 요약 넣기(2026-12-10, 사용자 요청: 에이닷 통화 연동)의 계산.
// 에이닷 전화에는 밖에서 부를 수 있는 창구(API)와 자동 내보내기가 없다(2026-12-10 조사). 그래서 통화 요약 화면에서 공유한 글을 받는다:
// 아이폰의 공유에서 메모 앱의 결 폴더에 넣거나(메모 끌어오기), 단축어로 보내거나, 맥에서 빠른 입력에 "통화: 상대, 내용"으로 적는다.
// 받은 글은 회의록 종류의 기록이 된다(참석에 상대 이름, 태그에 통화). 할 일과 결정은 회의록 창의 「회의 정리」가 뽑는다(intake.ts).
// 에이닷이 실제로 내보내는 글의 모양은 확인하지 못했다. 그래서 모양을 정해 두지 않고 흔한 단서(통화 요약, 에이닷, "○○님과의 통화", 날짜 한 줄)만 본다.
// 화면과 떨어진 계산이라 inbound.test.ts로 시험한다. capture.ts(빠른 입력과 단축어)와 pull.ts(메모 끌어오기)가 부른다. 다른 파일을 불러오지 않는다.

const HEAD = /^통화\s*[:：]\s*/;
const MARK = /(통화\s*(요약|녹음|내용|기록|메모)|에이닷|A\.\s*전화|T\s*전화)/i;
export const CALL_TAG = '통화';

// 통화 글로 볼지: "통화:"로 시작하거나, 여러 줄이고 앞머리에 통화 요약이라는 단서가 있을 때
export function looksLikeCall(text: unknown): boolean {
  const t = typeof text === 'string' ? text.trim() : ''; if (!t) return false;
  if (HEAD.test(t)) return t.replace(HEAD, '').trim().length > 0;
  return t.includes('\n') && t.length >= 40 && MARK.test(t.slice(0, 200));
}
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
// 이름으로 쓸 만한 글만: 전화번호뿐이거나 너무 긴 것은 버린다
const nameOf = (s: string): string => { const t = tidy(s.replace(/["'「」()[\]]/g, ' ')).replace(/\s*(님|씨)$/, ''); return !t || t.length > 20 || /^[\d\s+\-.]+$/.test(t) || /https?:|@/.test(t) ? '' : t; };
const pad = (n: number) => String(n).padStart(2, '0');
const okDay = (y: number, m: number, d: number): string => { const t = new Date(Date.UTC(y, m - 1, d)); return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? `${y}-${pad(m)}-${pad(d)}` : ''; };
// 앞의 몇 줄에서 날짜를 찾는다. 해가 없으면 오늘의 해. 앞날의 날짜는 받지 않는다
function dayIn(lines: string[], today: string): string {
  for (const l of lines.slice(0, 6)) {
    let m = l.match(/(20\d{2})\s*[.\-/년]\s*(\d{1,2})\s*[.\-/월]\s*(\d{1,2})/), d = m ? okDay(Number(m[1]), Number(m[2]), Number(m[3])) : '';
    if (!d) { m = l.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/); d = m ? okDay(Number(today.slice(0, 4)), Number(m[1]), Number(m[2])) : ''; }
    if (d && d <= today) return d;
  }
  return today;
}
function whoIn(lines: string[]): string {
  for (const l of lines.slice(0, 8)) {
    const a = l.match(/^(통화\s*상대|상대방?|발신자?|수신자?|참석자?)\s*[:：]\s*(.+)$/); if (a) { const n = nameOf(a[2].split(/[,/]/)[0]); if (n) return n; }
    const b = l.match(/([가-힣A-Za-z0-9 ]{2,20}?)\s*(님|씨)?\s*(과|와)의?\s*통화/); if (b) { const n = nameOf(b[1]); if (n && !MARK.test(n)) return n; }
  }
  return '';
}
export function callDraft(text: string, today: string): { kind: 'meeting'; title: string; body: string; props: Record<string, any>; note: string } {
  const raw = String(text || '').trim(), head = HEAD.test(raw), t = raw.replace(HEAD, '').trim(), lines = t.split('\n').map(tidy).filter(Boolean);
  let who = '', body = t, title = '';
  if (head && lines.length === 1) { // "통화: 김가나, 견적서 수정본을 금요일까지 받기로 함"
    const parts = lines[0].split(/\s*,\s*/), first = nameOf(parts[0]);
    if (parts.length > 1 && first && first.length <= 12) { who = first; body = parts.slice(1).join(', '); } else body = lines[0];
    title = who ? `${who} 통화` : `통화: ${body.slice(0, 30)}`;
  } else {
    who = whoIn(lines);
    const first = lines.find(l => !MARK.test(l) && !/^(통화\s*상대|상대방?|발신자?|수신자?|참석자?|날짜|일시|시간)\s*[:：]/.test(l) && !/^\s*20\d{2}\s*[.\-/년]/.test(l)) || '';
    title = who ? `${who} 통화` : first ? `통화: ${first.slice(0, 30)}` : '통화 기록';
  }
  return { kind: 'meeting', title, body, props: { date: dayIn(lines, today), people: who ? [who] : [], tags: [CALL_TAG] },
    note: `통화 기록으로 회의록에 저장합니다${who ? `. 상대: ${who}` : ''}. 기록 창의 회의 정리에서 할 일을 뽑을 수 있습니다` };
}
