// 三套设计系统：轮换使用，避免 30+ 个 App 看起来像同一家批量生产（4.3 防撞规则 2）
'use strict';

const dense = {
  id: 'dense',
  useFor: '工程/薪资/现场计算类（信息密度优先）',
  color: {
    bg: '#0E1116',
    surface: '#171C23',
    border: '#252D38',
    text: '#E8EDF4',
    muted: '#8B98A8',
    accent: '#4DA3FF',
    warn: '#FFB020',
    danger: '#FF5A5F',
    ok: '#38C172',
  },
  type: { display: 32, title: 20, body: 15, label: 12, mono: 'Menlo' },
  radius: { card: 10, chip: 6, button: 8 },
  space: { page: 16, gap: 10, row: 12 },
  density: 'compact',
};

const ledger = {
  id: 'ledger',
  useFor: '记录/健康/家居类（卡片与时间线优先）',
  color: {
    bg: '#FBF9F4',
    surface: '#FFFFFF',
    border: '#E6E1D6',
    text: '#1F1B16',
    muted: '#7A7266',
    accent: '#B4552A',
    warn: '#C98A1B',
    danger: '#B3261E',
    ok: '#3F7A4E',
  },
  type: { display: 34, title: 21, body: 16, label: 12, mono: 'Courier' },
  radius: { card: 16, chip: 999, button: 12 },
  space: { page: 20, gap: 14, row: 14 },
  density: 'comfortable',
};

const lite = {
  id: 'lite',
  useFor: '单工具/户外/换算类（大数字、一屏完成）',
  color: {
    bg: '#101418',
    surface: '#101418',
    border: '#2A3340',
    text: '#FFFFFF',
    muted: '#9AA6B4',
    accent: '#00D1A0',
    warn: '#FFCC00',
    danger: '#FF6B6B',
    ok: '#00D1A0',
  },
  type: { display: 56, title: 22, body: 16, label: 11, mono: 'Menlo' },
  radius: { card: 18, chip: 999, button: 14 },
  space: { page: 24, gap: 18, row: 16 },
  density: 'spacious',
};

// 水井/泵类专用：深水面蓝 + 铜橙强调，与 dense（钢蓝）、lite（绿）区分
const water = {
  id: 'water',
  useFor: '水系统/井泵/仪表类（剖面图 + 曲线优先）',
  color: {
    bg: '#0A1A24',
    surface: '#122C3A',
    border: '#1E4356',
    text: '#E9F4F7',
    muted: '#8FB0BD',
    accent: '#FF8A3D',
    warn: '#FFD166',
    danger: '#FF5D5D',
    ok: '#3DDC97',
  },
  type: { display: 34, title: 20, body: 15, label: 12, mono: 'Menlo' },
  radius: { card: 8, chip: 6, button: 8 },
  space: { page: 16, gap: 10, row: 12 },
  density: 'compact',
};

// 航空配载专用：夜航仪表深蓝 + 青蓝刻度，与 water（水蓝+铜橙）、dense（钢蓝）、lite（绿）区分
const sky = {
  id: 'sky',
  useFor: '航空/配载/图表类（包线图与数值卡同屏）',
  color: {
    bg: '#0B1220',
    surface: '#152033',
    border: '#24344B',
    text: '#E6EDF5',
    muted: '#8296AD',
    accent: '#35C2FF',
    warn: '#FFC24B',
    danger: '#FF6B6B',
    ok: '#55D6A0',
  },
  type: { display: 32, title: 19, body: 15, label: 11, mono: 'Menlo' },
  radius: { card: 12, chip: 999, button: 10 },
  space: { page: 16, gap: 12, row: 14 },
  density: 'compact',
};

const systems = { dense, ledger, lite, water, sky };

function getTokens(name) {
  const t = systems[name];
  if (!t) throw new Error(`未知设计系统：${name}（可选：${Object.keys(systems).join(' / ')}）`);
  return t;
}

module.exports = { systems, getTokens };
