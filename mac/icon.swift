#!/usr/bin/env swift
// swift icon.swift frock|tick path/to/AppIcon.iconset
// Core Graphics artwork in an upper-left-origin 128 × 128 design grid.
import Foundation
import CoreGraphics
import ImageIO

enum Mark: String { case frock, tick }

struct Random {
    private var state: UInt64 = 0x71669d8a12
    mutating func value() -> Double {
        state = state &* 6364136223846793005 &+ 1442695040888963407
        return Double(state >> 32) / Double(UInt32.max)
    }
    mutating func signed() -> Double { value() * 2 - 1 }
}

struct Point {
    var x, y: Double
    init(_ x: Double, _ y: Double) { self.x = x; self.y = y }
    var cg: CGPoint { CGPoint(x: x, y: y) }
    static func + (a: Point, b: Point) -> Point { Point(a.x+b.x, a.y+b.y) }
    static func - (a: Point, b: Point) -> Point { Point(a.x-b.x, a.y-b.y) }
    static func * (a: Point, b: Double) -> Point { Point(a.x*b, a.y*b) }
}

func color(_ rgb: Int, _ a: Double = 1) -> CGColor {
    CGColor(red: Double(rgb >> 16)/255, green: Double(rgb >> 8 & 255)/255,
            blue: Double(rgb & 255)/255, alpha: min(1, max(0, a)))
}
func imageContext(_ size: Int) -> CGContext {
    CGContext(data: nil, width: size, height: size, bitsPerComponent: 8, bytesPerRow: 0,
              space: CGColorSpace(name: CGColorSpace.sRGB)!,
              bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
}
func line(_ points: [Point], closed: Bool = false) -> CGPath {
    let path = CGMutablePath()
    path.addLines(between: points.map { $0.cg })
    if closed { path.closeSubpath() }
    return path
}
// Sample cubic strokes by arc length so pressure follows distance, including through bends.
func curve(_ points: [Point]) -> [Point] {
    var samples = [points[0]], distances = [0.0]
    for i in stride(from: 0, to: points.count-1, by: 3) {
        for n in 1...64 {
            let t = Double(n)/64, u = 1-t
            let a = points[i]*(u*u*u) + points[i+1]*(3*t*u*u)
            let b = points[i+2]*(3*t*t*u) + points[i+3]*(t*t*t)
            let d = (a+b)-samples.last!
            distances.append(distances.last! + hypot(d.x, d.y))
            samples.append(a+b)
        }
    }
    let length = distances.last!, count = Int(ceil(length*3))
    var i = 1
    return (0...count).map { n in
        let s = Double(n)*length/Double(count)
        while i < distances.count-1 && distances[i] < s { i += 1 }
        let t = (s-distances[i-1])/(distances[i]-distances[i-1])
        return samples[i-1]*(1-t) + samples[i]*t
    }
}

final class Illustration {
    let g: CGContext
    let size: Int
    let small: Bool
    var random = Random()
    let ink = 0x101311

    init(size: Int, small: Bool) {
        self.size = size
        self.small = small
        g = imageContext(size)
        g.translateBy(x: 0, y: Double(size))
        g.scaleBy(x: Double(size)/128, y: -Double(size)/128)
        g.setLineCap(.round)
        g.setLineJoin(.round)
    }

    func fill(_ path: CGPath, _ rgb: Int, _ opacity: Double = 1) {
        g.setFillColor(color(rgb, opacity)); g.addPath(path); g.fillPath()
    }

    func stroke(_ path: CGPath, _ width: Double, _ rgb: Int, _ opacity: Double = 1) {
        g.setStrokeColor(color(rgb, opacity)); g.setLineWidth(width); g.addPath(path); g.strokePath()
    }

    func wash(_ path: CGPath, from: Double, to: Double, colors: [CGColor]) {
        g.saveGState()
        g.addPath(path); g.clip()
        let gradient = CGGradient(colorsSpace: CGColorSpace(name: CGColorSpace.sRGB)!,
                                  colors: colors as CFArray, locations: nil)!
        g.drawLinearGradient(gradient, start: CGPoint(x: 64, y: from), end: CGPoint(x: 64, y: to),
                             options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
        g.restoreGState()
    }

    func tile() -> CGPath {
        let p = CGMutablePath()
        p.move(to: CGPoint(x: 48, y: 11))
        func turn(_ x: Double, _ y: Double, _ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) {
            p.addCurve(to: CGPoint(x: x, y: y), control1: CGPoint(x: x1, y: y1),
                       control2: CGPoint(x: x2, y: y2))
        }
        p.addLine(to: CGPoint(x: 80, y: 11))
        turn(104.2,14.4,92.4,11,98.6,11)
        turn(112.9,23.5,107.9,16.6,110.9,19.7)
        turn(116,47,116,29.2,116,35.6)
        p.addLine(to: CGPoint(x: 116, y: 79))
        turn(112.9,102.5,116,90.4,116,96.8)
        turn(104.2,111.6,110.9,106.3,107.9,109.4)
        turn(80,115,98.6,115,92.4,115)
        p.addLine(to: CGPoint(x: 48, y: 115))
        turn(23.8,111.6,35.6,115,29.4,115)
        turn(15.1,102.5,20.1,109.4,17.1,106.3)
        turn(12,79,12,96.8,12,90.4)
        p.addLine(to: CGPoint(x: 12, y: 47))
        turn(15.1,23.5,12,35.6,12,29.2)
        turn(23.8,14.4,17.1,19.7,20.1,16.6)
        turn(48,11,29.4,11,35.6,11)
        p.closeSubpath()
        return p
    }

    // Broken ridgelines, each fading into a separate band of mist.
    func mountains(_ heights: [Double], _ base: Double, _ depth: Double) {
        let divisions = 32, count = (heights.count-1)*divisions
        var ridge = [Double](repeating: 0, count: count+1)
        for (i,y) in heights.enumerated() { ridge[i*divisions] = y }
        var step = divisions, spread = 1.65
        while step >= 2 {
            for i in stride(from: 0, to: count, by: step) {
                ridge[i+step/2] = (ridge[i]+ridge[i+step])*0.5 + random.signed()*spread
            }
            step /= 2
            spread *= 0.59
        }
        let top = ridge.min()!
        for layer in 0...3 {
            var points = ridge.enumerated().map { (i, y) in
                Point(Double(i)*128/Double(count), y + Double(layer)*0.51 + 0.43*random.signed())
            }
            points.append(contentsOf: [Point(128,128), Point(0,128)])
            wash(line(points, closed: true), from: top, to: base, colors:
                  [color(0x435358, depth*0.29), color(0x506164, depth*0.17), color(0x506164,0)])
        }
    }

    func landscape() {
        let scale = small ? 0.70 : 1.0
        mountains([76,74,78,86,88,94,101,106,104,103,99,94,93,83,76,79,82], 95, 0.145*scale)
        mountains([93,87,86,89,94,101,106,105,101,96,91,88,89,96,99,96,93], 104, 0.124*scale)
        mountains([90,96,99,97,101,100,106,110,108,106,104,103,101,98,91,86,88], 111, 0.19*scale)
        mountains([97,95,97,104,107,111,115,114,115,115,112,107,108,100,98,97,101], 117, 0.215*scale)
    }

    // A pressure-shaped silhouette plus separate fine brush hairs and paper gaps.
    func brush(_ path: [Point], _ pressure: [Double], _ rgb: Int, dry: Double = 1) {
        let last = path.count-1
        var side = [Point](), left = [Point](), right = [Point]()
        for (i,p) in path.enumerated() {
            let d = path[min(i+1,last)] - path[max(0,i-1)]
            let t = Double(i)*Double(pressure.count-1)/Double(last)
            let j = min(pressure.count-2, Int(t)), u = t-Double(j)
            let r = (pressure[j]*(1-u)+pressure[j+1]*u) * (small ? 0.56 : 0.5)
            let n = Point(-d.y, d.x) * (r/hypot(d.x,d.y))
            side.append(n)
            left.append(p+n*(1+random.signed()*0.041))
            right.append(p-n*(1+random.signed()*0.046))
        }
        func cap(_ i: Int, _ sign: Double) -> [Point] {
            let n = side[i] * sign
            let tangent = Point(n.y,-n.x)
            return (1..<20).map { k in
                let angle = Double(k)*Double.pi/20
                let length = sin(angle)*(0.79+0.28*cos(angle)+random.signed()*0.048)
                return path[i]+n*cos(angle)+tangent*length
            }
        }
        let outline = line(left + cap(last,1) + right.reversed() + cap(0,-1), closed: true)
        fill(outline,rgb)
        if small { return }
        for _ in 0..<70 {
            let v = random.signed()
            let offset = v < 0 ? -0.80 + 0.30*v : 0.80 + 0.30*v
            let start = Int(random.value()*Double(last)*0.85)
            let end = min(last, start+Int(random.value()*Double(last)*0.49)+3)
            let drift = random.signed()*0.08
            let hair = (start...end).map { i in
                let u = Double(i-start)/Double(end-start)
                return path[i]+side[i]*(offset+u*drift+random.signed()*0.017)
            }
            stroke(line(hair), 0.06+random.value()*0.18, rgb, 0.12+random.value()*0.41)
        }
        g.saveGState()
        g.addPath(outline); g.clip()
        for _ in 0..<94 {
            let offset = random.signed()
            let start = Int(random.value()*Double(last-1))
            let end = min(last, start+Int(random.value()*Double(last)*0.31)+2)
            let drift = random.signed()*0.13
            let hair = (start...end).map { i in
                let u = Double(i-start)/Double(end-start)
                return path[i]+side[i]*(offset+u*drift+random.signed()*0.013)
            }
            let alpha = dry * (abs(offset) > 0.66 ? 0.56 : 0.14)
            stroke(line(hair), 0.055+random.value()*0.15, 0xfffdf7, alpha*random.value())
        }
        g.restoreGState()
    }

    func dot(_ center: Point, radius: Double) {
        var points = [Point]()
        for i in 0...128 {
            let a = Double(i) * .pi / 64
            let r = radius*(1+0.025*sin(3*a)+0.02*sin(5*a)+0.022*random.signed())
            points.append(center + Point(r*cos(a), r*sin(a)))
        }
        let path = line(points, closed: true)
        wash(path, from: center.y-radius, to: center.y+radius,
             colors: [color(ink), color(0x101211), color(0x333633)])
        stroke(path, 0.24, ink, 0.52)
    }

    func frock() {
        let echo = curve([Point(35.8,82.6),Point(43.7,84.5),Point(46.4,82.2),Point(48.2,73.5),
                          Point(53.8,46),Point(53.6,34.3),Point(65.4,26.6)])
        brush(echo, [3.5,4.6,4.1,3.8,4.0,4.5,4.4,3.3,0.15], 0x555c5c, dry: 1.3)
        let stem = curve([Point(33,92.6),Point(46,96.3),Point(55.2,91.8),Point(58.3,75),
                          Point(60.1,65.9),Point(62.6,50.8),Point(64,45.4),
                          Point(67.8,30.5),Point(75.8,27),Point(93.1,31.5)])
        brush(stem, [5.5,7.6,7.7,7.5,7.3,7.5,7.9,7.3,6.4,5.9,6.7,6.2,1.3], ink)
        let bar = curve([Point(37.6,60.8),Point(43.1,61.6),Point(81.6,57.4),Point(84.4,59.3)])
        brush(bar, [4.5,6.1,6.6,5.9,5.9,6,5.8,5.5,3.7], ink)
        dot(Point(84.5,85.6),radius: 6.4)
    }

    func tick() {
        let c = Point(63,61.5)
        func arc(_ r: Double, _ start: Double, _ end: Double) -> [Point] {
            let count = Int(abs(end-start)*1.9)
            return (0...count).map { i in
                let a = (start+(end-start)*Double(i)/Double(count)) * .pi/180
                let radius = r+0.32*sin(3*a)+0.17*cos(5*a)
                return c+Point(radius*cos(a),radius*sin(a))
            }
        }
        brush(arc(41.5, 119, 258), [2.7,3.6,3.7,3.2,2.9,2.3,0.1],0x555c5c, dry: 1.55)
        brush(arc(32.6,-64,-438), [4.4,6.8,6.9,6.7,6.3,6.4,6.6,6.4,6.1,5.7,5.5,4.7,0.2], ink, dry: 1.35)
        brush(curve([Point(49.3,51.2), Point(51,52.2), Point(61.2,59.8),c]),
              [5.2,6.4,6.3,6.7,6.5], ink, dry: 0.36)
        brush(curve([c, Point(68,57.6),Point(78.2,48.9),Point(82.4,46.5)]),
              [6.6,6.3,5.9,5.6,5.0,3.4], ink, dry: 0.36)
        dot(c, radius: 4.7)
    }

    // A small, unlettered vermilion seal made from a pair of interlocking lines.
    func seal() {
        g.saveGState()
        g.translateBy(x: 100.3, y: 91.5)
        g.rotate(by: 0.041)
        let frame = CGPath(roundedRect: CGRect(x: -3.75, y: -5.6, width: 7.5, height: 11.2),
                           cornerWidth: 0.84, cornerHeight: 0.84, transform: nil)
        fill(frame,0xb73e2a,0.93)
        if !small {
            stroke(line([Point(-0.55,-4.25),Point(-2.3,-4.25),Point(-2.3,1.9),Point(0,1.9),Point(0,-2.1)]),0.88,0xfffdf4,0.94)
            stroke(line([Point(1,-4.25),Point(2.25,-4.25),Point(2.25,4.1),Point(-2.3,4.1)]),0.88,0xfffdf4,0.94)
            for _ in 0..<132 {
                let r = random.value()*0.21
                g.setFillColor(color(0xfffefa,random.value()*0.61))
                g.fillEllipse(in: CGRect(x: random.signed()*3.7-r, y: random.signed()*5.5-r,
                                         width: 2*r, height: 2*r))
            }
        }
        g.restoreGState()
    }

    func render(_ mark: Mark) -> CGImage {
        let paper = tile()
        g.saveGState()
        let unit = Double(size)/128
        g.setShadow(offset: CGSize(width: 0, height: -1.6*unit), blur: 2.4*unit, color: color(0,0.25))
        fill(paper,0xfcfbf7)
        g.restoreGState()
        g.saveGState()
        g.addPath(paper); g.clip()
        wash(paper, from: 11, to: 115, colors: [color(0xfffffd),color(0xfcfbf7),color(0xf7f6f1)])
        landscape()
        if mark == .frock { frock() } else { tick() }
        seal()
        g.restoreGState()
        stroke(paper, 0.67, 0x3f433f, 0.17)
        return g.makeImage()!
    }
}

func resized(_ image: CGImage, _ size: Int) -> CGImage {
    let c = imageContext(size)
    c.interpolationQuality = .high
    c.draw(image, in: CGRect(x: 0, y: 0, width: size, height: size))
    return c.makeImage()!
}

func export(_ mark: Mark, to directory: URL) throws {
    try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
    var master = Illustration(size: 2048, small: false).render(mark)
    for size in [1024,512,256,128,64,32,16] {
        if size == 32 { master = Illustration(size: 256,small: true).render(mark) }
        master = resized(master, size)
        for scale in 1...2 where [16,32,128,256,512].contains(size/scale) {
            let pt = size/scale
            let name = "icon_\(pt)x\(pt)\(scale == 2 ? "@2x" : "").png"
            let url = directory.appendingPathComponent(name)
            guard let destination = CGImageDestinationCreateWithURL(url as CFURL, "public.png" as CFString, 1, nil)
                else { throw CocoaError(.fileWriteUnknown) }
            CGImageDestinationAddImage(destination, master, nil)
            guard CGImageDestinationFinalize(destination) else { throw CocoaError(.fileWriteUnknown) }
        }
    }
}

guard CommandLine.arguments.count == 3, let mark = Mark(rawValue: CommandLine.arguments[1]) else {
    FileHandle.standardError.write(Data("Usage: swift icon.swift frock|tick path/to/AppIcon.iconset\n".utf8))
    exit(2)
}
try export(mark, to: URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true))
