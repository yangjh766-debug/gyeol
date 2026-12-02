# 결 앱을 켜기 전에 확인하는 것. 결 열기 파일 둘과 맥 앱이 함께 쓴다. 쓰는 법: 앱 폴더에서 `. 도구/준비.sh || exit 1`
# 하는 일: (1) Node.js와 Claude Code를 흔한 설치 자리에서 찾게 PATH를 넓힌다. (2) Node.js가 없거나 버전이 낮으면 할 일을 알려 주고 멈춘다.
# (3) 필요한 파일(node_modules)이 없거나, 새 버전을 받아 package-lock.json이 바뀌었으면 다시 받는다.
# 처음 받은 사람이 여기서 가장 많이 막힌다: 터미널이 아닌 곳에서 켜면(더블클릭, 맥 앱) 셸 설정 파일이 읽히지 않아 nvm 같은 도구로 설치한 Node.js가 보이지 않는다.
export PATH="$HOME/.local/node/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
for d in "$HOME/.volta/bin" "$HOME/.local/share/fnm/aliases/default/bin" "$HOME/.asdf/shims" "$HOME/.local/share/mise/shims"; do
  [ -d "$d" ] && PATH="$PATH:$d"
done
if ! command -v node >/dev/null 2>&1 && [ -d "$HOME/.nvm/versions/node" ]; then
  # nvm으로 설치한 것 가운데 가장 높은 버전
  d="$(ls -d "$HOME"/.nvm/versions/node/v*/bin 2>/dev/null | sort -V | tail -1)"
  [ -n "$d" ] && PATH="$PATH:$d"
fi
export PATH

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js를 찾지 못했습니다. 결 앱은 Node.js가 있어야 켜집니다."
  echo "nodejs.org에서 LTS 버전을 내려받아 설치한 뒤 다시 실행해 주세요."
  return 1
fi
if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)'; then
  echo "Node.js 버전이 낮습니다(지금 $(node -p 'process.versions.node')). 22.18 이상이 필요합니다. 24 버전에서 만들고 시험했습니다."
  echo "nodejs.org에서 새 버전을 설치한 뒤 다시 실행해 주세요."
  return 1
fi

stamp="node_modules/.gyeol-lock"; now="$(shasum package-lock.json 2>/dev/null | cut -d' ' -f1)"
if [ ! -d node_modules ] || [ "$(cat "$stamp" 2>/dev/null)" != "$now" ]; then
  if [ -d node_modules ]; then echo "새 버전에 맞게 필요한 파일을 확인합니다..."; else echo "처음 여는 중이라 필요한 파일을 받습니다. 몇 분 걸립니다..."; fi
  npm install || { echo "필요한 파일을 받지 못했습니다. 인터넷 연결을 확인한 뒤 다시 실행해 주세요."; return 1; }
  echo "$now" > "$stamp"
fi
return 0
