import Cocoa
import PDFKit
guard CommandLine.arguments.count == 3,
      let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])),
      !doc.isLocked, doc.pageCount > 0 else { exit(1) }
let number = min(doc.pageCount, max(1, Int(CommandLine.arguments[2]) ?? 1))
guard let page = doc.page(at:number-1) else {exit(1)}
let image = page.thumbnail(of:NSSize(width:2000,height:2000),for:.cropBox)
guard let raw = image.tiffRepresentation, let jpeg = NSBitmapImageRep(data:raw)?.representation(using:.jpeg,properties:[.compressionFactor:0.91]) else {exit(1)}
print("\(number) \(doc.pageCount)")
print(jpeg.base64EncodedString())
