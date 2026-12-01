// 결 앱의 백업 파일을 맥에서 만든다. 클로드 다리(클로드다리.mjs)가 하루 한 번 부르고, 직접 실행할 수도 있다.
// 기록만 든 백업은 JSON 하나(결_날짜.json), 사진 포함 백업은 zip 하나(결_날짜.zip: 기록.json과 사진/<id>/full.jpg, thumb.jpg)다. 모양은 src/backup.ts
// iCloud Drive 복사: 설정에서 켰을 때만, 다 만든 백업 파일만 iCloud Drive 폴더(기본은 iCloud Drive의 "결 백업")에 복사한다.
//   먼저 점으로 시작하는 임시 이름으로 다 쓴 뒤 이름을 바꿔, 쓰다 만 파일이 iCloud에 올라가지 않게 한다. 기록 저장소(.data)는 옮기거나 복사하지 않는다.
//   iCloud Drive가 켜져 있지 않으면(폴더가 없으면) 복사하지 않고 알린다. 보관 기간이 지난 파일은 그 폴더에서도 지운다(이 이름 규칙의 파일만).
// 쓰는 법: node 도구/백업.mjs [--사진] [--폴더 저장할 폴더] [--복사 복사할 폴더] [--보관 날 수]   (결 앱이 켜져 있어야 한다. 서버 주소는 JACHWI_URL)
//   --복사를 주지 않으면 iCloud에 복사하지 않는다. 시험은 임시 폴더를 --폴더와 --복사로 준다(실제 iCloud 폴더에 쓰지 않는다)
import { closeSync, copyFileSync, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ZipWriter } from '../src/zip.ts';
import { backupDoc, BACKUP_NAME, photoIds, photoPath, staleBackups } from '../src/backup.ts';

const here = dirname(fileURLToPath(import.meta.url));
export const BACKUP_DIR = process.env.JACHWI_BACKUP_DIR || join(here, '..', '..', '백업');
export const ICLOUD_ROOT = join(homedir(), 'Library', 'Mobile Documents', 'com~apple~CloudDocs');
export const ICLOUD_DIR = process.env.JACHWI_ICLOUD_DIR || join(ICLOUD_ROOT, '결 백업');

// 서버에서 기록, 종류, 설정을 모두 받는다(앱의 맞추기와 같은 길)
async function pull(server, headers) {
  const recs = new Map(), kinds = new Map(); let settings = null, cursor = 0, more = true;
  while (more) {
    const r = await fetch(server + '/api/sync', { method: 'POST', headers, body: JSON.stringify({ since: cursor }) }); if (!r.ok) throw new Error('서버 ' + r.status);
    const j = await r.json();
    for (const c of j.changes) { if (c.type === 'rec') { if (c.doc.deleted || c.doc.kind === 'stress') recs.delete(c.id); else recs.set(c.id, c.doc); } else if (c.type === 'kind') kinds.set(c.id, c.doc); else if (c.type === 'settings') settings = c.doc; }
    cursor = j.cursor; more = j.more;
  }
  return { recs: [...recs.values()], kinds: [...kinds.values()], settings };
}
// 파일에 차례로 쓰고, 다 쓴 뒤에만 제 이름으로 바꾼다
function writer(file) {
  const tmp = join(dirname(file), '.' + file.split('/').pop() + '.part'), fd = openSync(tmp, 'w');
  return { put: b => { let o = 0; while (o < b.length) o += writeSync(fd, b, o, b.length - o); }, done: () => { fsyncSync(fd); closeSync(fd); renameSync(tmp, file); }, fail: () => { try { closeSync(fd); } catch { /* 이미 닫혔으면 넘어간다 */ } rmSync(tmp, { force: true }); } };
}
// 백업 하나를 만든다. 같은 날의 백업이 이미 있으면 다시 만들지 않고 그 파일을 돌려준다(force면 다시 만든다)
export async function makeBackup({ server = 'http://127.0.0.1:8787', token = 'dev', dir = BACKUP_DIR, day, keep = 14, photos = false, force = false, log = () => {} } = {}) {
  day ||= new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  mkdirSync(dir, { recursive: true });
  const name = `결_${day}.${photos ? 'zip' : 'json'}`, file = join(dir, name);
  if (!force && existsSync(file)) return { file, made: false };
  const headers = { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, all = await pull(server.replace(/\/$/, ''), headers);
  const w = writer(file); let n = 0, miss = 0;
  try {
    if (!photos) { w.put(new TextEncoder().encode(JSON.stringify(backupDoc(all.settings, all.kinds, all.recs)))); }
    else {
      const z = new ZipWriter(b => w.put(b)), ids = photoIds(all.recs);
      await z.add('기록.json', new TextEncoder().encode(JSON.stringify(backupDoc(all.settings, all.kinds, all.recs, ids.length))));
      for (const id of ids) {
        const got = [];
        for (const size of ['full', 'thumb']) { const r = await fetch(`${server}/api/blob/${id}/${size}`, { headers: { Authorization: 'Bearer ' + token } }).catch(() => null); got.push(r?.ok ? new Uint8Array(await r.arrayBuffer()) : null); }
        if (!got[0]) { miss++; continue; } // 아직 서버에 올라오지 않은 사진(그 기기에만 있는 것)
        await z.add(photoPath(id, 'full'), got[0]); await z.add(photoPath(id, 'thumb'), got[1] || got[0]); n++;
      }
      await z.finish();
    }
    w.done();
  } catch (e) { w.fail(); throw e; }
  for (const f of staleBackups(readdirSync(dir), keep)) rmSync(join(dir, f), { force: true }); // 보관 기간은 설정을 따른다
  log(`백업: ${file} (기록 ${all.recs.length}건${photos ? `, 사진 ${n}장${miss ? `, 서버에 없는 사진 ${miss}장` : ''}` : ''})`);
  return { file, made: true, recs: all.recs.length, photos: n, missing: miss };
}
// 다 만든 백업 파일을 복사한다. 같은 크기의 파일이 이미 있으면 건너뛴다. 임시 이름으로 다 복사한 뒤 이름을 바꾼다
export function copyBackup(file, to, keep = 14, { needRoot = to === ICLOUD_DIR && !process.env.JACHWI_ICLOUD_DIR } = {}) {
  if (!BACKUP_NAME.test(file.split('/').pop())) throw new Error('결 앱의 백업 파일이 아닙니다: ' + file);
  if (needRoot && !existsSync(ICLOUD_ROOT)) return { copied: false, why: 'iCloud Drive 폴더를 찾지 못했습니다. 시스템 설정에서 iCloud Drive를 켜야 복사할 수 있습니다' };
  mkdirSync(to, { recursive: true });
  const name = file.split('/').pop(), dst = join(to, name), part = join(to, '.' + name + '.part');
  if (existsSync(dst) && statSync(dst).size === statSync(file).size) return { copied: false, file: dst, why: '이미 복사되어 있습니다' };
  try { copyFileSync(file, part); renameSync(part, dst); } catch (e) { rmSync(part, { force: true }); throw e; }
  for (const f of staleBackups(readdirSync(to), keep)) rmSync(join(to, f), { force: true });
  return { copied: true, file: dst };
}

// 직접 실행할 때
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2), val = k => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  try {
    const out = await makeBackup({ server: process.env.JACHWI_URL || 'http://127.0.0.1:8787', token: process.env.JACHWI_TOKEN || 'dev', dir: val('--폴더') ? resolve(val('--폴더')) : BACKUP_DIR, keep: Number(val('--보관')) || 14, photos: a.includes('--사진'), force: true, log: console.log });
    if (val('--복사')) { const c = copyBackup(out.file, resolve(val('--복사')), Number(val('--보관')) || 14); console.log(c.copied ? `복사: ${c.file}` : `복사하지 않음: ${c.why}`); }
  } catch (e) { console.error('백업하지 못했습니다:', e.message); process.exit(1); }
}
