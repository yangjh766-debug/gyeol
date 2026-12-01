// ChatGPT 공유 링크의 "하루 한 문제"를 결 앱의 하루 한 문제로 가져온다. 이미 있는 제목은 건너뛴다.
// 공유 링크는 공유한 시점의 사본이다. 새 문제를 가져오려면 ChatGPT에서 링크를 업데이트한 뒤 다시 돌린다.
// 쓰는 법: node 도구/챗지피티가져오기.mjs <공유 링크>   (결 앱이 켜져 있어야 한다)
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright-core');
const link = process.argv[2], SERVER = (process.env.JACHWI_URL || 'http://127.0.0.1:8787').replace(/\/$/, ''), TOKEN = process.env.JACHWI_TOKEN || 'dev';
if (!/^https:\/\/chatgpt\.com\/share\//.test(link || '')) { console.error('ChatGPT 공유 링크를 주세요.'); process.exit(1); }
const b = await chromium.launch({ executablePath: process.env.HOME + '/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell' });
const p = await (await b.newContext({ locale: 'ko-KR', userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' })).newPage();
await p.goto(link, { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {}); await p.waitForTimeout(8000);
const turns = await p.evaluate(() => [...document.querySelectorAll('[data-message-author-role="assistant"]')].map(e => e.innerText)); await b.close();
// 첫 줄 "오늘의 갈래 · 제목", 둘째 줄 "예상 소요 시간 … | 난이도 …", 나머지가 문제인 글만 문제로 본다
const items = [];
for (const t of turns) {
  const lines = t.split('\n').map(x => x.trim()), head = lines.find(Boolean) || '', meta = lines.find(x => /예상 소요 시간/.test(x)); if (!meta) continue;
  const [left, ...right] = head.split(/\s[·—-]\s/), title = right.join(' ').trim() || head, type = left.replace(/^(오늘의|[월화수목금토일]요일)\s*/, '').replace(/\s*복습$/, '').trim();
  const body = lines.slice(lines.indexOf(meta) + 1).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  items.push({ 갈래: /확률|통계/.test(type) ? '확률과 통계' : /추론|반례/.test(type) ? '조건 추론' : /논증/.test(type) ? '추리논증' : /수학|퍼즐/.test(type) ? '수학 퍼즐' : '기타', 제목: title, 예상시간: (meta.match(/예상 소요 시간\s*([^|]+)/) || [])[1]?.trim(), 난이도: (meta.match(/난이도\s*(\S+)/) || [])[1], 문제: body, 출처: 'ChatGPT' });
}
if (!items.length) { console.log('문제를 찾지 못했습니다. 링크가 열리는지, 문제 글에 "예상 소요 시간" 줄이 있는지 확인해 주세요.'); process.exit(1); }
const r = await fetch(SERVER + '/api/quiz/import', { method: 'POST', headers: { Authorization: 'Bearer ' + TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify({ items }) });
const j = await r.json(); console.log(r.ok ? `문제 ${items.length}개를 읽어 ${j.added}개를 새로 넣고 ${j.skipped}개는 이미 있어 건너뛰었습니다.` : '넣지 못했습니다: ' + JSON.stringify(j));
