/** Prints the computed stats for an export (dev check). npm run stats -- file.zip */
import { readFileSync } from 'node:fs';
import { computeCoverage, parseChat, readExport } from '../src/parser';
import { computeStats } from '../src/stats/computeStats';
const r = parseChat(readExport(new Uint8Array(readFileSync(process.argv[2]!))));
const t0 = performance.now();
const s = computeStats(computeCoverage(r.messages, undefined, r.createdTs));
console.log(`stats in ${(performance.now() - t0).toFixed(0)} ms`);
console.log(JSON.stringify({ ...s, members: s.members.slice(0, 6).map((m) => `${m.name} ${(m.share * 100).toFixed(1)}%`), night: { ...s.night, hours: s.night.hours.join(' ') } }, null, 1));
