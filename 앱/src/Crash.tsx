import { Component, ReactNode } from 'react';

/* 화면 오류 막이(2026-12-01). 한 화면을 그리다 오류가 나도 앱 전체가 흰 화면이 되지 않게 그 자리에만 안내를 보인다.
   메뉴와 다른 화면은 그대로 쓸 수 있고, 기록은 기기 저장소에 있으므로 영향을 받지 않는다.
   App.tsx가 화면마다(주소를 열쇠로) 하나, 떠 있는 창마다 하나를 두고, main.tsx가 맨 바깥에 하나를 둔다. */
export class Crash extends Component<{ children?: ReactNode; what?: string; float?: boolean; onClose?: () => void }, { err: Error | null }> {
  state = { err: null as Error | null };
  static getDerivedStateFromError(err: Error) { return { err }; }
  componentDidCatch(err: Error) { console.error('화면 오류', err); }
  render() {
    const { err } = this.state;
    if (!err) return this.props.children;
    const { what = '이 화면', float, onClose } = this.props;
    return <div className={float ? 'crash float' : 'crash'} role="alert">
      <b>{what}을 표시하지 못했습니다</b>
      <p>기록은 그대로 있습니다. 다시 시도해도 같은 문제가 생기면 다른 메뉴로 이동하거나 앱을 새로 고쳐 주세요.</p>
      <div className="crash-b">
        <button className="btn" onClick={() => this.setState({ err: null })}>다시 시도</button>
        {onClose ? <button className="btn" onClick={() => { onClose(); this.setState({ err: null }); }}>닫기</button> : null}
        <button className="btn" onClick={() => location.reload()}>새로 고침</button>
      </div>
      <code>{String(err.message || err).slice(0, 300)}</code>
    </div>;
  }
}
