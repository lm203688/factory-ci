/**
 * KerfSheet 内核 —— 板材开料排版、锯缝、纹理与出材率
 * 纯函数、无网络、无随机：同一输入必得同一排版，便于 golden 对账。
 *
 * 单位：全部为英寸（in）。分数由 UI 层换算，内核只接受十进制数。
 * 排版算法：NFDH（Next-Fit Decreasing Height）shelf 排版，带锯缝与修边补偿。
 *   - 排序：未旋转高度降序 → 宽度降序 → id 升序（保证确定性）
 *   - 每张板按行（shelf）铺放，行高 = 本行最高件；换行时 y += 行高 + kerf
 *   - 纹理约束：grain='length' / 'width' 的件禁止旋转；只有 grain='none' 允许旋转省料
 *   - 修边：可用区为 sheet - 2*trim，四周各让 trim
 */

export const IN = 1;

/** 常见板材规格（英寸） */
export const SHEET_PRESETS = {
  '4x8': { w: 48, h: 96, label: '4 x 8 ft plywood / MDF' },
  '4x10': { w: 48, h: 120, label: '4 x 10 ft' },
  '5x5': { w: 60, h: 60, label: '5 x 5 ft baltic birch' },
  '49x97': { w: 49, h: 97, label: '49 x 97 in metric MDF' },
  '30x84': { w: 30, h: 84, label: '30 x 84 in door blank' },
};

/** 锯缝预设（英寸，由毫米换算后取三位） */
export const KERF_PRESETS = {
  thin: 0.087, // 2.2 mm 薄锯
  standard: 0.126, // 3.2 mm 常规组合锯
  thick: 0.15, // 3.8 mm 台锯厚锯
  none: 0,
};

/** 常见柜体零件库（宽 × 高，英寸；均为切板尺寸，非成品尺寸） */
export const PART_LIBRARY = [
  { id: 'base-cabinet-side', w: 24, h: 34.5, note: '底柜侧板（含踢脚）' },
  { id: 'wall-cabinet-side', w: 12, h: 30, note: '吊柜侧板' },
  { id: 'base-shelf', w: 22.5, h: 23.25, note: '底柜层板（30 in 柜宽）' },
  { id: 'drawer-box-side', w: 10, h: 5.5, note: '抽屉侧板' },
  { id: 'toe-kick', w: 4.5, h: 30, note: '踢脚板' },
  { id: 'face-frame-rail', w: 2, h: 30, note: '门框竖梃' },
];

const EPS = 1e-9;

function round3(n) {
  return Math.round(n * 1000) / 1000;
}

/** 单件面积（in²） */
export function partArea(part) {
  if (!part || !(part.w > 0) || !(part.h > 0)) throw new Error('part 宽高必须为正');
  return part.w * part.h;
}

/** 可用区（扣四周修边） */
export function usableArea(sheet, trim = 0) {
  if (!sheet || !(sheet.w > 0) || !(sheet.h > 0)) throw new Error('板规格必须为正');
  const w = sheet.w - 2 * trim;
  const h = sheet.h - 2 * trim;
  if (w <= 0 || h <= 0) throw new Error('修边大于板面');
  return { w, h, area: w * h };
}

/** 一排能切几件：满足 n*w + (n-1)*kerf ≤ usableW 的最大 n */
export function stripsPerRow(usableW, partW, kerf = 0) {
  if (!(partW > 0)) throw new Error('件宽必须为正');
  if (partW > usableW + EPS) return 0;
  const n = Math.floor((usableW + kerf + EPS) / (partW + kerf));
  return n < 0 ? 0 : n;
}

/** 一条料能切几段（同上，沿长度方向） */
export function segmentsPerStrip(stripLen, partLen, kerf = 0) {
  return stripsPerRow(stripLen, partLen, kerf);
}

/** 合并相同规格（材料 + 宽高 + 纹理）的件，输出切割清单 */
export function mergeCutList(parts) {
  const map = new Map();
  for (const p of parts) {
    const key = [p.material || 'default', round3(p.w), round3(p.h), p.grain || 'none'].join('|');
    const qty = p.qty == null ? 1 : p.qty;
    if (map.has(key)) map.get(key).qty += qty;
    else
      map.set(key, {
        material: p.material || 'default',
        w: round3(p.w),
        h: round3(p.h),
        grain: p.grain || 'none',
        qty,
      });
  }
  return [...map.values()].sort(
    (a, b) => b.qty - a.qty || b.h - a.h || b.w - a.w || a.material.localeCompare(b.material)
  );
}

/** 切割清单总件数 */
export function totalPieces(cutList) {
  return cutList.reduce((s, x) => s + x.qty, 0);
}

function expandParts(parts) {
  const out = [];
  for (const p of parts) {
    const qty = p.qty == null ? 1 : Math.floor(p.qty);
    if (qty < 0) throw new Error('件数不能为负');
    if (!(p.w > 0) || !(p.h > 0)) throw new Error('件宽高必须为正');
    for (let i = 0; i < qty; i++) {
      out.push({
        id: `${p.id || 'p'}#${i + 1}`,
        w: p.w,
        h: p.h,
        grain: p.grain || 'none',
        material: p.material || 'default',
      });
    }
  }
  return out;
}

function sortForPacking(list) {
  return [...list].sort((a, b) => b.h - a.h || b.w - a.w || String(a.id).localeCompare(String(b.id)));
}

/**
 * 排版主函数。
 * @param {{sheet:{w:number,h:number}, parts:Array, kerf?:number, trim?:number, allowRotate?:boolean}} opts
 * @returns {{sheets:Array, stats:Object, unplaced:Array}}
 */
export function packSheets({ sheet, parts, kerf = KERF_PRESETS.standard, trim = 0, allowRotate = true }) {
  const usable = usableArea(sheet, trim);
  const queue = sortForPacking(expandParts(parts));

  const sheets = [];
  const unplaced = [];
  let cur = null;

  const openSheet = () => {
    cur = {
      index: sheets.length + 1,
      placements: [],
      area: round3(sheet.w * sheet.h),
      usedArea: 0,
      x: trim,
      y: trim,
      shelfH: 0,
    };
    sheets.push(cur);
  };

  const fitsWithinSheet = (pw, ph) => pw <= usable.w + EPS && ph <= usable.h + EPS;
  const fitsNow = (pw, ph) => cur.x + pw <= trim + usable.w + EPS && cur.y + ph <= trim + usable.h + EPS;

  for (const p of queue) {
    const orientations = [{ pw: p.w, ph: p.h, rotated: false }];
    if (allowRotate && p.grain === 'none' && Math.abs(p.w - p.h) > EPS) {
      orientations.push({ pw: p.h, ph: p.w, rotated: true });
    }
    const canEverFit = orientations.some((o) => fitsWithinSheet(o.pw, o.ph));
    if (!canEverFit) {
      unplaced.push({ id: p.id, w: p.w, h: p.h, grain: p.grain, material: p.material, reason: 'piece-larger-than-usable-sheet' });
      continue;
    }

    let placed = false;
    const put = (o) => {
      if (!fitsNow(o.pw, o.ph)) return false;
      cur.placements.push({
        id: p.id,
        x: round3(cur.x),
        y: round3(cur.y),
        w: round3(o.pw),
        h: round3(o.ph),
        rotated: o.rotated,
        grain: p.grain,
        material: p.material,
      });
      cur.x += o.pw + kerf;
      if (o.ph > cur.shelfH) cur.shelfH = o.ph;
      return true;
    };
    const ok = orientations.filter((o) => fitsWithinSheet(o.pw, o.ph));

    if (!cur) openSheet();
    // 1) 当前行能放（先不旋转，再旋转）
    for (const o of ok) if (put(o)) { placed = true; break; }
    // 2) 换行后再试
    if (!placed) {
      cur.y += cur.shelfH + kerf;
      cur.x = trim;
      cur.shelfH = 0;
      for (const o of ok) if (put(o)) { placed = true; break; }
    }
    // 3) 开新板再试
    if (!placed) {
      openSheet();
      for (const o of ok) if (put(o)) { placed = true; break; }
    }

    if (!placed) {
      unplaced.push({ id: p.id, w: p.w, h: p.h, grain: p.grain, material: p.material, reason: 'no-fit-after-row-break' });
    }
  }

  const usedSheets = sheets
    .filter((s) => s.placements.length > 0)
    .map((s, i) => ({
      index: i + 1,
      placements: s.placements,
      area: s.area,
      usedArea: round3(s.placements.reduce((a, q) => a + q.w * q.h, 0)),
    }));

  const partsArea = round3(queue.reduce((s, p) => s + p.w * p.h, 0));
  const placedArea = round3(usedSheets.reduce((s, x) => s + x.usedArea, 0));
  const sheetAreaTotal = round3(usedSheets.length * usable.area);

  return {
    sheets: usedSheets,
    stats: {
      sheetCount: usedSheets.length,
      partsTotal: queue.length,
      partsPlaced: queue.length - unplaced.length,
      partsArea,
      usableAreaPerSheet: round3(usable.area),
      placedArea,
      yieldPct: sheetAreaTotal > 0 ? round3((placedArea / sheetAreaTotal) * 100) : 0,
      wasteArea: round3(sheetAreaTotal - placedArea),
      kerf,
      trim,
    },
    unplaced,
  };
}

/** 出材率（占整板面积，含修边损耗） */
export function yieldPercent(placedArea, sheetAreaTotal) {
  if (sheetAreaTotal <= 0) return 0;
  return round3((placedArea / sheetAreaTotal) * 100);
}

/**
 * 反算板数：面积下界 ceil(件面积 / (可用面积 * 目标出材率))，与实际排版取大者
 */
export function sheetsNeeded({ sheet, parts, kerf = KERF_PRESETS.standard, trim = 0, targetYieldPct = 85 }) {
  const usable = usableArea(sheet, trim);
  const area = expandParts(parts).reduce((s, p) => s + p.w * p.h, 0);
  const lower = Math.max(1, Math.ceil(area / (usable.area * (targetYieldPct / 100)) - EPS));
  const packed = packSheets({ sheet, parts, kerf, trim });
  return { estimate: Math.max(lower, packed.stats.sheetCount), lowerBound: lower, packed: packed.stats.sheetCount };
}

/** 纹理违规：grain 非 none 的件被旋转过即违规 */
export function grainViolations(placements) {
  return placements.filter((p) => p.grain !== 'none' && p.rotated);
}

/** 单张板的余料块：行尾 + 板底两块，用于现场判断还能不能塞小件 */
export function offcutsOfSheet(sheetPlacements, sheet, trim = 0, kerf = KERF_PRESETS.standard) {
  const usable = usableArea(sheet, trim);
  const rows = [];
  for (const p of sheetPlacements) {
    let row = rows.find((r) => Math.abs(r.y - p.y) < 1e-6);
    if (!row) {
      row = { y: p.y, height: 0, rightEdge: trim };
      rows.push(row);
    }
    row.height = Math.max(row.height, p.h);
    row.rightEdge = Math.max(row.rightEdge, p.x + p.w + kerf);
  }
  const blocks = [];
  for (const r of rows) {
    const w = trim + usable.w - r.rightEdge;
    if (w > 1) blocks.push({ x: round3(r.rightEdge), y: round3(r.y), w: round3(w), h: round3(r.height), kind: 'row-tail' });
  }
  const bottomY = rows.length ? Math.max(...rows.map((r) => r.y + r.height + kerf)) : trim;
  const bottomH = trim + usable.h - bottomY;
  if (bottomH > 1) blocks.push({ x: trim, y: round3(bottomY), w: round3(usable.w), h: round3(bottomH), kind: 'bottom-remainder' });
  return blocks;
}

/** 把排版结果转成可打印切割步骤（按板、按行、左→右） */
export function cutSequence(sheets) {
  const steps = [];
  for (const s of sheets) {
    const rows = [...new Set(s.placements.map((p) => p.y))].sort((a, b) => a - b);
    for (const y of rows) {
      const row = s.placements.filter((p) => p.y === y).sort((a, b) => a.x - b.x);
      steps.push({ sheet: s.index, y, pieces: row.map((p) => ({ id: p.id, x: p.x, w: p.w, h: p.h, rotated: p.rotated })) });
    }
  }
  return steps;
}
