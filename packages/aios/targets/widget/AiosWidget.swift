import SwiftUI
import WidgetKit

/**
 * AIOS 通用小组件：只读 App Group 里的 "aios.result" JSON（{title, value, caption}），
 * 主 App 每次算完通过 AiosShared 模块写入并刷新时间线。
 * 不在这里做任何业务计算，避免和内核出现两套口径。
 */

private let appGroupKey = "aios.result"

struct AiosResult: Codable {
    var title: String
    var value: String
    var caption: String?
}

private func readResult() -> AiosResult? {
    var bundleId = Bundle.main.bundleIdentifier ?? ""
    if bundleId.hasSuffix(".widget") { bundleId = String(bundleId.dropLast(".widget".count)) }
    guard let defaults = UserDefaults(suiteName: "group." + bundleId),
          let raw = defaults.string(forKey: appGroupKey),
          let data = raw.data(using: .utf8) else { return nil }
    return try? JSONDecoder().decode(AiosResult.self, from: data)
}

struct AiosEntry: TimelineEntry {
    let date: Date
    let result: AiosResult?
}

struct AiosProvider: TimelineProvider {
    func placeholder(in context: Context) -> AiosEntry {
        AiosEntry(date: Date(), result: AiosResult(title: "Ready", value: "—", caption: "Open the app"))
    }

    func getSnapshot(in context: Context, completion: @escaping (AiosEntry) -> Void) {
        completion(AiosEntry(date: Date(), result: readResult()))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<AiosEntry>) -> Void) {
        let entry = AiosEntry(date: Date(), result: readResult())
        completion(Timeline(entries: [entry], policy: .never))
    }
}

struct AiosWidgetView: View {
    var entry: AiosEntry

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(entry.result?.title ?? "No result yet")
                .font(.caption)
                .foregroundStyle(.secondary)
            Text(entry.result?.value ?? "—")
                .font(.system(size: 30, weight: .bold, design: .rounded))
                .minimumScaleFactor(0.5)
            if let caption = entry.result?.caption, !caption.isEmpty {
                Text(caption)
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                    .lineLimit(2)
            }
        }
        .containerBackground(.fill.tertiary, for: .widget)
    }
}

struct AiosWidget: Widget {
    let kind: String = "AiosWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind, provider: AiosProvider()) { entry in
            AiosWidgetView(entry: entry)
        }
        .configurationDisplayName("Latest result")
        .description("Shows the last value your app calculated.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}

@main
struct AiosWidgetBundle: WidgetBundle {
    var body: some Widget {
        AiosWidget()
        // 实时活动与小组件共用同一个扩展：ActivityKit 在 iOS 16.1 才有，
        // 删掉 targets/widget/AiosLiveActivity.swift 后这里会自动退回只剩 AiosWidget。
        #if canImport(ActivityKit)
        if #available(iOS 16.1, *) {
            AiosLiveActivityWidget()
        }
        #endif
    }
}
