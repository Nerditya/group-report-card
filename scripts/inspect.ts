/**
 * Step 0 check on real exports. Prints only what the brief asks for: members,
 * message counts, first/last dates (plus format, warnings and 2026 coverage). No message text.
 *   npm run inspect -- path/to/chat.txt path/to/other.zip
 */
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { computeCoverage, displayName, parseChat, readExport } from '../src/parser';

const fmt = (ts: number | null | undefined) => (ts == null ? '—' : new Date(ts).toISOString().slice(0, 16).replace('T', ' '));

for (const file of process.argv.slice(2)) {
  const t0 = performance.now();
  const r = parseChat(readExport(new Uint8Array(readFileSync(file))));
  const ms = performance.now() - t0;
  const cov = computeCoverage(r.messages, undefined, r.createdTs);
  const kinds = { text: 0, media: 0, deleted: 0 };
  for (const m of r.messages) kinds[m.kind]++;

  console.log(`\n=== ${basename(file)} ===`);
  console.log(`format ${r.format} · date order ${r.dateOrder}${r.dateOrderAmbiguous ? ' (AMBIGUOUS: would ask user)' : ''} · parsed in ${ms.toFixed(0)} ms`);
  console.log(`messages ${r.messages.length} (text ${kinds.text}, media ${kinds.media}, deleted ${kinds.deleted}) · system lines skipped ${r.systemCount}`);
  console.log(`first ${fmt(r.messages[0]?.ts)} · last ${fmt(r.messages.at(-1)?.ts)}`);
  console.log(`2026: ${cov.yearMessages.length} messages, ${fmt(cov.firstTs)} → ${fmt(cov.lastTs)}` +
    (cov.label ? ` · label "Your export covers ${cov.label}"` : cov.createdThisYear ? ` · group created ${fmt(r.createdTs)}, export complete` : ' · full year') +
    (cov.tooFew ? ' · TOO FEW (<300)' : '') + (cov.likelyCapped ? ' · likely Android 40k cap' : ''));
  console.log(`members (${r.members.length}):`);
  for (const m of r.members) console.log(`  ${String(m.messageCount).padStart(7)}  ${displayName(m.name)}`);
  for (const w of r.warnings) console.log(`  ⚠ ${w}`);
}
