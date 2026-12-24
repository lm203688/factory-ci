// SlingLoad (com.lixing.slingload) — App Intent 参数层；张力与额定容量全在 JS 内核里算，本层只收参数并打开 App
import AppIntents
import Foundation

private enum AIOSStore {
  static var appGroup: String {
    var id = Bundle.main.bundleIdentifier ?? ""
    if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
    return "group." + id
  }

  // 无 app-group entitlement 时回落 standard（Intent 与主 App 同进程同 Bundle，完全等价）
  static func defaults() -> UserDefaults? { UserDefaults(suiteName: appGroup) ?? UserDefaults.standard }

  static func setPending(intent: String, params: [String: String]) {
    let payload: [String: Any] = ["intent": intent, "params": params]
    guard let data = try? JSONSerialization.data(withJSONObject: payload),
          let json = String(data: data, encoding: .utf8) else { return }
    defaults()?.set(json, forKey: "aios.pending")
    defaults()?.synchronize()
  }

  static func result() -> (String, String)? {
    guard let raw = defaults()?.string(forKey: "aios.result"),
          let data = raw.data(using: .utf8) else { return nil }
    let any = try? JSONSerialization.jsonObject(with: data)
    guard let obj = any as? [String: Any] else { return nil }
    let title = (obj["title"] as? String) ?? ""
    let value = (obj["value"] as? String) ?? ""
    guard !value.isEmpty else { return nil }
    return (title, value)
  }
}

@available(iOS 16.0, *)
struct SlingSetupEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Sling setup")
  static var defaultQuery = SlingSetupQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct SlingSetupQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [SlingSetupEntity] {
    identifiers.map { SlingSetupEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [SlingSetupEntity] { [] }

  func defaultResult() async -> SlingSetupEntity? { nil }
}

@available(iOS 16.0, *)
struct SlingTensionIntent: AppIntent {
  static var title: LocalizedStringResource = "Sling leg tension"
  static var description: IntentDescription? = IntentDescription(
    "Takes the load weight, the number of legs and the leg angle, and opens SlingLoad; the tension per leg is computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Load weight, lb")
  var weight: String

  @Parameter(title: "Number of legs")
  var legs: String

  @Parameter(title: "Leg angle from horizontal, degrees")
  var angle: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "SlingTensionIntent", params: ["weight": weight, "legs": legs, "angle": angle])
    return .result(dialog: "Opening SlingLoad for \(weight) lb on \(legs) leg(s) at \(angle) degrees. The math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct ChokerCapacityIntent: AppIntent {
  static var title: LocalizedStringResource = "Choker capacity"
  static var description: IntentDescription? = IntentDescription(
    "Takes a sling type and size and opens SlingLoad on the tension tab to show the hitched working load limit."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Sling type: wireRope, syntheticWeb or chain80")
  var type: String

  @Parameter(title: "Size, for example 3/8 or 1/2")
  var size: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "ChokerCapacityIntent", params: ["type": type, "size": size])
    return .result(dialog: "Opening SlingLoad for a \(size) \(type) sling. The derating is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct LastSlingTensionIntent: AppIntent {
  static var title: LocalizedStringResource = "Last leg tension"
  static var description: IntentDescription? = IntentDescription("Reads back the last tension the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and enter one load.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct SlingLoadShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: SlingTensionIntent(),
      phrases: ["Sling leg tension in \(.applicationName)"],
      shortTitle: "Leg tension",
      systemImageName: "line.3.horizontal.decrease"
    )
    AppShortcut(
      intent: LastSlingTensionIntent(),
      phrases: ["Last leg tension in \(.applicationName)"],
      shortTitle: "Last tension",
      systemImageName: "square.stack.3d.up"
    )
  }
}
