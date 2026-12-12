import { createRoot } from 'react-dom/client';
import './base.css';
import './app.css';
import './clean.css'; // 깔끔 모양(기본). 한지 모양은 base.css와 app.css 그대로다
import { App } from './App';
import { Crash } from './Crash';
import { allRecs, bulkAdd, init, kindList, patchMany, patchRec, recsOf, S, saveKind, saveSettings, showToast } from './store';
import { workKinds, workSamples } from './work';
import { today } from './model';
import { start } from './sync';
import { SAMPLE, setUI } from './ui';
import { SAMPLE_COLS, SAMPLE_REL, SAMPLE_TABLE, SAMPLE_TABLE_PARENTS, sampleDocs, sampleFixed, sampleRecs, sampleRoutines, sampleRuleRuns, sampleRules, sampleTripShots } from './samples';
import { applyDevice } from './device';

applyDevice(); // 이 기기에서 고른 모양, 밝기, 글자 크기, 강조색을 그리기 전에 입힌다
// 주소에 ?q=글을 붙여 열면 빠른 입력 창이 그 글로 열린다(홈 화면 앱의 바로 가기, 아이폰 단축어의 URL 열기). 글은 주소에서 바로 지운다
if (!SAMPLE) try { const u = new URL(location.href); if (u.searchParams.has('q')) { setUI({ cap: true, capText: (u.searchParams.get('q') || '').slice(0, 1000) }); u.searchParams.delete('q'); history.replaceState(null, '', u.pathname + u.search + u.hash); } } catch { /* 주소를 읽지 못하면 그냥 연다 */ }

createRoot(document.getElementById('root')!).render(<Crash what="앱 화면"><App /></Crash>); // 맨 바깥의 오류 막이. 화면마다의 막이는 App.tsx에 있다
// 샘플 버전은 서버 없이 열리고, 비어 있으면 샘플 데이터를 이 브라우저에만 채운다
const boot = async () => { await init(); if (!SAMPLE) return start(); if (!allRecs().length) { await bulkAdd([...sampleRecs(), ...sampleRuleRuns()], false); if (!S.settings.rules) saveSettings({ rules: sampleRules() });
    // 여행일지의 예시 사진: 샘플 판에만 붙인다(실제 그림이 없는 id라 실제 앱의 예시 기록에는 넣지 않는다)
    for (const x of sampleTripShots()) { const r = recsOf('diary').find(y => y.title === x.title && y.sample); if (r) patchRec(r.id, { photos: x.shots.map(s => s[0]), props: { shots: Object.fromEntries(x.shots) } }, { undo: false }); } } // 샘플 판에는 규칙 몇 개와 실행 기록도 넣어 둔다
  // 폴더의 문서 넣기의 예시: 지어낸 문서 여덟 개(샘플 판은 폴더를 읽지 않는다). 처음 한 번만 넣어, 지운 뒤에는 다시 넣지 않는다
  try { if (!recsOf('file').length && !localStorage.getItem('jachwi-docs-sample')) { await bulkAdd(sampleDocs(), false); localStorage.setItem('jachwi-docs-sample', '1'); } } catch { /* 저장소를 못 쓰면 넘어간다 */ }
  // 샘플 판의 루틴과 고정 지출: 기록을 넣은 뒤 곧바로 닫혀도 다음에 열 때 채운다(지운 뒤에는 빈 목록이라 다시 넣지 않는다)
  if (!S.settings.routines) saveSettings({ routines: sampleRoutines(), fixed: sampleFixed() });
  // 데이터베이스 기능의 예시: 스크랩에 관계 속성을 더해 샘플 책을 가리키고, 영화 표의 합계 줄을 켠다(처음 한 번만)
  const clip = S.kinds.get(SAMPLE_REL.kind);
  if (clip && !clip.props.some(p => p.key === SAMPLE_REL.prop.key)) {
    saveKind({ ...clip, props: [...clip.props, SAMPLE_REL.prop] }, false);
    const book = (t: string) => recsOf('book').find(r => r.title === t)?.id;
    patchMany(SAMPLE_REL.links.map(([t, bs]) => ({ id: recsOf(SAMPLE_REL.kind).find(r => r.title === t)?.id || '', props: { [SAMPLE_REL.prop.key]: bs.map(book).filter(Boolean) } })).filter(x => x.id), false);
    for (const [k, v] of Object.entries(SAMPLE_COLS)) try { if (!localStorage.getItem('jachwi-kindstate-' + k)) localStorage.setItem('jachwi-kindstate-' + k, JSON.stringify(v)); } catch { /* 저장소를 못 쓰면 넘어간다 */ }
  }
  // 기록 안의 표의 샘플: 표가 든 샘플 자료실 기록이 있으면 표 종류를 채운다(이 브라우저에만)
  if (SAMPLE_TABLE_PARENTS.some(id => S.recs.has(id)) && !S.kinds.has(SAMPLE_TABLE.id)) saveKind({ ...SAMPLE_TABLE }, false);
  // 즐겨찾기의 샘플: 독서 모임 자료의 회차별 자료 표(샘플 판의 설정에만. 실제 앱의 「샘플 추가」는 설정을 건드리지 않는다). 지운 뒤에는 빈 목록이라 다시 넣지 않는다
  if (!S.settings.favs && S.recs.has(SAMPLE_TABLE_PARENTS[0])) saveSettings({ favs: [{ t: 'table', kind: SAMPLE_TABLE.id, parent: SAMPLE_TABLE_PARENTS[0] }] });
  if (!kindList().some(k => k.space === 'work')) { for (const k of workKinds()) saveKind(k, false); await bulkAdd(workSamples(today()).map(x => ({ ...x, sample: true })), false); } };
boot().catch(e => { console.error(e); showToast('기기 저장소를 열지 못했습니다. 사생활 보호 모드에서는 저장되지 않을 수 있습니다.'); });
// 앱 껍데기를 기기에 담아 두어 연결이 없어도 열리게 한다(보안 연결에서만 동작)
if (!SAMPLE && 'serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
