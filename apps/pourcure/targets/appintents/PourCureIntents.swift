// PourCure (com.lixing.pourcure) — App Intent parameter layer.
// Every number (strip hours, cure days, placement temperature) is computed by the JS kernel on device.
// This layer only collects parameters and hands them to the app through the App Group, mirroring AiosSharedModule.
import AppIntents
import Foundation

private enum AIOSStore {
  static var appGroup: String {
    var id = Bundle.main.bundleIdentifier ?? ""
    if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
    return "group." + id
  }

  // Without the app-group entitlement fall back to standard (Intent and app share the same bundle/process).
  static func defaults() -> UserDefaults? { UserDefaults(suiteName: appGroup) ?? UserDefaults.standard }

  static func setPending(_ params: [String: Any]) {
    guard let data = try? JSONSerialization.data(withJSONObject: params),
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

// MARK: - Entities

@available(iOS 16.0, *)
struct PourElementEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Concrete element")
  static var defaultQuery = PourElementQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(PourElementEntity.label(for: id))")
  }

  static func label(for id: String) -> String {
    switch id {
    case "wall": return "Wall"
    case "column": return "Column"
    case "beamSide": return "Beam side"
    case "archCenter": return "Arch center"
    case "joistSoffit": return "Joist soffit"
    case "oneWaySlab": return "One-way slab"
    default: return id
    }
  }
}

@available(iOS 16.0, *)
struct PourElementQuery: EntityQuery {
  static let all = ["wall", "column", "beamSide", "archCenter", "joistSoffit", "oneWaySlab"]

  func entities(for identifiers: [String]) async throws -> [PourElementEntity] {
    identifiers.map { PourElementEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [PourElementEntity] {
    PourElementQuery.all.map { PourElementEntity(id: $0) }
  }

  func defaultResult() async -> PourElementEntity? { PourElementEntity(id: "oneWaySlab") }
}

@available(iOS 16.0, *)
struct SpanBandEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Span")
  static var defaultQuery = SpanBandQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct SpanBandQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [SpanBandEntity] {
    identifiers.map { SpanBandEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [SpanBandEntity] {
    ["under 10 ft", "10 to 20 ft", "over 20 ft"].map { SpanBandEntity(id: $0) }
  }

  func defaultResult() async -> SpanBandEntity? { SpanBandEntity(id: "10 to 20 ft") }
}

@available(iOS 16.0, *)
struct CementTypeEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Cement type")
  static var defaultQuery = CementTypeQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct CementTypeQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [CementTypeEntity] {
    identifiers.map { CementTypeEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [CementTypeEntity] {
    ["Type I", "Type II", "Type III"].map { CementTypeEntity(id: $0) }
  }

  func defaultResult() async -> CementTypeEntity? { CementTypeEntity(id: "Type I") }
}

// MARK: - Intents

@available(iOS 16.0, *)
struct StripHoursIntent: AppIntent {
  static var title: LocalizedStringResource = "Strip hours for a concrete element"
  static var description: IntentDescription? = IntentDescription(
    "Takes the element type and the clear span, and opens PourCure on the Pour tab with those values loaded; the strip hours come from the 50 F accumulated-hours table computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Element")
  var element: PourElementEntity

  @Parameter(title: "Clear span, ft")
  var spanFt: Double

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending([
      "element": element.id,
      "spanFt": spanFt,
    ])
    return .result(dialog: "Opening PourCure for a \(PourElementEntity.label(for: element.id).lowercased()), \(spanFt) ft span. Strip hours are computed on this device.")
  }
}

@available(iOS 16.0, *)
struct CureDaysIntent: AppIntent {
  static var title: LocalizedStringResource = "Cure days to reach strength"
  static var description: IntentDescription? = IntentDescription(
    "Takes a strength target, a cement type and the cure temperature, and opens PourCure on the Verdict tab so the curing days per Table 8.8 are read back on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Strength, percent of f'c")
  var strengthPct: Double

  @Parameter(title: "Cement type")
  var cementType: CementTypeEntity

  @Parameter(title: "Cure temperature, F")
  var cureTempF: Double

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending([
      "strengthPct": strengthPct,
      "cementType": cementType.id,
      "tempF": cureTempF,
    ])
    return .result(dialog: "Opening PourCure for \(strengthPct) percent of f'c at \(cureTempF) F. Curing days are computed on this device.")
  }
}

@available(iOS 16.0, *)
struct PlacementTempIntent: AppIntent {
  static var title: LocalizedStringResource = "Concrete temperature as placed"
  static var description: IntentDescription? = IntentDescription(
    "Takes the air temperature and the smallest cross-section dimension, and opens PourCure on the Pour tab so the as-placed and as-mixed limits for that section are shown on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Air temperature, F")
  var airTempF: Double

  @Parameter(title: "Smallest dimension, in")
  var minDimIn: Double

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending([
      "tempF": airTempF,
      "minDimIn": minDimIn,
    ])
    return .result(dialog: "Opening PourCure for \(airTempF) F air and a \(minDimIn) in section. The placement limits are looked up on this device.")
  }
}

@available(iOS 16.0, *)
struct LastPourVerdictIntent: AppIntent {
  static var title: LocalizedStringResource = "Last pour verdict"
  static var description: IntentDescription? = IntentDescription(
    "Reads back the strip or cure result the app last calculated, without opening the app."
  )
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and enter one pour.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct PourCureShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: StripHoursIntent(),
      phrases: ["Strip hours for a pour in \(.applicationName)"],
      shortTitle: "Strip hours",
      systemImageName: "ruler.fill"
    )
    AppShortcut(
      intent: CureDaysIntent(),
      phrases: ["Cure days for a pour in \(.applicationName)"],
      shortTitle: "Cure days",
      systemImageName: "calendar.badge.clock"
    )
    AppShortcut(
      intent: PlacementTempIntent(),
      phrases: ["Concrete temperature as placed in \(.applicationName)"],
      shortTitle: "Placement temp",
      systemImageName: "thermometer.medium"
    )
    AppShortcut(
      intent: LastPourVerdictIntent(),
      phrases: ["Last pour verdict in \(.applicationName)"],
      shortTitle: "Last verdict",
      systemImageName: "checkmark.seal.fill"
    )
  }
}
