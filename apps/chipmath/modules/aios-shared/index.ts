import { requireNativeModule } from 'expo';

type AiosSharedShape = {
  setResult: (json: string) => boolean;
  setPending: (json: string) => boolean;
  takePending: () => string | null;
  clearResult: () => boolean;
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
