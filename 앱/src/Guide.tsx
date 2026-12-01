// 설명서: 앱 안에서 바로 여는 쓰는 법 안내. 내용은 발표 폴더의 "설명서 만들기.py"가 public/guide에 넣어 둔 페이지이고, 여기서는 떠 있는 창에 끼워 보여 주기만 한다.
// 샘플 버전(아티팩트)에서는 같은 페이지를 아티팩트의 곁들이 파일로 함께 올린다. 끼워 넣기가 막힌 곳에서는 새 창으로 여는 링크를 쓴다.
import { setUI } from './ui';
import { Ico } from './ui';

export const GUIDE_URL = 'guide/index.html';
export function Guide() {
  const close = () => setUI({ guide: false });
  return <>
    <div className="scrim" onClick={close} />
    <div className="gdw" role="dialog" aria-modal="true" aria-label="설명서">
      <div className="gdw-h"><b>설명서</b><span>화살표나 스페이스로 넘깁니다</span><a className="btn sm" href={GUIDE_URL} target="_blank" rel="noreferrer">새 창으로 열기</a><button className="btn rnd" aria-label="설명서 닫기" onClick={close}><Ico k="x" /></button></div>
      <iframe className="gdw-f" src={GUIDE_URL} title="결 설명서" />
    </div>
  </>;
}
