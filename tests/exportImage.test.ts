import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { zipFiles } from '../src/story/exportImage';

describe('Save all zip', () => {
  it('holds every image, byte for byte, under its own name', async () => {
    const files = Array.from({ length: 11 }, (_, k) => new File([new Uint8Array([137, 80, 78, 71, k])], `group-report-card-${String(k + 1).padStart(2, '0')}.png`, { type: 'image/png' }));
    const zip = await zipFiles(files);
    expect(zip.type).toBe('application/zip');
    const out = unzipSync(new Uint8Array(await zip.arrayBuffer()));
    expect(Object.keys(out)).toHaveLength(11);
    expect([...out['group-report-card-07.png']!]).toEqual([137, 80, 78, 71, 6]);
  });
});
