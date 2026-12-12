// 서버와 맞추기. 서버가 없으면 조용히 기기 안에서만 돈다.
import { useSyncExternalStore } from 'react';
import * as db from './db';
import { applyRemote, dirtyGen, DocType, S, setBlobFetcher, setDirtyHook } from './store';

export type SyncStatus = 'off' | 'ok' | 'syncing' | 'offline' | 'locked';
let status: SyncStatus = 'off', last = 0, timer: any, running = false, again = false;
const subs = new Set<() => void>();
const set = (s: SyncStatus) => { if (status !== s) { status = s; subs.forEach(f => f()); } };
export const useSync = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f); }; }, () => status);
export const lastSync = () => last;
export const syncStatus = (): SyncStatus => status;
// 서버와 한 번이라도 끝까지 동기화했는지. 처음 고르기는 이 뒤에만 묻는다(다른 기기에서 쓰던 기록이 아직 오지 않았을 뿐일 수 있다)
let synced = false;
export const syncedOnce = () => synced;
export const getToken = () => { try { return localStorage.getItem('jachwi-token') || 'dev'; } catch { return 'dev'; } };
export const setToken = (t: string) => { try { localStorage.setItem('jachwi-token', t); } catch { /* 저장소를 못 쓰면 이번 실행 동안만 */ } start(); };
const headers = () => ({ Authorization: 'Bearer ' + getToken() });
export const authHeaders = headers;

async function once() {
  if (running) { again = true; return; }
  running = true; set('syncing');
  try {
    const keys = await db.keys('dirty'), sent: [string, number][] = [], push: { type: DocType; id: string; doc: any; updatedAt: number }[] = [];
    for (const k of keys) {
      const i = k.indexOf(':'), type = k.slice(0, i) as DocType, id = k.slice(i + 1);
      if (type === 'blob') {
        const b = await db.get<any>('blobs', id);
        // 영상(id가 v-)은 올릴 때 서버에 바로 넣었다. 여기서는 미리보기 그림만 올린다(큰 것을 올리면 영상을 그림으로 덮어쓴다)
        if (b) for (const size of id.startsWith('v-') ? ['thumb'] : ['full', 'thumb']) { const r = await fetch(`/api/blob/${id}/${size}`, { method: 'PUT', headers: { ...headers(), 'Content-Type': 'image/jpeg' }, body: b[size] }); if (!r.ok) throw new Error('사진 올리기 ' + r.status); }
        sent.push([k, dirtyGen(k)]); continue;
      }
      const doc = type === 'rec' ? S.recs.get(id) : type === 'kind' ? S.kinds.get(id) : S.settings;
      if (doc) push.push({ type, id, doc, updatedAt: (doc as any).updatedAt || 0 });
      sent.push([k, dirtyGen(k)]);
    }
    let cursor = (await db.get<number>('meta', 'cursor')) || 0, more = true, first = true;
    while (more) {
      const r = await fetch('/api/sync', { method: 'POST', headers: { ...headers(), 'Content-Type': 'application/json' }, body: JSON.stringify({ since: cursor, push: first ? push : [] }) });
      if (r.status === 401) { set('locked'); return; }
      if (!r.ok) throw new Error('동기화 ' + r.status);
      const j = await r.json();
      await applyRemote(j.changes);
      cursor = j.cursor; more = !!j.more; first = false;
      await db.put('meta', cursor, 'cursor');
    }
    // 보내는 사이에 다시 고친 것은 표시를 남겨 다음에 또 보낸다
    for (const [k, g] of sent) if (dirtyGen(k) === g) await db.del('dirty', k);
    last = Date.now(); synced = true; set('ok');
  } catch (e) {
    set(navigator.onLine === false ? 'offline' : status === 'off' ? 'off' : 'offline');
  } finally {
    running = false;
    if (again) { again = false; schedule(300); }
  }
}
// 사진 한 장을 지금 바로 서버에 올린다. 사진을 붙여 클로드에게 요청할 때, 요청보다 사진이 먼저 서버에 가 있도록 쓴다(평소에는 동기화 때 올라간다)
export async function uploadBlob(id: string): Promise<void> {
  const b = await db.get<any>('blobs', id); if (!b) throw new Error('사진을 찾지 못했습니다. 다시 골라 주세요.');
  for (const size of id.startsWith('v-') ? ['thumb'] : ['full', 'thumb']) { const r = await fetch(`/api/blob/${id}/${size}`, { method: 'PUT', headers: { ...headers(), 'Content-Type': 'image/jpeg' }, body: b[size] }); if (!r.ok) throw new Error('사진을 서버에 올리지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
}
function schedule(ms = 900) { if (status === 'off' || status === 'locked') return; clearTimeout(timer); timer = setTimeout(once, ms); }
export const syncNow = () => once();

let wired = false;
export async function start() {
  try {
    const r = await fetch('/api/ping', { headers: headers() });
    if (r.status === 401) { set('locked'); return; }
    if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) { set('off'); return; }
  } catch { set('off'); return; }
  set('ok');
  setDirtyHook(() => schedule());
  setBlobFetcher(async id => {
    // 영상은 미리보기 그림만 받는다(영상 파일은 틀 때 서버에서 이어 받는다. video.ts)
    if (id.startsWith('v-')) { const t = await fetch(`/api/blob/${id}/thumb`, { headers: headers() }); if (!t.ok) return null; const b = await t.blob(); return { full: b, thumb: b }; }
    const [f, t] = await Promise.all(['full', 'thumb'].map(s => fetch(`/api/blob/${id}/${s}`, { headers: headers() })));
    return f.ok && t.ok ? { full: await f.blob(), thumb: await t.blob() } : null;
  });
  once();
  if (wired) return; wired = true;
  setInterval(() => { if (document.visibilityState === 'visible') once(); }, 20000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') once(); });
  window.addEventListener('online', () => once());
}
