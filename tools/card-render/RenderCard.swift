// 锁屏卡片像素渲染（macOS 侧，跑在 CI runner 上）。
//
// 干什么：把 App 里那份 `PourCardContent`（Live Activity 锁屏卡片的内容视图，
// 纯 SwiftUI、跟真机跑的完全同一份源码）在 macOS 上渲染成 PNG。
//
// 它不是什么：不是系统合成图 —— 没有壁纸、没有系统卡片的圆角/材质层、没有灵动岛。
// 系统集成那一半由 ActivityKit 日志证明（Requesting an activity → state: active）；
// 这里证明的是另一半：这段视图在真实字号/间距下不塌、不空白、不截断。
//
// 用法：RenderCard <输出目录>
// 编译：xcrun swiftc -O tools/card-render/RenderCard.swift apps/<slug>/targets/widget/<X>LiveActivity.swift -o cardrender

import SwiftUI
import AppKit

@main
struct RenderCard {
  @MainActor
  static func main() {
    // AppKit 必须先起来，否则 SwiftUI 的字体/颜色解析在无窗口环境里可能是空的。
    let app = NSApplication.shared
    app.setActivationPolicy(.prohibited)

    let outDir = CommandLine.arguments.count > 1
      ? CommandLine.arguments[1]
      : FileManager.default.currentDirectoryPath
    try? FileManager.default.createDirectory(atPath: outDir, withIntermediateDirectories: true)

    // 0) 对照组：只画一行白字。若这张也空白，说明渲染环境坏了（字体没加载），
    //    而不是卡片视图有 bug —— 用来把「真问题」和「工具问题」分开。
    render(Text("RENDER CHECK 123")
             .font(.system(size: 20, weight: .semibold))
             .foregroundStyle(Color.white),
           size: CGSize(width: 240, height: 64), outDir: outDir, name: "00-control.png")

    // 锁屏卡片在 393pt 宽机型上的实际占位（左右各留 16pt 边距，高度约 104pt）
    let cardSize = CGSize(width: 361, height: 104)

    // 1) 浇筑中
    render(PourCardContent(stripLabel: "Strip 19:00",
                           accumulatedHours: 6.4,
                           targetHours: 12,
                           ready: false,
                           pourName: "Garage slab"),
           size: cardSize, outDir: outDir, name: "01-progress.png")

    // 2) 可拆模
    render(PourCardContent(stripLabel: "Strip now",
                           accumulatedHours: 17.6,
                           targetHours: 12,
                           ready: true,
                           pourName: "Garage slab"),
           size: cardSize, outDir: outDir, name: "02-ready.png")

    // 3) 极端长文案：检验 lineLimit / minimumScaleFactor 的截断表现
    render(PourCardContent(stripLabel: "Strip 2026-12-31 19:00",
                           accumulatedHours: 99.9,
                           targetHours: 120,
                           ready: false,
                           pourName: "Back patio extension pour phase two"),
           size: cardSize, outDir: outDir, name: "03-longlabel.png")
  }

  @MainActor
  static func render<V: View>(_ view: V, size: CGSize, outDir: String, name: String) {
    // 宽度按锁屏卡片的实际占位定死，高度让视图自己撑 —— 系统给锁屏卡片的高度也是内容驱动的，
    // 写死一个高度只会把底行文字裁掉，误报「截断」。
    let content = view
      .frame(width: size.width, alignment: .topLeading)
      .background(PourCardContent.bg)

    // 用 NSHostingView + cacheDisplay，而不是 ImageRenderer：
    // ImageRenderer 会把 ProgressView 之类 AppKit 支撑的控件画成占位块（黄条 + 禁止符号），
    // 走真实视图层级光栅化才能拿到控件的本来样子。
    let host = NSHostingView(rootView: content)
    host.frame = NSRect(x: 0, y: 0, width: size.width, height: size.height)
    host.layoutSubtreeIfNeeded()

    let height = max(size.height, ceil(host.fittingSize.height))
    host.frame = NSRect(x: 0, y: 0, width: size.width, height: height)
    host.layoutSubtreeIfNeeded()

    let scale: CGFloat = 3
    guard let rep = NSBitmapImageRep(bitmapDataPlanes: nil,
                                     pixelsWide: Int(size.width * scale),
                                     pixelsHigh: Int(height * scale),
                                     bitsPerSample: 8, samplesPerPixel: 4,
                                     hasAlpha: true, isPlanar: false,
                                     colorSpaceName: .deviceRGB,
                                     bytesPerRow: 0, bitsPerPixel: 0) else {
      print("FAIL \(name): cannot allocate bitmap")
      return
    }
    rep.size = CGSize(width: size.width, height: height)   // 让绘制按 point 走，位图本身是 3x
    host.cacheDisplay(in: host.bounds, to: rep)

    guard let data = rep.representation(using: .png, properties: [:]) else {
      print("FAIL \(name): png encode failed")
      return
    }
    let path = (outDir as NSString).appendingPathComponent(name)
    do {
      try data.write(to: URL(fileURLWithPath: path))
      print("OK \(name) \(rep.pixelsWide)x\(rep.pixelsHigh) \(data.count)B")
    } catch {
      print("FAIL \(name): \(error)")
    }
  }

    guard let data = rep.representation(using: .png, properties: [:]) else {
      print("FAIL \(name): png encode failed")
      return
    }
    let path = (outDir as NSString).appendingPathComponent(name)
    do {
      try data.write(to: URL(fileURLWithPath: path))
      print("OK \(name) \(rep.pixelsWide)x\(rep.pixelsHigh) \(data.count)B")
    } catch {
      print("FAIL \(name): \(error)")
    }
  }
}
