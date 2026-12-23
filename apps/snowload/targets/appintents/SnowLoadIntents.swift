// SnowLoad (com.lixing.snowload) — App Intent 参数层；雪载全在 JS 内核里算，本层只收参数并打开 App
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
struct GroundLoadEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Ground snow load")
  static var defaultQuery = GroundLoadQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct GroundLoadQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [GroundLoadEntity] {
    identifiers.map { GroundLoadEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [GroundLoadEntity] { [] }

  func defaultResult() async -> GroundLoadEntity? { nil }
}

@available(iOS 16.0, *)
struct SnowLoadIntent: AppIntent {
  static var title: LocalizedStringResource = "Balanced snow load"
  static var description: IntentDescription? = IntentDescription(
    "Takes the ground snow load in psf and opens SnowLoad; the balanced roof load is computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Ground snow load, psf")
  var pg: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "SnowLoadIntent", params: ["pg": pg])
    return .result(dialog: "Opening SnowLoad with \(pg) psf on the ground. The math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct DriftHeightIntent: AppIntent {
  static var title: LocalizedStringResource = "Drift height"
  static var description: IntentDescription? = IntentDescription(
    "Takes the ground load and the upwind fetch and opens SnowLoad on the drift tab."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Ground snow load, psf")
  var pg: String

  @Parameter(title: "Upwind fetch, ft")
  var fetch: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "DriftHeightIntent", params: ["pg": pg, "fetch": fetch])
    return .result(dialog: "Opening SnowLoad for a \(fetch) ft fetch at \(pg) psf.")
  }
}

@available(iOS 16.0, *)
struct LastSnowLoadIntent: AppIntent {
  static var title: LocalizedStringResource = "Last balanced load"
  static var description: IntentDescription? = IntentDescription("Reads back the last value the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and enter one ground load.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct SnowLoadShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: SnowLoadIntent(),
      phrases: ["Balanced snow load in \(.applicationName)"],
      shortTitle: "Snow load",
      systemImageName: "snowflake"
    )
    AppShortcut(
      intent: LastSnowLoadIntent(),
      phrases: ["Last balanced load in \(.applicationName)"],
      shortTitle: "Last load",
      systemImageName: "square.stack.3d.up"
    )
  }
}
