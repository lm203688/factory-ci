// 本机存储：单键快照，无账号无网络（红线：noAccount / noBackend）
'use strict';

const AsyncStorage = require('@react-native-async-storage/async-storage').default;

const KEY = 'overtimeexact:v1';
const EMPTY = { jobs: [], shifts: [], activeJobId: null };

async function loadState() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return { ...EMPTY };
    const parsed = JSON.parse(raw);
    return {
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      shifts: Array.isArray(parsed.shifts) ? parsed.shifts : [],
      activeJobId: parsed.activeJobId || null,
    };
  } catch (e) {
    return { ...EMPTY };
  }
}

async function saveState(state) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    // 存储失败不阻断计算；下次进入会显示未保存
  }
}

module.exports = { loadState, saveState };
