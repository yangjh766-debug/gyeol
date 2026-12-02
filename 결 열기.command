#!/bin/zsh
# 결 앱을 이 맥에서 연다. 더블클릭하면 터미널이 열리고 브라우저에 앱이 뜬다.
# 이 창을 닫으면 서버가 꺼진다. 기록은 앱 폴더의 .data 안과 브라우저에 남는다.
cd "$(dirname "$0")/앱" || { echo "앱 폴더를 찾지 못했습니다."; exit 1; }
# 8787을 쓰는 것이 결 앱인지 본다(결 서버는 /api/ping에 200이나 401로 답한다)
is_gyeol() { local c; c="$(curl -s -o /dev/null -m 3 -w '%{http_code}' http://127.0.0.1:8787/api/ping 2>/dev/null)"; [ "$c" = 200 ] || [ "$c" = 401 ]; }
if lsof -nP -iTCP:8787 -sTCP:LISTEN >/dev/null 2>&1; then
  if is_gyeol; then echo "결 앱이 이미 켜져 있습니다. 브라우저를 엽니다."; open "http://127.0.0.1:8787"; exit 0; fi
  echo "다른 프로그램이 8787번 포트를 쓰고 있어 결 앱을 켤 수 없습니다. 그 프로그램을 끈 뒤 다시 실행해 주세요."; exit 1
fi
# Node.js 확인과 필요한 파일 받기. 안 되면 할 일을 알려 주고 멈춘다
. 도구/준비.sh || { echo; echo "위 안내대로 한 뒤 이 파일을 다시 더블클릭해 주세요. (이 창은 닫아도 됩니다)"; exit 1; }
echo "화면을 준비합니다..."
npx vite build >/dev/null || { echo "화면을 만들지 못했습니다."; exit 1; }
node 도구/실행본.mjs >/dev/null || { echo "실행에 쓸 사본을 만들지 못했습니다."; exit 1; }
( sleep 4; open "http://127.0.0.1:8787" ) &
echo "결 앱을 켭니다. 주소: http://127.0.0.1:8787  (끄려면 이 창에서 Control과 C를 함께 누릅니다)"
# 앱의 "클로드에게 요청"을 이 맥의 Claude Code로 넘겨 주는 다리. 이 맥 안에서만 듣는다. Claude Code가 없어도 켠다(문자, 메모, 문서 읽기는 클로드 없이 돌고, 설정의 「클로드 연결」이 상태를 알려 준다).
node 도구/클로드다리.mjs &
BRIDGE_PID=$!; trap 'kill $BRIDGE_PID 2>/dev/null' EXIT INT TERM HUP
if ! command -v claude >/dev/null 2>&1; then
  echo "Claude Code를 찾지 못했습니다. 클로드 기능을 빼고 나머지는 그대로 쓸 수 있습니다."
  echo "클로드 기능을 쓰려면 앱의 설정에 있는 「클로드 연결」의 순서대로 설치하고 로그인한 뒤, 이 창을 닫고 다시 실행해 주세요."
fi
# 서버는 실행용 사본(.run)으로 켠다. 코드를 고치는 중에도 켜 둔 앱이 다시 켜지거나 멈추지 않게 하려는 것이다. 기록은 그대로 .data에 있다
npx wrangler dev -c .run/wrangler.toml --ip 127.0.0.1 --port 8787 --persist-to "$PWD/.data" --show-interactive-dev-session=false
