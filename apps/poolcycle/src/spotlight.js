// PoolCycle 的 Spotlight 实体：池体（PoolEntity）与测试记录（TestLogEntity）。
// 写入的是「当前可被搜索的记录」，原生侧先清空再重建，删掉的记录不会残留。
'use strict';

import { setSpotlightJson } from '../modules/aios-shared';

export function syncSpotlight({ pools, log } = {}) {
  const items = [];
  (pools || []).forEach((p) => {
    if (!p || !p.id) return;
    items.push({ kind: 'pool', id: p.id, summary: `${p.name} · ${p.gallons} gal · ${p.gpm} gpm` });
  });
  (log || []).slice(-5).forEach((l) => {
    if (!l || !l.id) return;
    items.push({
      kind: 'testlog',
      id: l.id,
      summary: `${l.name || 'Pool'} · FC ${l.freeChlorinePpm} · CYA ${l.cyaPpm} · target ${l.targetFc}`,
    });
  });
  return setSpotlightJson(items);
}

export default { syncSpotlight };
