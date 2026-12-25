import { expect, test } from 'vitest';
import { reactionView } from '../src/state/select';
const list = [{ from: 'sara', emoji: '😂' }, { from: 'ali', emoji: '❤️' }, { from: 'omar', emoji: '😂' }];
test('reactions: har emoji ek dafa, aur kitne logon ne lagaya', () => {
  expect(reactionView(list, 'ali', null).kinds).toEqual([{ emoji: '😂', count: 2 }, { emoji: '❤️', count: 1 }]);
});
test('reactions: sab dikhane par apni reaction sab se upar', () => {
  const { chosen, people } = reactionView(list, 'ali', null);
  expect(chosen).toBeNull();
  expect(people.map((p) => p.from)).toEqual(['ali', 'sara', 'omar']);
  expect(people[0]!.mine).toBe(true);
});
test('reactions: emoji chunne par sirf us ke log', () => {
  const { chosen, people } = reactionView(list, 'ali', '😂');
  expect(chosen).toBe('😂');
  expect(people.map((p) => p.from)).toEqual(['sara', 'omar']);
});
test('reactions: chuna hua emoji hat jaye to wapas sab', () => {
  const { chosen, people } = reactionView(list, 'ali', '👍');
  expect(chosen).toBeNull();
  expect(people).toHaveLength(3);
});
