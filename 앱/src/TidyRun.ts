// 입력 다듬기의 실행(계산은 tidy.ts). 빠른 입력으로 기록을 만든 바로 뒤와, 단축어나 맥의 빠른 입력 창으로 들어온 기록이 동기화로 도착했을 때 클로드에게 한 번 맡긴다.
// 설정의 auto.tidy가 켜져 있고 이 맥의 서버에 연결되어 있을 때만 돈다. 결과는 화면이 기록에 입히고 실행 취소 한 번으로 돌린다. 화면을 떠나도 이어지게 모듈에 둔다
import type { Rec } from './model';
import { patchRec, S, setRemoteNew, showToast } from './store';
import { syncStatus } from './sync';
import { post } from './Desk';
import { SAMPLE } from './ui';
import { cleanSnap, TIDY_KEY, tidyApply, tidyEmpty, tidyKindOk, tidyReport } from './tidy';

const going = new Set<string>();
export const tidyOn = (): boolean => !SAMPLE && S.settings.auto?.tidy === true && syncStatus() !== 'off';
export function tidySoon(id: string, raw: string) {
  if (!tidyOn() || going.has(id)) return;
  const r = S.recs.get(id), k = r ? S.kinds.get(r.kind) : undefined; if (!r || !k || !tidyKindOk(k) || r.props[TIDY_KEY]) return;
  const snap = cleanSnap({ title: r.title, body: r.body, props: r.props, raw, space: r.space }, k); if (!snap) return;
  going.add(id);
  post('/api/tidy', { id, ...snap }).then(j => {
    const cur = S.recs.get(id); if (!j?.patch || !cur || cur.deleted) return;
    const p = tidyApply(cur, snap, j.patch); if (tidyEmpty(p)) return;
    patchRec(id, { ...(p.title != null ? { title: p.title } : {}), ...(p.space ? { space: p.space } : {}), props: { ...p.props, [TIDY_KEY]: { at: Date.now(), raw: snap.raw.slice(0, 300) } } }, { undo: true });
    showToast(tidyReport(k, p), true);
  }).catch((e: any) => { if (/다리/.test(String(e?.message || ''))) showToast(String(e.message)); }).finally(() => going.delete(id));
}
// 단축어와 맥의 빠른 입력 창으로 들어온 기록(숨은 값 cap): 이 기기에 처음 도착했고 만든 지 15분이 안 됐으면 맡긴다. 기기 두 대가 함께 맡기면 서버가 한 번만 받는다
setRemoteNew((recs: Rec[]) => { const now = Date.now(); for (const r of recs) if (r.props.cap && !r.deleted && now - r.createdAt < 15 * 60000) tidySoon(r.id, `${r.title}\n${r.body}`.trim()); });
