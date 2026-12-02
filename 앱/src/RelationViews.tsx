// 관계의 화면: 기록 창의 관계 칸, 사람과 장소 화면, 온톨로지 화면. 계산은 relations.ts에 있고 색인은 store.ts의 relationsNow와 namesNow에서 꺼낸다(화면에서 모든 기록을 다시 훑지 않는다).
import { TASK_KINDS, WORK_KIND } from './worklog';
import { projectKnowOf } from './StitchViews';
import { useEffect, useMemo, useRef, useState } from 'react';
import { fmt, josa, Prop, Rec, relIds, today } from './model';
import { plainText } from './md';
import { josa as jo } from './lens';
import { addRec, allRecs, namesNow, projectsNow, pushUndo, recsOf, relationsNow, relationsOn, S, saveSettings, showToast, useV } from './store';
import { CoName, entityGroups, entityList, Entity, hopName, isNameNode, KindEdge, nameEdges, nameMentions, nameOfNode, PERSON, PERSON_KIND, PLACE, PLACE_KIND, reach, RelGroup, relGroups, sameNamed, similarNames, together } from './relations';
import { SugBulk } from './RelFillViews';
import { layoutGraph } from './zettel';
import { fromMeeting } from './intake';
import { projectView } from './workday';
import { prefsOf } from './prefs';
import { shownIn } from './start';
import { recall, remember } from './device';
import { WorldMap } from './WorldViews';
import type { DrillSpec } from './drill';
import { Empty, go, Ico, kindHue, openDrill, openRec, Seg, setUI } from './ui';
import { Method, Select } from './inputs';
import { withTemplate } from './schema';
import { linkContexts } from './linkops';
import { CtxText } from './LinkViews';

const kindOn = (id: string) => !!S.kinds.get(id) && shownIn(id, prefsOf(S.settings).hidden) && !S.kinds.get(id)?.hidden;
// 온톨로지의 이름 점(칸에 적힌 이름을 모은 것): 사람 기록이나 장소 기록의 점이 함께 있으면 헷갈리지 않게 "사람 이름", "장소 이름"으로 적는다
const kindNode = (k: string) => relationsNow().edges.some(e => e.to === k || e.from === k);
const kname = (id: string) => id === PERSON ? (kindNode(PERSON_KIND) ? '사람 이름' : '사람') : id === PLACE ? (kindNode(PLACE_KIND) ? '장소 이름' : '장소') : S.kinds.get(id)?.name || id;
const dayText = (r: Rec) => typeof r.props.date === 'string' && r.props.date ? fmt(r.props.date) : '';
const Row = ({ r, open, kind = true }: { r: Rec; open: (id: string) => void; kind?: boolean }) => <button className="lk" onClick={() => open(r.id)}><b>{r.title || '제목 없음'}</b><span>{[kind ? kname(r.kind) : '', dayText(r)].filter(Boolean).join(', ')}</span></button>;

/* ---------- 기록 창의 관계 칸 ---------- */
// 이 기록 창의 다른 칸이 이미 목록으로 보여 주는 기록(회의 정리 칸의 할 일, 프로젝트 화면의 업무와 회의록, 클로드 요청, 고른 할 일 열기)은 관계 칸에서 뺀다
export function boxedIds(rec: Rec): Set<string> {
  const s = new Set<string>();
  for (const a of recsOf('ask')) if (a.props.targetId === rec.id) s.add(a.id);
  if (rec.kind === 'meeting') for (const r of fromMeeting(allRecs(), rec.id)) s.add(r.id);
  if (rec.kind === 'wproject' && rec.title) { const v = projectView(rec, projectsNow(), S.kinds.get('wtask'), today()); for (const r of [...v.open, ...v.done, ...v.decisions, ...v.meetings, ...projectKnowOf(rec).flatMap(g => g.recs)]) s.add(r.id); } // 프로젝트 화면의 지식과 연결된 기록(StitchViews.tsx)도 뺀다
  if (rec.kind === 'focus' && typeof rec.props.ref === 'string') s.add(rec.props.ref);
  if (TASK_KINDS.includes(rec.kind)) for (const w of recsOf(WORK_KIND)) if (Array.isArray(w.props.wtasks) && w.props.wtasks.includes(rec.id)) s.add(w.id); // 클로드와 한 작업 칸(WorkLogViews.tsx)
  for (const p of S.kinds.get(rec.kind)?.props || []) if (p.type === 'rel') for (const id of relIds(rec.props[p.key])) s.add(id); // 관계 속성의 칸이 이미 보여 주는 기록
  return s;
}
// 처음에는 접힌 한 줄(관계 수와 묶음 이름)로 두고, 펴면 관계 유형과 방향으로 묶어 보여 준다. 접고 편 것은 이 기기에 기억한다
// 기록 안의 표의 줄(숨은 관계 h:parent의 가리켜지는 쪽)은 표마다 "표: 회차별 자료 12줄" 한 줄로 묶고, 누르면 줄이 펼쳐진다
const TBL_REL = 'h:parent';
function TableRel({ g, rec, open }: { g: RelGroup; rec: Rec; open: (id: string) => void }) {
  const [on, setOn] = useState(false);
  return <div className="pgrp rel-tb"><button type="button" className="pgh rel-tbh" aria-expanded={on} onClick={() => setOn(!on)}><Ico k="table" /><b>표: {g.label}</b><span>{g.recs.length.toLocaleString('ko-KR')}줄</span><Ico k="down" cls="i fa" /></button>
    {on ? <>{g.recs.slice(0, 8).map(r => <Row key={r.id} r={r} open={open} kind={false} />)}{g.recs.length > 8 ? <button className="dk wnum" aria-label={`표 ${g.label} ${g.recs.length}줄, 목록 보기`} onClick={e => openDrill({ title: `${rec.title || '제목 없음'}, 표: ${g.label}`, kind: g.recs[0].kind, filters: [{ key: 'parent', op: 'is', value: rec.id }] }, e)}>{g.recs.length}줄 모두 보기</button> : null}</> : null}</div>;
}
export function RelationPanel({ rec, before }: { rec: Rec; before: () => void }) {
  const v = useV(), [open, setOpen] = useState(() => recall<boolean>('rel-open', false)), [two, setTwo] = useState(false);
  const all = useMemo(() => relGroups(relationsNow(), rec.id, S.kinds, boxedIds(rec)), [v, rec.id]);
  if (!all.length) return null;
  const tables = all.filter(g => g.type === TBL_REL && g.dir === 'in'), groups = all.filter(g => !(g.type === TBL_REL && g.dir === 'in'));
  const n = groups.reduce((s, g) => s + g.recs.length, 0), go1 = (id: string) => { before(); openRec(id); };
  return <div className="sh-sec rel"><details open={open} onToggle={e => { const o = (e.target as HTMLDetailsElement).open; if (o !== open) { setOpen(o); remember('rel-open', o); } }}>
    <summary><b>{[n || !tables.length ? `관계 ${n}건` : '', tables.length ? `표 ${tables.length}개` : ''].filter(Boolean).join(', ')}</b><span>{[...tables.map(g => `표: ${g.label} ${g.recs.length}줄`), ...groups.map(g => `${g.label} ${g.recs.length}`)].join(', ')}</span><Ico k="down" cls="i fa" /></summary>
    {open ? <div className="rel-b">{tables.map(g => <TableRel key={g.key} g={g} rec={rec} open={go1} />)}{groups.map(g => <div key={g.key} className="pgrp">
      <div className="pgh"><b>{g.label}</b>{g.sub ? <span>{g.sub}</span> : null}{g.recs.length > 5 ? <button className="dk wnum" aria-label={`${g.label} ${g.recs.length}건, 목록 보기`} onClick={e => openDrill({ title: `${rec.title || '제목 없음'}, ${g.label}`, ids: g.recs.map(r => r.id), group: 'kind' }, e)}>{g.recs.length}건</button> : null}</div>
      {g.type === 'link' && g.dir === 'in' ? g.recs.slice(0, 5).map(r => <BackRow key={r.id} r={r} to={rec} open={go1} />) : g.recs.slice(0, 5).map(r => <Row key={r.id} r={r} open={go1} kind={g.dir === 'out'} />)}</div>)}
      {two ? <TwoHops rec={rec} open={go1} close={() => setTwo(false)} /> : <div className="btns rel-more"><button className="btn sm" onClick={() => setTwo(true)}><Ico k="onto" />한 단계 더 보기</button></div>}</div> : null}
  </details></div>;
}
// 이 기록을 본문에서 연결한 기록: 제목과 함께 연결이 든 문장(앞뒤 한 줄)을 보여 주고 연결한 낱말을 표시한다
function BackRow({ r, to, open }: { r: Rec; to: Rec; open: (id: string) => void }) {
  const c = linkContexts(r.body, to.title, 1)[0];
  return <button className="lk lkx" onClick={() => open(r.id)}><span className="lkx-h"><b>{r.title || '제목 없음'}</b><span>{dayText(r)}</span></span>{c ? <CtxText c={c} /> : null}</button>;
}
// 두 단계 떨어진 기록: 어떤 기록을 거쳐 이어지는지와 함께(예: 이 프로젝트의 회의록에 참석한 사람). 거친 기록의 종류와 두 번째 관계로 묶는다.
// 기록이 없는 사람과 장소 이름도 거친다(relations.ts의 reach). 이름을 누르면 사람과 장소 화면이 열린다
interface Hop2 { key: string; label: string; sub: string; items: { id: string; via: string; viaTitle: string }[] }
function TwoHops({ rec, open, close }: { rec: Rec; open: (id: string) => void; close: () => void }) {
  const v = useV();
  const groups = useMemo(() => {
    const ix = relationsNow(), list = reach(ix, rec.id, { depth: 2, names: namesNow(), alias: prefsOf(S.settings).alias, max: 2000 }).filter(x => x.depth === 2), m = new Map<string, Hop2>();
    const label = (id: string) => isNameNode(id) ? nameOfNode(id).name : ix.byId.get(id)?.title || '제목 없음', kindOf = (id: string) => isNameNode(id) ? (nameOfNode(id).place ? '장소 이름' : '사람 이름') : kname(ix.byId.get(id)?.kind || '');
    for (const x of list) { const [a, b] = x.path, key = `${kindOf(a.id)}|${b.type}|${b.dir}|${kindOf(b.id)}`;
      let g = m.get(key); if (!g) m.set(key, g = { key, label: `${kindOf(a.id)}의 ${hopName(ix, b.type, S.kinds)}`, sub: kindOf(b.id), items: [] });
      g.items.push({ id: b.id, via: a.id, viaTitle: label(a.id) }); }
    return [...m.values()].sort((a, b) => b.items.length - a.items.length);
  }, [v, rec.id]);
  const total = groups.reduce((s, g) => s + g.items.length, 0), title = (id: string) => isNameNode(id) ? nameOfNode(id).name : S.recs.get(id)?.title || '제목 없음';
  return <div className="hop2">
    <div className="pgh"><b>두 단계 떨어진 기록 {total}건</b><span>거쳐 온 기록과 함께</span><button className="btn sm q" onClick={close}>접기</button></div>
    {!total ? <p className="note-ex">이 기록과 연결된 기록을 한 단계 더 따라가도 새로 나오는 기록이 없습니다.</p> : null}
    {groups.map(g => { const recIds = g.items.filter(x => !isNameNode(x.id)).map(x => x.id);
      return <div key={g.key} className="pgrp"><div className="pgh"><b>{g.label}</b><span>{g.sub}</span>{recIds.length > 5 ? <button className="dk wnum" aria-label={`${g.label} ${recIds.length}건, 목록 보기`} onClick={e => openDrill({ title: `${rec.title || '제목 없음'}, ${g.label}`, ids: recIds, group: 'kind' }, e)}>{g.items.length}건</button> : null}</div>
        {g.items.slice(0, 5).map(x => <button key={x.id} className="lk" onClick={() => isNameNode(x.id) ? openPerson(nameOfNode(x.id).name, nameOfNode(x.id).place) : open(x.id)}><b>{title(x.id)}</b><span>거친 기록: {x.viaTitle}</span></button>)}</div>; })}
  </div>;
}

/* ---------- 사람과 장소 ---------- */
let pickedName: string | null = null, pickedTab: 'people' | 'places' = 'people'; // 고른 이름과 칸은 다른 화면에 다녀와도 그대로 둔다(앱을 닫기 전까지)
export const peopleOn = (): boolean => { const ni = namesNow(); return ni.people.size + ni.places.size > 0; };
// 기록 창의 만난 사람이나 참석 알약에서 그 사람의 화면을 연다
export function openPerson(name: string, place = false) { pickedName = name; pickedTab = place ? 'places' : 'people'; setUI({ open: null }); go('people'); }
function setAlias(next: Record<string, string>, msg: string) { const before = S.settings.alias; saveSettings({ alias: next }); pushUndo(() => saveSettings({ alias: before })); showToast(msg, true); }

export function PeoplePage() {
  const v = useV(), ni = namesNow(), [tab0, setTab0] = useState(pickedTab), [sel0, setSel0] = useState<string | null>(pickedName);
  const alias = prefsOf(S.settings).alias, tab = tab0 === 'places' && ni.places.size ? 'places' : ni.people.size ? 'people' : 'places';
  const setTab = (t: 'people' | 'places') => { pickedTab = t; setTab0(t); setSel(null); }, setSel = (n: string | null) => { pickedName = n; setSel0(n); };
  const map = tab === 'places' ? ni.places : ni.people, list = useMemo(() => entityList(map), [v, tab]);
  const sel = sel0 ? alias[sel0] || sel0 : null, e = sel ? map.get(sel) : undefined;
  const drill = (x: Entity, ev: { currentTarget: Element }) => openDrill({ title: x.name, ids: [...new Set(x.refs.map(r => r.rec.id))], group: 'kind' }, ev);
  return <>
    <div className="head"><div><h1>사람과 장소</h1><div className="sub">사람 {ni.people.size}명{ni.places.size ? `, 장소 ${ni.places.size}곳` : ''}</div></div></div>
    <div className="body">
      <SugBulk />
      {!list.length ? <Empty title="아직 모아 볼 이름이 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>일기에 만난 사람을, 회의록에 참석자를, 업무에 기다리는 상대를, 여행에 여행지를 입력하면 이름별로 모아 볼 수 있습니다.</Empty> : <>
        {ni.people.size && ni.places.size ? <div className="bar"><Seg value={tab} label="사람과 장소" options={[['people', '사람'], ['places', '장소']]} onChange={t => setTab(t)} /></div> : null}
        <div className="chips">{list.map(x => <span key={x.name} className="chipg" {...(sel === x.name ? { 'data-on': '' } : {})}><button className="chip" aria-pressed={sel === x.name} {...(x.rec ? { 'data-rec': '', title: `${tab === 'places' ? '장소' : '사람'} 기록이 있는 이름` } : {})} onClick={() => setSel(sel === x.name ? null : x.name)}>{x.name}</button>
          <button className="cnb" aria-label={`${x.name} ${x.refs.length}건, 목록 보기`} onClick={ev => drill(x, ev)}>{x.refs.length}</button></span>)}</div>
        {e ? <Who key={e.name} e={e} all={list} place={tab === 'places'} /> : <p className="cal-leg">이름을 누르면 그 {tab === 'places' ? '장소' : '사람'}이 나온 기록을 한곳에서 볼 수 있습니다. 숫자를 누르면 바로 목록이 열립니다. 이름을 {tab === 'places' ? '장소' : '사람'} 기록으로 만들면 소속 같은 속성과 본문을 함께 적어 둘 수 있고, 그 이름이 나온 기록이 관계로 이어집니다.</p>}
      </>}
    </div>
  </>;
}
function Who({ e, all, place }: { e: Entity; all: Entity[]; place: boolean }) {
  const v = useV(), ni = namesNow(), names = [e.name, ...e.alias], alias = prefsOf(S.settings).alias;
  const same = useMemo(() => sameNamed(allRecs(), names), [v, names.join()]), groups = entityGroups(e, ni.fields);
  const ment = useMemo(() => { const skip = new Set([...e.refs.map(x => x.rec.id), ...same.map(r => r.id)]); return nameMentions(allRecs(), names, skip); }, [v, names.join(), same]);
  const others = all.map(x => x.name).filter(x => x !== e.name), sim = similarNames(e.name, others), opts = [...sim, ...others.filter(x => !sim.includes(x))].slice(0, 80);
  const merge = (x: string | null) => { if (!x) return; const next = { ...alias, [x]: e.name }; for (const k in next) if (next[k] === x) next[k] = e.name; setAlias(next, `${josa(x, '을')} ${jo(e.name, '과', '와')} 같은 ${place ? '장소' : '사람'}으로 합쳤습니다`); };
  const split = (x: string) => { const next = { ...alias }; delete next[x]; setAlias(next, `${josa(x, '을')} 따로 보도록 설정했습니다`); };
  // 이름을 사람 기록(장소 기록)으로 만든다. 사용자가 누를 때만 만들고, 칸에 적힌 이름은 고치지 않는다(관계 색인이 제목으로 잇는다)
  const kid = place ? PLACE_KIND : PERSON_KIND, what = place ? '장소' : '사람', extra = (e.recs || []).slice(1);
  const makeRec = () => { addRec(kid, withTemplate<{ title: string; props?: Record<string, any> }>(S.kinds.get(kid), { title: e.name })); showToast(`${josa(e.name, '을')} ${what} 기록으로 만들었습니다. 이 이름이 나온 기록과 연결됩니다`, true); };
  return <section className="ppl">
    <div className="ppl-h"><h2>{e.name}</h2><span>{e.refs.length + ment.length}건</span></div>
    {e.rec ? <OwnCard r={e.rec} /> : null}
    <Together e={e} place={place} />
    {same.length || extra.length ? <div className="pgrp"><div className="pgh"><b>같은 이름의 기록</b></div>{[...extra, ...same].map(r => <Row key={r.id} r={r} open={openRec} />)}</div> : null}
    <div className="ppl-m">{!e.rec && kindOn(kid) ? <button className="btn sm" onClick={makeRec}><Ico k="plus" />{what} 기록으로 만들기</button> : null}
      {e.alias.length ? <span className="note-ex">함께 볼 이름</span> : null}
      {e.alias.map(a => <span key={a} className="tg sm">{a}<button aria-label={`${a} 합치기 취소`} onClick={() => split(a)}>×</button></span>)}
      {opts.length ? <Select cls="tool" value="" hint={place ? '같은 장소로 합치기' : '같은 사람으로 합치기'} label={`${jo(e.name, '과', '와')} 합칠 이름`} options={opts.map(x => [x, sim.includes(x) ? `${x}, 비슷한 이름` : x] as [string, string])} onChange={merge} /> : null}</div>
    {groups.map(g => <div key={g.field.kind + g.field.key} className="pgrp"><div className="pgh"><b>{kname(g.field.kind)}</b><span>{g.field.name}</span>
      <button className="dk wnum" aria-label={`${kname(g.field.kind)} ${g.field.name} ${g.recs.length}건, 목록 보기`} onClick={ev => openDrill({ title: `${e.name}, ${kname(g.field.kind)} ${g.field.name}`, ids: g.recs.map(r => r.id), route: 'k/' + g.field.kind }, ev)}>{g.recs.length}건</button></div>
      {g.recs.slice(0, 5).map(r => <Row key={r.id} r={r} open={openRec} kind={false} />)}</div>)}
    {ment.length ? <div className="pgrp"><div className="pgh"><b>본문에 언급된 기록</b><span>제목이나 본문</span>
      <button className="dk wnum" aria-label={`본문에 언급된 기록 ${ment.length}건, 목록 보기`} onClick={ev => openDrill({ title: `${e.name}, 본문에 언급된 기록`, ids: ment.map(r => r.id), group: 'kind' }, ev)}>{ment.length}건</button></div>
      {ment.slice(0, 5).map(r => <Row key={r.id} r={r} open={openRec} />)}</div> : null}
  </section>;
}

// 함께 나온 사람과 자주 간 곳(장소를 고르면 함께 간 사람과 함께 나온 장소): 이름마다 근거가 된 기록 수이고, 누르면 그 기록이 열린다
function Together({ e, place }: { e: Entity; place: boolean }) {
  const v = useV(), t = useMemo(() => together(namesNow(), relationsNow(), e, prefsOf(S.settings).alias), [v, e]);
  const box = (title: string, xs: CoName[]) => xs.length ? <div className="pgrp tgt"><div className="pgh"><b>{title}</b><span>근거가 된 기록 수</span></div>
    <div className="chips">{xs.map(x => <button key={x.name} className="chip co" aria-label={`${x.name}, 근거 기록 ${x.ids.length}건 보기`} onClick={ev => openDrill({ title: `${e.name}, ${x.name}`, ids: x.ids, group: 'kind', note: `${jo(e.name, '과', '와')} ${josa(x.name, '이')} 함께 나온 기록입니다.` }, ev)}>{x.name}<b>{x.ids.length}</b></button>)}</div></div> : null;
  if (!t.people.length && !t.places.length) return null;
  return <>{box(place ? '함께 간 사람' : '함께 나온 사람', t.people)}{box(place ? '함께 나온 장소' : '자주 간 곳', t.places)}</>;
}
// 사람 기록과 장소 기록: 속성과 본문을 사람과 장소 화면에서 함께 본다. 고칠 때는 열기를 눌러 기록 창에서 고친다
const valText = (p: Prop, v: any): string => v == null || v === '' || v === false || (Array.isArray(v) && !v.length) ? '' : p.type === 'rel' ? relIds(v).map(id => S.recs.get(id)?.title).filter(Boolean).join(', ') : p.type === 'check' ? '체크됨' : p.type === 'date' ? fmt(String(v)) : Array.isArray(v) ? v.join(', ') : p.type === 'number' ? Number(v).toLocaleString('ko-KR') : String(v);
function OwnCard({ r }: { r: Rec }) {
  const k = S.kinds.get(r.kind), rows = (k?.props || []).map(p => [p, valText(p, r.props[p.key])] as [Prop, string]).filter(x => x[1]), body = plainText(r.body || '');
  return <div className="ppl-rec">
    <div className="ppl-rh"><b>{k?.name || '기록'} 기록</b><button className="btn sm" onClick={() => openRec(r.id)}>열기</button></div>
    {rows.length ? <dl className="ppl-p">{rows.map(([p, t]) => [<dt key={p.key + 't'}>{p.name}</dt>, <dd key={p.key}>{t}</dd>])}</dl> : <p className="note-ex">아직 입력한 속성이 없습니다. 열기를 눌러 {k?.props.slice(0, 2).map(p => p.name).join(', ') || '속성'}을 입력할 수 있습니다.</p>}
    {body ? <p className="ppl-b">{body.length > 400 ? body.slice(0, 400) + '…' : body}</p> : null}
  </div>;
}

/* ---------- 온톨로지 ---------- */
// 종류가 점이고 관계가 선이다. 점의 크기는 기록 수, 선의 숫자는 이어진 건수다. 점이나 선을 누르면 그 기록의 목록이 열린다(드릴다운)
export const ontologyOn = (): boolean => relationsOn() || peopleOn();
// sub: 기록 안의 표의 종류(점선 네모로 그린다. 위쪽에서 끄고 켤 수 있고 기본은 보인다)
interface ONode { id: string; name: string; n: number; pseudo: boolean; sub?: boolean }
interface OLine { a: string; b: string; n: number; edges: KindEdge[] }
const typeName = (e: KindEdge): string => {
  if (e.type.startsWith('n:')) { const [k, key] = e.type.slice(2).split('.'); return namesNow().fields.find(f => f.kind === k && f.key === key)?.name || key; }
  return relationsNow().types.get(e.type)?.name || e.type;
};
const edgeDrill = (e: KindEdge): DrillSpec => ({ title: `${kname(e.from)} → ${kname(e.to)}, ${typeName(e)}`, ids: e.src, route: 'k/' + e.from, note: `${kname(e.from)}에서 ${kname(e.to)}에 ${josa(typeName(e), '으로')} 연결된 기록입니다.` });
const nodeOpen = (x: ONode, ev: { currentTarget: Element }) => { if (x.id === PERSON || x.id === PLACE) { pickedTab = x.id === PLACE ? 'places' : 'people'; pickedName = null; go('people'); } else openDrill({ title: x.name, kind: x.id, filters: [] }, ev); };
const lineOpen = (l: OLine, ev: { currentTarget: Element }) => l.edges.length === 1 ? openDrill(edgeDrill(l.edges[0]), ev) : openDrill({ title: `${kname(l.a)} ↔ ${kname(l.b)}`, ids: [...new Set(l.edges.flatMap(e => e.src))], group: 'kind', note: l.edges.map(e => `${kname(e.from)} → ${kname(e.to)}: ${typeName(e)} ${e.n}건`).join(', ') }, ev);

export function OntologyPage() {
  const v = useV(), [tb, setTb0] = useState(() => recall<boolean>('onto-sub', true)), setTb = (x: boolean) => { remember('onto-sub', x); setTb0(x); };
  // 보기(2026-12-03): 실체(사람, 조직, 일, 장소, 자료가 점. world.ts)가 처음이고, 종류끼리의 관계를 그린 예전 그림은 구조로 남겼다
  const [mode, setMode0] = useState<'world' | 'kind'>(() => recall<'world' | 'kind'>('onto-mode', 'world') === 'kind' ? 'kind' : 'world'), setMode = (x: 'world' | 'kind') => { remember('onto-mode', x); setMode0(x); };
  const isSubK = (id: string) => !!S.kinds.get(id)?.sub, anySub = useMemo(() => relationsNow().edges.some(e => isSubK(e.from) || isSubK(e.to)), [v]);
  const d = useMemo(() => {
    // 클로드 요청은 그림과 표에서 뺀다(2026-12-03, 사용자 지적): 요청과 그 대상의 관계는 클로드에게 시킨 일의 기록일 뿐 기록 사이의 뜻 있는 관계가 아니고, 건수가 많아 그림의 가운데를 차지했다
    const ni = namesNow(), edges = [...relationsNow().edges, ...nameEdges(ni)].filter(e => e.from !== 'ask' && e.to !== 'ask' && kindOn(e.from) && (e.to === PERSON || e.to === PLACE || kindOn(e.to)) && (tb || (!isSubK(e.from) && !isSubK(e.to))));
    const ids = new Set<string>(); for (const e of edges) { ids.add(e.from); ids.add(e.to); }
    const free = (m: Map<string, Entity>) => [...m.values()].filter(e => !e.rec).length; // 기록이 있는 이름은 사람 기록과 장소 기록의 점으로 센다
    const count = (id: string) => id === PERSON ? free(ni.people) : id === PLACE ? free(ni.places) : recsOf(id).length;
    const nodes: ONode[] = [...ids].map(id => ({ id, name: kname(id), n: count(id), pseudo: id.startsWith('@'), sub: isSubK(id) }));
    const lines = new Map<string, OLine>(); for (const e of edges) { const [a, b] = [e.from, e.to].sort(), k = a + '|' + b; let l = lines.get(k); if (!l) lines.set(k, l = { a, b, n: 0, edges: [] }); l.n += e.n; l.edges.push(e); }
    const iso = [...S.kinds.values()].filter(k => kindOn(k.id) && !k.sub && !ids.has(k.id) && k.id !== 'stress' && k.id !== 'ask' && recsOf(k.id).length).map(k => k.name);
    return { nodes, lines: [...lines.values()], edges, iso, total: edges.reduce((s, e) => s + e.n, 0), types: new Set(edges.map(e => e.type)).size };
  }, [v, tb]);
  return <>
    <div className="head"><div><h1><Method k="onto" title /></h1><div className="sub">{mode === 'world' ? '기록에 사람, 조직, 일, 장소, 자료가 어떻게 함께 나오는지 확인합니다' : `종류 ${d.nodes.filter(x => !x.pseudo).length}가지, 관계 ${d.types}가지, 이어진 건수 ${d.total.toLocaleString('ko-KR')}건`}</div></div>
      <Seg value={mode} label="온톨로지 보기" options={[['world', '실체'], ['kind', '구조']]} onChange={setMode} /></div>
    <div className="body">
      <SugBulk />
      {mode === 'world' ? <WorldMap /> : <>
      {anySub ? <div className="chips onto-f"><button className="chip" aria-pressed={tb} onClick={() => setTb(!tb)}><Ico k="table" />기록 안의 표</button><span className="note-ex">점선 네모는 기록 안의 표입니다. 표의 줄과 그 줄이 속한 기록의 관계를 함께 보여 줍니다.</span></div> : null}
      {!d.edges.length ? <Empty title="관계가 있는 기록이 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>업무에 프로젝트를 지정하거나, 본문에 [[제목]]을 입력하거나, 일기에 만난 사람을 입력하면 기록 종류 사이의 관계를 여기에 점과 선으로 표시합니다.</Empty> : <>
        <OntoMap nodes={d.nodes} lines={d.lines} />
        <div className="onto-l" role="list">{d.edges.map(e => <button key={e.type + e.from + e.to} role="listitem" className="onto-r dk" aria-label={`${kname(e.from)}에서 ${kname(e.to)}, ${typeName(e)} ${e.n}건, 목록 보기`} onClick={ev => openDrill(edgeDrill(e), ev)}>
          <span className="onto-k">{kname(e.from)}<Ico k="next" />{kname(e.to)}</span><span className="onto-t">{typeName(e)}</span><b>{e.n.toLocaleString('ko-KR')}</b></button>)}</div>
        {d.iso.length ? <p className="cal-leg">관계가 없는 종류: {d.iso.join(', ')}</p> : null}
      </>}
      </>}
    </div>
  </>;
}
function OntoMap({ nodes, lines }: { nodes: ONode[]; lines: OLine[] }) {
  const box = useRef<HTMLDivElement>(null), [w, setW] = useState(0);
  useEffect(() => { const el = box.current; if (!el) return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth); return () => ro.disconnect(); }, []);
  const sig = nodes.map(x => x.id).join() + '|' + lines.map(l => l.a + '-' + l.b).join();
  // 자리는 연결 지도의 자리 잡기(layoutGraph)를 그대로 쓰고, 점과 선이 달라질 때만 다시 잡는다
  const lay = useMemo(() => { const at = new Map(nodes.map((x, i) => [x.id, i])), edges = lines.filter(l => l.a !== l.b).map(l => [at.get(l.a)!, at.get(l.b)!] as [number, number]), deg = nodes.map((x, i) => edges.filter(e => e[0] === i || e[1] === i).length);
    return layoutGraph({ nodes: nodes.map((x, i) => ({ id: x.id, title: x.name, kind: x.id, tag: '', tags: [], deg: deg[i] })), edges }, 300); }, [sig]);
  const W = w || 800, narrow = W < 560, H = narrow ? 480 : 520, max = Math.max(1, ...nodes.map(x => x.n)), rad = (x: ONode) => (narrow ? 6 : 7) + (narrow ? 9 : 13) * Math.sqrt(x.n / max);
  // 지도의 자리를 화면 크기에 맞춘 뒤, 점과 이름표가 겹치지 않게 조금씩 밀어낸다(이름표의 폭은 글자 수로 어림한다)
  const pos = useMemo(() => {
    const n = nodes.length, lw = nodes.map(x => [...x.name].length * (narrow ? 12.5 : 13) + String(x.n).length * 7 + 12), r = nodes.map(rad), px = narrow ? 40 : 70, py = 56;
    const sx = (W - px * 2) / Math.max(1, lay.maxX - lay.minX), sy = (H - py * 2) / Math.max(1, lay.maxY - lay.minY);
    const x = nodes.map((_, i) => n < 2 ? W / 2 : px + (lay.x[i] - lay.minX) * sx), y = nodes.map((_, i) => n < 2 ? H / 2 : py + (lay.y[i] - lay.minY) * sy);
    for (let it = 0; it < 160; it++) {
      let moved = false;
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const dx = x[j] - x[i], dy = y[j] - y[i], ox = (lw[i] + lw[j]) / 2 + 6 - Math.abs(dx), oy = r[i] + r[j] + 24 - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue; moved = true;
        if (ox < oy * 1.6) { const s = (dx >= 0 ? 1 : -1) * Math.min(ox, 12) / 2; x[i] -= s; x[j] += s; } else { const s = (dy >= 0 ? 1 : -1) * Math.min(oy, 12) / 2; y[i] -= s; y[j] += s; }
      }
      for (let i = 0; i < n; i++) { x[i] = Math.max(lw[i] / 2 + 4, Math.min(W - lw[i] / 2 - 4, x[i])); y[i] = Math.max(r[i] + 34, Math.min(H - r[i] - 24, y[i])); }
      if (!moved) break;
    }
    return { x, y, cx: x.reduce((s, v) => s + v, 0) / Math.max(1, n), cy: y.reduce((s, v) => s + v, 0) / Math.max(1, n) };
  }, [lay, W, H, narrow, max]);
  const at = new Map(nodes.map((x, i) => [x.id, i])), P = (id: string): [number, number] => { const i = at.get(id)!; return [pos.x[i], pos.y[i]]; };
  const key = (open: (e: { currentTarget: Element }) => void) => (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(e); } };
  return <div className="onto-map" ref={box}><svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`온톨로지. 종류 ${nodes.length}개, 선 ${lines.length}개`}>
    {lines.map(l => { const [x1, y1] = P(l.a), [x2, y2] = P(l.b), self = l.a === l.b, r = self ? rad(nodes[at.get(l.a)!]) : 0;
      // 같은 종류끼리의 선(메모와 메모의 본문 연결)은 점에서 바깥쪽 위로 도는 고리로 그린다. 아래로 향하면 이름표와 겹치므로 옆으로 돌린다
      let a0 = Math.atan2(y1 - pos.cy, x1 - pos.cx); if (!Number.isFinite(a0) || (x1 === pos.cx && y1 === pos.cy)) a0 = -Math.PI / 2; if (Math.sin(a0) > -0.2) a0 = Math.atan2(-0.35, Math.cos(a0) || 1);
      const pt = (a: number, d: number) => `${x1 + Math.cos(a) * d} ${y1 + Math.sin(a) * d}`;
      // 종류 사이의 선은 곧게 긋지 않고 살짝 휘게 그린다(길이의 7%만큼 옆으로. 숫자는 휜 선의 가운데에 둔다)
      const qx = (x1 + x2) / 2 + (y2 - y1) * .07, qy = (y1 + y2) / 2 - (x2 - x1) * .07, digits = String(l.n.toLocaleString('ko-KR')).length;
      const d = self ? `M${pt(a0 - .5, r)}C${pt(a0 - .75, r + 42)} ${pt(a0 + .75, r + 42)} ${pt(a0 + .5, r)}` : `M${x1} ${y1}Q${qx} ${qy} ${x2} ${y2}`, mx = self ? x1 + Math.cos(a0) * (r + 36) : (x1 + 2 * qx + x2) / 4, my = self ? y1 + Math.sin(a0) * (r + 36) : (y1 + 2 * qy + y2) / 4;
      const name = `${kname(l.a)}${self ? '' : ` ↔ ${kname(l.b)}`} ${l.n}건`, open = (e: { currentTarget: Element }) => lineOpen(l, e);
      return <g key={l.a + l.b} className="oe" role="button" tabIndex={0} aria-label={`${name}, 목록 보기`} onClick={open} onKeyDown={key(open)}>
        <path className="oe-hit" d={d} /><path className="oe-l" d={d} /><rect className="oe-p" x={mx - (7 + digits * 3.6)} y={my - 9} width={14 + digits * 7.2} height={18} rx={9} /><text x={mx} y={my + 4} textAnchor="middle">{l.n.toLocaleString('ko-KR')}</text></g>; })}
    {nodes.map(x => { const [cx, cy] = P(x.id), r = rad(x), open = (e: { currentTarget: Element }) => nodeOpen(x, e), hue = kindHue(S.kinds.get(x.id));
      return <g key={x.id} className={'on-n' + (x.pseudo ? ' ps' : '') + (x.sub ? ' sb' : '')} role="button" tabIndex={0} aria-label={`${x.name} ${x.n}${x.pseudo ? '개 이름' : '건'}, ${x.pseudo ? '사람과 장소 화면 열기' : '목록 보기'}`} onClick={open} onKeyDown={key(open)} style={{ '--th': hue } as any}>
        {x.sub ? <rect x={cx - r} y={cy - r} width={r * 2} height={r * 2} rx={6} /> : <circle cx={cx} cy={cy} r={r} />}<text x={cx} y={cy + r + 15} textAnchor="middle"><tspan className="on-nm">{x.name}</tspan><tspan dx="4">{x.n.toLocaleString('ko-KR')}</tspan></text></g>; })}
  </svg></div>;
}
