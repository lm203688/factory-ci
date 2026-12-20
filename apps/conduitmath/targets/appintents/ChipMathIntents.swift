// ChipMath (com.lixing.chipmath) — App Intent 参数层；计算全部在 JS 内核里跑，本层只收集参数并打开 App
import AppIntents
import Foundation

private enum AIOSStore {
  static var appGroup: String {
    var id = Bundle.main.bundleIdentifier ?? ""
    if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
    return "group." + id
  }

  static func defaults() -> UserDefaults? { UserDefaults(suiteName: appGroup) }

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
struct MaterialEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Material")
  static var defaultQuery = MaterialEntityQuery()

  let id: String
  let summary: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)", subtitle: "\(summary)")
  }
}

@available(iOS 16.0, *)
struct MaterialEntityQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [MaterialEntity] {
    identifiers.map { MaterialEntity(id: $0, summary: "") }
  }

  func suggestedEntities() async throws -> [MaterialEntity] { [] }

  func defaultResult() async -> MaterialEntity? { nil }
}

@available(iOS 16.0, *)
struct SpeedsIntent: AppIntent {
  static var title: LocalizedStringResource = "Speeds and feeds"
  static var description: IntentDescription? = IntentDescription(
    "Collects the cut data and opens ChipMath; spindle speed, feed and power are computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Surface speed, sfpm")
  var sfm: String

  @Parameter(title: "Tool diameter, inch")
  var diameterIn: String

  @Parameter(title: "Flutes")
  var flutes: String

  @Parameter(title: "Chip load per tooth, inch")
  var chipLoadIn: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(
      intent: "SpeedsIntent",
      params: ["sfm": sfm, "diameterIn": diameterIn, "flutes": flutes, "chipLoadIn": chipLoadIn]
    )
    return .result(dialog: "Opening ChipMath with your cut data. The numbers stay on this device.")
  }
}

@available(iOS 16.0, *)
struct TapDrillIntent: AppIntent {
  static var title: LocalizedStringResource = "Tap drill"
  static var description: IntentDescription? = IntentDescription(
    "Collects thread size and pitch and opens ChipMath; the drill size is computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Major diameter")
  var size: String

  @Parameter(title: "Pitch or threads per inch")
  var pitch: String

  @Parameter(title: "System (metric or inch)")
  var mode: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "TapDrillIntent", params: ["size": size, "pitch": pitch, "mode": mode])
    return .result(dialog: "Opening ChipMath with your thread data.")
  }
}

@available(iOS 16.0, *)
struct LastResultIntent: AppIntent {
  static var title: LocalizedStringResource = "Last result"
  static var description: IntentDescription? = IntentDescription("Reads back the last value the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and calculate once.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct ChipMathShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: SpeedsIntent(),
      phrases: ["Speeds and feeds in \(.applicationName)"],
      shortTitle: "Speeds and feeds",
      systemImageName: "dial.min"
    )
    AppShortcut(
      intent: LastResultIntent(),
      phrases: ["Last result in \(.applicationName)"],
      shortTitle: "Last result",
      systemImageName: "sparkles"
    )
  }
}
