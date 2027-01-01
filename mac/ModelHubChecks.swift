// From mac/: swift -module-cache-path /tmp/frock-swift-cache ModelHubChecks.swift
// Only an isolated copy of ModelHub is executed. Fail closed if its dependencies change.
import Foundation
#if !HUB_FIXTURE
func runChecks() throws -> Int32 {
    let this = URL(fileURLWithPath:#filePath)
    let original = this.deletingLastPathComponent().appendingPathComponent("ModelHub.swift")
    var source = try String(contentsOf:original,encoding:.utf8)
    let vault = source.range(of:"enum ModelVault {")!
    let service = source.range(of:"struct ModelService {")!
    source.removeSubrange(vault.lowerBound..<service.lowerBound)
    source = source.replacingOccurrences(of:"UserDefaults.standard",with:"MockPreferences()")
    source = source.replacingOccurrences(of:"let conf=URLSessionConfiguration.ephemeral",
                                         with:"let conf=URLSessionConfiguration.ephemeral\n        conf.protocolClasses=[OfflineHTTP.self]")
    precondition(!source.contains("SecItem") && !source.contains("UserDefaults.standard") &&
                 source.contains("MockPreferences()") && source.contains("conf.protocolClasses=[OfflineHTTP.self]"))
    let tmp = FileManager.default.temporaryDirectory.appendingPathComponent("frock-check-\(UUID().uuidString).swift")
    defer { try? FileManager.default.removeItem(at:tmp) }
    source += "\n" + (try String(contentsOf:this,encoding:.utf8))
    try source.write(to:tmp,atomically:true,encoding:.utf8)
    let tool = Process()
    tool.executableURL = URL(fileURLWithPath:"/usr/bin/swift")
    tool.arguments = ["-module-cache-path","/tmp/frock-swift-cache","-D","HUB_FIXTURE",tmp.path]
    try tool.run()
    tool.waitUntilExit()
    return tool.terminationStatus
}
exit(try runChecks())
#else
typealias Fields = [String:Any]
final class MockPreferences {
    var values=[String:Any]()
    func array(forKey key:String) -> [Any]? { values[key] as? [Any] }
    func set(_ value:Any, forKey key:String) { values[key]=value }
}
enum ModelVault {
    static var values = [String:String]()
    static var writes=0
    static func load(_ id:String) throws -> String { values[id] ?? "" }
    static func write(_ id:String,_ key:String) throws {
        writes+=1
        values[id] = key.isEmpty ? nil : key
    }
}

final class OfflineHTTP: URLProtocol {
    static var status=200, payload="", requests=[URLRequest](), bodies=[Data](), stopped=0
    override class func canInit(with request:URLRequest)->Bool { true }
    override class func canonicalRequest(for request:URLRequest)->URLRequest { request }
    override func stopLoading() { DispatchQueue.main.async { Self.stopped+=1 } }
    override func startLoading() {
        var body=request.httpBody ?? Data()
        if let stream=request.httpBodyStream {
            stream.open()
            defer {stream.close()}
            var bytes=[UInt8](repeating:0,count:4096)
            while true {
                let n=stream.read(&bytes,maxLength:bytes.count)
                if n==0 {break}
                precondition(n>0)
                body.append(contentsOf:bytes.prefix(n))
            }
        }
        let input=body
        DispatchQueue.main.async { [self] in
            Self.requests.append(request)
            Self.bodies.append(input)
            if Self.status==0 {return}
            let response=HTTPURLResponse(url:request.url!,statusCode:Self.status,httpVersion:nil,headerFields:nil)!
            client!.urlProtocol(self,didReceive:response,cacheStoragePolicy:.notAllowed)
            client!.urlProtocol(self,didLoad:Data(Self.payload.utf8))
            client!.urlProtocolDidFinishLoading(self)
        }
    }
}

func verifyHub() {
    let hub=ModelHub()
    let base="https://mock.invalid/v1", key="fixture-secret-1", alt="fixture-secret-2"
    var issues=[String](), total=0
    func check(_ good:Bool,_ note:String) {
        total+=1
        if !good {issues.append(note); print("FAIL",note)}
    }
    func until(_ ready:()->Bool) {
        let end=Date(timeIntervalSinceNow:3)
        while !ready() && Date()<end { RunLoop.main.run(until:Date(timeIntervalSinceNow:0.003)) }
        precondition(ready(),"Timeout waiting for mock")
    }
    var settings:Fields=["baseUrl":" https://MOCK.invalid/v1/chat/completions/ ","provider":"openai","model":"first",
                         "apiKey":key,"models":["first","next","first","bad id"],"favorites":["first","first"]]
    @discardableResult
    func call(_ action:String,_ fields:Fields=[:],_ ok:Bool=true,_ label:String="") -> Fields {
        let id=UUID().uuidString
        var data=fields, result:Fields?
        data["requestId"]=id
        data["action"]=action
        hub.handle(data,owner:"left"){result=$0}
        until {result != nil}
        let value=result!
        check(value["requestId"] as? String == id && value["action"] as? String == action,"request identity")
        check((value["error"] == nil)==ok,"\(action) \(label) expected success=\(ok)")
        check(!value.description.contains(key) && !value.description.contains(alt),"\(action) \(label) exposed credentials")
        return value
    }
    func sent(_ path:String,_ auth:String?=nil,_ method:String="POST",_ header:String="Authorization") {
        let req=OfflineHTTP.requests.last!
        check(req.httpMethod==method && req.url?.absoluteString==path,"method and path \(path)")
        for name in ["Authorization","x-api-key","x-goog-api-key"] {
            check(req.value(forHTTPHeaderField:name)==(name==header ? auth:nil),"credential binding \(name) \(path)")
        }
    }
    let saved=call("aiSettings",["settings":settings])["settings"] as! Fields
    check(saved["baseUrl"] as? String==base && saved["apiKey"]==nil && saved["hasKey"] as? Bool==true,"public settings")
    check(saved["models"] as? [String]==["first","next"] && saved["favorites"] as? [String]==["first"],"catalog and favorites")
    check(ModelVault.values==["openai "+base:key],"provider + exact normalized base binding")
    settings.removeValue(forKey:"apiKey")
    var listSettings=settings
    listSettings.removeValue(forKey:"model")
    OfflineHTTP.payload = #"{"data":[{"id":"second"},{"id":"first"},{"id":"second"},{"id":"sk-hidden"},{"id":"bad id"},{"id":false}]}"#
    let list=call("aiModels",["settings":listSettings])
    check(list["models"] as? [String]==["first","second"],"model list filtering")
    sent(base+"/models","Bearer "+key,"GET")
    check(OfflineHTTP.bodies.last!.isEmpty,"GET without task data")
    for address in ["https://mock.invalid/other/v1","https://other.invalid/v1","http://localhost:11434/v1"] {
        var draft=listSettings
        draft["baseUrl"]=address
        call("aiModels",["settings":draft])
        sent(address+"/models",nil,"GET")
    }
    var other=listSettings
    other["provider"]="anthropic"
    call("aiModels",["settings":other])
    sent(base+"/models",nil,"GET")
    let count=OfflineHTTP.requests.count
    for invalid in ["http://mock.invalid","https://user@mock.invalid","https://mock.invalid?key=x",
                    "https://mock.invalid#x","https://mock.invalid/a/%2e%2e/v1","https://mock.invalid/a/%252e%252e/v1"] {
        call("aiModels",["settings":["baseUrl":invalid,"provider":"openai"]],false,"invalid URL")
    }
    check(OfflineHTTP.requests.count==count,"all invalid URLs rejected locally")
    var draft=settings
    draft["apiKey"]=alt
    OfflineHTTP.payload = #"{"choices":[{"message":{"content":"OK"}}]}"#
    let response=call("aiTest",["settings":draft,"body":"PRIVATE"])
    sent(base+"/chat/completions","Bearer "+alt)
    let sample=String(decoding:OfflineHTTP.bodies.last!,as:UTF8.self)
    check(response["tested"] as? Bool==true && response["body"]==nil && sample.contains("Reply OK") && !sample.contains("PRIVATE"),"test uses fixed sample")
    settings["model"]="next"
    call("aiSettings",["settings":settings])
    check(ModelVault.writes==1,"switching models preserves key")
    let chat:Fields=["url":base+"/chat/completions","body":#"{"model":"next","messages":[{"role":"user","content":"hello"}]}"#]
    let result=call("aiFetch",chat)
    sent(base+"/chat/completions","Bearer "+key)
    check(result["body"] as? String==OfflineHTTP.payload && String(decoding:OfflineHTTP.bodies.last!,as:UTF8.self)==chat["body"] as? String,"chat uses saved model")
    let before=OfflineHTTP.requests.count
    call("aiFetch",["url":base+"/chat/completions","body":#"{"model":"first"}"#],false,"stale model")
    call("aiFetch",["url":"https://other.invalid/v1/chat/completions","body":chat["body"]!],false,"stale URL")
    check(OfflineHTTP.requests.count==before,"stale requests never leave client")
    for status in [307,401,403,404,429,500] {
        OfflineHTTP.status=status
        OfflineHTTP.payload=key
        call("aiModels",["settings":settings],false,"HTTP \(status)")
    }
    let isolated = URLSessionConfiguration.ephemeral
    isolated.protocolClasses = [OfflineHTTP.self]
    let fakeSession = URLSession(configuration:isolated)
    let from = URL(string:base+"/models")!
    let redirect = HTTPURLResponse(url:from,statusCode:307,httpVersion:nil,headerFields:["Location":"https://other.invalid"])!
    var rejected=false
    hub.urlSession(fakeSession,task:fakeSession.dataTask(with:from),willPerformHTTPRedirection:redirect,
                   newRequest:URLRequest(url:URL(string:"https://other.invalid")!)) { rejected=($0 == nil) }
    check(rejected,"redirect delegate refuses credential forwarding")
    fakeSession.invalidateAndCancel()
    OfflineHTTP.status=200
    for raw in [#"{"data":[]}"#,"bad-json",#"{"data":[{"id":"fixture-secret-1"}]}"#,
                #"{"data":[{"id":"\u0066ixture-secret-1"}]}"#] {
        OfflineHTTP.payload=raw
        call("aiModels",["settings":settings],false,"malformed or echoed key")
    }
    OfflineHTTP.payload = #"{"choices":[{"message":{"content":"\u0066ixture-secret-1"}}]}"#
    call("aiFetch",chat,false,"escaped key echo")
    OfflineHTTP.payload = #"{"choices":[{"message":{"content":null}}]}"#
    call("aiTest",["settings":settings],false,"null response")
    OfflineHTTP.payload = #"{"choices":[{"message":{"content":"  "}}]}"#
    call("aiTest",["settings":settings],false,"empty response")
    // Independent windows may have the same request ID. Both forms of cancellation are silent.
    OfflineHTTP.status=0
    let pending=OfflineHTTP.requests.count, stops=OfflineHTTP.stopped
    var replies=0
    for owner in ["left","right"] {
        hub.handle(["action":"aiModels","requestId":"held","settings":settings],owner:owner){_ in replies+=1}
    }
    until { OfflineHTTP.requests.count==pending+2 }
    hub.handle(["action":"aiCancel","requestId":"held"],owner:"left"){_ in replies+=1}
    until { OfflineHTTP.stopped>=stops+1 }
    check(OfflineHTTP.stopped==stops+1,"cancellation isolated by window")
    hub.cancelWindow("right")
    until { OfflineHTTP.stopped>=stops+2 }
    // Reuse an ID immediately after cancellation. Late completions must not consume the new task.
    let restart:Fields=["action":"aiModels","requestId":"restart","settings":settings]
    hub.handle(restart,owner:"left"){_ in replies+=1}
    until {OfflineHTTP.requests.count==pending+3}
    OfflineHTTP.status=200
    OfflineHTTP.payload = #"{"data":[{"id":"resumed"}]}"#
    var fresh:Fields?
    hub.handle(["action":"aiCancel","requestId":"restart"],owner:"left"){_ in replies+=1}
    hub.handle(restart,owner:"left"){fresh=$0}
    until { fresh != nil || replies>0 }
    check(fresh?["models"] as? [String]==["resumed"],"cancel and immediately restart with same ID")
    OfflineHTTP.payload = #"{"models":[{"name":"models/gem-one"},{"name":"models/gem-two"}]}"#
    let gem:Fields=["provider":"gemini","baseUrl":"https://mock.invalid","model":"gem-one","apiKey":alt]
    check(call("aiModels",["settings":gem])["models"] as? [String]==["gem-one","gem-two"],"Gemini model names")
    sent("https://mock.invalid/v1beta/models",alt,"GET","x-goog-api-key")
    OfflineHTTP.payload = #"{"candidates":[{"content":{"parts":[{"text":"OK"}]}}]}"#
    call("aiTest",["settings":gem])
    sent("https://mock.invalid/v1beta/models/gem-one:generateContent",alt,"POST","x-goog-api-key")
    let claude:Fields=["provider":"anthropic","baseUrl":base,"model":"claude-test","apiKey":alt]
    OfflineHTTP.payload = #"{"content":[{"type":"text","text":"OK"}]}"#
    call("aiTest",["settings":claude])
    sent(base+"/messages",alt,"POST","x-api-key")
    check(replies==0,"cancelled responses suppressed")
    call("aiSettings",["settings":claude])
    let profiles=hub.current["services"] as? [Fields]
    check(profiles?.count==2 && profiles?.first?["provider"] as? String=="anthropic","two isolated profiles on same endpoint")
    var selected=claude
    selected.removeValue(forKey:"apiKey")
    call("aiTest",["settings":selected])
    sent(base+"/messages",alt,"POST","x-api-key")
    call("aiTest",["settings":settings])
    sent(base+"/chat/completions","Bearer "+key)
    selected["clearKey"]=true
    call("aiSettings",["settings":selected])
    check(ModelVault.values==["openai "+base:key],"clearing one service preserves others")
    settings["clearKey"]=true
    call("aiSettings",["settings":settings])
    check(ModelVault.values.isEmpty && hub.current["hasKey"] as? Bool==false,"explicit key removal")
    print("ModelHub: \(total-issues.count)/\(total) offline checks passed")
    if !issues.isEmpty {exit(1)}
}
verifyHub()
#endif
