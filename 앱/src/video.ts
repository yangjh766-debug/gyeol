// 영상 올리기(2026-12-12, 사용자 요청: 여행일지에 영상을 올리기). 기록의 사진 목록(photos)에 사진과 함께 들어가고 id가 v-로 시작한다.
// 사진과 다른 점: 영상 파일은 줄이지 않고 그대로 서버의 사진 저장소에 올리고(/api/blob/<id>/full), 이 기기에는 미리보기 그림만 둔다.
//   - 기기 저장소(blobs)에는 { id, full: 미리보기 그림, thumb: 미리보기 그림 }을 넣는다. 사진을 그리는 곳은 모두 그림으로 다루고, 영상을 트는 곳만 videoUrl을 쓴다.
//   - 동기화는 영상 id의 큰 것(full)을 올리지도 받지도 않는다(sync.ts). 올린 영상을 미리보기 그림으로 덮어쓰지 않게.
//   - 서버가 꺼져 있으면 올릴 수 없다. 사진 포함 백업에는 영상이 들어가지 않고 미리보기 그림만 들어간다(파일이 커서. 영상은 앱 폴더의 .data에 있다).
// 샘플 판은 서버가 없으므로 이 창을 닫을 때까지만 틀 수 있게 주소를 기억한다.
import * as db from './db';
import { uid } from './model';
import { isVideoId, VIDEO_MAX, VIDEO_PREFIX } from './journal';
import { authHeaders, getToken } from './sync';
import { SAMPLE } from './ui';

const local = new Map<string, string>(); // 이번에 올린 영상의 주소(샘플 판과, 올린 직후 바로 틀 때)
const mb = (n: number) => Math.round(n / 1024 / 1024);

// 미리보기 그림: 영상의 앞부분 한 장면을 긴 쪽 720으로. 이 브라우저가 풀지 못하는 영상이면 어두운 바탕만 그린다
export async function posterOf(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
  const paint = (w: number, h: number, draw: boolean): Promise<Blob> => { const k = Math.min(1, 720 / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(w * k)); c.height = Math.max(2, Math.round(h * k)); const g = c.getContext('2d')!; g.fillStyle = '#1c1f26'; g.fillRect(0, 0, c.width, c.height); if (draw) try { g.drawImage(v, 0, 0, c.width, c.height); } catch { /* 풀지 못한 영상 */ } return new Promise((res, rej) => c.toBlob(b => b ? res(b) : rej(new Error('미리보기 그림을 만들지 못했습니다')), 'image/jpeg', 0.82)); };
  try {
    const ok = await new Promise<boolean>(res => { const t = setTimeout(() => res(false), 8000); v.onloadeddata = () => { clearTimeout(t); res(true); }; v.onerror = () => { clearTimeout(t); res(false); }; });
    if (!ok || !v.videoWidth) return await paint(1280, 720, false);
    await new Promise<void>(res => { const t = setTimeout(res, 3000); v.onseeked = () => { clearTimeout(t); res(); }; try { v.currentTime = Math.min(1, (v.duration || 2) / 3); } catch { clearTimeout(t); res(); } });
    // 사파리와 맥 앱은 장면이 실제로 그려지기 전에 뜨면 검은 그림이 나온다(2026-12-12, 같은 엔진으로 확인). 소리 없이 잠깐 틀고 다음 장면이 나올 때까지 기다렸다가 뜬다
    try { await v.play(); } catch { /* 틀지 못해도 그대로 떠 본다 */ }
    await new Promise<void>(res => { const t = setTimeout(res, 1500), cb = (v as any).requestVideoFrameCallback; if (typeof cb === 'function') cb.call(v, () => { clearTimeout(t); res(); }); else setTimeout(() => { clearTimeout(t); res(); }, 350); });
    v.pause();
    return await paint(v.videoWidth, v.videoHeight, true);
  } finally { URL.revokeObjectURL(url); v.removeAttribute('src'); }
}
// 올릴 수 있는 파일인지. 안 되면 까닭을 돌려준다
export function videoProblem(file: { type: string; size: number; name?: string }): string | null {
  if (!/^video\//.test(file.type) && !/\.(mp4|mov|m4v|webm)$/i.test(file.name || '')) return '영상 파일(mp4, mov)만 올릴 수 있습니다';
  if (file.size > VIDEO_MAX) return `영상이 너무 큽니다(${mb(file.size)}MB). ${mb(VIDEO_MAX)}MB까지 올릴 수 있습니다. 사진 앱에서 짧게 잘라 내보낸 뒤 다시 올려 주세요`;
  if (!file.size) return '빈 파일입니다';
  return null;
}
export async function addVideo(file: File): Promise<string> {
  const bad = videoProblem(file); if (bad) throw new Error(bad);
  const id = VIDEO_PREFIX + uid(), thumb = await posterOf(file);
  if (SAMPLE) { local.set(id, URL.createObjectURL(file)); await db.put('blobs', { id, full: thumb, thumb }); return id; }
  const put = async (size: 'full' | 'thumb', body: Blob, type: string) => { const r = await fetch(`/api/blob/${id}/${size}`, { method: 'PUT', headers: { ...authHeaders(), 'Content-Type': type }, body }).catch(() => null); if (!r || !r.ok) throw new Error('영상을 올리지 못했습니다. 맥에서 결 앱이 켜져 있는지 확인해 주세요'); };
  await put('thumb', thumb, 'image/jpeg'); await put('full', file, /^video\//.test(file.type) ? file.type : 'video/mp4');
  local.set(id, URL.createObjectURL(file)); await db.put('blobs', { id, full: thumb, thumb });
  return id;
}
// 틀 때 쓰는 주소: 방금 올린 것은 이 기기의 파일, 아니면 서버에서 이어 받는다
export const videoUrl = (id: string): string | null => !isVideoId(id) ? null : local.get(id) || (SAMPLE ? null : `/api/blob/${id}/full?token=${encodeURIComponent(getToken())}`);
