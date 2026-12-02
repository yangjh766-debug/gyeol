// 직접 만든 입력 도구: 선택 상자와 날짜 고르기. 브라우저 기본 모양 대신 떠 있는 유리 창으로 연다.
// 지키는 것: 화살표와 Enter와 Esc로 조작, 창 밖을 누르면 닫힘, 한글 조합 중의 키는 건드리지 않음, 좁은 화면에서는 아래에서 올라오는 창.
import { ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parseD, relIds, today, wday, ymd } from './model';
import { addRec, recsOf, S, showToast } from './store';
import { withTemplate } from './schema';
import { Ico, isComposing } from './ui';
import { isSunCol, prefsOf, weekLabels, weekLead } from './prefs';

const narrow = () => matchMedia('(max-width: 620px)').matches;

/* ---------- 떠 있는 창 ---------- */
// 누른 자리 옆에 뜨고, 좁은 화면에서는 아래에서 올라온다. 선택 상자, 날짜 고르기, 종류 화면의 필터, 방법 이름의 설명이 함께 쓴다
export function Pop({ anchor, onClose, cls, children, title }: { anchor: HTMLElement; onClose: (refocus?: boolean) => void; cls: string; children: ReactNode; title: string }) {
  const ref = useRef<HTMLDivElement>(null), [pos, setPos] = useState<{ left: number; top: number; minWidth: number; up: boolean } | null>(null), sheet = narrow();
  useLayoutEffect(() => {
    if (sheet) return;
    const place = () => {
      const el = ref.current; if (!el) return;
      const a = anchor.getBoundingClientRect(), w = el.offsetWidth, h = el.offsetHeight, vw = innerWidth, vh = innerHeight, m = 8;
      const below = vh - a.bottom - m, up = below < h + 6 && a.top - m > below;
      setPos({ left: Math.max(m, Math.min(a.left, vw - w - m)), top: up ? Math.max(m, a.top - h - 6) : Math.max(m, Math.min(a.bottom + 6, vh - h - m)), minWidth: a.width, up });
    };
    place(); addEventListener('resize', place); addEventListener('scroll', place, true);
    return () => { removeEventListener('resize', place); removeEventListener('scroll', place, true); };
  }, [anchor, sheet]);
  return createPortal(<>
    {/* 창 밖을 누르면 닫는다. 바닥을 한 겹 깔아 그 누름이 아래 화면(기록 창의 바깥 같은 곳)까지 가지 않게 한다 */}
    <div className={'pop-bd' + (sheet ? ' dim' : '')} onClick={() => onClose(false)} />
    <div ref={ref} className={`pop glass ${cls}${sheet ? ' as-sheet' : ''}`} data-up={pos?.up ? '' : undefined} style={sheet ? undefined : pos ? { left: pos.left, top: pos.top, minWidth: pos.minWidth } : { left: 0, top: 0, opacity: 0, pointerEvents: 'none' } /* 자리를 잡기 전에도 초점은 받을 수 있게 숨기지 않고 투명하게 둔다 */}>
      {sheet ? <div className="pop-t">{title}</div> : null}{children}</div>
  </>, document.body);
}

/* ---------- 방법 이름 ---------- */
// 화면이 따르는 잘 알려진 방법의 이름을 제목 옆에 작게 적는다. 누르면 한두 문장 설명이 뜬다(좁은 화면에서는 아래에서 올라온다)
export const METHODS = {
  eisenhower: ['아이젠하워 매트릭스', '중요도와 긴급도를 기준으로 네 칸을 나눠 바로 할 일, 일정을 잡을 일, 맡길 일, 버릴 일을 구분하는 방법입니다.'],
  mit: ['MIT, 가장 중요한 일', '하루를 시작할 때 꼭 끝낼 일을 세 개까지만 정하고 그것부터 하는 방법입니다.'],
  timebox: ['타임박싱', '할 일마다 시작 시간과 종료 시간을 미리 정해 일정표에 그 시간을 잡아 두는 방법입니다.'],
  zettel: ['제텔카스텐', '메모 하나에 생각 하나를 적고 메모끼리 연결해 생각을 키우는 방법입니다.'],
  para: ['PARA', '기록을 프로젝트, 영역, 자료, 보관 네 가지로 나눠 지금 쓰는 것과 보관할 것을 구분하는 방법입니다.'],
  spaced: ['간격 반복', '다시 떠올리는 간격을 점점 늘려 오래 기억하는 방법입니다.'],
  gtdIn: ['GTD의 수집함', '떠오른 생각을 판단하지 않고 한곳에 먼저 적어 두고 나중에 한 번에 분류하는 방법입니다.'],
  gtdWait: ['GTD의 대기 목록', '남에게 요청하고 기다리는 일을 따로 적어 두고 주기적으로 확인하는 방법입니다.'],
  onto: ['온톨로지', '기록 종류와 종류 사이의 관계를 한눈에 볼 수 있습니다.'],
  bi: ['BI의 드릴다운과 가정 분석', '비즈니스 인텔리전스(BI)에서 쓰는 방식입니다. 요약된 숫자를 누르면 해당 숫자의 상세 기록을 확인할 수 있고(드릴다운), 조건을 바꿨을 때의 결과를 미리 계산할 수 있습니다(가정 분석).'],
} as const;
// title: 화면 제목이 곧 방법 이름일 때(PARA) 제목 자체를 누르는 자리로 쓴다(같은 이름을 두 번 적지 않게)
export function Method({ k, title }: { k: keyof typeof METHODS; title?: boolean }) {
  const [name, note] = METHODS[k], [open, setOpen] = useState(false), btn = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  useEffect(() => { if (open) box.current?.focus({ preventScroll: true }); }, [open]);
  return <>
    <button ref={btn} type="button" className={'mth' + (title ? ' mtt' : '')} aria-haspopup="dialog" aria-expanded={open} aria-label={`${name}, 설명 보기`} onClick={() => open ? close() : setOpen(true)}>{name}</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={close} cls="mth-p" title={name}>
      <div ref={box} className="mth-b" role="dialog" aria-label={name} tabIndex={-1} onKeyDown={e => { if (e.key === 'Escape' && !isComposing(e)) { e.preventDefault(); e.stopPropagation(); close(); } }}><b>{name}</b><p>{note}</p></div></Pop> : null}
  </>;
}

/* ---------- 선택 상자 ---------- */
// 낱말 첫 글자의 첫소리(초성). 선택지를 자음 하나로 찾을 때 쓴다
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const cho = (s: string) => { const c = s.charCodeAt(0) - 0xac00; return c >= 0 && c < 11172 ? CHO[Math.floor(c / 588)] : s[0]; };
export type Opt = string | [string, string];
// cls: tool(필터 줄의 알약), field(입력 묶음 안의 칸), pin(기록 창의 속성), sel(표의 상태 알약)
// none: 값을 비우는 선택지의 이름(목록 맨 위에 넣는다). hint: 값이 없을 때 버튼에 보일 말(목록에는 넣지 않는다. 고르면 바로 일이 벌어지는 메뉴에 쓴다)
export function Select({ value, options, onChange, label, cls = 'field', none, hint, prefix, tone }: { value: string | null | undefined; options: Opt[]; onChange: (v: string | null) => void; label: string; cls?: string; none?: string; hint?: string; prefix?: string; tone?: string }) {
  const [open, setOpen] = useState(false), [act, setAct] = useState(0), btn = useRef<HTMLButtonElement>(null), list = useRef<HTMLDivElement>(null), typed = useRef({ s: '', t: 0 });
  const v = value ?? '', base = options.map(o => typeof o === 'string' ? [o, o] as [string, string] : o);
  // 지금 값이 선택지에 없으면(옛 값) 목록 맨 위에 그대로 보여 준다
  const opts: [string, string][] = [...(none != null ? [['', none] as [string, string]] : []), ...(v && !base.some(o => o[0] === v) ? [[v, v] as [string, string]] : []), ...base];
  const cur = opts.find(o => o[0] === v), shown = cur ? cur[1] : hint || '';
  const show = () => { setAct(Math.max(0, opts.findIndex(o => o[0] === v))); setOpen(true); };
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  const pick = (i: number) => { const o = opts[i]; close(); if (o && o[0] !== v) onChange(o[0] || null); };
  useEffect(() => { if (open) list.current?.focus(); }, [open]);
  useEffect(() => { if (open) list.current?.querySelector('.opt.on')?.scrollIntoView({ block: 'nearest' }); }, [open, act]);
  const key = (e: React.KeyboardEvent) => {
    if (isComposing(e)) return;
    const n = opts.length, k = e.key;
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (k === 'ArrowDown') { e.preventDefault(); setAct(a => (a + 1) % n); }
    else if (k === 'ArrowUp') { e.preventDefault(); setAct(a => (a - 1 + n) % n); }
    else if (k === 'Home') { e.preventDefault(); setAct(0); }
    else if (k === 'End') { e.preventDefault(); setAct(n - 1); }
    else if (k === 'Enter' || k === ' ') { e.preventDefault(); pick(act); }
    else if (k === 'Tab') close(false);
    else if (/^[ㄱ-ㅎ]$/.test(k)) { // 한글 자음을 치면 그 첫소리로 시작하는 선택지로 간다. 같은 자음을 또 치면 다음 것으로 넘어간다
      for (let j = 1; j <= n; j++) { const i = (act + j) % n; if (cho(opts[i][1]) === k) { setAct(i); break; } }
    }
    else if (k.length === 1 && !e.metaKey && !e.ctrlKey) { // 글자를 치면 그 글자로 시작하는 선택지로 간다
      const now = Date.now(), T = typed.current; T.s = now - T.t > 700 ? k : T.s + k; T.t = now;
      const i = opts.findIndex(o => o[1].toLowerCase().startsWith(T.s.toLowerCase())); if (i >= 0) setAct(i);
    }
  };
  return <>
    <button ref={btn} type="button" className={`dd ${cls}`} aria-haspopup="listbox" aria-expanded={open} aria-label={hint && !cur ? label : `${label}: ${shown || '비어 있음'}`} {...(tone ? { 'data-s': tone } : {})} {...(!v && (cls === 'sel' || cls === 'pin') || !shown ? { 'data-empty': '' } : {})}
      onClick={() => open ? close() : show()} onKeyDown={e => { if (!open && !isComposing(e) && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) { e.preventDefault(); show(); } }}>
      {prefix ? <span className="dd-p">{prefix}</span> : null}<span className="dd-v">{cls === 'sel' ? (v ? shown : '') : shown || '비어 있음'}</span><Ico k="down" cls="i dd-c" /></button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={close} cls="menu" title={label}>
      <div ref={list} className="opts" role="listbox" tabIndex={-1} aria-label={label} aria-activedescendant={`opt-${act}`} onKeyDown={key}>
        {opts.map((o, i) => <div key={o[0]} id={`opt-${i}`} role="option" aria-selected={o[0] === v} className={'opt' + (i === act ? ' on' : '') + (o[0] === '' ? ' none' : '')} onPointerMove={() => { if (act !== i) setAct(i); }} onClick={() => pick(i)}><span>{o[1]}</span>{o[0] === v ? <Ico k="check" /> : null}</div>)}
      </div></Pop> : null}
  </>;
}

/* ---------- 날짜 고르기 ---------- */
const pad = (n: number) => String(n).padStart(2, '0');
export const longDate = (s: string) => { const d = parseD(s); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 (${wday(s)})`; };
const shift = (s: string, days: number) => { const d = parseD(s); d.setDate(d.getDate() + days); return ymd(d); };
const shiftMonth = (s: string, n: number) => { const d = parseD(s), day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + n); d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())); return ymd(d); };
// cls: pin(기록 창의 속성), field(입력 묶음 안의 칸), 그 밖에는 표의 칸이 쓰는 이름을 그대로 넘긴다
export function DateField({ value, onChange, label, cls = 'field', format = longDate, empty = '비어 있음', clear = true }: { value: string | null | undefined; onChange: (v: string | null) => void; label: string; cls?: string; format?: (s: string) => string; empty?: string; clear?: boolean }) {
  const ok = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value), T = today();
  const [open, setOpen] = useState(false), [cur, setCur] = useState(ok ? value! : T), btn = useRef<HTMLButtonElement>(null), grid = useRef<HTMLDivElement>(null);
  const show = () => { setCur(ok ? value! : T); setOpen(true); };
  const close = (refocus = true) => { setOpen(false); if (refocus) btn.current?.focus(); };
  const pick = (d: string | null) => { close(); if (d !== (value ?? null)) onChange(d); };
  useEffect(() => { if (open) (grid.current?.querySelector('[tabindex="0"]') as HTMLElement | null)?.focus(); }, [open, cur]);
  const first = parseD(cur.slice(0, 8) + '01'), y = first.getFullYear(), m = first.getMonth(), days = new Date(y, m + 1, 0).getDate(), ws = prefsOf(S.settings).weekStart, lead = weekLead(first.getDay(), ws);
  const hol = open ? new Map(S.settings.holidays) : null;
  const key = (e: React.KeyboardEvent) => {
    if (isComposing(e)) return;
    const k = e.key, go = (d: string) => { e.preventDefault(); setCur(d); };
    if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (k === 'ArrowLeft') go(shift(cur, -1)); else if (k === 'ArrowRight') go(shift(cur, 1));
    else if (k === 'ArrowUp') go(shift(cur, -7)); else if (k === 'ArrowDown') go(shift(cur, 7));
    else if (k === 'PageUp') go(shiftMonth(cur, e.shiftKey ? -12 : -1)); else if (k === 'PageDown') go(shiftMonth(cur, e.shiftKey ? 12 : 1)); // Shift와 함께 누르면 한 해씩
    else if (k === 'Home') go(shift(cur, -weekLead(parseD(cur).getDay(), ws))); else if (k === 'End') go(shift(cur, 6 - weekLead(parseD(cur).getDay(), ws)));
  };
  return <>
    <button ref={btn} type="button" className={`dd date ${cls}`} aria-haspopup="dialog" aria-expanded={open} aria-label={`${label}: ${ok ? longDate(value!) : '비어 있음'}`} {...(ok ? {} : { 'data-empty': '' })}
      onClick={() => open ? close() : show()} onKeyDown={e => { if (!open && !isComposing(e) && e.key === 'ArrowDown') { e.preventDefault(); show(); } }}>
      <span className="dd-v">{ok ? format(value!) : value ? String(value) : empty}</span>{cls === 'pin' || cls === 'field' ? <Ico k="cal" cls="i dd-c" /> : null}</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={close} cls="dp" title={label}>
      <div role="dialog" aria-label={`${label} 고르기`} onKeyDown={key}>
        <div className="dp-h"><b><span>{m + 1}월</span><small>{y}</small></b>
          <button type="button" className="dp-n" aria-label="이전 달" onClick={() => setCur(shiftMonth(cur, -1))}><Ico k="left" /></button><button type="button" className="dp-n" aria-label="다음 달" onClick={() => setCur(shiftMonth(cur, 1))}><Ico k="right" /></button></div>
        <div className="dp-g" ref={grid} role="group" aria-label={`${y}년 ${m + 1}월`}>{weekLabels(ws).map((w, i) => <span key={w} className={'dp-w' + (isSunCol(i, ws) ? ' red' : isSunCol((i + 1) % 7, ws) ? ' sat' : '')} aria-hidden="true">{w}</span>)}
          {Array.from({ length: lead }, (_, i) => <span key={'e' + i} />)}
          {Array.from({ length: days }, (_, i) => { const d = `${y}-${pad(m + 1)}-${pad(i + 1)}`, h = hol?.get(d);
            return <button key={d} type="button" className={'dp-d' + (isSunCol((lead + i) % 7, ws) || h ? ' red' : isSunCol((lead + i + 1) % 7, ws) ? ' sat' : '') + (d === T ? ' now' : '')} tabIndex={d === cur ? 0 : -1} aria-pressed={d === value} aria-label={`${m + 1}월 ${i + 1}일 ${wday(d)}요일${h ? ', ' + h : ''}${d === T ? ', 오늘' : ''}`} {...(d === T ? { 'aria-current': 'date' as const } : {})} onClick={() => pick(d)}>{i + 1}</button>; })}</div>
        <div className="dp-f"><button type="button" className="btn sm" onClick={() => pick(T)}>오늘</button>{clear && ok ? <button type="button" className="btn sm q" onClick={() => pick(null)}>지우기</button> : null}</div>
      </div></Pop> : null}
  </>;
}

/* ---------- 관계 고르기 ---------- */
// 가리킬 종류의 기록을 제목으로 찾아 고른다. 하나만 가리키는 관계는 고르면 닫히고, 여럿을 가리키는 관계는 눌러서 넣고 뺀다.
// 찾는 제목이 없으면 그 자리에서 그 종류의 새 기록을 만들어 넣는다(템플릿이 있으면 입힌다). 값은 기록 id의 배열이다
// fixed: 버튼에 늘 보일 말(기록 창은 고른 기록을 알약으로 따로 보여 주므로 버튼에는 추가만 적는다)
export function RelField({ value, to, many, onChange, label, cls = 'pin', empty = '비어 있음', fixed }: { value: unknown; to: string; many?: boolean; onChange: (ids: string[]) => void; label: string; cls?: string; empty?: string; fixed?: string }) {
  const [open, setOpen] = useState(false), [q, setQ] = useState(''), [act, setAct] = useState(0), btn = useRef<HTMLButtonElement>(null), inp = useRef<HTMLInputElement>(null), list = useRef<HTMLDivElement>(null);
  const ids = relIds(value), titleOf = (id: string) => { const r = S.recs.get(id); return r && !r.deleted ? r.title || '제목 없음' : null; }, shown = ids.map(titleOf).filter(Boolean).join(', '), target = S.kinds.get(to);
  const t = q.trim().toLowerCase();
  const found = open ? recsOf(to).filter(r => !t || r.title.toLowerCase().includes(t)).sort((a, b) => Number(ids.includes(b.id)) - Number(ids.includes(a.id)) || b.updatedAt - a.updatedAt).slice(0, 40) : [];
  const canMake = !!q.trim() && !recsOf(to).some(r => r.title.trim() === q.trim());
  const n = found.length + (canMake ? 1 : 0);
  const close = (refocus = true) => { setOpen(false); setQ(''); if (refocus) btn.current?.focus(); };
  const toggle = (id: string) => { if (!many) { close(); if (ids[0] !== id) onChange([id]); return; } onChange(ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]); };
  const make = () => { const k = S.kinds.get(to); if (!k) return; const r = addRec(to, withTemplate(k, { title: q.trim(), props: {} }), { undo: false }); showToast(`${k.name}에 ${q.trim()} 기록을 추가했습니다`); if (inp.current) inp.current.value = ''; setQ(''); toggle(r.id); };
  const pick = (i: number) => { if (i < found.length) toggle(found[i].id); else if (canMake) make(); };
  useEffect(() => { if (open) inp.current?.focus(); }, [open]);
  useEffect(() => { list.current?.querySelector('.opt.on')?.scrollIntoView({ block: 'nearest' }); }, [act]);
  const key = (e: React.KeyboardEvent) => {
    if (isComposing(e)) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); setAct(a => n ? (a + 1) % n : 0); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setAct(a => n ? (a - 1 + n) % n : 0); }
    else if (e.key === 'Enter') { e.preventDefault(); pick(act); }
    else if (e.key === 'Tab') close(false);
  };
  return <>
    <button ref={btn} type="button" className={`dd relpk ${cls}`} aria-haspopup="listbox" aria-expanded={open} aria-label={`${label}: ${shown || '비어 있음'}`} {...(shown ? {} : { 'data-empty': '' })} onClick={() => open ? close() : (setAct(0), setOpen(true))}>
      <span className="dd-v">{fixed || shown || empty}</span>{cls === 'pin' ? <Ico k="down" cls="i dd-c" /> : null}</button>
    {open && btn.current ? <Pop anchor={btn.current} onClose={close} cls="menu relp" title={label}>
      <div onKeyDown={key}>
        <input ref={inp} className="relq" type="text" autoComplete="off" aria-label={`${target?.name || ''} 기록 검색`} placeholder={`${target?.name || '기록'} 제목으로 검색`} onInput={e => { setQ(e.currentTarget.value); setAct(0); }} />
        <div ref={list} className="opts" role="listbox" aria-label={label} aria-multiselectable={many || undefined}>
          {found.map((r, i) => <div key={r.id} role="option" aria-selected={ids.includes(r.id)} className={'opt' + (i === act ? ' on' : '')} onPointerMove={() => { if (act !== i) setAct(i); }} onClick={() => pick(i)}><span>{r.title || '제목 없음'}</span>{ids.includes(r.id) ? <Ico k="check" /> : null}</div>)}
          {canMake ? <div role="option" aria-selected={false} className={'opt relnew' + (act === found.length ? ' on' : '')} onPointerMove={() => setAct(found.length)} onClick={make}><Ico k="plus" /><span><b>{q.trim()}</b> 새 기록으로 추가</span></div> : null}
          {!n ? <div className="opt none" aria-disabled="true"><span>{target ? `${target.name} 기록이 없습니다. 제목을 입력하면 새 기록이 추가됩니다` : '연결할 종류를 찾을 수 없습니다'}</span></div> : null}
        </div>
        {many && ids.length ? <div className="relf"><button type="button" className="btn sm q" onClick={() => onChange([])}>모두 해제</button><button type="button" className="btn sm" onClick={() => close()}>완료</button></div> : null}
      </div></Pop> : null}
  </>;
}
