import { unzipSync } from 'fflate';

/**
 * Turns an uploaded file (.txt, or the .zip iPhone makes) into chat text.
 * Works in the browser (Web Worker) and in Node.
 */
export function readExport(bytes: Uint8Array): string {
  const isZip = bytes[0] === 0x50 && bytes[1] === 0x4b; // "PK"
  if (!isZip) return decode(bytes);

  // Only inflate .txt entries; media in a "with media" export can be huge.
  const files = unzipSync(bytes, { filter: (f) => f.name.toLowerCase().endsWith('.txt') });
  const names = Object.keys(files).filter((n) => !n.startsWith('__MACOSX/'));
  const pick =
    names.find((n) => n.split('/').pop() === '_chat.txt') ??
    names.find((n) => /whatsapp chat/i.test(n)) ??
    names[0];
  if (!pick) throw new Error('This zip has no chat .txt file inside.');
  return decode(files[pick]!);
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes).replace(/^﻿/, '');
}
