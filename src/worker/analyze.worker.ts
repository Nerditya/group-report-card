/// <reference lib="webworker" />
import { computeCoverage, parseChat, readExport } from '../parser';
import { computeStats } from '../stats/computeStats';
import type { AnalyzeRequest, AnalyzeResponse, Stage } from './analyze';

const stage = (progress: Stage) => (self as unknown as DedicatedWorkerGlobalScope).postMessage({ progress });

self.onmessage = async (e: MessageEvent<AnalyzeRequest>) => {
  const t0 = performance.now();
  let res: AnalyzeResponse;
  try {
    stage('reading');
    const text = readExport(new Uint8Array(e.data.bytes));
    stage('parsing');
    const r = parseChat(text, { dateOrder: e.data.dateOrder });
    if (r.messages.length === 0) {
      res = { ok: false, error: "We couldn't find any messages in this file. Make sure it's the .txt or .zip from Export chat." };
    } else {
      stage('counting');
      const cov = computeCoverage(r.messages, undefined, r.createdTs);
      res = {
        ok: true,
        format: r.format,
        dateOrderAmbiguous: r.dateOrderAmbiguous,
        warnings: r.warnings,
        totalMessages: r.messages.length,
        tooFew: cov.tooFew,
        yearMessages: cov.yearMessages.length,
        stats: cov.tooFew ? null : computeStats(cov),
        ms: Math.round(performance.now() - t0),
      };
    }
  } catch (err) {
    res = { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  (self as unknown as DedicatedWorkerGlobalScope).postMessage(res);
};
