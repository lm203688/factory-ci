// ConduitMath (com.lixing.conduitmath) — App Intent 参数层；几何全在 JS 内核里算，本层只收参数并打开 App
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
struct ConduitSizeEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Conduit size")
  static var defaultQuery = ConduitSizeQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct ConduitSizeQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [ConduitSizeEntity] {
    identifiers.map { ConduitSizeEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [ConduitSizeEntity] { [] }

  func defaultResult() async -> ConduitSizeEntity? { nil }
}

@available(iOS 16.0, *)
struct OffsetIntent: AppIntent {
  static var title: LocalizedStringResource = "Offset marks"
  static var description: IntentDescription? = IntentDescription(
    "Collects the rise and bend angle and opens ConduitMath; the mark spacing is computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Offset rise, inch")
  var rise: String

  @Parameter(title: "Bend angle, degrees")
  var theta: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "OffsetIntent", params: ["rise": rise, "theta": theta])
    return .result(dialog: "Opening ConduitMath with your offset. The geometry stays on this device.")
  }
}

@available(iOS 16.0, *)
struct StubIntent: AppIntent {
  static var title: LocalizedStringResource = "90 stub mark"
  static var description: IntentDescription? = IntentDescription(
    "Collects the stub length and opens ConduitMath; the mark is computed on device from the shoe radius."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Stub length, inch")
  var target: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "StubIntent", params: ["target": target])
    return .result(dialog: "Opening ConduitMath with your stub length.")
  }
}

@available(iOS 16.0, *)
struct LastMarkIntent: AppIntent {
  static var title: LocalizedStringResource = "Last mark"
  static var description: IntentDescription? = IntentDescription("Reads back the last value the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and lay out one bend.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct ConduitMathShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: OffsetIntent(),
      phrases: ["Offset marks in \(.applicationName)"],
      shortTitle: "Offset marks",
      systemImageName: "arrow.turn.up.right"
    )
    AppShortcut(
      intent: LastMarkIntent(),
      phrases: ["Last mark in \(.applicationName)"],
      shortTitle: "Last mark",
      systemImageName: "ruler"
    )
  }
}
