// WeightBalance (com.lixing.weightbalance) — App Intent 参数层；重心、包线与烧油轨迹全在 JS 内核里算，本层只收参数并打开 App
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
struct AircraftEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Aircraft")
  static var defaultQuery = AircraftQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct AircraftQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [AircraftEntity] {
    identifiers.map { AircraftEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [AircraftEntity] { [] }

  func defaultResult() async -> AircraftEntity? { nil }
}

@available(iOS 16.0, *)
struct LoadSheetIntent: AppIntent {
  static var title: LocalizedStringResource = "Weight and balance for this load"
  static var description: IntentDescription? = IntentDescription(
    "Takes the empty weight, the people and the fuel, and opens WeightBalance; the loading sheet, CG and envelope check are computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Empty weight, lb")
  var emptyWeight: String

  @Parameter(title: "Empty weight arm, in")
  var emptyArm: String

  @Parameter(title: "Pilot weight, lb")
  var pilot: String

  @Parameter(title: "Front passenger weight, lb")
  var passenger: String

  @Parameter(title: "Baggage weight, lb")
  var baggage: String

  @Parameter(title: "Fuel, gallons")
  var fuelGal: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "LoadSheetIntent", params: [
      "emptyWeight": emptyWeight,
      "emptyArm": emptyArm,
      "pilot": pilot,
      "passenger": passenger,
      "baggage": baggage,
      "fuelGal": fuelGal,
    ])
    return .result(dialog: "Opening WeightBalance with \(pilot) lb pilot and \(fuelGal) gal. The CG math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct CgCheckIntent: AppIntent {
  static var title: LocalizedStringResource = "CG inside the envelope"
  static var description: IntentDescription? = IntentDescription(
    "Takes a total weight and a CG arm, and opens WeightBalance on the Envelope tab to place the point against the limits."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Total weight, lb")
  var weight: String

  @Parameter(title: "CG arm, in from the datum")
  var arm: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "CgCheckIntent", params: ["weight": weight, "arm": arm])
    return .result(dialog: "Opening WeightBalance for \(weight) lb at \(arm) in. The limit check is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct FuelBurnIntent: AppIntent {
  static var title: LocalizedStringResource = "CG after burning fuel"
  static var description: IntentDescription? = IntentDescription(
    "Takes the fuel load, and opens WeightBalance on the Fuel burn tab to trace where the CG sits as the tanks run down."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Fuel on board, gallons")
  var fuelGal: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "FuelBurnIntent", params: ["fuelGal": fuelGal])
    return .result(dialog: "Opening WeightBalance with \(fuelGal) gal. The burn trace is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct LastWeightBalanceIntent: AppIntent {
  static var title: LocalizedStringResource = "Last center of gravity"
  static var description: IntentDescription? = IntentDescription("Reads back the last CG the app calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and fill one load sheet.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct WeightBalanceShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: LoadSheetIntent(),
      phrases: ["Weight and balance for this load in \(.applicationName)"],
      shortTitle: "Load sheet",
      systemImageName: "scalemass.fill"
    )
    AppShortcut(
      intent: FuelBurnIntent(),
      phrases: ["CG after burning fuel in \(.applicationName)"],
      shortTitle: "Fuel burn",
      systemImageName: "fuelpump.fill"
    )
    AppShortcut(
      intent: LastWeightBalanceIntent(),
      phrases: ["Last center of gravity in \(.applicationName)"],
      shortTitle: "Last CG",
      systemImageName: "arrow.left.and.right"
    )
  }
}
