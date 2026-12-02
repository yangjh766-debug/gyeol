#!/bin/zsh
# 결 맥 앱(결.app)을 만든다. 쓰는 법: 앱 폴더에서 zsh 도구/맥앱/만들기.sh [놓을 폴더]
# 놓을 폴더를 주지 않으면 앱 폴더의 위(결 열기.command가 있는 곳)에 만든다. Xcode의 swiftc가 있어야 한다.
# 남에게 줄 앱은 앞에 DIST=1을 붙인다: 인텔 맥에서도 돌게 짓고, 이 맥의 폴더 경로를 넣지 않는다(앱이 놓인 자리 옆의 「앱」 폴더를 쓴다).
set -e
여기="${0:A:h}"; 앱폴더="${여기:h:h}"; 놓을곳="${1:-${앱폴더:h}}"
작업="$(mktemp -d)"; 묶음="$놓을곳/결.app"
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:$PATH"

echo "1. 앱을 짓습니다"
if [ "$DIST" = 1 ]; then
  xcrun swiftc -swift-version 5 -O -target arm64-apple-macos13.0 -o "$작업/결-arm" "$여기/main.swift" -framework Cocoa -framework WebKit
  xcrun swiftc -swift-version 5 -O -target x86_64-apple-macos13.0 -o "$작업/결-x86" "$여기/main.swift" -framework Cocoa -framework WebKit
  lipo -create "$작업/결-arm" "$작업/결-x86" -output "$작업/결"
else
  xcrun swiftc -swift-version 5 -O -o "$작업/결" "$여기/main.swift" -framework Cocoa -framework WebKit
fi

echo "2. 아이콘을 만듭니다"
cat > "$작업/아이콘.svg" <<'EOF'
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4c93ff"/><stop offset="1" stop-color="#2466e0"/></linearGradient></defs>
<rect x="100" y="100" width="824" height="824" rx="186" fill="url(#g)"/>
<g fill="none" stroke="#fff" stroke-width="58" stroke-linecap="round"><path d="M290 392q111-90 222 0t222 0"/><path d="M290 520q111-90 222 0t222 0"/><path d="M290 648q111-90 222 0t222 0"/></g></svg>
EOF
아이콘있음=0
if (cd "$앱폴더" && node -e '
const { chromium } = require("playwright-core"); const fs = require("fs");
(async () => { const exe = process.env.HOME + "/Library/Caches/ms-playwright/chromium_headless_shell-1223/chrome-headless-shell-mac-arm64/chrome-headless-shell";
  const b = await chromium.launch(fs.existsSync(exe) ? { executablePath: exe } : {}); const p = await b.newPage({ viewport: { width: 1024, height: 1024 } });
  await p.setContent("<style>html,body{margin:0;background:transparent}</style>" + fs.readFileSync(process.argv[1], "utf8")); await p.screenshot({ path: process.argv[2], omitBackground: true }); await b.close(); })().catch(e => { console.error(e.message); process.exit(1); });
' "$작업/아이콘.svg" "$작업/아이콘.png" 2>/dev/null); then
  mkdir "$작업/결.iconset"
  for s in 16 32 128 256 512; do sips -z $s $s "$작업/아이콘.png" --out "$작업/결.iconset/icon_${s}x${s}.png" >/dev/null; sips -z $((s*2)) $((s*2)) "$작업/아이콘.png" --out "$작업/결.iconset/icon_${s}x${s}@2x.png" >/dev/null; done
  iconutil -c icns "$작업/결.iconset" -o "$작업/결.icns" && 아이콘있음=1
fi
[ $아이콘있음 = 1 ] || echo "   아이콘을 만들지 못해 기본 아이콘으로 둡니다"

echo "3. 묶습니다: $묶음"
rm -rf "$묶음"; mkdir -p "$묶음/Contents/MacOS" "$묶음/Contents/Resources"
cp "$작업/결" "$묶음/Contents/MacOS/gyeol" # 묶음 안의 파일 이름은 영문으로 둔다(한글 이름이면 서명 확인이 깨진다)
[ $아이콘있음 = 1 ] && cp "$작업/결.icns" "$묶음/Contents/Resources/gyeol.icns"
[ "$DIST" = 1 ] || print -r -- "$앱폴더" > "$묶음/Contents/Resources/folder.txt"
cat > "$묶음/Contents/Info.plist" <<'EOF'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleName</key><string>결</string>
  <key>CFBundleDisplayName</key><string>결</string>
  <key>CFBundleIdentifier</key><string>kr.gyeol.mac</string>
  <key>CFBundleExecutable</key><string>gyeol</string>
  <key>CFBundleIconFile</key><string>gyeol</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>1.0</string>
  <key>CFBundleVersion</key><string>1</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.productivity</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
EOF
# 남에게 줄 앱은 식별자를 다르게 둔다. 같은 식별자의 앱이 한 맥에 둘 있으면 맥이 다시 열 때 엉뚱한 쪽을 열어 다른 폴더의 저장소로 켜진 일이 있었다(2026-12-01)
[ "$DIST" = 1 ] && /usr/libexec/PlistBuddy -c "Set :CFBundleIdentifier kr.gyeol.app" "$묶음/Contents/Info.plist"
codesign --force --sign - "$묶음" >/dev/null 2>&1 && codesign --verify --deep "$묶음" || echo "   서명을 확인하지 못했습니다"
rm -rf "$작업"
echo "만들었습니다. 독에 넣으려면 파인더에서 결.app을 독으로 끌어다 놓습니다."
