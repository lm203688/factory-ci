import Foundation

#if canImport(ActivityKit)
import ActivityKit

/// Live Activity 的数据契约（AIOS 通用版，任何 App 共用同一套字段）。
///
/// 主 App（aios-shared pod）与 widget 扩展各编译一份同一源码：`withWidget.cjs` 会把本文件
/// 从 `modules/aios-shared/ios/` 拷进扩展目录，字段两边永远一致；跨进程传的是 Codable，
/// 不依赖类型在同一二进制里。
///
/// 只放「已经算好的结论」，不放算法：数值与文案都由 JS 内核算完再送过来。
/// 要加字段就改这里一处，复制逻辑自动跟上。
@available(iOS 16.1, *)
public struct AiosLiveAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// 主数值，锁屏上最大号那一行。例：「2026-12-29 19:00」「12.4 h」
    public var headline: String
    /// 0…1；没有进度感的功能传 0（进度条会停在起点）
    public var progress: Double
    /// 脚注，例：「17.6 / 12 h above 50 F」
    public var footnote: String
    /// 是否已达成目标 —— 决定高亮色与灵动岛的图标
    public var ready: Bool

    public init(headline: String, progress: Double = 0, footnote: String = "", ready: Bool = false) {
      self.headline = headline
      self.progress = progress
      self.footnote = footnote
      self.ready = ready
    }
  }

  /// 左上角的小标题，例：「Garage slab」「Tank 3」
  public var contextLabel: String

  public init(contextLabel: String) {
    self.contextLabel = contextLabel
  }
}
#endif
