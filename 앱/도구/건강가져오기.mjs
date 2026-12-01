// 애플 건강의 운동 기록을 결 앱의 운동 종류로 가져온다. 이미 있는 운동(시작 시각이 같은 것)은 건너뛴다.
// 아이폰 건강 앱의 프로필에서 "모든 건강 데이터 내보내기"로 받은 zip 파일이나 그 안의 xml 파일을 넘긴다.
// 쓰는 법: node 도구/건강가져오기.mjs <내보내기.zip 또는 xml> [--since=2026-01-01] [--dry]   (결 앱이 켜져 있어야 한다)
import { createReadStream, mkdtempSync, readdirSync, statSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2), src = args.find(a => !a.startsWith('--')), since = (args.find(a => a.startsWith('--since=')) || '').slice(8), dry = args.includes('--dry');
const SERVER = (process.env.JACHWI_URL || 'http://127.0.0.1:8787').replace(/\/$/, ''), TOKEN = process.env.JACHWI_TOKEN || 'dev';
if (!src) { console.error('건강 앱에서 내보낸 zip이나 xml 파일을 주세요.'); process.exit(1); }
let xml = src;
if (/\.zip$/i.test(src)) {
  const dir = mkdtempSync(join(tmpdir(), 'jachwi-health-'));
  if (spawnSync('unzip', ['-o', '-q', src, '-d', dir]).status !== 0) { console.error('zip을 풀지 못했습니다.'); process.exit(1); }
  const walk = d => readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]);
  xml = walk(dir).filter(f => /\.xml$/i.test(f) && !/cda/i.test(f)).sort((a, b) => statSync(b).size - statSync(a).size)[0]; // 가장 큰 xml이 건강 기록이다(한국어 아이폰에서는 내보내기.xml)
  if (!xml) { console.error('zip 안에서 건강 기록 xml을 찾지 못했습니다.'); process.exit(1); }
}
const TYPES = { Running: '달리기', Walking: '걷기', Cycling: '자전거', Swimming: '수영', Hiking: '등산', TraditionalStrengthTraining: '근력', FunctionalStrengthTraining: '근력' };
const attr = (line, name) => (line.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];
const toKm = (v, unit) => { const n = Number(v); return !n ? 0 : unit === 'mi' ? n * 1.609344 : unit === 'm' ? n / 1000 : n; };
const toKcal = (v, unit) => { const n = Number(v); return !n ? 0 : unit === 'kJ' ? n / 4.184 : n; };
const items = []; let cur = null;
const push = () => { if (cur && (!since || cur.start.slice(0, 10) >= since)) items.push(cur); cur = null; };
for await (const line of createInterface({ input: createReadStream(xml), crlfDelay: Infinity })) {
  if (line.includes('<Workout ')) {
    const s = attr(line, 'startDate') || '', m = s.match(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}) ([+-]\d{2})(\d{2})$/), du = attr(line, 'durationUnit') || 'min', d = Number(attr(line, 'duration')) || 0;
    cur = { type: TYPES[(attr(line, 'workoutActivityType') || '').replace('HKWorkoutActivityType', '')] || '기타', start: m ? `${m[1]}T${m[2]}${m[3]}:${m[4]}` : s, minutes: du === 's' ? d / 60 : du === 'hr' ? d * 60 : d,
      km: toKm(attr(line, 'totalDistance'), attr(line, 'totalDistanceUnit')), kcal: toKcal(attr(line, 'totalEnergyBurned'), attr(line, 'totalEnergyBurnedUnit')), bpm: 0 };
    if (/\/>\s*$/.test(line)) push();
  } else if (cur && line.includes('<WorkoutStatistics')) { // 요즘 내보내기는 거리와 열량, 심박을 통계 줄에 따로 적는다
    const type = attr(line, 'type') || '';
    if (/Distance(WalkingRunning|Cycling|Swimming)/.test(type) && !cur.km) cur.km = toKm(attr(line, 'sum'), attr(line, 'unit'));
    else if (/ActiveEnergyBurned/.test(type) && !cur.kcal) cur.kcal = toKcal(attr(line, 'sum'), attr(line, 'unit'));
    else if (/HeartRate$/.test(type)) cur.bpm = Number(attr(line, 'average')) || 0;
  } else if (cur && line.includes('</Workout>')) push();
}
const by = {}; for (const w of items) by[w.type] = (by[w.type] || 0) + 1;
console.log(`운동 ${items.length}건을 읽었습니다: ${Object.entries(by).map(([k, v]) => `${k} ${v}`).join(', ') || '없음'}`);
if (dry) { console.log(JSON.stringify(items.slice(0, 3), null, 1)); process.exit(0); }
let added = 0;
for (let i = 0; i < items.length; i += 300) { const r = await fetch(SERVER + '/api/workout', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ items: items.slice(i, i + 300) }) }); if (!r.ok) { console.error('넣지 못했습니다: ' + r.status); process.exit(1); } added += (await r.json()).added; }
console.log(`${added}건을 새로 넣었습니다. ${items.length - added}건은 이미 있어 건너뛰었습니다.`);
