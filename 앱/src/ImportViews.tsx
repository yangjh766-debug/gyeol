// 옵시디언에서 가져오기 화면: 마크다운 파일 여러 개나 폴더를 고르면 브라우저가 읽어 미리 보여 주고, 누를 때만 메모로 넣는다. 실행 취소 한 번으로 지운다. 계산은 obsidian.ts
import { useEffect, useRef, useState } from 'react';
import { uid } from './model';
import { IMG_FILE, importPlan, ImportPlan, MdFile } from './obsidian';
import { allRecs, bulkAdd, pushUndo, removeWhere, showToast } from './store';
import { Select } from './inputs';

const MAX = 3 * 1024 * 1024; // 파일 하나가 이보다 크면 읽지 않고 건너뛴다(메모로 보기 어렵다)
export function ObsidianImport({ onClose }: { onClose?: () => void }) {
  const files = useRef<HTMLInputElement>(null), dir = useRef<HTMLInputElement>(null), [plan, setPlan] = useState<ImportPlan | null>(null), [busy, setBusy] = useState(false), [big, setBig] = useState(0), [stage, setStage] = useState('영구');
  useEffect(() => { dir.current?.setAttribute('webkitdirectory', ''); }, []); // 폴더 고르기(React가 이 속성을 모른다)
  const read = async (list: FileList | null) => {
    if (!list?.length) return; setBusy(true);
    try {
      const fs: MdFile[] = []; let over = 0;
      for (const f of Array.from(list)) { const path = (f as any).webkitRelativePath || f.name; if (IMG_FILE.test(path) || !/\.md$/i.test(path)) { fs.push({ path, text: '' }); continue; } if (f.size > MAX) { over++; continue; } fs.push({ path, text: await f.text() }); }
      const live = allRecs();
      setPlan(importPlan(fs, { titles: new Set(live.map(r => r.title.trim())), ids: new Set(live.map(r => r.id)) })); setBig(over);
    } catch { showToast('파일을 읽지 못했습니다. 다시 선택해 주세요.'); }
    setBusy(false); if (files.current) files.current.value = ''; if (dir.current) dir.current.value = '';
  };
  const run = async () => {
    if (!plan?.add.length) return; setBusy(true);
    const ids: string[] = [], now = Date.now();
    await bulkAdd(plan.add.map((n, i) => { const id = uid(); ids.push(id); return { kind: 'note', id, title: n.title, body: n.body, props: { ...n.props, stage: n.props.stage || stage }, createdAt: now + i }; }));
    const set = new Set(ids); pushUndo(() => { removeWhere(r => set.has(r.id)); });
    showToast(`옵시디언에서 메모 ${ids.length.toLocaleString('ko-KR')}건을 가져왔습니다`, true); setPlan(null); setBusy(false); onClose?.();
  };
  const noStage = plan ? plan.add.filter(n => !n.props.stage).length : 0;
  return <div className="oimp">
    <div className="btns"><button className="btn" disabled={busy} onClick={() => files.current?.click()}>파일 선택</button><button className="btn" disabled={busy} onClick={() => dir.current?.click()}>폴더 선택</button>
      {onClose && !plan ? <button className="btn" onClick={onClose}>닫기</button> : null}
      <input ref={files} type="file" accept=".md,text/markdown" multiple hidden onChange={e => read(e.target.files)} /><input ref={dir} type="file" multiple hidden onChange={e => read(e.target.files)} /></div>
    {busy && !plan ? <p className="note-ex">파일을 읽는 중입니다.</p> : null}
    {plan ? <>
      <div className="oimp-s" role="group" aria-label="가져오기 미리 보기">
        <div><b>{plan.add.length.toLocaleString('ko-KR')}건</b><span>가져올 파일</span></div>
        <div><b>{plan.same.length.toLocaleString('ko-KR')}건</b><span>제목이 같은 기록이 있어 건너뜀</span></div>
        {plan.known.length ? <div><b>{plan.known.length.toLocaleString('ko-KR')}건</b><span>결 앱에서 내보낸 기록이 이미 있어 건너뜀</span></div> : null}
        <div><b>{(plan.images + plan.imageFiles).toLocaleString('ko-KR')}개</b><span>그림은 가져오지 않음</span></div>
      </div>
      <p className="note-ex">파일 이름이 제목이 되고, 본문의 [[연결]]은 그대로 둡니다. 머리의 속성에 적힌 태그와 날짜, 본문의 #태그는 태그와 날짜 속성으로 옮깁니다. 제목이 같은 기록은 덮어쓰지 않고 건너뜁니다.{plan.images ? ` 본문에 연결된 그림 ${plan.images}개는 "(그림: 파일 이름)" 텍스트로 남깁니다.` : ''}{plan.imageFiles ? ` 그림 파일 ${plan.imageFiles}개는 가져오지 않습니다.` : ''}{plan.other ? ` 마크다운이 아닌 파일 ${plan.other}개는 건너뜁니다.` : ''}{big ? ` 3MB가 넘는 파일 ${big}개는 건너뜁니다.` : ''}</p>
      {plan.add.length ? <ul className="oimp-l" aria-label="가져올 메모">{plan.add.slice(0, 40).map(n => <li key={n.path}><b>{n.title}</b><span>{[n.props.date, ...(n.props.tags || []).slice(0, 3).map((t: string) => '#' + t)].filter(Boolean).join(' ')}</span></li>)}{plan.add.length > 40 ? <li><span>외 {plan.add.length - 40}건</span></li> : null}</ul> : null}
      {plan.same.length ? <p className="note-ex">건너뛸 제목: {plan.same.slice(0, 8).join(', ')}{plan.same.length > 8 ? ` 외 ${plan.same.length - 8}건` : ''}</p> : null}
      {noStage ? <div className="btns"><span className="note-ex">단계가 없는 메모 {noStage}건은</span><Select cls="tool" label="단계가 없는 메모에 적용할 단계" value={stage} options={[['영구', '영구 메모로'], ['임시', '임시 메모로'], ['문헌', '문헌 메모로']]} onChange={v => setStage(v || '영구')} /></div> : null}
      <div className="btns"><button className="btn p" disabled={busy || !plan.add.length} onClick={run}>{plan.add.length ? `메모 ${plan.add.length.toLocaleString('ko-KR')}건 가져오기` : '가져올 메모가 없습니다'}</button><button className="btn" disabled={busy} onClick={() => { setPlan(null); onClose?.(); }}>취소</button></div>
    </> : null}
  </div>;
}
// 메모 화면의 더보기에서 여는 가져오기 창
export function ObsidianPanel({ onClose }: { onClose: () => void }) {
  return <div className="form col csvi oimpp"><div className="csvh"><b>옵시디언에서 가져오기</b><span className="note-ex">옵시디언 보관함에서 마크다운 파일을 여러 개 선택하거나 폴더를 통째로 선택하면 메모로 가져옵니다. 파일은 이 브라우저에서만 읽습니다.</span></div><ObsidianImport onClose={onClose} /></div>;
}
