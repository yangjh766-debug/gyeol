// 검색 화면: 단어로 찾고 종류, 기간, 태그, 사람으로 좁힌다. 결과는 최신순이나 종류별로 보고, 찾은 단어를 강조하고, 누르면 기록이 열린다.
// 찾는 계산은 find.ts에 있다. 검색어와 조건은 다른 화면에 다녀와도 남아 있고, 최근 검색어는 이 기기에만 저장한다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, today } from './model';
import { find, Hit, marks, propHit, snippet } from './find';
import { periodRange } from './query';
import { allRecs, dateEnv, S, tablesNow, useV } from './store';
import { rowPlace } from './rectable';
import { Empty, go, Ico, isComposing, KIND_ICON, kindHue, openRec, Seg } from './ui';
import { ArchivedMark } from './ParaViews';
import { DateField, Select } from './inputs';
import { LinkMap } from './ZettelViews';
import { recall, remember } from './device';

const PAGE = 40, KEY = 'jachwi-searches', MAP_MAX = 300; // 연결 지도에는 찾은 기록을 300건까지만 넣는다
const SS = { q: '', kinds: [] as string[], period: '', from: null as string | null, to: null as string | null, tags: [] as string[], people: [] as string[], sort: (recall<string>('search-sort', 'new') === 'kind' ? 'kind' : 'new') as 'new' | 'kind', shown: PAGE, map: false };
const PERIOD: [string, string][] = [['@today', '오늘'], ['@last:7', '최근 7일'], ['@month', '이번 달'], ['@last:30', '최근 30일'], ['@year', '올해'], ['@lastyear', '작년'], ['custom', '직접 지정']];
const loadRecent = (): string[] => { try { const j = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(j) ? j.filter(x => typeof x === 'string').slice(0, 8) : []; } catch { return []; } };
const saveRecent = (q: string) => { const t = q.trim(); if (t.length < 2) return; try { localStorage.setItem(KEY, JSON.stringify([t, ...loadRecent().filter(x => x !== t)].slice(0, 8))); } catch { /* 저장하지 못해도 검색에는 지장이 없다 */ } };
// 다른 화면에서 검색어를 넘겨 검색 화면을 연다(빠른 입력의 "검색 화면에서 모두 보기")
export function openSearch(q?: string) { if (q != null) { SS.q = q; SS.shown = PAGE; } go('search'); }

const Mark = ({ text, words }: { text: string; words: string[] }) => <>{marks(text, words).map(([t, hit], i) => hit ? <mark key={i}>{t}</mark> : t)}</>;

export function SearchPage() {
  const v = useV(), [, force] = useState(0), input = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null), [recent, setRecent] = useState(loadRecent);
  const set = (p: Partial<typeof SS>) => { Object.assign(SS, { shown: PAGE }, p); force(x => x + 1); };
  useEffect(() => { input.current?.focus(); }, []);
  const T = today(), [from, to] = SS.period === 'custom' ? [SS.from || '', SS.to || ''] : SS.period ? periodRange(SS.period, dateEnv()) : ['', ''];
  const found = useMemo(() => find(allRecs(), S.kinds, SS.q, { kinds: SS.kinds, from, to, tags: SS.tags, people: SS.people, sort: SS.sort }), [v, SS.q, SS.kinds.join(), from, to, SS.tags.join(), SS.people.join(), SS.sort, T]);
  const hits = found.hits, mapRecs = useMemo(() => found.hits.slice(0, MAP_MAX).map(h => h.rec), [found]), shown = hits.slice(0, SS.shown), narrowed = !!(SS.kinds.length || SS.period || SS.tags.length || SS.people.length), asked = !!SS.q.trim() || narrowed;
  const open = (h: Hit) => { saveRecent(SS.q); setRecent(loadRecent()); openRec(h.rec.id); };
  const toggle = (key: 'kinds' | 'tags' | 'people', x: string) => set({ [key]: SS[key].includes(x) ? SS[key].filter(y => y !== x) : [...SS[key], x] });
  const rowKey = (e: React.KeyboardEvent) => { const rows = [...(list.current?.querySelectorAll('.sr') || [])] as HTMLElement[], i = rows.indexOf(document.activeElement as HTMLElement); if (e.key === 'ArrowDown') { e.preventDefault(); rows[Math.min(rows.length - 1, i + 1)]?.focus(); } else if (e.key === 'ArrowUp') { e.preventDefault(); if (i <= 0) input.current?.focus(); else rows[i - 1].focus(); } };
  // 태그와 사람: 지금 결과에 많이 나오는 것과 이미 고른 것
  const facet = (picked: string[], top: [string, number][]) => [...picked.filter(x => !top.some(t => t[0] === x)).map(x => [x, 0] as [string, number]), ...top];
  const row = (h: Hit) => { const r = h.rec, k = S.kinds.get(r.kind), w = found.words, sub = h.at === 'p' ? propHit(r, k, w) : h.at === 'b' || r.body ? snippet(r.body, w) : propHit(r, k, w);
    return <button key={r.id} className="sr" style={{ '--th': kindHue(k) } as any} onClick={() => open(h)}><span className="sr-i"><Ico k={KIND_ICON[r.kind] || (k?.sub ? 'table' : 'tag')} /></span>
      <span className="o"><b><Mark text={r.title || '제목 없음'} words={w} /></b>{sub ? <small><Mark text={sub} words={w} /></small> : null}</span>
      <span className="sr-m">{k?.sub ? <span className="sr-tb">{rowPlace(r, id => S.recs.get(id), S.kinds)}</span> : SS.sort === 'kind' ? '' : k?.name}<ArchivedMark r={r} />{r.props.date ? <em>{String(r.props.date).slice(0, 4) === T.slice(0, 4) ? fmt(r.props.date) : String(r.props.date).slice(2).replaceAll('-', '.')}</em> : null}</span></button>; };
  return <>
    <div className="head hfit" style={{ '--fit': '880px' } as any}><div><h1>검색</h1><div className="sub">{asked ? `${hits.length.toLocaleString('ko-KR')}건을 찾았습니다` : `기록 ${allRecs().length.toLocaleString('ko-KR')}건에서 검색합니다`}</div></div>
      <div className="tools"><Seg value={SS.map ? 'map' : SS.sort} label="결과 보기" options={[['new', '최신순'], ['kind', '종류별'], ['map', '연결 지도']]} onChange={s => { if (s === 'map') { set({ map: true }); return; } remember('search-sort', s); set({ sort: s, map: false }); }} /></div></div>
    <div className="body srch">
      <label className="sin"><Ico k="search" /><input ref={input} id="search-in" type="text" autoComplete="off" value={SS.q} placeholder="검색할 단어를 입력하세요" aria-label="검색어" onChange={e => set({ q: e.target.value })}
        onKeyDown={e => { if (isComposing(e)) return; if (e.key === 'Enter' && hits[0]) { e.preventDefault(); open(hits[0]); } else if (e.key === 'ArrowDown') { e.preventDefault(); (list.current?.querySelector('.sr') as HTMLElement | null)?.focus(); } else if (e.key === 'Escape' && SS.q) { e.stopPropagation(); set({ q: '' }); } }} />
        {SS.q ? <button className="sin-x" aria-label="검색어 지우기" onClick={() => { set({ q: '' }); input.current?.focus(); }}><Ico k="x" /></button> : null}</label>
      <div className="bar">
        <Select cls="tool" prefix="기간" label="기간" value={SS.period} none="전체" options={PERIOD} onChange={p => set({ period: p || '' })} />
        {SS.period === 'custom' ? <><DateField label="시작 날짜" value={SS.from} empty="시작 날짜" onChange={d => set({ from: d })} /><DateField label="끝 날짜" value={SS.to} empty="끝 날짜" onChange={d => set({ to: d })} /></> : null}
        {narrowed ? <button className="tool" onClick={() => set({ kinds: [], period: '', from: null, to: null, tags: [], people: [] })}>조건 지우기</button> : null}
      </div>
      {asked && (found.kinds.length > 1 || SS.kinds.length) ? <div className="chips sfc" role="group" aria-label="종류"><span className="note-ex">종류</span>{found.kinds.map(([id, n]) => <button key={id} className="chip" aria-pressed={SS.kinds.includes(id)} onClick={() => toggle('kinds', id)}>{S.kinds.get(id)?.name || id}<span className="cn">{n.toLocaleString('ko-KR')}</span></button>)}</div> : null}
      {asked && (found.tags.length || SS.tags.length) ? <div className="chips sfc" role="group" aria-label="태그"><span className="note-ex">태그</span>{facet(SS.tags, found.tags).map(([t, n]) => <button key={t} className="chip" aria-pressed={SS.tags.includes(t)} onClick={() => toggle('tags', t)}>{t}{n ? <span className="cn">{n.toLocaleString('ko-KR')}</span> : null}</button>)}</div> : null}
      {asked && (found.people.length || SS.people.length) ? <div className="chips sfc" role="group" aria-label="사람"><span className="note-ex">사람</span>{facet(SS.people, found.people).map(([t, n]) => <button key={t} className="chip" aria-pressed={SS.people.includes(t)} onClick={() => toggle('people', t)}>{t}{n ? <span className="cn">{n.toLocaleString('ko-KR')}</span> : null}</button>)}</div> : null}
      {!asked ? <>{recent.length ? <div className="chips sfc"><span className="note-ex">최근 검색어</span>{recent.map(x => <button key={x} className="chip" onClick={() => { set({ q: x }); input.current?.focus(); }}>{x}</button>)}<button className="tool" onClick={() => { try { localStorage.removeItem(KEY); } catch { /* 지우지 못해도 넘어간다 */ } setRecent([]); }}>모두 지우기</button></div> : null}
        <p className="cal-leg">제목, 본문, 속성에서 검색합니다. 단어를 띄어 쓰면 모든 단어가 포함된 기록만 찾습니다. 단어 없이 종류, 기간, 태그, 사람만 선택해도 됩니다.</p>
        {/* 기록 안의 표는 메뉴에 없으므로, 표가 있으면 표 모아 보기로 가는 길을 둔다(FavViews.tsx) */}
        {tablesNow().length ? <div className="chips sfc sfc-tb"><span className="note-ex">기록 안의 표</span><button className="chip" onClick={() => go('tables')}><Ico k="table" />표 모아 보기<span className="cn">{tablesNow().length.toLocaleString('ko-KR')}</span></button></div> : null}</>
        : !hits.length ? <Empty title="조건에 맞는 기록이 없습니다" action={narrowed ? '조건 지우기' : '검색어 지우기'} onAction={() => { if (narrowed) set({ kinds: [], period: '', from: null, to: null, tags: [], people: [] }); else { set({ q: '' }); input.current?.focus(); } }}>검색어를 줄이거나 조건을 지우면 더 많은 기록을 찾을 수 있습니다.</Empty>
        : SS.map ? <>{hits.length > MAP_MAX ? <p className="cal-leg">찾은 기록이 많아 앞의 {MAP_MAX}건과 그 기록에 연결된 기록만 연결 지도에 표시합니다.</p> : null}<LinkMap recs={mapRecs} seeds pickKinds={false} /></>
        : <div className="srl" ref={list} onKeyDown={rowKey}>{shown.map((h, i) => SS.sort === 'kind' && (i === 0 || shown[i - 1].rec.kind !== h.rec.kind) ? [<div key={'g' + h.rec.kind} className="gh">{S.kinds.get(h.rec.kind)?.name || h.rec.kind}<span>{(found.kinds.find(k => k[0] === h.rec.kind)?.[1] || 0).toLocaleString('ko-KR')}</span></div>, row(h)] : row(h))}
          {hits.length > shown.length ? <button className="radd" onClick={() => { SS.shown += PAGE * 2; force(x => x + 1); }}><Ico k="plus" />{(hits.length - shown.length).toLocaleString('ko-KR')}건 더 보기</button> : null}</div>}
    </div>
  </>;
}
