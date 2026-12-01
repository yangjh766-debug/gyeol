// 결 맥 앱: 독의 아이콘 하나로 서버를 켜고(꺼져 있을 때만) 자기 창에 결 앱을 연다.
// 창을 닫아도 서버는 뒤에서 돈다(자동화와 아이폰 연결을 위해). ⌘Q로 끝내면 이 앱이 켠 서버만 끈다.
// 서버는 이 맥 안에서만 듣는다(127.0.0.1). 집 안 네트워크에 여는 일은 「결 열기 (아이폰도 함께).command」로 사용자가 직접 한다.
// 만드는 법: 도구/맥앱/만들기.sh
import Cocoa
import WebKit

let 주소 = "http://127.0.0.1:8787/"
let 기록파일 = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/결 맥앱.log")
let 서버기록 = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Logs/결 서버.log")

func 적기(_ s: String) {
    let line = ISO8601DateFormatter().string(from: Date()) + " " + s + "\n"
    if let h = try? FileHandle(forWritingTo: 기록파일) { h.seekToEndOfFile(); h.write(line.data(using: .utf8)!); try? h.close() }
    else { try? line.write(to: 기록파일, atomically: true, encoding: .utf8) }
}

func 안내쪽(_ 큰글: String, _ 작은글: String) -> String {
    return """
    <!doctype html><html lang="ko"><meta charset="utf-8"><style>
    html,body{height:100%;margin:0;background:#eef0f3;color:#191f28;font:16px -apple-system,system-ui,sans-serif}
    @media (prefers-color-scheme:dark){html,body{background:#000;color:#f2f4f6}p{color:#8b95a1}}
    div{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:0 40px}
    b{font-size:24px;font-weight:800;letter-spacing:-.03em}p{margin:0;color:#6b7684;line-height:1.6;white-space:pre-line}
    </style><div><b>\(큰글)</b><p>\(작은글)</p></div></html>
    """
}

final class 앱: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    var 창: NSWindow!
    var 화면: WKWebView!
    var 딸린창: [NSWindow] = []
    var 서버: Process?
    var 내가켬 = false
    var 시도 = 0
    var 받은곳: [ObjectIdentifier: URL] = [:]

    // 앱 폴더: 만들 때 적어 둔 경로가 먼저이고, 없으면 이 앱이 놓인 폴더의 「앱」
    lazy var 앱폴더: String = {
        if let p = Bundle.main.path(forResource: "folder", ofType: "txt"), let s = try? String(contentsOfFile: p, encoding: .utf8) {
            let t = s.trimmingCharacters(in: .whitespacesAndNewlines)
            if FileManager.default.fileExists(atPath: t + "/package.json") { return t }
        }
        return Bundle.main.bundleURL.deletingLastPathComponent().appendingPathComponent("앱").path
    }()

    func applicationDidFinishLaunching(_ n: Notification) {
        적기("시작. 앱 폴더: \(앱폴더)")
        메뉴만들기()
        let 설정 = WKWebViewConfiguration()
        화면 = WKWebView(frame: .zero, configuration: 설정)
        화면.navigationDelegate = self; 화면.uiDelegate = self
        화면.allowsBackForwardNavigationGestures = false
        if #available(macOS 13.3, *) { 화면.isInspectable = true }
        창 = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1360, height: 880), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        창.title = "결"; 창.minSize = NSSize(width: 380, height: 560); 창.isReleasedWhenClosed = false; 창.delegate = self
        창.contentView = 화면; 창.center(); 창.setFrameAutosaveName("결 본창")
        창.makeKeyAndOrderFront(nil); NSApp.activate(ignoringOtherApps: true)
        화면.loadHTMLString(안내쪽("결", "앱을 켜는 중입니다"), baseURL: nil)
        살펴보기()
    }

    // 서버가 떠 있으면 바로 열고, 아니면 켠 뒤 뜰 때까지 기다린다
    func 살펴보기() {
        떠있나 { [weak self] 떴다 in
            guard let self = self else { return }
            if 떴다 { 적기("서버가 이미 켜져 있음"); self.열기(); return }
            if !FileManager.default.fileExists(atPath: self.앱폴더 + "/package.json") {
                적기("앱 폴더를 찾지 못함")
                // 내려받은 앱을 맥이 다른 자리로 떼어 실행하면(격리 표시가 붙은 채로 열었을 때) 옆의 앱 폴더가 보이지 않는다
                let 떼어짐 = Bundle.main.bundlePath.contains("/AppTranslocation/")
                self.화면.loadHTMLString(떼어짐
                    ? 안내쪽("처음 한 번 준비가 필요합니다", "내려받은 앱이라 맥이 따로 떼어 실행했습니다.\n터미널에서 결 폴더로 이동해 아래 명령을 실행한 뒤 다시 열어 주세요.\n\nxattr -dr com.apple.quarantine 결.app")
                    : 안내쪽("앱 폴더를 찾지 못했습니다", "결.app은 「앱」 폴더와 같은 자리에 두어야 합니다.\n찾은 경로: \(self.앱폴더)"), baseURL: nil); return
            }
            self.서버켜기(); self.기다리기()
        }
    }

    func 떠있나(_ 끝: @escaping (Bool) -> Void) {
        var 요청 = URLRequest(url: URL(string: 주소)!); 요청.timeoutInterval = 2; 요청.cachePolicy = .reloadIgnoringLocalCacheData
        URLSession.shared.dataTask(with: 요청) { _, 답, _ in
            let ok = (답 as? HTTPURLResponse)?.statusCode == 200
            DispatchQueue.main.async { 끝(ok) }
        }.resume()
    }

    // 「결 열기.command」와 같은 순서로 켠다. 새 세션으로 띄워 끝낼 때 딸린 것까지 한 번에 끈다
    func 서버켜기() {
        let 글 = """
        cd "$1" || exit 1
        export PATH="$HOME/.local/node/bin:$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
        echo "== $(date '+%F %T') 결 서버를 켭니다"
        [ -d node_modules ] || npm install || exit 1
        npx vite build >/dev/null || { echo "화면을 만들지 못했습니다"; exit 1; }
        node 도구/실행본.mjs >/dev/null || { echo "실행에 쓸 사본을 만들지 못했습니다"; exit 1; }
        if command -v claude >/dev/null 2>&1 && ! lsof -nP -iTCP:8790 -sTCP:LISTEN >/dev/null 2>&1; then node 도구/클로드다리.mjs & fi
        exec npx wrangler dev -c .run/wrangler.toml --ip 127.0.0.1 --port 8787 --persist-to "$PWD/.data" --show-interactive-dev-session=false
        """
        FileManager.default.createFile(atPath: 서버기록.path, contents: nil)
        let p = Process(); p.executableURL = URL(fileURLWithPath: "/usr/bin/perl")
        p.arguments = ["-e", "use POSIX; setsid(); exec @ARGV;", "/bin/zsh", "-c", 글, "결서버", 앱폴더]
        p.standardInput = FileHandle.nullDevice
        if let h = try? FileHandle(forWritingTo: 서버기록) { p.standardOutput = h; p.standardError = h }
        do { try p.run(); 서버 = p; 내가켬 = true; 적기("서버를 켬. pid \(p.processIdentifier)") } catch { 적기("서버를 켜지 못함: \(error)") }
    }

    func 기다리기() {
        시도 += 1
        if let p = 서버, !p.isRunning { 적기("서버가 켜지다 멈춤(\(p.terminationStatus))"); 실패("서버가 켜지다 멈췄습니다"); return }
        if 시도 > 240 { 적기("서버가 제때 뜨지 않음"); 실패("서버가 제때 켜지지 않았습니다"); return }
        if 시도 == 12 { 화면.loadHTMLString(안내쪽("결", "앱을 켜는 중입니다\n처음 켤 때는 필요한 파일을 받느라 몇 분 걸릴 수 있습니다"), baseURL: nil) }
        떠있나 { [weak self] 떴다 in
            guard let self = self else { return }
            if 떴다 { 적기("서버가 뜸(\(self.시도)초쯤)"); self.열기() } else { DispatchQueue.main.asyncAfter(deadline: .now() + 1) { self.기다리기() } }
        }
    }

    func 실패(_ 말: String) { 화면.loadHTMLString(안내쪽(말, "자세한 내용은 아래 파일에 있습니다.\n\(서버기록.path)\n\n⌘R을 누르면 다시 시도합니다."), baseURL: nil) }
    func 열기() { 화면.load(URLRequest(url: URL(string: 주소)!)) }

    // ---------- 창과 끝내기 ----------
    func windowShouldClose(_ sender: NSWindow) -> Bool {
        if sender === 창 { 창.orderOut(nil); return false } // 닫아도 앱과 서버는 남는다. 독의 아이콘을 누르면 다시 뜬다
        return true
    }
    func windowWillClose(_ n: Notification) { if let w = n.object as? NSWindow { 딸린창.removeAll { $0 === w } } }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool { 창.makeKeyAndOrderFront(nil); return true }
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }
    func applicationWillTerminate(_ n: Notification) {
        if 내가켬, let p = 서버, p.isRunning { 적기("끝내며 서버를 끔"); kill(-p.processIdentifier, SIGTERM) } else { 적기("끝냄(서버는 그대로 둠)") }
    }

    // ---------- 메뉴 ----------
    func 메뉴만들기() {
        let 줄 = NSMenu()
        func 묶음(_ 이름: String, _ 항목: [NSMenuItem]) { let m = NSMenu(title: 이름); 항목.forEach { m.addItem($0) }; let i = NSMenuItem(); i.submenu = m; 줄.addItem(i) }
        func 하나(_ 이름: String, _ 동작: Selector?, _ 키: String, _ 덧: NSEvent.ModifierFlags = [.command], 대상: AnyObject? = nil) -> NSMenuItem { let i = NSMenuItem(title: 이름, action: 동작, keyEquivalent: 키); i.keyEquivalentModifierMask = 덧; i.target = 대상; return i }
        묶음("결", [하나("결 가리기", #selector(NSApplication.hide(_:)), "h"), 하나("다른 앱 가리기", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]), .separator(),
                  하나("서버 기록 보기", #selector(서버기록열기), "", 대상: self), .separator(), 하나("결 종료", #selector(NSApplication.terminate(_:)), "q")])
        묶음("편집", [하나("실행 취소", Selector(("undo:")), "z"), 하나("다시 실행", Selector(("redo:")), "z", [.command, .shift]), .separator(),
                   하나("오려두기", #selector(NSText.cut(_:)), "x"), 하나("복사", #selector(NSText.copy(_:)), "c"), 하나("붙여넣기", #selector(NSText.paste(_:)), "v"), 하나("전체 선택", #selector(NSText.selectAll(_:)), "a")])
        묶음("보기", [하나("새로 고침", #selector(새로고침), "r", 대상: self), 하나("브라우저에서 열기", #selector(브라우저로), "", 대상: self), .separator(),
                   하나("크게", #selector(크게), "+", 대상: self), 하나("작게", #selector(작게), "-", 대상: self), 하나("원래 크기", #selector(원래), "0", 대상: self)])
        묶음("윈도우", [하나("최소화", #selector(NSWindow.performMiniaturize(_:)), "m"), 하나("닫기", #selector(NSWindow.performClose(_:)), "w"), .separator(), 하나("결 창 보이기", #selector(창보이기), "1", 대상: self)])
        NSApp.mainMenu = 줄
    }
    @objc func 새로고침() { if 화면.url?.host == "127.0.0.1" { 화면.reload() } else { 시도 = 0; 화면.loadHTMLString(안내쪽("결", "앱을 켜는 중입니다"), baseURL: nil); 살펴보기() } }
    @objc func 브라우저로() { NSWorkspace.shared.open(URL(string: 주소)!) }
    @objc func 서버기록열기() { NSWorkspace.shared.open(서버기록) }
    @objc func 창보이기() { 창.makeKeyAndOrderFront(nil) }
    @objc func 크게() { 화면.pageZoom = min(2, 화면.pageZoom + 0.1) }
    @objc func 작게() { 화면.pageZoom = max(0.6, 화면.pageZoom - 0.1) }
    @objc func 원래() { 화면.pageZoom = 1 }

    // ---------- 화면이 묻는 것들 ----------
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        guard webView === 화면, webView.url?.host == "127.0.0.1" else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 3) { // 제대로 떴는지 기록에 남긴다(화면을 보지 않고도 확인할 수 있게). 기록의 내용은 적지 않는다
            webView.evaluateJavaScript("JSON.stringify({title:document.title,menu:document.querySelectorAll('.nav button').length,head:!!document.querySelector('.head h1, .today'),look:document.documentElement.dataset.look||''})") { 값, 오류 in 적기("화면이 뜸: \(값 ?? "") \(오류.map { "\($0)" } ?? "")") }
        }
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { 적기("화면을 열지 못함: \(error.localizedDescription)") }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, preferences: WKWebpagePreferences, decisionHandler: @escaping (WKNavigationActionPolicy, WKWebpagePreferences) -> Void) {
        if action.shouldPerformDownload { decisionHandler(.download, preferences); return }
        if let u = action.request.url, let s = u.scheme, s == "http" || s == "https", u.host != "127.0.0.1", action.navigationType == .linkActivated { NSWorkspace.shared.open(u); decisionHandler(.cancel, preferences); return } // 바깥 링크는 브라우저에서
        decisionHandler(.allow, preferences)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse, decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) { decisionHandler(response.canShowMIMEType ? .allow : .download) }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

    // 파일은 다운로드 폴더에 받고(같은 이름이 있으면 번호를 붙인다) 파인더에서 보여 준다
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let 폴더 = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
        let 이름 = (suggestedFilename as NSString).deletingPathExtension, 꼬리 = (suggestedFilename as NSString).pathExtension
        var 곳 = 폴더.appendingPathComponent(suggestedFilename), n = 2
        while FileManager.default.fileExists(atPath: 곳.path) { 곳 = 폴더.appendingPathComponent(꼬리.isEmpty ? "\(이름) \(n)" : "\(이름) \(n).\(꼬리)"); n += 1 }
        받은곳[ObjectIdentifier(download)] = 곳; completionHandler(곳)
    }
    func downloadDidFinish(_ download: WKDownload) { if let u = 받은곳.removeValue(forKey: ObjectIdentifier(download)) { 적기("파일을 받음"); NSWorkspace.shared.activateFileViewerSelecting([u]) } }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) { 받은곳.removeValue(forKey: ObjectIdentifier(download)); 적기("파일을 받지 못함: \(error.localizedDescription)") }

    // 파일 선택(사진 추가, 자료 넣기, 가져오기)
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let p = NSOpenPanel(); p.canChooseFiles = true; p.allowsMultipleSelection = parameters.allowsMultipleSelection; p.canChooseDirectories = parameters.allowsDirectories
        p.beginSheetModal(for: webView.window ?? 창) { 답 in completionHandler(답 == .OK ? p.urls : nil) }
    }
    // 새 창으로 여는 링크: 결 안의 쪽(설명서)은 창을 하나 더 띄우고, 바깥 주소는 브라우저에서 연다
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        guard let u = action.request.url else { return nil }
        if u.host != "127.0.0.1" { NSWorkspace.shared.open(u); return nil }
        let v = WKWebView(frame: .zero, configuration: configuration); v.navigationDelegate = self; v.uiDelegate = self
        let w = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800), styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
        w.title = "결"; w.isReleasedWhenClosed = false; w.delegate = self; w.contentView = v; w.center(); w.makeKeyAndOrderFront(nil); 딸린창.append(w)
        return v
    }
    func webViewDidClose(_ webView: WKWebView) { webView.window?.close() }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "확인"); a.beginSheetModal(for: webView.window ?? 창) { _ in completionHandler() }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message; a.addButton(withTitle: "확인"); a.addButton(withTitle: "취소"); a.beginSheetModal(for: webView.window ?? 창) { 답 in completionHandler(답 == .alertFirstButtonReturn) }
    }
}

let 실행 = NSApplication.shared
let 맡은이 = 앱()
실행.delegate = 맡은이
실행.setActivationPolicy(.regular)
실행.run()
