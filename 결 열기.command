#!/bin/zsh
# 결 앱을 이 맥에서 연다. 더블클릭하면 터미널이 열리고 브라우저에 앱이 뜬다.
# 이 창을 닫으면 서버가 꺼진다. 기록은 앱 폴더의 .data 안과 브라우저에 남는다.
cd "$(dirname "$0")/앱" || { echo "앱 폴더를 찾지 못했습니다."; exit 1; }
# Claude Code는 설치 방법에 따라 ~/.local/bin, /opt/homebrew/bin, /usr/local/bin 가운데 한 곳에 놓인다
export PATH="$HOME/.local/node/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if lsof -nP -iTCP:8787 -sTCP:LISTEN >/dev/null 2>&1; then echo "결 앱이 이미 켜져 있습니다. 브라우저를 엽니다."; open "http://127.0.0.1:8787"; exit 0; fi
[ -d node_modules ] || { echo "처음 여는 중이라 필요한 파일을 받습니다..."; npm install || exit 1; }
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
