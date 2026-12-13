// Spotlight 索引同步：kind 必须与 manifest.aiSurfaces.entities 一一对应（dwelling / appliance）
'use strict';

import { setSpotlightJson } from './aios';

/**
 * 每栋已保存的住宅是一个可检索对象：名字 + 服务容量 + 已用伏安。
 * 当前这一次计算也索引一条，方便从 Spotlight 直接回到这台房子的分项表。
 */
export function syncSpotlight({ dwellings, serviceAmps, totalVa } = {}) {
  const items = [];
  (dwellings || []).forEach((d) => {
    if (!d || !d.name) return;
    const parts = [];
    if (Number.isFinite(Number(d.recommendedService))) parts.push(d.recommendedService + ' A service');
    if (Number.isFinite(Number(d.totalVa))) parts.push(Math.round(Number(d.totalVa)) + ' VA');
    items.push({ kind: 'dwelling', id: String(d.id), summary: d.name + (parts.length ? ' · ' + parts.join(' · ') : '') });
  });
  const amps = Number(serviceAmps);
  const va = Number(totalVa);
  if (Number.isFinite(amps) && amps > 0 && Number.isFinite(va) && va > 0) {
    items.push({
      kind: 'appliance',
      id: 'current',
      summary: 'Current calc · ' + amps + ' A service · ' + Math.round(va) + ' VA',
    });
  }
  setSpotlightJson(items);
}
