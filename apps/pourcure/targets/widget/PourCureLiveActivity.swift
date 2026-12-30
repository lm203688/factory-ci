import SwiftUI
import WidgetKit

#if canImport(ActivityKit)
import ActivityKit

// Live Activity：浇筑期间挂在锁屏 / 灵动岛上的「拆模倒计时」。
// 数据由主 App 通过 AiosShared 的 syncLiveActivity 推进来，这里只做展示。

@available(iOS 16.1, *)
struct PourLiveActivityView: View {
  let context: ActivityViewContext<PourCureActivityAttributes>

  private var ink: Color { Color(red: 0.910, green: 0.929, blue: 0.957) }
  private var sub: Color { Color(red: 0.545, green: 0.596, blue: 0.659) }
  private var accent: Color { Color(red: 0.302, green: 0.639, blue: 1.0) }
  private var bg: Color { Color(red: 0.055, green: 0.067, blue: 0.086) }

  private var progress: Double {
    let t = max(context.state.targetHours, 0.001)
    return min(max(context.state.accumulatedHours / t, 0), 1)
  }

  var body: some View {
    VStack(alignment: .leading, spacing: 6) {
      HStack(spacing: 6) {
        Text(context.state.ready ? "STRIP READY" : "STRIP TIME")
          .font(.system(size: 10, weight: .semibold))
          .tracking(1.0)
          .foregroundStyle(context.state.ready ? accent : sub)
        Spacer(minLength: 0)
        Text(context.attributes.pourName)
          .font(.system(size: 11, weight: .semibold))
          .lineLimit(1)
          .foregroundStyle(sub)
      }

      Text(context.state.stripLabel)
        .font(.system(size: 24, weight: .bold, design: .rounded))
        .minimumScaleFactor(0.7)
        .lineLimit(1)
        .foregroundStyle(context.state.ready ? accent : ink)

      ProgressView(value: progress)
        .progressViewStyle(.linear)
        .tint(context.state.ready ? accent : sub)

      Text(String(format: "%.1f / %.0f h above 50 F", context.state.accumulatedHours, context.state.targetHours))
        .font(.system(size: 11))
        .foregroundStyle(sub)
    }
    .padding(14)
    .activityBackgroundTint(bg)
    .activitySystemActionForegroundColor(ink)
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
            .foregroundStyle(context.state.ready ? accent : sub)
        }
        DynamicIslandExpandedRegion(.trailing) {
          Text(String(format: "%.1f/%.0f h", context.state.accumulatedHours, context.state.targetHours))
            .font(.system(size: 11, weight: .semibold, design: .rounded))
            .foregroundStyle(sub)
        }
        DynamicIslandExpandedRegion(.center) {
          Text(context.state.stripLabel)
            .font(.system(size: 18, weight: .bold, design: .rounded))
            .lineLimit(1)
            .foregroundStyle(context.state.ready ? accent : ink)
        }
        DynamicIslandExpandedRegion(.bottom) {
          Text(context.attributes.pourName)
            .font(.system(size: 11))
            .lineLimit(1)
            .foregroundStyle(sub)
        }
      } compactLeading: {
        Image(systemName: context.state.ready ? "checkmark.circle.fill" : "timer")
          .foregroundStyle(context.state.ready ? accent : ink)
      } compactTrailing: {
        Text(String(format: "%.0f h", context.state.accumulatedHours))
          .font(.system(size: 12, weight: .semibold, design: .rounded))
          .foregroundStyle(context.state.ready ? accent : ink)
      } minimal: {
        Image(systemName: context.state.ready ? "checkmark.circle.fill" : "timer")
          .foregroundStyle(context.state.ready ? accent : ink)
      }
    }
  }

  private var ink: Color { Color(red: 0.910, green: 0.929, blue: 0.957) }
  private var sub: Color { Color(red: 0.545, green: 0.596, blue: 0.659) }
  private var accent: Color { Color(red: 0.302, green: 0.639, blue: 1.0) }
}
#endif
