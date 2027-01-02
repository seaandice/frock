import Cocoa
import Carbon.HIToolbox
import WebKit
import UniformTypeIdentifiers

// Optional pipe-based import, inside the signed application that owns the key.
if CommandLine.arguments.count==2 && CommandLine.arguments[1]=="--import-ai-profile" {
    guard isatty(STDIN_FILENO)==0,
          let fields=try? JSONSerialization.jsonObject(with:FileHandle.standardInput.readDataToEndOfFile()) as? [String:Any],
          let secret=fields["apiKey"] as? String, !secret.isEmpty else {exit(2)}
    do {
        if let previous=fields["previous"] as? [String:Any], ModelHub.shared.current.isEmpty {
            var stripped=previous
            stripped.removeValue(forKey:"apiKey")
            stripped.removeValue(forKey:"clearKey")
            _ = try ModelHub.shared.save(stripped)
        }
        let current=try ModelHub.shared.save(fields)
        let service=try ModelService(current)
        guard try ModelVault.load(service.id)==secret, UserDefaults.standard.synchronize() else {exit(3)}
        print("frock: profile stored in Keychain")
        exit(0)
    } catch {exit(4)}
}

let root = Bundle.main.resourceURL!
let app = NSApplication.shared
var hosts = [Host]()
private let languageKey = "frock.interfaceLanguage"
private var interfaceLanguage = UserDefaults.standard.string(forKey:languageKey) == "en" ? "en" : "zh-CN"
private func ui(_ chinese:String, _ english:String) -> String {
    interfaceLanguage == "en" ? english : chinese
}
private let englishTitles = [
    "退出 frock":"Quit frock",
    "设置…":"Settings…",
    "文件":"File",
    "编辑":"Edit",
    "窗口":"Window",
    "显示":"View",
    "手机":"Phone",
    "撤销":"Undo",
    "重做":"Redo",
    "剪切":"Cut",
    "复制":"Copy",
    "粘贴":"Paste",
    "全选":"Select All",
    "最小化":"Minimize",
    "关闭":"Close",
    "新建项目…":"New Project…",
    "新建窗口":"New Window",
    "打开项目…":"Open Project…",
    "连接服务器…":"Connect to Server…",
    "打开云端项目…":"Open Cloud Project…",
    "复制项目到云端…":"Copy Project to Cloud…",
    "在多个窗口中打开…":"Open in Multiple Windows…",
    "保存":"Save",
    "另存为…":"Save As…",
    "切换侧边栏":"Toggle Sidebar",
    "打开 frock 拍照":"Open frock Camera",
    "打开时序":"Open TickFlow",
    "新建白板文件":"New Board File",
    "新项目名称":"New Project Name",
    "打开项目文件夹":"Open Project Folder",
    "另存白板":"Save Board As",
    "保存逻辑图":"Save Diagram",
    "选择白板":"Choose Board",
    "选择新项目的存放位置":"Choose a Location for the New Project",
    "存储照片":"Save Photo"
]
private func localizedTitle(_ original:String) -> String {
    ui(original, englishTitles[original] ?? original)
}
var shortcutItems = [String:NSMenuItem]()
private var latestShortcutOverrides:String?
@MainActor private enum Phone { static let link = AndroidLink() }

func registerShortcut(_ id:String, _ item:NSMenuItem) {
    item.identifier = NSUserInterfaceItemIdentifier(id)
    shortcutItems[id] = item
}

// Capture physical ANSI positions, independently of dead keys, Option and IMEs.
private enum ShortcutKeys {
    static let functionKeys = [kVK_F1,kVK_F2,kVK_F3,kVK_F4,kVK_F5,kVK_F6,kVK_F7,kVK_F8,kVK_F9,kVK_F10,
                               kVK_F11,kVK_F12,kVK_F13,kVK_F14,kVK_F15,kVK_F16,kVK_F17,kVK_F18,kVK_F19,kVK_F20]
    static let physical:[Int:(String,String)] = {
        var map:[Int:(String,String)] = [
            kVK_ANSI_Minus:("-","Minus"), kVK_ANSI_Equal:("=","Equal"),
            kVK_ANSI_LeftBracket:("[","BracketLeft"), kVK_ANSI_RightBracket:("]","BracketRight"),
            kVK_ANSI_Backslash:("\\","Backslash"), kVK_ANSI_Semicolon:(";","Semicolon"),
            kVK_ANSI_Quote:("'","Quote"), kVK_ANSI_Comma:(",","Comma"), kVK_ANSI_Period:(".","Period"),
            kVK_ANSI_Slash:("/","Slash"), kVK_ANSI_Grave:("\u{60}","Backquote"), kVK_Space:(" ","Space"),
            kVK_ANSI_KeypadEnter:("Enter","Enter")
        ]
        let letters = [kVK_ANSI_A,kVK_ANSI_B,kVK_ANSI_C,kVK_ANSI_D,kVK_ANSI_E,kVK_ANSI_F,kVK_ANSI_G,
                       kVK_ANSI_H,kVK_ANSI_I,kVK_ANSI_J,kVK_ANSI_K,kVK_ANSI_L,kVK_ANSI_M,kVK_ANSI_N,
                       kVK_ANSI_O,kVK_ANSI_P,kVK_ANSI_Q,kVK_ANSI_R,kVK_ANSI_S,kVK_ANSI_T,kVK_ANSI_U,
                       kVK_ANSI_V,kVK_ANSI_W,kVK_ANSI_X,kVK_ANSI_Y,kVK_ANSI_Z]
        for (code,c) in zip(letters,"abcdefghijklmnopqrstuvwxyz") {
            map[code]=(String(c),"Key"+c.uppercased())
        }
        let digits = [kVK_ANSI_0,kVK_ANSI_1,kVK_ANSI_2,kVK_ANSI_3,kVK_ANSI_4,kVK_ANSI_5,kVK_ANSI_6,kVK_ANSI_7,kVK_ANSI_8,kVK_ANSI_9]
        for (i,code) in digits.enumerated() {map[code]=(String(i),"Digit"+String(i))}
        let keypad = [kVK_ANSI_Keypad0,kVK_ANSI_Keypad1,kVK_ANSI_Keypad2,kVK_ANSI_Keypad3,kVK_ANSI_Keypad4,
                      kVK_ANSI_Keypad5,kVK_ANSI_Keypad6,kVK_ANSI_Keypad7,kVK_ANSI_Keypad8,kVK_ANSI_Keypad9]
        for (i,code) in keypad.enumerated() {map[code]=(String(i),"Digit"+String(i))}
        let special = [kVK_Return:"Enter", kVK_Tab:"Tab", kVK_Escape:"Escape", kVK_Delete:"Backspace",
                       kVK_ForwardDelete:"Delete", kVK_LeftArrow:"ArrowLeft", kVK_RightArrow:"ArrowRight",
                       kVK_UpArrow:"ArrowUp", kVK_DownArrow:"ArrowDown", kVK_Home:"Home",
                       kVK_End:"End", kVK_PageUp:"PageUp", kVK_PageDown:"PageDown"]
        for (code,name) in special { map[code]=(name,name) }
        for (i,code) in functionKeys.enumerated() {let f="F"+String(i+1);map[code]=(f,f)}
        return map
    }()
    static let equivalents:[String:String] = {
        var map = ["space":" "]
        let special:[String:NSEvent.SpecialKey] = [
            "enter":.carriageReturn,"tab":.tab,"backspace":.delete,"delete":.deleteForward,
            "arrowleft":.leftArrow,"arrowright":.rightArrow,"arrowup":.upArrow,"arrowdown":.downArrow,
            "home":.home,"end":.end,"pageup":.pageUp,"pagedown":.pageDown
        ]
        for (name,key) in special {map[name]=String(UnicodeScalar(key.rawValue)!)}
        for i in functionKeys.indices {map["f"+String(i+1)]=String(UnicodeScalar(NSF1FunctionKey+i)!)}
        return map
    }()
    private static var configured=[UInt:[String:String]]()
    private(set) static var settingsChordEnabled = true
    static func refreshSettingsTitle() {
        shortcutItems["settings"]?.title = localizedTitle("设置…") + (settingsChordEnabled ? "    ⌘⇧" : "")
    }
    static func matchedCommand(_ event:NSEvent) -> String? {
        let flags=event.modifierFlags.intersection([.command,.shift,.option,.control])
        guard let bucket=configured[flags.rawValue], let (name,_) = physical[Int(event.keyCode)] else {return nil}
        return bucket[name == " " ? "space" : name.lowercased()]
    }
    static func update(_ bindings:[String:Any]) {
        configured.removeAll()
        for (id,item) in shortcutItems {
            guard let value=bindings[id] else {continue}
            if id=="settings" {
                let spec=value as? [String:Any]
                settingsChordEnabled = spec?["key"] as? String == "" &&
                    spec?["meta"] as? Bool == true && spec?["shift"] as? Bool == true
                refreshSettingsTitle()
            }
            guard let spec=value as? [String:Any], let key=spec["key"] as? String else {
                item.keyEquivalent=""
                item.keyEquivalentModifierMask=[]
                continue
            }
            var flags:NSEvent.ModifierFlags = []
            if spec["meta"] as? Bool == true {flags.insert(.command)}
            if spec["ctrl"] as? Bool == true {flags.insert(.control)}
            if spec["alt"] as? Bool == true {flags.insert(.option)}
            if spec["shift"] as? Bool == true {flags.insert(.shift)}
            let char=equivalents[key] ?? (key.utf8.count == 1 ? key : "")
            let isFunction=key.hasPrefix("f") && equivalents[key] != nil
            guard !char.isEmpty, isFunction || !flags.intersection([.command,.control,.option]).isEmpty else {
                item.keyEquivalent=""
                item.keyEquivalentModifierMask=[]
                continue
            }
            item.keyEquivalent=char
            item.keyEquivalentModifierMask=flags
            configured[flags.rawValue,default:[:]][key]=id
        }
    }
}

// A native menu action must follow input in the same window, including keyboard activation.
final class EditorWindow: NSWindow {
    private var inputTime:TimeInterval?
    override func sendEvent(_ event:NSEvent) {
        switch event.type {
        case .leftMouseDown, .leftMouseUp, .rightMouseDown, .rightMouseUp, .keyDown:
            inputTime = event.timestamp
        default: break
        }
        super.sendEvent(event)
    }
    func consumeInput() -> Bool {
        defer {inputTime = nil}
        guard let time = inputTime else {return false}
        return (0...2).contains(ProcessInfo.processInfo.systemUptime - time)
    }
}

class Host: NSObject, WKScriptMessageHandler, WKURLSchemeHandler, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    let win = EditorWindow(contentRect:NSRect(x:0,y:0,width:1160,height:760),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
    let proc = Process(), input = Pipe(), output = Pipe()
    private let writer = DispatchQueue(label:"io.moyu.frock.stdin",qos:.userInitiated)
    private let aiOwner=UUID().uuidString
    private var closing = false
    private var fileAccept = ""
    var web: WKWebView!
    var folder:String?
    var ready = false
    private var menuLoaded = false
    private var recording = false
    private var settingsChord = SettingsChord()
    private var capturedKey:UInt16?
    private var pendingCommand:(id:String, time:TimeInterval)?
    private func syncShortcuts(_ data:[String:Any]) {
        guard let bindings=data["bindings"] as? [String:Any] else {return}
        defer {menuLoaded=true}
        if let overrides=data["overrides"], JSONSerialization.isValidJSONObject(overrides) {
            latestShortcutOverrides=json(overrides)
            ShortcutKeys.update(bindings)
            for other in hosts where other !== self && other.menuLoaded && !other.closing {
                other.receiveShortcuts()
            }
        } else if latestShortcutOverrides == nil {
            ShortcutKeys.update(bindings)
        } else if !menuLoaded {
            // The new window may have been launched while the first was still saving.
            receiveShortcuts()
        }
    }
    private func receiveShortcuts() {
        guard let value=latestShortcutOverrides else {return}
        web?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('frock-shortcuts-changed',{detail:"+value+"}))")
    }
    func windowDidResignKey(_ notification:Notification) {
        settingsChord.cancel()
    }
    func trackSettingsChord(_ event:NSEvent) {
        guard event.type == .flagsChanged, !closing, app.isActive, win === app.keyWindow,
              event.window == nil || event.window === win, win.attachedSheet == nil,
              NSEvent.pressedMouseButtons == 0, recording || ShortcutKeys.settingsChordEnabled,
              let web=web else {
            settingsChord.cancel()
            return
        }
        let count=CGEventSource.counterForEventType(.combinedSessionState, eventType:.keyDown)
        if settingsChord.flagsChanged(event.keyCode, flags:event.modifierFlags, keyDownCount:count) {
            web.evaluateJavaScript("window.dispatchEvent(new Event('frock-settings-chord'))")
        }
    }
    func captureKey(_ event:NSEvent) -> Bool {
        guard !closing, let web=web, win===app.keyWindow, win.attachedSheet==nil else {return false}
        if event.isARepeat && capturedKey==event.keyCode {return true}
        capturedKey=nil
        pendingCommand=nil
        guard recording else {
            // WebKit can process some key equivalents before the menu. Only allow a
            // fallback invocation for that exact native command and physical press.
            if !event.isARepeat, let command=ShortcutKeys.matchedCommand(event) {
                if command=="paste" && pasteImageIfNeeded() {
                    capturedKey=event.keyCode
                    return true
                }
                pendingCommand=(command,event.timestamp)
            }
            return false
        }
        capturedKey=event.keyCode
        guard !event.isARepeat else {return true}
        let flags=event.modifierFlags
        let key=ShortcutKeys.physical[Int(event.keyCode)] ?? ("Unidentified","Unidentified")
        let options:[String:Any] = ["key":key.0, "code":key.1, "bubbles":true, "cancelable":true,
            "metaKey":flags.contains(.command), "ctrlKey":flags.contains(.control),
            "altKey":flags.contains(.option), "shiftKey":flags.contains(.shift)]
        web.evaluateJavaScript("document.activeElement.dispatchEvent(new KeyboardEvent('keydown',"+json(options)+"))")
        return true
    }
    private func invokeShortcut(_ id:String?,from message:WKScriptMessage) {
        defer {pendingCommand=nil}
        guard let pending=pendingCommand, let id=id, id==pending.id,
              (0...1).contains(ProcessInfo.processInfo.systemUptime-pending.time),
              let item=shortcutItems[id], !item.keyEquivalent.isEmpty,
              !recording, app.isActive, win===app.keyWindow, win.attachedSheet==nil,
              let web=web, web===message.webView, message.frameInfo.request.url?.absoluteString=="frock://local/index.html",
              let responder=win.firstResponder as? NSView, responder===web || responder.isDescendant(of:web),
              let action=item.action else {return}
        item.menu?.update()
        if item.isEnabled {_ = app.sendAction(action,to:item.target,from:item)}
    }
    func start(_ path:String? = nil) {
        hosts.append(self)
        folder = path
        win.isReleasedWhenClosed = false
        win.title = "frock"
        win.delegate = self
        win.contentMinSize = NSSize(width:720,height:440)
        win.titlebarSeparatorStyle = .none
        win.setFrameAutosaveName("frock-\(hosts.count)")
        if !win.setFrameUsingName("frock-\(hosts.count)") {win.center()}
        win.makeKeyAndOrderFront(nil)
        proc.executableURL = URL(fileURLWithPath:"/usr/bin/python3")
        proc.arguments = ["-E","-s","-B","-u",root.appendingPathComponent("host.py").path]
        proc.standardInput = input
        proc.standardOutput = output
        do {try proc.run()} catch {win.title = error.localizedDescription;return}
        DispatchQueue.global().async {
            var buf = Data()
            while true {
                let chunk = self.output.fileHandleForReading.availableData
                if chunk.isEmpty {break}
                // Scan each chunk once, even when a single image spans thousands of reads.
                var start = chunk.startIndex
                while let i = chunk[start...].firstIndex(of:10) {
                    buf.append(chunk[start..<i])
                    if let obj = try? JSONSerialization.jsonObject(with:buf) as? [String:Any] {
                        DispatchQueue.main.async { self.receive(obj) }
                    }
                    buf.removeAll()
                    start = i+1
                }
                buf.append(chunk[start...])
            }
            DispatchQueue.main.async {self.win.title = ui("frock · 后台服务已停止", "frock · Background service stopped")}
        }
    }
    func json(_ obj:Any)->String {String(decoding:try! JSONSerialization.data(withJSONObject:obj),as:UTF8.self)}
    func receive(_ obj:[String:Any]) {
        guard !closing else {return}
        if var initial = obj["initial"] as? [String:Any] {
            initial["ai"]=ModelHub.shared.current
            initial["interfaceLanguage"]=interfaceLanguage
            if let folder = folder {initial["startupFolder"] = folder}
            let c = WKWebViewConfiguration()
            c.setURLSchemeHandler(self,forURLScheme:"frock")
            c.userContentController.add(self,name:"canvas")
            // WKOpenPanelParameters omits accept. Preserve the existing Markdown and canvas pickers.
            c.userContentController.addUserScript(WKUserScript(source:"""
                window.addEventListener('click', event => {
                    const input = event.target
                    if (input instanceof HTMLInputElement && input.type === 'file') {
                        window.webkit.messageHandlers.canvas.postMessage(JSON.stringify({action:'fileAccept', accept:input.accept}))
                    }
                }, true)
                """,injectionTime:.atDocumentStart,forMainFrameOnly:true))
            c.userContentController.addUserScript(WKUserScript(source:"window.frockNativeAI=true;window.frockAndroidControl=true;window.canvasInitial=JSON.parse("+json([json(initial)])+"[0]);",injectionTime:.atDocumentStart,forMainFrameOnly:true))
            web = WKWebView(frame:win.contentView!.bounds,configuration:c)
            web.navigationDelegate = self
            web.uiDelegate = self
            win.contentView = web
            win.makeFirstResponder(web)
            web.load(URLRequest(url:URL(string:"frock://local/index.html")!))
        } else if let result = obj["result"] {
            web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('canvas-result',{detail:"+json(result)+"}))")
        } else if let kind = obj["dialog"] as? String {
            let title = obj["title"] as! String
            var answer = ""
            if kind == "name" {
                let alert = NSAlert(), field = NSTextField(frame:NSRect(x:0,y:0,width:260,height:26))
                alert.messageText = localizedTitle(title)
                alert.accessoryView = field
                alert.addButton(withTitle:ui("创建", "Create"))
                alert.addButton(withTitle:ui("取消", "Cancel"))
                alert.window.initialFirstResponder = field
                if alert.runModal() == .alertFirstButtonReturn {answer = field.stringValue}
            } else {
                let panel:NSSavePanel = kind == "save" ? NSSavePanel() : NSOpenPanel()
                panel.title = localizedTitle(title)
                panel.nameFieldStringValue = obj["name"] as! String
                if kind == "save" && title == "存储照片" {
                    panel.allowedContentTypes = [.jpeg]
                    panel.allowsOtherFileTypes = false
                }
                if let p = panel as? NSOpenPanel {p.canChooseDirectories = kind == "folder";p.canChooseFiles = kind != "folder"}
                if panel.runModal() == .OK {answer = panel.url!.path}
            }
            send(json(["answer":answer]))
        }
    }
    func send(_ line:String, validate:Bool = false) {
        guard !closing else {return}
        writer.async { [input] in
            var bytes = Data(line.utf8)
            if validate && !((try? JSONSerialization.jsonObject(with:bytes)) is [String:Any]) {return}
            bytes.append(10)
            try? input.fileHandleForWriting.write(contentsOf:bytes)
        }
    }
    func pasteImageIfNeeded() -> Bool {
        guard let web=web, let responder=win.firstResponder as? NSView,
              responder === web || responder.isDescendant(of:web) else {return false}
        return NotePaste.route(.general,in:web,active:{ [weak self,weak web,weak responder] in
            guard let self,let web,let responder else {return false}
            return !self.closing && !self.recording && app.isActive && self.win === app.keyWindow &&
                self.win.attachedSheet == nil && self.win.firstResponder === responder &&
                self.web === web && web.window === self.win
        },fallback:{ [weak web] in
            guard let web else {return}
            let action=NSSelectorFromString("paste:")
            guard let target=app.target(forAction:action,to:nil,from:web) as? NSView,
                  target === web || target.isDescendant(of:web) else {return}
            _ = app.sendAction(action,to:target,from:web)
        })
    }
    private func editorCommand(_ command:String?,from message:WKScriptMessage) -> Bool {
        guard let command = command, ["cut","copy","paste"].contains(command),
              let web = web, message.webView === web, message.frameInfo.request.url?.absoluteString == "frock://local/index.html",
              app.isActive, win === app.keyWindow, web.window === win,
              let responder = win.firstResponder as? NSView, responder === web || responder.isDescendant(of:web),
              win.consumeInput() else {return false}
        if command=="paste" && pasteImageIfNeeded() {return true}
        // Resolve the same action as the Edit menu, without falling back to another window.
        let action = NSSelectorFromString(command+":")
        guard let target = app.target(forAction:action,to:nil,from:web) as? NSView,
              target === web || target.isDescendant(of:web) else {return false}
        return app.sendAction(action,to:target,from:web)
    }
    func userContentController(_ controller:WKUserContentController,didReceive m:WKScriptMessage) {
        guard !closing, m.frameInfo.isMainFrame, m.frameInfo.request.url?.scheme == "frock", let line = m.body as? String else{return}
        // Intercept even large image prompts before forwarding ordinary file operations.
        if line.hasPrefix("{\"action\":\"ai") {
            guard line.utf8.count <= 40 * 1024 * 1024,
                  m.webView === web, m.frameInfo.request.url?.absoluteString == "frock://local/index.html",
                  let message = try? JSONSerialization.jsonObject(with:Data(line.utf8)) as? [String:Any]
            else {return}
            ModelHub.shared.handle(message,owner:aiOwner) { [weak self] result in
                guard let self, !self.closing else {return}
                if let settings=result["settings"] as? [String:Any] {
                    let script="window.dispatchEvent(new CustomEvent('frock-model-sync',{detail:"+self.json(settings)+"}))"
                    for peer in hosts where !peer.closing {peer.web?.evaluateJavaScript(script)}
                }
                self.receive(["result":result])
            }
            return
        }
        // Window commands are short. Validate large document payloads on the serial writer.
        let limit = line.hasPrefix("{\"action\":\"shortcutMenu\"") ? 65536 : 4096
        if line.utf8.prefix(limit+1).count > limit {send(line,validate:true);return}
        guard let data = try? JSONSerialization.jsonObject(with:Data(line.utf8)) as? [String:Any] else{return}
        switch data["action"] as? String {
        case "noteFonts":
            guard let web=web, m.webView === web, m.frameInfo.request.url?.absoluteString == "frock://local/index.html" else {return}
            // Query only when the picker opens. Return names and glyph coverage,
            // never font files or paths. Installed families may change at runtime.
            let manager=NSFontManager.shared
            let families:[[String:Any]]=manager.availableFontFamilies.compactMap { family in
                guard !family.hasPrefix("."), !family.isEmpty else {return nil}
                let chars=manager.font(withFamily:family,traits:[],weight:5,size:16)?.coveredCharacterSet
                return ["family":family, "name":manager.localizedName(forFamily:family,face:nil),
                        "chinese":chars?.contains("笔")==true && chars?.contains("记")==true]
            }
            web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('frock-note-fonts',{detail:"+json(families)+"}))")
        case "interfaceLanguage":
            guard m.webView === web, m.frameInfo.request.url?.absoluteString == "frock://local/index.html",
                  let code = data["code"] as? String, code == "en" || code == "zh-CN",
                  code != interfaceLanguage else {return}
            interfaceLanguage = code
            UserDefaults.standard.set(code,forKey:languageKey)
            refreshMenuLanguage()
            for peer in hosts where peer !== self && !peer.closing {peer.syncLanguage()}
        case "shortcutMenu": syncShortcuts(data)
        case "shortcutRecording": recording = data["active"] as? Bool == true
        case "shortcutInvoke": invokeShortcut(data["id"] as? String,from:m)
        case "androidCapture":
            // Web content never supplies an app ID, executable or arguments.
            guard let id = data["requestId"] as? Int, let web = web, web === m.webView,
                  m.frameInfo.request.url?.absoluteString == "frock://local/index.html" else {return}
            let reply: (Bool,String) -> Void = { [weak self, weak web] ok, text in
                guard let self, let web, self.web === web, web.url?.absoluteString == "frock://local/index.html" else {return}
                self.receive(["result":["action":"androidCapture","requestId":id,ok ? "message" : "error":text]])
            }
            guard app.isActive, win === app.keyWindow, win.attachedSheet == nil, web.window === win,
                  let responder = win.firstResponder as? NSView, responder === web || responder.isDescendant(of:web),
                  win.consumeInput() else {
                reply(false,ui("请回到当前手机收件箱，点击按钮重试。", "Go back to the phone inbox and try again."))
                return
            }
            Phone.link.open("capture",completion:reply)
        case "editorCommand":
            let handled = editorCommand(data["command"] as? String,from:m)
            if let requestId = data["requestId"] as? Int {
                var result:[String:Any] = ["action":"editorCommand","requestId":requestId]
                if !handled {result["error"] = ui("请回到当前编辑区，重新打开右键菜单后再试。", "Reopen the context menu in the current editor and try again.")}
                receive(["result":result])
            }
        case "fileAccept": fileAccept = data["accept"] as? String ?? ""
        case "newWindow": Host().start()
        case "openProjectWindows":
            let p = NSOpenPanel()
            p.canChooseDirectories = true;p.canChooseFiles = false;p.allowsMultipleSelection = true
            if p.runModal() == .OK {for u in p.urls {Host().start(u.path)}}
        case "markdownCloseReady": win.close()
        case "markdownCloseBlocked": break
        default: send(line)
        }
    }
    // CardTextEditor uses this prompt for its Insert Link shortcut.
    private func syncLanguage() {
        web?.evaluateJavaScript("window.dispatchEvent(new CustomEvent('frock-language-sync',{detail:'\(interfaceLanguage)'}))")
    }
    // Another project can change the preference while this page is starting.
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        if !closing && view === web {syncLanguage()}
    }
    func webView(_ w:WKWebView,runJavaScriptTextInputPanelWithPrompt prompt:String,defaultText:String?,
                 initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping (String?)->Void) {
        guard !closing, w === web, frame.isMainFrame, frame.request.url?.scheme == "frock",
              win.attachedSheet == nil else {completionHandler(nil);return}
        let dialog=NSAlert(), field=NSTextField(frame:NSRect(x:0,y:0,width:330,height:26))
        dialog.messageText=prompt
        field.stringValue=defaultText ?? ""
        dialog.accessoryView=field
        dialog.addButton(withTitle:ui("插入", "Insert"))
        dialog.addButton(withTitle:ui("取消", "Cancel"))
        dialog.window.initialFirstResponder=field
        dialog.beginSheetModal(for:win) {answer in
            completionHandler(answer == .alertFirstButtonReturn ? field.stringValue : nil)
        }
    }
    func webView(_ w:WKWebView,runJavaScriptConfirmPanelWithMessage message:String,
                 initiatedByFrame frame:WKFrameInfo,completionHandler:@escaping (Bool)->Void) {
        guard !closing, w === web, frame.isMainFrame, frame.request.url?.scheme == "frock" else {
            completionHandler(false)
            return
        }
        let dialog = NSAlert()
        dialog.messageText = message
        dialog.addButton(withTitle:ui("取消", "Cancel"))
        dialog.addButton(withTitle:ui("继续", "Continue"))
        dialog.beginSheetModal(for:win) { answer in completionHandler(answer == .alertSecondButtonReturn) }
    }
    func webView(_ w:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,
                 completionHandler:@escaping ([URL]?)->Void) {
        let accept = fileAccept
        fileAccept = ""
        guard !closing, w === web, frame.isMainFrame, frame.request.url?.scheme == "frock",
              !parameters.allowsDirectories else {completionHandler(nil);return}
        let panel = NSOpenPanel()
        panel.canChooseDirectories = false
        panel.canChooseFiles = true
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        panel.allowsOtherFileTypes = false
        let extensions:[String]
        let images:Bool
        switch accept {
        case ".md,.markdown": extensions = ["md","markdown"]; images = false
        case ".canvas,.json": extensions = ["canvas","json"]; images = false
        default:
            panel.title = ui("插入图片", "Insert Image")
            panel.prompt = ui("插入", "Insert")
            extensions = ["png","jpg","jpeg","webp","gif","bmp","avif"]
            images = true
        }
        panel.allowedContentTypes = extensions.compactMap {UTType(filenameExtension:$0)}
        panel.beginSheetModal(for:win) { response in
            guard response == .OK else {completionHandler(nil);return}
            let urls = panel.urls.filter { url in
                guard url.isFileURL, extensions.contains(url.pathExtension.lowercased()) else {return false}
                if !images {return true}
                let info = try? url.resourceValues(forKeys:[.isRegularFileKey,.volumeIsLocalKey,.isReadableKey])
                return info?.isRegularFile == true && info?.volumeIsLocal == true && info?.isReadable == true
            }
            completionHandler(urls.isEmpty ? nil : urls)
        }
    }
    func webView(_ w:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        decisionHandler(action.request.url?.absoluteString == "frock://local/index.html" ? .allow : .cancel)
    }
    func webView(_ w:WKWebView,start task:WKURLSchemeTask){
        let u = task.request.url!, file = root.appendingPathComponent("dist").appendingPathComponent(u.path).standardizedFileURL
        guard file.path.hasPrefix(root.standardizedFileURL.path+"/dist/"),let bytes = try? Data(contentsOf:file) else {task.didFailWithError(URLError(.fileDoesNotExist));return}
        let mime = ["js":"text/javascript","css":"text/css","html":"text/html"][file.pathExtension] ?? UTType(filenameExtension:file.pathExtension)?.preferredMIMEType ?? "application/octet-stream"
        task.didReceive(URLResponse(url:u,mimeType:mime,expectedContentLength:bytes.count,textEncodingName:nil))
        task.didReceive(bytes);task.didFinish()
    }
    func webView(_ w:WKWebView,stop task:WKURLSchemeTask){}
    func windowShouldClose(_ sender:NSWindow)->Bool{
        guard let w = web else{return true}
        w.evaluateJavaScript("window.dispatchEvent(new Event('frock-prepare-close',{cancelable:true}))"){v,_ in if v as? Bool != false {sender.close()}}
        return false
    }
    func windowWillClose(_ n:Notification){
        guard !closing else {return}
        closing = true
        ModelHub.shared.cancelWindow(aiOwner)
        web?.configuration.userContentController.removeScriptMessageHandler(forName:"canvas")
        // Keep the host alive until every previously queued save has reached the pipe.
        writer.async { [input] in
            input.fileHandleForWriting.closeFile()
            DispatchQueue.main.async {
                hosts.removeAll{$0 === self}
                if hosts.isEmpty {app.terminate(nil)}
            }
        }
    }
}
class Delegate:NSObject,NSApplicationDelegate{
    @objc func editHistory(_ item:NSMenuItem) {
        let redo = item.tag == 10
        let fallback = { _ = NSApp.sendAction(NSSelectorFromString(redo ? "redo:" : "undo:"), to:nil, from:item) }
        guard let host = hosts.first(where: {$0.win == app.keyWindow}), let web = host.web else {fallback();return}
        let action = redo ? "redo" : "undo"
        web.evaluateJavaScript("window.dispatchEvent(new CustomEvent('studio-history-key',{cancelable:true,detail:'\(action)'}))") { normal,_ in
            if normal as? Bool != false && host.win == NSApp.keyWindow {fallback()}
        }
    }
    @objc func pasteIntoEditor(_ item:NSMenuItem) {
        if hosts.first(where:{$0.win === app.keyWindow})?.pasteImageIfNeeded() != true {
            _ = NSApp.sendAction(NSSelectorFromString("paste:"),to:nil,from:item)
        }
    }
    @objc func selectRegion(_ item:NSMenuItem) {
        let fallback = { _ = NSApp.sendAction(#selector(NSResponder.selectAll(_:)), to:nil, from:item) }
        guard let host = hosts.first(where: {$0.win == app.keyWindow}), let web = host.web,
              let responder = host.win.firstResponder as? NSView, responder === web || responder.isDescendant(of:web)
        else { fallback(); return }
        web.evaluateJavaScript("window.frockSelectLocal?.() === true") { handled,_ in
            if handled as? Bool != true && host.win == NSApp.keyWindow { fallback() }
        }
    }
    @MainActor @objc func openOnPhone(_ item:NSMenuItem) {
        guard let target = [1:"capture",2:"tick"][item.tag] else {return}
        let host = hosts.first(where: { $0.win === app.keyWindow })
        Phone.link.open(target) { [weak host] ok, text in
            if ok, let host, host.web != nil {
                host.receive(["result":["action":"androidOpened","message":text]])
                return
            }
            let alert = NSAlert()
            alert.messageText = ok ? ui("已发送打开请求", "Launch request sent") : ui("未能在手机上打开应用", "Could not open the app on your phone")
            alert.informativeText = text
            if let win = host?.win, win.isVisible, win.attachedSheet == nil {alert.beginSheetModal(for:win)}
            else {alert.runModal()}
        }
    }
    @objc func command(_ item:NSMenuItem) {
        guard let host = hosts.first(where: {$0.win == app.keyWindow}),let web = host.web else {return}
        switch item.tag {
        case 1: Host().start()
        case 2: web.evaluateJavaScript("document.querySelectorAll('.header-actions .window-action')[1]?.click()")
        case 4:
            let a = NSAlert()
            a.messageText = ui("连接文件服务器", "Connect to File Server")
            a.informativeText = ui("输入 SMB 共享地址，在访达完成登录，再用「打开云端项目」选择共享文件夹。", "Enter the SMB share address and sign in using Finder. Then choose Open Cloud Project to select the shared folder.")
            let field = NSTextField(frame:NSRect(x:0,y:0,width:330,height:26))
            field.placeholderString = "smb://nas.local/projects"
            a.accessoryView = field
            a.window.initialFirstResponder = field
            a.addButton(withTitle:ui("连接", "Connect"))
            a.addButton(withTitle:ui("取消", "Cancel"))
            guard a.runModal() == .alertFirstButtonReturn else {return}
            guard let u = URL(string:field.stringValue), u.scheme == "smb", !(u.host ?? "").isEmpty, u.user == nil, u.password == nil, NSWorkspace.shared.open(u) else {
                let err = NSAlert()
                err.messageText = ui("请使用 smb://服务器/共享名，地址中不要包含账号或密码。", "Use smb://server/share without an account name or password.")
                err.runModal()
                return
            }
        case 5,6:
            func choose(_ title:String, volumes:Bool)->URL? {
                let p = NSOpenPanel()
                p.canChooseDirectories = true
                p.canChooseFiles = false
                p.message = title
                if volumes { p.directoryURL = URL(fileURLWithPath:"/Volumes") }
                return p.runModal() == .OK ? p.url?.resolvingSymlinksInPath() : nil
            }
            if item.tag == 5 {
                if let u = choose(ui("选择服务器共享盘或 iCloud 云盘中的项目，保存将直接写入该目录。", "Choose a project on a shared drive or iCloud Drive. Changes will be saved directly to that folder."),volumes:true) { host.receive(["result":["action":"workspaceLaunch","folder":u.path]]) }
                return
            }
            guard let src = choose(ui("先保存编辑，再选择要复制的本地项目文件夹", "Save your edits, then select the local project folder to copy."),volumes:false),
                  let parent = choose(ui("选择服务器或云盘上的存放目录", "Choose a destination on the server or cloud drive."),volumes:true) else {return}
            let dest = parent.appendingPathComponent(src.lastPathComponent)
            let a = NSAlert()
            guard src.path != "/", !dest.path.lowercased().hasPrefix(src.path.lowercased()+"/"), !FileManager.default.fileExists(atPath:dest.path) else {
                a.messageText = ui("目标已存在或位于原项目内，请选择其他目录。", "The destination already exists or is inside the source project. Choose a different folder.")
                a.runModal()
                return
            }
            a.messageText = ui("复制整个项目并打开副本？", "Copy the entire project and open the copy?")
            a.informativeText = "\(src.path)\n→ \(dest.path)\n" + ui("包括隐藏文件。原目录保留，之后两份独立编辑。","Includes hidden files. The original will stay in place. The two copies can be edited independently.")
            a.addButton(withTitle:ui("复制并打开", "Copy and Open"))
            a.addButton(withTitle:ui("取消", "Cancel"))
            guard a.runModal() == .alertFirstButtonReturn else {return}
            DispatchQueue.global(qos:.userInitiated).async {
                do {
                    try FileManager.default.copyItem(at:src,to:dest)
                    DispatchQueue.main.async { if hosts.contains(where:{$0 === host}) { host.receive(["result":["action":"workspaceLaunch","folder":dest.path]]) } }
                } catch {
                    DispatchQueue.main.async { NSAlert(error:error).runModal() }
                }
            }
        case 7: web.evaluateJavaScript("window.dispatchEvent(new Event('frock-settings'))")
        case 3: web.evaluateJavaScript("document.querySelector('.mac-sidebar')?.click()")
        default:
            // Dispatch each command's original meaning even after swapping keys.
            guard let id=item.identifier?.rawValue,
                  let key=["newProject":"n","openProject":"o","save":"s","saveAs":"s"][id] else {return}
            let shift=id=="saveAs"
            web.evaluateJavaScript("""
                (() => {
                    const e=new KeyboardEvent('keydown',{key:'\(key)',code:'Key\(key.uppercased())',metaKey:true,shiftKey:\(shift),bubbles:true,cancelable:true})
                    Object.defineProperty(e,'frockCommand',{value:true})
                    return document.activeElement.dispatchEvent(e)
                })()
                """)
        }
    }
    func applicationShouldTerminate(_ sender:NSApplication)->NSApplication.TerminateReply{
        for h in hosts {h.win.performClose(nil)}
        return hosts.isEmpty ? .terminateNow : .terminateCancel
    }
}
let delegate = Delegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
let bar = NSMenu()
app.mainMenu = bar
for (title,items) in [("frock",[("退出 frock","terminate:","q")]),("编辑",[("撤销","undo:","z"),("重做","redo:","Z"),("剪切","cut:","x"),("复制","copy:","c"),("粘贴","paste:","v"),("全选","selectAll:","a")]),("窗口",[("最小化","performMiniaturize:","m"),("关闭","performClose:","w")])] {
    let menu = NSMenu(title:title)
    bar.addItem(withTitle:title,action:nil,keyEquivalent:"").submenu = menu
    for (label,action,key) in items {
        let entry=menu.addItem(withTitle:label,action:Selector(action),keyEquivalent:key)
        // Keep ⌘Q free for the pointer tool even before the first web view
        // has synchronized the user's shortcut settings.
        if action=="terminate:" {entry.keyEquivalentModifierMask=[.command,.option]}
        let id = ["terminate:":"quit","performMiniaturize:":"minimize","performClose:":"closeWindow"][action] ?? String(action.dropLast())
        registerShortcut(id,entry)
        if action=="undo:" || action=="redo:" {
            entry.action = #selector(Delegate.editHistory(_:));entry.target=delegate;entry.tag = action=="redo:" ? 10 : 9
        }
        if action=="paste:" {entry.action = #selector(Delegate.pasteIntoEditor(_:));entry.target=delegate}
        if action=="selectAll:" {entry.action = #selector(Delegate.selectRegion(_:));entry.target=delegate}
    }
}
if let menu = bar.items.first?.submenu {
    let entry = menu.insertItem(withTitle:"设置…",action:#selector(Delegate.command(_:)),keyEquivalent:"",at:0)
    registerShortcut("settings",entry)
    entry.tag=7
    entry.target=delegate
    menu.insertItem(.separator(),at:1)
}
func addMenu(_ title:String,_ index:Int,_ entries:[(String,String,String,Int,NSEvent.ModifierFlags)]) {
    let menu = NSMenu(title:title)
    bar.insertItem(withTitle:title,action:nil,keyEquivalent:"",at:index).submenu = menu
    for (id,name,key,tag,flags) in entries {
        if name.isEmpty {menu.addItem(.separator());continue}
        let item = menu.addItem(withTitle:name,action:#selector(Delegate.command(_:)),keyEquivalent:key)
        item.target = delegate
        registerShortcut(id,item)
        item.tag = tag
        item.keyEquivalentModifierMask = flags.union(.command)
    }
}
addMenu("文件",1,[
    ("newProject","新建项目…","n",0,[]),("newWindow","新建窗口","n",1,.shift),
    ("openProject","打开项目…","o",0,[]),("connectServer","连接服务器…","",4,[]),
    ("openCloud","打开云端项目…","",5,[]),("copyCloud","复制项目到云端…","",6,[]),
    ("openMany","在多个窗口中打开…","",2,[]),("","","",0,[]),
    ("save","保存","s",0,[]),("saveAs","另存为…","s",0,.shift)
])
addMenu("显示",3,[("toggleSidebar","切换侧边栏","1",3,[])])
// Keep device commands separate from the web-invokable shortcut registry.
let phoneMenu = NSMenu(title:"手机")
bar.insertItem(withTitle:"手机",action:nil,keyEquivalent:"",at:4).submenu = phoneMenu
for (tag,title) in [(1,"打开 frock 拍照"),(2,"打开时序")] {
    if tag == 2 && CompanionBridge.plannerPackage == nil { continue }
    let item = phoneMenu.addItem(withTitle:title,action:#selector(Delegate.openOnPhone(_:)),keyEquivalent:"")
    item.target = delegate
    item.tag = tag
}
// Keep the original item instances so custom shortcut bindings remain intact.
private let languageItems = bar.items.flatMap { [$0] + ($0.submenu?.items ?? []) }
    .filter { englishTitles[$0.title] != nil }.map { ($0, $0.title) }
private func refreshMenuLanguage() {
    for (item, original) in languageItems {
        item.title = localizedTitle(original)
        item.submenu?.title = item.title
    }
    ShortcutKeys.refreshSettingsTitle()
}
refreshMenuLanguage()
// A local monitor runs before menu equivalents, so even ⌘Q can be recorded
// without triggering it. Native panels and other applications keep normal input.
let keyMonitor = NSEvent.addLocalMonitorForEvents(matching:[
    .keyDown,.keyUp,.flagsChanged,.leftMouseDown,.rightMouseDown,.otherMouseDown,
    .leftMouseDragged,.rightMouseDragged,.otherMouseDragged,.scrollWheel,.magnify,.rotate,.swipe
]) {event in
    guard let host=hosts.first(where:{$0.win===app.keyWindow}) else {return event}
    host.trackSettingsChord(event)
    guard event.type == .keyDown, event.window==nil || event.window===host.win else {return event}
    return host.captureKey(event) ? nil : event
}
Host().start()
app.activate(ignoringOtherApps:true)
app.run()
