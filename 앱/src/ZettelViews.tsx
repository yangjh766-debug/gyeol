// 제텔카스텐의 화면: 연결 지도(메모와 스크랩과 자료실의 보기, 태그 화면과 검색 화면에서 여는 지도, 기록 창의 작은 지도), 메모 화면 위의 안내, 오늘 화면의 정리할 메모 카드,
// 기록 창의 정리 띠와 연결 안 된 언급과 메모 만들기 버튼, 태그로 구조 메모 만들기. 계산은 zettel.ts에 있다.
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, josa, PARA, Rec, STAGES, today, ymd } from './model';
import { applyFilters, periodRange } from './query';
import { KNOW_LENSES, knowProps } from './knowledge';
import { plainText } from './md';
import { buildGraph, GNode, indexDraft, MANY, MapFilter, mapPass, nearSet, kindCounts, layoutGraph, linkMention, LIT_SOURCES, litDraft, localGraph, mapKeep, SOURCE_KINDS, sourceStats, stageCounts, stageOf, STAGE_NAME, subGraph, tidyList, unlinkedMentions } from './zettel';
import { addRec, allRecs, dateEnv, delRec, knowNow, linksNow, mapLinksNow, mentionsNow, movedNow, patchRec, recsOf, S, showToast, useV } from './store';
import { prefsOf } from './prefs';
import { shownIn } from './start';
import { recall, remember } from './device';
import { Empty, Ico, openDrill, openRec, openTidy, setUI, tintHue, useUI } from './ui';
import { Select } from './inputs';
import { contextAt, linkAt } from './linkops';
import { CtxText, mergeNotes, mergeTargets } from './LinkViews';

const noteOn = () => shownIn('note', prefsOf(S.settings).hidden) && !S.kinds.get('note')?.hidden;
const taken = (t: string) => allRecs().some(r => r.title === t);
const hueOf = (tag: string) => tag ? `oklch(var(--tint-solid) ${tintHue(tag)})` : 'var(--ink-3)';
const cut = (s: string, n: number) => { const a = [...s]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : s; };

/* ---------- 구조 메모와 문헌 메모 만들기 ---------- */
// 그 태그가 붙은 기록을 연결 목록으로 넣은 구조 메모의 초안을 만들고 연다
export function makeIndexNote(tag: string) {
  const d = indexDraft(tag, allRecs(), S.kinds, taken, today());
  if (!d.count) { showToast('이 태그가 붙은 메모나 읽을거리가 없습니다'); return; }
  const r = addRec('note', { title: d.title, body: d.body, props: d.props });
  openRec(r.id); showToast(`${tag} 태그가 붙은 기록 ${d.count}건을 연결한 구조 메모를 만들었습니다`, true);
}
export const IndexButton = ({ tag }: { tag: string }) => noteOn() ? <button className="btn sm" onClick={() => makeIndexNote(tag)}><Ico k="note" />이 태그로 구조 메모 만들기</button> : null;
// 책, 스크랩, 영화, 자료실 같은 기록에서 출처가 연결된 문헌 메모를 만든다
export function LitButton({ rec, before }: { rec: Rec; before: () => void }) {
  if (!LIT_SOURCES.includes(rec.kind) || !noteOn()) return null;
  // 스크랩과 자료실은 출처다: 이 기록을 연결한 메모가 아직 없으면 표시를 붙인다. 문헌 메모를 만들면 사라진다
  const unmoved = SOURCE_KINDS.includes(rec.kind) && !movedNow().has(rec.id);
  return <><button className="btn" onClick={() => { before(); const d = litDraft(rec, taken, today()), r = addRec('note', { title: d.title, body: d.body, props: d.props }); openRec(r.id); showToast('출처를 연결한 문헌 메모를 만들었습니다. 내 말로 다시 적어 보세요.', true); }}><Ico k="note" />이 기록으로 메모 만들기</button>{unmoved ? <span className="unmoved">메모로 옮기지 않음</span> : null}</>;
}

/* ---------- 메모 화면 위의 안내 ---------- */
export function ZettelIntro() {
  useV();
  // 처음에는 넓은 화면에서만 펴 둔다(좁은 화면에서는 메모가 먼저 보이게). 접고 편 것은 이 기기에 기억한다
  const [open, setOpen] = useState(() => recall<boolean>('zk-intro', typeof matchMedia === 'undefined' || !matchMedia('(max-width: 820px)').matches)), c = stageCounts(recsOf('note')), t = tidyList(recsOf('note'), today());
  return <details className="zk" open={open} onToggle={e => { const o = (e.target as HTMLDetailsElement).open; if (o !== open) { setOpen(o); remember('zk-intro', o); } }}>
    <summary><b>메모 단계</b><span>임시 {c.임시}, 문헌 {c.문헌}, 영구 {c.영구}, 구조 {c.구조}</span><Ico k="down" cls="i fa" /></summary>
    <p>떠오른 생각은 임시 메모로 적고, 책이나 글에서 얻은 내용은 문헌 메모로, 내 말로 다시 정리한 생각은 영구 메모로 적습니다. 본문에 [[제목]]을 입력하면 다른 기록과 연결할 수 있고, 연결 지도에서 메모가 서로 연결된 모습을 볼 수 있습니다.</p>
    {t.list.length ? <div className="btns"><button className="btn sm" onClick={() => openTidy(t.list[0].id)}>임시 메모 {t.list.length}건 정리하기</button></div> : null}
  </details>;
}

/* ---------- 오늘 화면의 카드: 정리할 메모 ---------- */
export const tidyState = () => noteOn() ? tidyList(recsOf('note'), today()) : { list: [] as Rec[], old: 0, now: false };
// 출처(스크랩과 자료실) 가운데 메모로 옮긴 것의 수. 숫자를 누르면 아직 옮기지 않은 기록이 열린다
export function SourceLine() {
  const on = (id: string) => shownIn(id, prefsOf(S.settings).hidden) && !S.kinds.get(id)?.hidden, stats = sourceStats(allRecs(), linksNow(), movedNow()).filter(x => on(x.kind));
  if (!stats.length) return null;
  return <div className="srcs">{stats.map(x => { const name = S.kinds.get(x.kind)?.name || x.kind;
    return <button key={x.kind} className="dk" disabled={!x.left.length} aria-label={`${name} ${x.total}건 중 ${x.moved}건을 메모로 옮김, 옮기지 않은 기록 보기`} onClick={e => openDrill({ title: `메모로 옮기지 않은 ${name}`, ids: x.left.map(r => r.id), route: 'k/' + x.kind, note: '기록을 열어 이 기록으로 메모 만들기를 누르면 출처가 연결된 문헌 메모를 만들 수 있습니다.' }, e)}>{name} <b>{x.total}</b>건 중 메모로 옮긴 기록은 <b>{x.moved}</b>건</button>; })}</div>;
}
export function TidyBody() {
  useV();
  const t = tidyState();
  return <><div className="from">임시 메모가 {t.list.length}건 쌓였습니다{t.old ? `. ${t.old}건은 작성한 지 일주일이 넘었습니다` : ''}. 하나씩 열어 영구 메모로 다듬거나, 다른 메모에 합치거나, 삭제하세요.</div>
    {t.list.slice(0, 3).map(r => <button key={r.id} className="lk" onClick={() => openTidy(r.id)}><b>{r.title || '제목 없음'}</b><span>{r.props.date ? fmt(r.props.date) : ''}</span></button>)}
    <div className="btns"><button className="btn p" onClick={() => openTidy(t.list[0].id)}>정리 시작</button></div><SourceLine /></>;
}

/* ---------- 기록 창: 임시 메모 정리 띠 ---------- */
export function TidyBand({ rec, before }: { rec: Rec; before: () => void }) {
  const ui = useUI(), stage = stageOf(rec), rest = tidyList(recsOf('note'), today()).list.filter(r => r.id !== rec.id);
  if (rec.kind !== 'note' || (stage !== '임시' && !ui.tidy)) return null;
  const next = () => { before(); if (rest.length) openTidy(rest[0].id); else { setUI({ open: null, tidy: false }, true); showToast('임시 메모를 모두 정리했습니다'); } };
  const after = () => { if (ui.tidy) next(); };
  const others = mergeTargets(rec);
  // 다른 메모에 합치기: 합쳐서 없어지는 메모를 가리키던 연결과 관계도 남는 메모로 바꾼다(LinkViews.tsx의 mergeNotes, 실행 취소 한 번)
  const merge = (id: string | null) => {
    const dst = id ? S.recs.get(id) : undefined; if (!dst) return; before();
    if (!mergeNotes(rec.id, dst.id)) return;
    if (ui.tidy && rest.some(r => r.id !== dst.id)) openTidy(rest.find(r => r.id !== dst.id)!.id); else openRec(dst.id);
  };
  if (stage !== '임시') return <div className="zband"><p>{STAGE_NAME[stage]}로 바꿨습니다. 이 메모만 읽어도 뜻이 통하도록 본문을 내 말로 다듬어 보세요.</p>
    <div className="btns"><button className="btn p" onClick={next}>{rest.length ? `다음 임시 메모 (${rest.length}건 남음)` : '정리 끝내기'}</button></div></div>;
  return <div className="zband"><p>임시 메모입니다. 내 말로 다듬어 영구 메모로 바꾸거나, 다른 메모에 합치거나, 삭제하세요.{ui.tidy && rest.length ? ` 이 메모 외에 ${rest.length}건이 남았습니다.` : ''}</p>
    <div className="btns"><button className="btn p" onClick={() => { before(); patchRec(rec.id, { props: { stage: '영구' } }, { undo: true }); showToast('영구 메모로 바꿨습니다', true); }}>영구 메모로 바꾸기</button>
      {others.length ? <Select cls="btn mv" value="" hint="다른 메모에 합치기" label="다른 메모에 합치기" options={others.map(r => [r.id, cut(r.title, 28)] as [string, string])} onChange={merge} /> : null}
      <button className="btn" onClick={() => { before(); const t = rec.title; delRec(rec.id); showToast(`${josa(t || '메모', '을')} 삭제했습니다`, true); if (ui.tidy) after(); else setUI({ open: null }, true); }}><Ico k="trash" />삭제</button>
      {ui.tidy && rest.length ? <button className="btn" onClick={next}>건너뛰기</button> : null}</div></div>;
}

/* ---------- 기록 창: 연결 안 된 언급 ---------- */
// 다른 기록의 제목이 본문에 나오는데 연결되지 않은 것을 알려 주고, 누르면 [[제목]]으로 바꾼다. set은 본문 입력 칸의 글도 함께 바꾸는 일(기록 창이 넘긴다)
export function Mentions({ rec, before, set }: { rec: Rec; before: () => void; set: (body: string) => void }) {
  const v = useV(), list = useMemo(() => ['ask', 'stress', 'quiz', 'inbox', 'focus', 'file'].includes(rec.kind) ? [] : unlinkedMentions(rec, mentionsNow()), [rec.id, rec.body, rec.title, v]);
  if (!list.length) return null;
  // 하나를 연결할 때는 문맥에 보인 그 자리를 바꾸고, 모두 연결할 때는 제목마다 처음 나온 자리를 바꾼다. 실행 취소 한 번으로 돌아온다
  const link = (ms: { title: string; at?: number }[]) => { before(); const b0 = S.recs.get(rec.id)!.body; let body = b0; for (const m of ms) body = m.at != null ? linkAt(body, m.at, m.title, linkMention) : linkMention(body, m.title); if (body === b0) return; patchRec(rec.id, { body }, { undo: true }); set(body); showToast(ms.length > 1 ? `본문에 언급된 기록 ${ms.length}건을 연결했습니다` : `${ms[0].title} 기록과 연결했습니다`, true); };
  return <div className="sh-sec ment"><h3>연결 안 된 언급 {list.length}건</h3><p className="note-ex">본문에 다른 기록의 제목이 있습니다. 연결하기를 누르면 그 문장의 단어가 [[제목]]으로 바뀝니다.</p>
    {list.slice(0, 8).map(m => <div key={m.title} className="mnt"><button className="lk lkx" onClick={() => { before(); openRec(m.id); }}><span className="lkx-h"><b>{m.title}</b><span>{S.kinds.get(m.kind)?.name}</span></span><CtxText c={contextAt(rec.body, m.at, m.title.length, m.title)} /></button><button className="btn sm" aria-label={`${m.title} 연결하기`} onClick={() => link([{ title: m.title, at: m.at }])}>연결하기</button></div>)}
    {list.length > 1 ? <div className="btns"><button className="btn" onClick={() => link([...list].sort((a, b) => b.at - a.at).map(m => ({ title: m.title, at: m.at })))}>모두 연결</button></div> : null}</div>;
}

/* ---------- 기록 창: 이 기록 주변의 작은 연결 지도 ---------- */
export function MiniMap({ rec, before }: { rec: Rec; before: () => void }) {
  const v = useV(), g = useMemo(() => localGraph(S.kinds.get(rec.kind)?.sub ? linksNow() : mapLinksNow(), rec.id), [rec.id, rec.body, rec.title, v]) /* 기록 안의 표의 줄이 가진 연결은 부모의 점에 잇는다(rectable.ts의 foldRows). 줄의 기록 창에서는 줄 자신의 연결을 그린다 */, box = useRef<HTMLDivElement>(null), [w, setW] = useState(0), show = g.nodes.length >= 2;
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, [show]);
  if (!show) return null;
  // 글자 크기가 폭에 따라 달라지지 않게, 그릴 폭을 재서 그 폭에 맞춰 자리를 잡는다. 점들이 차지한 범위를 가운데에 놓고, 너무 벌어지지 않게 간격에 한도를 둔다
  const W = w || 600, xs = g.nodes.map(n => n.x), ys = g.nodes.map(n => n.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const H = Math.round(Math.max(150, Math.min(290, 96 + (y1 - y0) * 62))), sx = Math.min(170, (W - 124) / Math.max(0.5, x1 - x0)), sy = Math.min(66, (H - 66) / Math.max(0.5, y1 - y0));
  const pos = (n: { x: number; y: number }) => [W / 2 + (n.x - (x0 + x1) / 2) * sx, (H - 14) / 2 + (n.y - (y0 + y1) / 2) * sy] as const;
  return <div className="sh-sec"><h3>연결 지도</h3><div ref={box}>
    <svg className="zmini" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`${rec.title}에 연결된 기록 ${g.nodes.length - 1}건`}>
      {g.edges.map(([a, b], i) => { const [x1, y1] = pos(g.nodes[a]), [x2, y2] = pos(g.nodes[b]); return <line key={i} className={g.nodes[a].ring === 0 || g.nodes[b].ring === 0 ? 'ze on' : 'ze'} x1={x1} y1={y1} x2={x2} y2={y2} />; })}
      {g.nodes.map(n => { const [x, y] = pos(n), me = n.ring === 0, open = () => { before(); openRec(n.id); };
        return <g key={n.id} className={'zn' + (me ? ' me' : '')} data-id={n.id} {...(me ? {} : { role: 'button', tabIndex: 0, 'aria-label': `${n.title} 열기`, onClick: open, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') open(); } })}>
          <circle cx={x} cy={y} r={me ? 8 : n.ring === 1 ? 6 : 4.5} style={{ fill: n.kind === 'note' || me ? hueOf(n.tag) : 'var(--surface)', stroke: hueOf(n.tag) }} />
          <text x={x} y={y + (me ? 23 : n.ring === 1 ? 19 : 16)} textAnchor="middle">{cut(n.title, me ? 16 : W < 480 ? 7 : n.ring === 1 ? 11 : 8)}</text></g>; })}
    </svg></div>{g.more ? <p className="note-ex">연결된 기록이 {g.more}건 더 있습니다. 아래 목록에서 모두 볼 수 있습니다.</p> : null}</div>;
}

/* ---------- 연결 지도 ---------- */
// 점과 선은 SVG로 그린다. 자리는 한 번만 계산하고(점이나 연결이 달라질 때만 다시), 옮기고 확대하는 동안에는 묶음 하나의 변환만 바꿔 수백 점에서도 부드럽게 움직인다.
// 손가락 하나로 끌면 옮기고 둘로 벌리면 확대한다. 점을 누르면 기록이 열린다(누른 자리에서 가장 가까운 점을 찾는다)
interface View { k: number; tx: number; ty: number }
// 연결된 기록은 종류와 관계없이 모두 보인다. home은 지도를 연 종류(그 종류의 기록은 연결이 없어도 점이 되고, 필터로 좁혔으면 recs 안의 것만 남는다).
// seeds를 주면(태그 화면, 검색 화면) recs와 그 기록에 바로 연결된 기록만 보인다. 위쪽에서 종류를 골라 좁히고, 태그를 고르면 그 태그의 점만 또렷하게 남는다
const mapKinds = new Map<string, string[]>(); // 고른 종류는 지도를 연 곳마다 앱을 닫기 전까지 기억한다
// pickKinds를 끄면 종류 고르기를 내지 않는다(검색 화면은 제 종류 조건으로 좁힌다)
// 지도의 필터. 지도를 연 곳마다 앱을 닫기 전까지 기억한다. lens는 지식 표의 준비된 보기(knowledge.ts의 KNOW_LENSES)의 id
interface MapF { lens?: string; stage?: string; tag?: string; para?: string; deg?: 'none' | 'many'; period?: string }
const mapFs = new Map<string, MapF>();
const PERIOD_OPTS: [string, string][] = [['@week', '이번 주'], ['@month', '이번 달'], ['@3m', '최근 3개월'], ['@year', '올해']];
const rangeOf = (p: string): [string, string] => { if (p !== '@3m') return periodRange(p, dateEnv()); const d = new Date(); d.setDate(d.getDate() - 89); return [ymd(d), today()]; };
export function LinkMap({ recs, home, seeds, pickKinds = true }: { recs: Rec[]; home?: string; seeds?: boolean; pickKinds?: boolean }) {
  const v = useV(), box = useRef<HTMLDivElement>(null), layer = useRef<SVGGElement>(null), [size, setSize] = useState<[number, number]>([0, 0]), [view, setView] = useState<View | null>(null), [sel, setSel] = useState<string | null>(null);
  const where = seeds ? 'seeds' : home || 'note', [only, setOnly0] = useState<string[]>(() => mapKinds.get(where) || []), setOnly = (l: string[]) => { mapKinds.set(where, l); setOnly0(l); };
  const [f, setF0] = useState<MapF>(() => mapFs.get(where) || {}), setF = (x: MapF) => { mapFs.set(where, x); setF0(x); setFocus(null); };
  // 점을 누르면 그 점에서 depth 걸음 안의 점만 또렷하게 남긴다. 같은 점을 한 번 더 누르면 기록이 열린다
  const [focus, setFocus] = useState<{ id: string; depth: number } | null>(null);
  const ids = useMemo(() => new Set(recs.map(r => r.id)), [recs]);
  // 기록 안의 표의 줄은 점으로 그리지 않고, 줄 본문의 [[제목]] 연결과 줄의 관계 속성이 가리키는 기록을 부모 기록의 점에 이어 그린다(store.ts의 mapLinksNow)
  const g0 = useMemo(() => { const ix = mapLinksNow(); return buildGraph(ix, mapKeep(ix, seeds ? { seeds: ids } : { home: home || 'note', list: ids })); }, [v, ids, home, seeds]);
  const kindsIn = useMemo(() => kindCounts(g0), [g0]), picked = pickKinds ? only.filter(k => kindsIn.some(x => x[0] === k)) : [];
  // 준비된 보기는 지식 표의 줄(계산 칸 포함)에 같은 조건을 걸어 남는 기록만 지도에 둔다(보관한 기록은 보기에서 미리 뺀다)
  const lensIds = useMemo(() => { const l = f.lens ? KNOW_LENSES.find(x => x.id === f.lens) : undefined; if (!l) return undefined; return new Set(applyFilters(knowNow().filter(r => r.props.para !== '보관'), l.filters, { ...dateEnv(), props: knowProps(S.kinds) }).map(r => r.id)); }, [v, f.lens]);
  const flt: MapFilter = useMemo(() => ({ stage: f.stage, tag: f.tag, para: f.para, deg: f.deg, range: f.period ? rangeOf(f.period) : undefined, ids: lensIds }), [f, lensIds]);
  const filtered = !!(f.lens || f.stage || f.tag || f.para || f.deg || f.period);
  const g = useMemo(() => picked.length || filtered ? subGraph(g0, x => (!picked.length || picked.includes(x.kind)) && mapPass(x, S.recs.get(x.id), flt)) : g0, [g0, picked.join(), flt, filtered]);
  const sig = useMemo(() => g.nodes.map(n => n.id).join() + '|' + g.edges.map(e => e[0] + '-' + e[1]).join(), [g]);
  const lay = useMemo(() => layoutGraph(g), [sig]); // 제목이나 태그만 바뀌었을 때는 자리를 다시 잡지 않는다
  const cur = useRef<View>({ k: 1, tx: 0, ty: 0 }), ptrs = useRef(new Map<number, { x: number; y: number }>()), ges = useRef<{ x: number; y: number; v: View; moved: number; d: number } | null>(null);
  const n = g.nodes.length;
  const fi = focus ? g.nodes.findIndex(x => x.id === focus.id) : -1, near = useMemo(() => fi >= 0 ? nearSet(g, fi, focus!.depth) : null, [g, fi, focus?.depth]);
  const wider = useMemo(() => fi >= 0 && focus!.depth < 3 ? nearSet(g, fi, focus!.depth + 1).size > near!.size : false, [g, fi, focus?.depth, near]);
  useEffect(() => { if (focus && fi < 0) setFocus(null); }, [fi, focus]);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setSize([el.clientWidth, el.clientHeight])); ro.observe(el); setSize([el.clientWidth, el.clientHeight]); return () => ro.disconnect(); }, [g0.nodes.length > 0]);
  // 전체가 보이게 맞춘다. 가장자리의 이름표가 잘리지 않게 화면 쪽에 여백을 둔다(이름표는 확대와 상관없이 같은 크기다)
  const fit = (): View => { const [w, h] = size, bw = Math.max(40, lay.maxX - lay.minX), bh = Math.max(40, lay.maxY - lay.minY), k = Math.max(0.12, Math.min((w - 140) / bw, (h - 96) / bh, 1.6)); return { k, tx: w / 2 - (lay.minX + lay.maxX) / 2 * k, ty: h / 2 - 8 - (lay.minY + lay.maxY) / 2 * k }; };
  // 옮기고 확대하는 동안에는 묶음 하나의 변환만 바꾸고, 이름표는 잠깐 감춘다(점이 수백 개여도 프레임이 밀리지 않게). 손을 떼면 다시 보인다
  const put = (nv: View, commit = false) => { cur.current = nv; layer.current?.setAttribute('transform', `translate(${nv.tx} ${nv.ty}) scale(${nv.k})`); if (commit) { setView(nv); box.current?.removeAttribute('data-mv'); } else if (n > 150) box.current?.setAttribute('data-mv', ''); };
  useEffect(() => { if (size[0] && size[1]) put(fit(), true); }, [sig, size[0], size[1]]);
  const zoom = (f: number, cx = size[0] / 2, cy = size[1] / 2, commit = true) => { const o = cur.current, k = Math.max(0.12, Math.min(4, o.k * f)), r = k / o.k; put({ k, tx: cx - (cx - o.tx) * r, ty: cy - (cy - o.ty) * r }, commit); };
  // 두 손가락으로 벌리는 동작(트랙패드)은 Ctrl과 함께 오는 휠로 들어온다. 그냥 휠은 화면 스크롤에 맡긴다
  useEffect(() => { const el = box.current; if (!el) return; let t: any; const wheel = (e: WheelEvent) => { if (!e.ctrlKey && !e.metaKey) return; e.preventDefault(); const r = el.getBoundingClientRect(); zoom(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top, false); clearTimeout(t); t = setTimeout(() => put(cur.current, true), 160); }; el.addEventListener('wheel', wheel, { passive: false }); return () => { el.removeEventListener('wheel', wheel); clearTimeout(t); }; }, [size[0], size[1], n > 0]);
  const at = (e: { clientX: number; clientY: number }) => { const r = box.current!.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
  const hit = (p: { x: number; y: number }): number => { const c = cur.current, gx = (p.x - c.tx) / c.k, gy = (p.y - c.ty) / c.k, lim = (20 / c.k + 8) ** 2; let best = -1, bd = lim; for (let i = 0; i < n; i++) { const dx = lay.x[i] - gx, dy = lay.y[i] - gy, d = dx * dx + dy * dy; if (d < bd) { bd = d; best = i; } } return best; };
  const tap = (i: number) => { const id = g.nodes[i].id; if (focus?.id === id) openRec(id); else setFocus({ id, depth: 1 }); };
  const down = (e: React.PointerEvent) => { if ((e.target as Element).closest('button')) return; (e.currentTarget as Element).setPointerCapture(e.pointerId); ptrs.current.set(e.pointerId, at(e)); const ps = [...ptrs.current.values()];
    ges.current = { x: ps.length === 2 ? (ps[0].x + ps[1].x) / 2 : ps[0].x, y: ps.length === 2 ? (ps[0].y + ps[1].y) / 2 : ps[0].y, v: { ...cur.current }, moved: ps.length === 2 ? 99 : ges.current?.moved || 0, d: ps.length === 2 ? Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) || 1 : 0 }; };
  const move = (e: React.PointerEvent) => { const s = ges.current; if (!s || !ptrs.current.has(e.pointerId)) return; ptrs.current.set(e.pointerId, at(e)); const ps = [...ptrs.current.values()];
    if (ps.length >= 2 && s.d) { const mx = (ps[0].x + ps[1].x) / 2, my = (ps[0].y + ps[1].y) / 2, k = Math.max(0.12, Math.min(4, s.v.k * Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y) / s.d)), r = k / s.v.k; put({ k, tx: mx - (s.x - s.v.tx) * r, ty: my - (s.y - s.v.ty) * r }); }
    else { const dx = ps[0].x - s.x, dy = ps[0].y - s.y; s.moved = Math.max(s.moved, Math.abs(dx), Math.abs(dy)); if (s.moved > 5) put({ k: s.v.k, tx: s.v.tx + dx, ty: s.v.ty + dy }); } };
  const up = (e: React.PointerEvent) => { const s = ges.current, p = ptrs.current.get(e.pointerId); if (!s || !p) return; ptrs.current.delete(e.pointerId);
    if (ptrs.current.size) { const q = [...ptrs.current.values()][0]; ges.current = { x: q.x, y: q.y, v: { ...cur.current }, moved: 99, d: 0 }; return; }
    ges.current = null; if (s.moved <= 5) { const i = hit(p); if (i >= 0) { tap(i); return; } if (focus) setFocus(null); } put(cur.current, true); };
  // 태그 범례: 지도에 많이 보이는 태그부터 여덟 개. 고르면 그 태그의 점만 또렷하게 남긴다
  const tags = useMemo(() => { const c = new Map<string, number>(); for (const x of g.nodes) for (const t of x.tags) c.set(t, (c.get(t) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, 8); }, [g]);
  const allTags = useMemo(() => { const c = new Map<string, number>(); for (const x of g0.nodes) for (const t of x.tags) c.set(t, (c.get(t) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, 60).map(([t, k]) => [t, `${t} ${k}`] as [string, string]); }, [g0]);
  useEffect(() => { if (sel && !tags.some(t => t[0] === sel)) setSel(null); }, [tags, sel]);
  // 이름표: 연결이 많은 점부터 놓되, 이미 놓은 이름표와 겹치는 것은 건너뛴다(화면에서의 크기로 견준다). 가까이 당겨 보면 더 많이 보인다. 점을 눌렀으면 이어진 점의 이름표를 먼저 놓는다
  const k = view?.k || 1, kq = Math.round(k * 20) / 20, rad = (x: GNode) => Math.min(11, 4.5 + x.deg * 1.1) + (x.stage === '구조' ? 2.5 : 0);
  const labels = useMemo(() => { const order = g.nodes.map((x, i) => i).sort((a, b) => Number(!!near && !near.has(a)) - Number(!!near && !near.has(b)) || g.nodes[b].deg - g.nodes[a].deg || a - b), placed: number[][] = [], set = new Set<number>(), lim = kq >= 0.9 ? 160 : 60;
    for (const i of order) { if (set.size >= lim) break; if (near && !near.has(i)) continue; const w = [...cut(g.nodes[i].title, 14)].length * 10.5 + 8, cx = lay.x[i] * kq, cy = (lay.y[i] + rad(g.nodes[i])) * kq + 12, box = [cx - w / 2, cy - 10, cx + w / 2, cy + 6];
      if (placed.some(q => !(box[2] < q[0] || box[0] > q[2] || box[3] < q[1] || box[1] > q[3]))) continue; placed.push(box); set.add(i); }
    return set; }, [g, lay, kq, near]);
  if (!g0.nodes.length) return <Empty title="연결 지도에 표시할 기록이 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>기록의 본문에 [[제목]]을 입력해 다른 기록과 연결하면 연결 관계를 여기에 점과 선으로 표시합니다.</Empty>;
  const homeKind = seeds ? '' : home || 'note', solid = (x: { kind: string }) => x.kind === 'note';
  const dimI = (i: number) => near ? !near.has(i) : !!sel && !g.nodes[i].tags.includes(sel), fs = 11.5 / k;
  const fnode = fi >= 0 ? g.nodes[fi] : null;
  return <div className="zwrap">
    {pickKinds && kindsIn.length > 1 ? <div className="zleg zkinds" role="group" aria-label="종류"><span className="note-ex">종류</span><button className="chip" aria-pressed={!picked.length} onClick={() => setOnly([])}>전체<span className="cn">{g0.nodes.length}</span></button>
      {kindsIn.map(([k, c]) => <button key={k} className="chip" aria-pressed={picked.includes(k)} onClick={() => setOnly(picked.includes(k) ? picked.filter(x => x !== k) : [...picked, k])}>{S.kinds.get(k)?.name || k}<span className="cn">{c}</span></button>)}</div> : null}
    <div className="zleg zfl" role="group" aria-label="필터"><span className="note-ex">필터</span>
      <Select cls="tool" prefix="보기" label="지식 표의 준비된 보기" value={f.lens || ''} none="전체" options={KNOW_LENSES.map(l => [l.id, l.name] as [string, string])} onChange={x => setF({ ...f, lens: x || undefined })} />
      <Select cls="tool" prefix="단계" label="메모 단계" value={f.stage || ''} none="전체" options={STAGES.map(x => [x, STAGE_NAME[x]] as [string, string])} onChange={x => setF({ ...f, stage: x || undefined })} />
      {allTags.length ? <Select cls="tool" prefix="태그" label="태그" value={f.tag || ''} none="전체" options={allTags} onChange={x => setF({ ...f, tag: x || undefined })} /> : null}
      <Select cls="tool" prefix="PARA" label="PARA" value={f.para || ''} none="전체" options={[...PARA.map(x => [x, x] as [string, string]), ['-', '정하지 않음']]} onChange={x => setF({ ...f, para: x || undefined })} />
      <Select cls="tool" prefix="연결 수" label="연결 수" value={f.deg || ''} none="전체" options={[['none', '연결이 없는 기록만'], ['many', `연결 ${MANY}개 이상`]]} onChange={x => setF({ ...f, deg: (x || undefined) as MapF['deg'] })} />
      <Select cls="tool" prefix="기간" label="기간" value={f.period || ''} none="전체" options={PERIOD_OPTS} onChange={x => setF({ ...f, period: x || undefined })} />
      {filtered ? <button className="tool" onClick={() => setF({})}><Ico k="x" />필터 해제</button> : null}</div>
    <div className="zleg" role="group" aria-label="태그">{tags.length ? <span className="note-ex">태그</span> : null}{tags.map(([t, c]) => <button key={t} className="chip" aria-pressed={sel === t} onClick={() => { setSel(sel === t ? null : t); setFocus(null); }}><i style={{ background: hueOf(t) }} />{t}<span className="cn">{c}</span></button>)}
      {sel ? <IndexButton tag={sel} /> : null}</div>
    <div className="zmap" ref={box} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg role="group" aria-label={`연결 지도. 기록 ${n}건, 연결 ${g.edges.length}개`}><g ref={layer} transform={view ? `translate(${view.tx} ${view.ty}) scale(${view.k})` : undefined} style={view ? undefined : { opacity: 0 }}>
        <g className="zes">{g.edges.map(([a, b], i) => <line key={i} className={dimI(a) || dimI(b) ? 'ze dim' : near ? 'ze on' : 'ze'} x1={lay.x[a]} y1={lay.y[a]} x2={lay.x[b]} y2={lay.y[b]} />)}</g>
        {/* 구조 메모는 바깥 고리를 둘러 눈에 띄게 한다 */}
        {g.nodes.map((x, i) => x.stage === '구조' ? <circle key={'r' + x.id} className={'zring' + (dimI(i) ? ' dim' : '')} cx={lay.x[i]} cy={lay.y[i]} r={rad(x) + 4.5} style={{ stroke: hueOf(x.tag) }} /> : null)}
        {g.nodes.map((x, i) => <circle key={x.id} data-id={x.id} className={'zc' + (solid(x) ? '' : ' o') + (x.stage === '구조' ? ' zs' : '') + (dimI(i) ? ' dim' : '') + (i === fi ? ' zf' : '')} cx={lay.x[i]} cy={lay.y[i]} r={rad(x)} style={solid(x) ? { fill: hueOf(x.tag) } : { stroke: hueOf(x.tag) }}
          {...(n <= 80 ? { tabIndex: 0, role: 'button', 'aria-label': `${x.title}${x.stage === '구조' ? ', 구조 메모' : ''}`, onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') tap(i); } } : {})}><title>{x.title}</title></circle>)}
        {g.nodes.map((x, i) => labels.has(i) && !dimI(i) ? <text key={x.id} className={'zt' + (x.stage === '구조' ? ' zs' : '') + (i === fi ? ' zf' : '')} x={lay.x[i]} y={lay.y[i] + rad(x) + fs * 1.15} fontSize={fs} textAnchor="middle">{cut(x.title, 14)}</text> : null)}
      </g></svg>
      {!n ? <div className="zempty"><p>조건에 맞는 기록이 없습니다.</p>{filtered ? <button className="btn sm" onClick={() => setF({})}>필터 해제</button> : null}</div> : null}
      {fnode ? <div className="zfoc" role="group" aria-label="선택한 기록">
        <div className="zfoc-t"><b>{cut(fnode.title, 22)}</b><span>{focus!.depth === 1 ? `직접 연결된 기록 ${near!.size - 1}건` : `${focus!.depth}단계 이내의 기록 ${near!.size - 1}건`}</span></div>
        <div className="zfoc-b"><button className="btn sm p" onClick={() => openRec(fnode.id)}>열기</button>
          <button className="btn sm" disabled={!wider} onClick={() => setFocus({ id: fnode.id, depth: focus!.depth + 1 })}>한 단계 더 보기</button>
          {focus!.depth > 1 ? <button className="btn sm" onClick={() => setFocus({ id: fnode.id, depth: focus!.depth - 1 })}>좁히기</button> : null}
          <button className="btn rnd sm" aria-label="기록 선택 해제" onClick={() => setFocus(null)}><Ico k="x" /></button></div></div> : null}
      <div className="zctl"><button className="btn rnd" aria-label="확대" onClick={() => zoom(1.35)}><Ico k="plus" /></button><button className="btn rnd" aria-label="축소" onClick={() => zoom(1 / 1.35)}><Ico k="minus" /></button><button className="btn sm" onClick={() => put(fit(), true)}>전체 보기</button></div>
    </div>
    <p className="cal-leg">기록 {n.toLocaleString('ko-KR')}건, 연결 {g.edges.length.toLocaleString('ko-KR')}개{n !== g0.nodes.length ? `(전체 ${g0.nodes.length.toLocaleString('ko-KR')}건 중)` : ''}. {seeds ? '목록의 기록과 그 기록에 바로 연결된 기록을 표시합니다. ' : `연결된 기록은 종류와 관계없이 모두 표시하고, ${josa(S.kinds.get(homeKind)?.name || '메모', '은')} 연결이 없어도 표시합니다. `}채워진 점은 메모이고 테두리만 있는 점은 스크랩, 자료실, 책 같은 다른 기록입니다. 고리를 두른 점은 구조 메모입니다. 색은 첫 태그를 따릅니다. 점을 누르면 그 점과 이어진 기록만 또렷하게 남고, 한 번 더 누르면 기록이 열립니다. 끌어서 옮기거나 두 손가락으로 벌려 확대할 수 있습니다.</p>
  </div>;
}
// 요약에 쓰는 한 줄(정리할 메모의 본문 미리 보기)
export const noteLine = (r: Rec) => cut(plainText(r.body).replace(/\n/g, ' '), 60);
