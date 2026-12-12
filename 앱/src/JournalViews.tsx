// 여행일지의 화면(2026-12-12, 사용자 요청: 여행은 그 기간 사진을 끌어오고 영상을 올려 여행 일기를 예쁘게 쓸 수 있게).
// 여행 기록 하나와 그 기간의 일기를 한 편으로 엮어 보여 준다(계산은 journal.ts). 주소는 journal/<여행 기록 id>.
// 구성은 여행 일기 앱과 손으로 쓰는 여행 일기장을 참고했다(2026-12-12 조사): 표지에 대표 사진과 숫자 줄, 본문은 날짜별,
// 하루의 머리에 날짜와 간 곳과 날씨, 사진은 한 장을 크게 두고 나머지는 줄을 채우고, 많으면 일부만 보이고, 빈 날에는 글감을 두세 개만 내놓는다.
// 하루의 글은 그날의 일기다. 여기서는 읽기만 하고, 쓰는 일은 그날의 일기를 기록 창으로 열어서 한다(여행일지에서 만든 일기는 일기 화면에도 그대로 있다).
// 사진은 사진 앱에서 기간째로 가져와 날마다의 일기로 나눠 넣거나(PhotoPick.tsx의 spread), 날마다 직접 올린다. 영상은 파일로 올린다(video.ts).
import { ChangeEvent, Fragment, useMemo, useRef, useState } from 'react';
import { fmt, Rec, today, wday, won } from './model';
import { addPhoto, addRec, allRecs, patchRec, relationsNow, S, showToast, usePhoto, useV } from './store';
import { prefsOf } from './prefs';
import { addPrompt, dayTitle, draftJob, isVideoId, JDay, journalOf, JShot, nightsText, promptsFor, rowsOf, SHOW_PER_DAY, timeAt, TRIP_TZ, tripDays, tripTz, TZ_CHOICES, WEATHER, WEATHER_KEY } from './journal';
import { parseBlocks, Inline } from './md';
import { tripSpend } from './stitch';
import { addVideo, videoProblem } from './video';
import { openPicker } from './PhotoPick';
import { PhotoViewer } from './PhotoViewer';
import { post, said, useBusy } from './Desk';
import { useSync } from './sync';
import { go, Ico, openRec, SAMPLE, setUI, tintHue } from './ui';
import { Select } from './inputs';

const deviceTz = () => -new Date().getTimezoneOffset();
export const openJournal = (id: string) => go('journal/' + id);

/* ---------- 본문 읽기: 일기의 글을 서식 그대로 ---------- */
const inl = (xs: Inline[], k = ''): any => xs.map((x, i) => x.t === 'bold' ? <b key={k + i}>{inl(x.kids, k + i + '-')}</b> : <Fragment key={k + i}>{x.s}</Fragment>);
function Prose({ body }: { body: string }) {
  const bs = useMemo(() => { const l = parseBlocks(body); while (l.length && l[l.length - 1].t === 'gap') l.pop(); return l; }, [body]);
  return <div className="jn-p">{bs.map((b, i) => b.t === 'gap' ? <i key={i} className="jn-gap" /> : b.t === 'hr' ? <hr key={i} /> : b.t === 'h1' || b.t === 'h2' || b.t === 'h3' ? <h4 key={i} data-l={b.t}>{inl(b.inl)}</h4>
    : b.t === 'quote' ? <blockquote key={i}>{inl(b.inl)}</blockquote> : b.t === 'ul' || b.t === 'ol' || b.t === 'check' ? <p key={i} className="jn-li" style={{ marginLeft: b.depth * 16 }}><span aria-hidden="true">{b.t === 'ol' ? `${b.n}.` : b.t === 'check' ? (b.on ? '☑' : '☐') : '•'}</span>{inl(b.inl)}</p> : <p key={i}>{inl(b.inl)}</p>)}</div>;
}

/* ---------- 사진 한 칸 ---------- */
function Tile({ s, size, tz, onOpen }: { s: JShot; size: 'thumb' | 'full'; tz: number; onOpen: () => void }) {
  const url = usePhoto(s.id, size), tm = s.at != null ? timeAt(s.at, tz) : '';
  return <button type="button" className="jn-t" {...(s.video ? { 'data-video': '' } : {})} aria-label={`${tm ? tm + ' ' : ''}${s.video ? '영상 보기' : '사진 크게 보기'}`} onClick={onOpen}>
    {url ? <img src={url} alt="" loading="lazy" decoding="async" draggable={false} /> : <span className="jn-fake" style={{ '--h': tintHue(s.id) } as any} />}
    {s.video ? <i className="vplay" aria-hidden="true" /> : null}{tm || s.frame ? <span className="jn-tm">{[tm, s.frame ? '영상의 한 장면' : ''].filter(Boolean).join(', ')}</span> : null}</button>;
}
// 한 장을 크게 두고 나머지는 줄을 채운다. 많으면 일부만 보이고 모두 보기로 편다
function Shots({ shots, tz, onOpen }: { shots: JShot[]; tz: number; onOpen: (i: number) => void }) {
  const [all, setAll] = useState(false), shown = all ? shots : shots.slice(0, SHOW_PER_DAY), rows = rowsOf(shown.length); let k = 0;
  return <div className="jn-shots">{rows.map((n, r) => { const from = k; k += n; return <div key={r} className="jn-row" data-n={n}>{shown.slice(from, from + n).map((s, i) => <Tile key={s.id} s={s} tz={tz} size={n <= 2 ? 'full' : 'thumb'} onOpen={() => onOpen(from + i)} />)}</div>; })}
    {shots.length > SHOW_PER_DAY ? <button type="button" className="btn sm q jn-more" aria-expanded={all} onClick={() => setAll(!all)}>{all ? '접기' : `사진과 영상 ${shots.length}개 모두 보기`}</button> : null}</div>;
}

/* ---------- 하루 ---------- */
function Day({ trip, d, total, tz, off, view }: { trip: Rec; d: JDay; total: number; tz: number; off: boolean; view: (ids: string[], i: number) => void }) {
  const file = useRef<HTMLInputElement>(null), vfile = useRef<HTMLInputElement>(null), [busy, run] = useBusy('journal-' + trip.id + d.day), [draftBusy, draft] = useBusy('journal-draft-' + trip.id + d.day);
  const body = d.diary?.body.trim() || '', weather = String(d.diary?.props[WEATHER_KEY] || ''), prompts = promptsFor(d.n, total), dates = tripDays(trip);
  // 그날의 일기: 없으면 만든다(제목은 여행지와 몇째 날)
  const diary = (): Rec => d.diary || addRec('diary', { title: dayTitle(trip, d.n), props: { date: d.day } }, { undo: false });
  const write = () => openRec(diary().id);
  const ask = (q: string) => { const r = diary(); patchRec(r.id, { body: addPrompt(r.body, q) }, { undo: true }); openRec(r.id); };
  const setWeather = (w: string) => { const r = diary(); patchRec(r.id, { props: { [WEATHER_KEY]: weather === w ? null : w } }, { undo: true }); };
  const addFiles = (e: ChangeEvent<HTMLInputElement>, video: boolean) => { const fs = Array.from(e.target.files || []); e.target.value = ''; if (!fs.length) return;
    run(async () => { const ids: string[] = []; let bad = '';
      for (const f of fs) { try { if (video) { const p = videoProblem(f); if (p) { bad = p; continue; } ids.push(await addVideo(f)); } else ids.push(await addPhoto(f)); } catch (x) { bad = (x as Error).message; } }
      if (ids.length) { const r = diary(); patchRec(r.id, { photos: [...(S.recs.get(r.id)?.photos || []), ...ids] }, { undo: true }); }
      showToast(ids.length ? `${video ? '영상' : '사진'} ${ids.length}${video ? '개' : '장'}를 ${d.n}일차에 추가했습니다${bad ? `. 일부는 올리지 못했습니다: ${bad}` : ''}` : bad || '추가하지 못했습니다', ids.length > 0); }); };
  const pull = () => { if (!SAMPLE && !prefsOf(S.settings).connect.photos) { showToast('설정의 기록에서 사진 앱 연결을 켜면 가져올 수 있습니다'); return; } if (off) { showToast('맥에서 결 앱을 켜면 사진 앱에서 사진을 가져올 수 있습니다'); return; } openPicker({ rec: null, from: d.day, to: d.day, title: `${trip.title} ${d.n}일차`, spread: trip.id, zone: tz }); };
  const ids = d.shots.map(s => s.id);
  return <section className="jn-d" aria-label={`${d.n}일차, ${fmt(d.day)}`} data-day={d.day}>
    <header className="jn-dh"><span className="jn-n">{d.n}일차</span><h3>{fmt(d.day)} {wday(d.day)}요일</h3>
      {d.places.length ? <div className="jn-pl">{d.places.map(p => <span key={p}><Ico k="pin" />{p}</span>)}</div> : null}
      <div className="jn-w" role="group" aria-label="날씨">{WEATHER.map(w => <button key={w} type="button" className="jn-wb" aria-pressed={weather === w} onClick={() => setWeather(w)}>{w}</button>)}</div></header>
    {d.shots.length ? <Shots shots={d.shots} tz={tz} onOpen={i => view(ids, i)} /> : null}
    {body ? <button type="button" className="jn-text" aria-label={`${d.n}일차 일기 열기`} onClick={write}><Prose body={d.diary!.body} /></button>
      : <div className="jn-empty"><p>아직 쓰지 않았습니다. 세 문장이면 충분합니다.</p>
        <div className="jn-q">{prompts.map(q => <button key={q} type="button" className="tool" onClick={() => ask(q)}>{q}</button>)}</div></div>}
    {d.events.length || d.spend.length ? <div className="jn-facts">
      {d.events.map(e => <button key={e.id} type="button" className="jn-f" onClick={() => openRec(e.id)}><Ico k="cal" /><b>{e.props.slot ? String(e.props.slot).split('~')[0] + ' ' : ''}{e.title}</b>{e.props.place ? <small>{e.props.place}</small> : null}</button>)}
      {d.spend.length ? <div className="jn-f jn-sp"><Ico k="coin" /><b>{won(d.spendSum)}</b><small>{d.spend.slice(0, 4).map(r => r.title).join(', ')}{d.spend.length > 4 ? ` 외 ${d.spend.length - 4}건` : ''}</small></div> : null}</div> : null}
    <div className="btns jn-act">
      <button type="button" className={'btn sm' + (body ? '' : ' p')} onClick={write}><Ico k="note" />{body ? '이어 쓰기' : '이날의 글 쓰기'}</button>
      <button type="button" className="btn sm" onClick={pull}><Ico k="photo" />이날 사진 가져오기</button>
      <button type="button" className="btn sm q" disabled={busy} onClick={() => file.current?.click()}>사진 올리기</button>
      <button type="button" className="btn sm q" disabled={busy || (!SAMPLE && off)} onClick={() => vfile.current?.click()}>{busy ? '올리는 중' : '영상 올리기'}</button>
      {SAMPLE || off || dates.indexOf(d.day) < 0 || d.day > today() ? null : <button type="button" className="btn sm q" disabled={draftBusy} onClick={() => draft(async () => said(await post('/api/ask', { text: draftJob(trip, d, tz), target: diary().id })))}>{draftBusy ? '클로드가 쓰는 중' : '클로드에게 초안 요청'}</button>}
    </div>
    <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => addFiles(e, false)} /><input ref={vfile} type="file" accept="video/*" multiple hidden onChange={e => addFiles(e, true)} />
  </section>;
}

/* ---------- 여행일지 한 편 ---------- */
export function TripJournal({ id }: { id: string }) {
  useV();
  const trip = S.recs.get(id), sync = useSync(), off = !SAMPLE && sync === 'off', [view, setView] = useState<{ ids: string[]; i: number } | null>(null);
  const tz = trip ? tripTz(trip, deviceTz()) : deviceTz();
  const sp = useMemo(() => trip ? tripSpend(trip, relationsNow()) : null, [trip, allRecs()]);
  const j = useMemo(() => trip ? journalOf(trip, allRecs(), sp?.recs || [], tz) : null, [trip, allRecs(), sp, tz]);
  const cover = usePhoto(j?.cover || undefined, 'full');
  if (!trip || trip.deleted || trip.kind !== 'trip' || !j) return <div className="jn"><div className="jn-none"><p>여행 기록을 찾지 못했습니다.</p><button className="btn" onClick={() => go('k/trip')}>여행으로</button></div></div>;
  const dates = tripDays(trip), st = j.stats, from = dates[0], to = dates[dates.length - 1];
  const pull = () => { if (!from) return; if (!SAMPLE && !prefsOf(S.settings).connect.photos) { showToast('설정의 기록에서 사진 앱 연결을 켜면 가져올 수 있습니다'); return; } if (off) { showToast('맥에서 결 앱을 켜면 사진 앱에서 사진을 가져올 수 있습니다'); return; } openPicker({ rec: null, from, to, title: trip.title, spread: trip.id, zone: tz }); };
  const where = [trip.props.place, trip.props.country].filter(Boolean).join(', '), people: string[] = Array.isArray(trip.props.people) ? trip.props.people : [];
  return <div className="jn">
    <div className="jn-bar"><button type="button" className="btn sm q" onClick={() => go('k/trip')}><Ico k="left" />여행</button>
      <span className="jn-bt">{trip.title || '여행'}</span>
      <Select cls="tool" label="여행지의 시각" prefix="시각" value={String(tz)} options={TZ_CHOICES.map(([v, n]) => [String(v), n] as [string, string])} onChange={v => v != null && patchRec(trip.id, { props: { [TRIP_TZ]: Number(v) } }, { undo: true })} />
      <button type="button" className="btn sm" onClick={() => openRec(trip.id)}>여행 기록 열기</button></div>
    <header className="jn-cover" {...(j.cover ? { 'data-photo': '' } : {})}>
      {j.cover ? (cover ? <img src={cover} alt="" draggable={false} /> : <span className="jn-fake" style={{ '--h': tintHue(j.cover) } as any} />) : null}
      <div className="jn-ct"><p className="jn-eb">{where || '여행일지'}</p><h1>{trip.title || '제목 없는 여행'}</h1>
        <p className="jn-when">{from ? `${fmt(from)}${to !== from ? `부터 ${fmt(to)}까지` : ''}, ${nightsText(st.days)}` : '시작일을 입력하면 날짜별로 엮입니다'}{people.length ? `, ${people.join(', ')}와 함께` : ''}</p></div>
    </header>
    {from ? <div className="jn-stats" role="group" aria-label="여행 요약">
      <span><b>{st.days}<i>일</i></b>기간</span><span><b>{st.written}<i>편</i></b>쓴 일기</span><span><b>{st.photos}<i>장</i></b>사진{st.videos ? `, 영상 ${st.videos}개` : ''}</span>
      {st.places ? <span><b>{st.places}<i>곳</i></b>간 곳</span> : null}{st.spend ? <span><b>{Math.round(st.spend).toLocaleString('ko-KR')}<i>원</i></b>쓴 돈, 하루 {won(st.spend / st.days)}</span> : null}</div> : null}
    {!from ? <div className="jn-none"><p>여행 기록에 시작일과 종료일을 입력해 주세요.</p><button className="btn p" onClick={() => openRec(trip.id)}>여행 기록 열기</button></div> : <>
      <div className="btns jn-top"><button type="button" className="btn p" onClick={pull}><Ico k="photo" />여행 기간의 사진 가져오기</button>
        <span className="note-ex">{SAMPLE ? '샘플에서는 예시 그림으로 보여 줍니다.' : '사진 앱에서 고른 사진을 찍은 날짜에 따라 날마다의 일기에 나눠 넣습니다.'}</span></div>
      {trip.body.trim() ? <div className="jn-intro"><Prose body={trip.body} /></div> : null}
      {j.loose.length ? <section className="jn-d jn-loose" aria-label="여행 사진"><header className="jn-dh"><span className="jn-n">여행 사진</span><h3>날짜를 알 수 없는 사진</h3></header><Shots shots={j.loose} tz={tz} onOpen={i => setView({ ids: j.loose.map(s => s.id), i })} /></section> : null}
      {j.days.map(d => <Day key={d.day} trip={trip} d={d} total={j.days.length} tz={tz} off={off} view={(ids, i) => setView({ ids, i })} />)}
      {sp && sp.cats.length ? <section className="jn-d jn-end" aria-label="여행 경비"><header className="jn-dh"><span className="jn-n">돌아와서</span><h3>여행 경비 {won(sp.total)}</h3></header>
        <div className="jn-cats">{sp.cats.slice(0, 6).map(c => <span key={c.cat}><b>{c.cat}</b>{won(c.sum)}<small>{sp.total ? Math.round(c.sum / sp.total * 100) : 0}%</small></span>)}</div></section> : null}
    </>}
    {view ? <PhotoViewer ids={view.ids} at={view.i} onClose={() => setView(null)} /> : null}
  </div>;
}
// 여행 기록 창의 버튼
export function JournalButton({ rec, before }: { rec: Rec; before: () => void }) {
  if (rec.kind !== 'trip') return null;
  return <button className="btn p" onClick={() => { before(); setUI({ open: null }, true); openJournal(rec.id); }}><Ico k="book" />여행일지 보기</button>;
}
