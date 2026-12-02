// 작업 기록(2026-12-02, 사용자 요청: 다른 폴더의 Claude Code 세션에서 클로드와 한 일이 결에 쌓이게).
// Claude Code의 세션이 일 한 덩어리를 마치면 서버의 좁은 창구(/mcp/work)로 무엇을 왜 어떻게 했는지, 다룬 파일, 결정과 근거, 남은 일을 적어 넣는다.
// 기록 하나가 「작업 기록」 종류(worklog)의 기록 하나다. 해당하는 할 일, 업무, 프로젝트에는 숨은 값 wtasks(HIDDEN_RELS의 작업한 일)로 잇고,
// 다룬 파일이 파일 기록(폴더의 문서 추가)으로 이미 있으면 숨은 값 wdocs(다룬 문서)로 잇는다. 사람은 사람 칸(people)의 이름으로 이어진다.
// 여기에는 계산만 둔다(서버와 시험이 함께 쓴다): 받은 값 다듬기, 이을 일 찾기, 본문 만들기, 같은 기록 찾기와 고치기, 지난 작업 읽기.
import type { Kind, Rec } from './model';
import { isDone } from './model';
import { parseSlot } from './focus';

export const WORK_KIND = 'worklog';
export const WORK_TOOLS_SEL = ['Claude Code', 'Claude', '코덱스', '기타'];
export const WORK_TYPES = ['문서 작성', '분석과 계산', '자료 조사', '검토와 수정', '정리', '개발', '연락', '기타'];
export const WORK_STATUS = ['진행 중', '확인 필요', '완료']; // 남은 일이 있으면 진행 중, 사용자가 정할 것이 남았으면 확인 필요, 다 끝났으면 완료
export const FILE_ROLES = ['만듦', '고침', '읽음'];
export const TASK_KINDS = ['todo', 'wtask', 'wproject']; // 작업 기록을 이을 수 있는 종류. 이 창구가 제목을 읽는 종류도 이 셋뿐이다
export const WL = { title: 120, body: 20000, gist: 200, files: 60, path: 400, note: 200, tasks: 10, people: 12, tags: 8, folder: 400 };
export const FILES_HEAD = '## 다룬 파일';

export interface WorkFile { p: string; n?: string; r?: string } // r: 그 파일로 한 일의 갈래(만듦, 고침, 읽음)
export interface WorkInput { id?: string; started?: number; type?: string; status?: string; project?: string; orgs: string[]; title: string; body: string; gist: string; date: string; folder: string; tool: string; tasks: string[]; files: WorkFile[]; people: string[]; tags: string[] }

const one = (v: unknown, max: number): string => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '';
const list = (v: unknown, max: number, len: number): string[] => [...new Set((Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : []).map(x => one(x, len)).filter(Boolean))].slice(0, max);
// 홈 폴더는 ~로 적는다(맥의 계정 이름을 기록에 남기지 않는다). 유니코드는 NFC로 맞춘다(맥의 파일 이름은 풀어 쓴 자모로 오기도 한다)
export const tildePath = (p: string): string => p.normalize('NFC').replace(/^\/Users\/[^/]+(?=\/|$)/, '~').replace(/\/+$/, '');
export const folderName = (p: string): string => { const t = tildePath(p), i = t.lastIndexOf('/'); return (i >= 0 ? t.slice(i + 1) : t) || t; };
const validDay = (s: unknown): string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s)) ? s : '';

// 기록에 남기지 않을 값: 주민등록번호 모양, 흔한 인증 값의 모양. 지시문에도 적지 말라고 했지만 한 번 더 가린다
const SECRETS: RegExp[] = [/\b\d{6}-[1-4]\d{6}\b/g, /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}\b/g, /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/g, /\bAKIA[A-Z0-9]{16}\b/g, /\bBearer\s+[A-Za-z0-9._~+/-]{20,}=*/g, /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}\b/g];
export const scrub = (s: string): string => SECRETS.reduce((t, re) => t.replace(re, '[가림]'), s);

// 받은 값 다듬기. 제목과 본문이 없으면 거절하고, 나머지는 한도 안에서 받는다
export function cleanWork(a: any, today: string): { ok: true; value: WorkInput } | { ok: false; why: string } {
  const title = scrub(one(a?.title, WL.title)); if (!title) return { ok: false, why: '제목(title)이 없습니다.' };
  const body = scrub(typeof a?.summary === 'string' ? a.summary.replace(/\r\n?/g, '\n').trim().slice(0, WL.body) : '');
  if (body.replace(/\s/g, '').length < 20) return { ok: false, why: '한 일(summary)이 너무 짧습니다. 무엇을 왜 어떻게 했는지 적어 주세요.' };
  const files: WorkFile[] = [], seen = new Set<string>();
  for (const f of Array.isArray(a?.files) ? a.files : []) {
    const p = tildePath(one(typeof f === 'string' ? f : f?.path, WL.path)); if (!p || seen.has(p)) continue; seen.add(p);
    const n = scrub(one(typeof f === 'string' ? '' : f?.note, WL.note)), r = typeof f !== 'string' && FILE_ROLES.includes(f?.role) ? f.role : ''; files.push({ p, ...(n ? { n } : {}), ...(r ? { r } : {}) }); if (files.length >= WL.files) break;
  }
  const tool = WORK_TOOLS_SEL.includes(a?.tool) ? a.tool : WORK_TOOLS_SEL[0];
  const st = typeof a?.started === 'string' ? /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(a.started.trim()) : null;
  return { ok: true, value: { ...(one(a?.id, 80) ? { id: one(a.id, 80) } : {}), ...(st ? { started: Number(st[1]) * 60 + Number(st[2]) } : {}), ...(WORK_TYPES.includes(a?.type) ? { type: a.type } : {}), ...(WORK_STATUS.includes(a?.status) ? { status: a.status } : {}), ...(one(a?.project, 200) ? { project: one(a.project, 200) } : {}), orgs: list(a?.orgs, 8, 40), title, body, gist: scrub(one(a?.gist, WL.gist)), date: validDay(a?.date) || today, folder: tildePath(one(a?.folder, WL.folder)), tool,
    tasks: list(a?.tasks, WL.tasks, 200), files, people: list(a?.people, WL.people, 40), tags: [...new Set(list(a?.tags, 40, 30).map(t => t.replace(/^#+/, '').trim()).filter(Boolean))].slice(0, WL.tags) } };
}

const norm = (s: string): string => s.normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase();
const taskPool = (recs: Rec[]): Rec[] => recs.filter(r => TASK_KINDS.includes(r.kind) && !r.deleted);
// 이을 일 찾기: id가 맞으면 그것, 아니면 제목이 같은 것(완료하지 않은 것이 먼저, 그다음 최근에 고친 것), 그것도 없으면 제목에 그 말이 든 것이 하나뿐일 때만
export function resolveTasks(tasks: string[], recs: Rec[], kinds: Map<string, Kind>): { ids: string[]; missed: string[] } {
  const pool = taskPool(recs), ids: string[] = [], missed: string[] = [];
  const best = (xs: Rec[]) => [...xs].sort((x, y) => Number(isDone(kinds.get(x.kind), x)) - Number(isDone(kinds.get(y.kind), y)) || y.updatedAt - x.updatedAt)[0];
  for (const t of tasks) {
    const q = norm(t), byId = pool.find(r => r.id === t), same = pool.filter(r => norm(r.title) === q), part = q.length >= 2 ? pool.filter(r => norm(r.title).includes(q)) : [];
    const hit = byId || (same.length ? best(same) : part.length === 1 ? part[0] : undefined);
    if (hit) { if (!ids.includes(hit.id)) ids.push(hit.id); } else missed.push(t);
  }
  return { ids, missed };
}
// 다룬 파일 가운데 파일 기록(docs.ts의 fsrc)으로 이미 있는 것의 id
export function fileRecIds(files: WorkFile[], recs: Rec[]): string[] {
  if (!files.length) return []; const want = new Set(files.map(f => f.p)), out: string[] = [];
  for (const r of recs) { const s = r.kind === 'file' && !r.deleted ? r.props.fsrc : null; if (s && typeof s.root === 'string' && typeof s.rel === 'string' && want.has(tildePath(String(s.root).replace(/\/+$/, '') + '/' + s.rel))) out.push(r.id); }
  return out;
}

// 본문 끝의 다룬 파일 묶음. 다시 적을 때는 그 묶음(다음 제목 줄 앞까지)만 바꾼다
export function withFiles(body: string, files: WorkFile[]): string {
  const lines = body.split('\n'), i = lines.findIndex(l => l.trim() === FILES_HEAD);
  let rest = lines; if (i >= 0) { let j = i + 1; while (j < lines.length && !/^#{1,6}\s/.test(lines[j])) j++; rest = [...lines.slice(0, i), ...lines.slice(j)]; }
  const head = rest.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  return files.length ? `${head}\n\n${FILES_HEAD}\n${files.map(f => `- \`${f.p}\`${f.r ? ` (${f.r})` : ''}${f.n ? ': ' + f.n : ''}`).join('\n')}` : head;
}

// 같은 작업 기록 찾기: 받은 id, 없으면 날짜와 폴더와 제목이 같은 것
export function findWork(recs: Rec[], v: WorkInput): Rec | undefined {
  const pool = recs.filter(r => r.kind === WORK_KIND && !r.deleted);
  return (v.id ? pool.find(r => r.id === v.id) : undefined) || pool.find(r => r.props.date === v.date && (r.props.wdir || '') === v.folder && norm(r.title) === norm(v.title));
}
const union = (a: unknown, b: string[]): string[] => [...new Set([...(Array.isArray(a) ? a.filter(x => typeof x === 'string') : []), ...b])];
// 기록에 적을 값. old가 있으면 고치는 것이다: 이은 일, 파일, 사람, 태그는 더하고(파일의 메모는 새것이 남는다), 본문은 마지막으로 고친 쪽이 클로드였으면 바꾸고 사용자가 손댔으면 아래에 덧붙인다
export function workDoc(v: WorkInput, taskIds: string[], docIds: string[], old?: Rec, slot = '', project = ''): { title: string; body: string; props: Record<string, unknown> } {
  const oldFiles: WorkFile[] = Array.isArray(old?.props.wfiles) ? old!.props.wfiles.filter((f: any) => f && typeof f.p === 'string') : [];
  const files = [...oldFiles.filter(f => !v.files.some(x => x.p === f.p)), ...v.files].slice(-WL.files);
  const mine = !old || old.cAt === old.updatedAt, base = mine ? v.body : `${withFiles(old!.body, [])}\n\n## 이어서 한 일(${v.date})\n${v.body}`;
  return { title: mine ? v.title : old!.title, body: withFiles(base, files).slice(0, WL.body + 8000), props: {
    date: old?.props.date || v.date, ...(slot ? { slot } : {}), type: v.type || old?.props.type || null, status: v.status || old?.props.status || null, ...(project || old?.props.project ? { project: project || old!.props.project } : {}),
    outs: union(old?.props.outs, files.filter(f => f.r === '만듦' || f.r === '고침').map(f => folderName(f.p).slice(0, 60))).slice(-12), orgs: union(old?.props.orgs, v.orgs).slice(0, 12), nfile: files.length, dir: v.folder ? folderName(v.folder) : old?.props.dir || null, tool: v.tool, gist: v.gist || old?.props.gist || null,
    people: union(old?.props.people, v.people).slice(0, 30), tags: union(old?.props.tags, v.tags).slice(0, 20),
    wdir: v.folder || old?.props.wdir || '', wfiles: files, wtasks: union(old?.props.wtasks, taskIds), wdocs: union(old?.props.wdocs, docIds) } };
}

// 프로젝트 칸의 값(업무 공간의 프로젝트 제목): 세션이 준 이름이나 id가 프로젝트 기록과 맞으면 그것, 아니면 이은 일 가운데 프로젝트이거나 프로젝트가 적힌 업무에서. 프로젝트 기록이 없는 이름은 넣지 않는다
export function workProject(given: string | undefined, taskIds: string[], recs: Rec[]): string {
  const ps = recs.filter(r => r.kind === 'wproject' && !r.deleted && r.title), byTitle = (t: unknown) => typeof t === 'string' && t ? ps.find(p => norm(p.title) === norm(t)) : undefined;
  const hit = (given ? ps.find(p => p.id === given) || byTitle(given) : undefined) || taskIds.map(id => recs.find(r => r.id === id && !r.deleted)).map(r => !r ? undefined : r.kind === 'wproject' ? r : byTitle(r.props.project)).find(Boolean);
  return hit ? hit.title : '';
}
// 이을 일을 찾아 줄 때의 한 줄: 제목과 상태, 기한, 프로젝트만. 본문과 다른 속성은 내지 않는다
export function taskBrief(r: Rec, kinds: Map<string, Kind>, plan?: Map<string, Planned>) {
  const k = kinds.get(r.kind), pl = plan?.get(r.id);
  return { ...(pl?.now ? { 지금: true } : {}), ...(pl ? { 오늘계획: pl.slot || '시간 미정' } : {}), id: r.id, 종류: k?.name || r.kind, 제목: r.title, ...(r.props.status ? { 상태: r.props.status } : {}), ...(r.props.date ? { 기한: r.props.date } : {}), ...(typeof r.props.project === 'string' && r.props.project ? { 프로젝트: r.props.project } : {}), ...(isDone(k, r) ? { 완료: true } : {}) };
}
// 시간을 단서로(2026-12-03, 사용자 요청): 오늘의 핵심 3가지나 일정표에 올려 둔 할 일과 업무(핵심 기록의 ref)와 그 시간대.
// 시간대가 지금과 겹치면(앞뒤 30분의 여유) now다. 세션은 제목이 달라도 「지금 하기로 한 일」을 고를 수 있다. 저절로 잇지는 않는다
export interface Planned { slot: string; now: boolean }
export const NOW_PAD = 30;
export function plannedToday(recs: Rec[], today: string, nowMin: number): Map<string, Planned> {
  const m = new Map<string, Planned>();
  for (const f of recs) {
    if (f.kind !== 'focus' || f.deleted || f.props.date !== today || typeof f.props.ref !== 'string') continue;
    const s = typeof f.props.slot === 'string' ? parseSlot(f.props.slot) : null, now = !!s && nowMin >= s.from - NOW_PAD && nowMin <= s.to + NOW_PAD, old = m.get(f.props.ref);
    if (!old || (now && !old.now) || (!old.slot && s)) m.set(f.props.ref, { slot: s ? s.text : old?.slot || '', now: now || !!old?.now });
  }
  return m;
}
const hm = (n: number): string => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
// 작업 기록의 시간 칸: 세션이 시작 시각을 알려 줬으면 그때부터 남긴 때까지. 다시 남기면 처음의 시작 시각을 두고 끝만 늦춘다. 시작을 모르면 비워 둔다
export function workSlot(started: number | undefined, nowMin: number, old?: unknown): string {
  const o = typeof old === 'string' ? parseSlot(old) : null, from = o ? o.from : started;
  return from != null && nowMin > from ? `${hm(from)}~${hm(nowMin)}` : o ? o.text : '';
}
// 할 일, 업무, 프로젝트를 제목으로 찾기. plan을 주면 지금 시간대의 일, 오늘 올려 둔 일을 앞에 둔다(낱말이 없을 때는 완료한 것이어도 넣는다). 낱말을 주지 않으면 완료하지 않은 것을 기한이 가까운 순으로(프로젝트는 뺀다)
export function findTasks(recs: Rec[], kinds: Map<string, Kind>, query: string, limit = 20, plan?: Map<string, Planned>): Rec[] {
  const words = norm(query || '').split(' ').filter(Boolean), done = (r: Rec) => Number(isDone(kinds.get(r.kind), r)), rank = (r: Rec) => { const p = plan?.get(r.id); return p ? (p.now ? 0 : 1) : 2; };
  const pool = taskPool(recs).filter(r => !r.sample && (words.length ? words.every(w => norm(r.title).includes(w)) : plan?.has(r.id) || (r.kind !== 'wproject' && !done(r))));
  return pool.sort((x, y) => rank(x) - rank(y) || done(x) - done(y) || String(x.props.date || '9999').localeCompare(String(y.props.date || '9999')) || y.updatedAt - x.updatedAt).slice(0, Math.max(1, Math.min(50, Math.floor(limit) || 20)));
}

const related = (a: string, b: string): boolean => !!a && !!b && (a === b || a.startsWith(b + '/') || b.startsWith(a + '/'));
// 지난 작업 기록 읽기: 같은 폴더(위아래 폴더 포함), 같은 일, 낱말로 좁히고 최근 것부터
export function recentWork(recs: Rec[], o: { folder?: string; task?: string; query?: string; limit?: number }): Rec[] {
  const folder = o.folder ? tildePath(o.folder) : '', words = norm(o.query || '').split(' ').filter(Boolean);
  return recs.filter(r => r.kind === WORK_KIND && !r.deleted && !r.sample
    && (!folder || related(String(r.props.wdir || ''), folder))
    && (!o.task || (Array.isArray(r.props.wtasks) && r.props.wtasks.includes(o.task)))
    && (!words.length || words.every(w => norm(`${r.title} ${r.props.gist || ''} ${r.body}`).includes(w))))
    .sort((x, y) => String(y.props.date || '').localeCompare(String(x.props.date || '')) || y.updatedAt - x.updatedAt).slice(0, Math.max(1, Math.min(20, Math.floor(o.limit || 5) || 5)));
}
export function workMarkdown(r: Rec, titleOf: (id: string) => string, cap = 4000): string {
  const tasks = (Array.isArray(r.props.wtasks) ? r.props.wtasks : []).map((id: string) => titleOf(id)).filter(Boolean);
  return `## ${r.title} (${r.props.date || '날짜 없음'}${r.props.wdir ? ', ' + r.props.wdir : ''})\nid ${r.id}${r.props.gist ? '\n요약: ' + r.props.gist : ''}${tasks.length ? '\n이은 일: ' + tasks.join(', ') : ''}\n\n${r.body.length > cap ? r.body.slice(0, cap) + '\n(뒤는 줄였습니다)' : r.body}`;
}

// Claude Code에 이 창구를 등록하는 명령(설정 화면과 안내문이 보인다). 비밀번호를 따로 정하지 않았으면 기본값이 들어간다
export const WORK_SERVER = 'gyeol';
export const workCmd = (origin: string, token: string): string => `claude mcp add --scope user --transport http ${WORK_SERVER} ${origin.replace(/\/+$/, '')}/mcp/work --header "Authorization: Bearer ${token || 'dev'}"`;
export const WORK_OFF_CMD = `claude mcp remove --scope user ${WORK_SERVER}`;

// 이 창구에 연결한 세션이 처음에 읽는 안내. Claude Code는 이 글을 앞의 2천 자쯤만 읽으므로 짧게 둔다
export const WORK_GUIDE = [
  '결은 사용자의 개인 기록 앱이다. 이 창구는 Claude Code에서 사용자와 한 일을 결에 「작업 기록」으로 쌓고, 지난 작업 기록을 다시 읽는 데만 쓴다.',
  '언제 남기나: 사용자와 하던 일 한 덩어리를 마쳤을 때(산출물을 넘겼을 때, 사용자가 마무리하자고 할 때), 또는 사용자가 결에 남기라고 할 때 log_work를 한 번 부른다. 묻고 답만 한 짧은 대화와 한두 줄 고친 일은 남기지 않는다. 사용자가 남기지 말라고 하면 그 세션에서는 남기지 않는다. 서브에이전트는 남기지 않는다(일을 맡긴 쪽이 남긴다). 남긴 뒤에는 사용자에게 한 줄로 알린다.',
  '무엇을 적나: 몇 달 뒤의 사용자나 다음 세션이 이 기록만 보고 같은 일을 이어 하거나 다시 할 수 있을 만큼 적는다. 제목 줄(##)로 나눈다: 무엇을 왜 했나(요청한 사람과 기한 포함), 어떻게 했나(쓴 방법과 순서, 막힌 곳과 푼 방법), 핵심 기준과 숫자(어떤 기준으로 계산하고 판단했는지, 결과의 주요 값과 그 근거 자료), 결정한 것과 근거, 확인한 것과 확인하지 못한 것, 다음에 같은 일을 할 때 알아 둘 것(다시 쓸 방법, 주의할 점, 자료가 있는 곳), 남은 일과 사용자가 정할 것. 해당 없는 묶음은 뺀다. 요약만 하지 말고 구체적인 이름과 값을 적는다. 다룬 파일은 files에 경로, 갈래(만듦, 고침, 읽음), 그 파일로 한 일을 준다. 유형과 상태도 준다. 대화에 없는 사실은 지어내지 않는다. 비밀번호, 인증 값, 주민등록번호, 계좌번호와 카드 번호는 적지 않는다.',
  '어디에 잇나: 먼저 find_tasks로 이 일에 해당하는 할 일이나 업무를 찾아 tasks에 id를 준다. 「지금」이 붙은 일은 사용자가 이 시간에 하기로 잡아 둔 일이니, 제목이 조금 달라도 대화에서 한 일과 맞으면 그 일에 잇는다. 없으면 비워 둔다(할 일을 새로 만들지 않는다).',
  '이어서 할 때: 같은 세션에서 일이 이어져 다시 남길 때는 처음에 받은 id를 주어 같은 기록을 고친다. 일을 시작할 때 같은 폴더나 같은 일의 지난 작업이 필요하면 recent_work로 읽는다.',
].join('\n');
