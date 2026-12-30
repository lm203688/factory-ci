import SwiftUI
import WidgetKit
import AppIntents

// PourCure 小组件：把主 App 写进 App Group 的最近一次浇筑快照显示出来。
// 数据键与 aios-shared 的 setResult 对齐（"aios.result"），value 已经是人话结论，
// 小组件不做任何 ACI 计算——算错的代价太高，计算只留在 JS 内核一处。

private var appGroup: String {
  var id = Bundle.main.bundleIdentifier ?? ""
  if id.hasSuffix(".widget") { id = String(id.dropLast(".widget".count)) }
  return "group." + id
}

struct PourEntry: TimelineEntry {
  let date: Date
  let title: String
  let value: String
  let caption: String
  let hasData: Bool
}

struct PourProvider: TimelineProvider {
  func placeholder(in context: Context) -> PourEntry {
    PourEntry(date: Date(), title: "Garage slab", value: "READY", caption: "Strip ready", hasData: true)
  }

  func getSnapshot(in context: Context, completion: @escaping (PourEntry) -> Void) {
    completion(read())
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<PourEntry>) -> Void) {
    // 结论是「到点没到点」，主 App 每次改数都会 reload；这里每小时再自兜一次
    let next = Calendar.current.date(byAdding: .hour, value: 1, to: Date()) ?? Date().addingTimeInterval(3600)
    completion(Timeline(entries: [read()], policy: .after(next)))
  }

  private func read() -> PourEntry {
    guard let d = UserDefaults(suiteName: appGroup),
          let raw = d.string(forKey: "aios.result"),
          let data = raw.data(using: .utf8),
          let obj = (try? JSONSerialization.jsonObject(with: data)) as? [String: Any] else {
      return PourEntry(date: Date(), title: "", value: "", caption: "", hasData: false)
    }
    return PourEntry(
      date: Date(),
      title: obj["title"] as? String ?? "Pour",
      value: obj["value"] as? String ?? "—",
      caption: obj["caption"] as? String ?? "",
      hasData: true
    )
  }
}

struct PourWidgetView: View {
  var entry: PourEntry

  private var ink: Color { Color(red: 0.910, green: 0.929, blue: 0.957) }
  private var sub: Color { Color(red: 0.545, green: 0.596, blue: 0.659) }
  private var accent: Color { Color(red: 0.302, green: 0.639, blue: 1.0) }
  private var bg: Color { Color(red: 0.055, green: 0.067, blue: 0.086) }

  var body: some View {
    VStack(alignment: .leading, spacing: 4) {
      Text("STRIP TIME")
        .font(.system(size: 9, weight: .semibold))
        .tracking(1.0)
        .foregroundStyle(sub)

      if entry.hasData {
        Text(entry.value)
          .font(.system(size: 26, weight: .bold, design: .rounded))
          .minimumScaleFactor(0.6)
          .lineLimit(2)
          .foregroundStyle(entry.value.uppercased().contains("READY") ? accent : ink)
        Text(entry.title)
          .font(.system(size: 12, weight: .semibold))
          .lineLimit(1)
          .foregroundStyle(ink)
        Text(entry.caption)
          .font(.system(size: 10))
          .lineLimit(2)
          .foregroundStyle(sub)
      } else {
        Text("No pour yet")
          .font(.system(size: 20, weight: .bold, design: .rounded))
          .foregroundStyle(ink)
        Text("Open PourCure and log a placement")
          .font(.system(size: 10))
          .lineLimit(2)
          .foregroundStyle(sub)
      }
      Spacer(minLength: 0)
    }
    .frame(maxWidth: .infinity, alignment: .leading)
    .padding(12)
    .containerBackground(bg, for: .widget)
  }
}

// 控制中心按钮：开始一次浇筑 → 打开 App 的 Pour 页（App 自己落盘起始时刻）
@available(iOS 18.0, *)
struct StartPourControlIntent: AppIntent {
  static var title: LocalizedStringResource = "Start a pour"
  static var openAppWhenRun: Bool = true

  func perform() async throws -> some IntentResult {
    return .result()
  }
}

@available(iOS 18.0, *)
struct StartPourControl: ControlWidget {
  var body: some ControlWidgetConfiguration {
    StaticControlConfiguration(kind: "com.lixing.pourcure.control.startpour") {
      ControlWidgetButton(action: StartPourControlIntent()) {
        Label("Start pour", systemImage: "timer")
      }
    }
    .displayName("Start a pour")
    .description("Opens PourCure at the pour screen so the strip clock starts.")
  }
}

@main
struct PourCureWidgetBundle: WidgetBundle {
  @WidgetBundleBuilder
  var body: some Widget {
    PourCureStatusWidget()
    if #available(iOS 16.1, *) {
      PourCureLiveActivity()
    }
    if #available(iOS 18.0, *) {
      StartPourControl()
    }
  }
}

struct PourCureStatusWidget: Widget {
  let kind = "PourCureStatus"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: PourProvider()) { entry in
      PourWidgetView(entry: entry)
    }
    .configurationDisplayName("Strip time")
    .description("Shows when the last pour reaches its strip hours above 50 F.")
    .supportedFamilies([.systemSmall])
  }
}
