#!/bin/zsh
# 결 앱의 기록을 옵시디언 보관함의 "결" 폴더로 내보낸다. 결 앱이 켜져 있어야 한다.
# 보관함의 다른 폴더는 건드리지 않는다. "결" 폴더는 내보낼 때마다 결 앱의 내용으로 다시 쓰인다.
cd "$(dirname "$0")/앱" || { echo "앱 폴더를 찾지 못했습니다."; exit 1; }
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:$PATH"
if [ -f .dev.vars ]; then export JACHWI_TOKEN="$(sed -n 's/^TOKEN="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' .dev.vars)"; fi
node 도구/옵시디언.mjs "$HOME/Documents/Obsidian Vault"
echo ""
echo "끝났습니다. 이 창은 닫아도 됩니다."
