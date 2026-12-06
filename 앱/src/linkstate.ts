// 설정의 「클로드 연결」(2026-12-02): 처음 받은 사람이 클로드 연결에서 막혀서 만들었다. 다리가 켜져 있는지, 이 맥에 Claude Code가 있는지, 실제로 답하는지를 알려 주고 다음에 할 일을 짚는다.
// 여기에는 계산만 둔다: 시험 실행의 결과 읽기(다리가 쓴다)와, 상태를 화면 글과 다음 단계로 바꾸기. 화면은 ClaudeLink.tsx, 다리의 주소는 /claude/status와 /claude/test, 서버는 /api/claude/status와 /api/claude/test
export interface LinkStatus { bridge: boolean; old?: boolean; found?: boolean; path?: string; version?: string }
export interface LinkTest { ok: boolean; found?: boolean; login?: boolean; text: string; detail?: string }
export type LinkStep = 'install' | 'login' | 'restart' | 'test' | 'done';

export const INSTALL_CMD = 'curl -fsSL https://claude.ai/install.sh | bash', BREW_CMD = 'brew install --cask claude-code';

// 시험 실행(claude -p … --output-format json)의 결과 읽기. code가 -1이면 실행 파일을 찾지 못한 것이다
export function testResult(code: number | null, out: string, err: string): LinkTest {
  if (code === -1) return { ok: false, found: false, text: '이 맥에서 Claude Code를 찾지 못했습니다.' };
  let j: any = null; try { j = JSON.parse(String(out || '')); } catch { /* 글로 온 답 */ }
  if (code === 0 && j && !j.is_error) return { ok: true, found: true, text: '클로드가 답했습니다.' };
  const all = [j && typeof j.result === 'string' ? j.result : '', String(err || ''), j ? '' : String(out || '')].join('\n').trim();
  const login = /\/login|log(?:ged)? ?in|sign(?:ed)? ?in|authenticat|api key|credential|oauth|unauthorized|\b401\b/i.test(all);
  return { ok: false, found: true, login, text: login ? 'Claude Code에 로그인되어 있지 않습니다.' : 'Claude Code가 답하지 못했습니다.', ...(all ? { detail: all.replace(/\s+/g, ' ').slice(0, 240) } : {}) };
}

// 상태를 화면 글과 다음에 할 단계로. s가 null이면 아직 확인 중이다
export function linkView(s: LinkStatus | null, t: LinkTest | null, serverOn: boolean): { tone: 'ok' | 'bad' | 'idle'; text: string; step: LinkStep | null } {
  if (!serverOn) return { tone: 'idle', text: '이 맥의 결 서버에 연결되어 있을 때 확인할 수 있습니다.', step: null };
  if (!s) return { tone: 'idle', text: '확인하는 중입니다.', step: null };
  if (!s.bridge) return { tone: 'bad', text: '클로드 연결 프로그램(클로드 다리)이 꺼져 있습니다. 이 맥에서 Claude Code를 찾지 못했거나, 결 앱을 실행한 뒤에 설치한 경우입니다. 아래 순서대로 설치하고 결 앱을 다시 실행해 주세요.', step: 'install' };
  if (s.old) return { tone: 'bad', text: '클로드 연결 프로그램(클로드 다리)이 이전 버전으로 실행되고 있어 상태를 확인하지 못했습니다. 결 앱을 완전히 종료한 뒤 다시 실행해 주세요.', step: 'restart' };
  if (!s.found || (t && t.found === false)) return { tone: 'bad', text: '이 맥에 Claude Code가 설치되어 있지 않습니다. 아래 순서대로 설치해 주세요.', step: 'install' };
  const ver = s.version ? `(${s.version})` : '';
  if (!t) return { tone: 'idle', text: `Claude Code가 설치되어 있습니다${ver}. 연결 테스트를 눌러 실제로 답하는지 확인해 주세요.`, step: 'test' };
  if (t.ok) return { tone: 'ok', text: `연결되었습니다. Claude Code가 설치되어 있고${ver} 클로드가 답했습니다.`, step: 'done' };
  if (t.login) return { tone: 'bad', text: '설치는 되어 있지만 로그인되어 있지 않습니다. 터미널에서 claude를 실행해 로그인해 주세요.', step: 'login' };
  return { tone: 'bad', text: `Claude Code가 답하지 못했습니다.${t.detail ? ` 받은 내용: ${t.detail}` : ''}`, step: 'test' };
}

/* 작업 기록 창구를 Claude Code에 등록하기(2026-12-06, 사용자가 깃허브로 나누기 전에 물음: 남들도 쉽게 연결할 수 있나).
   그전에는 설정 화면이 명령을 보여 주고 사용자가 터미널에서 실행했다. 이제 화면의 버튼을 누르면 다리가 `claude mcp add`를 대신 실행한다(사용자가 누를 때만. 자동화와 규칙은 부르지 못한다).
   등록 이름은 worklog.ts의 WORK_SERVER와 같아야 한다(시험이 견준다). 이 파일은 다리(node)가 바로 불러 쓰므로 다른 파일을 불러오지 않는다 */
export const WORK_NAME = 'gyeol';
export const workUrl = (server: string): string => server.replace(/\/+$/, '') + '/mcp/work';
export const workAddArgs = (server: string, token: string): string[] => ['mcp', 'add', '--scope', 'user', '--transport', 'http', WORK_NAME, workUrl(server), '--header', `Authorization: Bearer ${token || 'dev'}`];
export const WORK_GET_ARGS = ['mcp', 'get', WORK_NAME], WORK_REMOVE_ARGS = ['mcp', 'remove', '--scope', 'user', WORK_NAME];
export interface WorkReg { bridge: boolean; found?: boolean; on?: boolean; url?: string; same?: boolean; error?: string }
// `claude mcp get`의 답 읽기: 등록되어 있는지, 등록된 주소가 이 서버의 것인지. 머리말의 비밀번호는 읽지 않는다
export function workRegOf(code: number | null, out: string, want: string): WorkReg {
  if (code === -1) return { bridge: true, found: false };
  const m = code === 0 ? /^\s*URL:\s*(\S+)/m.exec(String(out || '')) : null;
  return m ? { bridge: true, found: true, on: true, url: m[1], same: m[1].replace(/\/+$/, '') === want.replace(/\/+$/, '') } : { bridge: true, found: true, on: false };
}
export function workRegText(r: WorkReg | null, serverOn: boolean): { tone: 'ok' | 'bad' | 'idle'; text: string } {
  if (!serverOn) return { tone: 'idle', text: '이 맥의 결 서버에 연결되어 있을 때 확인할 수 있습니다.' };
  if (!r) return { tone: 'idle', text: '확인하는 중입니다.' };
  if (!r.bridge) return { tone: 'bad', text: '클로드 연결 프로그램(클로드 다리)이 꺼져 있어 확인할 수 없습니다. 결 앱을 다시 실행해 주세요.' };
  if (r.found === false) return { tone: 'bad', text: '이 맥에 Claude Code가 설치되어 있지 않습니다. 먼저 위의 클로드 연결에서 설치해 주세요.' };
  if (r.error) return { tone: 'bad', text: r.error };
  if (!r.on) return { tone: 'idle', text: '아직 Claude Code에 등록되어 있지 않습니다. 등록 버튼을 눌러 주세요.' };
  if (!r.same) return { tone: 'bad', text: `다른 주소(${r.url})로 등록되어 있습니다. 다시 등록을 누르면 이 맥의 결 주소로 바뀝니다.` };
  return { tone: 'ok', text: 'Claude Code에 등록되어 있습니다. 새로 여는 Claude Code부터 연결됩니다.' };
}
