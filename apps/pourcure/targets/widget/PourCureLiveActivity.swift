import SwiftUI
import WidgetKit

// 注意：macOS 26 SDK 里 ActivityKit 也能 import（canImport 为真），而 DynamicIsland /
// ActivityViewContext 那一套在 macOS 上编不过。所以这里必须用 `os(iOS)` 兜住，
// 不能只靠 canImport —— 否则 tools/card-render 在 macOS 上编同一份源码会直接报错。
#if os(iOS) && canImport(ActivityKit)
import ActivityKit
#endif

// Live Activity 卡片的内容视图：纯 SwiftUI，只吃标量参数。
// 刻意放在 `#if canImport(ActivityKit)` 之外 —— macOS 侧的像素渲染工具
// （tools/card-render）要编译同一份源码出图，扩展 target 仍然只编这一个文件，
// 不需要动 project.pbxproj。

struct PourCardContent: View {
  let stripLabel: String
  let accumulatedHours: Double
  let targetHours: Double
  let ready: Bool
  let pourName: String

  static let ink = Color(red: 0.910, green: 0.929, blue: 0.957)
  static let sub = Color(red: 0.545, green: 0.596, blue: 0.659)
  static let accent = Color(red: 0.302, green: 0.639, blue: 1.0)
  static let bg = Color(red: 0.055, green: 0.067, blue: 0.086)

  private var progress: Double {
    let t = max(targetHours, 0.001)
    return min(max(accumulatedHours / t, 0), 1)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        Text(ready ? "STRIP READY" : "STRIP TIME")
          .font(.system(size: 10, weight: .semibold))
          .tracking(1.0)
          .foregroundStyle(ready ? Self.accent : Self.sub)
        Spacer(minLength: 0)
        Text(pourName)
          .font(.system(size: 11, weight: .semibold))
          .lineLimit(1)
          .foregroundStyle(Self.sub)
      }

      Text(stripLabel)
        .font(.system(size: 24, weight: .bold, design: .rounded))
        .minimumScaleFactor(0.7)
        .lineLimit(1)
        .foregroundStyle(ready ? Self.accent : Self.ink)

      ProgressView(value: progress)
        .progressViewStyle(.linear)
        .tint(ready ? Self.accent : Self.sub)

      Text(String(format: "%.1f / %.0f h above 50 F", accumulatedHours, targetHours))
        .font(.system(size: 11))
        .foregroundStyle(Self.sub)
    }
    .padding(14)
  }
}

#if os(iOS) && canImport(ActivityKit)

// Live Activity：浇筑期间挂在锁屏 / 灵动岛上的「拆模倒计时」。
// 数据由主 App 通过 AiosShared 的 syncLiveActivity 推进来，这里只做展示。

@available(iOS 16.1, *)
struct PourLiveActivityView: View {
  let context: ActivityViewContext<PourCureActivityAttributes>

  var body: some View {
    PourCardContent(stripLabel: context.state.stripLabel,
                    accumulatedHours: context.state.accumulatedHours,
                    targetHours: context.state.targetHours,
                    ready: context.state.ready,
                    pourName: context.attributes.pourName)
      .activityBackgroundTint(PourCardContent.bg)
      .activitySystemActionForegroundColor(PourCardContent.ink)
  }
}

@available(iOS 16.1, *)
struct PourCureLiveActivity: Widget {
  var body: some WidgetConfiguration {
    ActivityConfiguration(for: PourCureActivityAttributes.self) { context in
      PourLiveActivityView(context: context)
    } dynamicIsland: { context in
      DynamicIsland {
        DynamicIslandExpandedRegion(.leading) {
          Text(context.state.ready ? "READY" : "STRIP")
            .font(.system(size: 10, weight: .semibold))
            .tracking(0.8)
            .foregroundStyle(context.state.ready ? PourCardContent.accent : PourCardContent.sub)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(String(format: "%.1f/%.0f h", context.state.accumulatedHours, context.state.targetHours))
            .font(.system(size: 11, weight: .semibold, design: .rounded))
            .foregroundStyle(PourCardContent.sub)
        }
        DynamicIslandExpandedRegion(.center) {
          Text(context.state.stripLabel)
            .font(.system(size: 18, weight: .bold, design: .rounded))
            .lineLimit(1)
            .foregroundStyle(context.state.ready ? PourCardContent.accent : PourCardContent.ink)
        }
        DynamicIslandExpandedRegion(.bottom) {
          Text(context.attributes.pourName)
            .font(.system(size: 11))
            .lineLimit(1)
            .foregroundStyle(PourCardContent.sub)
        }
      } compactLeading: {
        Image(systemName: context.state.ready ? "checkmark.circle.fill" : "timer")
          .foregroundStyle(context.state.ready ? PourCardContent.accent : PourCardContent.ink)
      } compactTrailing: {
        Text(String(format: "%.0f h", context.state.accumulatedHours))
          .font(.system(size: 12, weight: .semibold, design: .rounded))
          .foregroundStyle(context.state.ready ? PourCardContent.accent : PourCardContent.ink)
      } minimal: {
        Image(systemName: context.state.ready ? "checkmark.circle.fill" : "timer")
          .foregroundStyle(context.state.ready ? PourCardContent.accent : PourCardContent.ink)
      }
    }
  }
}

#endif
