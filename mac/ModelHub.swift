import Foundation
import Security

struct ModelIssue: Error {
    let message: String
    init(_ text:String) {message=text}
}

// Each service is bound to a provider family and an exact normalized base URL.
// No key is exposed to the web view when switching windows or choosing a model.
enum ModelVault {
    static let unavailable = ModelIssue("无法访问 Mac 钥匙串。请检查访问权限。")
    static func query(_ id:String) -> [String:Any] {
        [kSecClass as String:kSecClassGenericPassword,
         kSecAttrService as String:"io.moyu.frock.mac.models",
         kSecAttrAccount as String:id]
    }
    static func load(_ id:String) throws -> String {
        var q=query(id)
        q[kSecReturnData as String]=true
        var item:CFTypeRef?
        let status=SecItemCopyMatching(q as CFDictionary,&item)
        if status==errSecItemNotFound {return ""}
        guard status==errSecSuccess,let data=item as? Data, let key=String(data:data,encoding:.utf8)
        else {throw unavailable}
        return key
    }
    static func write(_ id:String, _ key:String) throws {
        let q=query(id)
        if key.isEmpty {
            let status=SecItemDelete(q as CFDictionary)
            guard status==errSecSuccess || status==errSecItemNotFound else {throw unavailable}
            return
        }
        let patch=[kSecValueData as String:Data(key.utf8)]
        var status=SecItemUpdate(q as CFDictionary,patch as CFDictionary)
        if status==errSecItemNotFound {
            status=SecItemAdd(q.merging(patch){_, b in b} as CFDictionary,nil)
        }
        guard status==errSecSuccess else {throw unavailable}
    }
}

struct ModelService {
    let provider:String
    let base:String
    var id:String { provider + " " + base }
    init(_ values:[String:Any]) throws {
        let provider=values["provider"] as? String ?? ""
        let address=(values["baseUrl"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        guard ["openai","anthropic","gemini"].contains(provider),address.utf8.count<=1800,
              !address.contains("\\"),!address.contains(where:{$0.isWhitespace}),
              var parts=URLComponents(string:address),let host=parts.host?.lowercased(),!host.isEmpty,
              parts.user==nil,parts.password==nil,parts.query==nil,parts.fragment==nil,
              (1...65535).contains(parts.port ?? 443),
              parts.scheme?.lowercased()=="https" || (parts.scheme?.lowercased()=="http" &&
                ["127.0.0.1","localhost","::1","[::1]"].contains(host))
        else {throw ModelIssue("请填 HTTPS 服务地址或本机接口，不包含凭据、查询参数或片段。")}
        parts.host=host
        parts.scheme=parts.scheme?.lowercased()
        var path=parts.percentEncodedPath
        while path.hasSuffix("/") {path.removeLast()}
        for suffix in ["/chat/completions","/messages","/models"] where path.hasSuffix(suffix) {
            path.removeLast(suffix.count)
            break
        }
        if path.isEmpty {path=provider=="gemini" ? "/v1beta" : "/v1"}
        guard let decoded=path.removingPercentEncoding,
              !decoded.split(separator:"/").contains(where:{$0=="." || $0==".."}),
              !decoded.contains("\\"), !decoded.contains("%") else {throw ModelIssue("接口路径无效。")}
        parts.percentEncodedPath=path
        guard let value=parts.url?.absoluteString else {throw ModelIssue("接口地址不完整。")}
        base=value
        self.provider=provider
    }
    static func valid(_ id:String) -> Bool {
        !id.isEmpty && id.utf8.count<=256 && id.rangeOfCharacter(from:.controlCharacters)==nil
        && !id.hasPrefix("sk-") && !id.contains(where:{$0.isWhitespace})
    }
    static func models(_ raw:Any?) -> [String] {
        var seen=Set<String>()
        return ((raw as? [String]) ?? []).prefix(2000).filter {valid($0) && seen.insert($0).inserted}
    }
    static func key(_ raw:Any?) throws -> String {
        let key=(raw as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        guard key.utf8.count<=8192,key.utf8.allSatisfy({(33...126).contains($0)}) else {throw ModelIssue("请检查密钥中的空格和换行。")}
        return key
    }
}

// Only the selected public settings are sent to the UI. Recent services keep
// their own model, catalogue and favorites. No bearer token in UserDefaults.
final class ModelHub: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    typealias Object=[String:Any]
    typealias Reply=(Object)->Void
    static let shared=ModelHub()
    private let queue=DispatchQueue(label:"frock.model.work",qos:.userInitiated)
    private var tasks=[String:(task:URLSessionDataTask,token:UUID)]()
    private var vault=UserDefaults.standard
    private let name="frock.model.profiles.v1"
    private var profiles:[Object] { vault.array(forKey:name) as? [Object] ?? [] }
    private lazy var session:URLSession = {
        let conf=URLSessionConfiguration.ephemeral
        conf.timeoutIntervalForRequest=120
        conf.timeoutIntervalForResource=180
        conf.httpShouldSetCookies=false
        conf.urlCredentialStorage=nil
        conf.urlCache=nil
        return URLSession(configuration:conf,delegate:self,delegateQueue:nil)
    }()
    func urlSession(_ session:URLSession,task:URLSessionTask,willPerformHTTPRedirection response:HTTPURLResponse,
                    newRequest request:URLRequest,completionHandler:@escaping (URLRequest?)->Void) {
        completionHandler(nil)
    }
    var current:Object {
        let all=profiles
        guard var selected=all.first else {return [:]}
        selected["services"]=all
        return selected
    }
    private func matching(_ service:ModelService)->Object? {
        profiles.first(where:{$0["provider"] as? String == service.provider && $0["baseUrl"] as? String == service.base})
    }
    func save(_ settings:Object) throws -> Object {
        let service=try ModelService(settings)
        let key=try ModelService.key(settings["apiKey"])
        let model=(settings["model"] as? String ?? "").trimmingCharacters(in:.whitespacesAndNewlines)
        guard ModelService.valid(model) else {throw ModelIssue("请填写或选择模型 ID。")}
        var speech=settings["transcribeBaseUrl"] as? String ?? ""
        if !speech.isEmpty {speech = try ModelService(["provider":"openai","baseUrl":speech]).base}
        let voice=settings["voice"] as? String ?? "auto"
        let transcription=settings["transcribeModel"] as? String ?? "whisper-1"
        guard transcription.isEmpty || ModelService.valid(transcription) else {throw ModelIssue("请检查语音模型 ID。")}
        let old=matching(service)
        var hasKey=old?["hasKey"] as? Bool ?? false
        if !key.isEmpty || settings["clearKey"] as? Bool == true {
            try ModelVault.write(service.id,key)
            hasKey = !key.isEmpty
        }
        let data:Object=["provider":service.provider,"baseUrl":service.base,"model":model,"hasKey":hasKey,
                         "models":ModelService.models(settings["models"]),"favorites":ModelService.models(settings["favorites"]),
                         "voice":["auto","speech","record"].contains(voice) ? voice : "auto",
                         "transcribeBaseUrl":speech,"transcribeModel":transcription]
        let rest=profiles.filter {($0["provider"] as? String) != service.provider || ($0["baseUrl"] as? String) != service.base}
        vault.set([data]+rest,forKey:name)
        return current
    }
    private func audio(_ raw:Object) throws -> (Data,String) {
        guard let file=raw["file"] as? Object,let b64=file["base64"] as? String,
              let bytes=Data(base64Encoded:b64),bytes.count<=12*1024*1024,
              let fields=raw["fields"] as? [String:String],let model=fields["model"],ModelService.valid(model)
        else { throw ModelIssue("录音无效或超过 12 MB。") }
        let boundary="frock-"+UUID().uuidString
        let mime=(file["type"] as? String ?? "audio/webm").split(separator:";").first.map(String.init) ?? ""
        let ext=["audio/mp4":"m4a","audio/mpeg":"mp3","audio/wav":"wav","audio/ogg":"ogg","audio/webm":"webm"][mime] ?? "webm"
        var body=Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"model\"\r\n\r\n\(model)\r\n".utf8)
        body.append(Data("--\(boundary)\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.\(ext)\"\r\nContent-Type: application/octet-stream\r\n\r\n".utf8))
        body.append(bytes)
        body.append(Data("\r\n--\(boundary)--\r\n".utf8))
        return (body,"multipart/form-data; boundary="+boundary)
    }


    private func prepare(_ action:String,_ data:Object) throws -> (URLRequest,String,String) {
        let listing=action=="aiModels",test=action=="aiTest"
        let settings=(listing || test) ? (data["settings"] as? Object ?? [:]) : current
        guard !settings.isEmpty else {throw ModelIssue("请先到设置中配置 AI 模型。")}
        var service=try ModelService(settings)
        let model=settings["model"] as? String ?? ""
        guard listing || ModelService.valid(model) else {throw ModelIssue("请先选择模型。")}
        let audioData=(data["body"] as? Object)?["multipart"] as? Object
        var contentType="application/json",body:Data?
        let path:String
        if listing {
            path="/models"
        } else if let audioData,!test {
            let address=settings["transcribeBaseUrl"] as? String ?? ""
            if !address.isEmpty { service=try ModelService(["baseUrl":address,"provider":"openai"]) }
            path="/audio/transcriptions"
            (body,contentType)=try audio(audioData)
        } else {
            if service.provider=="gemini" {
                let valid=CharacterSet.alphanumerics.union(CharacterSet(charactersIn:"-_.:"))
                guard let escaped=model.addingPercentEncoding(withAllowedCharacters:valid),model != "..",model != "."
                else {throw ModelIssue("模型 ID 无效。")}
                path="/models/"+escaped+":generateContent"
            } else {path=service.provider=="anthropic" ? "/messages" : "/chat/completions"}
            if test {
                var sample:Object=["model":model,"messages":[["role":"user","content":"Reply OK"]],"max_tokens":16]
                if service.provider=="gemini" {sample=["contents":[["role":"user","parts":[["text":"Reply OK"]]]]]}
                body=try JSONSerialization.data(withJSONObject:sample)
            } else {
                guard let raw=data["body"] as? String,raw.utf8.count<=36*1024*1024,
                      let json=try JSONSerialization.jsonObject(with:Data(raw.utf8)) as? Object,
                      service.provider=="gemini" || (json["model"] as? String == model)
                else {throw ModelIssue("模型已切换，请检查后重新发送。")}
                body=Data(raw.utf8)
            }
        }
        let target=service.base+path
        guard let url=URL(string:target),listing || test || (data["url"] as? String)==target else {
            throw ModelIssue("当前模型或服务地址已更换。请核对设置后重新发送。")
        }
        let typed=try ModelService.key(settings["apiKey"])
        let stored=matching(service)?["hasKey"] as? Bool == true
        let key = typed.isEmpty && stored && settings["clearKey"] as? Bool != true ? try ModelVault.load(service.id) : typed
        if stored && key.isEmpty && settings["clearKey"] as? Bool != true {throw ModelIssue("钥匙串中没有对应密钥，请重新保存。")}
        var request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:listing || test ? 30 : 160)
        request.httpMethod=listing ? "GET" : "POST"
        request.httpBody=body
        request.setValue(contentType,forHTTPHeaderField:"Content-Type")
        request.setValue("application/json",forHTTPHeaderField:"Accept")
        if service.provider=="anthropic" { request.setValue("2023-06-01",forHTTPHeaderField:"anthropic-version") }
        if !key.isEmpty {
            switch service.provider {
            case "anthropic":request.setValue(key,forHTTPHeaderField:"x-api-key")
            case "gemini":request.setValue(key,forHTTPHeaderField:"x-goog-api-key")
            default:request.setValue("Bearer "+key,forHTTPHeaderField:"Authorization")
            }
        }
        return (request,key,service.provider)
    }

    // Inspect decoded JSON too. A service can return a token with escaped characters.
    private static func echoes(_ key:String, in value:Any)->Bool {
        if let text=value as? String {return text.contains(key)}
        if let list=value as? [Any] {return list.contains { echoes(key,in:$0) }}
        if let map=value as? Object {return map.contains { $0.key.contains(key) || echoes(key,in:$0.value) }}
        return false
    }
    private static func hasText(_ value:Any?) -> Bool {
        if let string=value as? String {return !string.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty}
        if let list=value as? [Object] {return list.contains { hasText($0["text"]) }}
        return false
    }
    func handle(_ data:Object,owner:String,reply:@escaping Reply) {
        guard let id=data["requestId"] as? String,!id.isEmpty,id.utf8.count<=150,
              let action=data["action"] as? String else {return}
        let handle=owner+":"+id
        let send:Reply={ item in
            var result=item
            result["action"]=action
            result["requestId"]=id
            let value=result
            DispatchQueue.main.async {reply(value)}
        }
        queue.async { [self] in
            if action=="aiCancel" { tasks.removeValue(forKey:handle)?.task.cancel();return }
            do {
                if action=="aiSettings" {
                    send(["settings":try save(data["settings"] as? Object ?? [:])])
                    return
                }
                guard ["aiFetch","aiTest","aiModels"].contains(action),tasks.count<8,tasks[handle]==nil
                else {throw ModelIssue("请等待当前请求结束后重试。")}
                let (request,key,provider)=try prepare(action,data)
                let token=UUID()
                let job=session.dataTask(with:request) { [weak self] bytes,response,error in
                    guard let self else {return}
                    self.queue.async {
                        guard self.tasks[handle]?.token == token else {return}
                        self.tasks.removeValue(forKey:handle)
                        guard error==nil, let status=(response as? HTTPURLResponse)?.statusCode else {
                            send(["error":(error as? URLError)?.code == .timedOut ? "接口响应超时，请重试。" : "无法连接服务，请检查网络和接口地址。"]);return
                        }
                        guard (200..<300).contains(status) else {
                            let why:String
                            switch status {
                            case 300..<400: why="为保护密钥，已阻止跳转。请使用最终接口地址。"
                            case 401,403: why="请检查密钥和模型使用权限。"
                            case 404,405: why=action=="aiModels" ? "服务不支持读取列表，可手填模型 ID。" : "请检查模型 ID 和接口地址。"
                            case 429: why="调用受限，请检查额度或稍后重试。"
                            default:why="服务暂时无法完成请求。"
                            }
                            send(["error":"HTTP \(status) · "+why]);return
                        }
                        guard let bytes,bytes.count<=8*1024*1024,let text=String(data:bytes,encoding:.utf8),
                              key.isEmpty || !text.contains(key),
                              let json=try? JSONSerialization.jsonObject(with:bytes) as? Object,
                              key.isEmpty || !Self.echoes(key,in:json) else {
                            send(["error":"返回内容无效、过大或包含受保护的字段。"]);return
                        }
                        if action=="aiModels" {
                            let rows=(json["data"] ?? json["models"]) as? [Object] ?? []
                            let models=ModelService.models(rows.compactMap { row -> String? in
                                guard var value=(row["id"] ?? row["name"]) as? String else {return nil}
                                if provider=="gemini" && value.hasPrefix("models/") {value.removeFirst(7)}
                                return value
                            }).sorted()
                            if models.isEmpty {send(["error":"没有可用的模型列表。可手动输入模型 ID。"])}
                            else {send(["models":models])}
                        } else if action=="aiTest" {
                            let first=(json["choices"] as? [Object])?.first?["message"] as? Object
                            let candidate=(json["candidates"] as? [Object])?.first?["content"] as? Object
                            let ok=Self.hasText(first?["content"]) || Self.hasText(first?["reasoning_content"]) ||
                                Self.hasText(json["content"]) || Self.hasText(candidate?["parts"])
                            send(ok ? ["tested":true] : ["error":"服务没有返回预期的对话内容。"])
                        } else {send(["status":status,"body":text])}
                    }
                }
                tasks[handle]=(job,token)
                job.resume()
            } catch {send(["error":(error as? ModelIssue)?.message ?? "模型请求无效，请检查设置。"])}
        }
    }
    func cancelWindow(_ owner:String) {
        queue.async { [self] in
            for id in Array(tasks.keys) where id.hasPrefix(owner+":") {tasks.removeValue(forKey:id)?.task.cancel()}
        }
    }
}

