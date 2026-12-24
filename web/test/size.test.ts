import { describe, expect, test } from 'vitest';
import { planVideo, videoSize } from '../src/lib/size';

const MB = 1024 * 1024;
const phone = { w: 1080, h: 1920, seconds: 60, size: 120 * MB };
describe('video chhoti karna', () => {
  test('phone ki khari video 720p ban jati hai', () => {
    expect(planVideo(phone, false, 25 * MB)).toEqual({ w: 720, h: 1280, bitrate: 1_800_000, same: false });
    expect(videoSize(phone, false, 25 * MB)).toBeLessThan(15 * MB);
  });
  test('HD 1080p rakhta hai aur zyada bara hota hai', () => {
    const plan = planVideo(phone, true, 100 * MB);
    expect(plan).toMatchObject({ w: 1080, h: 1920, same: false });
    expect(videoSize(phone, true, 100 * MB)!).toBeGreaterThan(videoSize(phone, false, 100 * MB)!);
  });
  test('lambi video server ki hadd ke andar rehti hai', () => {
    for (const seconds of [90, 200, 400]) expect(videoSize({ ...phone, seconds }, true, 25 * MB)!).toBeLessThan(25 * MB);
  });
  test('bohat lambi video nahi jati', () => expect(planVideo({ ...phone, seconds: 3600 }, false, 25 * MB)).toBe('long'));
  test('pehle se chhoti video dobara nahi banti', () => {
    expect(planVideo({ w: 640, h: 360, seconds: 20, size: 1.2 * MB }, false, 25 * MB)).toMatchObject({ same: true, w: 640, h: 360 });
  });
  test('size hamesha juft aur kabhi bara nahi hota', () => {
    const plan = planVideo({ w: 333, h: 501, seconds: 5, size: 30 * MB }, false, 25 * MB);
    expect(plan).toMatchObject({ w: 334, h: 502 });
  });
});
