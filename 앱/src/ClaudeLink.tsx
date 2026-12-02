// 설정의 「클로드 연결」 칸. 계산은 linkstate.ts에 있다. 처음 받은 사람이 설치, 로그인, 다시 켜기, 시험의 순서를 화면에서 따라 하게 한다
import { ReactNode, useEffect, useState } from 'react';
import { BREW_CMD, INSTALL_CMD, linkView, LinkStatus, LinkTest } from './linkstate';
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
    {v.step === 'done' ? <p className="note-ex">하루 한 문제, 일기 초안, 주간 돌아보기처럼 클로드가 알아서 하는 자동화는 이 맥의 Claude Code 구독 사용량을 씁니다. 설정의 자동화에서 무엇이 켜져 있는지 확인하고 쓸 것만 켜 두세요.</p> : null}
    {v.step !== 'done' ? <ol className="shc-steps cl-steps">{STEPS.map(([k, title, extra, desc], i) => <li key={k} {...(i === at ? { 'data-now': '' } : i < at ? { 'data-done': '' } : {})}><span className="shc-n">{i < at ? <Ico k="check" /> : i + 1}</span><div><b>{title}{i === at ? <i>지금 할 일</i> : null}</b><span>{desc}</span>{extra}</div></li>)}</ol> : null}
  </section>;
}
