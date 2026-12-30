import Foundation

#if canImport(ActivityKit)
import ActivityKit

/// Live Activity 的数据契约：主 App（AiosShared pod）与 widget 扩展各编译一份同样的源码，
/// 跨进程传的是 Codable 编码，不依赖类型在同一二进制里。改字段必须两边同时生效——
/// withWidget.cjs 就是靠把这一份文件拷进扩展目录来保证两边一致。
///
/// 只放「已经算好的结论」，不放算法：strip 小时数由 JS 内核算完再送过来。
@available(iOS 16.1, *)
public struct PourCureActivityAttributes: ActivityAttributes {
  public struct ContentState: Codable, Hashable {
    /// 例：2026-12-29 19:00 / short 4 h
    public var stripLabel: String
    /// 目标等效小时（ACI 347R-14 Table 5.7.2.3）
    public var targetHours: Double
    /// 已经攒到的 50 F 以上等效小时
    public var accumulatedHours: Double
    /// 是否已经达标
    public var ready: Bool

    public init(stripLabel: String, targetHours: Double, accumulatedHours: Double, ready: Bool) {
      self.stripLabel = stripLabel
      self.targetHours = targetHours
      self.accumulatedHours = accumulatedHours
      self.ready = ready
    }
  }

  /// 浇筑名称，例如 Garage slab
  public var pourName: String

  public init(pourName: String) {
    self.pourName = pourName
  }
}
#endif
