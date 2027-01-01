// Only decode phone JPEGs or draw a local pairing QR. No file or network input.
import Foundation
import CoreGraphics
import CoreImage
import ImageIO
import UniformTypeIdentifiers

private struct Failure: Error {
    let message: String
    init(_ message: String) { self.message = message }
}

private func readInput(megabytes: Int) throws -> Data {
    let limit = megabytes * 1024 * 1024
    var data = Data()
    while let chunk = try FileHandle.standardInput.read(upToCount: 65536), !chunk.isEmpty {
        guard data.count + chunk.count <= limit else { throw Failure("文件超过 \(megabytes) MB，请分批导入。") }
        data.append(chunk)
    }
    if data.isEmpty { throw Failure("没有可读取的内容。") }
    return data
}

private func jpeg(_ image: CGImage) throws -> String {
    let data = NSMutableData()
    guard let dest = CGImageDestinationCreateWithData(data, UTType.jpeg.identifier as CFString, 1, nil)
    else { throw Failure("无法创建图片。") }
    CGImageDestinationAddImage(dest, image, [kCGImageDestinationLossyCompressionQuality: 0.86] as CFDictionary)
    guard CGImageDestinationFinalize(dest) else { throw Failure("图片转换失败。") }
    return "data:image/jpeg;base64," + data.base64EncodedString()
}

private func main() throws {
    let args = CommandLine.arguments
    switch args.dropFirst().first {
    case "incoming":
        let data = try readInput(megabytes:10)
        guard let source = CGImageSourceCreateWithData(data as CFData,nil),
              CGImageSourceGetType(source) as String? == UTType.jpeg.identifier,
              CGImageSourceGetStatus(source) == .statusComplete,
              let info = CGImageSourceCopyPropertiesAtIndex(source,0,nil) as? [String:Any],
              let w = info[kCGImagePropertyPixelWidth as String] as? Int,
              let h = info[kCGImagePropertyPixelHeight as String] as? Int,
              (1...4096).contains(w), (1...4096).contains(h) else { throw Failure("请上传有效的 JPEG 照片。") }
        let options: [CFString:Any] = [kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true,kCGImageSourceThumbnailMaxPixelSize:190]
        guard let thumb = CGImageSourceCreateThumbnailAtIndex(source,0,options as CFDictionary) else {
            throw Failure("无法预览照片。")
        }
        guard let page = CGImageSourceCreateThumbnailAtIndex(source,0,[
            kCGImageSourceCreateThumbnailFromImageAlways:true,
            kCGImageSourceCreateThumbnailWithTransform:true,
            kCGImageSourceThumbnailMaxPixelSize:2160
        ] as CFDictionary) else { throw Failure("无法处理照片。") }
        let result = try ["image":jpeg(page),"thumbnail":jpeg(thumb)]
        FileHandle.standardOutput.write(try JSONEncoder().encode(result))
    case "pairQR":
        let data = try readInput(megabytes:1)
        guard data.count < 600, let filter = CIFilter(name:"CIQRCodeGenerator") else {throw Failure("无法生成二维码。")}
        filter.setValue(data, forKey:"inputMessage")
        filter.setValue("M", forKey:"inputCorrectionLevel")
        guard let matrix=filter.outputImage else { throw Failure("无法生成配对二维码。") }
        let image=matrix.transformed(by:CGAffineTransform(scaleX:8,y:8))
        let padded=image.composited(over:CIImage(color:.white).cropped(to:image.extent.insetBy(dx:-32,dy:-32)))
        guard let code=CIContext(options:[.useSoftwareRenderer:true]).pngRepresentation(of:padded,format:.RGBA8,
                     colorSpace:CGColorSpaceCreateDeviceRGB()) else {throw Failure("二维码渲染失败。")}
        FileHandle.standardOutput.write(try JSONEncoder().encode(["qr":"data:image/png;base64,"+code.base64EncodedString()]))
    default: throw Failure("不支持的照片操作。")
    }
}

do { try main() }
catch {
    let reason = (error as? Failure)?.message ?? "无法处理手机照片或配对码。"
    FileHandle.standardError.write(Data((reason+"\n").utf8))
    exit(1)
}
