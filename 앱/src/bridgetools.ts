// 클로드 다리가 Claude Code에 허락할 도구를 정하는 계산. 다리(도구/클로드다리.mjs)가 바로 불러 쓰고 logic.test.ts로 시험한다.
// 방식은 하나다: 이 맥의 Claude Code에 지금 보이는 도구 이름을 모두 받아 와서, 그 일에 허락할 것만 고르고 나머지 연결(MCP) 도구는 전부 이름으로 막는다.
// 실행의 첫 줄에서 허락하지 않은 도구가 하나라도 보이면(strays) 다리가 일을 시작하기 전에 멈춘다. 파일과 명령 도구는 --tools ''로 처음부터 주지 않는다.
// node가 바로 불러 쓰므로 다른 파일을 불러오지 않는다.

// 일기 초안과 돌아보기(ext 표시)에 허락하는 읽기 도구. 메일은 제목과 보낸 사람을 주는 찾기 도구만(본문을 여는 도구는 주지 않는다)
export const READ_TOOLS: Record<string, string[]> = { calendar: ['list_events', 'get_event', 'list_calendars', 'search_events'], mail: ['search_threads'] };
export const SERVER_OF: Record<string, RegExp> = { calendar: /^mcp__claude_ai_.*Calendar__/i, mail: /^mcp__claude_ai_.*Gmail__/i };
const last = (t: string) => t.split('__').pop() || '';
const conn = (t: string) => t.startsWith('mcp__');

// 일기 초안과 돌아보기: 켠 연결(ext)의 읽기 도구만 허락하고, 결 도구(mcp__jachwi__)는 그대로 두며 나머지 연결 도구는 막는다. 찾지 못한 연결은 missing
export function splitTools(tools: string[], ext: string[], read: Record<string, string[]> = READ_TOOLS): { allow: string[]; deny: string[]; missing: string[] } {
  const allow: string[] = [], missing: string[] = [];
  for (const x of ext) { const hit = tools.filter(t => SERVER_OF[x]?.test(t) && (read[x] || []).includes(last(t))); if (hit.length) allow.push(...hit); else missing.push(x); }
  return { allow, missing, deny: tools.filter(t => conn(t) && !t.startsWith('mcp__jachwi__') && !allow.includes(t)) };
}
// 달력 일정 가져오기(하루와 기간): 달력의 일정 목록 도구만 허락하고 결 도구를 포함한 나머지 연결 도구는 모두 막는다. ok는 일정 목록 도구가 있는지
export function agendaTools(tools: string[], names: string[] = ['list_events', 'list_calendars']): { allow: string[]; deny: string[]; ok: boolean } {
  const allow = tools.filter(t => SERVER_OF.calendar.test(t) && names.includes(last(t)));
  return { allow, deny: tools.filter(t => conn(t) && !allow.includes(t)), ok: allow.some(t => last(t) === 'list_events') };
}
// 구글 캘린더로 보내기(2026-12-01): 구글 캘린더 커넥터의 일정 만들기 도구 하나(create_event)만 허락한다.
// 고치기, 지우기, 초대 응답, 메일, 드라이브, 다른 연결의 도구, 결 도구까지 모두 이름으로 막는다. 같은 이름의 도구가 둘 이상 보이면 어느 달력인지 알 수 없어 허락하지 않는다.
// why: 허락하지 못한 까닭(connector: 구글 캘린더 연결이 없음, tool: 연결은 있는데 만들기 도구가 보이지 않음, many: 만들기 도구가 여럿)
export const CREATE_TOOL = 'create_event';
export function createTools(tools: string[]): { allow: string[]; deny: string[]; why: null | 'connector' | 'tool' | 'many' } {
  const hit = tools.filter(t => SERVER_OF.calendar.test(t) && last(t) === CREATE_TOOL), allow = hit.length === 1 ? hit : [];
  const why = allow.length ? null : !tools.some(t => SERVER_OF.calendar.test(t)) ? 'connector' : hit.length > 1 ? 'many' : 'tool';
  return { allow, deny: tools.filter(t => conn(t) && !allow.includes(t)), why };
}
// 실행의 첫 줄에 보인 도구 가운데 허락하지 않은 것(하나라도 있으면 시작하기 전에 멈춘다). keep: 따로 허락한 이름 앞부분(일기 초안의 결 도구)
export const strays = (visible: string[], allow: string[], keep: string[] = []): string[] => visible.filter(t => !allow.includes(t) && !keep.some(k => t.startsWith(k)));

// 업무 연동(2026-12-10, 사용자 요청: 업무에 슬랙과 지메일, 구글 드라이브를 연동): 받은 요청 가져오기와 관련 자료 찾기에 허락하는 읽기 도구.
// 메일은 찾기 도구 하나(제목, 보낸 사람, 미리보기 글. 본문을 여는 도구는 주지 않는다), 슬랙은 찾기와 읽기 도구(보내기, 초안, 예약, 캔버스 만들기는 주지 않는다),
// 드라이브는 찾기와 최근 파일 목록(내용을 내려받거나 읽는 도구, 만들기, 공유, 휴지통은 주지 않는다). 결 도구를 포함한 나머지 연결 도구는 모두 이름으로 막는다.
export const INBOUND_TOOLS: Record<string, string[]> = {
  mail: ['search_threads'],
  slack: ['slack_search_public', 'slack_search_public_and_private', 'slack_read_channel', 'slack_read_thread', 'slack_search_channels', 'slack_search_users'],
  kakao: ['kakao_list_chats', 'kakao_read_messages', 'kakao_search'], // 이 맥에 따로 둔 카카오톡 읽기 도구. 첨부를 받는 도구는 주지 않는다
  drive: ['search_files', 'list_recent_files'],
};
export const INBOUND_SERVER: Record<string, RegExp> = { mail: SERVER_OF.mail, slack: /^mcp__claude_ai_.*Slack__/i, kakao: /^mcp__kakao__/i, drive: /^mcp__claude_ai_.*Drive__/i };
// allow: 고른 출처의 읽기 도구, missing: 연결을 찾지 못한 출처, ok: 하나라도 읽을 수 있는지
export function inboundTools(tools: string[], srcs: string[], read: Record<string, string[]> = INBOUND_TOOLS): { allow: string[]; deny: string[]; missing: string[]; ok: boolean } {
  const allow: string[] = [], missing: string[] = [];
  for (const x of srcs) { const hit = INBOUND_SERVER[x] ? tools.filter(t => INBOUND_SERVER[x].test(t) && (read[x] || []).includes(last(t))) : []; if (hit.length) allow.push(...hit); else missing.push(x); }
  return { allow, missing, deny: tools.filter(t => conn(t) && !allow.includes(t)), ok: allow.length > 0 };
}
// 읽다가 오류가 난 출처: 그 출처의 도구를 불렀는데 한 번도 성공하지 못한 곳(로그인이 풀렸거나 권한이 없는 때). bad: 오류로 끝난 도구 이름, good: 성공한 도구 이름
export function inboundUnread(srcs: string[], bad: string[], good: string[]): string[] {
  return srcs.filter(x => INBOUND_SERVER[x] && bad.some(t => INBOUND_SERVER[x].test(t)) && !good.some(t => INBOUND_SERVER[x].test(t)));
}
