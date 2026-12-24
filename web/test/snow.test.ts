import { expect, test } from 'vitest';
import { flakesFor, isWinter } from '../src/lib/snow';

test('barf sirf December, January aur February mein', () => {
  const on = Array.from({ length: 12 }, (_, m) => isWinter(new Date(2026, m, 15).getTime()));
  expect(on.map((w, m) => (w ? m + 1 : 0)).filter(Boolean)).toEqual([1, 2, 12]);
  expect(isWinter(new Date(2026, 10, 30, 23, 59).getTime())).toBe(false);
  expect(isWinter(new Date(2026, 11, 1).getTime())).toBe(true);
  expect(isWinter(new Date(2027, 1, 28, 23, 59).getTime())).toBe(true);
  expect(isWinter(new Date(2027, 2, 1).getTime())).toBe(false);
});
test('flakes ki hadd: chhoti screen par kam, bari par bhi 70 se zyada nahi', () => {
  expect(flakesFor(390, 800)).toBe(26);
  expect(flakesFor(1280, 860)).toBeGreaterThan(40);
  expect(flakesFor(3840, 2160)).toBe(70);
});
