import type { DateOrder } from '../parser/types';
import type { Stats } from '../stats/computeStats';

export interface AnalyzeRequest {
  bytes: ArrayBuffer;
  dateOrder?: DateOrder;
}

export type Stage = 'reading' | 'parsing' | 'counting';
export type WorkerMessage = { progress: Stage } | AnalyzeResponse;

export type AnalyzeResponse =
  | { ok: false; error: string }
  | {
      ok: true;
      format: 'android' | 'iphone' | 'unknown';
      dateOrderAmbiguous: boolean;
      warnings: string[];
      totalMessages: number;
      tooFew: boolean;
      yearMessages: number;
      stats: Stats | null;
      ms: number;
    };

/** Runs parsing + stats in a Web Worker so the page stays responsive. */
export function analyze(req: AnalyzeRequest, onStage?: (s: Stage) => void): Promise<AnalyzeResponse> {
  return new Promise((resolve) => {
    const worker = new Worker(new URL('./analyze.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<WorkerMessage>) => {
      if ('progress' in e.data) return onStage?.(e.data.progress);
      resolve(e.data);
      worker.terminate();
    };
    worker.onerror = (e) => {
      resolve({ ok: false, error: e.message || 'Something went wrong reading this file.' });
      worker.terminate();
    };
    worker.postMessage(req, [req.bytes]);
  });
}
