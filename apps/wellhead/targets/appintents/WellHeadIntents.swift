// WellHead (com.lixing.wellhead) — App Intent 参数层；扬程、工况点与启停次数全在 JS 内核里算，本层只收参数并打开 App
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
struct WellSetupEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Well setup")
  static var defaultQuery = WellSetupQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct WellSetupQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [WellSetupEntity] {
    identifiers.map { WellSetupEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [WellSetupEntity] { [] }

  func defaultResult() async -> WellSetupEntity? { nil }
}

@available(iOS 16.0, *)
struct WellTdhIntent: AppIntent {
  static var title: LocalizedStringResource = "Well total dynamic head"
  static var description: IntentDescription? = IntentDescription(
    "Takes the pumping level, the rise and the switch pressure, and opens WellHead; total dynamic head and the operating point are computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Pumping water level, ft")
  var pumpingLevel: String

  @Parameter(title: "Rise to the discharge point, ft")
  var rise: String

  @Parameter(title: "Pressure switch setting, psi")
  var pressure: String

  @Parameter(title: "Pump series: p10, p15, p20, p25, p35, p50, p75, p100 or p120")
  var pumpId: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "WellTdhIntent", params: [
      "pumpingLevel": pumpingLevel,
      "rise": rise,
      "pressure": pressure,
      "pumpId": pumpId,
    ])
    return .result(dialog: "Opening WellHead at \(pumpingLevel) ft with a \(pressure) psi switch. The head math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct PumpSuggestionIntent: AppIntent {
  static var title: LocalizedStringResource = "Pump flow for this head"
  static var description: IntentDescription? = IntentDescription(
    "Takes the pumping level and the demand, and opens WellHead on the Flow tab to show which series and flow this system settles at."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Pumping water level, ft")
  var pumpingLevel: String

  @Parameter(title: "Demand, gallons per minute")
  var demand: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "PumpSuggestionIntent", params: ["pumpingLevel": pumpingLevel, "demand": demand])
    return .result(dialog: "Opening WellHead for \(demand) gpm at \(pumpingLevel) ft. The curve intersection is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct TankCyclesIntent: AppIntent {
  static var title: LocalizedStringResource = "Pressure tank starts per hour"
  static var description: IntentDescription? = IntentDescription(
    "Takes a tank size and switch settings, and opens WellHead on the Tank tab to show drawdown and starts per hour."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Tank volume, gallons")
  var tankGal: String

  @Parameter(title: "Cut-in pressure, psi")
  var cutIn: String

  @Parameter(title: "Cut-out pressure, psi")
  var cutOut: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "TankCyclesIntent", params: ["tankGal": tankGal, "cutIn": cutIn, "cutOut": cutOut])
    return .result(dialog: "Opening WellHead for a \(tankGal) gal tank on \(cutIn)–\(cutOut) psi. Cycling is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct LastWellHeadIntent: AppIntent {
  static var title: LocalizedStringResource = "Last well head"
  static var description: IntentDescription? = IntentDescription("Reads back the last total dynamic head the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and enter one well.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct WellHeadShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: WellTdhIntent(),
      phrases: ["Well head for my pump in \(.applicationName)"],
      shortTitle: "Well head",
      systemImageName: "drop.fill"
    )
    AppShortcut(
      intent: TankCyclesIntent(),
      phrases: ["Tank starts per hour in \(.applicationName)"],
      shortTitle: "Tank cycling",
      systemImageName: "gauge"
    )
    AppShortcut(
      intent: LastWellHeadIntent(),
      phrases: ["Last well head in \(.applicationName)"],
      shortTitle: "Last head",
      systemImageName: "square.stack.3d.up"
    )
  }
}
