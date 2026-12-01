// 기록을 다른 종류로 옮길 때 가져갈 속성을 정한다(빠른 입력이 종류를 잘못 알아봤을 때 쓴다). 화면과 떨어진 계산이라 logic.test.ts로 시험한다.
// 제목, 본문, 사진은 그대로 두고, 속성은 열쇠나 이름이 같고 유형도 같은 것만 가져간다. 가져가지 못한 속성의 이름을 함께 돌려줘 화면이 알려 줄 수 있게 한다.
import type { Kind, Prop, Rec } from './model';

const empty = (v: unknown) => v == null || v === '' || v === false || (Array.isArray(v) && !v.length);
const blank = (p: Prop) => p.type === 'tags' ? [] : p.type === 'check' ? false : null;
// 선택 속성: 옮겨 갈 종류의 선택지에 같은 값이 있으면 그대로, 상태처럼 순서가 있는 속성은 처음과 마지막과 그 사이로 자리를 맞춘다
function pickOption(v: string, from: Prop, to: Prop): string | null {
  const opts = to.options || [];
  if (to.from || opts.includes(v)) return v;
  if (to.key !== 'status' || from.key !== 'status' || !opts.length) return null;
  const src = from.options || [], i = src.indexOf(v);
  if (i < 0) return null;
  return i === 0 ? opts[0] : i === src.length - 1 ? opts[opts.length - 1] : opts[Math.min(opts.length - 1, Math.max(1, Math.round(i / (src.length - 1) * (opts.length - 1))))];
}
export function moveProps(rec: Rec, from: Kind | undefined, to: Kind): { props: Record<string, any>; kept: string[]; lost: string[] } {
  const props: Record<string, any> = {}, kept: string[] = [], used = new Set<string>(), src = from?.props || [];
  for (const tp of to.props) {
    props[tp.key] = blank(tp);
    const sp = src.find(p => p.key === tp.key && p.type === tp.type && !used.has(p.key)) || src.find(p => p.name === tp.name && p.type === tp.type && !used.has(p.key));
    if (!sp) continue;
    const v = rec.props[sp.key]; if (empty(v)) { used.add(sp.key); continue; }
    const nv = tp.type === 'select' ? pickOption(String(v), sp, tp) : tp.type === 'tags' ? [...v] : v;
    if (nv == null) continue;
    props[tp.key] = nv; used.add(sp.key); kept.push(tp.name);
  }
  // 글에서 자동으로 붙은 태그의 표시는 태그를 가져갈 때만 함께 가져간다
  if (to.props.some(p => p.type === 'tags')) for (const k of ['auto', 'noAuto']) if (Array.isArray(rec.props[k]) && rec.props[k].length) props[k] = [...rec.props[k]];
  // 다시 보기의 상태(숨은 값 revisit)는 종류와 상관없이 따라간다
  if (rec.props.revisit && typeof rec.props.revisit === 'object') props.revisit = rec.props.revisit;
  // 기록 안의 표(숨은 값 tables)도 따라간다. 줄은 부모의 id를 가리키므로 종류가 바뀌어도 그대로 이어진다(rectable.ts)
  if (Array.isArray(rec.props.tables) && rec.props.tables.length) props.tables = [...rec.props.tables];
  const lost = src.filter(p => !used.has(p.key) && !empty(rec.props[p.key])).map(p => p.name);
  return { props, kept, lost };
}
