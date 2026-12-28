// KerfSheet (com.lixing.kerfsheet) — App Intent 参数层；排版、板数、出材率与纹理违规全在 JS 内核里算，本层只收参数并打开 App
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
struct SheetEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Sheet goods")
  static var defaultQuery = SheetQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct SheetQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [SheetEntity] {
    identifiers.map { SheetEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [SheetEntity] {
    ["4x8", "4x10", "5x5 Baltic birch", "49x97 MDF"].map { SheetEntity(id: $0) }
  }

  func defaultResult() async -> SheetEntity? { SheetEntity(id: "4x8") }
}

@available(iOS 16.0, *)
struct CutPieceEntity: AppEntity {
  static var typeDisplayRepresentation: TypeDisplayRepresentation = TypeDisplayRepresentation(name: "Part")
  static var defaultQuery = CutPieceQuery()

  let id: String

  var displayRepresentation: DisplayRepresentation {
    DisplayRepresentation(title: "\(id)")
  }
}

@available(iOS 16.0, *)
struct CutPieceQuery: EntityQuery {
  func entities(for identifiers: [String]) async throws -> [CutPieceEntity] {
    identifiers.map { CutPieceEntity(id: $0) }
  }

  func suggestedEntities() async throws -> [CutPieceEntity] {
    ["Base side 24x34.5", "Wall side 12x30", "Shelf 22.5x23.25", "Drawer side 10x5.5"].map { CutPieceEntity(id: $0) }
  }

  func defaultResult() async -> CutPieceEntity? { CutPieceEntity(id: "Base side 24x34.5") }
}

@available(iOS 16.0, *)
struct PackSheetIntent: AppIntent {
  static var title: LocalizedStringResource = "Lay out parts on sheet goods"
  static var description: IntentDescription? = IntentDescription(
    "Takes one part size, a quantity, a sheet and a kerf, and opens KerfSheet on the layout tab; sheet count, yield and grain violations are computed on device."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Part width, in")
  var partWidthIn: String

  @Parameter(title: "Part length, in")
  var partLengthIn: String

  @Parameter(title: "Quantity")
  var qty: String

  @Parameter(title: "Sheet, e.g. 4x8")
  var sheetKey: String

  @Parameter(title: "Kerf, e.g. standard")
  var kerfKey: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "PackSheetIntent", params: [
      "partWidthIn": partWidthIn,
      "partLengthIn": partLengthIn,
      "qty": qty,
      "sheetKey": sheetKey,
      "kerfKey": kerfKey,
    ])
    return .result(dialog: "Opening KerfSheet for \(qty) of \(partWidthIn) by \(partLengthIn). The packing math stays on this device.")
  }
}

@available(iOS 16.0, *)
struct SheetsForPartsIntent: AppIntent {
  static var title: LocalizedStringResource = "Sheets needed for these parts"
  static var description: IntentDescription? = IntentDescription(
    "Takes a part size and a quantity, and opens KerfSheet on the yield tab to read back how many sheets the parts actually take."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Part width, in")
  var partWidthIn: String

  @Parameter(title: "Part length, in")
  var partLengthIn: String

  @Parameter(title: "Quantity")
  var qty: String

  @Parameter(title: "Target yield, percent")
  var targetYieldPct: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "SheetsForPartsIntent", params: [
      "partWidthIn": partWidthIn,
      "partLengthIn": partLengthIn,
      "qty": qty,
      "targetYieldPct": targetYieldPct,
    ])
    return .result(dialog: "Opening KerfSheet to size \(qty) parts. Sheet count is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct KerfStripIntent: AppIntent {
  static var title: LocalizedStringResource = "Strips across a sheet"
  static var description: IntentDescription? = IntentDescription(
    "Takes the usable width, the strip width and the kerf, and opens KerfSheet so the strips per row are laid out with the kerf already counted."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Usable width, in")
  var usableWidthIn: String

  @Parameter(title: "Strip width, in")
  var partWidthIn: String

  @Parameter(title: "Kerf, in")
  var kerfIn: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "KerfStripIntent", params: [
      "usableWidthIn": usableWidthIn,
      "partWidthIn": partWidthIn,
      "kerfIn": kerfIn,
    ])
    return .result(dialog: "Opening KerfSheet for \(partWidthIn) in strips. The kerf spacing is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct GrainCheckIntent: AppIntent {
  static var title: LocalizedStringResource = "Can this part be rotated"
  static var description: IntentDescription? = IntentDescription(
    "Takes a part size and the grain axis, and opens KerfSheet so the rotation rule and any violation are shown against that part."
  )
  static var openAppWhenRun: Bool = true

  @Parameter(title: "Part length, in")
  var partLengthIn: String

  @Parameter(title: "Part width, in")
  var partWidthIn: String

  @Parameter(title: "Grain runs along")
  var grainAxis: String

  func perform() async throws -> some IntentResult & ProvidesDialog {
    AIOSStore.setPending(intent: "GrainCheckIntent", params: [
      "partLengthIn": partLengthIn,
      "partWidthIn": partWidthIn,
      "grainAxis": grainAxis,
    ])
    return .result(dialog: "Opening KerfSheet for \(partWidthIn) by \(partLengthIn) with grain along \(grainAxis). The rule check is computed on this device.")
  }
}

@available(iOS 16.0, *)
struct LastKerfSheetIntent: AppIntent {
  static var title: LocalizedStringResource = "Last cut list"
  static var description: IntentDescription? = IntentDescription("Reads back the sheet count and yield the app last calculated.")
  static var openAppWhenRun: Bool = false

  func perform() async throws -> some IntentResult & ProvidesDialog {
    guard let r = AIOSStore.result() else {
      return .result(dialog: "Nothing saved yet. Open the app and lay out one batch of parts.")
    }
    return .result(dialog: IntentDialog(stringLiteral: r.0.isEmpty ? r.1 : "\(r.0): \(r.1)"))
  }
}

@available(iOS 16.0, *)
struct KerfSheetShortcuts: AppShortcutsProvider {
  static var appShortcuts: [AppShortcut] {
    AppShortcut(
      intent: PackSheetIntent(),
      phrases: ["Lay out parts on sheet goods in \(.applicationName)"],
      shortTitle: "Lay out parts",
      systemImageName: "square.grid.3x3.fill"
    )
    AppShortcut(
      intent: SheetsForPartsIntent(),
      phrases: ["How many sheets for these parts in \(.applicationName)"],
      shortTitle: "Sheets needed",
      systemImageName: "rectangle.stack.fill"
    )
    AppShortcut(
      intent: LastKerfSheetIntent(),
      phrases: ["Last cut list in \(.applicationName)"],
      shortTitle: "Last cut list",
      systemImageName: "list.bullet.rectangle"
    )
  }
}
