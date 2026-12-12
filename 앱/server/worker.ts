// 결 서버. 하는 일은 세 가지다: 동기화, 사진 보관, 클로드가 기록을 읽고 쓰는 창구(MCP). 자동화와 말로 만든 규칙이 지금 할 일을 판단하는 것도 여기서 한다.
// Cloudflare Workers에서 돌고, 맥에서는 같은 코드를 wrangler가 그대로 흉내 내어 돌린다.
import { builtinKinds, Kind, KIND_PROP, Rec, relIds, toMarkdown, TYPE_LABEL } from '../src/model';
import { checkLens, lensParts, lensPrompt } from '../src/lens';
import { checkSetView, findViewTarget, sharedCount, targetViews, tvBrief, withTv } from '../src/tview';
import { checkRollups, rollupPrompt } from '../src/rollup';
import { applyFilters, search } from '../src/query';
import { stackCount } from '../src/chores';
import HOL from '../src/holidays.json';
import { workKinds, workSamples } from '../src/work';
import { packPlan, packsDue, upgradeWorkKind } from '../src/workday';
import { checkTranscript, isTiroUrl, PROMPT_MAX, TIRO_ONLY, tiroFromHtml, Topic, transcriptBody, transcriptPrompt } from '../src/transcript';
import { dinnerContext, dinnerFromAnswer, dinnerPrompt, dinnerReady, foodPhotoJob, foodProps, recipeLinkJob, shopAdds, shopOfDinner } from '../src/cook';
import { autoJobs, diaryJob, extJob, extOf, menuHidden, prefsOf, REVIEW_JOB, Settings, smsSince } from '../src/prefs';
import { shownIn } from '../src/start';
import { linkIndex, movedSet, NOTE_JOBS, noteLinkJob, noteRefineJob } from '../src/zettel';
import { entityGroups, hopName, isNameNode, nameIndex, nameMentions, nameOfNode, pathText, reach, REACH_MAX, relationIndex, RelIndex, relationsOf, sameNamed, similarNames } from '../src/relations';
import { checkRelate, knownList, knownNames, relatePrompt } from '../src/relfill';
import { K_ADDED, K_IN, K_MOVED, K_OUT, K_RV, KNOW_ID, KNOW_LENSES, KNOW_NAME, knowLens, knowProps, knowRows } from '../src/knowledge';
import { checkInboxAnswer, inboxPrompt, inboxText, SEND_TO } from '../src/inbox';
import { coreOf, focusBrief, focusCandidates, focusFromAnswer, focusPrompt, parseSlot } from '../src/focus';
import { Agenda, agendaFromAnswer, agendaOf, agendaPrompt, agendaRangeFromAnswer, agendaRangePrompt, dayRange, placePicks, RANGE_MAX, rangeDays, slotText } from '../src/plan';
import { cleanSend, dayLink, gcalFromAnswer, Sent, sentOf, whenKey } from '../src/gcal';
import { findHints, findPrompt, IN_SRC, inboundFromAnswer, inboundPrompt, srcsOf } from '../src/inbound';
import { eventSpans } from '../src/event';
import { checkMeeting, fromMeeting, HAND_TO, handwritingJob, handwritingPlan, handwritingReport, MeetAnswer, meetingFollowUp, meetingPlan, meetingPrompt, meetingReport, meetingSide, splitSummary, TODO_KINDS } from '../src/intake';
import { ACT_TEXT, actTargets, canRun, Mark, markId, marksFor, Rule, ruleCap, ruleJob, RuleRun, rulesDue, rulesOf, scopeTargets, scopeText, watchKeys, whenText } from '../src/rules';
import { cleanUuid, isDay, isJpeg, LibPhoto, photoBlobId, photoBrief, photosToAdd } from '../src/photos';
import { repeatFollow } from '../src/repeat';
import { SHORT_DUP_MS, SHORT_MAX, shortDraft, shortInput, shortKey, shortReply } from '../src/capture';
import { withTemplate } from '../src/schema';
import { setOptions as setKindOptions, withOption as withKindOption } from '../src/schema';
import { ruleFor as spendRuleFor } from '../src/cardfile';
import { SPEND_RULE_MAX, SpendRule, spendRulesOf } from '../src/prefs';
import { originBlock } from '../src/origin';
import { moveProps } from '../src/move';
import { askOutcome, RES_KEY } from '../src/askres';
import { remindPlan, RemindRec, remindReport } from '../src/remind';
import { cleanSmsList, RawSms } from '../src/cardsms';
import { cleanNoteList } from '../src/notesdb';
import { NOTE_QUIET_MS, notePlan, noteReport, SMS_BACK_MS, smsPlan, smsReport } from '../src/pull';
import { checkSweep, slotKey, slotOpen, SWEEP_BATCH, SWEEP_QUIET_MS, sweepDue, sweepItems, sweepPrompt, sweepProps, sweepQueue, sweepReport, sweepSlot, sweepStateOf, usedTags } from '../src/sweep';
import { checkDocRead, cleanRoots, cleanTexts, docId, docRec, docsPrompt, docsStateOf, docStats, FILE_KIND, FLINKS, goneRec, HEAD_CHARS, Listed, READ_BATCH, readFail, ReadItem, readPatch, readQueue, resolveLinks, SCAN_ROUND, SCAN_ROUND_AUTO, scanPlan, scanReport, srcOf, usedTopics } from '../src/docs';
import { exportOntology } from '../src/docgraph';
import { checkTidy, cleanSnap, tidyPrompt } from '../src/tidy';
import { cleanWork, fileRecIds, findTasks, findWork, plannedToday, recentWork, resolveTasks, taskBrief, WORK_GUIDE, WORK_KIND, workDoc, workMarkdown, workProject, workSlot } from '../src/worklog';
import { BATCH_MAX, EXPORT_FILES, FILES_MAX } from '../src/docfiles';
import { childIndex, newTableKind, PARENT, parentOf, rowPlace, tableIds, tableMarkdown, tablesOf, TABLES } from '../src/rectable';
import { checkTable, checkText, cleanSummary, ingestPrompt, newKindOf, propsOf, relShareOf, rowKey, rulePlan as ingestRule, TablePlan, targetKind, textRule, titleIndex, typeOf } from '../src/ingest';

interface Env { DB: any; BLOBS: any; ASSETS: { fetch: (r: Request) => Promise<Response> }; TOKEN?: string; BRIDGE?: string }
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

let ready = false;
async function setup(env: Env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare('CREATE TABLE IF NOT EXISTS docs (type TEXT NOT NULL, id TEXT NOT NULL, doc TEXT NOT NULL, updated_at INTEGER NOT NULL, seq INTEGER NOT NULL, PRIMARY KEY (type, id))'),
    env.DB.prepare('CREATE INDEX IF NOT EXISTS docs_seq ON docs (seq)'),
  ]);
  ready = true;
}
// 나중에 고친 쪽이 남는다. 받아들인 변경마다 순번을 새로 매겨 다른 기기가 그 뒤부터 이어 받게 한다.
const UPSERT = `INSERT INTO docs (type, id, doc, updated_at, seq) VALUES (?1, ?2, ?3, ?4, (SELECT COALESCE(MAX(seq), 0) + 1 FROM docs))
  ON CONFLICT (type, id) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at, seq = (SELECT COALESCE(MAX(seq), 0) + 1 FROM docs) WHERE excluded.updated_at > docs.updated_at`;
async function upsert(env: Env, items: { type: string; id: string; doc: any; updatedAt: number }[]) {
  for (let i = 0; i < items.length; i += 40)
    await env.DB.batch(items.slice(i, i + 40).map(x => env.DB.prepare(UPSERT).bind(x.type, x.id, JSON.stringify(x.doc), Number(x.updatedAt) || Date.now())));
}
// gone: 지운 기록. 자동화 규칙이 이미 돌았는지와 회의 정리가 이미 만든 것인지를 볼 때만 쓴다(지운 것을 다시 만들지 않게)
async function loadAll(env: Env): Promise<{ recs: Rec[]; kinds: Map<string, Kind>; holidays: Set<string>; settings: Partial<Settings> | null; gone: Rec[] }> {
  const rows = (await env.DB.prepare("SELECT type, doc FROM docs WHERE type IN ('rec', 'kind', 'settings')").all()).results as { type: string; doc: string }[];
  const defs = new Map<string, Kind>(builtinKinds().map(k => [k.id, k])), kinds = new Map(defs), recs: Rec[] = [], gone: Rec[] = []; let hol: [string, string][] = HOL as any, settings: Partial<Settings> | null = null;
  // 저장된 기본 종류에는 새 판에서 생긴 속성(메모의 단계 따위)을 채워 준다. 화면의 mergeBuiltin과 같은 일이다
  const fill = (d: Kind): Kind => { const def = defs.get(d.id); if (!def || !Array.isArray(d.props)) return d; const add = def.props.filter(p => !d.props.some(x => x.key === p.key) && !d.gone?.includes(p.key)); return add.length || d.group !== def.group ? { ...d, group: def.group, props: [...d.props, ...add] } : d; }; // 묶음은 새 판의 정의를 따른다(가계부를 생활로 옮김, 2026-12-01) // 사용자가 지운 기본 속성(gone)은 채우지 않는다
  // 업무 공간의 종류는 새 판에서 생긴 속성과 상태(기다리는 상대, 요청한 날, 회신 대기)만 채운다. 화면의 store.ts와 같은 일이다
  const wdefs = new Map(workKinds(0).map(k => [k.id, k]));
  for (const r of rows) { const d = JSON.parse(r.doc); if (r.type === 'rec') { if (d.deleted) gone.push(d); else recs.push(d); } else if (r.type === 'kind') kinds.set(d.id, wdefs.has(d.id) ? upgradeWorkKind(d, wdefs.get(d.id)) : fill(d)); else { settings = d; if (d.holidays) hol = d.holidays; } }
  return { recs, kinds, holidays: new Set(hol.map(h => h[0])), settings, gone };
}
const blankProps = (k: Kind | undefined): Record<string, any> => { const o: Record<string, any> = {}; for (const p of k?.props || []) o[p.key] = p.type === 'tags' ? [] : p.type === 'check' ? false : null; return o; };

/* ---------- 클로드가 쓰는 도구 ---------- */
const kstToday = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
// title: 관계 속성의 값(기록 id)을 제목으로 바꿔 보여 준다
const brief = (r: Rec, kinds: Map<string, Kind>, title?: (id: string) => string | undefined) => { const k = kinds.get(r.kind), props: Record<string, any> = {}; for (const p of k?.props || []) { const v = r.props[p.key]; if (v != null && v !== '' && !(Array.isArray(v) && !v.length) && v !== false) props[p.name] = p.type === 'rel' ? relIds(v).map(id => title?.(id)).filter(Boolean) : v; } return { id: r.id, 종류: k?.name ?? r.kind, 제목: r.title, 속성: props, 본문: r.body.length > 240 ? r.body.slice(0, 240) + '…' : r.body }; };
const TOOLS = [
  { name: 'list_kinds', description: '결 앱에 있는 기록 종류와 각 종류의 속성(이름, 유형, 선택지)을 돌려준다. 기록을 만들거나 고치기 전에 먼저 불러 속성 이름을 확인한다. 기록 안의 표(표가 참인 종류)는 어느 기록 안에 든 표인지(쓰는기록)와 기록마다의 줄 수를 함께 준다. 표의 줄도 기록이라 search_records와 get_record로 읽는다.', inputSchema: { type: 'object', properties: {} } },
  { name: 'search_records', description: '기록을 찾는다. 낱말, 종류, 날짜 범위로 좁힐 수 있다. 조건을 주지 않으면 최근에 고친 순서로 돌려준다. 종류를 지식으로 주면 메모, 스크랩, 자료실, 책을 지식 표처럼 한 번에 찾고(보관한 기록은 뺀다), 기록마다 연결 수, 받은 연결 수, 메모로 옮김, 다시 보기, 읽기 상태를 함께 준다. 이때 view로 지식 표의 준비된 보기(읽을 것, 메모로 옮기지 않은 스크랩, 연결이 없는 메모, 이번 달에 추가한 것, 중요도 높은 것)를 고를 수 있다.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: '제목, 본문, 속성에서 찾을 낱말. 띄어 쓰면 모두 들어 있는 기록만 찾는다.' }, kind: { type: 'string', description: '종류 이름이나 id. 예: 영화, 일기, 가계부, 지식' }, view: { type: 'string', description: '종류가 지식일 때만. 지식 표의 준비된 보기 이름' }, date_from: { type: 'string', description: 'YYYY-MM-DD' }, date_to: { type: 'string', description: 'YYYY-MM-DD' }, limit: { type: 'number', description: '기본 20, 최대 100' } } } },
  { name: 'get_record', description: '기록 하나를 속성과 본문 전체까지 마크다운으로 돌려준다.', inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
  { name: 'create_record', description: '기록을 새로 만든다. 속성은 list_kinds가 알려 준 속성 이름을 열쇠로 쓴다(예: {"별점": 4.5, "상태": "완료", "날짜": "2026-11-29"}). 클로드가 만든 기록에는 "클로드" 태그가 붙어 사용자가 구분할 수 있다. 일기 초안을 쓸 때는 종류를 일기로 하고 본문에 초안을 넣는다. 기록 안의 표에 줄을 더할 때는 kind에 표 종류의 id를, parent에 그 표가 든 기록의 id를 준다(제목이 같은 표가 여럿일 수 있어 id를 쓴다).', inputSchema: { type: 'object', properties: { kind: { type: 'string', description: '종류 이름이나 id' }, title: { type: 'string' }, body: { type: 'string', description: '본문(마크다운). 다른 기록은 [[제목]]으로 잇는다.' }, props: { type: 'object', description: '속성 이름과 값' }, parent: { type: 'string', description: '기록 안의 표에 줄을 만들 때만. 그 표가 든 기록(부모)의 id' } }, required: ['kind', 'title'] } },
  { name: 'update_record', description: '기록을 고친다. 준 항목만 바뀐다. append_body는 본문 끝에 덧붙인다.', inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' }, body: { type: 'string' }, append_body: { type: 'string' }, props: { type: 'object' } }, required: ['id'] } },
  { name: 'day_footprint', description: '하루의 발자취를 모아 돌려준다: 그날 날짜가 붙었거나 그날 남긴 기록, 쓴 돈, 기한이 걸린 할 일, 예정된 집안일, 그날의 핵심 3가지(고른 일, 예상 시간과 실제 시간, 완료 여부, 못 끝낸 이유). 일기 초안이나 하루 요약을 쓸 때 재료로 쓴다. 날짜를 주지 않으면 오늘(한국 시간)이다.', inputSchema: { type: 'object', properties: { date: { type: 'string', description: 'YYYY-MM-DD' } } } },
  { name: 'find_cover', description: '영화, 책, 음반의 표지 그림 후보를 공개 검색(위키백과, iTunes, Google Books, Open Library)에서 찾아 돌려준다. 후보마다 출처, 제목, 그림 주소가 있다. 제목과 만든 사람이 맞는 후보를 골라 set_cover에 그림 주소를 넘긴다. 원제나 영문 제목을 알면 original_title로 함께 주면 더 잘 찾는다.', inputSchema: { type: 'object', properties: { title: { type: 'string', description: '작품 제목' }, original_title: { type: 'string', description: '원제나 영문 제목(알 때만)' }, creator: { type: 'string', description: '감독, 지은이, 음악가(알 때만)' }, kind: { type: 'string', description: '영화, 책, 음악 가운데 하나' } }, required: ['title', 'kind'] } },
  { name: 'get_photo', description: '사진 한 장을 그림으로 돌려준다. 사용자가 요청에 첨부한 사진(냉장고 안, 사 온 물건, 영수증 따위)이나 기록에 붙은 사진을 직접 볼 때 쓴다. 사진 id는 요청에 적혀 있거나 기록의 photos에 있다.', inputSchema: { type: 'object', properties: { photo_id: { type: 'string', description: '사진 id' }, size: { type: 'string', description: 'full(기본, 글자를 읽을 때)이나 thumb(작게)' } }, required: ['photo_id'] } },
  { name: 'add_foods', description: '재료를 여러 개 한 번에 등록하거나 고친다. 항목마다 이름은 꼭 주고, 분류, 보관(냉장, 냉동, 실온), 수량(숫자), 단위, 유통기한(YYYY-MM-DD)은 아는 것만 준다. 유통기한은 포장이나 영수증에서 읽은 날짜만 적는다. 비워 두면 서버가 분류별 평균 보관일로 계산하고 "유통기한 추정" 표시를 붙인다. 이미 있는 재료를 고칠 때는 기존id에 그 재료의 id를 준다.', inputSchema: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { 이름: { type: 'string' }, 분류: { type: 'string' }, 보관: { type: 'string' }, 수량: { type: 'number' }, 단위: { type: 'string' }, 유통기한: { type: 'string', description: 'YYYY-MM-DD. 읽은 날짜만 적고 모르면 비운다' }, 기존id: { type: 'string', description: '이미 등록된 재료를 고칠 때만' } }, required: ['이름'] } } }, required: ['items'] } },
  // 맨 위 입력 이름은 영문으로 둔다(한글이면 Claude Code가 도구를 통째로 빼 버린다). 항목 안의 이름은 add_foods처럼 한글이어도 된다
  { name: 'add_handwriting', description: '손글씨 사진에서 옮겨 적은 글을 한 번에 넣는다. 일기는 날짜별 항목으로 준다. 그 날짜의 일기가 이미 있으면 아래에 덧붙이고 없으면 새로 만든다. 항목마다 그 글이 적힌 사진의 id를 주면 원본 사진을 그 일기에 붙인다. 날짜를 알 수 없는 글은 넣지 않는다. 일기가 아닌 것(할 일 목록, 지출 메모, 따로 적은 생각과 아이디어)은 수신함 항목으로 주고 어디로 보내면 좋을지 제안을 붙인다. 수신함 항목에도 그 글이 적힌 사진의 id를 주면 원본 사진을 붙인다. 읽지 못한 단어는 지어내지 않고 [?]로 적는다.', inputSchema: { type: 'object', properties: { diary: { type: 'array', description: '날짜별 일기', items: { type: 'object', properties: { 날짜: { type: 'string', description: 'YYYY-MM-DD. 쪽에 적힌 날짜' }, 제목: { type: 'string', description: '스무 자 안쪽' }, 본문: { type: 'string', description: '적힌 그대로 옮긴 글' }, 사진: { type: 'array', items: { type: 'string' }, description: '이 글이 적힌 사진의 id' } }, required: ['날짜', '본문'] } }, inbox: { type: 'array', description: '수신함에 넣을 글', items: { type: 'object', properties: { 글: { type: 'string' }, 보낼곳: { type: 'string', description: '할 일, 가계부, 메모 가운데 하나. 전부 수신함으로 보내는 요청에서는 일기도 된다' }, 사진: { type: 'array', items: { type: 'string' }, description: '이 글이 적힌 사진의 id' }, 날짜: { type: 'string', description: 'YYYY-MM-DD. 쪽에 날짜가 적힌 하루 기록을 수신함으로 보낼 때만' }, 이유: { type: 'string', description: '그렇게 본 이유 한 줄' } }, required: ['글'] } } } } },
  { name: 'read_link', description: '웹 주소의 글을 읽어 돌려준다. 유튜브 영상은 제목, 채널, 영상 설명을, 블로그와 레시피 사이트는 제목과 본문 글, 구조화된 레시피 정보(있을 때)를 준다. 대표 그림 주소가 있으면 함께 준다. 영상에서 말로만 한 내용은 읽지 못한다.', inputSchema: { type: 'object', properties: { url: { type: 'string', description: 'http나 https로 시작하는 주소' } }, required: ['url'] } },
  // 관계 읽기(relations.ts의 관계 색인). 기록을 고치지 않는다
  { name: 'get_relations', description: '기록 하나와 이어진 기록을 관계 유형과 방향으로 묶어 돌려준다. 관계 유형: 제목을 값으로 쓰는 속성(업무의 프로젝트, 저녁 메뉴의 레시피, 메모의 속한 곳 따위), 본문 연결([[제목]]), 속한 기록(기록 안의 표의 줄과 그 표가 든 기록), 회의에서 나옴, 출처(문헌 메모), 고른 일, 반복 업무, 본문에서 언급, 기간으로 잇는 계산 칸(여행 기간의 지출), 이름 칸(만난 사람, 참석, 담당 따위)의 이름과 제목이 같은 사람 기록과 장소 기록. 방향은 가리킴(이 기록이 다른 기록을 가리킨다)과 가리켜짐(다른 기록이 이 기록을 가리킨다)이다. 이 기록의 칸에 적힌 사람과 장소 이름도 함께 준다. depth를 2나 3으로 주면 관계를 여러 단계 따라가 그 단계 안에 있는 기록을 경로와 함께 준다(기록이 없는 사람 이름도 거친다). 예: 프로젝트에서 depth 3, kind 할 일이면 그 프로젝트의 회의록에 참석한 사람이 맡은 할 일.', inputSchema: { type: 'object', properties: { id: { type: 'string', description: '기록 id' }, depth: { type: 'number', description: '따라갈 단계 수. 기본 1, 최대 3' }, kind: { type: 'string', description: 'depth가 2 이상일 때 이 종류(이름이나 id)의 기록만 돌려준다. 사람 이름만 보려면 사람 이름' }, limit: { type: 'number', description: '묶음마다 돌려줄 기록 수. 기본 20, 최대 100' } }, required: ['id'] } },
  { name: 'find_by_name', description: '사람이나 장소 이름으로 이어진 기록을 찾는다. 일기의 만난 사람, 회의록의 참석, 할 일과 업무의 담당, 업무의 기다리는 상대, 회사의 담당자, 여행의 동행과 여행지에 그 이름이 적힌 기록을 칸별로 주고, 제목이나 본문에 이름이 나온 기록과 이름이 같은 기록(사람 메모, 회사)도 준다. 사용자가 같은 사람으로 합친 이름(예: 김민준을 민준으로)을 따른다. 찾지 못하면 비슷한 이름을 알려 준다.', inputSchema: { type: 'object', properties: { name: { type: 'string', description: '사람이나 장소 이름' }, limit: { type: 'number', description: '묶음마다 돌려줄 기록 수. 기본 20, 최대 100' } }, required: ['name'] } },
  // 자료 넣기(ingest.ts): 자료를 표로 만들고 줄을 한꺼번에 넣는다. 줄 값은 자료에 있는 것만 넣게 한다
  { name: 'create_table', description: '자료를 표로 만들 때 쓴다. 새 종류(메뉴에 보이는 표) 하나를 만들거나, parent를 주면 그 기록 안에 표(기록 안의 표)를 만들거나, record_title을 주면 자료실(record_kind로 바꿀 수 있다)에 새 기록을 하나 만들고 그 안에 표를 만든다. 한 파일이 한 묶음의 자료면 새 기록 안의 표가 알맞다. 칸마다 이름과 유형(글자, 숫자, 별점, 선택, 날짜, 체크, 태그)을 주고 선택이면 선택지도 준다. 제목은 칸으로 주지 않는다(줄마다 title이 따로 있다). 날짜 칸 가운데 첫째는 캘린더에 쓰인다. 같은 이름의 종류가 있으면 번호를 붙인다. 만든 뒤 add_rows로 줄을 넣는다. 먼저 list_kinds로 같은 내용을 담는 종류가 있는지 보고, 있으면 만들지 말고 add_rows로 그 종류에 넣는다.', inputSchema: { type: 'object', properties: { name: { type: 'string', description: '표 이름(24자 안쪽)' }, columns: { type: 'array', description: '칸 목록(60개까지)', items: { type: 'object', properties: { name: { type: 'string' }, type: { type: 'string', description: '글자, 숫자, 별점, 선택, 날짜, 체크, 태그 가운데 하나' }, options: { type: 'array', items: { type: 'string' }, description: '선택일 때의 선택지' } }, required: ['name', 'type'] } }, parent: { type: 'string', description: '이미 있는 기록 안에 표를 만들 때만. 그 기록의 id' }, record_title: { type: 'string', description: '새 기록을 하나 만들고 그 안에 표를 둘 때만. 새 기록의 제목(보통 자료 이름)' }, record_kind: { type: 'string', description: 'record_title과 함께. 새 기록을 만들 종류의 이름이나 id. 주지 않으면 자료실' } }, required: ['name', 'columns'] } },
  { name: 'add_rows', description: '종류나 표에 줄(기록)을 한 번에 여러 개 넣는다(한 번에 500줄까지). 줄마다 title과 props(속성 이름과 값)를 준다. 기록 안의 표에 넣을 때는 parent에 그 표가 든 기록의 id를 준다. 이미 있는 줄(제목과 앞의 세 속성이 같은 줄)은 건너뛴다. 속성 이름이 틀린 줄은 넣지 않고 까닭을 알려 준다. 자료에 없는 값은 지어내지 않고 비워 둔다.', inputSchema: { type: 'object', properties: { kind: { type: 'string', description: '종류나 표의 이름이나 id' }, parent: { type: 'string', description: '기록 안의 표에 넣을 때만. 그 표가 든 기록의 id' }, rows: { type: 'array', items: { type: 'object', properties: { title: { type: 'string' }, props: { type: 'object', description: '속성 이름과 값' }, body: { type: 'string' } }, required: ['title'] } } }, required: ['kind', 'rows'] } },
  // 보기 설정(tview.ts): 표나 종류를 어떤 보기로 볼지 정한다. 기록은 고치지 않고 종류 정의의 보기 설정(tv)만 바꾼다
  { name: 'add_options', description: '종류의 선택 속성에 선택지를 더한다(예: 가계부의 분류에 편의점). 있는 선택지는 그대로 두고 없는 것만 더한다. 선택지를 지우거나 이름을 바꾸지 않고 기록도 고치지 않는다.', inputSchema: { type: 'object', properties: { kind: { type: 'string', description: '종류의 이름이나 id' }, prop: { type: 'string', description: '선택 속성의 이름' }, options: { type: 'array', items: { type: 'string' }, description: '더할 선택지(열 개까지)' } }, required: ['kind', 'prop', 'options'] } },
  { name: 'set_spend_rule', description: '가계부의 분류 규칙을 만들거나 고치거나 지운다: 가맹점 이름에 word가 들어 있으면 category 분류와 tags 태그로 넣는다. 카드 문자와 카드 내역 파일로 앞으로 들어오는 지출에 적용되고 이미 있는 지출은 고치지 않는다. category가 분류 선택지에 없으면 함께 더한다. remove를 true로 주면 그 말의 규칙을 지운다.', inputSchema: { type: 'object', properties: { word: { type: 'string', description: '가맹점 이름에 들어 있는 말(2자에서 20자)' }, category: { type: 'string', description: '넣을 분류' }, tags: { type: 'array', items: { type: 'string' }, description: '붙일 태그(다섯 개까지, 없어도 된다)' }, remove: { type: 'boolean', description: 'true면 이 말의 규칙을 지운다' } }, required: ['word'] } },
  { name: 'set_view', description: '표나 종류를 어떤 보기로 볼지 정한다(표, 칸반, 캘린더, 리스트, 갤러리). 기록은 고치지 않고 종류 정의의 보기 설정만 바꾼다. 기록 안의 표는 parent에 그 표가 든 기록의 id를, table에 표 이름이나 표 종류 id를 준다(그 기록에 표가 하나뿐이면 table은 비워도 된다). 기록 안의 표의 보기는 같은 칸 구성을 쓰는 모든 기록과 모든 기기에 같게 보이고, 메뉴에 있는 종류의 보기는 각 기기가 다음에 그 화면을 열 때 한 번 따른다. 칸반은 by에 나눌 선택 칸의 이름을, 캘린더는 date에 날짜 칸의 이름을 줄 수 있다. sort와 filters를 주면 그 보기의 정렬과 필터도 함께 정한다(filters를 빈 목록으로 주면 필터를 지운다). 쓸 수 있는 보기와 지금 보기는 list_kinds의 보기에, 칸 이름은 속성에 있다. 맞지 않는 값이 있으면 아무것도 바꾸지 않고 까닭을 돌려준다.', inputSchema: { type: 'object', properties: { table: { type: 'string', description: '종류나 표의 이름이나 id' }, parent: { type: 'string', description: '기록 안의 표일 때 그 표가 든 기록의 id' }, view: { type: 'string', description: '표, 칸반, 캘린더, 리스트, 갤러리 가운데 하나(메뉴에 있는 종류는 그 종류의 보기 이름)' }, by: { type: 'string', description: '칸반을 나눌 선택 칸의 이름' }, date: { type: 'string', description: '캘린더에 쓸 날짜 칸의 이름' }, sort: { type: 'object', description: '{"속성": "속성 이름", "dir": -1}. dir은 큰 것과 최근 것이 먼저면 -1, 작은 것과 오래된 것이 먼저면 1' }, filters: { type: 'array', description: '[{"속성": "속성 이름", "조건": "op", "값": "값"}]. 조건은 글자와 태그 has, 숫자 gte와 lte, 선택 is와 not(완료한 것은 값 "@done"), 날짜 in(값은 @week 이번 주, @month 이번 달, @year 올해, @past 지남, 2026-11 그 달), 체크 on과 off, 어느 유형이든 none(비어 있음)과 any(값 있음)', items: { type: 'object' } } } } },
  { name: 'move_record', description: '기록을 다른 종류로 옮긴다(예: 개인의 할 일을 업무로). 제목, 본문, 사진은 그대로 두고 이름이나 열쇠가 같은 속성(기한, 중요, 긴급, 상태, 태그 따위)만 가져간다. 가져가지 못한 속성의 이름을 알려 준다. 여러 기록이면 기록마다 부른다.', inputSchema: { type: 'object', properties: { id: { type: 'string', description: '옮길 기록의 id' }, kind: { type: 'string', description: '옮겨 갈 종류의 이름이나 id' } }, required: ['id', 'kind'] } },
  { name: 'set_cover', description: '그림 주소(https)의 그림을 받아 기록의 표지로 붙인다. 표지가 있는 종류(영화, 책, 음악)는 표지를 바꾸고, 그 밖의 종류는 사진으로 덧붙인다. 그림 주소는 find_cover가 준 것을 쓴다.', inputSchema: { type: 'object', properties: { id: { type: 'string', description: '기록 id' }, image_url: { type: 'string', description: 'https로 시작하는 그림 주소' } }, required: ['id', 'image_url'] } },
];
const findKind = (kinds: Map<string, Kind>, q: string) => kinds.get(q) || [...kinds.values()].find(k => k.name === q);
// recs를 주면 관계 속성의 값(제목이나 id)을 가리킬 종류의 기록 id로 바꾼다. 찾지 못한 제목은 이유와 함께 거절한다
function toProps(kind: Kind, input: Record<string, any> = {}, recs: Rec[] = [], kinds?: Map<string, Kind>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [name, v] of Object.entries(input)) { const p = kind.props.find(x => x.name === name || x.key === name); if (!p) throw new Error(`${kind.name}에는 "${name}" 속성이 없습니다. 있는 속성: ${kind.props.map(x => x.name).join(', ')}`);
    if (p.type === 'rel') { const want = (Array.isArray(v) ? v : String(v ?? '').split(/\s*,\s*/)).map(x => String(x).trim()).filter(Boolean), pool = recs.filter(r => r.kind === p.to);
      const ids = want.map(t => pool.find(r => r.id === t)?.id || pool.find(r => r.title.trim() === t)?.id); const miss = want.filter((_, i) => !ids[i]);
      if (miss.length) throw new Error(`${p.name}에 넣을 ${kinds?.get(p.to || '')?.name || '가리킬 종류의'} 기록을 찾지 못했습니다: ${miss.join(', ')}. 제목이나 id를 확인해 주세요.`);
      out[p.key] = p.many ? [...new Set(ids)] : ids.slice(0, 1); continue; }
    out[p.key] = p.type === 'tags' ? (Array.isArray(v) ? v.map(String) : String(v).split(/\s*,\s*/).filter(Boolean)) : p.type === 'number' || p.type === 'rating' ? (v == null || v === '' ? null : Number(v)) : p.type === 'check' ? !!v : v; }
  return out;
}
/* ---------- 표지 찾기 ---------- */
const UA = { 'User-Agent': 'jachwi/0.1 (personal record app)', Accept: 'application/json' };
const getJson = async (url: string): Promise<any> => { try { const c = new AbortController(), tm = setTimeout(() => c.abort(), 8000); const r = await fetch(url, { headers: UA, signal: c.signal }); clearTimeout(tm); return r.ok ? await r.json() : null; } catch { return null; } };
interface Cover { 출처: string; 제목: string; 만든사람?: string; 연도?: string | number; 그림주소: string }
async function wikiCovers(lang: string, q: string): Promise<Cover[]> {
  const base = `https://${lang}.wikipedia.org/w/api.php?action=query&format=json&origin=*&`;
  const j = await getJson(base + `generator=search&gsrsearch=${encodeURIComponent(q)}&gsrlimit=4&prop=pageimages|langlinks&piprop=original&pilicense=any&lllang=en&lllimit=4`);
  const pages: any[] = Object.values(j?.query?.pages || {}).sort((x: any, y: any) => x.index - y.index), out: Cover[] = [];
  for (const p of pages) {
    if (p.original?.source) out.push({ 출처: `위키백과(${lang})`, 제목: p.title, 그림주소: p.original.source.split('?')[0] });
    else if (lang !== 'en' && p.langlinks?.[0]?.['*']) { // 한국어판에는 포스터가 없는 일이 많아 영어판 문서의 그림을 본다
      const e = await getJson(`https://en.wikipedia.org/w/api.php?action=query&format=json&origin=*&titles=${encodeURIComponent(p.langlinks[0]['*'])}&prop=pageimages&piprop=original&pilicense=any`);
      const ep: any = Object.values(e?.query?.pages || {})[0];
      if (ep?.original?.source) out.push({ 출처: '위키백과(en)', 제목: `${p.title} (${ep.title})`, 그림주소: ep.original.source.split('?')[0] });
    }
  }
  return out;
}
async function findCover(a: { title: string; original_title?: string; creator?: string; kind: string }): Promise<Cover[]> {
  const kind = /영화|movie|film/i.test(a.kind) ? 'movie' : /책|book/i.test(a.kind) ? 'book' : /음악|음반|music|album/i.test(a.kind) ? 'music' : 'etc';
  const names = [a.title, a.original_title].filter(Boolean) as string[], jobs: Promise<Cover[]>[] = [];
  const itunes = async (term: string, media: string, entity: string, country: string): Promise<Cover[]> => ((await getJson(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&country=${country}&media=${media}&entity=${entity}&limit=4`))?.results || []).filter((x: any) => x.artworkUrl100)
    .map((x: any) => ({ 출처: 'iTunes', 제목: x.collectionName || x.trackName, 만든사람: x.artistName, 연도: String(x.releaseDate || '').slice(0, 4), 그림주소: String(x.artworkUrl100).replace(/\/\d+x\d+bb\./, '/600x600bb.') }));
  for (const n of names) {
    if (kind === 'movie') { jobs.push(wikiCovers('ko', n + ' 영화'), wikiCovers('en', n + ' film'), itunes(n, 'movie', 'movie', 'kr'), itunes(n, 'movie', 'movie', 'us')); }
    else if (kind === 'music') { const term = [n, a.creator].filter(Boolean).join(' '); jobs.push(itunes(term, 'music', 'album', 'kr'), itunes(term, 'music', 'album', 'us')); }
    else if (kind === 'book') {
      jobs.push((async () => ((await getJson(`https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent('intitle:' + n + (a.creator ? ' inauthor:' + a.creator : ''))}&maxResults=4&country=KR`))?.items || []).filter((x: any) => x.volumeInfo?.imageLinks?.thumbnail)
        .map((x: any) => ({ 출처: 'Google Books', 제목: x.volumeInfo.title, 만든사람: (x.volumeInfo.authors || []).join(', '), 연도: String(x.volumeInfo.publishedDate || '').slice(0, 4), 그림주소: String(x.volumeInfo.imageLinks.thumbnail).replace(/^http:/, 'https:').replace('&edge=curl', '') })))());
      jobs.push((async () => ((await getJson(`https://openlibrary.org/search.json?title=${encodeURIComponent(n)}&limit=4&fields=title,author_name,first_publish_year,cover_i`))?.docs || []).filter((x: any) => x.cover_i)
        .map((x: any) => ({ 출처: 'Open Library', 제목: x.title, 만든사람: (x.author_name || []).join(', '), 연도: x.first_publish_year, 그림주소: `https://covers.openlibrary.org/b/id/${x.cover_i}-L.jpg` })))());
    } else jobs.push(wikiCovers('ko', n), wikiCovers('en', n));
  }
  const seen = new Set<string>();
  return (await Promise.all(jobs)).flat().filter(c => !/\.svg$/i.test(c.그림주소) && !seen.has(c.그림주소) && !!seen.add(c.그림주소)).slice(0, 12);
}
async function setCover(env: Env, r: Rec, kind: Kind | undefined, imageUrl: string): Promise<string> {
  if (!/^https:\/\//i.test(imageUrl)) throw new Error('그림 주소는 https로 시작해야 합니다.');
  const res = await fetch(imageUrl, { headers: { 'User-Agent': UA['User-Agent'] } });
  const type = (res.headers.get('Content-Type') || '').split(';')[0];
  if (!res.ok) throw new Error(`그림을 받지 못했습니다(${res.status}). 다른 후보로 해 보세요.`);
  if (!/^image\/(jpeg|png|webp|gif)$/.test(type)) throw new Error(`그림 파일이 아닙니다(${type || '형식 모름'}). 다른 후보로 해 보세요.`);
  const buf = await res.arrayBuffer();
  if (buf.byteLength > 8 * 1024 * 1024) throw new Error('그림이 너무 큽니다(8MB 초과). 다른 후보로 해 보세요.');
  const id = crypto.randomUUID(), now = Date.now();
  for (const size of ['full', 'thumb']) await env.BLOBS.put(`${id}/${size}`, buf, { httpMetadata: { contentType: type } });
  const isCover = kind?.cover === 'poster' || kind?.cover === 'square';
  const n: Rec = { ...r, photos: isCover ? [id, ...r.photos.slice(1)] : [...r.photos, id], updatedAt: now, cAt: now };
  await upsert(env, [{ type: 'rec', id: n.id, doc: n, updatedAt: now }]);
  return `"${r.title}"에 ${isCover ? '표지를' : '사진을'} 붙였습니다(${Math.round(buf.byteLength / 1024)}KB).`;
}

/* ---------- 링크 읽기 ---------- */
const BROWSER = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36', 'Accept-Language': 'ko-KR,ko;q=0.9,en;q=0.6', Accept: 'text/html,application/xhtml+xml' };
// 이 맥이나 집 안 네트워크의 주소는 읽지 않는다(웹의 글이 클로드를 꾀어 안쪽 주소를 읽게 하는 일을 막는다)
const innerHost = (h: string) => /^(localhost|.*\.local|.*\.internal|.*\.lan)$/i.test(h) || /^(127\.|10\.|192\.168\.|169\.254\.|0\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.includes(':') || h.startsWith('[') || !h.includes('.');
async function getPage(start: string): Promise<{ html: string; url: string }> {
  let url = start;
  for (let hop = 0; hop < 5; hop++) {
    const u = new URL(url); if (!/^https?:$/.test(u.protocol) || innerHost(u.hostname)) throw new Error('읽을 수 없는 주소입니다. 공개된 웹 주소만 읽습니다.');
    const c = new AbortController(), tm = setTimeout(() => c.abort(), 12000), res = await fetch(url, { headers: { ...BROWSER, ...(/youtube\.com$/.test(u.hostname) ? { Cookie: 'CONSENT=YES+1; SOCS=CAI' } : {}) }, redirect: 'manual', signal: c.signal }).finally(() => clearTimeout(tm));
    if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) { url = new URL(res.headers.get('Location')!, url).toString(); continue; }
    if (!res.ok) throw new Error(`주소를 읽지 못했습니다(${res.status}).`);
    if (!/html|text|json/.test(res.headers.get('Content-Type') || 'text/html')) throw new Error('글이 아닌 파일입니다.');
    return { html: (await res.text()).slice(0, 3_000_000), url };
  }
  throw new Error('주소가 너무 여러 번 다른 곳으로 넘어갑니다.');
}
const decode = (t: string) => t.replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const metaOf = (html: string, key: string) => { const m = html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*content=["']([^"']*)["']`, 'i')) || html.match(new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${key}["']`, 'i')); return m ? decode(m[1]).trim() : ''; };
// 문서 안의 "열쇠":"글" 꼴에서 글을 꺼낸다(유튜브의 영상 설명)
function jsonStringAt(html: string, key: string): string {
  const i = html.indexOf(`"${key}":"`); if (i < 0) return ''; const a = i + key.length + 3; let j = a + 1;
  while (j < html.length && html[j] !== '"') j += html[j] === '\\' ? 2 : 1;
  try { return JSON.parse(html.slice(a, j + 1)); } catch { return ''; }
}
const bodyText = (html: string) => decode(html.replace(/<(script|style|noscript|svg|header|footer|nav|iframe|button|select)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/dd|\/dt)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0\u200b]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
// 레시피 사이트가 문서에 넣어 두는 구조화된 정보(JSON-LD의 Recipe)
function ldRecipe(html: string): string {
  const out: string[] = [], walk = (x: any) => { if (!x || typeof x !== 'object') return; if (Array.isArray(x)) { x.forEach(walk); return; }
    if ([x['@type']].flat().includes('Recipe')) { const steps = [x.recipeInstructions].flat().flatMap((s: any) => typeof s === 'string' ? [s] : s?.itemListElement ? s.itemListElement.map((y: any) => y?.text || '') : [s?.text || '']).map((t: string) => decode(String(t).replace(/<[^>]+>/g, ' ')).trim()).filter(Boolean);
      out.push([`요리 이름: ${x.name || ''}`, x.recipeYield ? `분량: ${[x.recipeYield].flat().join(', ')}` : '', x.totalTime || x.cookTime ? `시간: ${x.totalTime || x.cookTime}` : '', `재료: ${[x.recipeIngredient || []].flat().map((t: any) => decode(String(t))).join(', ')}`, `순서:\n${steps.map((t: string, i: number) => `${i + 1}. ${t}`).join('\n')}`].filter(Boolean).join('\n')); }
    if (x['@graph']) walk(x['@graph']); };
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) { try { walk(JSON.parse(m[1].trim())); } catch { /* 깨진 묶음은 건너뛴다 */ } }
  return out.join('\n\n');
}
async function readLink(raw: string): Promise<string> {
  let url: URL; try { url = new URL(String(raw).trim()); } catch { throw new Error('주소의 모양이 맞지 않습니다.'); }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const yt = host === 'youtu.be' ? url.pathname.slice(1).split('/')[0] : host === 'youtube.com' ? url.searchParams.get('v') || url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1] || '' : '';
  if (yt) {
    const { html } = await getPage(`https://www.youtube.com/watch?v=${yt}&hl=ko`), desc = jsonStringAt(html, 'shortDescription'), title = jsonStringAt(html, 'title') || metaOf(html, 'og:title'), by = jsonStringAt(html, 'author') || jsonStringAt(html, 'ownerChannelName');
    return [`종류: 유튜브 영상`, `제목: ${title || '(읽지 못함)'}`, `채널: ${by || '(읽지 못함)'}`, `대표 그림: https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, '', '[영상 설명]', desc || '(영상 설명이 비었거나 읽지 못했다)', '', '영상에서 말로만 설명한 내용은 읽을 수 없다. 영상 설명에 재료와 조리 순서가 없으면 레시피를 지어내지 않는다.'].join('\n');
  }
  const nb = host === 'blog.naver.com' ? (url.searchParams.get('blogId') && url.searchParams.get('logNo') ? [url.searchParams.get('blogId'), url.searchParams.get('logNo')] : url.pathname.match(/^\/([\w-]+)\/(\d+)/)?.slice(1)) : null;
  const { html, url: at } = await getPage(nb ? `https://m.blog.naver.com/${nb[0]}/${nb[1]}` : url.toString());
  const title = decode(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim() || metaOf(html, 'og:title'), img = metaOf(html, 'og:image'), ld = ldRecipe(html), text = bodyText(html.replace(/^[\s\S]*?<body[^>]*>/i, ''));
  return [`주소: ${at}`, `제목: ${title || '(읽지 못함)'}`, ...(img && /^https:/.test(img) ? [`대표 그림: ${img}`] : []), ...(ld ? ['', '[구조화된 레시피 정보]', ld] : []), '', '[본문]', text.slice(0, 12000) || '(본문을 읽지 못했다. 화면을 그린 뒤에야 글이 나오는 곳일 수 있다)'].join('\n');
}
const b64 = (buf: ArrayBuffer) => { const u = new Uint8Array(buf); let t = ''; for (let i = 0; i < u.length; i += 0x8000) t += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(t); };

type ToolOut = string | { content: any[] };
async function callTool(env: Env, name: string, a: any): Promise<ToolOut> {
  if (name === 'read_link') return readLink(a.url);
  if (name === 'get_photo') {
    const id = String(a.photo_id || ''); if (!/^[\w-]+$/.test(id)) throw new Error('사진 id의 모양이 맞지 않습니다.');
    const o = await env.BLOBS.get(`${id}/${a.size === 'thumb' ? 'thumb' : 'full'}`); if (!o) throw new Error('그 id의 사진이 없습니다. 사진이 아직 서버에 올라오지 않았을 수 있습니다.');
    const buf = await o.arrayBuffer(); return { content: [{ type: 'image', data: b64(buf), mimeType: o.httpMetadata?.contentType || 'image/jpeg' }, { type: 'text', text: `사진 ${id} (${Math.round(buf.byteLength / 1024)}KB)` }] };
  }
  const { recs, kinds, holidays, settings } = await loadAll(env), byId = new Map(recs.map(r => [r.id, r])), titleOf = (id: string) => byId.get(id)?.title;
  if (name === 'add_handwriting') {
    const T = kstToday(), now = Date.now(), hidden = prefsOf(settings).hidden, trayOn = shownIn('inbox', hidden) && !kinds.get('inbox')?.hidden;
    const ks = HAND_TO.map(id => kinds.get(id)).filter((k): k is Kind => !!k && !k.hidden && shownIn(k.id, hidden)).map(k => ({ id: k.id, name: k.name }));
    // 일기와 수신함 항목에 붙일 사진은 서버에 올라와 있는 것만 받는다
    const ids = new Set<string>(), have = new Set<string>(); for (const x of [...(Array.isArray(a.diary) ? a.diary : []), ...(Array.isArray(a.inbox) ? a.inbox : [])]) for (const p of Array.isArray(x?.사진) ? x.사진 : x?.사진 ? [x.사진] : []) if (typeof p === 'string' && /^[\w-]{8,}$/.test(p)) ids.add(p);
    for (const p of [...ids].slice(0, 24)) if (await env.BLOBS.head(`${p}/full`)) have.add(p);
    const plan = handwritingPlan(a, { today: T, diaries: recs.filter(r => r.kind === 'diary'), inbox: recs.filter(r => r.kind === 'inbox'), kinds: ks, photoOk: id => have.has(id) });
    if (!plan.add.length && !plan.fix.length && !plan.skipped.length) throw new Error('넣을 것이 없습니다. diary에는 날짜(YYYY-MM-DD)와 본문을, inbox에는 글을 넣어 주세요. 같은 글이 이미 들어 있으면 다시 넣지 않습니다.');
    // 수신함을 꺼 둔 사람에게는 임시 메모로 넣는다(제안은 붙이지 않는다)
    const put: Rec[] = [...plan.add.map((x, i): Rec => { const kind = x.kind === 'inbox' && !trayOn ? 'note' : x.kind, props = kind === x.kind ? x.props : { stage: '임시', date: x.props.date, tags: ['손글씨', '클로드'] };
      return { id: crypto.randomUUID(), kind, title: x.title, body: x.body, props: { ...blankProps(kinds.get(kind)), ...props }, photos: x.photos, createdAt: now + i, updatedAt: now, cAt: now, owner: 'claude', space: 'home' }; }),
      ...plan.fix.map(f => ({ ...recs.find(r => r.id === f.id)!, body: f.body, photos: f.photos, updatedAt: now, cAt: now }))];
    await upsert(env, put.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })));
    return handwritingReport(plan) + (plan.inbox && !trayOn ? ' 수신함이 꺼져 있어 임시 메모로 넣었습니다.' : '');
  }
  if (name === 'add_foods') {
    const T = kstToday(), now = Date.now(), put: Rec[] = [], made: string[] = [], fixed: string[] = [], guessed: string[] = [];
    for (const x of (Array.isArray(a.items) ? a.items : []).slice(0, 80)) {
      const title = String(x?.이름 || '').trim(); if (!title) continue;
      const qty = x.수량 != null && x.수량 !== '' && Number.isFinite(Number(x.수량)) ? Number(x.수량) : null, date = /^\d{4}-\d{2}-\d{2}$/.test(String(x.유통기한 || '')) ? String(x.유통기한) : null, old = x.기존id ? recs.find(r => r.id === x.기존id && r.kind === 'food') : undefined;
      if (old) { put.push({ ...old, props: { ...old.props, ...(qty != null ? { qty } : {}), ...(x.단위 ? { unit: String(x.단위) } : {}), ...(date ? { date, est: false } : {}), ...(x.보관 && ['냉장', '냉동', '실온'].includes(x.보관) ? { store: x.보관 } : {}), state: '있음' }, updatedAt: now, cAt: now }); fixed.push(old.title); continue; }
      const props = foodProps(title, { cat: x.분류, store: x.보관, qty, unit: x.단위 ? String(x.단위) : null, date }, T);
      put.push({ id: crypto.randomUUID(), kind: 'food', title, body: '', props, photos: [], createdAt: now + put.length, updatedAt: now, owner: 'claude', space: 'home' }); made.push(title); if (props.est) guessed.push(title);
    }
    if (!put.length) throw new Error('등록할 재료가 없습니다. items에 이름을 넣어 주세요.');
    await upsert(env, put.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })));
    return `새로 등록 ${made.length}개${made.length ? `(${made.join(', ')})` : ''}, 수정 ${fixed.length}개${fixed.length ? `(${fixed.join(', ')})` : ''}.${guessed.length ? ` 유통기한을 평균 보관일로 추정한 재료: ${guessed.join(', ')}.` : ''}`;
  }
  if (name === 'get_relations' || name === 'find_by_name') {
    const live = recs.filter(r => r.kind !== 'stress'), lim = Math.max(1, Math.min(100, Number(a.limit) || 20)), kn = (id: string) => kinds.get(id)?.name || id;
    const item = (r: Rec) => ({ id: r.id, 종류: kn(r.kind), 제목: r.title, ...(typeof r.props.date === 'string' && r.props.date ? { 날짜: r.props.date } : {}) });
    const ni = nameIndex(live, kinds, prefsOf(settings).alias);
    if (name === 'get_relations') {
      const r = live.find(x => x.id === a.id); if (!r) throw new Error('그 id의 기록이 없습니다.');
      const ix = relationIndex(live, kinds, linkIndex(live), { today: kstToday(), weekStart: prefsOf(settings).weekStart }, prefsOf(settings).alias), groups = new Map<string, { 관계: string; 방향: string; 기록: Rec[] }>();
      for (const x of relationsOf(ix, r.id)) { const o = ix.byId.get(x.id), t = ix.types.get(x.type); if (!o || !t) continue; const k = x.type + '|' + x.dir; let g = groups.get(k); if (!g) groups.set(k, g = { 관계: t.name, 방향: x.dir === 'out' ? '가리킴' : '가리켜짐', 기록: [] }); if (!g.기록.some(y => y.id === o.id)) g.기록.push(o); }
      const names = ni.fields.filter(f => f.kind === r.kind).flatMap(f => { const v = r.props[f.key]; return (Array.isArray(v) ? v : v ? [v] : []).map(x => ({ 칸: f.name, 이름: String(x), 구분: f.place ? '장소' : '사람' })); });
      const depth = Math.max(1, Math.min(REACH_MAX, Math.round(Number(a.depth) || 1)));
      if (depth > 1) { // 여러 단계: 경로와 함께. 종류를 주면 그 종류만(사람 이름, 장소 이름도 고를 수 있다)
        const want = a.kind ? String(a.kind).trim() : '', wk = want ? findKind(kinds, want) : undefined; if (want && !wk && !/^(사람|장소)\s*이름$/.test(want)) throw new Error(`"${want}" 종류가 없습니다. list_kinds로 확인해 주세요.`);
        const hit = reach(ix, r.id, { depth, names: ni, alias: prefsOf(settings).alias, max: 4000 }).filter(x => wk ? ix.byId.get(x.id)?.kind === wk.id : want ? isNameNode(x.id) && nameOfNode(x.id).place === want.startsWith('장소') : true);
        const lim2 = Math.max(1, Math.min(100, Number(a.limit) || 40)), one = (x: { id: string; depth: number; path: any[] }) => ({ ...(isNameNode(x.id) ? { 이름: nameOfNode(x.id).name, 구분: nameOfNode(x.id).place ? '장소 이름' : '사람 이름' } : item(ix.byId.get(x.id)!)), 단계: x.depth, 경로: pathText(ix, r.id, x.path, kinds) });
        return JSON.stringify({ 기록: item(r), 단계: depth, ...(want ? { 종류: wk?.name || want } : {}), 전체: hit.length, 보여준수: Math.min(lim2, hit.length), 찾은기록: hit.sort((p, q) => p.depth - q.depth).slice(0, lim2).map(one), 안내: '경로의 →는 앞 기록이 뒤 기록을 가리키는 관계, ←는 뒤 기록이 앞 기록을 가리키는 관계다. 괄호 안이 관계 이름이다.' }, null, 1);
      }
      return JSON.stringify({ 기록: item(r), 관계: [...groups.values()].map(g => ({ 관계: g.관계, 방향: g.방향, 전체: g.기록.length, 기록: g.기록.slice(0, lim).map(item) })), 사람과장소: names }, null, 1);
    }
    const q = String(a.name || '').trim(); if (!q) throw new Error('이름을 넣어 주세요.');
    const canon = prefsOf(settings).alias[q] || q, e = ni.people.get(canon) || ni.places.get(canon), names = [canon, ...(e?.alias || [])];
    const same = sameNamed(live, names), skip = new Set([...(e?.refs.map(x => x.rec.id) || []), ...same.map(r => r.id)]), ment = nameMentions(live, names, skip);
    const all = [...ni.people.keys(), ...ni.places.keys()];
    if (!e && !same.length && !ment.length) return JSON.stringify({ 이름: canon, 전체: 0, 비슷한이름: similarNames(canon, all).slice(0, 10), 안내: '그 이름이 나오는 기록이 없습니다.' }, null, 1);
    return JSON.stringify({ 이름: canon, 구분: e ? (e.place ? '장소' : '사람') : '알 수 없음', 함께보는이름: e?.alias || [], ...(e?.rec ? { 이름의기록: { ...item(e.rec), 속성: brief(e.rec, kinds, titleOf).속성, 본문: e.rec.body.slice(0, 600) } } : {}), 같은이름의기록: same.map(item),
      칸별: e ? entityGroups(e, ni.fields).map(g => ({ 칸: `${kn(g.field.kind)} ${g.field.name}`, 전체: g.recs.length, 기록: g.recs.slice(0, lim).map(item) })) : [],
      본문언급: { 전체: ment.length, 기록: ment.slice(0, lim).map(item) }, 비슷한이름: similarNames(canon, all).slice(0, 5) }, null, 1);
  }
  // 기록 안의 표: 표 종류마다 쓰는 기록(부모)과 기록마다의 줄 수
  const tableUse = (): Map<string, { id: string; 제목: string; 줄수: number }[]> => { const cix = childIndex(recs, kinds), m = new Map<string, { id: string; 제목: string; 줄수: number }[]>();
    for (const r of recs) if (!r.deleted && !kinds.get(r.kind)?.sub) for (const e of tablesOf(r, cix, kinds)) if (!e.linked) { let a = m.get(e.id); if (!a) m.set(e.id, a = []); a.push({ id: r.id, 제목: r.title, 줄수: cix.get(r.id)?.get(e.id)?.length || 0 }); }
    return m; };
  // 보기 설정: 대상을 찾고 값을 검사한 뒤 종류 정의의 보기 설정만 바꾼다(기록은 건드리지 않는다)
  // 선택지 더하기와 가계부의 분류 규칙(2026-12-01, 사용자 요청: 앱 안의 클로드가 설정도 바꿀 수 있게). 더하기만 하고 지우거나 이름을 바꾸지 않으며 기록은 고치지 않는다
  if (name === 'add_options') {
    const k = findKind(kinds, String(a.kind || '')); if (!k || k.hidden) throw new Error(`"${a.kind}" 종류가 없습니다. list_kinds로 이름을 확인해 주세요.`);
    const p = k.props.find(x => x.name === a.prop || x.key === a.prop); if (!p || p.type !== 'select' || p.from) throw new Error(`"${a.prop}"은 ${k.name}에서 선택지를 더할 수 있는 선택 속성이 아닙니다. 선택 속성: ${k.props.filter(x => x.type === 'select' && !x.from).map(x => x.name).join(', ') || '없음'}`);
    const want = [...new Set((Array.isArray(a.options) ? a.options : []).map((o: unknown) => String(o ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, 10) as string[]; if (!want.length) throw new Error('options에 더할 선택지를 주세요.');
    const have = p.options || [], fresh = want.filter(o => !have.includes(o)); if (!fresh.length) return `${k.name}의 ${p.name}에 이미 있는 선택지입니다: ${want.join(', ')}`;
    let list = have; for (const o of fresh) list = withKindOption({ ...p, options: list }, o);
    if (list.length > 60) throw new Error('선택지는 60개까지 둘 수 있습니다.');
    const e = setKindOptions(k, p.key, list); if ('error' in e) throw new Error(e.error);
    const now = Date.now(); await upsert(env, [{ type: 'kind', id: k.id, doc: { ...e, updatedAt: now }, updatedAt: now }]);
    return `${k.name}의 ${p.name}에 선택지를 더했습니다: ${fresh.join(', ')}. 기록은 바꾸지 않았습니다. 앱에는 다음에 맞출 때(길어도 20초 안) 나타납니다.`;
  }
  if (name === 'set_spend_rule') {
    const clean = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim(), w = clean(a.word); if (w.length < 2 || w.length > 20) throw new Error('word는 가맹점 이름에 들어 있는 말로 2자에서 20자까지 주세요.');
    const cur = prefsOf(settings).spendRules, same = (r: SpendRule) => r.w.toLowerCase() === w.toLowerCase(), now = Date.now();
    const put = (list: SpendRule[]) => upsert(env, [{ type: 'settings', id: 'settings', doc: { ...(settings || {}), spendRules: list, updatedAt: now }, updatedAt: now }]);
    if (a.remove === true) { if (!cur.some(same)) return `"${w}" 규칙이 없습니다. 지금 있는 규칙: ${cur.map(r => `${r.w}(${r.cat})`).join(', ') || '없음'}`; await put(cur.filter(r => !same(r))); return `"${w}" 규칙을 지웠습니다. 이미 있는 지출은 바꾸지 않았습니다.`; }
    const cat = clean(a.category); if (!cat || cat.length > 30) throw new Error('category에 분류를 주세요(30자까지).');
    const tags = [...new Set((Array.isArray(a.tags) ? a.tags : []).map(clean).filter(Boolean))].slice(0, 5) as string[];
    if (!cur.some(same) && cur.length >= SPEND_RULE_MAX) throw new Error(`분류 규칙은 ${SPEND_RULE_MAX}개까지 둘 수 있습니다. 쓰지 않는 규칙을 먼저 지워 주세요.`);
    const mk = kinds.get('money'), cp = mk?.props.find(x => x.key === 'cat'); let added = false;
    if (mk && cp && !(cp.options || []).includes(cat)) { const e = setKindOptions(mk, 'cat', withKindOption(cp, cat)); if ('error' in e) throw new Error(e.error); await upsert(env, [{ type: 'kind', id: mk.id, doc: { ...e, updatedAt: now }, updatedAt: now }]); added = true; }
    await put(spendRulesOf([...cur.filter(r => !same(r)), { w, cat, ...(tags.length ? { tags } : {}) }]));
    const hit = recs.filter(r => r.kind === 'money' && r.props.flow !== '수입' && spendRuleFor(r.title, [{ w, cat }]) && r.props.cat !== cat).length;
    return `가계부의 분류 규칙을 정했습니다: 가맹점 이름에 "${w}"가 들어 있으면 ${cat} 분류${tags.length ? `, 태그 ${tags.join(', ')}` : ''}. ${added ? `분류 선택지에 ${cat}을 더했습니다. ` : ''}카드 문자와 카드 내역 파일로 앞으로 들어오는 지출에 적용됩니다. 이미 있는 지출 가운데 이름에 "${w}"가 들어 있고 분류가 다른 것은 ${hit}건이며 바꾸지 않았습니다${hit ? '(사용자가 원하면 update_record로 고친다)' : ''}.`;
  }
  if (name === 'set_view') {
    const cix = childIndex(recs, kinds), t = findViewTarget(a, recs, kinds, cix); if ('error' in t) throw new Error(t.error);
    const views = targetViews(t, recs.some(r => r.kind === t.kind.id && r.photos?.length)), c = checkSetView(a, t, views); if ('error' in c) throw new Error(c.error);
    const now = Date.now(), k = { ...withTv(t.kind, c, now), updatedAt: now }; await upsert(env, [{ type: 'kind', id: k.id, doc: k, updatedAt: now }]);
    const what = lensParts({ filters: c.lens?.filters || [], sort: c.lens?.sort || null, ...(c.v ? { view: c.v } : {}), ...(c.by ? { by: c.by } : {}), ...(c.date ? { date: c.date } : {}) }, k.props, id => kinds.get(id)?.name, titleOf).join(', ') || (c.lens ? '필터와 정렬 지움' : '');
    const n = k.sub ? sharedCount(k.id, recs, cix, id => byId.has(id)) : 0;
    return `${t.parent ? `"${t.parent.title || '제목 없음'}" 기록의 ` : ''}${k.name} ${k.sub || t.linked ? '표' : '종류'}의 보기를 정했습니다: ${what}. ${k.sub ? (n > 1 ? `같은 칸 구성을 쓰는 기록 ${n}건의 표에 함께 적용됩니다. ` : '') : t.linked ? '이 종류의 종류 화면과 연결된 기록 보기가 다음에 열 때 한 번 따릅니다. ' : '각 기기가 다음에 이 종류 화면을 열 때 한 번 따릅니다. '}기록은 바꾸지 않았습니다. 앱에는 다음에 맞출 때(길어도 20초 안) 나타납니다. 지금 보기 설정: ${JSON.stringify(tvBrief(k, views, !k.sub && !t.linked))}`;
  }
  if (name === 'list_kinds') { const use = tableUse(), pics = new Set(recs.filter(r => r.photos?.length).map(r => r.kind)); return JSON.stringify([...kinds.values()].filter(k => k.id !== 'stress' && !k.hidden).map(k => ({ id: k.id, 이름: k.name, 묶음: k.group, 기록수: recs.filter(r => r.kind === k.id).length, ...(k.sub ? { 표: true, 쓰는기록: use.get(k.id) || [], 안내: '기록 안의 표다. 줄을 더하려면 create_record에 kind로 이 id를, parent로 쓰는기록의 id를 준다. 보기를 바꾸려면 set_view에 parent로 쓰는기록의 id를 준다.' } : {}), ...(k.id !== 'ask' ? { 보기: tvBrief(k, targetViews({ kind: k, linked: false }, pics.has(k.id)), !k.sub) } : {}), 속성: k.props.map(p => ({ 이름: p.name, 유형: p.type, ...(p.options ? { 선택지: p.options } : {}), ...(p.type === 'rel' ? { 가리키는종류: kinds.get(p.to || '')?.name || p.to, 여럿: !!p.many, 값: '가리킬 기록의 제목이나 id' } : {}) })), ...(k.formulas?.length ? { 수식칸: k.formulas.map(f => f.name) } : {}) })), null, 1); }
  if (name === 'search_records') {
    let list = recs.filter(r => r.kind !== 'stress');
    // 지식: 지식 표와 같은 줄(계산 칸 포함)에서 찾는다
    if (a.kind === KNOW_NAME || a.kind === KNOW_ID || a.kind === '지식 표') {
      const lens = a.view ? knowLens(a.view) : undefined; if (a.view && !lens) throw new Error(`"${a.view}" 보기가 없습니다. 고를 수 있는 보기: ${KNOW_LENSES.map(l => l.name).join(', ')}`);
      const p = prefsOf(settings), lx = linkIndex(list), rel = relationIndex(list, kinds, lx, { today: kstToday(), weekStart: p.weekStart }, p.alias);
      let rows = knowRows(list, { rel, moved: movedSet(lx), revisit: p.revisit, dayOf: t => new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10) }).rows.filter(r => r.props.para !== '보관');
      if (lens) rows = applyFilters(rows, lens.filters, { today: kstToday(), weekStart: p.weekStart, props: knowProps(kinds) });
      if (a.date_from) rows = rows.filter(r => r.props.date && r.props.date >= a.date_from);
      if (a.date_to) rows = rows.filter(r => r.props.date && r.props.date <= a.date_to);
      if (a.query) rows = search(rows, String(a.query));
      rows = lens?.sort ? rows.sort((x, y) => String(y.props[lens.sort!.key] || '').localeCompare(String(x.props[lens.sort!.key] || ''))) : rows.sort((x, y) => y.updatedAt - x.updatedAt);
      const lim = Math.max(1, Math.min(100, Number(a.limit) || 20)), src = new Map(list.map(r => [r.id, r]));
      return JSON.stringify({ 전체: rows.length, 보여준수: Math.min(lim, rows.length), ...(lens ? { 보기: lens.name } : {}), 기록: rows.slice(0, lim).map(r => ({ ...brief(src.get(r.id) || r, kinds, titleOf), 지식: { 읽기상태: r.props.status ?? null, 연결수: r.props[K_OUT], 가리켜진수: r.props[K_IN], 메모로옮김: r.props[K_MOVED], 다시보기: r.props[K_RV], 추가한날: r.props[K_ADDED] } })) }, null, 1);
    }
    if (a.kind) { const k = findKind(kinds, a.kind); if (!k) throw new Error(`"${a.kind}" 종류가 없습니다. list_kinds로 확인해 주세요.`); list = list.filter(r => r.kind === k.id); }
    if (a.date_from) list = list.filter(r => r.props.date && r.props.date >= a.date_from);
    if (a.date_to) list = list.filter(r => r.props.date && r.props.date <= a.date_to);
    if (a.query) list = search(list, String(a.query));
    list = list.sort((x, y) => y.updatedAt - x.updatedAt);
    const lim = Math.max(1, Math.min(100, Number(a.limit) || 20));
    return JSON.stringify({ 전체: list.length, 보여준수: Math.min(lim, list.length), 기록: list.slice(0, lim).map(r => ({ ...brief(r, kinds, titleOf), ...(kinds.get(r.kind)?.sub ? { 속한기록: { id: parentOf(r), 자리: rowPlace(r, id => byId.get(id), kinds) } } : {}) })) }, null, 1);
  }
  if (name === 'get_record') { const r = recs.find(x => x.id === a.id); if (!r) throw new Error('그 id의 기록이 없습니다.'); const made = r.kind === 'meeting' ? fromMeeting(recs, r.id) : [];
    // 기록 안의 표: 부모를 열면 표마다 줄을 요약하고, 줄을 열면 속한 기록을 앞에 적는다
    const cix = kinds.get(r.kind)?.sub ? null : childIndex(recs, kinds), tbs = cix ? tablesOf(r, cix, kinds) : [];
    const head = kinds.get(r.kind)?.sub ? `(기록 안의 표의 줄이다: ${rowPlace(r, id => byId.get(id), kinds)}, 속한 기록 id ${parentOf(r) || '없음'})\n\n` : '';
    const tables = tbs.map(e => e.linked ? `\n## 표: ${e.kind.name} (있는 종류에서 이 기록과 연결된 기록을 보는 표. get_relations에 kind로 ${e.kind.name}을 주면 찾는다)\n` : tableMarkdown(e.kind, cix!.get(r.id)?.get(e.id) || [], titleOf)).join('');
    return head + toMarkdown(r, kinds.get(r.kind), titleOf) + tables + (made.length ? `\n## 이 회의에서 나온 기록\n${made.map(x => `- ${kinds.get(x.kind)?.name || x.kind}: ${x.title} (상태 ${x.props.status || '없음'}, 담당 ${x.props.who || '없음'}, 기한 ${x.props.date || '없음'}, id ${x.id})`).join('\n')}\n` : '') + (r.kind === 'quiz' ? `\n\n## 문제\n${r.props.q || ''}\n\n(위 본문은 사용자가 적은 답과 이유다)${r.props.sol ? `\n\n## 정답\n${r.props.ans || ''}\n\n## 해설\n${r.props.sol}` : '\n\n(해설이 아직 없다)'}` : ''); }
  if (name === 'create_record') {
    const k = findKind(kinds, a.kind); if (!k) throw new Error(`"${a.kind}" 종류가 없습니다. list_kinds로 확인해 주세요.`);
    // 기록 안의 표의 줄: 부모 기록의 id를 받아 숨은 값 parent에 둔다. 부모의 표 목록에 이 표가 없으면 함께 적는다
    const host = a.parent ? recs.find(x => x.id === String(a.parent)) : undefined;
    if (k.sub && !host) throw new Error(`${k.name}은(는) 기록 안의 표입니다. parent에 이 표가 든 기록의 id를 주세요. list_kinds의 쓰는기록에서 찾을 수 있습니다.`);
    if (a.parent && !k.sub) throw new Error(`${k.name}은(는) 기록 안의 표가 아니어서 parent를 받지 않습니다.`);
    if (host && kinds.get(host.kind)?.sub) throw new Error('표의 줄 안에는 표를 두지 않습니다. 부모로는 표가 든 기록의 id를 주세요.');
    const now = Date.now(), props: Record<string, any> = {};
    for (const p of k.props) props[p.key] = p.type === 'tags' ? [] : p.type === 'check' ? false : null;
    Object.assign(props, toProps(k, a.props, recs, kinds));
    if (k.props.some(p => p.key === 'tags')) props.tags = [...new Set([...(props.tags || []), '클로드'])];
    if (k.props.some(p => p.key === 'date' && p.name === '날짜') && !props.date) props.date = kstToday();
    if (k.id === 'food') Object.assign(props, foodProps(String(a.title), { cat: props.cat, store: props.store, qty: props.qty, unit: props.unit, date: props.date, est: props.est, state: props.state }, kstToday())); // 유통기한이 없으면 평균으로 계산해 추정 표시를 남긴다
    if (host) props[PARENT] = host.id;
    const r: Rec = { id: crypto.randomUUID(), kind: k.id, title: String(a.title), body: String(a.body || ''), props, photos: [], createdAt: now, updatedAt: now, cAt: now, owner: 'claude', space: 'home' };
    const hostDoc = host && !tableIds(host).includes(k.id) ? { ...host, props: { ...host.props, [TABLES]: [...tableIds(host), k.id] }, updatedAt: now, cAt: now } : null;
    await upsert(env, [{ type: 'rec', id: r.id, doc: r, updatedAt: now }, ...(hostDoc ? [{ type: 'rec', id: hostDoc.id, doc: hostDoc, updatedAt: now }] : [])]);
    return host ? `"${host.title}" 기록의 ${k.name} 표에 "${r.title}" 줄을 만들었습니다. id: ${r.id}. 앱에는 다음에 맞출 때(길어도 20초 안) 나타납니다.` : `${k.name}에 "${r.title}" 기록을 만들었습니다. id: ${r.id}. 앱에는 다음에 맞출 때(길어도 20초 안) 나타납니다.`;
  }
  if (name === 'create_table') {
    const nm = String(a.name || '').replace(/\s+/g, ' ').trim().slice(0, 24); if (!nm) throw new Error('표 이름을 주세요.');
    const cols: any[] = Array.isArray(a.columns) ? a.columns.slice(0, 60) : []; if (!cols.length) throw new Error('칸을 하나 이상 주세요.');
    if (a.parent && a.record_title) throw new Error('parent와 record_title은 함께 줄 수 없습니다. 있는 기록 안이면 parent, 새 기록을 만들려면 record_title을 줍니다.');
    const now0 = Date.now(), newHostKind = a.record_title ? findKind(kinds, String(a.record_kind || 'artifact')) : undefined;
    if (a.record_title && (!newHostKind || newHostKind.hidden || newHostKind.sub || ['ask', 'stress', 'focus'].includes(newHostKind.id))) throw new Error(`"${a.record_kind || '자료실'}" 종류에는 기록을 만들 수 없습니다. list_kinds로 확인해 주세요.`);
    const made: Rec | undefined = newHostKind ? { id: crypto.randomUUID(), kind: newHostKind.id, title: String(a.record_title).replace(/\s+/g, ' ').trim().slice(0, 300), body: '', props: { ...blankProps(newHostKind), ...(newHostKind.props.some(p => p.key === 'tags') ? { tags: ['클로드'] } : {}) }, photos: [], createdAt: now0, updatedAt: now0, cAt: now0, owner: 'claude', space: 'home' } : undefined;
    const host = made || (a.parent ? byId.get(String(a.parent)) : undefined);
    if (a.parent && !host) throw new Error('parent의 기록이 없습니다. id를 확인해 주세요.');
    if (host && kinds.get(host.kind)?.sub) throw new Error('표의 줄 안에는 표를 두지 않습니다. 부모로는 표가 든 기록의 id를 주세요.');
    const plan: TablePlan = { t: 'table', where: host ? { t: 'newSub', parent: host.id } : { t: 'newKind' }, name: nm, title: -1, why: '', by: 'claude', cols: cols.map((c, i) => {
      const t = typeOf(c?.type); if (!t || t === 'rel') throw new Error(`${String(c?.name || `${i + 1}번째 칸`)}: 유형은 글자, 숫자, 별점, 선택, 날짜, 체크, 태그 가운데 하나로 주세요.`);
      return { i, name: String(c?.name || '').trim().slice(0, 24) || `칸 ${i + 1}`, type: t, ...(t === 'select' ? { options: (Array.isArray(c?.options) ? c.options : []).map((x: unknown) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 60) } : {}), ...(t === 'tags' ? { many: true } : {}) }; }) };
    const props = propsOf(plan), now = Date.now(), k = host ? newTableKind(nm, props, now) : newKindOf(nm, props, kinds, now);
    const hostDoc = host ? { ...host, props: { ...host.props, [TABLES]: [...tableIds(host), k.id] }, updatedAt: now, cAt: now } : null;
    await upsert(env, [{ type: 'kind', id: k.id, doc: k, updatedAt: now }, ...(hostDoc ? [{ type: 'rec', id: hostDoc.id, doc: hostDoc, updatedAt: now }] : [])]);
    return `${made ? `${newHostKind!.name}에 "${made.title}" 기록(id: ${made.id})을 만들고 그 안에 ${k.name} 표를` : host ? `"${host.title || '제목 없음'}" 기록 안에 ${k.name} 표를` : `${k.name} 종류를`} 만들었습니다. id: ${k.id}. 칸: ${props.map(p => `${p.name}(${TYPE_LABEL[p.type]})`).join(', ')}. 줄은 add_rows에 kind로 ${k.id}${host ? `, parent로 ${host.id}` : ''}를 주어 넣습니다.`;
  }
  if (name === 'add_rows') {
    const k = findKind(kinds, String(a.kind || '')); if (!k || k.hidden || k.id === 'stress' || k.id === 'ask') throw new Error(`"${a.kind}" 종류나 표가 없습니다. list_kinds로 확인해 주세요.`);
    const host = a.parent ? byId.get(String(a.parent)) : undefined;
    if (k.sub && !host) throw new Error(`${k.name}은(는) 기록 안의 표입니다. parent에 이 표가 든 기록의 id를 주세요. list_kinds의 쓰는기록에서 찾을 수 있습니다.`);
    if (a.parent && !k.sub) throw new Error(`${k.name}은(는) 기록 안의 표가 아니어서 parent를 받지 않습니다.`);
    if (host && kinds.get(host.kind)?.sub) throw new Error('표의 줄 안에는 표를 두지 않습니다.');
    const rows: any[] = Array.isArray(a.rows) ? a.rows : []; if (!rows.length) throw new Error('rows가 비었습니다.'); if (rows.length > 500) throw new Error('한 번에 500줄까지 넣습니다. 나눠서 불러 주세요.');
    const keys = k.props.slice(0, 3).map(p => p.key), have = new Map<string, number>(), now = Date.now(), docs: any[] = [], errs: string[] = []; let dup = 0;
    for (const r of recs) if (r.kind === k.id && (!host || parentOf(r) === host.id)) { const x = rowKey(r.title, r.props, keys); have.set(x, (have.get(x) || 0) + 1); }
    rows.forEach((row, i) => {
      const title = String(row?.title ?? '').replace(/\s+/g, ' ').trim().slice(0, 300); if (!title) { errs.push(`${i + 1}번째 줄: 제목이 없습니다`); return; }
      let props: Record<string, any>; try { props = { ...blankProps(k), ...toProps(k, row?.props, recs, kinds) }; } catch (e: any) { errs.push(`${i + 1}번째 줄: ${e?.message || e}`); return; }
      const key = rowKey(title, props, keys), n = have.get(key) || 0; if (n > 0) { have.set(key, n - 1); dup++; return; }
      if (k.props.some(p => p.key === 'tags')) props.tags = [...new Set([...(props.tags || []), '클로드'])];
      if (host) props[PARENT] = host.id;
      const r: Rec = { id: crypto.randomUUID(), kind: k.id, title, body: String(row?.body || ''), props, photos: [], createdAt: now + i, updatedAt: now, cAt: now, owner: 'claude', space: 'home' };
      docs.push({ type: 'rec', id: r.id, doc: r, updatedAt: now });
    });
    const n = docs.length;
    if (host && n && !tableIds(host).includes(k.id)) docs.push({ type: 'rec', id: host.id, doc: { ...host, props: { ...host.props, [TABLES]: [...tableIds(host), k.id] }, updatedAt: now, cAt: now }, updatedAt: now });
    if (docs.length) await upsert(env, docs);
    return `${host ? `"${host.title || '제목 없음'}" 기록의 ${k.name} 표` : k.name}에 ${n}줄을 넣었습니다.${dup ? ` 이미 있는 줄 ${dup}개는 건너뛰었습니다.` : ''}${errs.length ? ` 넣지 못한 줄 ${errs.length}개: ${errs.slice(0, 5).join(' / ')}` : ''} 앱에는 다음에 맞출 때(길어도 20초 안) 나타납니다.`;
  }
  if (name === 'update_record') {
    const r = recs.find(x => x.id === a.id); if (!r) throw new Error('그 id의 기록이 없습니다.');
    const k = kinds.get(r.kind)!, now = Date.now();
    const n: Rec = { ...r, ...(a.title != null ? { title: String(a.title) } : {}), body: a.body != null ? String(a.body) : a.append_body ? (r.body ? r.body + '\n\n' : '') + a.append_body : r.body, props: { ...r.props, ...toProps(k, a.props, recs, kinds) }, updatedAt: now, cAt: now }; // cAt: 클로드가 고친 때. 자동화 규칙이 제 결과에 다시 돌지 않게 한다
    // 반복 할 일(repeat.ts): 클로드가 완료로 바꿔도 앱에서 완료한 것과 같이 다음 날짜의 할 일을 하나 만든다(완료를 되돌리면 손대지 않은 다음 할 일을 지운다)
    const nx = typeof n.props.repNext === 'string' ? byId.get(n.props.repNext) : undefined, f = repeatFollow(r, n, k, kstToday(), holidays, nx && !nx.deleted ? nx : null), more: any[] = [];
    if (f?.add) { const x: Rec = { id: crypto.randomUUID(), kind: r.kind, title: f.add.title, body: f.add.body, props: f.add.props, photos: [], createdAt: now, updatedAt: now, owner: r.owner, space: r.space }; n.props.repNext = x.id; more.push({ type: 'rec', id: x.id, doc: x, updatedAt: now }); }
    else if (f?.drop && nx) { n.props.repNext = null; more.push({ type: 'rec', id: nx.id, doc: { ...nx, deleted: true, updatedAt: now }, updatedAt: now }); }
    await upsert(env, [{ type: 'rec', id: n.id, doc: n, updatedAt: now }, ...more]);
    return `"${n.title}" 기록을 수정했습니다.${f?.add ? ` 반복 할 일이라 다음 할 일(${f.date})을 추가했습니다.` : f?.drop ? ' 완료를 되돌려 아직 손대지 않은 다음 할 일을 지웠습니다.' : ''}`;
  }
  if (name === 'find_cover') { const list = await findCover(a); return list.length ? JSON.stringify(list, null, 1) : '후보를 찾지 못했습니다. 원제나 영문 제목을 original_title로 주고 다시 해 보세요.'; }
  // 종류 옮기기(2026-12-02, 사용자 요청: 할 일을 업무로 옮기는 일을 클로드에게 시키기). 화면의 「다른 종류로 옮기기」와 같은 계산(move.ts)을 쓴다
  if (name === 'move_record') {
    const r = recs.find(x => x.id === a.id); if (!r) throw new Error('그 id의 기록이 없습니다.');
    const from = kinds.get(r.kind), to = findKind(kinds, String(a.kind || ''));
    if (!to || to.hidden) throw new Error(`"${a.kind}" 종류가 없습니다. list_kinds로 이름을 확인해 주세요.`);
    if (to.id === r.kind) return `"${r.title}"은 이미 ${to.name}에 있습니다.`;
    if (from?.sub || to.sub || ['ask', 'file', 'focus', 'stress'].includes(r.kind) || ['ask', 'file', 'focus', 'stress'].includes(to.id)) throw new Error('이 종류의 기록은 옮길 수 없습니다(기록 안의 표의 줄, 클로드 요청, 파일, 핵심 3가지).');
    const m = moveProps(r, from, to), now = Date.now(), n: Rec = { ...r, kind: to.id, props: { ...m.props, cAt: now }, space: to.space === 'work' ? 'work' : 'home', updatedAt: now };
    await upsert(env, [{ type: 'rec', id: n.id, doc: n, updatedAt: now }]);
    return `"${r.title || '제목 없음'}"을 ${from?.name || r.kind}에서 ${to.name}으로 옮겼습니다.${m.lost.length ? ` 가져가지 못한 속성: ${m.lost.join(', ')}.` : ''} 앱에는 다음에 맞출 때(길어도 20초 안) 나타납니다.`;
  }
  if (name === 'set_cover') { const r = recs.find(x => x.id === a.id); if (!r) throw new Error('그 id의 기록이 없습니다.'); return setCover(env, r, kinds.get(r.kind), String(a.image_url || '')); }
  if (name === 'day_footprint') {
    const d = a.date || kstToday(), day = (t: number) => new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
    const mine = recs.filter(r => !['todo', 'chore', 'stress', 'food', 'shop', 'recipe', 'focus', 'inbox', 'event', 'file'].includes(r.kind) && (r.props.date === d || (!r.sample && day(r.createdAt) === d)));
    const money = mine.filter(r => r.kind === 'money'), spent = money.filter(r => r.props.flow !== '수입').reduce((s, r) => s + (Number(r.props.amount) || 0), 0);
    const tk = kinds.get('todo')!, lastT = tk.props.find(p => p.key === 'status')!.options!.slice(-1)[0];
    return JSON.stringify({ 날짜: d, 남긴기록: mine.filter(r => r.kind !== 'money').map(r => brief(r, kinds, titleOf)), 쓴돈: { 합계: spent, 내역: money.map(r => ({ 내용: r.title, 금액: r.props.amount, 구분: r.props.flow, 분류: r.props.cat })) },
      핵심3가지: focusBrief(coreOf(recs.filter(r => r.kind === 'focus'), d)),
      일정: recs.filter(r => r.kind === 'event' && r.props.date === d).sort((a, b) => String(a.props.slot || '').localeCompare(String(b.props.slot || ''))).map(r => ({ 제목: r.title, 시간: r.props.slot || '종일', 장소: r.props.place || null, 만난사람: r.props.people || [] })),
      할일: recs.filter(r => r.kind === 'todo' && r.props.date === d).map(r => ({ 제목: r.title, 상태: r.props.status, 완료: r.props.status === lastT })),
      집안일: recs.filter(r => r.kind === 'chore' && !r.props.paused && (r.props.last === d || (r.props.date && r.props.date <= d))).map(r => ({ 제목: r.title, 위치: r.props.loc, 마친날: r.props.last === d ? d : null, 밀린횟수: stackCount(r.props, d, holidays) })) }, null, 1);
  }
  throw new Error('없는 도구입니다: ' + name);
}
/* ---------- 앱에서 클로드에게 보내는 요청 ----------
   요청은 "클로드 요청" 기록으로 남는다. 맥에서 켠 다리(도구/클로드다리.mjs)가 Claude Code를 불러 처리하고, 결과를 그 기록의 본문에 보고로 적는다.
   다리가 꺼져 있으면 요청은 대기로 남고, 다리가 켜질 때 이어서 처리한다. */
const bridgeUrl = (env: Env) => env.BRIDGE || 'http://127.0.0.1:8790';
async function finishAsk(env: Env, id: string, ok: boolean, text: string) {
  const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'rec' AND id = ?1").bind(id).first(); if (!row) return null;
  // 확인 필요인지, 도구가 없어 할 수 없는 일이었는지는 보고의 첫머리로 가린다(askres.ts). 결과는 선택 속성 「결과」(res)에도 적는다
  const r: Rec = JSON.parse(row.doc as string), now = Date.now();
  // 링크에서 레시피를 가져오는 일은 글에 기대지 않고 결과로도 판단한다: 끝난 뒤에도 레시피에 재료와 순서가 모두 없으면 확인 필요다
  let empty = false;
  if (r.props.auto === 'recipe-link' && r.props.targetId) { const t = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'rec' AND id = ?1").bind(r.props.targetId).first(); if (t) { const d: Rec = JSON.parse(t.doc as string); empty = !String(d.props.ing || '').trim() && !d.body.trim(); } }
  const o = askOutcome(text, ok, empty);
  const n: Rec = { ...r, body: o.body, props: { ...r.props, status: o.status, [RES_KEY]: o.res }, updatedAt: now };
  await upsert(env, [{ type: 'rec', id, doc: n, updatedAt: now }]);
  return n.props.status as string;
}
// 요청 하나를 다리에 넘길 모양으로 만든다. 사진과 긴 지시문(job)은 요청 기록에 함께 남겨, 다리가 꺼져 있다가 켜져도 같은 일을 이어서 한다
// ext: 달력과 메일을 읽어도 되는 일이라는 표시. 일기 초안과 돌아보기에만, 그리고 지금 설정에서 켜져 있는 것만 붙인다(요청한 뒤에 설정을 껐으면 붙지 않는다)
const jobOf = (r: Rec, recs: Rec[], kinds: Map<string, Kind>, settings: Partial<Settings> | null, context = '') => { const t = r.props.targetId ? recs.find(x => x.id === r.props.targetId) : undefined, on = extOf(settings), ext = ['diary', 'review'].includes(r.props.auto) && Array.isArray(r.props.ext) ? (r.props.ext as string[]).filter(x => on.includes(x)) : [];
  return { id: r.id, text: String(r.props.job || r.title), context, targetId: t?.id || null, targetTitle: t?.title || '', targetKind: t ? kinds.get(t.kind)?.name || t.kind : '', web: !!r.props.web, ...(ext.length ? { ext } : {}) }; };
async function ask(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), auto = String(a.auto || ''), text = String(a.text || '').trim().slice(0, 2000);
  if (!text && !auto) return json({ error: '요청 내용이 비었습니다' }, 400);
  const { recs, kinds, settings, gone } = await loadAll(env), now = Date.now(), T = kstToday();
  const parent = a.parent ? recs.find(x => x.id === a.parent && x.kind === 'ask') : undefined, target = recs.find(r => r.id === (a.target || parent?.props.targetId));
  // 사진은 요청보다 먼저 서버에 올라와 있어야 한다. 결재함에서 답할 때는 앞선 요청의 사진을 이어 쓴다
  let photos: string[] = (Array.isArray(a.photos) ? a.photos : []).map(String).filter((x: string) => /^[\w-]{8,}$/.test(x)).slice(0, 6);
  if (!photos.length && parent?.photos?.length) photos = parent.photos;
  for (const p of photos) if (!(await env.BLOBS.head(`${p}/full`))) return json({ error: '사진이 아직 서버에 올라오지 않았습니다. 잠시 뒤 다시 해 주세요.' }, 409);
  let title = text, job = '', web = false, ruleId = '';
  // 달력과 메일: 설정에서 켠 것만, 일기 초안과 돌아보기에만 재료로 쓰게 한다
  const ext = auto === 'diary' || auto === 'review' ? extOf(settings) : [];
  if (auto === 'diary') { title = diaryJob(settings); const pn = prefsOf(settings).connect.photos ? await photoNote(env, T) : ''; if (ext.length || pn) job = [title, ...(ext.length ? [extJob(ext, '오늘')] : []), ...(pn ? [pn] : [])].join('\n'); }
  else if (auto === 'review') { title = REVIEW_JOB; if (ext.length) job = `${title}\n${extJob(ext, '최근 한 주')}`; }
  else if (auto === 'food-photo') { if (!photos.length) return json({ error: '사진을 먼저 골라 주세요' }, 400); title = `사진으로 재료 등록 (사진 ${photos.length}장)`; job = foodPhotoJob(recs, { today: T, photos, hint: String(a.hint || '') }); }
  else if (auto === 'recipe-link') { if (!target || target.kind !== 'recipe' || !/^https?:\/\//.test(String(target.props.src || ''))) return json({ error: '레시피의 링크에 주소를 먼저 넣어 주세요' }, 400); title = '링크에서 재료와 순서 가져오기'; job = recipeLinkJob(target); web = true; }
  // 메모의 제텔카스텐 일: 관련된 메모를 찾아 연결을 제안하기, 영구 메모로 다듬기. 지시문은 zettel.ts가 정한다
  else if (NOTE_JOBS[auto]) { if (!target || target.kind !== 'note') return json({ error: '메모를 열고 요청해 주세요' }, 400); title = NOTE_JOBS[auto]; job = auto === 'note-link' ? noteLinkJob(target) : noteRefineJob(target); }
  // 손글씨 사진 읽기: 사진을 보고 옮겨 적어 날짜별 일기와 수신함에 넣는다(to가 inbox면 전부 수신함에 넣는다). 지시문은 intake.ts가 정한다
  else if (auto === 'diary-photo') { if (!photos.length) return json({ error: '사진을 먼저 골라 주세요' }, 400); title = `손글씨 사진 읽기 (사진 ${photos.length}장${a.to === 'inbox' ? ', 전부 수신함으로' : ''})`; job = handwritingJob({ today: T, photos, to: a.to === 'inbox' ? 'inbox' : 'auto' }); }
  // 말로 만든 자동화 규칙의 실행. 다리가 /api/auto/due에서 받은 것을 그대로 보낸다. 시작하기 직전에 이미 돌았는지와 하루 한도를 한 번 더 본다
  else if (auto === 'rule') {
    const rule = rulesOf(settings).find(x => x.id === String(a.rule || '') && !x.builtin), why = canRun(rule, target?.id || null, ruleRuns(recs, gone), T, ruleCap(settings));
    if (!rule || why) return json({ skipped: true, note: why });
    if (rule.when.type !== 'time' && !target) return json({ skipped: true, note: '대상 기록을 찾지 못했습니다' });
    // 관계로 이어진 대상: 지금 다시 찾는다. 앱이 아는 일(보관, 다시 보기)은 클로드를 부르지 않고 결재함에 올려 사용자가 승인하면 앱이 실행한다
    const scoped = rule.scope && target ? scopeTargets(ruleIndex(recs, kinds, settings), target, rule.scope) : undefined;
    if (rule.scope && !scoped?.length) return json({ skipped: true, note: '관계로 이어진 대상 기록이 없습니다' });
    if (rule.act && scoped) return rulePlan(env, rule, target!, scoped, kinds, T);
    title = `규칙: ${rule.name}`.slice(0, 140); job = ruleJob(rule, rule.when.type === 'time' ? undefined : target, kinds, T, scoped); ruleId = rule.id;
  }
  else if (auto) return json({ error: '알 수 없는 요청입니다' }, 400);
  else if (photos.length) job = `${text}\n첨부한 사진 ${photos.length}장은 get_photo로 본다. 사진 id: ${photos.join(', ')}`;
  // 모든 할 일 화면에서 보낸 요청: 그때 화면에 보이던 일의 목록을 함께 준다("이것들", "전부"가 무엇인지 알 수 있게). id는 서버가 다시 찾아 할 일과 업무만 받는다
  else if (Array.isArray(a.ids) && a.ids.length) { const seen = (a.ids as unknown[]).slice(0, 60).map(String).map(id => recs.find(r => r.id === id && (r.kind === 'todo' || r.kind === 'wtask'))).filter(Boolean) as Rec[];
    if (seen.length) job = `${text}\n이 요청은 「모든 할 일」 화면에서 보냈다. 지금 화면에 보이는 일은 아래와 같다. "이것들", "여기 있는 것", "전부"는 이 목록을 가리킨다. 목록에 없는 기록은 건드리지 않는다. 종류를 바꾸는 일은 move_record로, 기한이나 상태를 고치는 일은 update_record로, 일정으로도 넣어 달라는 일은 create_record(일정)로 한다.\n${seen.map(r => `- id ${r.id}, ${r.kind === 'wtask' ? '업무' : '개인의 할 일'}, 제목 "${r.title}"${r.props.date ? `, 기한 ${r.props.date}` : ''}`).join('\n')}`; }
  const r: Rec = { id: crypto.randomUUID(), kind: 'ask', title, body: '', props: { status: '진행 중', target: target?.title || '', targetId: target?.id || null, date: T, ...(auto ? { auto } : {}), ...(job ? { job } : {}), ...(web ? { web: true } : {}), ...(ext.length ? { ext } : {}), ...(ruleId ? { rule: ruleId } : {}) }, photos, createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
  await upsert(env, [{ type: 'rec', id: r.id, doc: r, updatedAt: now }]);
  if (parent) await upsert(env, [{ type: 'rec', id: parent.id, doc: { ...parent, props: { ...parent.props, status: '완료' }, updatedAt: now }, updatedAt: now }]);
  try {
    const res = await fetch(bridgeUrl(env) + '/run', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify(jobOf(r, recs, kinds, settings, parent ? `앞선 요청: ${parent.props.job || parent.title}\n그때 클로드의 보고: ${parent.body}` : '')) });
    if (!res.ok) throw new Error('다리 ' + res.status);
    const out: any = await res.json(), status = await finishAsk(env, r.id, !!out.ok, String(out.text || ''));
    return json({ id: r.id, status, text: String(out.text || '') });
  } catch {
    const n: Rec = { ...r, body: '클로드 연결이 꺼져 있어 기다리는 중입니다. 맥에서 결 앱을 켜면 이어서 처리합니다.', props: { ...r.props, status: '대기' }, updatedAt: Date.now() };
    await upsert(env, [{ type: 'rec', id: n.id, doc: n, updatedAt: n.updatedAt }]);
    return json({ id: r.id, status: '대기', text: n.body });
  }
}
// 규칙이 결재함에 올리는 일: 무엇을 할지와 대상 기록 목록을 보고로 남기고 상태를 확인 필요로 둔다. 실행은 화면의 결재함에서 승인할 때 한다(Desk.tsx의 applyPlan)
async function rulePlan(env: Env, rule: Rule, target: Rec, scoped: Rec[], kinds: Map<string, Kind>, T: string): Promise<Response> {
  const act = rule.act!, list = actTargets(act, scoped, kinds), now = Date.now();
  if (!list.length) return json({ skipped: true, note: `대상 기록이 모두 이미 ${act === 'archive' ? '보관되어' : '다시 보기 중이라'} 할 일이 없습니다` });
  const body = `${whenText(rule.when, kinds)}: "${target.title || '제목 없음'}". ${scopeText(rule, kinds)} ${list.length}건을 ${act === 'archive' ? '보관으로 옮기려고 합니다' : '다시 보기에 추가하려고 합니다'}. 승인하면 실행하고, 실행 취소로 되돌릴 수 있습니다.\n${list.slice(0, 30).map(r => `- ${kinds.get(r.kind)?.name || r.kind}: ${r.title || '제목 없음'}`).join('\n')}${list.length > 30 ? `\n- 그 밖에 ${list.length - 30}건` : ''}`;
  const r: Rec = { id: crypto.randomUUID(), kind: 'ask', title: `규칙: ${rule.name}`.slice(0, 140), body, props: { status: '확인 필요', target: target.title, targetId: target.id, date: T, auto: 'rule', rule: rule.id, plan: { act, ids: list.map(x => x.id) } }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
  await upsert(env, [{ type: 'rec', id: r.id, doc: r, updatedAt: now }]);
  return json({ id: r.id, status: '확인 필요', text: body });
}
/* ---------- 사진 앱 ----------
   이 맥의 사진 보관함은 다리(도구/클로드다리.mjs)가 읽기만 한다. 서버는 설정에서 사진 앱 연결을 켰을 때만 다리에 넘긴다.
   가져오기로 고른 사진은 서버가 다리에서 미리보기를 받아 사진 저장소(/api/blob이 쓰는 곳)에 pa-<사진 앱 uuid> 이름으로 넣는다.
   기록의 사진 목록에 붙이는 일은 화면이 한다(아직 서버에 없는 새 기록에도 붙일 수 있고, 쓰는 중인 본문과 부딪히지 않는다). 같은 이름이라 같은 사진을 두 번 붙이지 않는다 */
const PHOTOS_OFF = '설정의 기록에서 사진 앱 연결을 켜 주세요.', PHOTOS_DOWN = '사진 앱 연결이 꺼져 있습니다. 맥에서 결 열기로 앱을 켜면 사진을 가져올 수 있습니다.', PHOTOS_OLD = '사진 앱 연결이 아직 준비되지 않았습니다. 결 열기 창을 닫고 다시 실행해 주세요.';
const photosOn = async (env: Env) => { const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'settings' LIMIT 1").first(); return prefsOf(row ? JSON.parse(row.doc as string) : null).connect.photos; };
const toBridge = (env: Env, path: string, body: unknown) => fetch(bridgeUrl(env) + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) });
// 그날(또는 기간)의 사진 목록. tz는 화면 기기의 시간대(UTC보다 앞선 분)
async function photoDay(env: Env, from: string, to: string, tz: number): Promise<{ status: number; out: any }> {
  if (!isDay(from) || !isDay(to)) return { status: 400, out: { error: '날짜가 맞지 않습니다' } };
  try {
    const res = await toBridge(env, '/photos/day', { from, to, tz });
    if (res.status === 404) return { status: 502, out: { error: PHOTOS_OLD, old: true } };
    const out: any = await res.json().catch(() => ({}));
    return out.ok ? { status: 200, out: { list: out.list || [], total: Number(out.total) || 0, more: !!out.more } } : { status: 502, out: { error: String(out.text || '사진 목록을 받지 못했습니다'), ...(out.denied ? { denied: true } : {}) } };
  } catch { return { status: 503, out: { error: PHOTOS_DOWN, down: true } }; }
}
async function photoThumb(env: Env, id: string): Promise<Response> {
  const u = cleanUuid(id); if (!u) return json({ error: '사진 id가 맞지 않습니다' }, 400);
  if (!(await photosOn(env))) return json({ error: PHOTOS_OFF, off: true }, 403);
  try {
    const res = await toBridge(env, '/photos/file', { id: u, size: 'thumb' });
    if (!res.ok) return json(await res.json().catch(() => ({ error: '미리보기를 받지 못했습니다' })), res.status === 404 ? 404 : 502);
    const buf = new Uint8Array(await res.arrayBuffer()); if (!isJpeg(buf)) return json({ error: '미리보기를 받지 못했습니다' }, 502);
    return new Response(buf, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=86400' } });
  } catch { return json({ error: PHOTOS_DOWN, down: true }, 503); }
}
// 고른 사진을 사진 저장소에 넣는다. have는 기록에 이미 붙은 사진 id들(겹친 것은 빼고 받는다). 넣은 uuid를 돌려주면 화면이 기록에 붙인다
async function photoAdd(req: Request, env: Env): Promise<Response> {
  if (!(await photosOn(env))) return json({ error: PHOTOS_OFF, off: true }, 403);
  const a: any = await req.json().catch(() => ({})), want = photosToAdd(Array.isArray(a.have) ? a.have.map(String) : [], Array.isArray(a.ids) ? a.ids : []);
  const added: string[] = []; let failed = 0;
  for (const u of want) {
    const id = photoBlobId(u);
    if ((await env.BLOBS.head(`${id}/full`)) && (await env.BLOBS.head(`${id}/thumb`))) { added.push(u); continue; }
    let got: Uint8Array[];
    try {
      const rs = await Promise.all((['full', 'thumb'] as const).map(size => toBridge(env, '/photos/file', { id: u, size })));
      if (rs.some(r => r.status === 403)) { const e: any = await rs.find(r => r.status === 403)!.json().catch(() => ({})); return json({ added, failed, error: String(e.error || '사진 보관함을 열지 못했습니다'), denied: true }, 403); }
      if (rs[0].status === 404) { const e: any = await rs[0].clone().json().catch(() => ({})); if (e.error === '없는 주소입니다') return json({ added, failed, error: PHOTOS_OLD, old: true }, 502); } // 사진 앱 연동이 없는 예전 다리
      got = await Promise.all(rs.map(async r => r.ok ? new Uint8Array(await r.arrayBuffer()) : new Uint8Array()));
    } catch { return json({ added, failed, error: PHOTOS_DOWN, down: true }, 503); }
    const full = isJpeg(got[0]) ? got[0] : got[1], thumb = isJpeg(got[1]) ? got[1] : got[0];
    if (!isJpeg(full) || !isJpeg(thumb)) { failed++; continue; }
    await env.BLOBS.put(`${id}/full`, full, { httpMetadata: { contentType: 'image/jpeg' } }); await env.BLOBS.put(`${id}/thumb`, thumb, { httpMetadata: { contentType: 'image/jpeg' } });
    added.push(u);
  }
  return json({ added, failed });
}
// 설정의 「클로드 연결」: 다리가 켜져 있는지, 이 맥에 Claude Code가 있는지, 짧은 질문에 실제로 답하는지. 다리가 예전 판이라 이 주소를 모르면 old로 알린다
async function claudeStatus(env: Env): Promise<Response> {
  try {
    const res = await fetch(bridgeUrl(env) + '/claude/status', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: '{}', signal: AbortSignal.timeout(25000) });
    if (!res.ok) return json({ bridge: true, old: true });
    const j: any = await res.json(); return json({ bridge: true, found: !!j.found, path: String(j.path || '').slice(0, 200), version: String(j.version || '').slice(0, 60) });
  } catch { return json({ bridge: false }); }
}
async function claudeTest(env: Env): Promise<Response> {
  try {
    const res = await fetch(bridgeUrl(env) + '/claude/test', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: '{}', signal: AbortSignal.timeout(100000) });
    if (!res.ok) return json({ ok: false, text: '클로드 연결 프로그램(클로드 다리)이 이전 버전입니다. 결 앱을 완전히 종료한 뒤 다시 실행해 주세요.' });
    const j: any = await res.json(); return json({ ok: !!j.ok, found: j.found !== false, login: !!j.login, text: String(j.text || '').slice(0, 200), ...(j.detail ? { detail: String(j.detail).slice(0, 240) } : {}) });
  } catch (e: any) { return json({ ok: false, text: e?.name === 'TimeoutError' ? '클로드가 제때 답하지 않았습니다. 잠시 후 다시 테스트해 주세요.' : '클로드 연결 프로그램(클로드 다리)이 꺼져 있어 테스트하지 못했습니다.' }); }
}
// 설정의 「Claude Code 작업 기록」: 작업 기록 창구(/mcp/work)가 Claude Code에 등록되어 있는지 보고, 화면의 버튼을 누르면 다리가 등록하거나 해제한다(linkstate.ts).
// 사용자가 화면에서 누를 때만 한다: 자동화, 규칙, 클로드 요청의 표시가 붙은 요청은 거절한다
async function claudeWork(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({}));
  if (a.auto || a.rule || a.job || a.via) return json({ error: '화면에서 눌렀을 때만 실행합니다.' }, 400);
  const what = a.do === 'add' || a.do === 'remove' ? a.do : 'status';
  try {
    const res = await fetch(bridgeUrl(env) + '/claude/work', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ do: what }), signal: AbortSignal.timeout(100000) });
    if (!res.ok) return json({ bridge: true, error: '클로드 연결 프로그램(클로드 다리)이 이전 버전입니다. 결 앱을 완전히 종료한 뒤 다시 실행해 주세요.' });
    const j: any = await res.json(); return json({ bridge: true, found: j.found !== false, on: !!j.on, ...(typeof j.url === 'string' ? { url: j.url.slice(0, 200) } : {}), same: !!j.same, ...(j.error ? { error: String(j.error).slice(0, 240) } : {}) });
  } catch { return json({ bridge: false }); }
}
// 일기 초안에 주는 사진 재료: 오늘 찍은 사진과 영상의 수와 시간대만(한국 시간). 사진 자체는 보내지 않는다. 다리가 꺼져 있거나 읽지 못하면 넣지 않는다
async function photoNote(env: Env, T: string): Promise<string> { const r = await photoDay(env, T, T, 540); return r.status === 200 ? photoBrief(r.out.list as LibPhoto[], 540) : ''; }

/* ---------- 끌어오기: 카드 승인 문자와 메모 앱의 지정 폴더(2026-12-01, 사용자 요청) ----------
   이 맥의 문자 보관함과 메모 보관함은 다리(도구/클로드다리.mjs)가 읽기만 한다. 서버는 설정에서 켰을 때만, 설정에 적힌 번호와 폴더 이름만 다리에 넘긴다.
   받은 문자와 메모는 여기서 규칙으로만 해석해(pull.ts) 사용자 기록(owner: 'me')으로 만든다. 클로드를 부르지 않고(다리의 /run, /json을 쓰지 않는다) 문자와 메모의 내용을 다른 곳에 보내지 않는다.
   자동: 다리가 10분마다 /api/auto/due에 물으면 켜 둔 것을 일로 내주고(prefs.ts의 autoJobs), 다리가 그 주소를 그대로 부른다. 수동: 화면의 버튼이 같은 주소를 부른다.
   마지막으로 가져온 때와 건수는 docs의 pull 문서(id는 sms, notes)에 적어 동기화로 기기에 전한다. 문자와 메모의 내용은 적지 않는다 */
const PULL_DOWN = '클로드 다리가 꺼져 있습니다. 맥에서 결 앱을 켜면 가져올 수 있습니다.', PULL_OLD = '끌어오기가 아직 준비되지 않았습니다. 결 앱을 끝내고 다시 켜 주세요.', PULL_BUSY = '이미 가져오는 중입니다. 잠시 뒤 다시 눌러 주세요.';
type BridgeOut = { ok: true; out: any } | { ok: false; status: number; body: { error: string; down?: true; old?: true; denied?: true; missing?: true } };
async function askBridge(env: Env, path: string, body: unknown): Promise<BridgeOut> {
  try {
    const res = await toBridge(env, path, body);
    if (res.status === 404) return { ok: false, status: 502, body: { error: PULL_OLD, old: true } };
    const out: any = await res.json().catch(() => ({}));
    return out.ok ? { ok: true, out } : { ok: false, status: out.denied ? 403 : 502, body: { error: String(out.text || '보관함을 읽지 못했습니다'), ...(out.denied ? { denied: true as const } : {}), ...(out.missing ? { missing: true as const } : {}) } };
  } catch { return { ok: false, status: 503, body: { error: PULL_DOWN, down: true } }; }
}
const pullGet = async (env: Env, id: string): Promise<any | null> => { const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'pull' AND id = ?1").bind(id).first(); try { return row ? JSON.parse(row.doc as string) : null; } catch { return null; } };
const pullPut = (env: Env, doc: { id: string; updatedAt: number }) => upsert(env, [{ type: 'pull', id: doc.id, doc, updatedAt: doc.updatedAt }]);
const pulling = new Set<string>();
// 일정을 미리 알림으로 보내기(2026-12-01 밤, src/remind.ts): 설정을 켰을 때만. 오늘과 앞날의 일정 가운데 아직 보내지 않았거나 보낸 뒤 달라진 것을 다리에 넘기고, 받은 id를 기록의 숨은 값 rem에 적는다
// 보낸 뒤 지운 일정은 미리 알림에서도 지운다. 클로드를 부르지 않는다. 제목, 날짜, 시간, 장소만 넘긴다
async function remindSync(env: Env): Promise<Response> {
  const { recs, settings, gone } = await loadAll(env), set = prefsOf(settings).connect.reminders;
  if (!set.on) return json({ error: '설정에서 일정을 미리 알림으로 보내기를 켜 주세요.', off: true }, 403);
  if (pulling.has('remind')) return json({ error: '지금 보내는 중입니다. 잠시 뒤에 다시 눌러 주세요.', busy: true }, 409);
  pulling.add('remind');
  try {
    const plan = remindPlan([...recs, ...gone] as RemindRec[], set, kstToday()); let put = 0, del = 0, failed = 0;
    const save = (rec: RemindRec, rem: Record<string, unknown>) => { const now = Date.now(), doc = { ...rec, props: { ...rec.props, rem }, updatedAt: now }; return upsert(env, [{ type: 'rec', id: rec.id, doc, updatedAt: now }]); };
    for (const x of plan.put) { const r = await askBridge(env, '/remind/put', x.r);
      if (!r.ok) { if (r.body.down || r.body.old || r.body.denied) return json({ ...r.body, put, del }, r.status); failed++; continue; }
      await save(x.rec, { id: String(r.out.id), key: x.key, at: Date.now() }); put++; }
    for (const x of plan.del) { const r = await askBridge(env, '/remind/del', { id: x.id });
      if (!r.ok) { if (r.body.down || r.body.old || r.body.denied) return json({ ...r.body, put, del }, r.status); failed++; continue; }
      await save(x.rec, { ...(x.rec.props.rem || {}), gone: true, at: Date.now() }); del++; }
    return json({ ok: true, text: remindReport({ put, del, failed }), put, del, failed, skipped: plan.skip });
  } finally { pulling.delete('remind'); }
} // 자동과 수동이 겹쳐 같은 것을 두 번 넣지 않게 한 번에 하나만 돌린다
async function pullSms(env: Env, auto: boolean): Promise<Response> {
  const { recs, kinds, settings, gone } = await loadAll(env), p = prefsOf(settings), s = p.connect.sms, now = Date.now(), T = kstToday();
  if (!s.on) return json({ error: '설정의 가계부에서 카드 문자 가져오기를 켜 주세요.', off: true }, 403);
  if (!s.senders.length) return json({ error: '설정의 가계부에서 카드 문자를 읽을 번호를 추가해 주세요.', none: true }, 400);
  if (pulling.has('sms')) return json({ error: PULL_BUSY, busy: true }, 409);
  pulling.add('sms');
  try {
    // 번호나 범위를 바꿨으면 처음부터 다시 본다(이미 넣은 문자는 열쇠로 건너뛴다)
    const old = await pullGet(env, 'sms'), since = smsSince(s, p.monthStart, T), sinceMs = Date.parse(since + 'T00:00:00+09:00'), sig = since + '|' + s.senders.map(x => x.num).sort().join(','), seen = old && old.sig === sig ? Number(old.seen) || 0 : 0;
    const msgs: RawSms[] = [], got = new Set<string>(); let from = Math.max(sinceMs, seen - SMS_BACK_MS);
    for (let i = 0; i < 8; i++) {
      const r = await askBridge(env, '/sms/list', { nums: s.senders.map(x => x.num), from });
      if (!r.ok) { await pullPut(env, { ...(old || {}), id: 'sms', at: now, ok: false, text: r.body.error, updatedAt: now }); return json(r.body, r.status); }
      const list = cleanSmsList(r.out.list), fresh = list.filter(m => !got.has(m.key)); for (const m of fresh) { got.add(m.key); msgs.push(m); }
      if (!r.out.more || !fresh.length) break; from = list[list.length - 1].at;
    }
    const money = recs.filter(r => r.kind === 'money'), k = kinds.get('money'), cats = k?.props.find(x => x.key === 'cat')?.options || [];
    const plan = smsPlan(msgs, money, gone.filter(r => r.kind === 'money'), cats, s.senders, { sinceMs, seen, rules: p.spendRules });
    const add = plan.add.map((a, i): Rec => ({ id: crypto.randomUUID(), kind: 'money', title: a.title, body: a.body, props: { ...blankProps(k), ...a.props }, photos: [], createdAt: now + i, updatedAt: now, owner: 'me', space: 'home' }));
    // 취소: 원래 지출을 지운 표시로 바꾸고 취소 문자의 열쇠를 적어 둔다
    const del = plan.del.flatMap(d => { const r = money.find(x => x.id === d.id); return r ? [{ ...r, deleted: true, props: { ...r.props, smsX: d.key }, updatedAt: now } as Rec] : []; });
    await upsert(env, [...add, ...del].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })));
    const text = smsReport(plan.counts), changed = add.length + del.length;
    await pullPut(env, { id: 'sms', at: now, ok: true, text, sig, seen: plan.last, since, last: changed ? { at: now, n: add.length, text } : old?.last || null, total: (Number(old?.total) || 0) + add.length, updatedAt: now } as any);
    return json({ ok: true, ...plan.counts, sum: plan.sum, text, since, auto });
  } finally { pulling.delete('sms'); }
}
async function pullNotes(env: Env, auto: boolean): Promise<Response> {
  const { recs, kinds, settings, gone, holidays } = await loadAll(env), p = prefsOf(settings), n = p.connect.notes, now = Date.now();
  if (!n.on) return json({ error: '설정의 자료에서 메모 앱에서 가져오기를 켜 주세요.', off: true }, 403);
  if (pulling.has('notes')) return json({ error: PULL_BUSY, busy: true }, 409);
  pulling.add('notes');
  try {
    const old = await pullGet(env, 'notes'), fail = async (body: { error: string }, status: number) => { await pullPut(env, { ...(old || {}), id: 'notes', at: now, ok: false, text: body.error, updatedAt: now }); return json(body, status); };
    const r = await askBridge(env, '/notes/list', { folder: n.folder }); if (!r.ok) return fail(r.body, r.status);
    if (r.out.none) return fail({ error: `메모 앱에 「${n.folder}」 폴더가 없습니다. 아이폰이나 맥의 메모 앱에서 이 이름으로 폴더를 만들어 주세요.`, ...({ none: true }) }, 404);
    const wk = kinds.get('wtask'), work = !!wk && !wk.hidden && shownIn('wtask', p.hidden), inboxOn = shownIn('inbox', p.hidden) && !kinds.get('inbox')?.hidden;
    const plan = notePlan(cleanNoteList(r.out.list), recs, gone, { now, quiet: auto ? NOTE_QUIET_MS : 0, inbox: inboxOn, work, projects: work ? recs.filter(x => x.kind === 'wproject').map(x => x.title).filter(Boolean) : [], holidays });
    // 아이폰 단축어와 같은 길로 만든다: 사용자 기록, 템플릿은 빠른 입력처럼. 이미 있는 작품 기록을 고치는 한 줄(「오펜하이머 봤다」)은 그 기록의 amore에 메모의 열쇠를 더한다
    const put = new Map<string, Rec>(), count: Record<string, number> = {}; let i = 0;
    for (const a of plan.add) {
      const d = a.draft, kind = kinds.has(d.kind) ? d.kind : 'inbox', k = kinds.get(kind)!;
      if (d.existing) { const cur = put.get(d.existing.id) || d.existing; put.set(cur.id, { ...cur, props: { ...cur.props, ...d.props, amore: [...(Array.isArray(cur.props.amore) ? cur.props.amore : []), [a.note, a.line]].slice(-50) }, updatedAt: now }); }
      else { const t = withTemplate(k, { body: d.body, props: d.props }), id = crypto.randomUUID(); put.set(id, { id, kind, title: d.title, body: t.body || '', props: { ...blankProps(k), ...t.props, anote: a.note, aline: a.line }, photos: [], createdAt: now + i++, updatedAt: now, owner: 'me', space: 'home' }); }
      count[kind] = (count[kind] || 0) + 1;
    }
    await upsert(env, [...put.values()].map(x => ({ type: 'rec', id: x.id, doc: x, updatedAt: now })));
    const c = { ...plan.counts, kinds: count }, text = noteReport(c, id => kinds.get(id)?.name || id);
    await pullPut(env, { id: 'notes', at: now, ok: true, text, folder: n.folder, last: c.added ? { at: now, n: c.added, text } : old?.last || null, total: (Number(old?.total) || 0) + c.added, updatedAt: now } as any);
    return json({ ok: true, added: c.added, known: c.known, waiting: c.waiting, notes: c.notes, skipped: Number(r.out.skipped) || 0, kinds: count, text, auto });
  } finally { pulling.delete('notes'); }
}
// 설정 화면의 도움: 카드사로 보이는 번호(번호와 건수만)와 메모 앱의 폴더 이름(이름과 메모 수만). 켜 두었을 때만 다리에 넘긴다
async function pullSenders(env: Env): Promise<Response> {
  const { settings } = await loadAll(env); if (!prefsOf(settings).connect.sms.on) return json({ error: '설정의 가계부에서 카드 문자 가져오기를 켜 주세요.', off: true }, 403);
  const r = await askBridge(env, '/sms/senders', {}); if (!r.ok) return json(r.body, r.status);
  return json({ list: (Array.isArray(r.out.list) ? r.out.list : []).flatMap((x: any) => typeof x?.num === 'string' && /^\+?\d{3,15}$/.test(x.num) ? [{ num: x.num, count: Math.round(Number(x.count) || 0), last: Number(x.last) || 0 }] : []).slice(0, 12) });
}
async function pullFolders(env: Env): Promise<Response> {
  const { settings } = await loadAll(env), n = prefsOf(settings).connect.notes; if (!n.on) return json({ error: '설정의 자료에서 메모 앱에서 가져오기를 켜 주세요.', off: true }, 403);
  const r = await askBridge(env, '/notes/folders', {}); if (!r.ok) return json(r.body, r.status);
  const folders = (Array.isArray(r.out.folders) ? r.out.folders : []).flatMap((x: any) => typeof x?.name === 'string' && x.name.length <= 40 ? [{ name: x.name, count: Math.round(Number(x.count) || 0) }] : []).slice(0, 200), want = n.folder.toLowerCase(), mine = folders.filter((f: { name: string }) => f.name.toLowerCase() === want);
  return json({ folders, folder: n.folder, has: mine.length > 0, count: mine.reduce((s: number, f: { count: number }) => s + f.count, 0) });
}

/* ---------- 폴더의 문서를 온톨로지에 넣기(2026-12-01, 사용자 요청. docs.ts) ----------
   이 맥의 폴더는 다리가 읽기만 한다(도구/클로드다리.mjs의 /files/…). 서버는 설정에서 켰을 때만, 설정에 적힌 폴더만 다리에 넘기고, 받은 목록과 글자로 「파일」 기록을 만든다. 서버가 폴더를 직접 읽는 길은 없다.
   규칙 단계(/api/docs/scan): 클로드를 부르지 않는다. 새 파일과 바뀐 파일만 글자를 읽어 기록을 만들고 고친다. 한 번에 다 읽지 못하면 more를 돌려주고 화면이나 다리가 이어서 부른다.
   클로드 단계(/api/docs/read): 화면의 버튼으로만 온다(자동화의 일 목록에 없다). 한 번 부를 때 문서 여덟 개의 앞부분과 이미 쓰는 주제 목록만 다리의 /json으로 보내 도구 없이 JSON을 받고, checkDocRead가 검사한 것만 그 문서 기록에 적는다.
   다른 기록은 고치지 않고 사람 기록을 만들지 않는다. 끝까지 훑었을 때와 버튼을 누를 때 온톨로지 파일을 다시 쓴다(/api/docs/export. 다리가 결 폴더의 온톨로지 폴더에만 쓴다).
   상태는 docs의 pull 문서(id는 docs)에 적어 동기화로 기기에 전한다. 문서의 이름과 내용은 적지 않는다 */
const DOCS_OFF = '설정의 자료에서 폴더의 문서 넣기를 켜 주세요.', DOCS_NONE = '설정의 자료에서 읽을 폴더를 추가해 주세요.';
const docsPut = async (env: Env, patch: Record<string, unknown>) => { const old = await pullGet(env, 'docs'), now = Date.now(); await pullPut(env, { ...(old || {}), ...patch, id: 'docs', updatedAt: now } as any); };
// 하루 한 번의 자동: 오늘 끝까지 훑지 않았을 때. 방금 실패했으면 한 시간 뒤에 다시 본다
const docsDue = async (env: Env): Promise<boolean> => { const s = docsStateOf(await pullGet(env, 'docs')); return !(s && s.done && s.day === kstToday()) && !(s && !s.ok && Date.now() - s.at < 3600000); };
const docsGate = (d: { on: boolean; folders: string[] }): Response | null => !d.on ? json({ error: DOCS_OFF, off: true }, 403) : !d.folders.length ? json({ error: DOCS_NONE, none: true }, 400) : pulling.has('docs') ? json({ error: '이미 문서를 읽는 중입니다. 잠시 뒤 다시 눌러 주세요.', busy: true }, 409) : null;
// 온톨로지를 파일로: 관계 색인에서 점과 선을 만들어 다리에 넘긴다
async function docsWrite(env: Env, recs: Rec[], kinds: Map<string, Kind>, settings: Partial<Settings> | null): Promise<{ ok: boolean; text: string }> {
  const live = recs.filter(r => r.kind !== 'stress' && !r.deleted), p = prefsOf(settings), o = exportOntology(live, kinds, relationIndex(live, kinds, linkIndex(live), { today: kstToday(), weekStart: p.weekStart }, p.alias), Date.now());
  const r = await askBridge(env, '/files/export', { files: [{ name: EXPORT_FILES[0], text: o.json }, { name: EXPORT_FILES[1], text: o.md }] });
  const out = r.ok ? { ok: true, text: `문서 ${o.docs.toLocaleString('ko-KR')}건, 점 ${o.nodes.toLocaleString('ko-KR')}개, 선 ${o.links.toLocaleString('ko-KR')}개를 온톨로지 폴더의 파일로 내보냈습니다` } : { ok: false, text: r.body.error };
  await docsPut(env, { exp: { at: Date.now(), ...out } });
  return out;
}
async function docsScan(env: Env, a: any): Promise<Response> {
  const auto = a?.auto === true, force = Number(a?.force) > 0 ? Number(a.force) : 0;
  const { recs, kinds, settings, gone } = await loadAll(env), p = prefsOf(settings), d = p.connect.docs, now = Date.now(), k = kinds.get(FILE_KIND);
  const no = docsGate(d); if (no) return no;
  if (!k || k.hidden) return json({ error: '파일 종류가 삭제되어 있어 문서를 넣을 수 없습니다.' }, 400);
  pulling.add('docs');
  try {
    const fail = async (body: { error: string }, status: number) => { await docsPut(env, { at: now, ok: false, text: body.error, done: false }); return json(body, status); };
    const l = await askBridge(env, '/files/list', { roots: d.folders }); if (!l.ok) return fail(l.body, l.status);
    const roots = cleanRoots(l.out.roots), good = roots.filter(r => r.ok), bad = roots.filter(r => !r.ok);
    if (!good.length) return fail({ error: bad[0]?.error || '폴더를 읽지 못했습니다.', ...(bad.some(r => r.denied) ? { denied: true } : {}) }, bad.some(r => r.denied) ? 403 : 502);
    const listed: Listed[] = good.flatMap(r => r.files.map(f => ({ root: r.root, rel: f.rel, size: f.size, mt: f.mt }))), files = recs.filter(r => r.kind === FILE_KIND), byId = new Map(files.map(r => [r.id, r]));
    const plan = scanPlan(listed, files, gone, { max: auto ? SCAN_ROUND_AUTO : SCAN_ROUND, ...(force ? { force } : {}), roots: good.filter(r => !r.over).map(r => r.root) });
    // 아는 이름(사람 기록과 장소 기록, 이름 칸에 쓴 이름, 회사와 프로젝트)은 읽을 문서가 있을 때만 만든다
    const live = recs.filter(x => x.kind !== 'stress' && x.kind !== 'ask'), known = plan.read.length ? knownNames(nameIndex(live, kinds, p.alias), live, kinds) : null, blank = blankProps(k), put = new Map<string, Rec>();
    let i = 0, left = 0;
    for (let at = 0; at < plan.read.length;) {
      const part = plan.read.slice(at, at + BATCH_MAX), r = await askBridge(env, '/files/text', { roots: d.folders, items: part.map(f => ({ root: f.root, rel: f.rel })) });
      if (!r.ok) return fail(r.body, r.status);
      const texts = cleanTexts(r.out.items), got = new Map(texts.filter(t => !t.later).map(t => [t.root + '\n' + t.rel, t])), did = part.length - texts.filter(t => t.later).length;
      if (!got.size || did <= 0) { left = plan.read.length - at; break; }
      for (const f of part.slice(0, did)) { const t = got.get(f.root + '\n' + f.rel); if (!t || t.missing) continue; const id = docId(f.root, f.rel); put.set(id, docRec(byId.get(id) || null, f, t.ok ? t : { text: '', why: 'fail' }, { now, i: i++, known, blank })); }
      at += did;
    }
    for (const f of plan.meta) { const id = docId(f.root, f.rel); put.set(id, docRec(byId.get(id) || null, f, null, { now, i: i++, blank })); }
    for (const r of plan.missing) put.set(r.id, goneRec(r, now));
    // 문서끼리 잇기: 지금 있는 파일 기록 전부에서 다시 찾는다(나중에 들어온 문서를 가리키던 연결도 이때 이어진다)
    const all = new Map(byId); for (const [id, r] of put) all.set(id, r);
    for (const [id, ids] of resolveLinks([...all.values()])) { const r = all.get(id)!, x: Rec = { ...r, props: { ...r.props, [FLINKS]: ids }, updatedAt: now }; put.set(id, x); all.set(id, x); }
    await upsert(env, [...put.values()].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })));
    const more = plan.more || left > 0, text = scanReport({ fresh: plan.fresh, changed: plan.changed, missing: plan.missing.length, total: plan.total, more }) + (bad.length ? `. 읽지 못한 폴더 ${bad.length}개: ${bad[0].error}` : '') + (good.some(r => r.over) ? `. 문서가 ${FILES_MAX.toLocaleString('ko-KR')}건을 넘는 폴더는 앞의 ${FILES_MAX.toLocaleString('ko-KR')}건만 넣었습니다` : '');
    await docsPut(env, { at: now, ok: true, text, done: !more, ...(more ? {} : { day: kstToday() }) });
    const exp = more ? null : await docsWrite(env, [...recs.filter(r => r.kind !== FILE_KIND), ...all.values()], kinds, settings);
    return json({ ok: true, more, fresh: plan.fresh, changed: plan.changed, same: plan.same, missing: plan.missing.length, total: plan.total, skipped: plan.skipped, text, stats: docStats([...all.values()]), ...(exp ? { exp } : {}), auto });
  } finally { pulling.delete('docs'); }
}
async function docsRead(env: Env, a: any): Promise<Response> {
  const { recs, kinds, settings } = await loadAll(env), p = prefsOf(settings), d = p.connect.docs, now = Date.now();
  const no = docsGate(d); if (no) return no;
  // 자동화, 규칙, 클로드 요청이 부르는 길이 아니다. 화면의 버튼만 부른다(구독 사용량)
  if (a?.auto || a?.rule || a?.job || a?.via) return json({ error: '클로드로 읽기는 화면에서 버튼을 누를 때만 합니다.' }, 400);
  pulling.add('docs');
  try {
    const files = recs.filter(r => r.kind === FILE_KIND), skip = new Set<string>((Array.isArray(a?.skip) ? a.skip : []).filter((x: unknown) => typeof x === 'string').slice(0, 5000));
    const q = readQueue(files, READ_BATCH, skip); if (!q.length) return json({ ok: true, read: 0, failed: 0, left: 0, ids: [], calls: 0, stats: docStats(files) });
    const r = await askBridge(env, '/files/text', { roots: d.folders, cap: HEAD_CHARS, items: q.map(x => ({ root: srcOf(x)!.root, rel: srcOf(x)!.rel })) }); if (!r.ok) return json(r.body, r.status);
    const got = new Map(cleanTexts(r.out.items, HEAD_CHARS).map(t => [t.root + '\n' + t.rel, t])), items: ReadItem[] = [], put = new Map<string, Rec>();
    for (const x of q) { const s = srcOf(x)!, t = got.get(s.root + '\n' + s.rel);
      if (t && t.ok && !t.why && t.text.trim().length >= 10) items.push({ no: items.length + 1, id: x.id, name: s.rel.slice(s.rel.lastIndexOf('/') + 1).normalize('NFC'), dir: String(x.props.dir || ''), text: t.text });
      else put.set(x.id, t?.missing ? goneRec(x, now) : readFail(x, now)); }
    let read = 0;
    if (items.length) {
      const topics = usedTopics(recs), kn = new Set([...kinds.values()].map(x => x.name)); let out: any;
      try {
        const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: docsPrompt(items, topics) }), signal: AbortSignal.timeout(170000) });
        if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
        out = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '클로드의 답을 받지 못했습니다') }, 502);
      } catch (e: any) { return e?.name === 'TimeoutError' ? json({ error: '클로드가 제때 답하지 않았습니다. 잠시 후 다시 시도해 주세요.' }, 504) : json({ error: '클로드 다리가 꺼져 있어 클로드가 문서를 읽지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.', down: true }, 503); }
      const ok = checkDocRead(out.json, items, topics, kn), byId = new Map(q.map(x => [x.id, x]));
      for (const it of items) { const x = byId.get(it.id)!, g = ok.get(it.id); put.set(x.id, g ? readPatch(x, g, now) : readFail(x, now)); if (g) read++; }
    }
    await upsert(env, [...put.values()].map(x => ({ type: 'rec', id: x.id, doc: x, updatedAt: now })));
    const after = files.map(x => put.get(x.id) || x), prev = a?.first ? null : docsStateOf(await pullGet(env, 'docs'))?.read, calls = items.length ? 1 : 0;
    await docsPut(env, { read: { at: now, n: (prev?.n || 0) + read, calls: (prev?.calls || 0) + calls } });
    return json({ ok: true, read, failed: q.length - read, left: readQueue(after, 1e6, new Set([...skip, ...q.map(x => x.id)])).length, ids: q.map(x => x.id), calls, stats: docStats(after) });
  } finally { pulling.delete('docs'); }
}
// 설정 화면의 폴더 확인: 폴더마다 읽을 수 있는지와 문서 수만(문서의 이름은 돌려주지 않는다)
async function docsCheck(env: Env): Promise<Response> {
  const { settings } = await loadAll(env), d = prefsOf(settings).connect.docs; if (!d.on) return json({ error: DOCS_OFF, off: true }, 403);
  if (!d.folders.length) return json({ folders: [] });
  const r = await askBridge(env, '/files/list', { roots: d.folders, count: true }); if (!r.ok) return json(r.body, r.status);
  return json({ folders: cleanRoots(r.out.roots).map(x => ({ text: x.text, ok: x.ok, n: x.n, over: x.over, error: x.error })) });
}
// 파인더에서 보기: 파일 기록에 적힌 경로만, 그리고 지금 설정에 있는 폴더 아래일 때만 다리가 연다
async function docsReveal(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), { recs, settings } = await loadAll(env), d = prefsOf(settings).connect.docs, r = recs.find(x => x.id === a?.id && x.kind === FILE_KIND), s = srcOf(r);
  if (!d.on) return json({ error: DOCS_OFF, off: true }, 403);
  if (!r || !s) return json({ error: '문서 기록을 찾지 못했습니다' }, 404);
  const o = await askBridge(env, '/files/reveal', { roots: d.folders, root: s.root, rel: s.rel });
  return o.ok ? json({ ok: true }) : json(o.body, o.status);
}
async function docsExport(env: Env): Promise<Response> {
  const { recs, kinds, settings } = await loadAll(env), d = prefsOf(settings).connect.docs; if (!d.on) return json({ error: DOCS_OFF, off: true }, 403);
  if (!recs.some(r => r.kind === FILE_KIND)) return json({ error: '내보낼 문서 기록이 없습니다. 먼저 폴더를 스캔해 주세요.' }, 400);
  const o = await docsWrite(env, recs, kinds, settings);
  return o.ok ? json(o) : json({ error: o.text }, 502);
}

// 규칙이 돈 흔적: 규칙이 남긴 클로드 요청(지운 것 포함)에서 규칙과 대상과 날짜를 뽑는다. 같은 기록에 같은 규칙이 두 번 돌지 않게 하고 하루 한도를 세는 데 쓴다
const ruleRuns = (recs: Rec[], gone: Rec[]): RuleRun[] => [...recs, ...gone].filter(r => r.kind === 'ask' && r.props.rule).map(r => ({ rule: String(r.props.rule), target: r.props.targetId || null, date: String(r.props.date || '') }));

// 규칙이 쓰는 관계 색인(관계 조건과 대상)
const ruleIndex = (recs: Rec[], kinds: Map<string, Kind>, settings: Partial<Settings> | null): RelIndex => { const live = recs.filter(r => r.kind !== 'stress'), p = prefsOf(settings); return relationIndex(live, kinds, linkIndex(live), { today: kstToday(), weekStart: p.weekStart }, p.alias); };

/* ---------- 관계 채우기: 본문에서 처음 보는 사람, 장소, 약속 찾기 ----------
   기록 창의 버튼을 누를 때만 온다. 그 기록의 종류 이름, 날짜, 제목, 본문과 이미 아는 이름 목록만 주고 도구 없이 JSON만 받는다(다리의 /json). 사진은 보내지 않는다.
   답은 relfill.ts의 checkRelate가 검사한다(본문에 없는 이름, 근거가 본문에 없는 약속은 버린다). 기록은 고치지 않고 검사한 제안만 돌려준다. 화면이 기록의 숨은 값에 넣고 사용자가 승인한다 */
async function relate(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), { recs, kinds, settings } = await loadAll(env), T = kstToday(), r = recs.find(x => x.id === a.id);
  if (!r) return json({ error: '기록을 찾지 못했습니다' }, 404);
  if (Number(a.updatedAt) > r.updatedAt) return json({ error: '기록을 서버에 저장하는 중입니다. 잠시 후 다시 시도해 주세요.' }, 409);
  if ((r.title + r.body).trim().length < 6) return json({ error: '본문을 먼저 적어 주세요' }, 400);
  const live = recs.filter(x => x.kind !== 'stress' && x.kind !== 'ask'), known = knownNames(nameIndex(live, kinds, prefsOf(settings).alias), live, kinds), kn = new Set([...kinds.values()].map(k => k.name));
  let got: { sugs: any[]; dropped: number } | null = null, err = '';
  try {
    for (let i = 0; i < 2 && !got; i++) {
      const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: relatePrompt(r, kinds.get(r.kind)?.name || r.kind, knownList(known), T) }) });
      if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
      const out: any = await res.json(); if (!res.ok || !out.ok) { err = String(out.text || ''); continue; }
      const c = checkRelate(out.json, r, known, T, kn); if ('error' in c) err = c.error; else got = c;
    }
  } catch { return json({ error: '클로드 다리가 꺼져 있어 찾지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.' }, 503); }
  if (!got) return json({ error: `클로드의 답을 받지 못했습니다${err ? `(${err.slice(0, 60)})` : ''}. 잠시 후 다시 시도해 주세요.` }, 502);
  return json(got);
}

/* 입력 다듬기(2026-12-03, 사용자 요청. tidy.ts): 빠른 입력으로 방금 만든 기록을 클로드가 한 번 다듬는다. 화면이 그 기록의 제목, 본문, 다듬을 속성, 원문을 보내면
   종류의 속성 목록, 이미 쓰는 태그, 아는 이름과 함께 클로드에게 보내 도구 없이 JSON만 받고(다리의 /json), checkTidy가 검사한 것만 돌려준다. 기록은 고치지 않는다(화면이 입힌다).
   설정의 auto.tidy를 켰을 때만 받는다. 자동화, 규칙, 클로드 요청의 표시가 붙은 요청은 거절한다. 같은 기록은 10분 안에 한 번만 받는다(기기 두 대가 함께 맡길 때) */
const tidying = new Map<string, number>();
async function tidy(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({}));
  if (a.auto || a.rule || a.job || a.via) return json({ error: '입력 다듬기는 화면에서 입력했을 때만 실행합니다.' }, 400);
  const { recs, kinds, settings } = await loadAll(env);
  if (settings?.auto?.tidy !== true) return json({ error: '설정의 자동화에서 입력 다듬기를 켜면 사용할 수 있습니다.' }, 403);
  const k = kinds.get(String(a.kind || '')), s = cleanSnap(a, k); if (!k || !s) return json({ error: '다듬을 수 없는 기록입니다.' }, 400);
  const id = typeof a.id === 'string' ? a.id.slice(0, 80) : '', now = Date.now(); for (const [x, t] of tidying) if (now - t > 600000) tidying.delete(x);
  if (id) { if (tidying.has(id)) return json({ skip: true }); tidying.set(id, now); }
  const live = recs.filter(x => x.kind !== 'stress' && x.kind !== 'ask'), known = knownNames(nameIndex(live, kinds, prefsOf(settings).alias), live, kinds), used = usedTags(recs, kinds, 80), two = [...kinds.values()].some(x => x.space === 'work' && !x.hidden);
  try {
    const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: tidyPrompt(k, s, { today: kstToday(), tags: used, names: knownList(known).slice(0, 200), two }) }), signal: AbortSignal.timeout(120000) });
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) { if (id) tidying.delete(id); return json({ error: `클로드의 답을 받지 못했습니다${out.text ? `(${String(out.text).slice(0, 60)})` : ''}.` }, 502); }
    return json({ patch: checkTidy(k, s, out.json, used, two) });
  } catch { if (id) tidying.delete(id); return json({ error: '클로드 다리가 꺼져 있어 입력한 기록을 다듬지 못했습니다.' }, 503); }
}

/* ---------- 주기 정리(2026-12-02, 사용자 요청. sweep.ts) ----------
   태그가 비어 있거나 다른 기록과 이어지지 않은 기록을 골라(규칙으로만) 한 번에 열 건씩 묶어 클로드에게 읽힌다. 보내는 것은 기록마다 종류 이름, 날짜, 제목, 본문의 앞부분과
   이미 쓰는 태그 목록, 아는 이름 목록뿐이다(사진과 다른 속성은 보내지 않는다). 도구 없이 JSON만 받고(다리의 /json), checkSweep이 검사한 것만 쓴다.
   제안은 적용하지 않고 그 기록의 숨은 값(태그 제안 tagSug, 관계 제안 sug)과 읽은 표시(swept)에만 적어 결재함에 올린다. 태그와 본문과 다른 속성은 고치지 않고 기록을 만들지 않는다.
   숨은 값만 적는 일이라 기록의 고친 때를 1만 올린다: 그사이 기기에서 고친 것이 있으면 그쪽이 남고(읽은 표시와 제안만 다음 차례로 밀린다), 최근에 고친 순서도 바뀌지 않는다. 마지막으로 고친 쪽이 클로드였으면 그 표시(cAt)도 함께 올려 그대로 둔다.
   자동 실행(auto)은 사용자가 설정에서 켠 일정으로만 돈다: /api/auto/due가 내준 예정 시각(slot)을 여기서 다시 확인하고, 마치면 상태 문서에 그 예정 시각을 적어 한 주에 한 번만 돈다. 그 밖에는 화면의 「지금 정리」만 부른다.
   규칙과 클로드 요청의 표시(rule, job, via)가 붙은 요청은 거절한다. 상태는 docs의 pull 문서(id는 sweep)에 건수만 적어 동기화로 기기에 전한다 */
const SWEEP_BUSY = '이미 정리하는 중입니다. 잠시 뒤 다시 눌러 주세요.';
const sweepPut = async (env: Env, patch: Record<string, unknown>) => { const old = await pullGet(env, 'sweep'), now = Date.now(); await pullPut(env, { ...(old || {}), ...patch, id: 'sweep', updatedAt: now } as any); };
type SweepOut = { ok: true; ids: string[]; read: number; tags: number; rels: number; calls: number; left: number } | { ok: false; status: number; error: string; down?: true };
// 한 묶음: 대상을 고르고(skip은 이번 실행에서 이미 읽은 기록) 클로드를 한 번 부른다
async function sweepOnce(env: Env, o: { skip: Set<string>; max: number; auto: boolean }): Promise<SweepOut> {
  const { recs, kinds, settings } = await loadAll(env), p = prefsOf(settings), T = kstToday(), now = Date.now();
  const live = recs.filter(r => r.kind !== 'stress'), ix = relationIndex(live, kinds, linkIndex(live), { today: T, weekStart: p.weekStart }, p.alias);
  const all = sweepQueue(recs, kinds, ix, { skip: o.skip, off: id => menuHidden(p, id), now, ...(o.auto ? { quiet: SWEEP_QUIET_MS } : {}) }), picks = all.slice(0, o.max);
  if (!picks.length) return { ok: true, ids: [], read: 0, tags: 0, rels: 0, calls: 0, left: 0 };
  const named = recs.filter(x => x.kind !== 'stress' && x.kind !== 'ask'), known = knownNames(nameIndex(named, kinds, p.alias), named, kinds), used = usedTags(recs, kinds), items = sweepItems(picks, kinds);
  let out: any;
  try {
    const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: sweepPrompt(items, used, knownList(known), T) }), signal: AbortSignal.timeout(170000) });
    if (res.status === 404) return { ok: false, status: 502, error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' };
    out = await res.json(); if (!res.ok || !out.ok) return { ok: false, status: 502, error: String(out.text || '클로드의 답을 받지 못했습니다') };
  } catch (e: any) { return e?.name === 'TimeoutError' ? { ok: false, status: 504, error: '클로드가 제때 답하지 않았습니다. 잠시 후 다시 시도해 주세요.' } : { ok: false, status: 503, error: '클로드 다리가 꺼져 있어 기록을 읽지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.', down: true }; }
  const got = checkSweep(out.json, items, new Map(picks.map(x => [x.rec.id, x.rec])), { known, today: T, kindNames: new Set([...kinds.values()].map(k => k.name)), used });
  if ('error' in got) return { ok: false, status: 502, error: `클로드의 답을 읽지 못했습니다(${got.error}). 잠시 후 다시 시도해 주세요.` };
  const ctx = { kinds, known, ix, alias: p.alias }; let tags = 0, rels = 0;
  const docs = picks.map(pk => { const r = pk.rec, x = sweepProps(pk, got.get(r.id), now, ctx), at = r.updatedAt + 1; if (x.tag) tags++; if (x.rel) rels++;
    return { type: 'rec', id: r.id, doc: { ...r, props: { ...r.props, ...x.props }, updatedAt: at, ...(r.cAt === r.updatedAt ? { cAt: at } : {}) }, updatedAt: at }; });
  await upsert(env, docs);
  return { ok: true, ids: picks.map(x => x.rec.id), read: picks.length, tags, rels, calls: 1, left: all.length - picks.length };
}
async function sweepRun(env: Env, a: any): Promise<Response> {
  if (a?.rule || a?.job || a?.via) return json({ error: '주기 정리는 설정에서 켠 일정과 화면의 버튼으로만 실행합니다.' }, 400);
  const auto = a?.auto != null && a.auto !== false, row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'settings' LIMIT 1").first(), set = prefsOf(row ? JSON.parse(row.doc as string) : null).sweep, slot = String(a?.slot || '');
  if (auto) {
    if (a.auto !== true) return json({ error: '주기 정리는 설정에서 켠 일정과 화면의 버튼으로만 실행합니다.' }, 400);
    if (!set.on) return json({ error: '설정의 자동화에서 주기 정리를 켜 주세요.', off: true }, 403);
    // 서버가 내준 예정 시각인지 다시 본다: 이미 마쳤거나, 켠 때보다 앞이거나, 아직 오지 않은 날짜면 돌지 않는다
    const tomorrow = new Date(Date.now() + 33 * 3600 * 1000).toISOString().slice(0, 10);
    if (!slotOpen(set, sweepStateOf(await pullGet(env, 'sweep')), slot) || slot > slotKey(tomorrow, 23)) return json({ ok: true, skipped: true, read: 0, text: '이 예정 시각의 주기 정리는 이미 실행했거나 아직 실행할 때가 아닙니다.' });
  }
  if (pulling.has('sweep')) return json({ error: SWEEP_BUSY, busy: true }, 409);
  pulling.add('sweep');
  try {
    if (!auto) { // 화면의 「지금 정리」: 한 번에 한 묶음. 화면이 정한 건수까지 이어서 부르고(first는 첫 묶음), 건수는 앞 묶음에 더한다
      const skip = new Set<string>((Array.isArray(a?.skip) ? a.skip : []).filter((x: unknown) => typeof x === 'string').slice(0, 2000)), r = await sweepOnce(env, { skip, max: Math.max(1, Math.min(SWEEP_BATCH, Math.round(Number(a?.room)) || SWEEP_BATCH)), auto: false });
      if (!r.ok) { await sweepPut(env, { at: Date.now(), ok: false, auto: false, text: r.error }); return json({ error: r.error, ...(r.down ? { down: true } : {}) }, r.status); }
      const prev = a?.first ? null : sweepStateOf(await pullGet(env, 'sweep')), sum = { read: (prev?.read || 0) + r.read, tags: (prev?.tags || 0) + r.tags, rels: (prev?.rels || 0) + r.rels, calls: (prev?.calls || 0) + r.calls };
      await sweepPut(env, { at: Date.now(), ok: true, auto: false, text: sweepReport(sum), ...sum });
      return json({ ...r, text: sweepReport(sum) });
    }
    // 자동: 설정의 한 번에 읽을 건수까지 묶음을 이어서 돈다
    const skip = new Set<string>(), sum = { read: 0, tags: 0, rels: 0, calls: 0 }; let err = '';
    while (sum.read < set.per) {
      const r = await sweepOnce(env, { skip, max: Math.min(SWEEP_BATCH, set.per - sum.read), auto: true }); if (!r.ok) { err = r.error; break; }
      if (!r.ids.length) break; for (const id of r.ids) skip.add(id); sum.read += r.read; sum.tags += r.tags; sum.rels += r.rels; sum.calls += r.calls; if (!r.left) break;
    }
    // 하나라도 읽었으면 이 예정 시각의 것은 마친 것으로 본다(남은 것은 다음 주에). 하나도 읽지 못하고 실패했으면 예정 시각을 적지 않아 한 시간 뒤에 다시 본다
    const done = !err || sum.read > 0, text = done ? sweepReport(sum) + (err ? `. 중간에 멈췄습니다: ${err}` : '') : err;
    await sweepPut(env, { at: Date.now(), ok: done, auto: true, text, ...(done ? { slot, ...sum } : {}) });
    return done ? json({ ok: true, auto: true, ...sum, text }) : json({ error: err }, 502);
  } finally { pulling.delete('sweep'); }
}

/* ---------- 자료 넣기의 계획(ingest.ts) ----------
   화면이 자료를 읽고 규칙으로 계획을 세운 뒤, 다리가 켜져 있으면 요약만 보낸다(표는 머리글과 앞 30줄, 칸마다 값 예시와 가짓수, 전체 줄 수. 글은 앞 2만 자).
   여기에 지금 있는 종류의 이름과 속성, 기록 창에서 불렀으면 그 기록의 종류와 제목과 표를 더해 클로드에게 도구 없이 JSON 계획 하나만 받는다(다리의 /json).
   답은 checkTable과 checkText로 검사해 쓸 수 있는지만 보고 그대로 돌려준다. 화면이 원본 전체를 두고 같은 검사를 다시 하고, 사용자가 승인해야 만든다. 기록은 여기서 만들지 않는다 */
async function ingestPlanApi(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), sum = cleanSummary(a.sum);
  if (!sum) return json({ error: '자료 요약의 모양이 맞지 않습니다' }, 400);
  const { recs, kinds, settings } = await loadAll(env), live = recs.filter(r => r.kind !== 'stress' && r.kind !== 'ask'), host = sum.ctx.parent ? live.find(r => r.id === sum.ctx.parent) : undefined;
  if (sum.ctx.at === 'host' && !host) return json({ error: '기록을 찾지 못했습니다. 잠시 후 다시 시도해 주세요.' }, 404);
  if (sum.ctx.at === 'into' && !kinds.get(sum.ctx.kind || '')) return json({ error: '추가할 종류를 찾지 못했습니다' }, 400);
  const tabs = host ? tablesOf(host, childIndex(live, kinds), kinds).filter(e => !e.linked).map(e => e.kind) : [];
  const prompt = ingestPrompt(sum, [...kinds.values()], host ? { kind: kinds.get(host.kind)?.name || host.kind, title: host.title, tables: tabs } : null, kstToday());
  let out: any;
  try {
    const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt }), signal: AbortSignal.timeout(150000) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
    out = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '계획을 받지 못했습니다') }, 502);
  } catch (e: any) { return e?.name === 'TimeoutError' ? json({ error: '클로드가 제때 답하지 않았습니다' }, 504) : json({ error: '클로드 다리가 꺼져 있어 클로드에게 묻지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.' }, 503); }
  if (sum.t === 'table') {
    const ix = titleIndex(live, kinds), cols = sum.cols!, rule = ingestRule({ name: sum.name, heads: sum.heads! }, cols, sum.ctx, kinds, null, targetKind(kinds.get('artifact')) && !menuHidden(prefsOf(settings), 'artifact') ? 'artifact' : undefined); // 화면과 같은 기본 넣을 곳(자료실의 새 기록 안의 표)
    const c = checkTable(out.json, { heads: sum.heads!, cols, kinds, ctx: sum.ctx, hostTables: tabs.map(k => k.id), rule, relShare: (i, k) => relShareOf(cols[i]?.ex || [], !!cols[i]?.many, k, ix) });
    return 'error' in c ? json({ error: c.error }, 502) : json({ raw: out.json, fixes: c.fixes });
  }
  const ok = (id: string) => targetKind(kinds.get(id)), src = { t: 'text' as const, name: sum.name, text: sum.text || '' };
  const c = checkText(out.json, src, kinds, ok, textRule(src, ok));
  return 'error' in c ? json({ error: c.error }, 502) : json({ raw: out.json, fixes: c.fixes });
}

/* ---------- 회의 정리 ----------
   회의록의 글만 주고 도구 없이 뽑은 결과(JSON)만 받는다. 답은 intake.ts가 검사하고(회의록에 없는 담당과 기한은 비운다) 넣을 곳도 정한다.
   할 일은 할 일이나 업무에, 결정은 결정 기록이나 회의록의 결정 목록에, 요약은 본문 맨 위에 넣는다. 만든 기록에는 회의록의 id(meet)와 [[회의록 제목]] 연결이 붙는다.
   다시 정리해도 이미 만든 것은 고치기만 한다. 담당이나 기한이 비면 보고를 확인 필요로 올려 결재함에서 묻는다. rule이 붙어 오면 자동 실행(기본 제공 규칙)이다. */
async function meetingTidy(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), first = await loadAll(env), T = kstToday(), m = first.recs.find(r => r.id === a.id && r.kind === 'meeting'), auto = a.rule === 'meeting';
  if (!m) return json({ error: '회의록을 찾지 못했습니다' }, 404);
  if (Number(a.updatedAt) > m.updatedAt) return json({ error: '회의록을 서버에 저장하는 중입니다. 잠시 후 다시 시도해 주세요.' }, 409); // 화면이 아직 보내지 않은 수정이 있다
  if (splitSummary(m.body).rest.trim().length < 20) return json({ error: '회의록 본문을 먼저 적어 주세요' }, 400);
  if (auto) { const why = canRun(rulesOf(first.settings).find(r => r.id === 'meeting'), m.id, ruleRuns(first.recs, first.gone), T, ruleCap(first.settings)); if (why || m.props.tidied) return json({ skipped: true, note: why || '이미 정리한 회의록입니다' }); }
  const made = fromMeeting([...first.recs, ...first.gone], m.id), live = made.filter(r => TODO_KINDS.includes(r.kind) && !r.deleted);
  const mkAsk = (status: string, body: string, extra: Record<string, any> = {}): Rec => { const now = Date.now(); return { id: crypto.randomUUID(), kind: 'ask', title: '회의 정리', body, props: { status, target: m.title, targetId: m.id, date: T, auto: 'meeting', ...(auto ? { rule: 'meeting' } : {}), ...extra }, photos: [], createdAt: now, updatedAt: now, owner: auto ? 'claude' : 'me', space: 'home' }; };
  let ans: MeetAnswer | null = null;
  try {
    for (let i = 0; i < 2 && !ans; i++) {
      const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: meetingPrompt(m, made) }) });
      if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
      const out: any = await res.json(); if (!res.ok || !out.ok) continue;
      const c = checkMeeting(out.json, m, live.length); if (!('error' in c)) ans = c;
    }
  } catch { return json({ error: '클로드 다리가 꺼져 있어 회의를 정리하지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.' }, 503); }
  if (!ans) { // 자동 실행에서는 같은 회의록을 10분마다 다시 시도하지 않게 확인 필요로 남긴다
    const text = '회의록을 정리하지 못했습니다. 회의록을 열어 회의 정리를 다시 눌러 주세요.';
    if (auto) { const r = mkAsk('확인 필요', text); await upsert(env, [{ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt }]); }
    return json({ error: text }, 502);
  }
  return meetingApply(env, m.id, ans, live, mkAsk);
}
// 정리한 결과를 넣는다: 정리하는 사이에 사용자가 고친 글과 기록을 지키려고 다시 읽은 것에 적용한다. 링크에서 가져온 회의록이면 주제별 논의와 결정, 할 일을 본문에 먼저 넣는다(topics)
async function meetingApply(env: Env, id: string, ans: MeetAnswer, live: Rec[], mkAsk: (status: string, body: string, extra?: Record<string, any>) => Rec, o: { topics?: Topic[]; notes?: string[]; props?: Record<string, any> } = {}): Promise<Response> {
  const fresh = await loadAll(env), T = kstToday(), cur0 = fresh.recs.find(r => r.id === id); if (!cur0) return json({ error: '회의록이 삭제되어 정리한 내용을 넣지 못했습니다' }, 404);
  const cur = o.topics ? { ...cur0, body: transcriptBody(cur0.body, ans, o.topics) } : cur0;
  const made2 = fromMeeting([...fresh.recs, ...fresh.gone], id), live2 = made2.filter(r => TODO_KINDS.includes(r.kind) && !r.deleted);
  if (live2.map(r => r.id).join() !== live.map(r => r.id).join()) for (const t of ans.todos) t.n = null; // 그 사이 목록이 달라졌으면 번호를 믿지 않고 제목으로 맞춘다
  const plan = meetingPlan(cur, ans, { side: meetingSide(cur, fresh.recs, fresh.kinds, prefsOf(fresh.settings).hidden), made: made2, body: cur.body, today: T }), rep = meetingReport(ans, plan), now = Date.now();
  if (o.notes?.length) rep.text = `${rep.text}\n${o.notes.join(' ')}`;
  const adds = plan.add.map((x, i): Rec => ({ id: crypto.randomUUID(), kind: x.kind, title: x.title, body: x.body, props: { ...blankProps(fresh.kinds.get(x.kind)), ...x.props }, photos: [], createdAt: now + i, updatedAt: now, cAt: now, owner: 'claude', space: 'home' }));
  const fixes = plan.fix.map(f => { const r = fresh.recs.find(x => x.id === f.id)!; return { ...r, props: { ...r.props, ...f.props }, updatedAt: now, cAt: now }; });
  const meeting: Rec = { ...cur, body: plan.body, props: { ...cur.props, ...(o.props || {}), tidied: now }, updatedAt: now, cAt: now };
  // 담당이나 기한이 빈 할 일은 결재함에서 답하면 클로드가 이어서 채운다. 고칠 기록의 id는 화면에 보이지 않는 값(job)에 둔다
  const open = plan.open.map(x => x.id ? fixes.find(y => y.id === x.id) || fresh.recs.find(y => y.id === x.id) : adds.find(y => TODO_KINDS.includes(y.kind) && y.title === x.title)).filter((r): r is Rec => !!r).map(r => ({ id: r.id, kind: fresh.kinds.get(r.kind)?.name || r.kind, title: r.title, who: r.props.who, date: r.props.date }));
  const report = mkAsk(rep.need ? '확인 필요' : '완료', rep.text, rep.need ? { job: meetingFollowUp(cur, open) } : {});
  await upsert(env, [...adds, ...fixes, meeting, report].map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt })));
  return json({ id: report.id, status: report.props.status, text: rep.text, todos: plan.count.todoNew, fixed: plan.count.todoFix, decisions: plan.count.decNew + plan.count.decBody, asks: plan.asks.length, work: plan.count.work });
}

/* ---------- 회의록을 링크에서 가져오기(tiro 공유 링크) ----------
   서버가 직접 받는다. 받는 주소는 tiro 공유 링크(tiro.ooo의 https 주소)뿐이고, 다른 곳으로 넘기는 응답은 따라가지 않는다. 시간(15초)과 크기(6MB) 한도를 둔다.
   녹취 원문은 회의록의 숨은 값(script)에 먼저 저장해 정리에 실패해도 남긴다. 정리는 회의 정리와 같은 길이다(도구 없이 JSON만 받고, 검사와 넣을 곳은 intake.ts와 transcript.ts가 정한다) */
const TIRO_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
async function fetchTiro(url: string): Promise<string> {
  let u = url;
  for (let hop = 0; hop < 4; hop++) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const res = await fetch(u, { redirect: 'manual', signal: ctl.signal, headers: { 'User-Agent': TIRO_UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'ko-KR,ko;q=0.9' } });
      if (res.status >= 300 && res.status < 400) { const loc = res.headers.get('Location'), next = loc ? new URL(loc, u).toString() : ''; if (!isTiroUrl(next)) throw new Error('링크가 tiro 밖의 주소로 넘어가서 가져오지 않았습니다'); u = next; continue; }
      if (res.status === 404) throw new Error('공유 노트를 찾지 못했습니다. 링크가 맞는지, 공유가 꺼지지 않았는지 확인해 주세요.');
      if (!res.ok || !res.body) throw new Error(`tiro에서 페이지를 받지 못했습니다(${res.status})`);
      const reader = res.body.getReader(), parts: Uint8Array[] = []; let size = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; size += value.length; if (size > 6 * 1024 * 1024) { await reader.cancel().catch(() => {}); throw new Error('페이지가 너무 커서 가져오지 않았습니다(6MB 넘음)'); } parts.push(value); }
      const all = new Uint8Array(size); let at = 0; for (const x of parts) { all.set(x, at); at += x.length; }
      return new TextDecoder().decode(all);
    } catch (e: any) { throw new Error(ctl.signal.aborted ? 'tiro에서 15초 안에 페이지를 받지 못했습니다' : String(e?.message || e)); }
    finally { clearTimeout(timer); }
  }
  throw new Error('링크가 여러 번 다른 주소로 넘어가서 가져오지 않았습니다');
}
async function meetingLink(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), url = String(a.url || '').trim(), T = kstToday();
  if (!isTiroUrl(url)) return json({ error: TIRO_ONLY }, 400);
  const first = await loadAll(env), m = first.recs.find(r => r.id === a.id && r.kind === 'meeting');
  if (!m) return json({ error: '회의록을 찾지 못했습니다' }, 404);
  if (Number(a.updatedAt) > m.updatedAt) return json({ error: '회의록을 서버에 저장하는 중입니다. 잠시 후 다시 시도해 주세요.' }, 409);
  let html: string; try { html = await fetchTiro(url); } catch (e: any) { return json({ error: String(e?.message || e) }, 502); }
  const note = tiroFromHtml(html); if ('error' in note) return json({ error: note.error }, 422);
  // 녹취 원문과 링크를 먼저 저장한다. 제목, 날짜, 참석은 비어 있을 때만 노트의 것으로 채운다
  const now = Date.now(), blankTitle = !m.title.trim() || /^(새 회의|tiro 회의록)$/.test(m.title.trim());
  const saved: Rec = { ...m, title: blankTitle && note.title ? note.title : m.title, props: { ...m.props, link: url, script: note.transcript, scriptAt: now, ...(!m.props.date && note.date ? { date: note.date } : {}), ...(!((m.props.people as string[]) || []).length && note.people.length ? { people: note.people } : {}) }, updatedAt: now, cAt: now };
  await upsert(env, [{ type: 'rec', id: saved.id, doc: saved, updatedAt: now }]);
  const made = fromMeeting([...first.recs, ...first.gone], m.id), live = made.filter(r => TODO_KINDS.includes(r.kind) && !r.deleted);
  const mkAsk = (status: string, body: string, extra: Record<string, any> = {}): Rec => { const t = Date.now(); return { id: crypto.randomUUID(), kind: 'ask', title: '회의록 가져오기', body, props: { status, target: saved.title, targetId: m.id, date: T, auto: 'meeting', ...extra }, photos: [], createdAt: t, updatedAt: t, owner: 'me', space: 'home' }; };
  let got: { ans: MeetAnswer; topics: Topic[] } | null = null;
  try {
    for (let i = 0; i < 2 && !got; i++) {
      const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: transcriptPrompt(saved, note.transcript, { summary: note.summary, made }) }) });
      if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
      const out: any = await res.json(); if (!res.ok || !out.ok) continue;
      const c = checkTranscript(out.json, saved, note.transcript, live.length); if (!('error' in c)) got = c;
    }
  } catch { return json({ error: '녹취는 회의록에 저장했지만, 클로드 다리가 꺼져 있어 정리하지 못했습니다. 맥에서 결 앱을 켠 뒤 다시 가져오거나 회의 정리를 눌러 주세요.' }, 503); }
  if (!got) return json({ error: '녹취는 회의록에 저장했지만 정리하지 못했습니다. 잠시 후 다시 가져와 주세요.' }, 502);
  const notes = [...(note.transcript.length > PROMPT_MAX ? [`녹취가 길어 앞부분 ${PROMPT_MAX.toLocaleString('ko-KR')}자만 읽고 정리했습니다(전체 ${note.transcript.length.toLocaleString('ko-KR')}자). 뒷부분은 녹취 원문 보기에서 확인해 주세요.`] : []),
    ...(note.missing.length ? [`tiro 노트에서 찾지 못한 것: ${note.missing.join(', ')}.`] : []), '녹취 원문은 회의록의 녹취 원문 보기에서 볼 수 있습니다.'];
  return meetingApply(env, m.id, got.ans, live, mkAsk, { topics: got.topics, notes });
}
async function pendingAsks(env: Env) {
  const { recs, kinds, settings } = await loadAll(env);
  return recs.filter(r => r.kind === 'ask' && r.props.status === '대기').sort((x, y) => x.createdAt - y.createdAt).map(r => jobOf(r, recs, kinds, settings));
}

/* ---------- 말로 만들기: 규칙이 못 알아들은 말의 해석 ----------
   화면이 먼저 규칙으로 알아듣고, 못 알아들은 말만 여기로 온다. 클로드에게는 종류와 속성의 이름만 주고 도구 없이 해석 결과(JSON)만 받는다.
   기록은 주지도 고치게 하지도 않는다. 받은 답은 여기서 검사해, 있는 속성과 맞는 조건만 화면에 돌려준다. 보기와 계산 칸을 만드는 일은 화면에서 사용자가 누를 때 일어난다. */
async function parseWords(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), text = String(a.text || '').trim().slice(0, 300), what = a.what === 'rollup' ? 'rollup' : 'lens';
  if (!text) return json({ error: '해석할 말이 비었습니다' }, 400);
  const { recs, kinds } = await loadAll(env), list = [...kinds.values()].map(k => ({ ...k, props: k.props.map(p => p.from ? { ...p, options: [...new Set(recs.filter(r => r.kind === p.from).map(r => r.title).filter(Boolean))].slice(0, 60) } : p) }));
  const movie = list.find(k => k.id === 'movie')!, k = a.kind === 'works' ? { ...movie, id: 'works', name: '작품', props: [KIND_PROP, ...movie.props.filter(p => p.key !== 'year')] } : list.find(x => x.id === a.kind);
  if (!k) return json({ error: '종류를 찾지 못했습니다' }, 400);
  // 기록 안의 표의 말로 만들기: 화면이 보낸 보기 목록 가운데 그 표에서 정말 쓸 수 있는 것만 지시문과 답 검사에 쓴다
  if (Array.isArray(a.views) && k.id !== 'works') { const ok = targetViews({ kind: k as Kind, linked: !!a.linked }, recs.some(r => r.kind === k.id && r.photos?.length)); (k as any).views = a.views.filter((v: any) => ok.includes(v)); }
  const values: Record<string, string[]> = {}; if (a.values && typeof a.values === 'object') for (const p of k.props) if (p.type === 'tags' && Array.isArray(a.values[p.key])) values[p.key] = a.values[p.key].map(String).slice(0, 30);
  try {
    const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: what === 'rollup' ? rollupPrompt(text, k, list) : lensPrompt(text, k, kstToday(), values) }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
    const out: any = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '해석하지 못했습니다') }, 502);
    if (what === 'rollup') { const c = checkRollups(out.json, list); return 'error' in c ? json({ error: c.error }) : json({ rollups: { host: c.host.id, defs: c.defs } }); }
    const c = checkLens(out.json, k); return 'error' in c ? json({ error: c.error }) : json({ raw: out.json });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 해석하지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.' }, 503); }
}

/* ---------- 오늘 저녁 ----------
   서버가 재료와 레시피와 최근에 먹은 메뉴를 모아 지시문을 만들고, 다리가 클로드에게 메뉴 하나를 정하게 한다. 답은 여기서 검사해 저녁 메뉴 기록으로 만들고, 사 갈 재료를 장보기에 넣는다. */
async function dinnerToday(env: Env, again: boolean): Promise<Response> {
  const { recs, settings } = await loadAll(env), T = kstToday(), p = prefsOf(settings), have = recs.filter(r => r.kind === 'dinner' && r.props.date === T).sort((x, y) => y.createdAt - x.createdAt)[0];
  if (have && (have.props.state === '완료' || !again)) return json({ id: have.id, made: false, note: have.props.state === '완료' ? '오늘 저녁은 이미 요리를 마쳤습니다' : '오늘 저녁 메뉴가 이미 있습니다' });
  if (!dinnerReady(recs)) return json({ id: null, made: false, note: '재료나 레시피를 먼저 등록해 주세요' });
  const ctx = dinnerContext(recs, T), tried: string[] = have ? [...new Set([...((have.props.tried as string[]) || []), have.title])] : [], o = { serves: p.cook.serves, avoid: p.cook.avoid };
  try {
    let draft: { rec: { title: string; body?: string; props: Record<string, any> }; buy: { name: string; amount: string }[] } | null = null, feedback = '';
    for (let i = 0; i < 2 && !draft; i++) {
      const res = await fetch(bridgeUrl(env) + '/dinner', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: dinnerPrompt(ctx, { ...o, exclude: tried, feedback }) }) });
      if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 추천을 받을 수 있습니다.' }, 502);
      const out: any = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '메뉴를 정하지 못했습니다') }, 502);
      const d = dinnerFromAnswer(out.dinner, ctx, { ...o, tried }); if ('error' in d) feedback = d.error; else draft = d;
    }
    if (!draft) return json({ error: '메뉴를 정하지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 502);
    const fresh = (await loadAll(env)).recs, other = fresh.find(r => r.kind === 'dinner' && r.props.date === T && r.id !== have?.id); if (other) return json({ id: other.id, made: false }); // 만드는 사이에 다른 요청이 먼저 넣었으면 그것을 쓴다
    const now = Date.now(), mk = (kind: string, x: { title: string; body?: string; props: Record<string, any> }, i: number): Rec => ({ id: crypto.randomUUID(), kind, title: x.title, body: x.body || '', props: x.props, photos: [], createdAt: now + i, updatedAt: now, owner: 'claude', space: 'home' });
    const shop = fresh.filter(r => r.kind === 'shop'), gone = have ? new Set(shopOfDinner(have, shop)) : new Set<string>(), r = mk('dinner', draft.rec, 0);
    const adds = shopAdds(draft.buy, shop.filter(x => !gone.has(x.id)), { src: `오늘 저녁: ${r.title}`, from: r.id, today: T }).map((x, i) => mk('shop', x, i + 1));
    const drop = [...(have ? [have] : []), ...shop.filter(x => gone.has(x.id))].map(x => ({ ...x, deleted: true, updatedAt: now }));
    await upsert(env, [...drop, r, ...adds].map(x => ({ type: 'rec', id: x.id, doc: x, updatedAt: now })));
    return json({ id: r.id, made: true, title: r.title, buy: adds.length });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 메뉴를 정하지 못했습니다. 맥에서 결 앱을 켜면 추천을 받을 수 있습니다.' }, 503); }
}

/* ---------- 수신함 분류 ----------
   수신함의 글과 종류 이름만 주고 도구 없이 제안(JSON)만 받는다. 여기서 검사한 제안을 화면에 돌려주고, 옮기는 일은 사용자가 승인할 때 화면에서 일어난다. 기록은 고치지 않는다. */
async function inboxSort(env: Env): Promise<Response> {
  const { recs, kinds, settings } = await loadAll(env), hidden = prefsOf(settings).hidden;
  const items = recs.filter(r => r.kind === 'inbox').sort((x, y) => y.createdAt - x.createdAt).slice(0, 40).map(r => ({ id: r.id, text: inboxText(r) }));
  if (!items.length) return json({ picks: [] });
  const ks = SEND_TO.map(id => kinds.get(id)).filter((k): k is Kind => !!k && !k.hidden && shownIn(k.id, hidden)).map(k => ({ id: k.id, name: k.name }));
  try {
    const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: inboxPrompt(items, ks) }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
    const out: any = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '분류 제안을 받지 못했습니다') }, 502);
    return json({ picks: checkInboxAnswer(out.json, items, ks) });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 분류를 맡기지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.' }, 503); }
}

/* ---------- 오늘의 핵심 3가지 제안 ----------
   서버가 규칙으로 후보를 고르고(focus.ts의 focusCandidates), 다리가 클로드에게 그 가운데 세 개와 쓸 시간을 정하게 한다. 답은 여기서 검사해 핵심 기록으로 만든다.
   오늘 이미 고른 것이 있으면 하지 않는다. 사용자는 카드에서 바꾸거나 뺄 수 있다. 예시 표시가 붙은 할 일은 후보로 삼지 않는다. */
const focusTasks = (recs: Rec[], kinds: Map<string, Kind>, hidden: string[]) => recs.filter(r => !r.sample && (r.kind === 'todo' || (r.kind === 'wtask' && kinds.has('wtask') && shownIn('wtask', hidden))));
const focusOn = (kinds: Map<string, Kind>, hidden: string[]) => shownIn('focus', hidden) && !kinds.get('focus')?.hidden && !kinds.get('todo')?.hidden;
/* ---------- 달력 일정 가져오기(하루 일정표) ----------
   설정에서 달력을 켰을 때만 한다. 다리가 달력 읽기 도구만 허락한 Claude Code를 불러 그날 일정의 제목과 시작과 끝을 JSON으로 받고, 여기서 검사해 날짜마다 하나씩 저장한다(문서 종류 agenda, id는 날짜).
   기기는 동기화로 받아 일정표에 옮길 수 없는 블록으로 보여 준다. 달력에 쓰는 일은 하지 않는다. 가져오지 못했으면 까닭(note)만 적어 두어 자동화가 온종일 되풀이하지 않게 한다. */
const kstMinutes = () => { const d = new Date(Date.now() + 9 * 3600 * 1000); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
async function agendaGet(env: Env, date: string): Promise<Agenda | null> { const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'agenda' AND id = ?1").bind(date).first(); return row ? agendaOf(JSON.parse(row.doc as string)) : null; }
async function agendaFetch(env: Env): Promise<Response> {
  const { kinds, settings } = await loadAll(env), T = kstToday(), p = prefsOf(settings);
  if (!p.connect.calendar) return json({ skipped: true, note: '설정에서 달력 연결이 꺼져 있습니다' });
  if (!focusOn(kinds, p.hidden)) return json({ skipped: true, note: '할 일을 메뉴에서 꺼 두어 일정을 가져오지 않습니다' });
  const save = async (a: Omit<Agenda, 'date' | 'at' | 'updatedAt'>) => { const now = Date.now(), old = await agendaGet(env, T), doc: Agenda = { date: T, at: now, updatedAt: now, ...a, ...(a.note && old?.events.length ? { events: old.events, ...(old.allDay ? { allDay: old.allDay } : {}) } : {}) }; await upsert(env, [{ type: 'agenda', id: T, doc, updatedAt: now }]); return doc; }; // 다시 가져오다 실패하면 앞서 가져온 일정은 그대로 둔다
  try {
    const res = await fetch(bridgeUrl(env) + '/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: agendaPrompt(T) }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 달력 일정을 가져올 수 있습니다.' }, 502);
    const out: any = await res.json().catch(() => ({})), got = res.ok && out.ok ? agendaFromAnswer(out.json) : { error: String(out.text || '달력 일정을 가져오지 못했습니다') };
    if ('error' in got) { const doc = await save({ events: [], note: got.error }); return json({ error: got.error, agenda: doc, tools: out.used || [] }, 502); }
    const doc = await save({ events: got.events, ...(got.allDay.length ? { allDay: got.allDay } : {}) });
    return json({ agenda: doc, count: doc.events.length, tools: out.used || [], visible: out.visible || [], blocked: (out.blocked || []).length, called: out.called || [], denied: out.denied || [] });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 달력 일정을 가져오지 못했습니다.' }, 503); }
}
/* ---------- 업무 연동(2026-12-10, 사용자 요청: 업무에 슬랙과 지메일, 구글 드라이브를 연동) ----------
   받은 요청 가져오기(do: fetch)와 관련 자료 찾기(do: find, id: 기록). 설정에서 켠 출처(메일, 슬랙, 드라이브)만 다리로 넘기고, 다리는 그 출처의 읽기 도구만 허락한다.
   지시문은 여기서 만든다(화면이 보낸 글을 지시문에 넣지 않는다. 찾기의 찾을 말은 기록의 제목과 프로젝트, 기다리는 상대에서 고른다). 답은 inbound.ts가 검사하고 화면에 돌려주기만 한다.
   기록을 만들거나 고치지 않는다(추가와 붙이기는 사용자가 화면에서 고른 것만 한다). 자동화, 규칙, 클로드 요청에서는 부르지 않는다(사용자가 버튼을 누를 때만). */
async function inboundRun(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), find = a?.do === 'find';
  if (a?.auto || a?.rule || a?.ask) return json({ error: '업무 연동은 화면에서 버튼을 누를 때만 실행합니다' }, 403);
  const { recs, settings } = await loadAll(env), p = prefsOf(settings), T = kstToday(), on = srcsOf(p.connect);
  const srcs = find ? on : on.filter(s => s !== 'drive');
  if (!srcs.length) return json({ skipped: true, note: find ? '설정의 자동화에 있는 업무 연동에서 읽을 곳을 켜 주세요' : '설정의 자동화에 있는 업무 연동에서 메일이나 슬랙, 카카오톡을 켜 주세요' });
  let prompt = '';
  if (find) { const r = recs.find(x => x.id === String(a?.id || '') && !x.deleted); if (!r || !r.title.trim()) return json({ error: '제목이 있는 기록에서 찾을 수 있습니다' }, 400); prompt = findPrompt(srcs, r.title, findHints(r.props), T); }
  else prompt = inboundPrompt(srcs, T);
  try {
    const res = await fetch(bridgeUrl(env) + '/inbound', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt, srcs }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 사용할 수 있습니다.' }, 502);
    const out: any = await res.json().catch(() => ({})), miss = (Array.isArray(out.missing) ? out.missing : []).filter((s: string) => (IN_SRC as string[]).includes(s));
    const unread = (Array.isArray(out.unread) ? out.unread : []).filter((s: string) => (IN_SRC as string[]).includes(s));
    const got = res.ok && out.ok ? inboundFromAnswer(out.json, srcs, T, { find }) : { error: String(out.text || '읽지 못했습니다') };
    if ('error' in got) return json({ error: got.error, missing: miss, unread, tools: out.used || [] }, 502);
    return json({ items: got.items, dropped: got.dropped, at: Date.now(), srcs, missing: miss, unread, tools: out.used || [], visible: out.visible || [], blocked: (out.blocked || []).length, called: out.called || [], denied: out.denied || [] });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 읽지 못했습니다. 맥에서 결 앱을 켜면 사용할 수 있습니다.' }, 503); }
}
/* ---------- 기간의 달력 일정 읽기(캘린더 화면, 2026-12-01) ----------
   캘린더 화면의 「구글 캘린더 다시 불러오기」가 보는 기간(6주까지)을 한 번에 읽는다. 설정에서 달력을 켰을 때만 다리로 넘기고, 다리는 하루 가져오기와 같이 일정 목록 도구만 허락한다.
   도구 없이 뽑은 JSON을 여기서 검사하고(기간 밖의 날짜, 형식이 틀린 시간은 버린다) 날짜마다 하나씩 저장한다(일정이 없는 날도 빈 묶음). 읽지 못하면 앞서 읽은 것을 그대로 둔다. 자동으로 되풀이하지 않는다 */
async function agendaRange(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), from = String(a?.from || ''), to = String(a?.to || '');
  if (!isDay(from) || !isDay(to) || to < from) return json({ error: '기간이 맞지 않습니다' }, 400);
  if (rangeDays(from, to) > RANGE_MAX) return json({ error: `한 번에 ${RANGE_MAX / 7}주까지 읽을 수 있습니다` }, 400);
  const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'settings' LIMIT 1").first(), p = prefsOf(row ? JSON.parse(row.doc as string) : null);
  if (!p.connect.calendar) return json({ skipped: true, note: '설정에서 달력 연결이 꺼져 있습니다' });
  try {
    const res = await fetch(bridgeUrl(env) + '/agenda', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: agendaRangePrompt(from, to) }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 달력 일정을 읽을 수 있습니다.' }, 502);
    const out: any = await res.json().catch(() => ({})), got = res.ok && out.ok ? agendaRangeFromAnswer(out.json, from, to) : { error: String(out.text || '달력 일정을 읽지 못했습니다') };
    if ('error' in got) return json({ error: got.error, tools: out.used || [] }, 502);
    const now = Date.now(), docs: Agenda[] = got.days.map(d => ({ date: d.date, at: now, updatedAt: now, events: d.events, ...(d.allDay.length ? { allDay: d.allDay } : {}) }));
    await upsert(env, docs.map(d => ({ type: 'agenda', id: d.date, doc: d, updatedAt: now })));
    return json({ days: docs, count: docs.reduce((n, d) => n + d.events.length + (d.allDay?.length || 0), 0), dropped: got.dropped, tools: out.used || [], visible: out.visible || [], blocked: (out.blocked || []).length, called: out.called || [], denied: out.denied || [] });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 달력 일정을 읽지 못했습니다. 맥에서 결 앱을 켜면 읽을 수 있습니다.' }, 503); }
}

/* ---------- 구글 캘린더로 보내기(2026-12-01, 사용자가 요청해 처음으로 연 쓰기 범위) ----------
   화면에서 사용자가 확인 창의 보내기를 누른 요청만 받는다. 자동화, 규칙, 클로드 요청의 표시(auto, rule, job, via)가 붙은 요청과 확인 표시(confirm)가 없는 요청은 거절한다.
   설정의 connect.calendarWrite(달력 읽기와 따로, 기본 꺼짐)가 켜져 있어야 하고, 값의 형식과 길이를 검사한다(gcal.ts의 cleanSend). 다리에 넘기는 것은 제목, 날짜, 시간, 장소뿐이다.
   한 기록은 한 번만 보낸다(숨은 값 gcal). 다리는 이 일에서 구글 캘린더의 일정 만들기 도구 하나만 허락한다. 기록의 본문과 다른 속성은 보내지 않는다 */
const sendingNow = new Set<string>();
async function calendarSend(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => null);
  if (!a || typeof a !== 'object' || Array.isArray(a)) return json({ error: '요청을 읽지 못했습니다' }, 400);
  if (a.auto || a.rule || a.job || a.via) return json({ error: '자동화, 규칙, 클로드 요청으로는 구글 캘린더에 보낼 수 없습니다. 화면에서 직접 보내 주세요.' }, 403);
  if (a.confirm !== true) return json({ error: '확인 창에서 보내기를 눌러 주세요' }, 400);
  const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'settings' LIMIT 1").first(), p = prefsOf(row ? JSON.parse(row.doc as string) : null);
  if (!p.connect.calendarWrite) return json({ error: '설정의 달력과 메일에서 구글 캘린더로 보내기를 켜 주세요.', off: true }, 403);
  const id = typeof a.id === 'string' ? a.id : '', recRow = id ? await env.DB.prepare("SELECT doc FROM docs WHERE type = 'rec' AND id = ?1").bind(id).first() : null, rec: Rec | null = recRow ? JSON.parse(recRow.doc as string) : null;
  if (!rec || rec.deleted || ['ask', 'stress', 'inbox'].includes(rec.kind)) return json({ error: '보낼 기록을 찾지 못했습니다. 동기화가 끝난 뒤 다시 보내 주세요.' }, 404);
  const had = sentOf(rec.props?.gcal); if (had) return json({ error: '이미 구글 캘린더로 보낸 기록입니다', already: true, gcal: had }, 409);
  const c = cleanSend(a); if ('error' in c) return json({ error: c.error }, 400);
  if (sendingNow.has(id)) return json({ error: '이 기록을 보내는 중입니다' }, 409);
  sendingNow.add(id);
  try {
    const res = await fetch(bridgeUrl(env) + '/calendar/create', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ event: c.value }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 보낼 수 있습니다.' }, 502);
    const out: any = await res.json().catch(() => ({}));
    if (!res.ok || !out.ok) return json({ error: String(out.text || '구글 캘린더에 일정을 만들지 못했습니다'), ...(out.missing ? { missing: true } : {}), ...(out.noTool ? { noTool: true } : {}), tools: out.used || [] }, 502);
    const got = gcalFromAnswer(out.json); if ('error' in got) return json({ error: got.error, tools: out.used || [] }, 502);
    // 보낸 사이에 기록이 바뀌었을 수 있어 다시 읽고 숨은 값만 더한다
    const now = Date.now(), fresh = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'rec' AND id = ?1").bind(id).first(), cur: Rec = fresh ? JSON.parse(fresh.doc as string) : rec;
    const gcal: Sent = { id: got.id, link: got.link || dayLink(c.value.date), at: now, day: c.value.date, from: c.value.from, to: c.value.to, title: c.value.title, rd: whenKey(cur.props || {}) };
    await upsert(env, [{ type: 'rec', id, doc: { ...cur, props: { ...cur.props, gcal }, updatedAt: now }, updatedAt: now }]);
    return json({ gcal, ...(out.twice ? { twice: true } : {}), tools: out.used || [], visible: out.visible || [], blocked: (out.blocked || []).length, called: out.called || [], denied: out.denied || [] });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 보내지 못했습니다. 맥에서 결 앱을 켜면 보낼 수 있습니다.' }, 503); }
  finally { sendingNow.delete(id); }
}
async function focusToday(env: Env): Promise<Response> {
  const { recs, kinds, settings } = await loadAll(env), T = kstToday(), p = prefsOf(settings), all = recs.filter(r => r.kind === 'focus');
  if (!focusOn(kinds, p.hidden)) return json({ made: 0, note: '할 일을 메뉴에서 꺼 두어 제안하지 않습니다' });
  if (coreOf(all, T).length) return json({ made: 0, note: '오늘의 핵심을 이미 골랐습니다' });
  const cands = focusCandidates(focusTasks(recs, kinds, p.hidden), kinds, T, [], all).slice(0, 12);
  if (!cands.length) return json({ made: 0, note: '후보로 삼을 할 일이 없습니다. 할 일에 중요, 긴급, 기한을 입력해 주세요.' });
  const y = new Date(Date.parse(T) - 86400000).toISOString().slice(0, 10);
  try {
    // 시간대까지 정한다: 오늘 달력에서 가져온 일정이 있으면 그 시간을 피하고, 지금 시각 뒤로 잡는다
    const busy = [...(p.connect.calendar ? (await agendaGet(env, T))?.events || [] : []), ...eventSpans(recs.filter(r => r.kind === 'event'), T)], nowMin = kstMinutes(), range = dayRange(p.focus.hours, busy, nowMin);
    const res = await fetch(bridgeUrl(env) + '/json', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ prompt: focusPrompt(cands, { today: T, hours: p.focus.hours, yesterday: coreOf(all, y), busy, now: nowMin, until: range.to }) }) });
    if (res.status === 404) return json({ error: '클로드 다리가 예전 버전입니다. 결 앱을 껐다가 다시 켜면 제안을 받을 수 있습니다.' }, 502);
    const out: any = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '제안을 받지 못했습니다') }, 502);
    const picks = focusFromAnswer(out.json, cands); if ('error' in picks) return json({ error: '제안을 받지 못했습니다. 잠시 뒤 다시 해 주세요.' }, 502);
    if (coreOf((await loadAll(env)).recs.filter(r => r.kind === 'focus'), T).length) return json({ made: 0, note: '오늘의 핵심을 이미 골랐습니다' }); // 만드는 사이에 사용자가 골랐으면 그것을 둔다
    // 클로드가 준 시작 시각은 검사해서 받고(15분 단위, 지금 뒤, 일정과 겹치지 않음), 못 받은 것은 빈 시간에 놓는다. 놓을 자리가 없으면 시간대를 비워 둔다
    const side = all.filter(r => !r.deleted && r.props.date === T && r.props.side === true).flatMap(r => { const s = parseSlot(String(r.props.slot || '')); return s ? [{ from: s.from, to: s.to }] : []; }); // 일정표에 이미 놓은 집안일과 운동 블록의 시간도 피한다
    const slots = placePicks(picks.map((x, i) => ({ id: String(i), len: x.est, start: x.start })), [...busy, ...side], range, nowMin), slotOf = (i: number) => { const s = slots.get(String(i)); return s ? slotText(s.from, s.to) : null; };
    const now = Date.now(), add = picks.map((x, i): Rec => ({ id: crypto.randomUUID(), kind: 'focus', title: x.cand.rec.title, body: '', photos: [], createdAt: now + i, updatedAt: now, owner: 'claude', space: 'home',
      props: { date: T, est: slots.get(String(i)) ? slots.get(String(i))!.to - slots.get(String(i))!.from : x.est, spent: null, status: '예정', slot: slotOf(i), proj: x.cand.rec.props.proj || null, why: null, tags: [...(x.cand.rec.props.tags || [])], ref: x.cand.rec.id, by: 'claude', pick: x.why || x.cand.why } }));
    await upsert(env, add.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now })));
    return json({ made: add.length, titles: add.map(r => r.title), slots: add.map(r => r.props.slot) });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 제안을 받지 못했습니다. 카드에는 규칙으로 고른 후보가 표시됩니다.' }, 503); }
}

/* ---------- 하루 한 문제 ----------
   문제는 다리가 코덱스에게 내게 하고 클로드에게 검산을 맡긴다. 문제(q), 정답(ans), 해설(sol)은 숨은 값으로 두고 본문은 사용자의 답으로 비워 둔다. */
interface QuizIn { 갈래?: string; 제목?: string; 난이도?: string; 예상시간?: string; 문제?: string; 정답?: string; 해설?: string; 출처?: string; 검산?: string }
const quizRec = (q: QuizIn, date: string | null, now: number): Rec => ({ id: crypto.randomUUID(), kind: 'quiz', title: String(q.제목 || '오늘의 문제'), body: '',
  props: { type: q.갈래 || '기타', level: q.난이도 || null, status: '풀기 전', miss: null, date, src: q.출처 || '코덱스', time: q.예상시간 || '', q: String(q.문제 || ''), ans: String(q.정답 || ''), sol: String(q.해설 || ''), checked: q.검산 || '' }, photos: [], createdAt: now, updatedAt: now, owner: 'claude', space: 'home' });
async function quizToday(env: Env, make: boolean, again = false): Promise<Response> {
  const { recs, settings } = await loadAll(env), T = kstToday(), have = recs.find(r => r.kind === 'quiz' && r.props.date === T), qp = prefsOf(settings).quiz;
  // 아직 손대지 않은 오늘 문제는 다른 문제로 바꿀 수 있다
  const swap = again && !!have && !have.body.trim() && have.props.status === '풀기 전' && !have.props.seen;
  if ((have && !swap) || !make) return json({ id: have?.id || null, made: false });
  const recent = recs.filter(r => r.kind === 'quiz').sort((x, y) => y.createdAt - x.createdAt).slice(0, 14).map(r => `${r.props.type}: ${r.title}`);
  try {
    const res = await fetch(bridgeUrl(env) + '/quiz', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (env.TOKEN || 'dev') }, body: JSON.stringify({ recent, level: qp.level, types: qp.types }) }); // 난이도와 분야는 설정을 따른다
    const out: any = await res.json(); if (!res.ok || !out.ok) return json({ error: String(out.text || '문제를 만들지 못했습니다') }, 502);
    const now2 = (await loadAll(env)).recs.find(r => r.kind === 'quiz' && r.props.date === T); if (now2 && !swap) return json({ id: now2.id, made: false });
    if (swap && have) await upsert(env, [{ type: 'rec', id: have.id, doc: { ...have, deleted: true, updatedAt: Date.now() }, updatedAt: Date.now() }]); // 만드는 사이에 다른 요청이 먼저 넣었으면 그것을 쓴다
    const r = quizRec(out.quiz, T, Date.now()); await upsert(env, [{ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt }]);
    return json({ id: r.id, made: true });
  } catch { return json({ error: '클로드 다리가 꺼져 있어 문제를 만들지 못했습니다. 맥에서 결 앱을 켜면 만들어 둡니다.' }, 503); }
}
/* ---------- 반복 업무 묶음의 자동 시작 ----------
   다리가 /api/auto/due에서 받은 일을 그대로 보낸다. 자동 시작을 체크한 묶음 가운데 기준일부터 사흘 안이고 이 기간에 아직 실행하지 않은 것만 시작한다(workday.ts의 packsDue).
   만드는 업무는 화면의 시작 버튼과 같다(packPlan). 같은 기간에 다시 불려도 이미 만든 항목은 만들지 않는다 */
async function packStart(env: Env): Promise<Response> {
  const { recs, kinds, settings, gone } = await loadAll(env), T = kstToday(), ws = prefsOf(settings).weekStart, tasks = [...recs, ...gone].filter(r => r.kind === 'wtask');
  if (!kinds.has('wpack')) return json({ made: 0, packs: [] });
  const due = packsDue(recs.filter(r => r.kind === 'wpack'), tasks, T, ws), now = Date.now(), add: Rec[] = [];
  for (const p of due) for (const x of packPlan(p, T, ws, tasks).add) add.push({ id: crypto.randomUUID(), kind: x.kind, title: x.title, body: x.body, props: { ...blankProps(kinds.get('wtask')), ...x.props }, photos: [], createdAt: now + add.length, updatedAt: now, owner: 'me', space: 'home' });
  await upsert(env, add.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt })));
  return json({ made: add.length, packs: due.map(p => p.title) });
}
/* ---------- 운동 기록 받기(애플 건강 내보내기 파일이나 아이폰 단축어에서) ---------- */
async function workouts(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), { recs } = await loadAll(env), have = new Set(recs.filter(r => r.kind === 'workout').map(r => r.props.start)), add: Rec[] = [], now = Date.now();
  for (const w of (a.items || []) as any[]) {
    const start = String(w.start || ''); if (!/^\d{4}-\d{2}-\d{2}/.test(start) || have.has(start)) continue; have.add(start);
    const km = Number(w.km) || null, min = Number(w.minutes) || null, pace = km && min && km > 0.2 ? min / km : null, type = String(w.type || '기타');
    add.push({ id: crypto.randomUUID(), kind: 'workout', title: `${type}${km ? ' ' + km.toFixed(2) + 'km' : min ? ' ' + Math.round(min) + '분' : ''}`, body: '', photos: [], createdAt: now + add.length, updatedAt: now, owner: 'me', space: 'home',
      props: { type, km: km ? Math.round(km * 100) / 100 : null, min: min ? Math.round(min * 10) / 10 : null, pace: pace ? `${Math.floor(pace)}분 ${String(Math.round((pace % 1) * 60)).padStart(2, '0')}초` : null, bpm: Number(w.bpm) ? Math.round(Number(w.bpm)) : null, kcal: Number(w.kcal) ? Math.round(Number(w.kcal)) : null, date: start.slice(0, 10), start, tags: [] } });
  }
  await upsert(env, add.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt })));
  return json({ added: add.length, skipped: (a.items || []).length - add.length });
}
async function quizImport(req: Request, env: Env): Promise<Response> {
  const a: any = await req.json().catch(() => ({})), { recs } = await loadAll(env), have = new Set(recs.filter(r => r.kind === 'quiz').map(r => r.title)), add: Rec[] = [];
  for (const q of (a.items || []) as QuizIn[]) { if (!q.제목 || !q.문제 || have.has(q.제목)) continue; have.add(q.제목); add.push(quizRec(q, null, Date.now() + add.length)); }
  await upsert(env, add.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: r.updatedAt })));
  return json({ added: add.length, skipped: (a.items || []).length - add.length });
}

/* ---------- 아이폰 단축어에서 한 줄 받기(/api/capture) ----------
   비밀번호는 다른 창구와 같은 값을 Authorization 머리말로만 받는다. 주소(쿼리)에 넣은 비밀번호는 거절한다.
   받는 것은 글과 선택으로 주소, 제목뿐이고 길이 한도를 둔다(capture.ts의 SHORT_MAX). 받은 주소는 열어 보지 않고 글자로만 적는다.
   종류는 빠른 입력과 같은 규칙으로 나눈다(capture.ts의 shortDraft). 같은 내용이 2분 안에 다시 오면 한 번만 넣는다.
   만든 기록은 맞추기 순번을 받아 다른 기기에 전해진다(클로드 창구의 create_record와 같은 길).
   답은 단축어의 알림에 그대로 보이도록 한국어 한 문장(글자)이다. Accept에 JSON을 적으면 같은 내용을 JSON으로 준다 */
const capSeen = new Map<string, { at: number; msg: string }>(); // 처리 중이거나 방금 넣은 내용. 동시에 두 번 와도 한 번만 넣도록 기다리기 전에 적어 둔다
async function capture(req: Request, env: Env, url: URL): Promise<Response> {
  const wantJson = /application\/json/i.test(req.headers.get('Accept') || '');
  const say = (msg: string, status = 200, extra: Record<string, unknown> = {}) => wantJson ? json({ ok: status < 300, message: msg, ...extra }, status)
    : new Response(msg, { status, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...(status === 405 ? { Allow: 'POST' } : {}) } });
  if (url.searchParams.has('token')) return say('비밀번호는 주소에 넣지 않습니다. 단축어의 헤더 Authorization에 넣어 주세요.', 400);
  const given = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!given || given !== (env.TOKEN || 'dev')) return say('비밀번호가 맞지 않습니다. 단축어의 헤더 Authorization 값을 확인해 주세요.', 401);
  if (req.method !== 'POST') return say('방식을 POST로 정해 보내 주세요.', 405);
  const tooLong = `보낸 내용이 너무 깁니다. 글은 ${SHORT_MAX.text.toLocaleString('ko-KR')}자까지 입력할 수 있습니다.`;
  if (Number(req.headers.get('Content-Length')) > SHORT_MAX.body) return say(tooLong, 413);
  const raw = await req.text(); if (raw.length > SHORT_MAX.body) return say(tooLong, 413);
  let body: unknown = raw; try { body = JSON.parse(raw); } catch { /* JSON이 아니면 보낸 글자 그대로를 글로 본다 */ }
  const inp = shortInput(body); if ('error' in inp) return say(inp.error, inp.status);
  const key = shortKey(inp), now = Date.now(), dup = (msg: string) => say('방금 같은 내용을 받아 한 번만 저장했습니다.' + (msg ? ' ' + msg : ''), 200, { dup: true });
  for (const [k, v] of capSeen) if (now - v.at > SHORT_DUP_MS) capSeen.delete(k);
  const seen = capSeen.get(key); if (seen) return dup(seen.msg);
  capSeen.set(key, { at: now, msg: '' });
  try {
    await setup(env);
    const { recs, kinds, settings, holidays } = await loadAll(env), p = prefsOf(settings), T = kstToday();
    // 서버를 다시 켠 뒤에도 알아보도록 기록에 적어 둔 열쇠(cap)도 본다
    const old = recs.find(r => r.props?.cap === key && now - r.createdAt < SHORT_DUP_MS);
    if (old) { const msg = `${kinds.get(old.kind)?.name || old.kind}: ${old.title}`; capSeen.set(key, { at: now, msg }); return dup(msg); }
    const wk = kinds.get('wtask'), work = !!wk && !wk.hidden && shownIn('wtask', p.hidden);
    const d = shortDraft(inp, recs, T, { inbox: shownIn('inbox', p.hidden) && !kinds.get('inbox')?.hidden, work, projects: work ? recs.filter(r => r.kind === 'wproject').map(r => r.title).filter(Boolean) : [], holidays });
    const k = kinds.get(d.kind) || kinds.get('inbox')!, kind = kinds.has(d.kind) ? d.kind : 'inbox';
    let id: string;
    if (d.existing) { const n: Rec = { ...d.existing, props: { ...d.existing.props, ...d.props }, updatedAt: now }; id = n.id; await upsert(env, [{ type: 'rec', id, doc: n, updatedAt: now }]); }
    else { const t = withTemplate(k, { body: d.body, props: d.props }); // 템플릿은 빠른 입력처럼 입힌다(적은 글이 본문이면 본문 틀은 채우지 않는다)
      const r: Rec = { id: crypto.randomUUID(), kind, title: d.title, body: t.body || '', props: { ...blankProps(k), ...t.props, cap: key }, photos: [], createdAt: now, updatedAt: now, owner: 'me', space: 'home' };
      id = r.id; await upsert(env, [{ type: 'rec', id, doc: r, updatedAt: now }]); }
    const msg = shortReply({ ...d, kind }, k.name, { hidden: menuHidden(p, kind) && kind !== 'inbox' });
    capSeen.set(key, { at: now, msg: `${k.name}: ${d.title}` });
    return say(msg, 200, { kind, kindName: k.name, id, title: d.title });
  } catch (e: any) { capSeen.delete(key); return say('저장하지 못했습니다: ' + String(e?.message || e), 500); }
}

/* 작업 기록 창구(/mcp/work, 2026-12-02. 사용자 요청: 다른 폴더에서 클로드와 한 일이 결에 쌓이게). 계산은 worklog.ts.
   사용자의 Claude Code에 사용자 범위로 등록해 어느 폴더의 세션에서나 보이는 창구라서 좁게 둔다: 도구는 셋뿐이고,
   읽는 것은 작업 기록과 할 일, 업무, 프로젝트의 제목과 상태와 기한까지다. 일기, 가계부, 메모 같은 다른 기록은 이 창구로 읽거나 고칠 수 없다.
   쓰는 것은 작업 기록 종류의 기록뿐이다(할 일의 상태를 바꾸지 않고 다른 기록을 만들지 않는다). 다리가 쓰는 /mcp와는 따로다. */
const WORK_TOOLS = [
  { name: 'log_work', description: '사용자와 Claude Code에서 한 일 한 덩어리를 결 앱에 작업 기록으로 남긴다. 같은 세션에서 일이 이어져 다시 남길 때는 처음에 받은 id를 주면 그 기록을 고친다(이은 일과 파일은 더해진다). 대화에 없는 사실은 적지 않는다. 비밀번호, 인증 값, 주민등록번호, 계좌번호와 카드 번호는 적지 않는다.', inputSchema: { type: 'object', properties: {
    title: { type: 'string', description: '한 일을 한 줄로(120자 안쪽). 예: 실사 질의서 답변 초안 작성' },
    summary: { type: 'string', description: '본문(마크다운). 이 기록만 보고 같은 일을 이어 하거나 다시 할 수 있을 만큼 구체적으로, 제목 줄(##)로 나눠 적는다: 무엇을 왜 했나, 어떻게 했나(쓴 방법과 순서, 막힌 곳과 푼 방법), 핵심 기준과 숫자, 결정한 것과 근거, 확인한 것과 확인하지 못한 것, 다음에 같은 일을 할 때 알아 둘 것, 남은 일과 사용자가 정할 것. 해당 없는 묶음은 뺀다. 다룬 파일은 여기에 적지 말고 files로 준다' },
    gist: { type: 'string', description: '한 줄 요약(200자 안쪽)' },
    files: { type: 'array', description: '다룬 파일(60개까지). 읽기만 한 참고 자료보다 만들거나 고친 파일과 근거가 된 파일을 준다', items: { type: 'object', properties: { path: { type: 'string', description: '파일의 전체 경로' }, role: { type: 'string', description: '만듦(새로 만든 파일), 고침(있던 파일을 고침), 읽음(근거나 참고로 읽기만 함) 가운데 하나. 만듦과 고침은 산출물 칸에 파일 이름이 들어간다' }, note: { type: 'string', description: '그 파일로 한 일 한 줄. 예: 답변 초안 작성, 숫자의 근거로 읽음' } }, required: ['path'] } },
    type: { type: 'string', description: '이 일의 유형. 문서 작성, 분석과 계산, 자료 조사, 검토와 수정, 정리, 개발, 연락, 기타 가운데 가장 가까운 하나' },
    status: { type: 'string', description: '진행 중(남은 일이 있다), 확인 필요(사용자가 정하거나 확인할 것이 남았다), 완료(다 끝났다) 가운데 하나' },
    project: { type: 'string', description: '이 일이 속한 프로젝트의 제목이나 id(find_tasks가 준 프로젝트). 주지 않아도 이은 업무에 프로젝트가 적혀 있으면 따라간다' },
    orgs: { type: 'array', items: { type: 'string' }, description: '이 일에 얽힌 회사나 기관의 이름(거래처, 투자사, 감독 기관). 대화에 나온 이름만, 여덟 개까지' },
    tasks: { type: 'array', items: { type: 'string' }, description: '이 일에 해당하는 할 일, 업무, 프로젝트의 id(find_tasks가 준 것). 제목을 줘도 찾는다. 없으면 비운다' },
    folder: { type: 'string', description: '일한 폴더의 전체 경로(작업 폴더)' },
    people: { type: 'array', items: { type: 'string' }, description: '이 일에 얽힌 사람의 이름(요청한 사람, 받을 사람). 대화에 나온 이름만' },
    tags: { type: 'array', items: { type: 'string' }, description: '주제 태그(짧은 명사, 여덟 개까지)' },
    date: { type: 'string', description: 'YYYY-MM-DD. 주지 않으면 오늘' },
    started: { type: 'string', description: '이 일을 시작한 시각 HH:MM(24시간). 대화에서 알 수 있을 때만 준다. 주면 시작부터 남긴 때까지가 시간 칸에 적힌다' },
    tool: { type: 'string', description: 'Claude Code(기본), Claude, 코덱스, 기타 가운데 하나' },
    id: { type: 'string', description: '이미 남긴 작업 기록을 고칠 때만. 그 기록의 id' } }, required: ['title', 'summary'] } },
  { name: 'find_tasks', description: '작업 기록을 이을 할 일, 업무, 프로젝트를 제목으로 찾는다. 제목, 상태, 기한, 프로젝트만 돌려준다. 사용자가 오늘의 핵심 3가지나 일정표에 올려 둔 일에는 오늘계획(시간대)이, 그 시간대가 지금이면 지금이 붙어 앞에 나온다. 낱말을 주지 않으면 완료하지 않은 할 일과 업무를 기한이 가까운 순으로 준다.', inputSchema: { type: 'object', properties: { query: { type: 'string', description: '제목에서 찾을 낱말. 띄어 쓰면 모두 들어 있는 것만' }, limit: { type: 'number', description: '기본 20, 최대 50' } } } },
  { name: 'recent_work', description: '지난 작업 기록을 최근 것부터 읽는다. 같은 폴더(위아래 폴더 포함), 같은 일, 낱말로 좁힌다. 일을 이어서 할 때 지난번에 어디까지 했고 무엇을 정했는지 볼 때 쓴다.', inputSchema: { type: 'object', properties: { folder: { type: 'string', description: '폴더의 전체 경로' }, task: { type: 'string', description: '할 일, 업무, 프로젝트의 id' }, query: { type: 'string', description: '제목과 본문에서 찾을 낱말' }, limit: { type: 'number', description: '기본 5, 최대 20' } } } },
];
// 이 창구에 Claude Code가 마지막으로 연결한 때(설정 화면이 보인다). 10분에 한 번만 적는다
let workSeenAt = 0;
async function workSeen(env: Env) { const now = Date.now(); if (now - workSeenAt < 600000) return; workSeenAt = now; await pullPut(env, { id: 'worklink', updatedAt: now, at: now } as any).catch(() => {}); }
async function callWork(env: Env, name: string, a: any): Promise<string> {
  const { recs, kinds } = await loadAll(env), byId = new Map(recs.map(r => [r.id, r]));
  // 시간을 단서로: 오늘의 핵심 3가지와 일정표에 올려 둔 일, 그 가운데 지금 시간대의 일(한국 시간)
  const kst = new Date(Date.now() + 9 * 3600 * 1000), nowMin = kst.getUTCHours() * 60 + kst.getUTCMinutes(), plan = plannedToday(recs, kstToday(), nowMin);
  if (name === 'find_tasks') { const list = findTasks(recs, kinds, String(a.query || ''), Number(a.limit) || 20, plan); return list.length ? JSON.stringify(list.map(r => taskBrief(r, kinds, plan)), null, 1) : '찾은 일이 없습니다. 낱말을 줄이거나 바꿔 보세요. 해당하는 일이 없으면 tasks를 비우고 남깁니다.'; }
  if (name === 'recent_work') { const list = recentWork(recs, { folder: typeof a.folder === 'string' ? a.folder : '', task: typeof a.task === 'string' ? a.task : '', query: typeof a.query === 'string' ? a.query : '', limit: Number(a.limit) || 5 }); return list.length ? list.map(r => workMarkdown(r, id => byId.get(id)?.title || '')).join('\n\n---\n\n') : '조건에 맞는 작업 기록이 없습니다.'; }
  if (name === 'log_work') {
    const k = kinds.get(WORK_KIND); if (!k || k.hidden) throw new Error('작업 기록 종류가 없습니다(사용자가 지웠을 수 있습니다). 남기지 않고 사용자에게 알려 주세요.');
    const c = cleanWork(a, kstToday()); if (!c.ok) throw new Error(c.why);
    const v = c.value, t = resolveTasks(v.tasks, recs, kinds), old = findWork(recs, v), d = workDoc(v, t.ids, fileRecIds(v.files, recs), old, (old?.props.date || v.date) === kstToday() ? workSlot(v.started, nowMin, old?.props.slot) : '', workProject(v.project, t.ids, recs)), now = Date.now();
    const hint = [...plan].filter(([id, p]) => p.now && !(Array.isArray(d.props.wtasks) && d.props.wtasks.includes(id)) && byId.get(id)).map(([id, p]) => `「${byId.get(id)!.title}」(${p.slot}, id ${id})`);
    const r: Rec = old ? { ...old, title: d.title, body: d.body, props: { ...old.props, ...d.props }, updatedAt: now, cAt: now }
      : { id: crypto.randomUUID(), kind: WORK_KIND, title: d.title, body: d.body, props: { ...Object.fromEntries(k.props.map(p => [p.key, p.type === 'tags' ? [] : null])), ...d.props }, photos: [], createdAt: now, updatedAt: now, cAt: now, owner: 'claude', space: 'home' };
    await upsert(env, [{ type: 'rec', id: r.id, doc: r, updatedAt: now }]);
    const linked = t.ids.map(id => byId.get(id)?.title).filter(Boolean);
    return `작업 기록을 ${old ? '고쳤습니다' : '남겼습니다'}: "${r.title}" (id ${r.id}).${linked.length ? ` 이은 일: ${linked.join(', ')}.` : ' 이은 일은 없습니다.'}${!linked.length && hint.length ? ` 지금 시간대에 하기로 잡아 둔 일이 있습니다: ${hint.join(', ')}. 이 작업이 그 일이면 이 기록의 id와 tasks를 주어 다시 불러 이으세요.` : ''}${t.missed.length ? ` 찾지 못한 일: ${t.missed.join(', ')}. find_tasks로 찾아 id를 주면 이 기록에 더할 수 있습니다.` : ''} 같은 세션에서 다시 남길 때는 이 id를 주세요.`;
  }
  throw new Error('이 창구에 없는 도구입니다: ' + name);
}

// MCP(Streamable HTTP). 상태를 두지 않고 요청 하나에 답 하나를 JSON으로 돌려준다.
async function mcp(req: Request, env: Env, work = false): Promise<Response> {
  if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  const msg: any = await req.json().catch(() => null);
  if (!msg) return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON을 읽지 못했습니다' } }, 400);
  const one = async (m: any) => {
    if (m.id === undefined || m.id === null) return null; // 알림에는 답하지 않는다
    try {
      if (m.method === 'initialize' && !work) return { jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'jachwi', title: '결', version: '1.9.0' }, instructions: '결 앱은 사용자의 개인 기록 공간이다(일기, 영화와 책과 음악, 가계부, 할 일, 집안일, 회의록, 메모). 표지를 붙일 때는 find_cover로 후보를 받아 set_cover로 붙인다. 기록을 만들거나 고치기 전에 list_kinds로 속성 이름을 확인한다. 사용자가 시키지 않은 기록은 지우거나 덮어쓰지 않는다. 일기 초안을 쓸 때는 day_footprint로 재료를 모은다. 메모에는 단계 속성이 있다(임시, 문헌, 영구, 구조. 비어 있으면 임시). 메모끼리는 본문의 [[제목]]으로 연결한다. 요리: 재료는 add_foods로 한 번에 등록하고, 사진은 get_photo로 보고, 레시피 링크는 read_link로 읽는다. 사진에서 읽지 못한 날짜나 링크에 없는 레시피는 지어내지 않는다. 손글씨 사진에서 옮겨 적은 글은 add_handwriting으로 넣고, 읽지 못한 단어는 [?]로 적는다. 회의록을 get_record로 열면 그 회의에서 나온 할 일이 아래에 함께 나온다. 기록 사이의 관계(프로젝트, 본문 연결, 회의에서 나옴, 출처 따위)는 get_relations로, 사람이나 장소 이름으로 이어진 기록은 find_by_name으로 읽는다. 사용자가 자료(표나 목록)를 표로 만들어 달라고 하면 list_kinds로 같은 내용을 담는 종류가 있는지 먼저 보고, 있으면 add_rows로 그 종류에 넣고, 없으면 create_table로 표를 만든 뒤 add_rows로 줄을 넣는다(어느 기록 안에 두라고 하면 parent에 그 기록의 id). 칸 이름은 짧은 한국어로, 유형은 값에 맞게(가짓수가 적으면 선택, 쉼표로 나뉜 짧은 값이면 태그) 정한다. 줄 값은 자료에 있는 그대로 넣고 지어내지 않는다. 표나 종류를 칸반, 캘린더, 리스트 같은 다른 보기로 보여 달라거나 정렬과 필터를 바꿔 달라고 하면 set_view로 그 표의 보기 설정만 바꾸고 기록은 고치지 않는다. 가계부: 카드 문자로 들어오는 지출은 같은 가맹점의 가장 최근 지출에 적힌 분류, 태그, 제목을 저절로 따른다. 사용자가 어느 가맹점의 지출을 앞으로 일관되게 반영해 달라고 하면, 그 가맹점의 가장 최근 지출을 update_record로 원하는 분류와 태그로 고치고 다음부터 같은 가맹점은 그대로 들어온다고 알린다. 기록의 종류를 바꿔 달라는 요청(개인의 할 일을 업무로 따위)은 move_record로 한다. 가맹점 이름에 어떤 말이 들어 있으면 늘 같은 분류로 넣어 달라는 요청(예: CU는 앞으로 편의점으로)은 set_spend_rule로 규칙을 만든다(분류가 선택지에 없으면 함께 더해진다). 분류 같은 선택 속성에 선택지만 더해 달라는 요청은 add_options로 한다. 선택지를 지우거나 이름을 바꾸는 일, 속성을 더하거나 지우는 일은 도구가 없으니 설정이나 표 머리의 칸 메뉴에서 직접 하도록 안내한다. 기록 안의 표는 get_record로 그 기록의 표 이름을 보고 parent에 그 기록의 id를 준다. 쓸 수 있는 보기와 지금 보기는 list_kinds의 보기에 있다.' } };
      if (m.method === 'ping') return { jsonrpc: '2.0', id: m.id, result: {} };
      if (work && m.method === 'initialize') { await workSeen(env); return { jsonrpc: '2.0', id: m.id, result: { protocolVersion: m.params?.protocolVersion || '2025-06-18', capabilities: { tools: { listChanged: false } }, serverInfo: { name: 'gyeol-work', title: '결 작업 기록', version: '1.9.0' }, instructions: WORK_GUIDE } }; }
      if (m.method === 'tools/list') return { jsonrpc: '2.0', id: m.id, result: { tools: work ? WORK_TOOLS : TOOLS } };
      if (m.method === 'tools/call') { try { const out = work ? await callWork(env, m.params?.name, m.params?.arguments || {}) : await callTool(env, m.params?.name, m.params?.arguments || {}); return { jsonrpc: '2.0', id: m.id, result: typeof out === 'string' ? { content: [{ type: 'text', text: out }] } : out }; } catch (e: any) { return { jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: String(e?.message || e) }], isError: true } }; } }
      return { jsonrpc: '2.0', id: m.id, error: { code: -32601, message: '지원하지 않는 요청입니다: ' + m.method } };
    } catch (e: any) { return { jsonrpc: '2.0', id: m.id, error: { code: -32603, message: String(e?.message || e) } }; }
  };
  if (Array.isArray(msg)) { const out = (await Promise.all(msg.map(one))).filter(Boolean); return out.length ? json(out) : new Response(null, { status: 202 }); }
  const out = await one(msg); return out ? json(out) : new Response(null, { status: 202 });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url), path = url.pathname;
    if (!path.startsWith('/api/') && path !== '/mcp' && path !== '/mcp/work') return env.ASSETS.fetch(req);
    // 다른 웹 사이트가 보낸 요청은 비밀번호를 보기 전에 거른다(origin.ts). 화면 파일은 누구에게나 같은 것이라 거르지 않는다
    const block = originBlock({ host: req.headers.get('Host') || url.host, proto: url.protocol, origin: req.headers.get('Origin') || '', site: req.headers.get('Sec-Fetch-Site') || '', open: !!env.TOKEN && env.TOKEN !== 'dev' });
    if (block) return json({ error: block }, 403);
    if (path === '/api/capture') return capture(req, env, url); // 아이폰 단축어. 비밀번호를 머리말로만 받고 답을 한 문장으로 주려고 앞에서 따로 검사한다
    const token = env.TOKEN || 'dev', given = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '';
    if (given !== token) return json({ error: '비밀번호가 맞지 않습니다' }, 401);
    await setup(env);
    if (path === '/mcp') return mcp(req, env);
    if (path === '/mcp/work') return mcp(req, env, true); // 다른 폴더의 Claude Code 세션이 쓰는 좁은 창구(작업 기록)
    if (path === '/api/ping') return json({ ok: true, now: Date.now() });
    if (path === '/api/auto/due') { // 다리가 물어보면 지금 할 자동화 일을 알려 준다. 켜고 끄기와 실행 시각은 설정에 있고, 판단은 prefs.ts의 autoJobs가 한다
      const { recs, kinds, settings, gone } = await loadAll(env), T = kstToday(), hidden = prefsOf(settings).hidden, hour = Number(url.searchParams.get('hour')) || 0, dow = Number(url.searchParams.get('dow')), fc = recs.filter(r => r.kind === 'focus'), weekAgo = new Date(Date.parse(T) - 5 * 86400000).toISOString().slice(0, 10);
      // 주기 정리(sweep.ts): 켜 두었을 때만 상태 문서를 읽어 이번 주의 것을 이미 돌았는지 본다. 요일과 시는 다리가 알려 준 이 맥의 시각이다
      const sw = prefsOf(settings).sweep, clock = { day: T, dow: Number.isInteger(dow) && dow >= 0 && dow <= 6 ? dow : 0, hour: hour >= 0 && hour <= 23 ? Math.floor(hour) : 0 };
      const names = autoJobs(settings, { hour, dow, quizToday: recs.some(r => r.kind === 'quiz' && r.props.date === T), diaryToday: recs.some(r => r.kind === 'diary' && r.props.date === T),
        diaryAsked: recs.some(r => r.kind === 'ask' && r.props.date === T && r.title.startsWith('일기 초안')), reviewedLately: recs.some(r => r.kind === 'ask' && r.title.startsWith('돌아보기') && String(r.props.date) >= weekAgo), dinnerToday: recs.some(r => r.kind === 'dinner' && r.props.date === T), cookReady: dinnerReady(recs),
        focusToday: coreOf(fc, T).length > 0, focusReady: focusOn(kinds, hidden) && focusCandidates(focusTasks(recs, kinds, hidden), kinds, T, [], fc).length > 0,
        agendaToday: !!(await agendaGet(env, T)), agendaReady: focusOn(kinds, hidden), docsDue: await docsDue(env), sweepDue: sw.on && sweepDue(sw, sweepStateOf(await pullGet(env, 'sweep')), { ...clock, ms: Date.now() }), packDue: kinds.has('wpack') && packsDue(recs.filter(r => r.kind === 'wpack'), [...recs, ...gone].filter(r => r.kind === 'wtask'), T, prefsOf(settings).weekStart).length > 0 });
      // 방금 설치해 처음 고르기도 끝내지 않은 저장소(시작한 표시가 없고 기록도 없다)에서는 자동화를 돌리지 않는다. 받은 사람이 앱을 열어 보기도 전에 구독 사용량을 쓰지 않게 하려는 것이다
      if (!settings?.started && !recs.length) names.length = 0;
      const JOB: Record<string, [string, unknown]> = { sms: ['/api/pull/sms', { auto: true }], notes: ['/api/pull/notes', { auto: true }], remind: ['/api/remind/sync', {}], docs: ['/api/docs/scan', { auto: true }], quiz: ['/api/quiz', {}], agenda: ['/api/agenda', {}], focus: ['/api/focus', {}], dinner: ['/api/dinner', {}], diary: ['/api/ask', { auto: 'diary' }], review: ['/api/ask', { auto: 'review' }], pack: ['/api/work/pack', {}], sweep: ['/api/sweep', { auto: true, slot: sweepSlot(sw, clock) }] };
      // 말로 만든 규칙: 지금 조건이 맞는 것을 고른다(판단은 rules.ts의 rulesDue). 회의 정리는 기본 제공 규칙이라 같은 틀에서 돈다
      const rules = rulesOf(settings), marks = new Map<string, Mark>();
      if (rules.some(r => r.on && r.when.type === 'set')) for (const row of (await env.DB.prepare("SELECT doc FROM docs WHERE type = 'mark'").all()).results as { doc: string }[]) { const k: Mark = JSON.parse(row.doc); marks.set(markId(k.rec, k.key), k); }
      // 관계를 조건이나 대상으로 쓰는 규칙이 켜져 있을 때만 관계 색인을 만든다. 대상이 하나도 없으면 그 일은 내지 않는다(다음에 대상이 생기면 그때 돈다)
      const relRules = rules.some(r => r.on && ((r.when.type !== 'time' && 'rel' in r.when && r.when.rel) || r.scope)), rix = relRules ? ruleIndex(recs, kinds, settings) : null;
      const related = (id: string) => new Set(rix ? relationsOf(rix, id).map(x => x.id) : []);
      const ruled = (rules.some(r => r.on) ? rulesDue(rules, recs, ruleRuns(recs, gone), { now: Date.now(), today: T, hour, dow, cap: ruleCap(settings), marks, related }) : []).filter(d => !d.rule.scope || !d.rec || (rix && scopeTargets(rix, d.rec, d.rule.scope).length));
      const ruleJobs = ruled.map(d => d.rule.builtin === 'meeting' ? { name: '규칙: 회의 정리', path: '/api/meeting', body: { id: d.rec!.id, rule: 'meeting' } } : { name: '규칙: ' + d.rule.name.slice(0, 40), path: '/api/ask', body: { auto: 'rule', rule: d.rule.id, ...(d.rec ? { target: d.rec.id } : {}) } });
      // jobs는 다리가 그대로 실행할 주소와 내용이다. due는 예전 다리(이름만 받던 때)를 위해 남겨 둔다
      return json({ jobs: [...names.map(n => ({ name: n, path: JOB[n][0], body: JOB[n][1] })), ...ruleJobs], due: names.filter(n => n !== 'dinner' && n !== 'focus' && n !== 'agenda' && n !== 'pack' && n !== 'sms' && n !== 'notes' && n !== 'docs' && n !== 'sweep'), backup: settings?.auto?.backup !== false, keep: prefsOf(settings).backupKeep, photos: prefsOf(settings).backup.photos, icloud: prefsOf(settings).backup.icloud, today: T });
    }
    if (path === '/api/quiz/today') return quizToday(env, false);
    if (path === '/api/quiz' && req.method === 'POST') { const a: any = await req.json().catch(() => ({})); return quizToday(env, true, !!a.again); }
    if (path === '/api/dinner' && req.method === 'POST') { const a: any = await req.json().catch(() => ({})); return dinnerToday(env, !!a.again); }
    if (path === '/api/focus' && req.method === 'POST') return focusToday(env);
    if (path === '/api/agenda' && req.method === 'POST') return agendaFetch(env);
    if (path === '/api/agenda/range' && req.method === 'POST') return agendaRange(req, env);
    if (path === '/api/inbound' && req.method === 'POST') return inboundRun(req, env);
    if (path === '/api/calendar/send' && req.method === 'POST') return calendarSend(req, env);
    if (path === '/api/meeting' && req.method === 'POST') return meetingTidy(req, env);
    if (path === '/api/relate' && req.method === 'POST') return relate(req, env);
    if (path === '/api/tidy' && req.method === 'POST') return tidy(req, env);
    if (path === '/api/ingest/plan' && req.method === 'POST') return ingestPlanApi(req, env);
    // 주기 정리(sweep.ts): 설정에서 켠 일정(다리가 /api/auto/due에서 받은 것)과 화면의 「지금 정리」만 부른다
    if (path === '/api/sweep' && req.method === 'POST') return sweepRun(env, await req.json().catch(() => ({})));
    if (path === '/api/meeting/link' && req.method === 'POST') return meetingLink(req, env);
    if (path === '/api/inbox/sort' && req.method === 'POST') return inboxSort(env);
    if (path === '/api/workout' && req.method === 'POST') return workouts(req, env);
    if (path === '/api/work/setup' && req.method === 'POST') { // 업무 공간의 종류와 예시 데이터를 한 번만 넣는다
      const { recs, kinds } = await loadAll(env), now = Date.now(), ks = workKinds(now).filter(k => !kinds.has(k.id)), ids = new Set(workKinds().map(k => k.id));
      const list = recs.some(r => ids.has(r.kind)) ? [] : workSamples(kstToday()).map((x, i): Rec => ({ id: crypto.randomUUID(), ...x, photos: [], createdAt: now + i, updatedAt: now, owner: 'me', space: 'home', sample: true }));
      await upsert(env, [...ks.map(k => ({ type: 'kind', id: k.id, doc: k, updatedAt: now })), ...list.map(r => ({ type: 'rec', id: r.id, doc: r, updatedAt: now }))]);
      return json({ kinds: ks.length, recs: list.length });
    }
    if (path === '/api/work/pack' && req.method === 'POST') return packStart(env);
    if (path === '/api/quiz/import' && req.method === 'POST') return quizImport(req, env);
    if (path === '/api/photos/day') { // 사진 앱: 날짜나 기간의 사진 목록
      if (!(await photosOn(env))) return json({ error: PHOTOS_OFF, off: true }, 403);
      const from = url.searchParams.get('from') || '', tz = Number(url.searchParams.get('tz')), r = await photoDay(env, from, url.searchParams.get('to') || from, Number.isInteger(tz) && Math.abs(tz) <= 840 ? tz : 540); return json(r.out, r.status);
    }
    const ph = path.match(/^\/api\/photos\/thumb\/([0-9A-Fa-f-]{36})$/); if (ph) return photoThumb(env, ph[1]);
    if (path === '/api/photos/add' && req.method === 'POST') return photoAdd(req, env);
    // 끌어오기: 카드 승인 문자와 메모 앱. 설정에서 켰을 때만 다리로 넘긴다
    if (path === '/api/remind/sync' && req.method === 'POST') return remindSync(env);
    if (path === '/api/claude/status') return claudeStatus(env);
    if (path === '/api/claude/test' && req.method === 'POST') return claudeTest(env);
    if (path === '/api/claude/work' && req.method === 'POST') return claudeWork(req, env);
    if (path === '/api/pull/sms' && req.method === 'POST') { const a: any = await req.json().catch(() => ({})); return pullSms(env, a?.auto === true); }
    if (path === '/api/pull/notes' && req.method === 'POST') { const a: any = await req.json().catch(() => ({})); return pullNotes(env, a?.auto === true); }
    if (path === '/api/pull/senders') return pullSenders(env);
    if (path === '/api/pull/folders') return pullFolders(env);
    // 폴더의 문서(docs.ts): 설정에서 켰을 때만 다리로 넘긴다. 훑기는 규칙으로만, 읽히기는 화면의 버튼으로만
    if (path === '/api/docs/scan' && req.method === 'POST') return docsScan(env, await req.json().catch(() => ({})));
    if (path === '/api/docs/read' && req.method === 'POST') return docsRead(env, await req.json().catch(() => ({})));
    if (path === '/api/docs/check') return docsCheck(env);
    if (path === '/api/docs/reveal' && req.method === 'POST') return docsReveal(req, env);
    if (path === '/api/docs/export' && req.method === 'POST') return docsExport(env);
    if (path === '/api/ask' && req.method === 'POST') return ask(req, env);
    if (path === '/api/parse' && req.method === 'POST') return parseWords(req, env);
    if (path === '/api/ask/pending') return json(await pendingAsks(env));
    if (path === '/api/ask/done' && req.method === 'POST') { const a: any = await req.json().catch(() => ({})); return json({ status: await finishAsk(env, String(a.id), !!a.ok, String(a.text || '')) }); }
    if (path === '/api/sync' && req.method === 'POST') {
      const { since = 0, push = [] } = (await req.json()) as { since?: number; push?: any[] };
      if (push.length) {
        // 규칙이 지켜보는 속성("어떤 값으로 바뀌면")을 사용자가 바꿨으면 그 값과 때를 표시로 적어 둔다. 켜 둔 규칙이 없으면 아무것도 하지 않는다
        const cand = push.filter(x => x?.type === 'rec' && x.doc && !x.doc.deleted), marks: Mark[] = [];
        if (cand.length) { const row = await env.DB.prepare("SELECT doc FROM docs WHERE type = 'settings' LIMIT 1").first(), watch = watchKeys(rulesOf(row ? JSON.parse(row.doc as string) : null)), seen = cand.filter(x => watch.has(x.doc.kind)), now = Date.now();
          for (let i = 0; i < seen.length; i += 40) { const part = seen.slice(i, i + 40), rows = (await env.DB.prepare(`SELECT id, doc FROM docs WHERE type = 'rec' AND id IN (${part.map(() => '?').join(',')})`).bind(...part.map(x => x.id)).all()).results as { id: string; doc: string }[], old = new Map(rows.map(r => [r.id, JSON.parse(r.doc) as Rec]));
            for (const x of part) { const o = old.get(x.id); if (o && o.updatedAt >= (Number(x.updatedAt) || 0)) continue; marks.push(...marksFor(watch, o, x.doc, now)); } } }
        await upsert(env, push);
        if (marks.length) await upsert(env, marks.map(k => ({ type: 'mark', id: markId(k.rec, k.key), doc: k, updatedAt: k.at })));
      }
      const rows = (await env.DB.prepare('SELECT type, id, doc, seq FROM docs WHERE seq > ?1 ORDER BY seq LIMIT 1001').bind(Number(since) || 0).all()).results as any[];
      const list = rows.slice(0, 1000);
      return json({ changes: list.map(r => ({ type: r.type, id: r.id, doc: JSON.parse(r.doc) })), cursor: list.length ? list[list.length - 1].seq : Number(since) || 0, more: rows.length > 1000 });
    }
    const m = path.match(/^\/api\/blob\/([\w-]+)\/(full|thumb)$/);
    if (m) {
      const key = `${m[1]}/${m[2]}`;
      if (req.method === 'PUT') { await env.BLOBS.put(key, req.body, { httpMetadata: { contentType: req.headers.get('Content-Type') || 'image/jpeg' } }); return json({ ok: true }); }
      // 영상(2026-12-12): 사파리와 맥 앱은 영상을 구간으로 나눠 받는다. Range가 오면 그 구간만 준다
      const rg = (req.headers.get('Range') || '').match(/^bytes=(\d*)-(\d*)$/);
      if (rg && (rg[1] || rg[2])) {
        const h = await env.BLOBS.head(key); if (!h) return json({ error: '없는 사진입니다' }, 404);
        const size = h.size, start = rg[1] ? Number(rg[1]) : Math.max(0, size - Number(rg[2])), end = rg[1] && rg[2] ? Math.min(size - 1, Number(rg[2])) : size - 1;
        if (!(start >= 0 && start <= end && start < size)) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
        const part = await env.BLOBS.get(key, { range: { offset: start, length: end - start + 1 } }); if (!part) return json({ error: '없는 사진입니다' }, 404);
        return new Response(part.body, { status: 206, headers: { 'Content-Type': h.httpMetadata?.contentType || 'image/jpeg', 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable' } });
      }
      const o = await env.BLOBS.get(key); if (!o) return json({ error: '없는 사진입니다' }, 404);
      return new Response(o.body, { headers: { 'Content-Type': o.httpMetadata?.contentType || 'image/jpeg', 'Content-Length': String(o.size), 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=31536000, immutable' } });
    }
    return json({ error: '없는 주소입니다' }, 404);
  },
};
