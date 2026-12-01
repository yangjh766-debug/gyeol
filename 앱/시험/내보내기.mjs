// 옵시디언 내보내기를 임시 폴더로 돌려 본다. 진짜 보관함은 건드리지 않는다.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url)), tool = join(here, '..', '도구', '옵시디언.mjs'), vault = mkdtempSync(join(tmpdir(), 'jachwi-vault-'));
const run = () => spawnSync('node', [tool, vault], { encoding: 'utf8', env: process.env });
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };
const a = run(); console.log(a.stdout.trim() || a.stderr.trim());
const dir = join(vault, '결'), folders = existsSync(dir) ? readdirSync(dir).filter(x => !x.endsWith('.md')) : [];
check('종류별 폴더가 생긴다', folders.includes('영화') && folders.includes('가계부'), folders.join(', '));
const movies = existsSync(join(dir, '영화')) ? readdirSync(join(dir, '영화')) : [], one = movies.find(f => f.includes('헤어질 결심'));
const text = one ? readFileSync(join(dir, '영화', one), 'utf8') : '';
check('머리말에 속성이 들어간다', /^---\n종류: 영화\n제목: 헤어질 결심\n만든 사람: 박찬욱/.test(text) && text.includes('별점: 5'), one || '파일 없음');
check('제목에 쓸 수 없는 글자를 바꾼다', movies.some(f => f.startsWith('듄 파트 2')), movies.filter(f => f.includes('듄')).join(', '));
const b = run(); check('다시 돌리면 바뀐 것이 없다', /새로 쓰거나 고친 파일 0개/.test(b.stdout), b.stdout.trim());
rmSync(vault, { recursive: true, force: true });
process.exit(ok ? 0 : 1);
