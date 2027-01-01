import Foundation

/// Only predefined launcher intents to the two installed companion apps.
/// One authorized transport must exist. Never pass a serial, address or package from WebKit.
enum CompanionBridge {
    // Optional for a custom build paired with a separately installed planner.
    // Keep the identifier out of shared settings and WebKit messages.
    static let plannerPackage: String? = nil
    enum Failure: String, Error {
        case missing = "没有找到安卓连接工具。请在本机 Android SDK 中安装 Google 平台工具。"
        case disconnected = "未发现安卓手机。请使用可传数据的 USB 线连接手机，并开启 USB 调试。"
        case pending = "请解锁手机，确认这台 Mac 的 USB 调试授权，然后重试。"
        case offline = "手机未就绪。请解锁并重新连接数据线。"
        case several = "检测到多个安卓连接。请只保留目标手机的一个连接，再重试。"
        case unavailable = "手机连接不可用，请重新检查连接。"
        case timeout = "手机响应超时，请确认授权并重试。"
        case missingApp = "手机上找不到此应用。请先在当前用户下安装对应的安卓安装包。"
        case denied = "手机未允许启动。请解锁手机，在手机上检查应用权限。"
        case unsupported = "当前手机没有可用的活动统计。可继续使用相机检测。"
    }
    struct Launch {
        let name: String
        let activity: String
        let action: String
        init?(_ target: String) {
            switch target {
            case "tick": name = "时序"
            case "plan": name = "时序 · 今日计划"
            case "focus": name = "时序 · 番茄专注"
            case "capture": name = "frock 拍照"
            default: return nil
            }
            if target == "capture" {
                activity = "io.moyu.frock.capture/.MainActivity"
            } else {
                guard let package = CompanionBridge.plannerPackage else { return nil }
                activity = package + "/.MainActivity"
            }
            action = target == "plan" ? "open.plan" : target == "focus" ? "open.timer" : "android.intent.action.MAIN"
        }
        func arguments(_ device: Int) -> [String] {
            let standard = action == "android.intent.action.MAIN"
            return ["-t", String(device), "shell","am","start","-W","--user","current","-a",action]
                + (standard ? ["-c","android.intent.category.LAUNCHER"] : [])
                + ["-f", standard ? "0x10200000" : "0x10000000","-n",activity]
        }
    }
    static func parseDevices(_ text: String) throws -> Int {
        let rows = text.split(whereSeparator:\.isNewline).map { $0.split(whereSeparator:\.isWhitespace) }
            .filter { $0.count > 1 && !$0[0].hasPrefix("*") && $0[0] != "List" }
        guard !rows.isEmpty else { throw Failure.disconnected }
        guard rows.count == 1 else { throw Failure.several }
        let row = rows[0]
        if row[1] == "unauthorized" || row[1] == "authorizing" { throw Failure.pending }
        guard row[1] == "device", let raw = row.first(where:{$0.hasPrefix("transport_id:")}),
              let id = Int(raw.dropFirst("transport_id:".count)), id > 0 else { throw Failure.offline }
        return id
    }
    static func validateStart(_ code: Int32, _ text: String) throws {
        let output = text.lowercased()
        if output.contains("error type 3") || output.contains("does not exist") ||
            output.contains("unable to resolve") || output.contains("not installed") { throw Failure.missingApp }
        if output.contains("unauthorized") { throw Failure.pending }
        if output.contains("permission denial") || output.contains("securityexception") { throw Failure.denied }
        if output.contains("device offline") { throw Failure.offline }
        if output.contains("timeout") || output.contains("timed out") { throw Failure.timeout }
        guard code == 0, !output.contains("error:"), !output.contains("exception"),
              output.split(whereSeparator:\.isNewline).contains(where:{$0.trimmingCharacters(in:.whitespaces) == "status: ok"})
            else { throw Failure.unavailable }
    }

    /// Executed only off the main thread. Limit lifetime and never log the device list.
    static func run(_ arguments: [String], seconds: Double = 6) throws -> (Int32, String) {
        let executable = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Library/Android/sdk/platform-tools/adb")
        guard FileManager.default.isExecutableFile(atPath:executable.path) else { throw Failure.missing }
        let process = Process(), output = Pipe()
        process.executableURL = executable
        process.arguments = arguments
        // Ignore inherited server/serial overrides. Use only the local SDK and server.
        process.environment = ["HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin:/usr/sbin:/sbin",
                               "TMPDIR":NSTemporaryDirectory(),"LANG":"en_US.UTF-8"]
        process.standardOutput = output
        process.standardError = output
        process.standardInput = FileHandle.nullDevice
        let ended = DispatchSemaphore(value:0)
        process.terminationHandler = { _ in ended.signal() }
        do { try process.run() } catch { throw Failure.unavailable }
        defer { try? output.fileHandleForReading.close() }
        if ended.wait(timeout:.now()+seconds) == .timedOut {
            if process.isRunning { process.terminate() }
            throw Failure.timeout
        }
        let bytes = output.fileHandleForReading.readDataToEndOfFile()
        return (process.terminationStatus,String(decoding:bytes.prefix(16384),as:UTF8.self))
    }
    static func connected() throws -> Int {
        let (code,text) = try run(["devices","-l"])
        guard code == 0 else { throw Failure.unavailable }
        return try parseDevices(text)
    }
    static func perform(_ target: String) throws -> String {
        guard target == "check" || Launch(target) != nil else { throw Failure.unavailable }
        let device = try connected()
        guard let intent = Launch(target) else { return "已连接一部授权的安卓手机。请保持手机解锁。" }
        let (code,result) = try run(intent.arguments(device),seconds:12)
        try validateStart(code,result)
        return "已请求打开「\(intent.name)」。若手机处于锁屏，请先解锁。"
    }
}

@MainActor
final class AndroidLink {
    private var busy = false
    func open(_ target: String, completion: @escaping (Bool,String) -> Void) {
        guard !busy else { completion(false,"正在连接手机，请稍候。"); return }
        busy = true
        DispatchQueue.global(qos:.userInitiated).async {
            let result: (Bool,String)
            do { result = (true,try CompanionBridge.perform(target)) }
            catch let issue as CompanionBridge.Failure { result = (false,issue.rawValue) }
            catch { result = (false,CompanionBridge.Failure.unavailable.rawValue) }
            DispatchQueue.main.async { [weak self] in
                self?.busy = false
                completion(result.0,result.1)
            }
        }
    }
}
