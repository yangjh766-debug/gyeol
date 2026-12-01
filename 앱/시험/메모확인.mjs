// 메모 앱의 지정 폴더 읽기를 이 맥의 실제 메모 보관함으로 확인한다. 보관함은 읽기만 하고(sqlite3 -readonly), 결 서버와 다리를 띄우지 않으며 기록을 만들지 않는다.
// 지정한 폴더의 메모만 읽는다. 다른 폴더는 이름도 찍지 않고 개수만 센다. 메모의 제목과 내용은 찍지 않는다. 건수와 종류별 수만 찍는다. 구독 사용량을 쓰지 않는다.
// 실제 보관함을 읽으므로 전체 시험에는 넣지 않았다: node 시험/메모확인.mjs [폴더 이름, 기본 결]
// notesdb.ts나 다리의 메모 부분을 고쳤으면 돌린다.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { cleanFolder, COLS_QUERY, folderPks, FOLDERS_QUERY, NOTE_FOLDER, noteCols, notesQuery, rowsToFolders, rowsToNotes } from '../src/notesdb.ts';

const folder = cleanFolder(process.argv[2]) || NOTE_FOLDER;
const DB = 'file:' + encodeURI(join(homedir(), 'Library', 'Group Containers', 'group.com.apple.notes', 'NoteStore.sqlite')) + '?mode=ro';
const q = sql => JSON.parse(execFileSync('/usr/bin/sqlite3', ['-readonly', '-json', DB, sql], { maxBuffer: 1 << 28 }).toString() || '[]');
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };

try {
  const cols = noteCols(q(COLS_QUERY));
  check('메모 보관함을 열고 쓸 칸을 찾는다', !!cols, cols ? `고친 때 ${cols.mod}, 만든 때 ${cols.made}` : '칸 이름이 달라 읽을 수 없습니다');
  if (cols) {
    const folders = rowsToFolders(q(FOLDERS_QUERY)), pks = folderPks(folders, folder);
    check('폴더 목록을 이름과 메모 수만으로 받는다', folders.every(f => Object.keys(f).sort().join() === 'count,name,pk'), `폴더 ${folders.length}개`);
    if (!pks.length) console.log(`알림  메모 앱에 「${folder}」 폴더가 없습니다. 아이폰이나 맥의 메모 앱에서 이 이름으로 폴더를 만들면 그 폴더의 메모를 읽습니다. 실제 메모로 하는 확인은 건너뜁니다.`);
    else {
      const rows = q(notesQuery(pks, cols)), r = rowsToNotes(rows, b => gunzipSync(b, { maxOutputLength: 4 * 1024 * 1024 }));
      check(`「${folder}」 폴더의 메모를 읽는다`, rows.length === r.list.length + r.skipped + r.empty && r.skipped === 0, `폴더의 메모 ${folders.filter(f => pks.includes(f.pk)).reduce((s, f) => s + f.count, 0)}건, 읽은 것 ${r.list.length}건, 글자가 없는 것 ${r.empty}건, 읽지 못한 것 ${r.skipped}건`);
      const one = r.list.filter(n => n.text.split('\n').filter(l => l.trim()).length === 1).length;
      console.log(`      한 줄 메모 ${one}건, 여러 줄 메모 ${r.list.length - one}건, 가장 긴 메모 ${Math.max(0, ...r.list.map(n => n.text.length))}자`);
      check('고친 때와 만든 때가 요즘 날짜로 읽힌다', r.list.every(n => n.mod > Date.parse('2015-01-01') && n.mod < Date.now() + 86400000 && n.made <= n.mod + 60000));
    }
  }
} catch (e) { console.error(String(e.message || e).split('\n')[0].slice(0, 200)); ok = false; }
console.log(ok ? '\n메모 보관함 확인 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
