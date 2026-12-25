import { expect, test } from 'vitest';
import { LOCK_AFTERS, lockAfter, lockFails, waitAfter } from '../src/lib/local';
test('ghalat PIN: pehli do dafa intezar nahi, teesri par 5 s, phir double', () => {
  expect([0, 1, 2].map(waitAfter)).toEqual([0, 0, 0]);
  expect([3, 4, 5, 6].map(waitAfter)).toEqual([5_000, 10_000, 20_000, 40_000]);
});
test('intezar 5 minute se zyada nahi barhta', () => {
  expect(waitAfter(9)).toBe(300_000);
  expect(waitAfter(50)).toBe(300_000);
});
test('taale ki muddat: foran, 1, 5 aur 15 minute', () => {
  expect([...LOCK_AFTERS]).toEqual([0, 60_000, 300_000, 900_000]);
});
test('browser ke baghair purani muddat (1 minute) aur khali ginti', () => {
  expect(lockAfter.get()).toBe(60_000);
  expect(lockFails.get()).toEqual({ n: 0, until: 0 });
});
