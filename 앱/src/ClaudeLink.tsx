// 설정의 「클로드 연결」 칸. 계산은 linkstate.ts에 있다. 처음 받은 사람이 설치, 로그인, 다시 켜기, 시험의 순서를 화면에서 따라 하게 한다
import { ReactNode, useEffect, useState } from 'react';
import { BREW_CMD, INSTALL_CMD, linkView, LinkStatus, LinkTest, WorkReg, workRegText } from './linkstate';
import { WORK_KIND, WORK_OFF_CMD, workCmd } from './worklog';
import { recsOf, useV, workLinkAt } from './store';
import { getToken } from './sync';
import { go } from './ui';
import { post, useBusy } from './Desk';
import { authHeaders, useSync } from './sync';
import { Ico } from './ui';

let lastTest: LinkTest | null = null; // 설정 화면을 다시 열어도 방금 시험한 결과가 남게

export function ClaudeLink({ copy }: { copy: (text: string, what: string) => void }) {
  const sync = useSync(), on = sync !== 'off', [st, setSt] = useState<LinkStatus | null>(null), [test, setTest] = useState<LinkTest | null>(lastTest), [busy, run] = useBusy('claude-test'), [checking, setChecking] = useState(false);
  const check = async () => { setChecking(true); try { const r = await fetch('/api/claude/status', { headers: authHeaders() }); setSt(r.ok ? await r.json() : { bridge: false }); } catch { setSt({ bridge: false }); } setChecking(false); };
  useEffect(() => { if (on) check(); }, [on]);
  const tryIt = () => run(async () => { let t: LinkTest; try { t = await post('/api/claude/test', {}); } catch (e: any) { t = { ok: false, text: e?.message || '테스트하지 못했습니다', detail: e?.message }; } lastTest = t; setTest(t); await check(); });
  const v = linkView(st, test, on), ready = !!st && st.bridge && !st.old && !!st.found;
  const cmd = (text: string, what: string) => <span className="cl-cmd"><code>{text}</code><button type="button" className="btn sm" aria-label={`${what} 복사`} onClick={() => copy(text, what)}><Ico k="clip" />복사</button></span>;
  const STEPS: [string, string, ReactNode, string][] = [
    ['install', 'Claude Code 설치', <>{cmd(INSTALL_CMD, '설치 명령')}<small>Homebrew를 쓴다면 {BREW_CMD} 로도 설치할 수 있습니다.</small></>, '맥에서 터미널 앱을 열고 아래 명령을 붙여 넣어 실행합니다.'],
    ['login', '로그인', cmd('claude', '실행 명령'), '터미널에서 아래 명령을 실행하고, 브라우저가 열리면 본인의 Claude 계정으로 로그인합니다. 유료 요금제나 API 결제 계정이 필요합니다. 입력 칸이 보이면 Control과 C를 두 번 눌러 종료합니다.'],
    ['restart', '결 앱 다시 실행', null, '결 앱을 완전히 종료한 뒤 다시 실행합니다. 맥 앱은 Command와 Q를 눌러 종료한 뒤 다시 열고, 결 열기 파일로 실행했다면 터미널 창을 닫고 다시 실행합니다.'],
    ['test', '연결 테스트', null, '이 화면에서 연결 테스트를 누릅니다. 클로드가 답하면 연결된 것입니다.'],
  ];
  const at = v.step === 'done' ? STEPS.length : STEPS.findIndex(x => x[0] === v.step);
  return <section className="cl"><h2>클로드 연결</h2>
    <p>회의 정리, 손글씨 사진 읽기, 클로드에게 요청 같은 기능은 이 맥에 설치된 Claude Code를 실행해 사용합니다. 채팅용 Claude 앱이나 웹사이트에 로그인해 둔 것만으로는 연결되지 않고, 터미널에서 사용하는 Claude Code를 따로 설치해야 합니다. 연결하지 않아도 나머지 기능은 그대로 쓸 수 있습니다.</p>
    <div className="trow"><div className="o"><b>연결 상태</b><small role="status" data-tone={v.tone}>{v.text}</small>{ready && st!.path ? <small>설치된 자리: {st!.path}</small> : null}</div>
      <div className="ctl"><button className="btn sm" disabled={!on || checking || busy} onClick={check}>{checking ? '확인 중' : '다시 확인'}</button><button className="btn sm p" disabled={!on || !ready || busy} onClick={tryIt}>{busy ? '테스트 중' : '연결 테스트'}</button></div></div>
    {busy ? <p className="note-ex" role="status">클로드에게 짧은 질문 하나를 보내고 답을 기다립니다. 30초쯤 걸릴 수 있습니다.</p> : null}
    {v.step === 'done' ? <p className="note-ex">하루 한 문제, 일기 초안, 주간 돌아보기처럼 클로드가 알아서 하는 자동화는 이 맥의 Claude Code 구독 사용량을 씁니다. 설정의 자동화에서 무엇이 켜져 있는지 확인하고 필요한 것만 켜 두세요.</p> : null}
    {v.step !== 'done' ? <ol className="shc-steps cl-steps">{STEPS.map(([k, title, extra, desc], i) => <li key={k} {...(i === at ? { 'data-now': '' } : i < at ? { 'data-done': '' } : {})}><span className="shc-n">{i < at ? <Ico k="check" /> : i + 1}</span><div><b>{title}{i === at ? <i>지금 할 일</i> : null}</b><span>{desc}</span>{extra}</div></li>)}</ol> : null}
  </section>;
}

/* 설정의 「Claude Code 작업 기록」 칸(2026-12-02, worklog.ts). 다른 폴더의 Claude Code 세션에서 한 일을 결에 쌓으려면 Claude Code에 결의 좁은 창구(/mcp/work)를 한 번 등록해야 한다.
   등록은 사용자가 터미널에서 직접 한다(결이 Claude Code의 설정을 고치지 않는다). Claude Code는 이 맥에서 돌므로 주소는 늘 이 맥의 주소다. 비밀번호를 따로 정했으면 화면에는 가리고 복사할 때만 넣는다 */
export function WorkLink({ copy }: { copy: (text: string, what: string) => void }) {
  useV(); const on = useSync() !== 'off', tok = getToken(), origin = `http://127.0.0.1:${location.port || '8787'}`, full = workCmd(origin, tok), shown = tok === 'dev' ? full : workCmd(origin, '(서버 비밀번호)');
  const at = workLinkAt(), n = recsOf(WORK_KIND).filter(r => !r.sample).length, when = at ? new Date(at).toLocaleString('ko-KR', { month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  // 등록 상태: 다리가 Claude Code에 물어본다. 버튼을 누르면 다리가 등록하거나 해제한다(linkstate.ts)
  const [reg, setReg] = useState<WorkReg | null>(null), [busy, run] = useBusy('claude-work');
  const ask = async (what: 'status' | 'add' | 'remove') => { try { setReg(await post('/api/claude/work', { do: what })); } catch { setReg({ bridge: false }); } };
  useEffect(() => { if (on) ask('status'); }, [on]);
  const v = workRegText(reg, on), ok = !!reg?.on && !!reg.same, can = on && !!reg && reg.bridge && reg.found !== false;
  const cmd = (text: string, real: string, what: string) => <span className="cl-cmd"><code>{text}</code><button type="button" className="btn sm" aria-label={`${what} 복사`} onClick={() => copy(real, what)}><Ico k="clip" />복사</button></span>;
  return <section className="cl"><h2>Claude Code 작업 기록</h2>
    <p>다른 폴더에서 Claude Code로 한 일을 결에 작업 기록으로 저장합니다. 등록해 두면 클로드가 일을 마칠 때 한 일, 방법, 다룬 파일, 결정한 내용, 남은 일을 기록하고 관련 할 일이나 업무에 연결합니다. 다음에 같은 폴더에서 작업하거나 같은 일을 이어서 할 때 클로드가 지난 작업 기록을 읽을 수 있습니다. Claude Code는 이 연결을 통해 작업 기록과 할 일, 업무, 프로젝트의 제목만 볼 수 있고 일기나 가계부 같은 다른 기록은 볼 수 없습니다.</p>
    <div className="trow"><div className="o"><b>등록 상태</b><small role="status" data-tone={v.tone}>{busy ? '처리 중입니다. 몇 초 정도 걸립니다.' : v.text}</small>{at ? <small>Claude Code가 마지막으로 연결한 시간은 {when}입니다. 작업 기록 {n.toLocaleString('ko-KR')}건.</small> : null}</div>
      <div className="ctl">{ok ? <button className="btn sm" disabled={busy} onClick={() => run(() => ask('remove'))}>등록 해제</button> : <button className="btn sm p" disabled={!can || busy} onClick={() => run(() => ask('add'))}>{reg?.on ? '다시 등록' : 'Claude Code에 등록'}</button>}
        {n ? <button className="btn sm" onClick={() => go('k/' + WORK_KIND)}>작업 기록 보기</button> : null}</div></div>
    <ol className="shc-steps cl-steps">
      <li {...(ok ? { 'data-done': '' } : { 'data-now': '' })}><span className="shc-n">{ok ? <Ico k="check" /> : 1}</span><div><b>Claude Code에 등록{ok ? null : <i>지금 할 일</i>}</b><span>위의 등록 버튼을 누르면 이 맥의 모든 폴더에서 연결할 수 있습니다. 버튼이 작동하지 않으면 터미널 앱에서 아래 명령을 한 번 실행해 주세요.</span>{cmd(shown, full, '등록 명령')}</div></li>
      <li><span className="shc-n">2</span><div><b>Claude Code 다시 시작</b><span>열려 있는 Claude Code 세션은 닫고 다시 엽니다. 새로 연 세션부터 연결됩니다.</span></div></li>
      <li><span className="shc-n">3</span><div><b>작업 및 기록</b><span>작업이 끝나면 클로드가 작업 기록을 저장하고 한 줄로 알립니다. 「결에 작업 기록 남겨 줘」라고 직접 말해도 됩니다. 기록하지 말라고 하면 그 세션에서는 기록하지 않습니다. 결 앱이 꺼져 있으면 기록할 수 없습니다.</span><small>직접 해제하려면 터미널에서 {WORK_OFF_CMD} 를 실행합니다.</small></div></li>
    </ol>
  </section>;
}
