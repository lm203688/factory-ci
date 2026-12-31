import SwiftUI
import WidgetKit

#if os(iOS) && canImport(ActivityKit)
import ActivityKit

/// AIOS 通用 Live Activity：锁屏卡片 + 灵动岛（展开 / 收起 / 极简）。
/// 数据由主 App 通过 `AiosShared.syncLiveActivity` 推进来，既不在这里取数据，也不在这里算数。
///
/// 不用 Live Activity 的 App 直接删掉本文件即可：`AiosWidget.swift` 里的注册处
/// 用 `#if os(iOS) && canImport(ActivityKit)` 兜住，删了也照样编译。

private let liveInk = Color(red: 0.910, green: 0.929, blue: 0.957)
private let liveSub = Color(red: 0.545, green: 0.596, blue: 0.659)
private let liveAccent = Color(red: 0.302, green: 0.639, blue: 1.0)
private let liveBg = Color(red: 0.055, green: 0.067, blue: 0.086)

@available(iOS 16.1, *)
struct AiosLiveActivityView: View {
  let context: ActivityViewContext<AiosLiveAttributes>

  private var clampProgress: Double {
    min(max(context.state.progress, 0), 1)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        Text(context.state.ready ? "READY" : "IN PROGRESS")
          .font(.system(size: 10, weight: .semibold))
          .tracking(1.0)
          .foregroundStyle(context.state.ready ? liveAccent : liveSub)
        Spacer(minLength: 0)
        Text(context.attributes.contextLabel)
          .font(.system(size: 11, weight: .semibold))
          .lineLimit(1)
          .foregroundStyle(liveSub)
      }

      Text(context.state.headline)
        .font(.system(size: 24, weight: .bold, design: .rounded))
        .minimumScaleFactor(0.7)
        .lineLimit(1)
        .foregroundStyle(context.state.ready ? liveAccent : liveInk)

      ProgressView(value: clampProgress)
        .progressViewStyle(.linear)
        .tint(context.state.ready ? liveAccent : liveSub)

      if !context.state.footnote.isEmpty {
        Text(context.state.footnote)
          .font(.system(size: 11))
          .foregroundStyle(liveSub)
      }
    }
    .padding(14)
    .activityBackgroundTint(liveBg)
    .activitySystemActionForegroundColor(liveInk)
  }
}

@available(iOS 16.1, *)
struct AiosLiveActivityWidget: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: AiosLiveAttributes.self) { context in
      AiosLiveActivityView(context: context)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(context.state.ready ? "READY" : "LIVE")
            .font(.system(size: 10, weight: .semibold))
            .tracking(0.8)
            .foregroundStyle(context.state.ready ? liveAccent : liveSub)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(String(format: "%.0f%%", min(max(context.state.progress, 0), 1) * 100))
            .font(.system(size: 11, weight: .semibold, design: .rounded))
            .foregroundStyle(liveSub)
        }
        DynamicIslandExpandedRegion(.center) {
          Text(context.state.headline)
            .font(.system(size: 18, weight: .bold, design: .rounded))
            .lineLimit(1)
            .minimumScaleFactor(0.7)
            .foregroundStyle(context.state.ready ? liveAccent : liveInk)
        }
        DynamicIslandExpandedRegion(.bottom) {
          Text(context.state.footnote.isEmpty ? context.attributes.contextLabel : context.state.footnote)
            .font(.system(size: 11))
            .lineLimit(1)
            .foregroundStyle(liveSub)
        }
      } compactLeading: {
        Image(systemName: context.state.ready ? "checkmark.circle.fill" : "timer")
          .foregroundStyle(context.state.ready ? liveAccent : liveInk)
      } compactTrailing: {
        Text(String(format: "%.0f%%", min(max(context.state.progress, 0), 1) * 100))
          .font(.system(size: 12, weight: .semibold, design: .rounded))
          .foregroundStyle(context.state.ready ? liveAccent : liveInk)
      } minimal: {
        Image(systemName: context.state.ready ? "checkmark.circle.fill" : "timer")
          .foregroundStyle(context.state.ready ? liveAccent : liveInk)
      }
    }
  }
}
#endif
