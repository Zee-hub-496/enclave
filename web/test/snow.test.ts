import { expect, test } from 'vitest';
import { denseFor, flakesFor, flight, isWinter } from '../src/lib/snow';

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
test('canvas kabhi had se bara nahi, phone par bhi bareeki 1.5 tak', () => {
  for (const [w, h, ratio] of [[390, 800, 3], [1280, 860, 1], [2560, 1270, 1.5], [3840, 2160, 2]] as const) {
    const dense = denseFor(w, h, ratio);
    expect(dense).toBeLessThanOrEqual(Math.min(1.5, ratio));
    expect(w * h * dense * dense).toBeLessThanOrEqual(2_200_001);
  }
  expect(denseFor(1280, 860, 1)).toBe(1);
});
test('gola haath se nikal kar theek usi jagah lagta hai, raaste mein upar uthta hai', () => {
  const [from, to] = [{ x: 100, y: 700 }, { x: 900, y: 300 }];
  expect(flight(from, to, 0)).toEqual(from);
  expect(flight(from, to, 1)).toEqual(to);
  expect(flight(from, to, 0.5).y).toBeLessThan(500);
});
