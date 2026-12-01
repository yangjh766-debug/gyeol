// 요리 화면: 재료(유통기한순), 장보기, 오늘 화면의 "오늘 저녁" 카드, 기록 창의 레시피 재료 칸. 계산은 cook.ts에 있고 여기서는 보여 주고 누르는 일만 한다.
import { useRef, useState } from 'react';
import { fmt, josa, Rec, STORES, today, won } from './model';
import { amountOf, shopDup, shopExpense } from './stitch';
import { consumePatch, cookedPatch, dinnerFromRecipe, dinnerReady, endFood, expiry, foodProps, inStock, Ing, ingText, pantryGroups, parseIngredients, PHOTO_HINTS, planConsume, shopAdds, shopOfDinner, shopToFood, splitIngredients, Use } from './cook';
import { prefsOf } from './prefs';
import { recall, remember } from './device';
import { plainText } from './md';
import { addPhoto, addRec, allRecs, batchEdit, delRec, patchRec, recsOf, S, showToast, useV } from './store';
import { uploadBlob, useSync } from './sync';
import { Ck, Empty, go, Ico, isComposing, openRec, SAMPLE, Seg, setUI, Stars, vt } from './ui';
import { DateField, Select } from './inputs';
import { post, said, useBusy } from './Desk';

const OFF_NOTE = '샘플에서는 사용할 수 없습니다. 맥에서 실행한 앱에서 사용할 수 있습니다.';
const qtyText = (r: Rec) => r.props.qty != null && r.props.qty !== '' ? `${r.props.qty}${r.props.unit || ''}` : '';

/* ---------- 재료: 유통기한이 가까운 순서 ---------- */
function FoodCard({ r }: { r: Rec }) {
  const T = today(), e = expiry(r.props.date, T);
  const end = (state: '다 씀' | '버림') => { vt(() => patchRec(r.id, { props: endFood(state, T) }, { undo: true })); showToast(`${r.title}: ${state}`, true); };
  return <div className="ccard fcard" data-t={e.tone}>
    <div className="ctop"><button className="o" onClick={() => openRec(r.id)}><b>{r.title || '이름 없음'}</b><small>{[r.props.cat, r.props.store, qtyText(r)].filter(Boolean).join(', ')}</small></button>
      <span className="exp" data-t={e.tone}>{e.label}{r.props.est && e.tone !== 'none' ? <i>추정</i> : null}</span></div>
    <div className="cmenu"><span className="cnote">{r.props.date ? `${fmt(r.props.date)}까지` : '유통기한을 적어 두면 임박할 때 알려 줍니다'}</span><button className="btn sm" onClick={() => end('다 씀')}>다 씀</button><button className="btn sm q" onClick={() => end('버림')}>버림</button></div>
  </div>;
}
function PhotoAdd() {
  const sync = useSync(), file = useRef<HTMLInputElement>(null), [hint, setHint] = useState(PHOTO_HINTS[0]), [busy, run] = useBusy('food-photo'), off = SAMPLE || sync === 'off';
  const asks = recsOf('ask').filter(a => a.props.auto === 'food-photo').sort((x, y) => y.createdAt - x.createdAt).slice(0, 2);
  const pick = (fs: FileList | null) => { const list = Array.from(fs || []).slice(0, 6); if (file.current) file.current.value = ''; if (!list.length) return;
    run(async () => { const ids: string[] = []; for (const f of list) ids.push(await addPhoto(f)); for (const id of ids) await uploadBlob(id); said(await post('/api/ask', { auto: 'food-photo', photos: ids, hint })); }); };
  return <div className="form col pphoto">
    <p className="note-ex">냉장고나 찬장 안, 사 온 물건, 영수증을 찍어 올리면 클로드가 사진을 보고 재료를 등록합니다. 날짜를 읽지 못한 재료는 분류별 평균 보관일로 유통기한을 추정해 표시하고, 확실하지 않은 것은 등록하지 않고 확인을 요청합니다.</p>
    {off ? <p className="note-ex">{SAMPLE ? OFF_NOTE : '서버가 켜져 있을 때 쓸 수 있습니다.'}</p> : null}
    <div className="btns"><Seg value={hint} label="사진의 종류" options={PHOTO_HINTS.map(h => [h, h] as [string, string])} onChange={setHint} />
      <button className="btn p" disabled={busy || off} onClick={() => file.current?.click()}><Ico k="photo" />{busy ? '클로드가 사진을 확인하는 중' : '사진 선택'}</button>
      <input ref={file} type="file" accept="image/*" multiple hidden onChange={e => pick(e.target.files)} /></div>
    {busy ? <p className="note-ex">사진을 올리고 클로드가 확인하고 있습니다. 사진 한 장에 30초에서 1분쯤 걸립니다. 다른 화면으로 이동해도 계속됩니다.</p> : null}
    {asks.map(a => <button key={a.id} className="askrow" onClick={() => openRec(a.id)}><b>{a.title}</b><span className="st" data-s={a.props.status}>{a.props.status}</span>{a.body ? <small>{plainText(a.body)}</small> : null}</button>)}
  </div>;
}
export function Pantry({ recs }: { recs: Rec[] }) {
  const T = today(), [store, setStore0] = useState(() => { const s = recall('pantry-store', '전체'); return ['전체', ...STORES].includes(s) ? s : '전체'; }), setStore = (s: string) => { remember('pantry-store', s); setStore0(s); }, [panel, setPanel] = useState<'' | 'add' | 'photo'>(''), [st, setSt] = useState(''), [date, setDate] = useState<string | null>(null), nRef = useRef<HTMLInputElement>(null), qRef = useRef<HTMLInputElement>(null);
  const stock = recs.filter(inStock), shown = store === '전체' ? stock : stock.filter(r => r.props.store === store), groups = pantryGroups(shown, T);
  const tone = (ts: string[]) => stock.filter(r => ts.includes(expiry(r.props.date, T).tone)).length, ended = recs.length - stock.length;
  const add = () => {
    const [ing] = parseIngredients(nRef.current!.value), extra = parseIngredients('x ' + (qRef.current?.value || ''))[0]; if (!ing) { nRef.current!.focus(); return; }
    const amount = ing.amount || extra?.amount || '', m = amount.match(/^(\d+(?:\.\d+)?)\s*(.*)$/), props = foodProps(ing.name, { store: st || null, qty: m ? Number(m[1]) : null, unit: m ? m[2] || null : null, date }, T);
    addRec('food', { title: ing.name, props }); showToast(`${josa(ing.name, '을')} 재료에 추가했습니다${props.est ? '. 유통기한은 평균 보관일을 기준으로 계산한 예상 날짜입니다' : ''}`, true);
    nRef.current!.value = ''; if (qRef.current) qRef.current.value = ''; setDate(null); nRef.current!.focus();
  };
  const onKey = (e: React.KeyboardEvent) => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); add(); } };
  return <>
    <div className="pstat"><span><b>{stock.length}</b>있는 재료</span><span data-t={tone(['today', 'soon']) ? 'soon' : undefined}><b>{tone(['today', 'soon'])}</b>3일 이내</span><span data-t={tone(['over']) ? 'over' : undefined}><b>{tone(['over'])}</b>유통기한 지남</span></div>
    <div className="bar pbar"><Seg value={store} label="보관" options={['전체', ...STORES].map(s => [s, s] as [string, string])} onChange={v => setStore(v)} />
      <button className="tool" aria-expanded={panel === 'add'} onClick={() => setPanel(panel === 'add' ? '' : 'add')}><Ico k="plus" />재료 추가</button>
      <button className="tool" aria-expanded={panel === 'photo'} onClick={() => setPanel(panel === 'photo' ? '' : 'photo')}><Ico k="photo" />사진으로 등록</button></div>
    {panel === 'add' ? <div className="form"><input ref={nRef} type="text" autoFocus placeholder="이름, 예: 두부" aria-label="재료 이름" onKeyDown={onKey} /><input ref={qRef} type="text" placeholder="수량, 예: 2모" aria-label="수량" style={{ flex: '0 1 120px' }} onKeyDown={onKey} />
      <Select label="보관" value={st} none="보관 자동" options={STORES} onChange={v => setSt(v || '')} /><DateField label="유통기한" value={date} empty="유통기한(비워 두면 추정)" onChange={setDate} /><button className="btn p" onClick={add}>추가</button></div> : null}
    {panel === 'photo' ? <PhotoAdd /> : null}
    {!stock.length ? (panel ? null : <Empty title="등록된 재료가 없습니다" action="재료 추가" icon="plus" onAction={() => setPanel('add')}>재료를 하나씩 추가하거나 냉장고와 찬장을 사진으로 찍어 한 번에 등록할 수 있습니다. 유통기한이 가까운 순서대로 표시됩니다.</Empty>)
      : !groups.length ? <Empty title={`${store}에 보관한 재료가 없습니다`} action="전체 보기" onAction={() => setStore('전체')} />
      : groups.map(([g, list]) => <div key={g}><div className="gh">{g}<span>{list.length}</span></div><div className="soon">{list.map(r => <FoodCard key={r.id} r={r} />)}</div></div>)}
    <p className="cal-leg">추정 표시는 포장에서 날짜를 읽지 못해 분류별 평균 보관일로 계산한 날짜입니다. 재료를 열어 실제 날짜로 고치면 표시가 사라집니다.{ended ? ` 다 쓰거나 버린 재료 ${ended}개는 표에서 볼 수 있습니다.` : ''}</p>
  </>;
}

/* ---------- 장보기 ---------- */
// 장보기를 마칠 때 쓴 금액을 적으면(비워도 된다) 가계부에 분류 장보기의 지출이 생긴다(stitch.ts). 지출은 숨은 값 buy로 장본 재료와 이어지고,
// 재료 추가, 장보기 삭제, 지출이 실행 취소 한 번으로 함께 돌아간다. 같은 날 같은 금액의 장보기 지출이 이미 있으면 한 번 묻는다
export function ShopList({ recs }: { recs: Rec[] }) {
  const T = today(), input = useRef<HTMLInputElement>(null), paid = useRef<HTMLInputElement>(null), todo = recs.filter(r => !r.props.done).sort((a, b) => a.createdAt - b.createdAt), done = recs.filter(r => r.props.done);
  const [dup, setDup] = useState<{ food: boolean; amount: number; had: Rec } | null>(null), moneyOn = !!S.kinds.get('money');
  const add = () => { const list = parseIngredients(input.current!.value); if (!list.length) return; const adds = shopAdds(list, recs, { src: '', today: T });
    batchEdit(() => { for (const a of adds) addRec('shop', a); }); input.current!.value = ''; showToast(adds.length ? `장보기 목록에 ${adds.length}개를 추가했습니다` : '이미 목록에 있습니다', adds.length > 0); };
  // food: 재료에 추가하는지(아니면 목록에서만 삭제). amount: 지출로 적을 금액(없으면 지출을 만들지 않는다). sure: 중복을 확인했는지
  const finish = (food: boolean, sure = false, skipMoney = false) => {
    const amount = skipMoney || !moneyOn ? null : amountOf(paid.current?.value || ''), had = amount && !sure ? shopDup(recsOf('money'), amount, T) : undefined;
    if (amount && had) { setDup({ food, amount, had }); return; }
    const items = food ? shopToFood(done, T) : [], list = done; let n = 0;
    batchEdit(() => { const ids = items.map(f => addRec('food', f, { undo: false }).id); for (const r of list) delRec(r.id, { undo: false }); if (amount) { addRec('money', shopExpense(amount, list, ids, T), { undo: false }); n = amount; } });
    setDup(null); if (paid.current) paid.current.value = '';
    const spent = n ? ` 가계부에 장보기 지출 ${won(n)}을 기록했습니다.` : '';
    showToast(food ? `재료 ${items.length}개를 추가했습니다.${spent} 유통기한은 추정한 날짜이니 포장에 적힌 날짜로 고쳐 주세요` : `구매한 ${list.length}개를 목록에서 삭제했습니다.${spent}`, true);
  };
  const toFood = () => finish(true), clear = () => finish(false);
  const row = (r: Rec) => <div key={r.id} className={'srow' + (r.props.done ? ' on' : '')}><Ck on={!!r.props.done} later={!r.props.done} label={`${r.title} ${r.props.done ? '구매 취소' : '구매 완료'}`} onToggle={() => vt(() => patchRec(r.id, { props: { done: !r.props.done } }))} />
    <button className="o" onClick={() => openRec(r.id)}><b>{r.title || '이름 없음'}</b><small>{[r.props.qty, r.props.src].filter(Boolean).join(', ')}</small></button>
    <button className="nx" aria-label={`${r.title} 삭제`} onClick={() => { delRec(r.id); showToast(`${josa(r.title, '을')} 삭제했습니다`, true); }}><Ico k="x" /></button></div>;
  return <div className="shop">
    <div className="form"><input ref={input} type="text" placeholder="살 것, 예: 두부 1모, 대파" aria-label="살 것" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); add(); } }} /><button className="btn p" onClick={add}>추가</button></div>
    {!recs.length ? <Empty title="살 물건이 없습니다" action="살 물건 입력" icon="plus" onAction={() => input.current?.focus()}>위 칸에 살 물건을 적어 주세요. 쉼표로 구분하면 여러 개를 한 번에 추가할 수 있고, 오늘 저녁 메뉴를 정하면 사야 할 재료가 자동으로 추가됩니다.</Empty> : null}
    {todo.length ? <><div className="gh">살 것<span>{todo.length}</span></div><div className="slist">{todo.map(row)}</div></> : recs.length ? <p className="cnote">살 것을 모두 샀습니다.</p> : null}
    {done.length ? <><div className="gh">구매한 것<span>{done.length}</span></div><div className="slist">{done.map(row)}</div>
      <div className="sbar"><span>구매한 {done.length}개를 재료에 추가할까요?</span>
        {moneyOn ? <label className="spay"><span>쓴 금액</span><input ref={paid} className="cin" type="text" inputMode="numeric" placeholder="입력하지 않아도 됩니다" aria-label="장보기에 쓴 금액(원)을 입력하면 가계부에 지출로 기록합니다" onKeyDown={e => { if (!isComposing(e) && e.key === 'Enter') { e.preventDefault(); toFood(); } }} /><i>원</i></label> : null}
        {dup ? <div className="sdup" role="alert"><span>오늘 같은 금액의 장보기 지출({dup.had.title || '장보기'} {won(dup.amount)})이 이미 있습니다. 그래도 기록할까요?</span>
          <div className="btns"><button className="btn sm p" onClick={() => finish(dup.food, true)}>기록</button><button className="btn sm" onClick={() => finish(dup.food, true, true)}>지출 없이 진행</button><button className="btn sm q" onClick={() => openRec(dup.had.id)}>기존 지출 보기</button><button className="btn sm q" onClick={() => setDup(null)}>취소</button></div></div>
          : <div className="btns"><button className="btn p" onClick={toFood}>재료에 추가</button><button className="btn" onClick={clear}>추가하지 않고 삭제</button></div>}</div></> : null}
  </div>;
}

/* ---------- 오늘 저녁 ---------- */
// 저장한 레시피를 오늘 저녁으로 정한다. 사야 할 재료는 장보기에 들어간다
function setDinner(recipe: Rec) {
  const T = today(), d = dinnerFromRecipe(recipe, recsOf('food'), { today: T, serves: prefsOf(S.settings).cook.serves });
  if (recsOf('dinner').some(r => r.props.date === T && r.props.state === '완료')) { showToast('오늘 저녁 요리를 이미 마쳤습니다'); return; }
  batchEdit(() => { for (const o of recsOf('dinner').filter(r => r.props.date === T)) { for (const id of shopOfDinner(o, recsOf('shop'))) delRec(id); delRec(o.id); }
    const r = addRec('dinner', d.rec); for (const a of shopAdds(d.buy, recsOf('shop'), { src: `오늘 저녁: ${d.rec.title}`, from: r.id, today: T })) addRec('shop', a); });
  showToast(`오늘 저녁을 ${josa(recipe.title, '으로')} 정했습니다${d.buy.length ? `. 사야 할 재료 ${d.buy.length}개를 장보기에 추가했습니다` : ''}`, true);
}
// 요리 완료: 사용한 재료를 줄이고, 별점을 매기고, 레시피에 해 먹은 날을 쌓는다
function DinnerFinish({ d, onClose }: { d: Rec; onClose: () => void }) {
  const T = today(), ids: Record<string, string> = Object.fromEntries(((d.props.use as { id: string; name: string }[]) || []).map(u => [u.name, u.id]));
  const [uses, setUses] = useState<Use[]>(() => planConsume(parseIngredients(d.props.ing || d.props.have), recsOf('food'), ids)), [rating, setRating] = useState<number | null>(d.props.rating ?? null);
  const recipe = d.props.recipe ? recsOf('recipe').find(r => r.title === d.props.recipe) : undefined, [keep, setKeep] = useState(true);
  const finish = () => {
    batchEdit(() => {
      for (const u of uses) patchRec(u.id, { props: consumePatch(u, T) });
      for (const id of shopOfDinner(d, recsOf('shop'))) delRec(id);
      let title = recipe?.title || null;
      if (recipe) patchRec(recipe.id, { props: cookedPatch(recipe, T, rating) });
      else if (keep) { title = d.title; addRec('recipe', { title: d.title, body: d.body, props: { ing: d.props.ing || null, src: null, min: d.props.min ?? null, serves: d.props.serves ?? null, rating, date: T, cooked: [T], tags: [] } }); }
      patchRec(d.id, { props: { state: '완료', rating, recipe: title } });
    });
    onClose(); showToast(`${d.title}: 요리 완료${uses.length ? `, 재료 ${uses.length}개를 반영했습니다` : ''}`, true);
  };
  return <div className="fin">
    <div className="sec-t">사용한 재료</div>
    {uses.length ? uses.map((u, i) => <div key={u.id} className="trow"><div className="o"><b>{u.name}</b><small>{[u.amount ? `${u.amount} 사용` : '', u.end ? '다 씀' : u.qty != null && u.after != null && u.after !== u.qty ? `${u.qty}${u.unit}에서 ${u.after}${u.unit}` : '수량 그대로'].filter(Boolean).join(', ')}</small></div>
      <Seg value={u.end ? 'end' : 'keep'} label={`${u.name} 남은 양`} options={[['keep', '남음'], ['end', '다 씀']]} onChange={v => setUses(uses.map((x, j) => j === i ? { ...x, end: v === 'end', after: v === 'end' ? 0 : x.after === 0 ? x.qty : x.after } : x))} /></div>)
      : <p className="note-ex">재료 목록에 등록된 재료를 쓰지 않았습니다.</p>}
    <div className="trow"><div className="o"><b>맛 점수</b><small>{rating != null ? `${rating}점` : '별을 눌러 점수를 매깁니다'}</small></div><span className="rate">{[1, 2, 3, 4, 5].map(i => <button key={i} className={rating != null && rating >= i ? 'on' : rating != null && rating >= i - 0.5 ? 'half' : ''} aria-label={`별 ${i}개`} onClick={() => setRating(rating === i ? i - 0.5 : i)}>★</button>)}</span></div>
    {recipe ? <p className="note-ex">{recipe.title} 레시피에 오늘 해 먹은 기록과 점수가 쌓입니다.</p>
      : <div className="trow"><div className="o"><b>레시피로 저장</b><small>재료와 조리 순서를 레시피에 저장해 다음 메뉴를 추천할 때 사용합니다</small></div><button className="sw" aria-pressed={keep} aria-label="레시피로 저장" onClick={() => setKeep(!keep)}><i /></button></div>}
    <div className="btns"><button className="btn p" onClick={finish}>완료</button><button className="btn" onClick={onClose}>취소</button></div>
  </div>;
}
function useDinnerAsk(): [boolean, (again: boolean) => void] {
  const [busy, run] = useBusy('dinner');
  return [busy, again => { run(async () => { const j = await post('/api/dinner', { again }); showToast(j.made ? `오늘 저녁 메뉴를 정했습니다: ${j.title}` : j.note || '오늘 저녁 메뉴가 이미 있습니다'); }); }];
}
// 오늘 저녁 메뉴 하나에 딸린 버튼들. 오늘 화면의 카드와 기록 창이 함께 쓴다
export function DinnerActions({ d, open }: { d: Rec; open?: boolean }) {
  const sync = useSync(), [fin, setFin] = useState(false), [busy, ask] = useDinnerAsk(), off = SAMPLE || sync === 'off';
  const skip = () => { batchEdit(() => { patchRec(d.id, { props: { state: '건너뜀' } }); for (const id of shopOfDinner(d, recsOf('shop'))) delRec(id); }); showToast('오늘 저녁 추천을 건너뛰었습니다', true); };
  if (d.props.state !== '추천') return null;
  return <>{fin ? <DinnerFinish d={d} onClose={() => setFin(false)} /> : <div className="btns"><button className="btn p" onClick={() => setFin(true)}>요리 완료</button>
    <button className="btn" disabled={busy || off} onClick={() => ask(true)}>{busy ? '다른 메뉴를 고르는 중' : '다른 메뉴 추천'}</button><button className="btn" onClick={skip}>오늘은 건너뛰기</button>
    {open ? <button className="btn q" onClick={() => openRec(d.id)}>조리 순서 보기</button> : null}</div>}
    {off && !fin ? <p className="note-ex">{SAMPLE ? '샘플에서는 다른 메뉴를 추천받을 수 없습니다. 맥에서 앱을 실행하면 클로드가 다른 메뉴를 정해 줍니다.' : '서버가 켜져 있을 때 다른 메뉴를 추천받을 수 있습니다.'}</p> : null}</>;
}
// 오늘 저녁 카드의 상태: 지금 챙길 것이 있는지(now)와 접었을 때 보일 한 줄(sum). 재료도 레시피도 없고 추천도 꺼 두었으면 카드를 내지 않는다
const dinnerToday = (): Rec | undefined => { const T = today(); return recsOf('dinner').filter(r => r.props.date === T).sort((a, b) => b.createdAt - a.createdAt)[0]; };
export function dinnerState(): { now: boolean; sum: string } | null {
  const d = dinnerToday();
  if (!d) { const ready = dinnerReady(allRecs()); return !ready && S.settings.auto?.dinner === false ? null : { now: ready, sum: ready ? '아직 정하지 않음' : '재료를 등록하면 추천합니다' }; }
  return { now: d.props.state === '추천', sum: d.props.state === '건너뜀' ? '건너뜀' : d.props.state === '완료' ? `${d.title}, 요리 완료` : d.title };
}
export function DinnerBody() {
  useV();
  const sync = useSync(), d = dinnerToday(), [busy, ask] = useDinnerAsk(), off = SAMPLE || sync === 'off';
  const recipes = recsOf('recipe').filter(r => r.title), pick = recipes.length ? <Select cls="field" label="레시피에서 고르기" value="" hint="레시피에서 고르기" options={recipes.map(r => [r.id, r.title] as [string, string])} onChange={id => { const r = id ? S.recs.get(id) : undefined; if (r) setDinner(r); }} /> : null;
  if (!d) {
    const ready = dinnerReady(allRecs());
    return <><div className="from">{ready ? '아직 오늘 저녁 메뉴가 없습니다. 클로드가 집에 있는 재료와 저장한 레시피, 최근에 먹은 메뉴를 보고 메뉴 하나를 골라 줍니다. 1분쯤 걸립니다.' : '재료나 레시피를 등록하면 아침마다 저녁 메뉴를 추천해 줍니다. 냉장고와 찬장을 사진으로 찍어 재료를 등록해 보세요.'}</div>
      <div className="btns">{ready ? <button className="btn p" disabled={busy || off} onClick={() => ask(false)}>{busy ? '메뉴를 고르는 중' : '저녁 메뉴 추천받기'}</button> : <button className="btn p" onClick={() => go('k/food')}>재료 등록하기</button>}{pick}</div>
      {off && ready ? <p className="note-ex">{SAMPLE ? OFF_NOTE : '서버가 켜져 있을 때 추천을 받을 수 있습니다.'}</p> : null}</>;
  }
  if (d.props.state === '건너뜀') return <><div className="from">오늘 저녁 추천은 건너뛰었습니다. {josa(d.title, '은')} 다음에 다시 추천할 수 있습니다.</div>
    <div className="btns"><button className="btn" disabled={busy || off} onClick={() => ask(true)}>{busy ? '메뉴를 고르는 중' : '다시 추천받기'}</button>{pick}</div></>;
  const buy = parseIngredients(d.props.buy), row = (name: string, v: string | null | undefined) => v ? <div><dt>{name}</dt><dd>{v}</dd></div> : null;
  return <><button className="tx" onClick={() => openRec(d.id)}><b>{d.title}</b></button>
    {d.props.state === '완료' ? <div className="from">{d.props.rating != null ? <>맛 점수 <Stars r={d.props.rating} /> {d.props.rating}점</> : '기록을 열어 맛 점수를 매길 수 있습니다.'}</div> : <>
      {d.props.why ? <div className="from">{d.props.why}</div> : null}
      <dl className="dn-l">{row('집에 있는 재료', d.props.have)}{row('기본 양념', d.props.basic)}
        <div><dt>사야 할 재료</dt><dd>{buy.length ? <>{buy.map(b => <span key={b.name} className="tg sm buy">{b.name}{b.amount ? <i>{b.amount}</i> : null}</span>)}<button className="btn sm q" onClick={() => go('k/shop')}>장보기 열기</button></> : '없습니다. 집에 있는 재료로 만들 수 있습니다.'}</dd></div></dl>
      <div className="from">{[d.props.min ? `${d.props.min}분` : '', d.props.serves ? `${d.props.serves}인분` : '', d.props.recipe ? '저장한 레시피' : '새 메뉴'].filter(Boolean).join(', ')}</div>
      <DinnerActions d={d} open /></>}</>;
}

/* ---------- 기록 창: 레시피의 재료 ---------- */
export function RecipeBox({ rec }: { rec: Rec }) {
  const sync = useSync(), T = today(), ings = parseIngredients(rec.props.ing), s = splitIngredients(ings, recsOf('food')), [edit, setEdit] = useState(false), [busy, run] = useBusy('link:' + rec.id), off = SAMPLE || sync === 'off';
  const cooked: string[] = rec.props.cooked || [], link = typeof rec.props.src === 'string' && /^https?:\/\//.test(rec.props.src);
  const mark = (i: Ing) => s.have.some(x => x.ing === i) ? ['have', '있음'] : s.basic.includes(i) ? ['basic', '기본 양념'] : ['buy', '사야 함'];
  const save = (v: string) => { const t = ingText(parseIngredients(v)) || null; if (t !== (rec.props.ing || null)) patchRec(rec.id, { props: { ing: t } }); setEdit(false); };
  const toShop = () => { const adds = shopAdds(s.buy, recsOf('shop'), { src: `레시피: ${rec.title}`, today: T }); batchEdit(() => { for (const a of adds) addRec('shop', a); }); showToast(adds.length ? `장보기 목록에 ${adds.length}개를 추가했습니다` : '이미 장보기 목록에 있습니다', adds.length > 0); };
  const read = () => off ? showToast(SAMPLE ? '샘플에서는 링크를 읽을 수 없습니다. 맥에서 실행한 앱에서는 클로드가 링크의 글이나 영상 설명을 읽어 재료와 순서를 정리합니다.' : '서버가 켜져 있을 때 쓸 수 있습니다.')
    : run(async () => { const j = await post('/api/ask', { auto: 'recipe-link', target: rec.id }); showToast(j.status === '완료' ? '클로드: ' + String(j.text).slice(0, 80) : j.status === '대기' ? '클로드 연결이 꺼져 있어 요청을 대기 중으로 바꿨습니다' : '링크에서 레시피를 모두 찾지 못했습니다. 아래 결과를 확인해 주세요.'); });
  return <div className="quiz-q rbox">
    <div className="sec-t">재료 {ings.length}가지<button className="btn sm q" onClick={() => setEdit(!edit)}>{edit ? '닫기' : '편집'}</button></div>
    {edit ? <textarea className="kin ring" autoFocus defaultValue={ings.map(i => (i.name + ' ' + i.amount).trim()).join('\n')} rows={Math.max(4, ings.length + 1)} placeholder={'한 줄에 하나씩 적습니다\n돼지고기 300g\n두부 반 모'} aria-label="재료 목록" onBlur={e => save(e.target.value)} />
      : ings.length ? <ul className="ilist">{ings.map((i, n) => { const [t, label] = mark(i); return <li key={n} data-t={t}><b>{i.name}</b><span>{i.amount}</span><em>{label}</em></li>; })}</ul>
      : <p className="note-ex">아직 재료가 없습니다. 편집을 눌러 한 줄에 하나씩 적거나, 링크를 넣고 클로드에게 정리를 맡기세요.</p>}
    <div className="btns">{s.buy.length ? <button className="btn" onClick={toShop}><Ico k="cart" />없는 재료 {s.buy.length}개 장보기에 추가</button> : null}
      <button className="btn" disabled={!rec.title} onClick={() => { setDinner(rec); setUI({ open: null }, true); go('today'); }}><Ico k="bowl" />오늘 저녁으로 정하기</button>
      {link ? <button className="btn" disabled={busy} onClick={read}><Ico k="clip" />{busy ? '링크를 읽는 중' : '링크에서 재료와 순서 가져오기'}</button> : null}</div>
    {!link ? <p className="note-ex">유튜브나 블로그 주소를 입력하면 클로드가 글이나 영상 설명을 읽어 재료와 조리 순서를 정리합니다. 설명에 레시피가 없는 영상은 내용을 지어내지 않고 확인을 요청합니다.</p> : null}
    {busy ? <p className="note-ex">클로드가 링크를 읽고 있습니다. 1분쯤 걸립니다. 창을 닫아도 계속됩니다.</p> : null}
    {cooked.length ? <p className="note-ex">해 먹은 날 {cooked.length}번: {cooked.slice(0, 8).map(fmt).join(', ')}{cooked.length > 8 ? ' 외' : ''}</p> : null}
  </div>;
}
