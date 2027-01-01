import Cocoa
import ImageIO
import UniformTypeIdentifiers

// Called only by an explicit Paste action at a Markdown insertion point.
// Keep the clipboard separate from the web message and file service APIs.
enum PasteImages {
    enum Failure: String, Error { case tooLarge, invalid, unreadable }

    private static let mb = 1024 * 1024
    private static let native = [
        UTType.png.identifier:"png", UTType.jpeg.identifier:"jpeg",
        UTType.gif.identifier:"gif", UTType.webP.identifier:"webp",
        UTType.bmp.identifier:"bmp", "public.avif":"avif"
    ]
    private static let convert = [UTType.tiff.identifier, UTType.heic.identifier, UTType.heif.identifier]
    private static let types = ([
        UTType.gif.identifier, UTType.png.identifier, UTType.jpeg.identifier,
        UTType.webP.identifier, "public.avif", UTType.bmp.identifier
    ] + convert).map { NSPasteboard.PasteboardType($0) }
    private static let extensions: Set<String> = ["png","jpg","jpeg","gif","webp","avif","bmp","tiff","tif","heic","heif"]

    static func hasCandidate(_ board:NSPasteboard) -> Bool {
        board.availableType(from:types + [.fileURL]) != nil
    }

    private enum Source {
        case file(URL)
        case bitmap(NSPasteboardItem, NSPasteboard.PasteboardType)
    }

    // Don't replace a text selection from a rich text editor with its preview.
    // A file reference must be a real file-url flavor, never a path in text.
    private static func source(_ item: NSPasteboardItem) -> Source? {
        if item.types.contains(.fileURL) {
            guard let value = item.string(forType: .fileURL), let url = URL(string:value),
                  url.isFileURL, extensions.contains(url.pathExtension.lowercased()) else { return nil }
            return .file(url)
        }
        guard let type = item.availableType(from:types) else { return nil }
        let text = item.string(forType:.string)?
            .replacingOccurrences(of:"\u{fffc}", with:"").trimmingCharacters(in:.whitespacesAndNewlines)
        if let text, !text.isEmpty, text != item.string(forType:.URL) { return nil }
        if let html = item.string(forType:.html) {
            guard html.utf8.count < 512 * 1024 else { return nil }
            let words = html.replacingOccurrences(of:"<[^<>]*>", with:"", options:.regularExpression)
                .replacingOccurrences(of:"&nbsp;", with:"").trimmingCharacters(in:.whitespacesAndNewlines)
            if !words.isEmpty { return nil }
        }
        return .bitmap(item,type)
    }

    // Open a local regular file once, with no symbolic links, then read
    // through that descriptor. Never resolve aliases or follow URLs in HTML.
    private static func fileData(_ url:URL) throws -> Data {
        guard ["","localhost"].contains(url.host?.lowercased() ?? ""),
              url.user == nil, url.password == nil, url.port == nil,
              url.query == nil, url.fragment == nil else { throw Failure.invalid }
        var path = url.path
        guard path.hasPrefix("/"), !path.hasPrefix("//"), !path.contains("\0"),
              !path.split(separator:"/").contains("..") else { throw Failure.invalid }
        if path.hasPrefix("/tmp/") || path.hasPrefix("/var/") { path = "/private"+path }
        let fd = open(path, O_RDONLY | O_NOFOLLOW_ANY | O_CLOEXEC | O_NONBLOCK)
        guard fd >= 0 else { throw errno == ELOOP ? Failure.invalid : Failure.unreadable }
        let file = FileHandle(fileDescriptor:fd, closeOnDealloc:true)
        defer { try? file.close() }
        var info = stat(), volume = statfs()
        guard fstat(fd,&info) == 0, (info.st_mode & S_IFMT) == S_IFREG,
              fstatfs(fd,&volume) == 0, volume.f_flags & UInt32(MNT_LOCAL) != 0 else { throw Failure.invalid }
        guard info.st_size <= 128 * mb else { throw Failure.tooLarge }
        guard info.st_size > 0, let bytes = try? file.read(upToCount:Int(info.st_size)),
              bytes.count == info.st_size else { throw Failure.unreadable }
        return bytes
    }

    private static func png(_ image:CGImageSource, _ length:Int) throws -> Data {
        let options: [CFString:Any] = [kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true, kCGImageSourceThumbnailMaxPixelSize:length]
        let bytes = NSMutableData()
        guard let bitmap = CGImageSourceCreateThumbnailAtIndex(image,0,options as CFDictionary),
              let dest = CGImageDestinationCreateWithData(bytes,UTType.png.identifier as CFString,1,nil)
        else { throw Failure.invalid }
        CGImageDestinationAddImage(dest,bitmap,nil)
        guard CGImageDestinationFinalize(dest) else { throw Failure.invalid }
        return bytes as Data
    }

    static func read(_ board:NSPasteboard) throws -> [[String:String]] {
        let version = board.changeCount
        guard let items = board.pasteboardItems, !items.isEmpty else { return [] }
        let sources = items.compactMap(source)
        guard sources.count == items.count else { return [] }
        guard sources.count <= 16 else { throw Failure.tooLarge }
        var byteBudget = 48 * mb, pixelBudget = 100_000_000
        let result = try sources.map { source in
            try autoreleasepool { () throws -> [String:String] in
                let raw:Data, name:String
                switch source {
                case let .file(url):
                    raw = try fileData(url)
                    name = url.deletingPathExtension().lastPathComponent
                case let .bitmap(item,type):
                    guard let data = item.data(forType:type) else { throw Failure.unreadable }
                    raw = data
                    name = "image"
                }
                // Retina TIFF pasteboards often contain an uncompressed frame.
                // Apply the project's 20 MB limit to the converted PNG as well.
                guard raw.count <= 128 * mb else { throw Failure.tooLarge }
                guard let image = CGImageSourceCreateWithData(raw as CFData,nil),
                      let format = CGImageSourceGetType(image) as String?,
                      native[format] != nil || convert.contains(format),
                      CGImageSourceGetStatus(image) == .statusComplete,
                      let props = CGImageSourceCopyPropertiesAtIndex(image,0,nil) as? [String:Any],
                      let width = props[kCGImagePropertyPixelWidth as String] as? Int,
                      let height = props[kCGImagePropertyPixelHeight as String] as? Int,
                      width > 0, height > 0 else { throw Failure.invalid }
                guard width <= 16384, height <= 16384, width * height <= 50_000_000 else { throw Failure.tooLarge }
                pixelBudget -= width * height
                guard pixelBudget >= 0 else { throw Failure.tooLarge }
                let mime = native[format] ?? "png"
                let data = try native[format] == nil ? png(image,max(width,height)) : raw
                byteBudget -= data.count
                guard data.count <= 20 * mb, byteBudget >= 0 else { throw Failure.tooLarge }
                return ["name":name+"."+(mime == "jpeg" ? "jpg" : mime),
                        "data":"data:image/"+mime+";base64,"+data.base64EncodedString()]
            }
        }
        guard version == board.changeCount else { throw Failure.unreadable }
        return result
    }
}
