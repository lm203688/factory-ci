// SprayRate (com.lixing.sprayrate) — App Intent 参数层；GPA、压力换算、罐数与混配顺序全在 JS 内核里算，本层只收参数并打开 App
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
struct NozzleEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Spray tip")
  static var defaultQuery = NozzleQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct NozzleQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [NozzleEntity] {
    identifiers.map { NozzleEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [NozzleEntity] {
    ["01 orange", "02 green", "03 yellow", "04 violet", "05 blue", "06 red"].map { NozzleEntity(id: $0) }
  }

  func defaultResult() async -> NozzleEntity? { NozzleEntity(id: "04 violet") }
}

@available(iOS 16.0, *)
struct SprayMixEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Tank mix")
  static var defaultQuery = SprayMixQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct SprayMixQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [SprayMixEntity] {
    identifiers.map { SprayMixEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [SprayMixEntity] {
    ["AMS + glyphosate + COC", "AMS + 2,4-D amine", "Atrazine + COC", "Clethodim + AMS"].map { SprayMixEntity(id: $0) }
  }

  func defaultResult() async -> SprayMixEntity? { SprayMixEntity(id: "AMS + glyphosate + COC") }
}

@available(iOS 16.0, *)
struct GpaForNozzleIntent: AppIntent {
  static var title: LocalizedStringResource = "GPA from the tip I have"
  static var description: IntentDescription? = IntentDescription(
    "Takes a tip code, running pressure, nozzle spacing and ground speed, and opens SprayRate on the nozzle tab with the gallons per acre already worked out on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Nozzle, e.g. 04")
  var nozzleKey: String

  @Parameter(title: "Pressure, psi")
  var psi: String

  @Parameter(title: "Nozzle spacing, in")
  var spacingIn: String

  @Parameter(title: "Ground speed, mph")
  var mph: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "GpaForNozzleIntent", params: [
      "nozzleKey": nozzleKey,
      "psi": psi,
      "spacingIn": spacingIn,
      "mph": mph,
    ])
    return .result(dialog: "Opening SprayRate for a \(nozzleKey) tip at \(psi) psi and \(mph) mph. The rate math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct SpeedForRateIntent: AppIntent {
  static var title: LocalizedStringResource = "Speed to hit a target GPA"
  static var description: IntentDescription? = IntentDescription(
    "Takes a target gallons per acre, a tip code and a nozzle spacing, and opens SprayRate so the ground speed that hits that rate is shown against the tip you actually have."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Target GPA")
  var targetGpa: String

  @Parameter(title: "Nozzle, e.g. 04")
  var nozzleKey: String

  @Parameter(title: "Nozzle spacing, in")
  var spacingIn: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "SpeedForRateIntent", params: [
      "targetGpa": targetGpa,
      "nozzleKey": nozzleKey,
      "spacingIn": spacingIn,
    ])
    return .result(dialog: "Opening SprayRate to hold \(targetGpa) GPA with a \(nozzleKey) tip. Speed and pressure are computed on this device.")
  }
}

@available(iOS 16.0, *)
struct TankCoverageIntent: AppIntent {
  static var title: LocalizedStringResource = "Acres in this tank"
  static var description: IntentDescription? = IntentDescription(
    "Takes the tank size, the target rate and the acres ahead, and opens SprayRate to show how far one tank reaches, how many loads the job takes and what to top up."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Tank size, gal")
  var tankGal: String

  @Parameter(title: "Target GPA")
  var targetGpa: String

  @Parameter(title: "Acres to spray")
  var acresToSpray: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "TankCoverageIntent", params: [
      "tankGal": tankGal,
      "targetGpa": targetGpa,
      "acresToSpray": acresToSpray,
    ])
    return .result(dialog: "Opening SprayRate for \(acresToSpray) acres out of a \(tankGal) gallon tank at \(targetGpa) GPA.")
  }
}

@available(iOS 16.0, *)
struct MixOrderIntent: AppIntent {
  static var title: LocalizedStringResource = "Order to add these products"
  static var description: IntentDescription? = IntentDescription(
    "Takes the products going in the tank, and opens SprayRate on the mix tab with the jar-test call and the add-in order already resolved."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Products, comma separated")
  var products: String

  @Parameter(title: "Jar test if unsure")
  var jarTest: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "MixOrderIntent", params: [
      "products": products,
      "jarTest": jarTest,
    ])
    return .result(dialog: "Opening SprayRate for \(products). The mixing order and any jar test flag are worked out on this device.")
  }
}

@available(iOS 16.0, *)
struct LastSprayRateIntent: AppIntent {
  static var title: LocalizedStringResource = "Last spray rate"
  static var description: IntentDescription? = IntentDescription("Reads back the rate and tip the app last calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and check one tip against the boom.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct SprayRateShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: GpaForNozzleIntent(),
      phrases: ["Check my spray rate in \(.applicationName)"],
      shortTitle: "GPA from tip",
      systemImageName: "drop.fill"
    )
    AppShortcut(
      intent: SpeedForRateIntent(),
      phrases: ["Speed to hit the spray rate in \(.applicationName)"],
      shortTitle: "Speed for GPA",
      systemImageName: "speedometer"
    )
    AppShortcut(
      intent: LastSprayRateIntent(),
      phrases: ["Last spray rate in \(.applicationName)"],
      shortTitle: "Last rate",
      systemImageName: "gauge.with.dots.needle.bottom.50percent"
    )
  }
}
