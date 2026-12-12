// 사진 크게 보기(2026-12-02, 사용자 요청): 기록 창의 사진을 누르면 화면 가득 띄운다. 처음에는 화면에 맞추고, 사진을 누르면 원래 크기로 바뀌어 스크롤로 훑는다(표를 찍은 화면처럼 글자가 작은 사진을 읽을 때).
// 기록 창의 사진 칸(Shot)도 여기에 둔다: 사진을 자르지 않고 원래 비율 그대로 보인다.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePhoto } from './store';
import { Ico } from './ui';
import { isVideoId } from './journal';
import { videoUrl } from './video';

export function Shot({ id, onOpen, onRemove }: { id: string; onOpen: () => void; onRemove: () => void }) {
  const url = usePhoto(id, 'full'), vid = isVideoId(id);
  return <div className="shot" {...(vid ? { 'data-video': '' } : {})}><button type="button" className="shot-b" aria-label={vid ? '영상 보기' : '사진 크게 보기'} onClick={onOpen}>{url ? <img src={url} alt={vid ? '영상' : '사진'} draggable={false} /> : <span className="shot-w" />}{vid ? <i className="vplay" aria-hidden="true" /> : null}</button>
    <button className="x" aria-label="사진 삭제" onClick={onRemove}><Ico k="x" /></button></div>;
}

export function PhotoViewer({ ids, at, onClose }: { ids: string[]; at: number; onClose: () => void }) {
  const [i, setI] = useState(Math.max(0, Math.min(ids.length - 1, at))), [big, setBig] = useState(false), box = useRef<HTMLDivElement>(null), url = usePhoto(ids[i], 'full');
  const go = (d: number) => { setBig(false); setI(x => (x + d + ids.length) % ids.length); };
  useEffect(() => {
    // 기록 창의 닫기 단축키보다 먼저 받는다: Esc는 사진 보기만 닫는다
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onClose(); } else if (ids.length > 1 && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); e.stopPropagation(); go(e.key === 'ArrowLeft' ? -1 : 1); } };
    addEventListener('keydown', key, true); return () => removeEventListener('keydown', key, true);
  }, [ids.length]);
  // 원래 크기로 바꿀 때 누른 자리가 화면 가운데에 오게 스크롤한다
  const toggle = (e: React.MouseEvent<HTMLImageElement>) => {
    const img = e.currentTarget, r = img.getBoundingClientRect(), fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height, next = !big; setBig(next);
    if (next) requestAnimationFrame(() => { const el = box.current; if (!el) return; el.scrollLeft = fx * el.scrollWidth - el.clientWidth / 2; el.scrollTop = fy * el.scrollHeight - el.clientHeight / 2; });
  };
  return createPortal(<div className="phv" role="dialog" aria-label="사진 크게 보기" aria-modal="true">
    <div ref={box} className="phv-b" {...(big ? { 'data-big': '' } : {})} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      {isVideoId(ids[i]) ? (videoUrl(ids[i]) ? <video key={ids[i]} src={videoUrl(ids[i])!} poster={url || undefined} controls autoPlay playsInline /> : <p className="phv-no">샘플에서는 새로 올린 영상만 볼 수 있습니다.</p>) : url ? <img src={url} alt="사진" draggable={false} onClick={toggle} /> : null}</div>
    <div className="phv-t">{ids.length > 1 ? <span className="phv-n">{i + 1} / {ids.length}</span> : null}
      {isVideoId(ids[i]) ? null : <button type="button" className="phv-k" onClick={() => setBig(!big)}>{big ? '화면에 맞춤' : '원래 크기'}</button>}
      <button type="button" className="phv-k rnd" aria-label="닫기" onClick={onClose}><Ico k="x" /></button></div>
    {ids.length > 1 ? <><button type="button" className="phv-a" data-d="l" aria-label="이전 사진" onClick={() => go(-1)}><Ico k="left" /></button><button type="button" className="phv-a" data-d="r" aria-label="다음 사진" onClick={() => go(1)}><Ico k="right" /></button></> : null}
  </div>, document.body);
}
