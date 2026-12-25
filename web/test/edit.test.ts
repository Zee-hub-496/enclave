import { expect, test } from 'vitest';
import { BLANK, changed, clampRect, dragCorner, editedName, fit, FULL, moveRect, outSize, turn, turnedSize, turnPoint, turnRect, type Edit } from '../src/lib/edit';
test('ghumana: chaurai aur unchai badal jati hain, chaar dafa mein wapas wohi', () => {
  expect(turnedSize(4000, 3000, 1)).toEqual({ w: 3000, h: 4000 });
  expect(turnedSize(4000, 3000, 2)).toEqual({ w: 4000, h: 3000 });
  let e: Edit = { turns: 0, crop: { x: 0.1, y: 0.2, w: 0.3, h: 0.4 }, marks: [{ kind: 'label', text: 'hi', colour: '#fff', size: 0.1, at: [0.25, 0.75] }] };
  for (let i = 0; i < 4; i++) e = turn(e);
  expect(e.turns).toBe(0);
  expect(e.crop.x).toBeCloseTo(0.1);
  expect(e.crop.w).toBeCloseTo(0.3);
  expect((e.marks[0] as { at: number[] }).at[0]).toBeCloseTo(0.25);
});
test('ghumana: upar-baayein kona upar-daayein chala jata hai, aur katne ka dabba sath', () => {
  expect(turnPoint([0, 0])).toEqual([1, 0]);
  expect(turnPoint([1, 1])).toEqual([0, 1]);
  const r = turnRect({ x: 0, y: 0, w: 0.5, h: 0.25 });
  expect(r.x).toBeCloseTo(0.75);
  expect(r).toMatchObject({ y: 0, w: 0.25, h: 0.5 });
});
test('dabbe mein poora: lambi tasveer unchai se, chauri chaurai se', () => {
  expect(fit(1000, 2000, 400, 400)).toEqual({ s: 0.2, x: 100, y: 0, w: 200, h: 400 });
  expect(fit(2000, 1000, 400, 400)).toMatchObject({ x: 0, y: 100, w: 400, h: 200 });
});
test('katna: kona kheencho to doosra kona apni jagah, tasveer se bahar nahi', () => {
  const r = dragCorner(FULL, 2, -0.5, -0.5);
  expect(r).toEqual({ x: 0, y: 0, w: 0.5, h: 0.5 });
  const out = dragCorner(r, 0, -1, -1);
  expect(out).toMatchObject({ x: 0, y: 0 });
  expect(dragCorner(r, 0, 0.9, 0.9).w).toBeCloseTo(0.05); // bohat chhota nahi
});
test('katna: dabba khiskana kinare tak, aur hadd ke andar', () => {
  expect(moveRect({ x: 0.1, y: 0.1, w: 0.5, h: 0.5 }, 1, 1)).toEqual({ x: 0.5, y: 0.5, w: 0.5, h: 0.5 });
  expect(clampRect({ x: -0.2, y: 0.9, w: 0.01, h: 2 })).toEqual({ x: 0, y: 0, w: 0.05, h: 1 });
});
test('bani hui photo: lambi taraf 4096 se zyada nahi, chhoti waisi hi', () => {
  expect(outSize(8000, 4000)).toEqual({ w: 4096, h: 2048 });
  expect(outSize(1200, 900)).toEqual({ w: 1200, h: 900 });
});
test('kuch na badla ho to asal photo hi jati hai', () => {
  expect(changed(BLANK)).toBe(false);
  expect(changed(turn(BLANK))).toBe(true);
  expect(changed({ ...BLANK, crop: { x: 0, y: 0, w: 0.9, h: 1 } })).toBe(true);
});
test('naya naam: wohi naam, sahi ending ke sath', () => {
  expect(editedName('IMG_2041.HEIC', false)).toBe('IMG_2041.jpg');
  expect(editedName('screen.png', true)).toBe('screen.png');
  expect(editedName('.jpg', false)).toBe('photo.jpg');
});
