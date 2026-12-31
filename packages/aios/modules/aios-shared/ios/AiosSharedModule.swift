import ExpoModulesCore
import WidgetKit

#if canImport(ActivityKit)
import ActivityKit
#endif

/**
 * AIOS App Group 桥：主 App 与小组件共享 UserDefaults。
 * 约定 group id = "group." + 主 App bundle id（扩展 bundle id 去掉 .widget 后缀后同源）。
 *
 * 只做读写与刷新，不含业务计算：
 *   setResult(json)        写 "aios.result"，小组件读它
 *   setPending(json)       写 "aios.pending"，App Intent 把参数放这里再打开 App
 *   takePending()          读并清空 "aios.pending"，App 启动时消费一次
 *   setSpotlight(json)     写 "aios.spotlight" 并发通知，主 target 的 AIOSSpotlight 落索引
 *   syncLiveActivity(json) 启动 / 更新锁屏与灵动岛的实时活动
 *   endLiveActivity()      结束实时活动
 *
 * 所有方法先过同一道闸门 aiosDevicePublishEnabled：模拟器里没有 App Group 容器、
 * 没有 widget / 实时活动宿主，碰 WidgetCenter 或 ActivityKit 会抛 ObjC 异常把 JS 调用方 abort。
 */
#if targetEnvironment(simulator)
private let aiosDevicePublishEnabled = false
#else
private let aiosDevicePublishEnabled = true
#endif

/// 实时活动只依赖 ActivityKit，不需要 App Group 容器，模拟器里同样能起：
/// 这样 CI 截图巡演才能拍到锁屏 / 灵动岛的真实画面。
private let aiosLiveActivityEnabled = true

public class AiosSharedModule: Module {
  private var appGroup: String {
    var id = Bundle.main.bundleIdentifier ?? ""
    if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
    return "group." + id
  }

  /// 闸门：模拟器 / 未带 App Group entitlement 的构建里 UserDefaults(suiteName:) 返回 nil，
  /// 此时绝不能碰 WidgetCenter（无容器时 reloadAllTimelines 会抛 ObjC 异常直接 abort）。
  private func groupDefaults() -> UserDefaults? {
    return UserDefaults(suiteName: self.appGroup)
  }

  public func definition() -> ModuleDefinition {
    Name("AiosShared")

    Function("setResult") { (json: String) in
      guard aiosDevicePublishEnabled else { return true }
      guard let d = self.groupDefaults() else { return false }
      d.set(json, forKey: "aios.result")
      d.synchronize()
      if #available(iOS 14.0, *) { WidgetCenter.shared.reloadAllTimelines() }
      return true
    }

    Function("setPending") { (json: String) in
      guard aiosDevicePublishEnabled else { return true }
      guard let d = self.groupDefaults() else { return false }
      d.set(json, forKey: "aios.pending")
      d.synchronize()
      return true
    }

    Function("takePending") { () -> String? in
      guard aiosDevicePublishEnabled else { return nil }
      guard let d = self.groupDefaults() else { return nil }
      let raw = d.string(forKey: "aios.pending")
      d.removeObject(forKey: "aios.pending")
      d.synchronize()
      return raw
    }

    Function("clearResult") {
      guard aiosDevicePublishEnabled else { return true }
      guard let d = self.groupDefaults() else { return false }
      d.removeObject(forKey: "aios.result")
      d.synchronize()
      if #available(iOS 14.0, *) { WidgetCenter.shared.reloadAllTimelines() }
      return true
    }

    /// Spotlight：JS 侧把「当前可被搜索的记录」压成 JSON 写进 App Group，
    /// 主 target 的 AIOSSpotlight 读它后真正调 indexAppEntities 落索引。
    /// 这里只落盘 + 发通知，不做索引（实体类型在主 target，pod 里拿不到）。
    Function("setSpotlight") { (json: String) in
      guard aiosDevicePublishEnabled else { return true }
      guard let d = self.groupDefaults() else { return false }
      d.set(json, forKey: "aios.spotlight")
      d.synchronize()
      NotificationCenter.default.post(name: Notification.Name("aios.spotlight.sync"), object: nil)
      return true
    }

    Function("clearSpotlight") {
      guard aiosDevicePublishEnabled else { return true }
      guard let d = self.groupDefaults() else { return false }
      d.removeObject(forKey: "aios.spotlight")
      d.synchronize()
      NotificationCenter.default.post(name: Notification.Name("aios.spotlight.sync"), object: nil)
      return true
    }

    /// Live Activity：把已经算好的结论推到锁屏 / 灵动岛。
    /// 这里只做「启动或更新」，ActivityKit 的异步更新在后台 Task 里跑，JS 侧永不等待原生。
    Function("syncLiveActivity") { (json: String) in
      guard aiosLiveActivityEnabled else { return true }
      if #available(iOS 16.2, *) { AiosLiveBridge.sync(json: json) }
      return true
    }

    Function("endLiveActivity") {
      guard aiosLiveActivityEnabled else { return true }
      if #available(iOS 16.2, *) { AiosLiveBridge.end() }
      return true
    }
  }
}

#if canImport(ActivityKit)
/// 只在有真实容器、真实宿主（真机 / iOS 16.2+）时才会被走到；
/// 模拟器里 `aiosDevicePublishEnabled` 为 false，调用方直接短路，避免截图巡演被灵动岛干扰。
@available(iOS 16.2, *)
private enum AiosLiveBridge {
  /// 读字段时兼容早期应用自己的命名（pourName / stripLabel / targetHours / accumulatedHours），
  /// 这样把本文件覆盖到老项目上也不会让已有的实时活动变成空白。
  static func sync(json: String) {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    guard let data = json.data(using: .utf8),
          let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }

    let label = (obj["contextLabel"] as? String) ?? (obj["pourName"] as? String) ?? "Live"
    let headline = (obj["headline"] as? String) ?? (obj["stripLabel"] as? String) ?? "—"
    let target = (obj["targetHours"] as? Double) ?? 0
    let accumulated = (obj["accumulatedHours"] as? Double) ?? 0
    let ready = (obj["ready"] as? Bool) ?? false

    let progress: Double
    if let p = obj["progress"] as? Double {
      progress = p
    } else if target > 0 {
      progress = accumulated / target
    } else {
      progress = 0
    }

    let footnote: String
    if let f = obj["footnote"] as? String {
      footnote = f
    } else if target > 0 {
      footnote = String(format: "%.1f / %.0f", accumulated, target)
    } else {
      footnote = ""
    }

    let state = AiosLiveAttributes.ContentState(
      headline: headline, progress: progress, footnote: footnote, ready: ready)
    let content = ActivityContent(state: state, staleDate: nil)
    Task {
      if let existing = Activity<AiosLiveAttributes>.activities.first {
        await existing.update(content)
      } else {
        _ = try? Activity.request(
          attributes: AiosLiveAttributes(contextLabel: label),
          content: content,
          pushType: nil)
      }
    }
  }

  static func end() {
    Task {
      for activity in Activity<AiosLiveAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
}
#endif
