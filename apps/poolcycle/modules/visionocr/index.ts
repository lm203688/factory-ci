import { requireNativeModule } from 'expo';

type Line = { text: string; confidence: number };
type ReadResult = { ok: boolean; reason?: string; lines?: Line[]; width?: number; height?: number };

type VisionOCRShape = {
  available: () => { camera: boolean; ocr: boolean };
  capture: () => Promise<ReadResult>;
  recognize: (uri: string) => Promise<ReadResult>;
};

let mod: VisionOCRShape | null = null;
try {
  mod = requireNativeModule<VisionOCRShape>('VisionOCR');
} catch {
  mod = null;
}

export function scannerStatus(): { camera: boolean; ocr: boolean } {
  try {
    if (mod) return mod.available();
  } catch {
    // fall through to the manual-entry path
  }
  return { camera: false, ocr: false };
}

export async function captureReadings(): Promise<ReadResult> {
  if (!mod) return { ok: false, reason: 'no-module' };
  try {
    return await mod.capture();
  } catch (e) {
    return { ok: false, reason: 'capture-failed' };
  }
}

export async function recognizePhoto(uri: string): Promise<ReadResult> {
  if (!mod) return { ok: false, reason: 'no-module' };
  try {
    return await mod.recognize(uri);
  } catch (e) {
    return { ok: false, reason: 'recognize-failed' };
  }
}
