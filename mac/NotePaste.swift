import Cocoa
import WebKit

// Only a native Paste action can start a transfer. The renderer can claim a
// destination, but cannot request an arbitrary pasteboard read or file path.
enum NotePaste {
    @MainActor static func route(_ board: NSPasteboard, in web: WKWebView,
                                active: @escaping () -> Bool, fallback: @escaping () -> Void) -> Bool {
        guard active(), web.url?.absoluteString == "frock://local/index.html",
              PasteImages.hasCandidate(board) else { return false }
        let revision = board.changeCount
        let token = UUID().uuidString
        web.callAsyncJavaScript("return window.frockBeginPaste?.(token) === true",
            arguments: ["token":token], in: nil, in: .page) { [weak web] result in
            guard let web, active(), web.url?.absoluteString == "frock://local/index.html" else { return }
            guard case .success(let value) = result, value as? Bool == true else {
                if board.changeCount == revision { fallback() }
                return
            }
            var payload: [String:Any] = [:]
            do {
                guard board.changeCount == revision else { throw PasteImages.Failure.unreadable }
                let images = try PasteImages.read(board)
                if images.isEmpty {
                    // Preserve ordinary rich text pasted from another application.
                    web.evaluateJavaScript("window.frockCancelPaste?.('\(token)')")
                    if board.changeCount == revision { fallback() }
                    return
                }
                payload["images"] = images
            } catch {
                payload["error"] = (error as? PasteImages.Failure)?.rawValue ?? "unreadable"
            }
            guard active() else { return }
            web.callAsyncJavaScript("window.frockFinishPaste?.(token, payload)",
                arguments: ["token":token, "payload":payload], in: nil, in: .page) { [weak web] result in
                if case .failure = result {
                    web?.evaluateJavaScript("window.frockFinishPaste?.('\(token)', {error:'unreadable'})")
                }
            }
        }
        return true
    }
}
