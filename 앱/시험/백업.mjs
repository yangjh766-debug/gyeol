// 사진 포함 백업과 복사를 시험용 서버(8799)로 끝까지 돌린다. 실제 iCloud 폴더에는 쓰지 않고 임시 폴더를 저장할 곳과 복사할 곳으로 준다.
// 확인하는 것: 도구/백업.mjs가 기록과 사진을 zip 하나에 담는지, 다 만든 파일만 복사하고 쓰다 만 파일(.part)을 남기지 않는지, 보관 기간이 지난 파일만 지우는지,
// 기록만 든 JSON 백업, 앱의 가져오기가 zip을 읽어 이 기기에 없는 사진을 되살리는지(새 기기를 흉내 낸 브라우저).
// 맞추기.cjs가 사진을 붙인 일기를 서버에 남긴 뒤에 돈다(전체 시험의 차례)
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { readerOf, zipData, zipIndex } from '../src/zip.ts';
import { copyBackup } from '../도구/백업.mjs';

const here = dirname(fileURLToPath(import.meta.url)), app = join(here, '..'), URL = process.env.JACHWI_URL || 'http://127.0.0.1:8799/';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const out = [], errs = [], ok = (name, cond, extra = '') => { out.push(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) errs.push(name); };
const tmp = mkdtempSync(join(tmpdir(), '결백업시험-')), dir = join(tmp, '백업'), copy = join(tmp, '복사');
try {
  if (tmp.startsWith(join(homedir(), 'Library', 'Mobile Documents'))) throw new Error('임시 폴더가 iCloud 안에 있어 시험하지 않습니다');
  mkdirSync(dir, { recursive: true }); mkdirSync(copy, { recursive: true });
  for (const f of ['결_2026-01-01.json', '결_2026-01-02.zip', '메모.txt']) { writeFileSync(join(dir, f), 'x'); writeFileSync(join(copy, f), 'x'); }
  const run = (...a) => spawnSync('node', [join(app, '도구', '백업.mjs'), ...a], { cwd: app, encoding: 'utf8', env: { ...process.env, JACHWI_URL: URL.replace(/\/$/, ''), JACHWI_ICLOUD_DIR: copy } });
  // 1. 사진 포함 백업과 복사
  const r1 = run('--사진', '--폴더', dir, '--복사', copy, '--보관', '1'); // 하루 치만 남긴다(미리 넣어 둔 1월 1일과 2일 파일이 지워진다)
  ok('사진 포함 백업을 만들고 복사한다', r1.status === 0 && /사진 \d+장/.test(r1.stdout) && /복사: /.test(r1.stdout), (r1.stdout + r1.stderr).trim().replace(/\n/g, ' / '));
  const zips = readdirSync(dir).filter(f => /^결_\d{4}-\d{2}-\d{2}\.zip$/.test(f) && f !== '결_2026-01-02.zip'), file = zips[0] ? join(dir, zips[0]) : null;
  if (file) {
    const b = new Uint8Array(readFileSync(file)), list = await zipIndex(b.length, readerOf(b)), main = list.find(e => e.name === '기록.json');
    const doc = main ? JSON.parse(new TextDecoder().decode(await zipData(main, readerOf(b)))) : null, photos = list.filter(e => /^사진\/[\w-]+\/full\.jpg$/.test(e.name));
    const first = photos[0] ? await zipData(photos[0], readerOf(b)) : null;
    ok('백업 zip에 기록과 사진이 들어 있다', doc?.app === 'jachwi' && doc.recs.length > 0 && photos.length >= 1 && first?.[0] === 0xff && first?.[1] === 0xd8 && doc.photos >= photos.length, `기록 ${doc?.recs.length}건, 사진 ${photos.length}장`);
    ok('사진이 있는 기록의 사진은 모두 들어 있다', doc.recs.filter(r => r.photos?.length).every(r => r.photos.every(id => list.some(e => e.name === `사진/${id}/full.jpg` && list.some(x => x.name === `사진/${id}/thumb.jpg`)))));
    const c = join(copy, zips[0]);
    ok('완성된 파일만 같은 크기로 복사된다', existsSync(c) && statSync(c).size === statSync(file).size && !readdirSync(copy).some(f => f.endsWith('.part')) && !readdirSync(dir).some(f => f.endsWith('.part')));
    ok('보관 기간이 지난 백업만 지우고 다른 파일은 둔다', !existsSync(join(dir, '결_2026-01-01.json')) && !existsSync(join(dir, '결_2026-01-02.zip')) && existsSync(join(dir, '메모.txt')) && !existsSync(join(copy, '결_2026-01-01.json')) && existsSync(join(copy, '메모.txt')), readdirSync(copy).join(','));
    const again = copyBackup(file, copy, 2); ok('같은 파일은 다시 복사하지 않는다', !again.copied && /이미/.test(again.why || ''));
    let refused = false; try { copyBackup(join(dir, '메모.txt'), copy, 2); } catch { refused = true; } ok('결 앱의 백업 파일이 아니면 복사하지 않는다', refused);
    // 2. 기록만 든 백업
    const r2 = run('--폴더', dir, '--보관', '2'), js = readdirSync(dir).find(f => f.endsWith('.json'));
    ok('기록만 든 백업(JSON)을 만든다', r2.status === 0 && !!js && JSON.parse(readFileSync(join(dir, js), 'utf8')).app === 'jachwi', (r2.stdout + r2.stderr).trim());
    // 3. 새 기기에서 zip을 가져오면 이 기기에 없는 사진이 들어온다
    const br = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
    try {
      const p = await (await br.newContext({ viewport: { width: 1280, height: 860 }, locale: 'ko-KR', timezoneId: 'Asia/Seoul' })).newPage(); p.on('pageerror', e => errs.push('가져오기 화면 오류: ' + e.message));
      await p.goto(URL); await p.waitForSelector('.app'); await p.waitForTimeout(1500); if (await p.$('.wel')) { await p.keyboard.press('Escape'); await p.waitForTimeout(300); }
      await p.evaluate(() => { location.hash = 'settings'; }); await p.waitForTimeout(500); await p.evaluate(() => [...document.querySelectorAll('.head .seg button')].find(e => e.textContent.trim() === '자료')?.click()); await p.waitForTimeout(400);
      const rows = await p.evaluate(() => [...document.querySelectorAll('.trow b')].map(e => e.textContent));
      ok('설정의 자료에 사진 포함과 iCloud Drive 복사가 있고 기본은 꺼져 있다', rows.includes('자동 백업에 사진 포함') && rows.includes('iCloud Drive에 백업 복사') && (await p.evaluate(() => [...document.querySelectorAll('.sw')].filter(e => /사진 포함|iCloud/.test(e.getAttribute('aria-label'))).map(e => e.getAttribute('aria-pressed')).join())) === 'false,false');
      await p.setInputFiles('input[type=file][accept*="zip"]', file); await p.waitForTimeout(4000);
      const toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
      const blobs = await p.evaluate(async () => { const db = await new Promise((res, rej) => { const r = indexedDB.open('jachwi'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); return new Promise(res => { const q = db.transaction('blobs').objectStore('blobs').getAllKeys(); q.onsuccess = () => res(q.result.length); }); });
      ok('새 기기에서 사진 포함 백업을 가져오면 사진이 들어온다', /사진 [1-9][\d,]*장을 새로 넣었습니다/.test(toast) && blobs >= 1, `${toast} / 기기의 사진 ${blobs}장`);
    } finally { await br.close(); }
  } else ok('사진 포함 백업 파일이 생긴다', false, readdirSync(dir).join(','));
} catch (e) { ok('백업 시험 중 오류', false, e.message); }
rmSync(tmp, { recursive: true, force: true });
console.log(out.join('\n')); console.log(errs.length ? `\n문제 ${errs.length}건: ` + errs.join(' / ') : '\n모두 통과');
process.exitCode = errs.length ? 1 : 0;
