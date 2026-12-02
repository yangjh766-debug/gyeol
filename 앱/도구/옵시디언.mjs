// 결 앱의 기록을 옵시디언 보관함으로 내보낸다(한 방향). 보관함 안의 "결" 폴더는 이 도구가 관리한다.
// 쓰는 법: node 도구/옵시디언.mjs [보관함 경로]   (서버가 켜져 있어야 한다)
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';
import { builtinKinds, toMarkdown } from '../src/model.ts';

const URL = process.env.JACHWI_URL || 'http://127.0.0.1:8787/', TOKEN = process.env.JACHWI_TOKEN || 'dev';
const vault = process.argv[2] || join(homedir(), 'Documents', 'Obsidian Vault');
if (!existsSync(vault)) { console.error(`보관함 폴더가 없습니다: ${vault}`); process.exit(1); }
const out = join(vault, '결');
if (existsSync(join(vault, '자취')) && !existsSync(out)) renameSync(join(vault, '자취'), out); // 이름을 바꾸기 전에 내보낸 폴더

// 서버에서 전부 받아 온다
const docs = []; let since = 0, more = true;
while (more) {
  const r = await fetch(URL + 'api/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ since, push: [] }) }).catch(() => null);
  if (!r) { console.error('결 서버에 닿지 않습니다. "결 열기"로 먼저 켜 주세요.'); process.exit(1); }
  if (r.status === 401) { console.error('암호가 맞지 않습니다. JACHWI_TOKEN에 암호를 넣어 실행해 주세요.'); process.exit(1); }
  const j = await r.json(); docs.push(...j.changes); since = j.cursor; more = j.more;
}
const kinds = new Map(builtinKinds().map(k => [k.id, k]));
for (const d of docs) if (d.type === 'kind') kinds.set(d.id, d.doc);
const recs = docs.filter(d => d.type === 'rec' && !d.doc.deleted && d.doc.kind !== 'stress' && d.doc.kind !== 'file').map(d => d.doc); // 파일 기록(폴더의 문서, docs.ts)은 이미 맥에 원본이 있으므로 내보내지 않는다(내보낸 것을 다시 읽어 들이는 고리도 막는다)

// 이미 내보낸 파일을 id로 찾아 둔다. id가 적힌 파일만 이 도구가 만든 것으로 본다.
const have = new Map();
const walk = dir => { for (const e of readdirSync(dir, { withFileTypes: true })) { const p = join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith('.md')) { const m = readFileSync(p, 'utf8').match(/^id: (.+)$/m); if (m) have.set(m[1].trim(), p); } } };
if (existsSync(out)) walk(out);

const safe = s => (s || '제목 없음').replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || '제목 없음';
const used = new Set(); let wrote = 0, same = 0, removed = 0;
const titleOf = new Map(recs.map(r => [r.id, r.title])); // 관계 속성의 id를 제목 연결로 적는다
for (const r of recs) {
  const k = kinds.get(r.kind), dir = join(out, safe(k?.name ?? r.kind)); mkdirSync(dir, { recursive: true });
  let path = join(dir, safe(r.title) + '.md');
  if (used.has(path)) path = join(dir, `${safe(r.title)} ${r.id.slice(0, 6)}.md`); // 제목이 같은 기록
  used.add(path);
  const text = toMarkdown(r, k, id => titleOf.get(id)), old = have.get(r.id);
  if (old && old !== path) { rmSync(old, { force: true }); }
  if (existsSync(path) && readFileSync(path, 'utf8') === text) { same++; continue; }
  writeFileSync(path, text); wrote++;
}
const ids = new Set(recs.map(r => r.id));
for (const [id, p] of have) if (!ids.has(id) && existsSync(p)) { rmSync(p, { force: true }); removed++; }
writeFileSync(join(out, '이 폴더에 대하여.md'), `결 앱에서 내보낸 기록입니다. 이 폴더의 파일은 내보낼 때마다 결 앱의 내용으로 다시 쓰입니다.\n여기서 고친 내용은 결 앱으로 돌아가지 않으니, 고칠 것은 결 앱에서 고쳐 주세요.\n\n마지막으로 내보낸 때: ${new Date().toLocaleString('ko-KR')}\n기록 ${recs.length}건\n`);
console.log(`보관함 "${out}"에 내보냈습니다. 새로 쓰거나 고친 파일 ${wrote}개, 그대로인 파일 ${same}개, 지운 파일 ${removed}개.`);
