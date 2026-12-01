// PARA(티아고 포르테): 지식 기록을 프로젝트, 영역, 자료, 보관 네 칸으로 나눠 본다.
// 기록에는 선택 속성 para(네 칸 중 하나, 비어 있으면 정하지 않음)와 paraIn(속한 곳: 프로젝트 이름, 영역 이름, 자료 주제)을 둔다.
// paraIn은 from이 붙은 선택 속성이라 업무 공간의 프로젝트 제목이 선택지로 채워지고(값은 제목), 업무 공간이 없는 사람은 이름을 직접 입력한다.
// 기록을 한꺼번에 고쳐 구분을 채우지 않는다. 비어 있으면 정하지 않은 기록으로 보고, 짐작한 제안(paraGuess)은 보여 주기만 한다.
// 화면과 떨어진 계산이라 logic.test.ts로 시험한다. 화면은 ParaViews.tsx가 그린다.
import { isDone, josa, Kind, linkTitles, PARA, Rec } from './model';

export { PARA, PARA_PROPS } from './model';
export const ARCHIVE = '보관';
// PARA를 정할 수 있는 종류: 메모, 스크랩, 자료실, 책(지식을 담는 종류)
export const PARA_KINDS = ['note', 'clip', 'artifact', 'book'];
export const PARA_NOTE: Record<string, string> = { 프로젝트: '기한과 목표가 있는 일', 영역: '기한 없이 계속 챙기는 일', 자료: '관심 있는 주제의 참고 자료', 보관: '끝났거나 지금은 쓰지 않는 기록' };
export const NO_PLACE = '이름 없음';

export const paraOf = (r: Rec): string | null => PARA.includes(r.props.para) ? r.props.para : null;
export const placeOf = (r: Rec): string => typeof r.props.paraIn === 'string' ? r.props.paraIn.trim() : '';
export const isArchived = (r: Rec): boolean => r.props.para === ARCHIVE;
export const hasPara = (k: Kind | undefined): boolean => !!k?.props.some(p => p.key === 'para');
// 업무 프로젝트가 끝났는지: 단계가 완료나 종료, 또는 마지막 선택지
export const projectEnded = (p: Rec, projKind?: Kind): boolean => p.props.status === '완료' || p.props.status === '종료' || isDone(projKind, p);

/* ---------- PARA 화면: 네 칸과 칸마다의 묶음 ---------- */
export interface ParaProj { id: string; status: string; ended: boolean }
export interface ParaGroup { name: string; recs: Rec[]; proj?: ParaProj }
export interface ParaCol { para: string; recs: Rec[]; groups: ParaGroup[] }
export interface ParaBoard { cols: ParaCol[]; none: Rec[]; total: number; ended: ParaGroup[] }
// recs: 모든 기록(지운 것과 PARA를 정할 수 없는 종류는 여기서 뺀다). projects: 업무 공간의 프로젝트 기록
export function paraBoard(recs: Rec[], projects: Rec[] = [], projKind?: Kind, kinds: string[] = PARA_KINDS): ParaBoard {
  const pj = new Map<string, ParaProj>();
  for (const p of projects) if (!p.deleted && p.title && !pj.has(p.title)) pj.set(p.title, { id: p.id, status: String(p.props.status || ''), ended: projectEnded(p, projKind) });
  const by = new Map<string, Map<string, Rec[]>>(PARA.map(x => [x, new Map()])), none: Rec[] = []; let total = 0;
  for (const r of recs) {
    if (r.deleted || !kinds.includes(r.kind)) continue; total++;
    const c = paraOf(r); if (!c) { none.push(r); continue; }
    const m = by.get(c)!, name = placeOf(r) || NO_PLACE; let a = m.get(name); if (!a) m.set(name, a = []); a.push(r);
  }
  const newest = (a: Rec, b: Rec) => String(b.props.date || '').localeCompare(String(a.props.date || '')) || b.createdAt - a.createdAt;
  const cols = PARA.map(para => {
    const groups = [...by.get(para)!].map(([name, rs]): ParaGroup => ({ name, recs: rs.sort(newest), ...(para === '프로젝트' && pj.has(name) ? { proj: pj.get(name)! } : {}) }))
      .sort((a, b) => Number(a.name === NO_PLACE) - Number(b.name === NO_PLACE) || Number(!!a.proj?.ended) - Number(!!b.proj?.ended) || b.recs.length - a.recs.length || a.name.localeCompare(b.name, 'ko'));
    return { para, recs: groups.flatMap(g => g.recs), groups };
  });
  return { cols, none: none.sort(newest), total, ended: cols[0].groups.filter(g => g.proj?.ended) };
}

/* ---------- 짐작한 제안: 기기 안의 규칙으로만 한다(클로드를 부르지 않는다) ---------- */
export interface ParaGuess { para: string; name: string; why: string }
export interface GuessCtx { projects: Map<string, boolean>; names: Map<string, string>; learned: Map<string, { para: string; name: string; n: number }> }
// 제안의 재료: 업무 프로젝트(제목과 끝났는지), 이미 정한 기록에 쓰인 이름(어느 칸의 것인지), 태그마다 가장 많이 정해진 칸과 이름
export function guessCtx(recs: Rec[], projects: Rec[] = [], projKind?: Kind): GuessCtx {
  const pm = new Map<string, boolean>(); for (const p of projects) if (!p.deleted && p.title && !pm.has(p.title)) pm.set(p.title, projectEnded(p, projKind));
  const names = new Map<string, string>(), cnt = new Map<string, Map<string, number>>();
  for (const r of recs) {
    const c = paraOf(r); if (r.deleted || !c || c === ARCHIVE) continue;
    const n = placeOf(r); if (n && !names.has(n)) names.set(n, c);
    if (!n) continue;
    for (const t of (Array.isArray(r.props.tags) ? r.props.tags : []) as string[]) { let m = cnt.get(t); if (!m) cnt.set(t, m = new Map()); const k = c + '\n' + n; m.set(k, (m.get(k) || 0) + 1); }
  }
  // 태그 하나에 가장 많이 정해진 칸과 이름. 두 건 이상이고 다른 것보다 많을 때만 쓴다
  const learned = new Map<string, { para: string; name: string; n: number }>();
  for (const [t, m] of cnt) { const s = [...m].sort((a, b) => b[1] - a[1]); if (s[0][1] >= 2 && (s.length < 2 || s[0][1] > s[1][1])) { const [para, name] = s[0][0].split('\n'); learned.set(t, { para, name, n: s[0][1] }); } }
  return { projects: pm, names, learned };
}
const SOURCE_LIKE = ['clip', 'artifact', 'book'];
// 이미 정한 기록에는 제안하지 않는다. 차례: 본문의 [[프로젝트]] 연결, 태그가 프로젝트나 이미 쓰는 이름과 같음, 글에 프로젝트 이름이 나옴, 태그로 배운 칸, 읽을거리 종류는 자료
export function paraGuess(r: Rec, ctx: GuessCtx): ParaGuess | null {
  if (paraOf(r)) return null;
  const proj = (name: string, why: string): ParaGuess => ctx.projects.get(name) ? { para: ARCHIVE, name, why: `${why}, 끝난 프로젝트` } : { para: '프로젝트', name, why };
  for (const t of linkTitles(r.body || '')) if (ctx.projects.has(t)) return proj(t, `[[${t}]] 연결`);
  const tags = ((Array.isArray(r.props.tags) ? r.props.tags : []) as string[]).filter(t => t !== '클로드');
  for (const t of tags) if (ctx.projects.has(t)) return proj(t, `태그 ${t}`);
  for (const t of tags) { const c = ctx.names.get(t); if (c) return c === '프로젝트' ? proj(t, `태그 ${t}`) : { para: c, name: t, why: `태그 ${t}` }; }
  const text = (r.title + '\n' + (r.body || '')).slice(0, 4000);
  for (const name of ctx.projects.keys()) if ([...name].length >= 3 && text.includes(name)) return proj(name, `글에 ${name}`);
  let best: { para: string; name: string; n: number; t: string } | null = null;
  for (const t of tags) { const l = ctx.learned.get(t); if (l && (!best || l.n > best.n)) best = { ...l, t }; }
  if (best) { const why = `태그 ${josa(best.t, '이')} 붙은 기록 ${best.n}건과 같은 구분`; return best.para === '프로젝트' ? proj(best.name, why) : { para: best.para, name: best.name, why }; }
  const isLit = SOURCE_LIKE.includes(r.kind) || (r.kind === 'note' && r.props.stage === '문헌');
  if (isLit) { const name = (r.kind === 'artifact' && typeof r.props.series === 'string' && r.props.series) || tags[0] || ''; return { para: '자료', name, why: '읽을거리' }; }
  return null;
}
export const guessText = (g: ParaGuess): string => g.name ? `${g.para}, ${g.name}` : g.para;

/* ---------- 속한 곳의 후보 ---------- */
// 고른 칸에서 쓸 이름들: 프로젝트면 진행 중인 업무 프로젝트가 먼저, 그다음 이미 쓴 이름(많이 쓴 순). 프로젝트 칸에서는 끝난 업무 프로젝트의 이름을 뺀다
export function placeChoices(para: string, recs: Rec[], projects: Rec[] = [], projKind?: Kind, max = 8): string[] {
  const c = new Map<string, number>(), ended = new Set(para === '프로젝트' ? projects.filter(p => !p.deleted && projectEnded(p, projKind)).map(p => p.title) : []);
  for (const r of recs) { if (r.deleted || paraOf(r) !== para) continue; const n = placeOf(r); if (n && !ended.has(n)) c.set(n, (c.get(n) || 0) + 1); }
  const used = [...c].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).map(x => x[0]);
  const live = para === '프로젝트' ? projects.filter(p => !p.deleted && p.title && !projectEnded(p, projKind)).map(p => p.title) : [];
  return [...new Set([...live, ...used])].slice(0, max);
}
// paraIn 선택지(표의 칸과 필터가 쓴다): 업무 프로젝트 제목과 이미 쓴 이름
export function placeOptions(recs: Rec[], projectTitles: string[]): string[] {
  const s = new Set(projectTitles.filter(Boolean)); for (const r of recs) { const n = placeOf(r); if (n && !r.deleted) s.add(n); } return [...s];
}
