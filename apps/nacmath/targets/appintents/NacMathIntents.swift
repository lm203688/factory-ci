// NacMath (com.lixing.nacmath) — App Intent parameter layer. All math lives in the JS kernel;
// this layer only collects numbers, writes them to the App Group and opens the app.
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
struct NacWireEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "NAC wire size")
  static var defaultQuery = NacWireQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id) AWG")
  }
}

@available(iOS 16.0, *)
struct NacWireQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [NacWireEntity] {
    identifiers.map { NacWireEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [NacWireEntity] {
    ["12", "14", "16", "18"].map { NacWireEntity(id: $0) }
  }

  func defaultResult() async -> NacWireEntity? { NacWireEntity(id: "14") }
}

@available(iOS 16.0, *)
struct CircuitIntent: AppIntent {
  static var title: LocalizedStringResource = "NAC drop"
  static var description: IntentDescription? = IntentDescription(
    "Takes the one-way run length and wire size, then opens NacMath. The voltage drop is computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Run length, feet")
  var feet: String

  @Parameter(title: "Wire size, AWG")
  var awg: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "CircuitIntent", params: ["feet": feet, "awg": awg])
    return .result(dialog: "Opening NacMath with that NAC run. The circuit math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct BatteryIntent: AppIntent {
  static var title: LocalizedStringResource = "Battery size"
  static var description: IntentDescription? = IntentDescription(
    "Takes the standby load and standby hours, then opens NacMath. Amp-hours are computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Standby load, milliamps")
  var standbyMa: String

  @Parameter(title: "Standby hours")
  var hours: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "BatteryIntent", params: ["standbyMa": standbyMa, "hours": hours])
    return .result(dialog: "Opening NacMath with that standby load.")
  }
}

@available(iOS 16.0, *)
struct LastNacIntent: AppIntent {
  static var title: LocalizedStringResource = "Last NAC reading"
  static var description: IntentDescription? = IntentDescription("Reads back the last value the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and run one circuit.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct NacMathShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: CircuitIntent(),
      phrases: ["NAC drop in \(.applicationName)"],
      shortTitle: "NAC drop",
      systemImageName: "bolt.horizontal"
    )
    AppShortcut(
      intent: LastNacIntent(),
      phrases: ["Last NAC reading in \(.applicationName)"],
      shortTitle: "Last reading",
      systemImageName: "battery.75"
    )
  }
}
