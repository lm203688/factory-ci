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
 *   setResult(json)  写 "aios.result"，小组件读它
 *   setPending(json) 写 "aios.pending"，App Intent 把参数放这里再打开 App
 *   takePending()    读并清空 "aios.pending"，App 启动时消费一次
 */
#if targetEnvironment(simulator)
/// 模拟器里没有真正的 App Group 容器，也没有 widget / Spotlight 宿主：
/// 一旦有数据触发写入与刷新，原生侧会抛 ObjC 异常并把 JS 调用方 abort 掉（JS 的 try/catch 捕不到）。
/// 截图巡演跑的就是模拟器，因此这里整体关掉设备侧发布，只保留纯 JS 计算。
private let aiosDevicePublishEnabled = false
#else
private let aiosDevicePublishEnabled = true
#endif

/// 实时活动走 ActivityKit，不碰 App Group 容器，因此模拟器里也能起：
/// 截图巡演要靠它在锁屏 / 灵动岛出画面（用户要求「和之前一样用 GitHub 出证据」）。
/// 真机上两者行为一致。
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
      let d = UserDefaults(suiteName: self.appGroup)
      d?.set(json, forKey: "aios.pending")
      d?.synchronize()
      return true
    }

    Function("takePending") { () -> String? in
      let d = UserDefaults(suiteName: self.appGroup)
      let raw = d?.string(forKey: "aios.pending")
      d?.removeObject(forKey: "aios.pending")
      d?.synchronize()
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

    /// Live Activity：把已经算好的 strip 结论推到锁屏 / 灵动岛。
    /// 这里只做「启动或更新」，真正的更新在后台 Task 里跑，JS 侧永不等待原生。
    Function("syncLiveActivity") { (json: String) in
      guard aiosLiveActivityEnabled else { return true }
      if #available(iOS 16.2, *) { PourCureLiveBridge.sync(json: json) }
      return true
    }

    Function("endLiveActivity") {
      guard aiosLiveActivityEnabled else { return true }
      if #available(iOS 16.2, *) { PourCureLiveBridge.end() }
      return true
    }
  }
}

#if canImport(ActivityKit)
/// 只依赖 ActivityKit（不需要 App Group 容器），模拟器与真机都能走到：iosLiveActivityEnabled 恒为 true。
/// 内部先用 `ActivityAuthorizationInfo().areActivitiesEnabled` 兜底，用户关掉实时活动时静默退出。
@available(iOS 16.2, *)
private enum PourCureLiveBridge {
  static func sync(json: String) {
    guard ActivityAuthorizationInfo().areActivitiesEnabled else { return }
    guard let data = json.data(using: .utf8),
          let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else { return }
    let name = (obj["pourName"] as? String) ?? "Pour"
    let label = (obj["stripLabel"] as? String) ?? "—"
    let target = (obj["targetHours"] as? Double) ?? 12
    let acc = (obj["accumulatedHours"] as? Double) ?? 0
    let ready = (obj["ready"] as? Bool) ?? false
    let state = PourCureActivityAttributes.ContentState(
      stripLabel: label, targetHours: target, accumulatedHours: acc, ready: ready)
    let content = ActivityContent(state: state, staleDate: nil)
    Task {
      if let existing = Activity<PourCureActivityAttributes>.activities.first {
        await existing.update(content)
      } else {
        _ = try? Activity.request(
          attributes: PourCureActivityAttributes(pourName: name),
          content: content,
          pushType: nil)
      }
    }
  }

  static func end() {
    Task {
      for activity in Activity<PourCureActivityAttributes>.activities {
        await activity.end(nil, dismissalPolicy: .immediate)
      }
    }
  }
}
#endif
