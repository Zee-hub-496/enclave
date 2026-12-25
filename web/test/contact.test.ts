import { expect, test } from 'vitest';
import { checked } from '../src/state/read';
const card = (contact: unknown) => checked({ kind: 'text', text: 'Contact: Sara (@sara)', contact });
test('bheja hua contact: sahi username ho to card, likhai bhi sath', () => {
  const c = card({ username: 'sara', name: 'Sara' });
  expect(c?.contact).toEqual({ username: 'sara', name: 'Sara' });
  expect(c?.text).toBe('Contact: Sara (@sara)'); // purane app yahi dikhate hain
});
test('bheja hua contact: ghalat username par card nahi, sirf likhai', () => {
  for (const bad of [{ username: 'Sa Ra' }, { username: 'x' }, { username: 5 }, 'sara', null]) {
    const c = card(bad);
    expect(c).not.toBeNull();
    expect(c).not.toHaveProperty('contact');
  }
});
test('bheja hua contact: naam na ho to username, bohat lamba naam chhota', () => {
  expect(card({ username: 'omar' })?.contact?.name).toBe('omar');
  expect(card({ username: 'omar', name: 'x'.repeat(200) })?.contact?.name).toHaveLength(60);
});
test('contact sirf likhai wale message mein: photo ke sath nahi', () => {
  expect(checked({ kind: 'image', text: '', file: { id: 'f', key: 'k' }, contact: { username: 'sara', name: 'Sara' } })).not.toHaveProperty('contact');
});
