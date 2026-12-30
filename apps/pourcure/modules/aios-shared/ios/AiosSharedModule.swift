import ExpoModulesCore
import WidgetKit

/**
 * AIOS App Group 桥：主 App 与小组件共享 UserDefaults。
 * 约定 group id = "group." + 主 App bundle id（扩展 bundle id 去掉 .widget 后缀后同源）。
 *
 * 只做读写与刷新，不含业务计算：
 *   setResult(json)  写 "aios.result"，小组件读它
 *   setPending(json) 写 "aios.pending"，App Intent 把参数放这里再打开 App
 *   takePending()    读并清空 "aios.pending"，App 启动时消费一次
 */
public class AiosSharedModule: Module {
  private var appGroup: String {
    var id = Bundle.main.bundleIdentifier ?? ""
    if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
    return "group." + id
  }

  public func definition() -> ModuleDefinition {
    Name("AiosShared")

    /// 闸门：模拟器 / 未带 App Group entitlement 的构建里 UserDefaults(suiteName:) 返回 nil，
    /// 此时绝不能碰 WidgetCenter（无容器时 reloadAllTimelines 会抛 ObjC 异常直接 abort）。
    private func groupDefaults() -> UserDefaults? {
      return UserDefaults(suiteName: self.appGroup)
    }

    Function("setResult") { (json: String) in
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
      guard let d = self.groupDefaults() else { return false }
      d.set(json, forKey: "aios.spotlight")
      d.synchronize()
      NotificationCenter.default.post(name: Notification.Name("aios.spotlight.sync"), object: nil)
      return true
    }

    Function("clearSpotlight") {
      guard let d = self.groupDefaults() else { return false }
      d.removeObject(forKey: "aios.spotlight")
      d.synchronize()
      NotificationCenter.default.post(name: Notification.Name("aios.spotlight.sync"), object: nil)
      return true
    }
  }
}
