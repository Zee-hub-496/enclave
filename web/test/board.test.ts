import { expect, test } from 'vitest';
import { shortName } from '../src/lib/format';
import { arranged, canOpen, dayOf, daysTo, freshWall, leftOf, letterKey, linesOf, noMark, opensText, rankAt, readBody, readLetter, readMark, seats, type Mark, type Note } from '../src/lib/board';

const note = (id: number, more: Partial<Note> = {}): Note => ({ id, cid: `c${id}`, chat: 'ali:sara', from: 'ali', ts: id * 1000, edited: false, body: { form: 'note', text: 'x', tint: 0, items: [], day: null }, marks: {}, ...more });
const mark = (m: Partial<Mark>): Mark => ({ ...noMark, ...m });

test('note ki shakal: khaali, ghalat ya hadd se bara kuch andar nahi aata', () => {
  expect(readBody({ kind: 'note', form: 'note', text: '  salam ', tint: 99 })).toEqual({ form: 'note', text: 'salam', tint: 0, items: [], day: null });
  for (const bad of [null, 'x', {}, { kind: 'note' }, { kind: 'text', form: 'note', text: 'x' }, { kind: 'note', form: 'note', text: ' ' }, { kind: 'note', form: 'days', text: 'x', day: '2027-02-31' }, { kind: 'note', form: 'list', items: 'x' }]) expect(readBody(bad)).toBeNull();
  const long = readBody({ kind: 'note', form: 'list', text: 'a'.repeat(900), items: [...Array(60)].map((_, i) => ({ id: `i${i % 30}`, text: 'doodh' })).concat([{ id: '__proto__ !', text: 'x' }]) })!;
  expect([long.text.length, long.items.length]).toEqual([400, 25]);
});
test('nishan sirf usi note ka, aur kharab hisse nikal jate hain', () => {
  expect(readMark({ kind: 'mark', target: 'doosra' }, 'c1')).toBeNull();
  expect(readMark({ kind: 'mark', target: 'c1', done: { a: [true, 5], b: 'x', c: [true, 'x'] }, place: ['x', 1], emoji: 5, more: [{ id: 'n', text: 'anday', ts: 9 }, { id: 'm' }] }, 'c1'))
    .toEqual({ done: { a: [true, 5] }, place: null, emoji: '', more: [{ id: 'n', text: 'anday', ts: 9 }] });
});
test('list: do log aik sath tick karein to donon rehte hain; aik hi cheez par baad wala chalta hai', () => {
  const list = note(1, { body: { form: 'list', text: '', tint: 0, day: null, items: [{ id: 'a', text: 'doodh' }, { id: 'b', text: 'roti' }] },
    marks: { ali: mark({ done: { a: [true, 10], b: [true, 10] } }), sara: mark({ done: { b: [false, 20] }, more: [{ id: 'c', text: 'chai', ts: 5 }] }) } });
  expect(linesOf(list).map((l) => [l.text, l.by, l.done])).toEqual([['doodh', 'ali', 'ali'], ['roti', 'ali', null], ['chai', 'sara', null]]);
});
test('tarteeb: naya pehle; rakha hua wahin rehta hai jahan rakha', () => {
  const list = [note(1), note(2), note(3)];
  expect(arranged(list).map((n) => n.id)).toEqual([3, 2, 1]);
  for (const at of [0, 1, 2]) {
    const others = arranged(list).filter((n) => n.id !== 1);
    const moved = note(1, { marks: { sara: mark({ place: [rankAt(others, at), 50] }), ali: mark({ place: [999_999, 40] }) } });
    expect(arranged([...others, moved]).findIndex((n) => n.id === 1)).toBe(at);
  }
});
test('eentein: koi do kaghaz aik doosre par nahi, aur sab chaurai ke andar', () => {
  const heights = [120, 300, 90, 200, 150, 80, 260];
  for (const columns of [1, 2, 5]) {
    const { seats: s, height } = seats(heights, columns, 100, 10);
    s.forEach((a, i) => {
      expect(a.x + 100).toBeLessThanOrEqual(columns * 110 - 10);
      expect(a.y + heights[i]!).toBeLessThanOrEqual(height);
      s.forEach((b, j) => { if (i < j && a.x === b.x) expect(a.y + heights[i]! <= b.y || b.y + heights[j]! <= a.y).toBe(true); });
    });
  }
  expect(seats([], 3, 100, 10).height).toBe(0);
});
test('din ginna: aadhi raat se aadhi raat, mahine aur saal ke paar', () => {
  const now = new Date(2026, 11, 25, 23, 59).getTime();
  expect(['2026-12-25', '2026-12-26', '2027-01-01', '2026-12-24', '2028-02-29'].map((d) => daysTo(d, now))).toEqual([0, 1, 7, -1, 431]);
  expect([dayOf('2027-02-29'), dayOf('x'), dayOf(5)]).toEqual([null, null, null]);
});
test('photo: file ki shakal theek ho to hi, aur chhoti tasveer hadd se bari ya ajeeb ho to baghair us ke', () => {
  const file = { id: 'a'.repeat(22), key: 'k'.repeat(43), type: 'image/webp', size: 5, w: 40, h: 30 };
  const body = (more: object) => readBody({ kind: 'note', form: 'photo', text: '', file, preview: 'QUJD', ...more });
  expect(body({})).toEqual({ form: 'photo', text: '', tint: 0, items: [], day: null, file: { ...file, name: 'photo' }, preview: 'QUJD' });
  for (const preview of ['x'.repeat(18_001), '<svg>', 5]) expect(body({ preview })).not.toHaveProperty('preview');
  for (const bad of [undefined, 'x', { ...file, id: '../etc' }, { ...file, type: 'image/svg+xml' }, { ...file, type: 'text/html' }, { ...file, w: 0 }, { ...file, h: '9' }]) expect(body({ file: bad })).toBeNull();
});
test('lifafa: khat sirf apne lifafe ka; doosron ke liye khat aana hi khulna hai, likhne wale ke liye waqt', () => {
  const body = readBody({ kind: 'note', form: 'letter', text: 'Sara', opens: 5000 })!;
  expect(body.opens).toBe(5000);
  for (const opens of [undefined, '5000', 0, Infinity]) expect(readBody({ kind: 'note', form: 'letter', text: 'Sara', opens })).toBeNull();
  expect([readLetter({ kind: 'letter', target: 'c1', text: ' salam ' }, 'c1'), readLetter({ kind: 'letter', target: 'c2', text: 'x' }, 'c1'), readLetter(null, 'c1')]).toEqual(['salam', undefined, undefined]);
  const [shut, mine] = [note(1, { body }), note(1, { body, letter: 'salam' })];
  expect([canOpen(shut, 'sara', 9000), canOpen(mine, 'sara', 10), canOpen(mine, 'ali', 4999), canOpen(mine, 'ali', 5000)]).toEqual([false, true, false, true]);
});
test('lifafe ka waqt: lafzon mein aur ghari mein', () => {
  const [s, h, d] = [1000, 3_600_000, 86_400_000];
  expect([0, s, 59 * s, 60 * s, 61 * s, h, 47 * h, 48 * h, 7 * d - 5000].map((n) => opensText(n, 0))).toEqual(['Opens any moment now', 'Opens in 1 second', 'Opens in 59 seconds', 'Opens in 1 minute', 'Opens in 2 minutes', 'Opens in 1 hour', 'Opens in 47 hours', 'Opens in 2 days', 'Opens in 7 days']);
  expect([leftOf(2 * d + 3 * h + 61_000, 0), leftOf(0, 5)]).toEqual([[2, 3, 1, 1], [0, 0, 0, 0]]);
});
test('deewar par naya: naya kaghaz, ya jo lifafa abhi khulne laiq hua', () => {
  const s = (last: number, due: number, seen: Record<string, number>) => freshWall({ wallNews: { a: { notes: 1, last, due, next: null } }, wallSeen: seen }, 'a');
  expect([s(3, 0, {}), s(3, 0, { a: 3 }), s(3, 50, { a: 3 }), s(3, 50, { a: 3, [letterKey('a')]: 50 }), freshWall({ wallNews: {}, wallSeen: {} }, 'a')]).toEqual([true, false, true, false, false]);
});
test('chhota naam: laqab chhor kar pehla lafz', () => {
  expect(['Omar Farooq', 'Muhammad Zeeshan', 'Syed M. Ali Raza', 'Muhammad', '  sara '].map(shortName)).toEqual(['Omar', 'Zeeshan', 'Ali', 'Muhammad', 'sara']);
});
