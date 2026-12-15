import AppKit

/// 将参考图和真实窗口截图按同一逻辑宽度并排显示，仅用于视觉检查。
/// 调用：swift tests/create-qa-comparison.swift <参考图> <截图> <输出PNG>。
let arguments = CommandLine.arguments
guard arguments.count == 4,
      let reference = NSImage(contentsOfFile: arguments[1]),
      let actual = NSImage(contentsOfFile: arguments[2]) else {
    fatalError("需要提供参考图、截图及输出路径")
}
/// 两侧均使用 1440 × 1024 检查画布，顶端标题不属于产品画面。
let width = 2880
let height = 1060
let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: width, pixelsHigh: height,
  bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false,
  colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
NSColor(calibratedWhite: 0.94, alpha: 1).setFill()
NSRect(x: 0, y: 0, width: width, height: height).fill()
reference.draw(in: NSRect(x: 0, y: 0, width: 1440, height: 1024))
actual.draw(in: NSRect(x: 1440, y: 0, width: 1440, height: 1024))
let attributes: [NSAttributedString.Key: Any] = [.font: NSFont.systemFont(ofSize: 18), .foregroundColor: NSColor.black]
"REFERENCE".draw(at: NSPoint(x: 20, y: 1032), withAttributes: attributes)
"IMPLEMENTATION — ELECTRON".draw(at: NSPoint(x: 1460, y: 1032), withAttributes: attributes)
NSGraphicsContext.restoreGraphicsState()
try bitmap.representation(using: .png, properties: [:])!.write(to: URL(fileURLWithPath: arguments[3]))
