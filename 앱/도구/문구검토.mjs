// 화면 문구 검토: 코덱스가 아직 보지 않은 화면 문구를 찾아 알려 주고, 검토를 맡기고, 고친 것을 적용한다.
// 문구의 자연스러움은 규칙으로 누르지 않고 코덱스의 판단에 맡긴다. 이 도구는 검토를 빼먹지 않게 하는 장치다.
//   node 도구/문구검토.mjs           아직 검토하지 않은 문구 수를 알려 준다(전체 시험이 부른다)
//   node 도구/문구검토.mjs --codex   검토하지 않은 문구를 코덱스에게 맡겨 시험/문구제안.json에 제안을 모은다
//   node 도구/문구검토.mjs --accept  제안을 소스에 적용하고(지우고 싶은 제안은 파일에서 먼저 뺀다) 지금 문구를 모두 검토한 것으로 적는다
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const app = join(dirname(fileURLToPath(import.meta.url)), '..'), LEDGER = join(app, '시험', '문구검토.json'), SUGGEST = join(app, '시험', '문구제안.json'), mode = process.argv[2] || '';
const files = readdirSync(join(app, 'src')).filter(f => /\.(ts|tsx)$/.test(f) && !/\.test\.|samples|work\.ts|holidays/.test(f)).map(f => 'src/' + f);
function extract() {
  const seen = new Map();
  const add = (s, f) => { s = s.trim(); if (!/[가-힣]/.test(s) || !(s.includes(' ') || s.length >= 6) || s.length > 400) return; if (!seen.has(s)) seen.set(s, new Set()); seen.get(s).add(f); };
  for (const f of files) for (const line of readFileSync(join(app, f), 'utf8').split('\n')) {
    if (/^\s*(\/\/|\/\*|\*)/.test(line)) continue;
    for (const re of [/'((?:[^'\\\n]|\\.)*)'/g, /"((?:[^"\\\n]|\\.)*)"/g, /`((?:[^`\\\n]|\\.)*)`/g, />([^<>{}]*)</g]) { let m; while ((m = re.exec(line))) add(m[1], f); }
  }
  return seen;
}
const seen = extract(), ledger = new Set(existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : []), fresh = [...seen.keys()].filter(s => !ledger.has(s));
if (mode === '--init') { // 이미 검토를 거친 문구 목록(인자로 준 파일들)에 있는 것만 검토한 것으로 적는다
  const known = new Set(); for (const f of process.argv.slice(3)) for (const x of JSON.parse(readFileSync(f, 'utf8'))) { if (typeof x === 'string') known.add(x); else { if (x.s) known.add(x.s); if (x.to) known.add(x.to); } }
  writeFileSync(LEDGER, JSON.stringify([...seen.keys()].filter(s => known.has(s)).sort(), null, 0)); console.log(`검토한 문구 ${[...seen.keys()].filter(s => known.has(s)).length}개를 적었습니다. 남은 것 ${[...seen.keys()].filter(s => !known.has(s)).length}개.`);
} else if (mode === '--codex') {
  if (!fresh.length) { console.log('검토하지 않은 문구가 없습니다.'); process.exit(0); }
  const RULES = `너는 한국어 앱 화면 문구를 다듬는 편집자다. 아래는 개인 기록 앱(일기, 영화와 책 기록, 가계부, 할 일, 집안일, 요리)의 화면에 나오는 문구 목록이다. 토스, 카카오톡, 네이버 같은 한국 앱 화면에 그대로 나와도 어색하지 않은지 엄격하게 보고, 조금이라도 낯설거나 글로만 쓰는 말이면 고쳐라.
자주 보이는 문제: 흔한 말을 두고 덜 쓰는 술어를 고른 것("일기를 남겼습니다"는 "일기를 썼습니다"), 낯선 순우리말("낱말"은 "단어", "갈래"는 "분야", "단추"는 "버튼"), 사물이 주어인 딱딱한 문장, 뜻이 바로 안 들어오는 줄임말, 영어를 옮긴 말투.
지킬 것: 뜻과 정보는 바꾸지 않는다. 숫자, 기호, \${...}와 {...} 같은 자리 표시는 글자 하나 바꾸지 않는다. 문구 앞뒤의 문장 부호도 유지한다. 문장은 합니다체, 버튼과 항목 이름은 짧은 명사형. 띄어쓰기는 표준을 따른다("써 줘"를 "써줘"로 붙이지 않는다). 가운뎃점과 줄표를 쓰지 않는다. 사람 이름, 요리 이름, 예시 문장은 고치지 않는다. 정말 고칠 데가 없는 것만 목록에서 뺀다.
도구를 쓰지 말고 JSON 배열 하나만 출력한다. 고친 것만 넣는다: [{"id": 번호, "to": "고친 문구", "why": "어색했던 점 한 줄"}]
문구 목록:
`, list = fresh.map((s, i) => ({ id: i + 1, s })), work = mkdtempSync(join(tmpdir(), 'jachwi-wording-')), all = [];
  for (let i = 0; i < list.length; i += 110) {
    const part = list.slice(i, i + 110), file = join(work, `part-${i}.txt`);
    spawnSync('codex', ['exec', '--skip-git-repo-check', '--ephemeral', '-s', 'read-only', '-o', file, RULES + JSON.stringify(part)], { cwd: work, encoding: 'utf8', timeout: 420000 });
    let got = []; try { const t = readFileSync(file, 'utf8'); got = JSON.parse(t.slice(t.indexOf('['), t.lastIndexOf(']') + 1)); } catch { console.log(`묶음 ${i}: 답을 읽지 못했습니다`); }
    for (const g of got) { const src = list.find(x => x.id === g.id); if (src && g.to && g.to !== src.s) all.push({ from: src.s, to: g.to, why: g.why, files: [...seen.get(src.s)] }); }
    console.log(`묶음 ${i}: ${part.length}개 가운데 ${got.length}개 제안`);
  }
  writeFileSync(SUGGEST, JSON.stringify(all, null, 1)); console.log(`검토한 문구 ${list.length}개, 고치자는 제안 ${all.length}개를 ${SUGGEST}에 적었습니다. 확인한 뒤 --accept로 적용합니다.`);
} else if (mode === '--accept') {
  const list = existsSync(SUGGEST) ? JSON.parse(readFileSync(SUGGEST, 'utf8')) : [], text = new Map(files.map(f => [f, readFileSync(join(app, f), 'utf8')])); let done = 0; const miss = [];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 제안에 새로 들어온 따옴표는 문구를 감싼 따옴표와 겹쳐 코드를 깨뜨린다(2026-11-30에 '잊음'으로 겪음). 그런 제안은 적용하지 않고 알린다
  const newQuote = c => ["'", '"', '`'].some(q => c.to.includes(q) && !c.from.includes(q));
  for (const c of list.filter(newQuote)) console.log('따옴표가 새로 들어가 적용하지 않은 제안: ' + c.from.slice(0, 40));
  for (const c of list.filter(c => !newQuote(c))) { let hit = false; const re = new RegExp('([\'"`>]\\s*)' + esc(c.from) + '(?=\\s*[\'"`<])', 'g'); for (const f of files) { const t = text.get(f), u = t.replace(re, (m, pre) => pre + c.to); if (u !== t) { text.set(f, u); hit = true; } } hit ? done++ : miss.push(c.from.slice(0, 40)); } // 통째 문구만 바꾼다(다른 문구 안에 든 같은 글자는 건드리지 않는다)
  for (const f of files) if (text.get(f) !== readFileSync(join(app, f), 'utf8')) writeFileSync(join(app, f), text.get(f));
  writeFileSync(LEDGER, JSON.stringify([...extract().keys()].sort(), null, 0)); writeFileSync(SUGGEST, '[]');
  console.log(`제안 ${done}건을 적용했습니다${miss.length ? `(못 찾은 것 ${miss.length}건: ${miss.join(' / ')})` : ''}. 지금 문구를 모두 검토한 것으로 적었습니다.`);
} else console.log(fresh.length ? `코덱스가 아직 검토하지 않은 화면 문구가 ${fresh.length}개 있습니다. node 도구/문구검토.mjs --codex 로 검토를 맡기세요.` : '화면 문구는 모두 검토를 거쳤습니다.');
