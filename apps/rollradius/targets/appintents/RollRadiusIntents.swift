// RollRadius (com.lixing.rollradius) — App Intent 参数层；几何全在 JS 内核里算，本层只收参数并打开 App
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
struct TireSizeEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Tire size")
  static var defaultQuery = TireSizeQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct TireSizeQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [TireSizeEntity] {
    identifiers.map { TireSizeEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [TireSizeEntity] { [] }

  func defaultResult() async -> TireSizeEntity? { nil }
}

@available(iOS 16.0, *)
struct RollingRadiusIntent: AppIntent {
  static var title: LocalizedStringResource = "Rolling radius"
  static var description: IntentDescription? = IntentDescription(
    "Takes the tire size code and opens RollRadius; revs per mile and the rolling diameter are computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Tire size")
  var size: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "RollingRadiusIntent", params: ["size": size])
    return .result(dialog: "Opening RollRadius with \(size). The math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct SpeedErrorIntent: AppIntent {
  static var title: LocalizedStringResource = "Speed error"
  static var description: IntentDescription? = IntentDescription(
    "Takes the OEM and new tire size and opens RollRadius; the speedometer error is computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "OEM size")
  var oldSize: String

  @Parameter(title: "New size")
  var newSize: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "SpeedErrorIntent", params: ["oldSize": oldSize, "newSize": newSize])
    return .result(dialog: "Opening RollRadius to compare \(oldSize) with \(newSize).")
  }
}

@available(iOS 16.0, *)
struct LastRadiusIntent: AppIntent {
  static var title: LocalizedStringResource = "Last revs per mile"
  static var description: IntentDescription? = IntentDescription("Reads back the last value the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and enter one tire size.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct RollRadiusShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: RollingRadiusIntent(),
      phrases: ["Rolling radius in \(.applicationName)"],
      shortTitle: "Rolling radius",
      systemImageName: "circle.dashed"
    )
    AppShortcut(
      intent: LastRadiusIntent(),
      phrases: ["Last revs per mile in \(.applicationName)"],
      shortTitle: "Last revs",
      systemImageName: "speedometer"
    )
  }
}
