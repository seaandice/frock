// swiftc mac/PasteImages.swift tests/mac-paste-images.swift -o /tmp/frock-test-paste
// This test never opens the user's general pasteboard.
import Cocoa
import ImageIO
import UniformTypeIdentifiers

@main
struct PasteImageChecks {
    static func sample(_ type:UTType, width:Int = 64, height:Int = 32) throws -> Data {
        let data = NSMutableData()
        let ctx = CGContext(data:nil,width:width,height:height,bitsPerComponent:8,bytesPerRow:0,
                            space:CGColorSpaceCreateDeviceRGB(),bitmapInfo:CGImageAlphaInfo.noneSkipLast.rawValue)!
        ctx.setFillColor(red:0.1,green:0.2,blue:0.9,alpha:1)
        ctx.fill(CGRect(x:0,y:0,width:width,height:height))
        guard let dest = CGImageDestinationCreateWithData(data,type.identifier as CFString,1,nil)
        else { throw PasteImages.Failure.invalid }
        CGImageDestinationAddImage(dest,ctx.makeImage()!,nil)
        guard CGImageDestinationFinalize(dest) else { throw PasteImages.Failure.invalid }
        return data as Data
    }

    static func main() throws {
        let board = NSPasteboard.withUniqueName()
        defer { board.releaseGlobally() }
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false)
        defer { try? FileManager.default.removeItem(at:folder) }
        func item(_ data:Data, _ type:NSPasteboard.PasteboardType) -> NSPasteboardItem {
            let result = NSPasteboardItem()
            precondition(result.setData(data,forType:type))
            return result
        }
        func string(_ value:String, _ type:NSPasteboard.PasteboardType = .string) -> NSPasteboardItem {
            let result = NSPasteboardItem()
            precondition(result.setString(value,forType:type))
            return result
        }
        func paste(_ items:[NSPasteboardItem]) throws -> [[String:String]] {
            board.clearContents()
            precondition(board.writeObjects(items))
            return try PasteImages.read(board)
        }
        func reject(_ items:[NSPasteboardItem], _ expected:PasteImages.Failure) throws {
            do {
                _ = try paste(items)
                fatalError("Expected a paste error")
            } catch let error as PasteImages.Failure {
                precondition(error == expected)
            }
        }
        let png = try sample(.png), tiff = try sample(.tiff), jpeg = try sample(.jpeg)
        let screenshot = item(png,.png)
        screenshot.setData(tiff,forType:.tiff)
        screenshot.setData(Data(),forType:.rtfd)
        let shot = try paste([screenshot])
        precondition(PasteImages.hasCandidate(board))
        precondition(shot == [["name":"image.png","data":"data:image/png;base64,"+png.base64EncodedString()]])
        let converted = try paste([item(tiff,.tiff)])
        precondition(converted.count == 1 && converted[0]["data"]!.hasPrefix("data:image/png;base64,"))
        let decoded = Data(base64Encoded:String(converted[0]["data"]!.split(separator:",").last!))!
        let source = CGImageSourceCreateWithData(decoded as CFData,nil)!
        let image = CGImageSourceCreateImageAtIndex(source,0,nil)!
        precondition(image.width == 64 && image.height == 32)

        if let heic = try? sample(.heic) {
            let converted = try paste([item(heic,NSPasteboard.PasteboardType(UTType.heic.identifier))])
            precondition(converted[0]["data"]!.hasPrefix("data:image/png;base64,"))
            print("PASS HEIC to PNG")
        }
        let photo = folder.appendingPathComponent("测试 图片.jpg")
        let other = folder.appendingPathComponent("测试截图.png")
        try jpeg.write(to:photo)
        try png.write(to:other)
        let files = try paste([string(photo.absoluteString,.fileURL),string(other.absoluteString,.fileURL)])
        precondition(files.map{$0["name"]!} == ["测试 图片.jpg","测试截图.png"])
        precondition(files[0]["data"] == "data:image/jpeg;base64,"+jpeg.base64EncodedString())
        let text = try paste([string(photo.absoluteString)])
        precondition(!PasteImages.hasCandidate(board))
        let mixed = item(png,.png)
        mixed.setString("文字",forType:.string)
        let rich = try paste([mixed])
        let html = item(png,.png)
        html.setString("<p>text<img src='https://example.invalid'></p>",forType:.html)
        let formatted = try paste([html])
        let nonImage = try paste([string("https://example.invalid/a.png"),item(png,.png)])
        let external = try paste([string("https://example.invalid/a.png",.fileURL)])
        precondition([text,rich,formatted,nonImage,external].allSatisfy{$0.isEmpty})
        let browser = item(png,.png)
        browser.setString("<meta charset='utf-8'><img src='https://example.invalid/image.png'>",forType:.html)
        browser.setString("https://example.invalid/image.png",forType:.string)
        browser.setString("https://example.invalid/image.png",forType:.URL)
        let imageOnly = try paste([browser])
        precondition(imageOnly == shot)
        let link = folder.appendingPathComponent("link.png")
        try FileManager.default.createSymbolicLink(at:link,withDestinationURL:other)
        try reject([string(link.absoluteString,.fileURL)], .invalid)
        try reject([string("file://example.invalid/test.png",.fileURL)], .invalid)
        try reject([item(Data("<svg/>".utf8),.png)], .invalid)
        try reject([item(png + Data(count:20 * 1024 * 1024),.png)], .tooLarge)
        try reject([item(try sample(.png,width:17000,height:2),.png)], .tooLarge)
        try reject((0..<17).map{_ in item(png,.png)}, .tooLarge)
        print("PASS isolated pasteboard: screenshot, TIFF, Finder files, text and rich fallback, links, remote URLs, invalid bytes, size and count")
    }
}
