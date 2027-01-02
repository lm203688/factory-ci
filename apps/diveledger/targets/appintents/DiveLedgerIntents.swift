// DiveLedger (com.lixing.diveledger) — App Intent 参数层；NDL、残余氮、水面间隔、飞行间隔全在 JS 内核里算，本层只收参数并打开 App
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
struct DivePlanEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Dive plan")
  static var defaultQuery = DivePlanQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct DivePlanQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [DivePlanEntity] {
    identifiers.map { DivePlanEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [DivePlanEntity] {
    ["18 m / 40 min", "30 m / 20 min", "12 m / 50 min", "40 m / 8 min"].map { DivePlanEntity(id: $0) }
  }

  func defaultResult() async -> DivePlanEntity? { DivePlanEntity(id: "18 m / 40 min") }
}

@available(iOS 16.0, *)
struct DiveSiteEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Dive site")
  static var defaultQuery = DiveSiteQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct DiveSiteQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [DiveSiteEntity] {
    identifiers.map { DiveSiteEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [DiveSiteEntity] {
    ["Local quarry (fresh)", "Shore reef (salt)", "Wreck (salt)", "Training pool (fresh)"].map { DiveSiteEntity(id: $0) }
  }

  func defaultResult() async -> DiveSiteEntity? { DiveSiteEntity(id: "Shore reef (salt)") }
}

@available(iOS 16.0, *)
struct NdlForDepthIntent: AppIntent {
  static var title: LocalizedStringResource = "No-stop limit for a depth"
  static var description: IntentDescription? = IntentDescription(
    "Takes a depth, a gradient factor preset and the water type, and opens DiveLedger with the no-stop limit already worked out by the ZHL-16C model on this device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Depth, metres")
  var depthM: String

  @Parameter(title: "Gradient factor, e.g. 100/100")
  var preset: String

  @Parameter(title: "Salt water")
  var salt: Bool

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "NdlForDepthIntent", params: [
      "depthM": depthM,
      "preset": preset,
      "salt": salt ? "salt" : "fresh",
    ])
    return .result(dialog: "Opening DiveLedger for \(depthM) metres. The no-stop limit is computed on this device, not looked up.")
  }
}

@available(iOS 16.0, *)
struct ResidualNdlIntent: AppIntent {
  static var title: LocalizedStringResource = "What is left after the last dive"
  static var description: IntentDescription? = IntentDescription(
    "Takes the first dive and the surface interval, and opens DiveLedger with the residual nitrogen and the no-stop limit left for the next dive."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "First dive depth, metres")
  var firstDepthM: String

  @Parameter(title: "First dive time, minutes")
  var firstMinutes: String

  @Parameter(title: "Surface interval, minutes")
  var surfaceIntervalMin: String

  @Parameter(title: "Next dive depth, metres")
  var nextDepthM: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "ResidualNdlIntent", params: [
      "firstDepthM": firstDepthM,
      "firstMinutes": firstMinutes,
      "surfaceIntervalMin": surfaceIntervalMin,
      "nextDepthM": nextDepthM,
    ])
    return .result(dialog: "Opening DiveLedger to carry the nitrogen from \(firstMinutes) minutes at \(firstDepthM) metres through a \(surfaceIntervalMin) minute surface interval.")
  }
}

@available(iOS 16.0, *)
struct FlightCountdownIntent: AppIntent {
  static var title: LocalizedStringResource = "When can I fly"
  static var description: IntentDescription? = IntentDescription(
    "Takes how many dives were done today and whether any of them needed decompression, and opens DiveLedger on the flight interval."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Dives today")
  var divesToday: String

  @Parameter(title: "Any decompression dive")
  var decoDive: Bool

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "FlightCountdownIntent", params: [
      "divesToday": divesToday,
      "decoDive": decoDive ? "yes" : "no",
    ])
    return .result(dialog: "Opening DiveLedger for the surface interval before flying after \(divesToday) dives today.")
  }
}

@available(iOS 16.0, *)
struct GasNeededIntent: AppIntent {
  static var title: LocalizedStringResource = "Air for this dive"
  static var description: IntentDescription? = IntentDescription(
    "Takes a surface air consumption rate, an average depth, a bottom time and a tank size, and opens DiveLedger with the litres needed and the reserve included."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "SAC, litres per minute")
  var sac: String

  @Parameter(title: "Average depth, metres")
  var avgDepthM: String

  @Parameter(title: "Bottom time, minutes")
  var minutes: String

  @Parameter(title: "Tank, litres")
  var tankLitres: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "GasNeededIntent", params: [
      "sac": sac,
      "avgDepthM": avgDepthM,
      "minutes": minutes,
      "tankLitres": tankLitres,
    ])
    return .result(dialog: "Opening DiveLedger for \(minutes) minutes at \(avgDepthM) metres with a \(tankLitres) litre tank.")
  }
}

@available(iOS 16.0, *)
struct LastNdlIntent: AppIntent {
  static var title: LocalizedStringResource = "Last no-stop limit"
  static var description: IntentDescription? = IntentDescription("Reads back the limit and depth the app last worked out.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and plan one dive.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0) at \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct DiveLedgerShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: NdlForDepthIntent(),
      phrases: ["Check my no-stop limit in \(.applicationName)"],
      shortTitle: "No-stop limit",
      systemImageName: "timer"
    )
    AppShortcut(
      intent: FlightCountdownIntent(),
      phrases: ["When can I fly in \(.applicationName)"],
      shortTitle: "Flight interval",
      systemImageName: "airplane.departure"
    )
    AppShortcut(
      intent: LastNdlIntent(),
      phrases: ["Last no-stop limit in \(.applicationName)"],
      shortTitle: "Last limit",
      systemImageName: "gauge.with.dots.needle.bottom.50percent"
    )
  }
}
