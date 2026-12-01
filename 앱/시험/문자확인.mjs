// 카드 승인 문자 읽기를 이 맥의 실제 문자 보관함으로 확인한다. 보관함은 읽기만 하고(sqlite3 -readonly), 결 서버와 다리를 띄우지 않으며 기록을 만들지 않는다.
// 문자의 내용(가맹점, 금액, 이름, 카드 끝자리)은 찍지 않는다. 건수와 해석 결과의 가짓수만 찍는다. 구독 사용량을 쓰지 않는다.
// 실제 보관함을 읽으므로 전체 시험에는 넣지 않았다. 번호는 실행할 때 준다: node 시험/문자확인.mjs 번호 [번호 ...] [--일 90] [--모양]
//   --모양: 읽지 못한 문자가 있으면 글자를 가린 모양(한글은 가, 영문은 A, 숫자는 9)을 몇 개 찍는다(규칙을 고칠 때 본다)
// cardsms.ts나 다리의 문자 부분을 고쳤으면 돌린다.
import { execFileSync } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { cleanNum, parseCardSms, rowsToSenders, rowsToSms, senderQuery, SMS_MAX, smsQuery } from '../src/cardsms.ts';

const args = process.argv.slice(2), opt = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const days = Math.max(1, Math.min(3650, Number(opt('--일')) || 90)), shapes = args.includes('--모양'), nums = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--일').map(cleanNum).filter(Boolean);
const DB = 'file:' + encodeURI(join(homedir(), 'Library', 'Messages', 'chat.db')) + '?mode=ro';
const q = sql => JSON.parse(execFileSync('/usr/bin/sqlite3', ['-readonly', '-json', DB, sql], { maxBuffer: 1 << 28 }).toString() || '[]');
const mask = s => s.replace(/[가-힣]+/g, '가').replace(/[A-Za-z]+/g, 'A').replace(/\d+/g, '9').replace(/\s+/g, ' ').slice(0, 90);
let ok = true; const check = (name, cond, extra = '') => { console.log(`${cond ? '통과' : '실패'}  ${name}${extra ? ' (' + extra + ')' : ''}`); if (!cond) ok = false; };

try {
  const found = rowsToSenders(q(senderQuery(Date.now() - 365 * 86400000)));
  check('카드사로 보이는 번호 찾기가 번호와 건수만 돌려준다', found.every(f => Object.keys(f).sort().join() === 'count,last,num'), `${found.length}개`);
  if (!nums.length) { console.log('\n번호를 주면 그 번호의 문자를 해석해 봅니다: node 시험/문자확인.mjs 번호 [번호 ...]'); process.exit(ok ? 0 : 1); }
  nums.forEach((num, n) => {
    // 최근 며칠의 문자를 오래된 순으로 한도까지 이어 읽는다
    const all = []; let from = Date.now() - days * 86400000, blank = 0, rows = 0;
    for (let i = 0; i < 20; i++) { const r = q(smsQuery([num], from)), x = rowsToSms(r); rows += r.length; blank += x.blank; const fresh = x.list.filter(m => !all.some(a => a.key === m.key)); all.push(...fresh); if (r.length < SMS_MAX || !fresh.length) break; from = x.list[x.list.length - 1].at; }
    const c = { pay: 0, cancel: 0, foreign: 0, notcard: 0, declined: 0, zero: 0, unread: 0 }, noTitle = [], odd = [], fail = []; let mixed = 0, far = 0;
    for (const m of all) { const p = parseCardSms(m.text, m.at); if (p.ok) { c[p.kind]++; if (!p.title) noTitle.push(m.text); if (!p.time) odd.push(m.text);
        // 해석이 어긋났는지 모양으로만 본다: 가맹점에 누적 금액이나 「원」 금액이 섞였는지, 날짜가 받은 날과 사흘 넘게 다른지
        if (/누적|잔액|\d원/.test(p.title) || /\*/.test(p.title.slice(0, 3))) mixed++; if (Math.abs(Date.parse(p.date + 'T12:00:00+09:00') - m.at) > 3 * 86400000) far++; }
      else { c[p.why]++; if (p.why === 'unread') fail.push(m.text); } }
    const card = c.pay + c.cancel + c.foreign + c.unread;
    console.log(`\n번호 ${n + 1}: 최근 ${days}일 문자 ${all.length}건(글자를 꺼내지 못한 것 ${blank}건)`);
    check('문자의 글자를 모두 꺼낸다', blank === 0, `${all.length}건 가운데 ${blank}건 실패`);
    check('승인과 취소 문자를 해석한다', card > 0 && c.unread === 0, `승인 ${c.pay}건, 취소 ${c.cancel}건, 해외 통화라 건너뜀 ${c.foreign}건, 읽지 못함 ${c.unread}건`);
    check('가맹점과 날짜가 제자리에서 읽힌다', mixed === 0 && far === 0, `가맹점에 금액이나 이름이 섞인 것 ${mixed}건, 날짜가 받은 날과 사흘 넘게 다른 것 ${far}건`);
    console.log(`      카드 승인 문자가 아닌 것 ${c.notcard}건(광고와 안내), 승인 거절 ${c.declined}건, 0원 ${c.zero}건, 가맹점을 못 읽은 것 ${noTitle.length}건, 시각이 없는 것 ${odd.length}건`);
    if (shapes) for (const t of [...fail.slice(0, 5), ...noTitle.slice(0, 3)]) console.log('      모양: ' + mask(t));
  });
} catch (e) { console.error(String(e.message || e).split('\n')[0].slice(0, 200)); ok = false; }
console.log(ok ? '\n문자 보관함 확인 통과' : '\n실패한 확인이 있습니다');
process.exit(ok ? 0 : 1);
