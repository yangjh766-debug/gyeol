// 태그로 기록을 가로질러 모아 보는 화면. 종류가 달라도 같은 태그면 한자리에 모인다. 보관(PARA)한 기록은 넣지 않는다.
import { useMemo, useState } from 'react';
import { KIND_PROP, Rec } from './model';
import { allRecs, useV } from './store';
import { Empty, openDrill, setUI } from './ui';
import { ListView } from './views';
import { IndexButton, LinkMap } from './ZettelViews';
import { isArchived } from './para';

let picked: string | null = null, asMap = false; // 고른 태그와 보는 방법(목록, 연결 지도)은 다른 화면에 다녀와도 그대로 둔다(앱을 닫기 전까지)
export function Tags() {
  const v = useV(), [sel, setSel0] = useState<string | null>(picked), setSel = (t: string | null) => { picked = t; setSel0(t); }, [map0, setMap0] = useState(asMap), setMap = (m: boolean) => { asMap = m; setMap0(m); };
  const { tags, map } = useMemo(() => {
    const map = new Map<string, Rec[]>();
    for (const r of allRecs()) if (r.kind !== 'stress' && !isArchived(r)) for (const t of (r.props.tags || []) as string[]) { if (!map.has(t)) map.set(t, []); map.get(t)!.push(r); }
    return { map, tags: [...map].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'ko')) };
  }, [v]);
  const list = sel ? map.get(sel) || [] : [];
  // 고른 태그와 같은 기록에 함께 붙은 태그
  const near = useMemo(() => { const c = new Map<string, number>(); for (const r of list) for (const t of (r.props.tags || []) as string[]) if (t !== sel) c.set(t, (c.get(t) || 0) + 1); return [...c].sort((a, b) => b[1] - a[1]).slice(0, 12); }, [list, sel]);
  return <>
    <div className="head"><div><h1>태그</h1><div className="sub">{tags.length}개{sel ? `, ${sel} ${list.length}건` : ''}</div></div></div>
    <div className="body">
      {!tags.length ? <Empty title="아직 태그가 없습니다" action="빠른 입력" icon="plus" onAction={() => setUI({ cap: true })}>기록을 열어 태그 칸에 적으면 종류가 달라도 같은 태그가 붙은 기록을 여기에 모아 볼 수 있습니다. 일기와 메모는 글을 쓰면 태그가 자동으로 추가됩니다.</Empty> : <>
        <div className="chips">{tags.map(([t, rs]) => <span key={t} className="chipg" {...(sel === t ? { 'data-on': '' } : {})}><button className="chip" aria-pressed={sel === t} onClick={() => setSel(sel === t ? null : t)}>{t}</button>
          <button className="cnb" aria-label={`${t} 태그 ${rs.length}건, 목록 보기`} onClick={e => openDrill({ title: `${t} 태그`, ids: rs.map(r => r.id), group: 'kind' }, e)}>{rs.length}</button></span>)}</div>
        {sel ? <><div className="bar">{near.length ? <>함께 쓰인 태그{near.map(([t, n]) => <button key={t} className="fchip" onClick={() => setSel(t)}>{t} {n}</button>)}</> : null}<button className="tool" onClick={() => setMap(!map0)}>{map0 ? '목록으로 보기' : '연결 지도로 보기'}</button><IndexButton tag={sel} /></div>
          {map0 ? <LinkMap recs={list} seeds /> : <ListView recs={[...list].sort((a, b) => String(b.props.date || '').localeCompare(String(a.props.date || '')))} groupBy={KIND_PROP} />}</>
          : <p className="cal-leg">태그를 누르면 해당 태그가 붙은 기록을 종류별로 볼 수 있습니다. 숫자를 누르면 바로 목록이 열립니다. 영화, 책, 일기, 메모가 같은 주제로 연결된 것을 볼 수 있습니다.</p>}</>}
    </div>
  </>;
}
