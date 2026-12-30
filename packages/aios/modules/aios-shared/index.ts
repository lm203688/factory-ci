import { requireNativeModule } from 'expo';

type AiosSharedShape = {
  setResult: (json: string) => boolean;
  setPending: (json: string) => boolean;
  takePending: () => string | null;
  clearResult: () => boolean;
  setSpotlight: (json: string) => boolean;
  clearSpotlight: () => boolean;
  syncLiveActivity: (json: string) => boolean;
  endLiveActivity: () => boolean;
};

let mod: AiosSharedShape | null = null;
try {
  mod = requireNativeModule<AiosSharedShape>('AiosShared');
} catch {
  mod = null;
}

export type AiosResult = { title: string; value: string; caption?: string };

/** 主 App 算完后写一条结果给小组件；失败时静默（无原生模块 = 模拟器/网页预览） */
export function publishResult(result: AiosResult): boolean {
  if (!mod) return false;
  try {
    return mod.setResult(JSON.stringify(result));
  } catch {
    return false;
  }
}

export function publishPending(params: Record<string, unknown>): boolean {
  if (!mod) return false;
  try {
    return mod.setPending(JSON.stringify(params));
  } catch {
    return false;
  }
}

export function takePending(): Record<string, unknown> | null {
  if (!mod) return null;
  try {
    const raw = mod.takePending();
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function clearResult(): boolean {
  if (!mod) return false;
  try {
    return mod.clearResult();
  } catch {
    return false;
  }
}

/** 把当前可被 Spotlight 搜到的记录压成 JSON 交给原生落索引；失败静默 */
export function setSpotlightJson(items: unknown[]): boolean {
  if (!mod) return false;
  try {
    return mod.setSpotlight(JSON.stringify(items));
  } catch {
    return false;
  }
}

export function clearSpotlightJson(): boolean {
  if (!mod) return false;
  try {
    return mod.clearSpotlight();
  } catch {
    return false;
  }
}

/**
 * 实时活动（锁屏 / 灵动岛）要显示的内容。
 * 只放「已经算好的结论」——数值、文案都在 JS 内核算完再送过来，原生侧不做任何业务计算。
 */
export type AiosLiveState = {
  /** 左上角小标题，例：「Garage slab」「Tank 3」 */
  contextLabel: string;
  /** 主数值，锁屏最大号那一行，例：「2026-12-29 19:00」 */
  headline: string;
  /** 0…1；没有进度感的功能传 0 */
  progress?: number;
  /** 脚注，例：「17.6 / 12 h above 50 F」 */
  footnote?: string;
  /** 是否已达成目标 */
  ready?: boolean;
};

/** 启动或更新锁屏 / 灵动岛；失败静默（无原生模块 = 模拟器/网页预览） */
export function syncLiveActivity(state: AiosLiveState): boolean {
  if (!mod) return false;
  try {
    return mod.syncLiveActivity(JSON.stringify(state));
  } catch {
    return false;
  }
}

export function endLiveActivity(): boolean {
  if (!mod) return false;
  try {
    return mod.endLiveActivity();
  } catch {
    return false;
  }
}
