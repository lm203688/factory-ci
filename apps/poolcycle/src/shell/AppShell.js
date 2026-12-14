// 通用四屏外壳：由 manifest 驱动，任何新 App 只换 manifest + 内核，不重写骨架
'use strict';

const React = require('react');
const { View, Text, Pressable, ScrollView, SafeAreaView } = require('react-native');
const { getTokens } = require('./tokens');

function useTokens(designSystem) {
  return getTokens(designSystem || 'dense');
}

function Header({ title, sub, t }) {
  return React.createElement(
    View,
    { style: { paddingHorizontal: t.space.page, paddingTop: 12, paddingBottom: 8 } },
    React.createElement(Text, { style: { color: t.color.text, fontSize: t.type.title, fontWeight: '700' } }, title),
    sub
      ? React.createElement(
          Text,
          { style: { color: t.color.muted, fontSize: t.type.label, marginTop: 4 } },
          sub
        )
      : null
  );
}

function ToolChips({ tools, activeId, onSelect, t }) {
  return React.createElement(
    ScrollView,
    { horizontal: true, showsHorizontalScrollIndicator: false, style: { paddingLeft: t.space.page } },
    tools.map((tool) =>
      React.createElement(
        Pressable,
        {
          key: tool.id,
          onPress: () => onSelect(tool.id),
          style: {
            marginRight: t.space.gap,
            paddingVertical: 8,
            paddingHorizontal: 14,
            borderRadius: t.radius.chip,
            backgroundColor: activeId === tool.id ? t.color.accent : t.color.surface,
            borderWidth: 1,
            borderColor: activeId === tool.id ? t.color.accent : t.color.border,
          },
        },
        React.createElement(
          Text,
          {
            style: {
              color: activeId === tool.id ? '#0B0F14' : t.color.text,
              fontSize: t.type.label,
              fontWeight: '600',
            },
          },
          tool.name
        )
      )
    )
  );
}

// 单个工具屏：输入区 / 结果区 / 免责 三段的通用骨架；具体工具覆盖 renderInput / renderResult
function ToolScreen({ tool, t, renderInput, renderResult }) {
  return React.createElement(
    ScrollView,
    { style: { flex: 1 }, contentContainerStyle: { padding: t.space.page, paddingBottom: 48 } },
    React.createElement(Text, { style: { color: t.color.text, fontSize: t.type.title, fontWeight: '700' } }, tool.name),
    React.createElement(
      Text,
      { style: { color: t.color.muted, fontSize: t.type.label, marginTop: 4, marginBottom: 16 } },
      tool.subtitle || tool.id
    ),
    React.createElement(
      View,
      {
        style: {
          backgroundColor: t.color.surface,
          borderColor: t.color.border,
          borderWidth: 1,
          borderRadius: t.radius.card,
          padding: t.space.row,
          marginBottom: t.space.gap,
        },
      },
      renderInput ? renderInput(tool, t) : React.createElement(Text, { style: { color: t.color.muted } }, '输入区待接')
    ),
    React.createElement(
      View,
      {
        style: {
          backgroundColor: t.color.surface,
          borderColor: t.color.border,
          borderWidth: 1,
          borderRadius: t.radius.card,
          padding: t.space.row,
        },
      },
      renderResult ? renderResult(tool, t) : React.createElement(Text, { style: { color: t.color.muted } }, '结果区待接')
    ),
    React.createElement(
      Text,
      { style: { color: t.color.muted, fontSize: t.type.label, marginTop: t.space.gap, lineHeight: 18 } },
      tool.disclaimer || '估算工具，结果以权威来源为准。'
    )
  );
}

function AppShell({ manifest, renderInput, renderResult }) {
  const t = useTokens(manifest.designSystem);
  const tools = manifest.tools || [];
  const [activeId, setActiveId] = React.useState(tools.length ? tools[0].id : null);
  const active = tools.find((x) => x.id === activeId) || tools[0];

  return React.createElement(
    SafeAreaView,
    { style: { flex: 1, backgroundColor: t.color.bg } },
    React.createElement(Header, { title: manifest.displayName, sub: manifest.jobToBeDone, t: t }),
    tools.length > 1
      ? React.createElement(ToolChips, { tools: tools, activeId: active && active.id, onSelect: setActiveId, t: t })
      : null,
    active ? React.createElement(ToolScreen, { tool: active, t: t, renderInput: renderInput, renderResult: renderResult }) : null
  );
}

module.exports = { AppShell, useTokens };
