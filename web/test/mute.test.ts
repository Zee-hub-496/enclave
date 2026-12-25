import { expect, test } from 'vitest';
import { endedMutes, muteFrom, muteList, mutedNow, nextMuteEnd } from '../src/lib/mute';
const now = 1_000_000;
test('mute ka chunao: 8 ghante ya hafta abhi se, hamesha ke liye true', () => {
  expect(muteFrom(8 * 3_600_000, now)).toBe(now + 8 * 3_600_000);
  expect(muteFrom(null, now)).toBe(true);
});
test('abhi khamosh: hamesha wala haan, muddat baqi ho to haan, guzar gayi to nahi', () => {
  expect(mutedNow(true, now)).toBe(true);
  expect(mutedNow(now + 1, now)).toBe(true);
  expect(mutedNow(now - 1, now)).toBe(false);
  expect(mutedNow(undefined, now)).toBe(false);
});
test('muddat guzri hui chats milti hain, hamesha wali kabhi nahi', () => {
  expect(endedMutes({ a: true, b: now - 5, c: now + 5 }, now)).toEqual(['b']);
});
test('agla mute sab se pehle khatam hone wala, waqt wala na ho to null', () => {
  expect(nextMuteEnd({ a: true, b: now + 500, c: now + 100 }, now)).toBe(now + 100);
  expect(nextMuteEnd({ a: true }, now)).toBeNull();
});
test('server ke liye fehrist: hamesha wala sirf naam, waqt wala naam aur waqt', () => {
  expect(muteList({ a: true, b: now + 9 })).toEqual(['a', ['b', now + 9]]);
});
