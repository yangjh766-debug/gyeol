// 사진 앱에서 가져오기. 일기 날짜나 여행 기간에 찍은 사진의 미리보기를 격자로 띄우고, 고른 것을 기록의 사진에 붙인다.
// 사진 보관함은 맥의 다리가 읽기만 하고(도구/클로드다리.mjs), 서버가 고른 사진의 미리보기를 사진 저장소에 넣는다(worker.ts의 사진 앱 묶음).
// 기록에 붙이는 일은 여기서 한다. 사진 id가 pa-<사진 앱 uuid>라서 같은 사진을 같은 기록에 두 번 붙이지 않는다(photos.ts).
// 샘플 버전은 사진 앱에 닿지 않으므로 그려 넣는 예시 그림으로 화면만 보여 준다.
import { KeyboardEvent, useEffect, useRef, useState } from 'react';
import { fmt, Rec, today, wday } from './model';
import { addRec, batchEdit, patchRec, S, showToast, useV } from './store';
import { dayTitle, PICK_PER_DAY, pickDays, SHOTS, spread, tripDays, withShots } from './journal';
import { prefsOf } from './prefs';
import { authHeaders, getToken, useSync } from './sync';
import { Ico, SAMPLE, setUI, tintHue, useUI } from './ui';
import { ADD_MAX, appUuids, byDay, LibPhoto, localTime, notAdded, photoBlobId, SPAN_MAX, withAdded } from './photos';

// 가져오기 창을 여는 대상. rec이 없고 newDiary가 있으면(오늘 화면에서 연 경우) 가져올 때 그날의 일기를 새로 만든다
// spread: 여행일지에서 연 경우(여행 기록의 id). 고른 사진을 찍은 날짜에 따라 날마다의 일기로 나눠 붙인다. zone: 날짜를 가를 여행지의 시각(UTC보다 앞선 분)
export interface PickTarget { rec: string | null; from: string; to: string; title: string; newDiary?: string; spread?: string; zone?: number }
let opener: HTMLElement | null = null;
export function openPicker(t: PickTarget) { opener = document.activeElement as HTMLElement | null; setUI({ pick: t }); }
export function closePicker() { setUI({ pick: null }); if (opener?.isConnected) opener.focus({ preventScroll: true }); opener = null; }

const tz = () => -new Date().getTimezoneOffset();
type DayResult = { list: LibPhoto[]; total: number; more: boolean } | { error: string; denied?: boolean; off?: boolean; down?: boolean; old?: boolean };

/* ---------- 샘플 판의 예시 ---------- */
// 날마다 네 장에서 여덟 장, 찍은 시각과 구성은 날짜에서 뽑는다. id는 사진 앱의 uuid 모양을 흉내 낸 것이다
const mix = (s: string) => { let x = 7; for (const c of s) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; x ^= x >>> 13; return Math.imul(x, 2654435761) >>> 0; };
const hex = (n: number, len: number) => (n >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(-len).padStart(len, '0');
function sampleList(from: string, to: string): LibPhoto[] {
  const out: LibPhoto[] = []; const HOURS = [8, 9, 11, 12, 13, 15, 17, 18, 19, 21];
  for (let d = from, i = 0; d <= to && i < 10; i++) {
    const x = mix(d), n = 4 + (x % 5), hs = HOURS.filter((_, j) => (x >>> j) & 1 || j % 3 === 0).slice(0, n);
    hs.forEach((h, j) => { const y = mix(d + j), at = new Date(`${d}T${String(h).padStart(2, '0')}:${String(y % 60).padStart(2, '0')}:00`).getTime();
      out.push({ id: `${hex(y, 8)}-${hex(y >>> 3, 4)}-4${hex(y >>> 5, 3)}-8${hex(y >>> 7, 3)}-${hex(x, 6)}${hex(y >>> 9, 6)}`, at, video: j === 2, loc: null, fav: j === 0, w: 4032, h: 3024 }); });
    const nx = new Date(d + 'T00:00:00'); nx.setDate(nx.getDate() + 1); d = `${nx.getFullYear()}-${String(nx.getMonth() + 1).padStart(2, '0')}-${String(nx.getDate()).padStart(2, '0')}`;
  }
  return out;
}

/* ---------- 목록 받기 ---------- */
const cache = new Map<string, { at: number; data: DayResult }>(), subs = new Set<() => void>();
export async function loadDay(from: string, to: string, fresh = false, zone?: number): Promise<DayResult> {
  const zz = zone ?? tz(), key = from + '|' + to + (zone == null ? '' : '|' + zone), c = cache.get(key);
  if (!fresh && c && Date.now() - c.at < 3 * 60000) return c.data;
  let data: DayResult;
  if (SAMPLE) { const list = sampleList(from, to); data = { list, total: list.length, more: false }; }
  else try {
    const r = await fetch(`/api/photos/day?from=${from}&to=${to}&tz=${zz}`, { headers: authHeaders() }), j: any = await r.json().catch(() => ({}));
    data = r.ok ? { list: Array.isArray(j.list) ? j.list : [], total: Number(j.total) || 0, more: !!j.more } : { error: String(j.error || '사진 목록을 불러오지 못했습니다'), denied: !!j.denied, off: !!j.off, down: !!j.down, old: !!j.old };
  } catch { data = { error: '서버에 연결하지 못했습니다. 결 앱이 켜져 있는지 확인해 주세요.', down: true }; }
  cache.set(key, { at: Date.now(), data }); subs.forEach(f => f()); return data;
}
// 오늘 화면의 알림에 쓰는 그날의 목록. 설정에서 켰고 서버가 있을 때만 묻는다(샘플 판은 예시)
export function useDayPhotos(day: string): LibPhoto[] | null {
  const on = prefsOf(S.settings).connect.photos, sync = useSync(), live = SAMPLE || (sync !== 'off' && sync !== 'locked'), [, bump] = useState(0);
  useEffect(() => { if (!on || !live) return; const f = () => bump(n => n + 1); subs.add(f); loadDay(day, day).then(f); const t = setInterval(() => { if (document.visibilityState === 'visible') loadDay(day, day); }, 5 * 60000); return () => { subs.delete(f); clearInterval(t); }; }, [on, live, day]);
  const c = on && live ? cache.get(day + '|' + day)?.data : undefined;
  return c && 'list' in c ? c.list : null;
}
// 기록 창의 버튼이 열 기간: 일기는 그날, 여행은 시작일부터 종료일까지. 열 수 없으면 이유를 돌려준다
export function pickRange(rec: Rec): { from: string; to: string } | string {
  const from = typeof rec.props.date === 'string' ? rec.props.date : '', to = rec.kind === 'trip' && typeof rec.props.end === 'string' && rec.props.end ? rec.props.end : from;
  if (!from) return rec.kind === 'trip' ? '시작일을 먼저 입력해 주세요' : '날짜를 먼저 입력해 주세요';
  if (to < from) return '종료일이 시작일보다 빠릅니다';
  if ((Date.parse(to) - Date.parse(from)) / 86400000 + 1 > SPAN_MAX) return `한 번에 ${SPAN_MAX}일까지 가져올 수 있습니다`;
  return { from, to };
}
// 기록 창의 버튼: 설정에서 사진 앱 연결을 켰을 때만 보인다
export function PickButton({ rec, before }: { rec: Rec; before: () => void }) {
  const sync = useSync();
  if (!prefsOf(S.settings).connect.photos || !(rec.kind === 'diary' || rec.kind === 'trip')) return null;
  const open = () => { const r = pickRange(rec); if (typeof r === 'string') { showToast(r); return; } if (!SAMPLE && sync === 'off') { showToast('맥에서 결 앱을 켜면 사진 앱에서 사진을 가져올 수 있습니다'); return; } before(); openPicker({ rec: rec.id, ...r, title: rec.title }); };
  return <button className="btn" onClick={open}><Ico k="photo" />사진 앱에서 가져오기</button>;
}
// 오늘 화면의 일기 카드에 붙는 한 줄: 오늘 찍은 사진 중 아직 오늘 일기에 붙이지 않은 것이 있을 때만
export function TodayPhotos({ diary }: { diary: Rec | undefined }) {
  const T = today(), list = useDayPhotos(T), n = list ? notAdded(list, diary?.photos) : 0;
  if (!n) return null;
  return <button className="pim-hint" onClick={() => openPicker(diary ? { rec: diary.id, from: T, to: T, title: diary.title } : { rec: null, from: T, to: T, title: '오늘 일기', newDiary: T })}><Ico k="photo" /><span>오늘 찍은 사진 <b>{n}장</b>{diary ? '' : ', 가져오면 오늘 일기를 새로 만듭니다'}</span><Ico k="right" cls="i chev" /></button>;
}
export const todayPhotoCount = (list: LibPhoto[] | null, diary: Rec | undefined) => list ? notAdded(list, diary?.photos) : 0;

/* ---------- 가져오기 창 ---------- */
const thumbUrl = (id: string) => `/api/photos/thumb/${id}?token=${encodeURIComponent(getToken())}`;
const MSG: Record<string, string> = { off: '설정의 기록에서 사진 앱 연결을 켜면 가져올 수 있습니다.' };
export function PhotoPick() {
  useV();
  const t = useUI().pick, [res, setRes] = useState<DayResult | null>(null), [sel, setSel] = useState<Set<string>>(new Set()), [busy, setBusy] = useState(false), box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (!t) return; setRes(null); setSel(new Set()); loadDay(t.from, t.to, true, t.zone).then(setRes); }, [t?.from, t?.to, t?.rec, t?.zone]);
  useEffect(() => { box.current?.focus({ preventScroll: true }); }, [t?.rec, t?.from]);
  if (!t) return null;
  const rec = t.rec ? S.recs.get(t.rec) : undefined, z = t.zone ?? tz(), trip = t.spread ? S.recs.get(t.spread) : undefined, dates = trip ? tripDays(trip) : [];
  // 여행일지에서 열었으면 여행 기록과 그 기간의 일기에 이미 붙은 사진을 모두 뺀다
  const diaryOf = (day: string) => [...S.recs.values()].filter(x => x.kind === 'diary' && !x.deleted && x.props.date === day).sort((a, b) => a.createdAt - b.createdAt)[0];
  const have = trip ? new Set([...appUuids(trip.photos), ...dates.flatMap(d => [...appUuids(diaryOf(d)?.photos)])]) : appUuids(rec?.photos);
  const list = res && 'list' in res ? res.list : [], free = list.filter(p => !have.has(p.id)), all = free.length > 0 && free.every(p => sel.has(p.id));
  const flip = (id: string) => setSel(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const range = t.from === t.to ? `${fmt(t.from)} ${wday(t.from)}요일` : `${fmt(t.from)}부터 ${fmt(t.to)}까지`;
  const add = async () => {
    if (!sel.size || busy) return;
    // 여행일지: 찍은 날짜에 따라 날마다의 일기로 나눠 붙인다(일기가 없는 날은 새로 만든다). 실행 취소 한 번으로 모두 되돌린다
    const toDays = (added: string[]) => { const ok = new Set(added), by = spread(list.filter(p => ok.has(p.id)), dates, z); let made = 0;
      batchEdit(() => { for (const [day, ps] of by) { let d = diaryOf(day); if (!d) { d = addRec('diary', { title: dayTitle(trip!, dates.indexOf(day) + 1), props: { date: day } }, { undo: false }); made++; }
        const photos = withAdded(d.photos, ps.map(p => p.id)), meta = Object.fromEntries(ps.map(p => [photoBlobId(p.id), { at: p.at, ...(p.video ? { v: 1 as const } : {}) }]));
        patchRec(d.id, { photos, props: { [SHOTS]: withShots(d, photos, meta) } }, { undo: false }); } });
      return { days: by.size, made }; };
    if (SAMPLE && trip) { const r = toDays(list.filter(p => sel.has(p.id)).map(p => p.id)); showToast(`예시 사진 ${sel.size}장을 ${r.days}일의 일기에 나눠 넣었습니다. 샘플에서는 실제 사진을 가져오지 않습니다.`, true); closePicker(); return; }
    if (SAMPLE) { showToast('샘플 버전에서는 사진 앱에서 사진을 가져올 수 없습니다. 맥에서 결 앱을 켜면 선택한 사진이 기록에 추가됩니다.'); return; }
    setBusy(true);
    try {
      const target = t.rec ? S.recs.get(t.rec) : undefined, ids = list.filter(p => sel.has(p.id)).map(p => p.id);
      // 한 번에 가져오는 장수에 한도가 있어(photos.ts의 ADD_MAX) 많이 골랐으면 나눠서 보낸다. 가운데서 실패하면 그때까지 가져온 것만 붙인다
      const added: string[] = [], j: any = { failed: 0 }; let r: Response = new Response(null, { status: 200 });
      for (let k = 0; k < ids.length; k += ADD_MAX) {
        r = await fetch('/api/photos/add', { method: 'POST', headers: { ...authHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify({ ids: ids.slice(k, k + ADD_MAX), have: trip ? [...have].map(photoBlobId) : target?.photos || [] }) });
        const x: any = await r.json().catch(() => ({})); if (Array.isArray(x.added)) added.push(...x.added); j.failed += Number(x.failed) || 0;
        if (!r.ok) { Object.assign(j, { error: x.error, denied: x.denied, down: x.down, old: x.old }); break; }
      }
      if (added.length && trip) { const x = toDays(added); showToast(`사진 ${added.length}장을 ${x.days}일의 일기에 나눠 넣었습니다${x.made ? `. 일기 ${x.made}편을 새로 만들었습니다` : ''}${j.failed ? `. ${j.failed}장은 미리보기가 없어 가져오지 못했습니다` : ''}`, true); closePicker(); }
      else if (added.length) {
        // 오늘 화면에서 열었고 그사이 오늘 일기가 생겼으면 그 일기에, 없으면 새로 만들어 붙인다
        const day = t.newDiary, now = target || (day ? [...S.recs.values()].find(x => x.kind === 'diary' && !x.deleted && x.props.date === day) : undefined);
        const into = now || addRec('diary', { title: `${fmt(day!)} ${wday(day!)}요일`, props: { date: day } }, { undo: false });
        // 찍은 때를 함께 적어 둔다(여행 기록에 붙인 사진을 여행일지가 날짜별로 놓는다)
        const cur = S.recs.get(into.id), photos = withAdded(cur?.photos, added), meta = Object.fromEntries(list.filter(p => added.includes(p.id)).map(p => [photoBlobId(p.id), { at: p.at, ...(p.video ? { v: 1 as const } : {}) }]));
        patchRec(into.id, { photos, props: { [SHOTS]: withShots(cur, photos, meta) } }, { undo: true });
        showToast(`사진 ${added.length}장을 추가했습니다${j.failed ? `. ${j.failed}장은 미리보기가 없어 가져오지 못했습니다` : ''}`, true);
        closePicker(); if (!target) setUI({ open: into.id }, true);
      } else if (!r.ok) { setRes({ error: String(j.error || '사진을 가져오지 못했습니다'), denied: !!j.denied, down: !!j.down, old: !!j.old }); }
      else showToast(j.failed ? '미리보기가 없어 가져오지 못했습니다. 사진 앱에서 해당 사진을 한 번 열어 본 뒤 다시 시도해 주세요.' : '선택한 사진은 이미 추가되어 있습니다');
    } catch { showToast('서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요.'); }
    setBusy(false);
  };
  // 화살표로 칸 사이를 옮긴다. 위아래는 같은 열의 윗줄과 아랫줄로 간다
  const key = (e: KeyboardEvent) => {
    if (!/^Arrow/.test(e.key)) return;
    const tiles = [...(box.current?.querySelectorAll<HTMLButtonElement>('.pim-t') || [])], i = tiles.indexOf(document.activeElement as HTMLButtonElement); if (i < 0) return;
    e.preventDefault(); let j = i;
    if (e.key === 'ArrowLeft') j = i - 1; else if (e.key === 'ArrowRight') j = i + 1;
    else { const r = tiles[i].getBoundingClientRect(), down = e.key === 'ArrowDown', rows = tiles.map((x, k) => [k, x.getBoundingClientRect()] as const).filter(([, b]) => down ? b.top > r.top + 4 : b.top < r.top - 4);
      const rowTop = down ? Math.min(...rows.map(x => x[1].top)) : Math.max(...rows.map(x => x[1].top)), row = rows.filter(x => Math.abs(x[1].top - rowTop) < 4);
      if (row.length) j = row.reduce((a, b) => Math.abs(b[1].left - r.left) < Math.abs(a[1].left - r.left) ? b : a)[0]; }
    tiles[Math.max(0, Math.min(tiles.length - 1, j))]?.focus();
  };
  const days = byDay(list, z), many = days.length > 1;
  const tile = (p: LibPhoto) => { const done = have.has(p.id), on = sel.has(p.id), tm = localTime(p.at, z), x = mix(p.id);
    return <button key={p.id} className="pim-t" aria-pressed={done ? undefined : on} disabled={done} aria-label={`${tm} ${p.video ? '영상' : '사진'}${done ? ', 이미 추가됨' : ''}`} onClick={() => flip(p.id)} {...(done ? { 'data-done': '' } : {})}>
      {SAMPLE ? <span className="pim-fake" data-m={1 + (x % 3)} style={{ '--h': tintHue(p.id) } as any} /> : <img src={thumbUrl(p.id)} alt="" loading="lazy" decoding="async" draggable={false} onError={e => { e.currentTarget.parentElement?.setAttribute('data-miss', ''); }} />}
      <span className="pim-tm">{tm}</span>{p.video ? <span className="pim-v">영상</span> : null}
      <i className="pim-c" aria-hidden="true">{done ? '추가됨' : <Ico k="check" />}</i></button>; };
  const err = res && 'error' in res ? res : null;
  return <>
    <div className="pop-bd dim" onClick={closePicker} />
    <div ref={box} className="pim glass" role="dialog" aria-modal="true" aria-label="사진 앱에서 가져오기" tabIndex={-1} onKeyDown={key}>
      <div className="pim-h"><div><h3>사진 앱에서 가져오기</h3><small>{t.title ? `${t.title}, ` : ''}{range}{res && !err ? `, ${list.length ? `${list.length}장` : '사진 없음'}` : ''}</small></div><button className="x" onClick={closePicker} aria-label="닫기"><Ico k="x" /></button></div>
      {SAMPLE ? <p className="pim-msg">샘플 버전에서는 사진 앱에 연결하지 않습니다. 아래 그림은 화면을 보여 주기 위한 예시입니다.</p> : null}
      <div className="pim-b">
        {!res ? <p className="pim-msg">사진 앱에서 목록을 불러오는 중입니다.</p>
          : err ? <div className="pim-msg" role="alert"><b>{err.denied ? '사진 보관함을 열 수 없습니다' : err.off ? '사진 앱 연결이 꺼져 있습니다' : '사진을 가져오지 못했습니다'}</b><span>{err.off ? MSG.off : err.error}</span>{err.off ? <button className="btn sm" onClick={() => { closePicker(); location.hash = 'settings'; }}>설정 열기</button> : <button className="btn sm" onClick={() => { setRes(null); loadDay(t.from, t.to, true, t.zone).then(setRes); }}>다시 시도</button>}</div>
          : !list.length ? <p className="pim-msg">{t.from === t.to ? '이날' : '이 기간에'} 찍은 사진이 없습니다.</p>
          : days.map(([d, ps]) => <section key={d}>{many ? <div className="pim-d">{fmt(d)} {wday(d)}요일<span>{ps.length}장</span></div> : null}<div className="pim-g">{ps.map(tile)}</div></section>)}
        {res && 'more' in res && res.more ? <p className="pim-msg">사진이 많아 앞의 {list.length}장만 표시했습니다. 기간을 나눠 가져와 주세요.</p> : null}
      </div>
      <div className="pim-f">
        <button className="btn sm q" disabled={!free.length} onClick={() => setSel(all ? new Set() : new Set(free.map(p => p.id)))}>{all ? '선택 해제' : '전체 선택'}</button>
        {many && free.length > PICK_PER_DAY ? <button className="btn sm q" title="이어 찍은 비슷한 사진은 한 장만, 즐겨찾기를 먼저 고르고 화면을 찍은 그림은 뺍니다" onClick={() => setSel(new Set(pickDays(free.filter(p => !p.shot), z, PICK_PER_DAY)))}>날마다 {PICK_PER_DAY}장씩 선택</button> : null}
        <span className="note-ex">{have.size && list.some(p => have.has(p.id)) ? `이미 추가한 사진 ${list.filter(p => have.has(p.id)).length}장은 제외합니다` : sel.size ? `${sel.size}장 선택${list.some(p => p.video && sel.has(p.id)) ? ', 영상은 미리보기 그림만 가져옵니다' : ''}` : '추가할 사진을 선택해 주세요'}</span>
        <button className="btn p" disabled={!sel.size || busy} onClick={add}>{busy ? '가져오는 중' : sel.size ? `${sel.size}장 추가` : '추가'}</button>
      </div>
    </div>
  </>;
}
