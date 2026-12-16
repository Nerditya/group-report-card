import { describe, expect, it } from 'vitest';
import { grade, reportPages } from '../src/story/slides';

describe('report card', () => {
  it('small groups keep the friendly grade table', () => {
    expect([0, 1, 2, 3, 4].map((r) => grade(r, 5))).toEqual(['A+', 'A', 'A', 'A-', 'B+']);
  });
  it('big groups: one A+, everyone graded, last gets the bottom grade', () => {
    const g = Array.from({ length: 21 }, (_, r) => grade(r, 21));
    expect(g.filter((x) => x === 'A+')).toHaveLength(1);
    expect(g.at(-1)).toBe('C+');
    expect(g.every(Boolean)).toBe(true);
  });
  it('fits everyone on one card up to 21, then splits evenly over up to 3 pages', () => {
    expect(reportPages(21)).toEqual([{ from: 0, to: 21 }]);
    expect(reportPages(30)).toEqual([
      { from: 0, to: 15 },
      { from: 15, to: 30 },
    ]);
    const big = reportPages(200);
    expect(big).toHaveLength(3);
    expect(big.at(-1)!.to).toBe(63); // the rest are summed up as "+137 more"
  });
});

import { makeNameFn } from '../src/story/format';
describe('short names', () => {
  it('stay unique when first names clash', () => {
    const n = makeNameFn(false, ['Neha Kapoor', 'Neha 2', 'Neha', 'Rahul Sharma']);
    expect(['Neha Kapoor', 'Neha 2', 'Neha', 'Rahul Sharma'].map((x) => n(x, true))).toEqual(['Neha K.', 'Neha 2', 'Neha', 'Rahul']);
  });
});
