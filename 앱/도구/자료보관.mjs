// 자료실에 자료를 넣거나 고친다. 모임의 레터와 기록, 교육자료처럼 묶음으로 쌓이는 것을 본문까지 담는다. 주소가 같은 자료는 고쳐 쓴다.
// 목록 파일: [{ "title", "url", "date", "series"(묶음), "form"(형식), "issue"(회차), "tags": [], "summary", "body" }]
// 쓰는 법: node 도구/자료보관.mjs <목록.json> [--replace]   (--replace는 목록에 없는 자료실 기록을 지운다. 결 앱이 켜져 있어야 한다)
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
const SERVER = (process.env.JACHWI_URL || 'http://127.0.0.1:8787').replace(/\/$/, ''), TOKEN = process.env.JACHWI_TOKEN || 'dev', replace = process.argv.includes('--replace');
const sync = async body => { const r = await fetch(SERVER + '/api/sync', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('서버 ' + r.status); return r.json(); };
const have = new Map(); let cursor = 0, more = true;
while (more) { const j = await sync({ since: cursor }); for (const c of j.changes) if (c.type === 'rec' && c.doc.kind === 'artifact') { if (c.doc.deleted) have.delete(c.id); else have.set(c.id, c.doc); } cursor = j.cursor; more = j.more; }
const bySrc = new Map([...have.values()].map(r => [r.props.src, r])), list = JSON.parse(readFileSync(process.argv[2], 'utf8')), now = Date.now(), push = [], kept = new Set();
let added = 0, fixed = 0;
list.forEach((a, i) => {
  const old = bySrc.get(a.url), body = [a.summary ? '요약\n' + a.summary : '', a.body || ''].filter(Boolean).join('\n\n');
  const props = { series: a.series || null, form: a.form || null, issue: a.issue || null, src: a.url, date: a.date || null, tags: a.tags || [] };
  const doc = old ? { ...old, title: a.title, body: body || old.body, props: { ...old.props, ...props }, updatedAt: now } : { id: randomUUID(), kind: 'artifact', title: a.title, body, props, photos: [], createdAt: now + i, updatedAt: now, owner: 'me', space: 'home' };
  old ? fixed++ : added++; kept.add(doc.id); push.push({ type: 'rec', id: doc.id, doc, updatedAt: now });
});
let removed = 0;
if (replace) for (const r of have.values()) if (!kept.has(r.id)) { push.push({ type: 'rec', id: r.id, doc: { ...r, deleted: true, updatedAt: now }, updatedAt: now }); removed++; }
await sync({ since: cursor, push });
console.log(`자료실: 새로 넣음 ${added}건, 고침 ${fixed}건${replace ? `, 지움 ${removed}건` : ''}.`);
