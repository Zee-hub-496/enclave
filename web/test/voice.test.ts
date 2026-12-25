import { expect, test } from 'vitest';
import { nextVoice } from '../src/state/select';
import type { Chat, Item } from '../src/types';
const file = { id: 'f', key: 'k', name: 'voice.webm', type: 'audio/webm', size: 10 };
const msg = (id: number | undefined, kind: string, extra: Record<string, unknown> = {}): Item =>
  ({ id, chat: 'ali:sara', cid: `c${id ?? 'x'}`, from: 'sara', ts: (id ?? 99) * 1000, content: { kind, text: '', file: kind === 'voice' ? file : undefined, ...extra } } as unknown as Item);
const chatOf = (...items: Item[]) => ({ items: new Map(items.map((i) => [i.cid, i])) } as unknown as Chat);
test('awaz ke baad agli awaz khud chalti hai', () => {
  const chat = chatOf(msg(1, 'voice'), msg(2, 'voice'), msg(3, 'voice'));
  expect(nextVoice(chat, 'c1')?.cid).toBe('c2');
  expect(nextVoice(chat, 'c2')?.cid).toBe('c3');
});
test('beech mein koi aur message aa jaye ya aakhri awaz ho to ruk jati hai', () => {
  const chat = chatOf(msg(1, 'voice'), msg(2, 'text'), msg(3, 'voice'));
  expect(nextVoice(chat, 'c1')).toBeNull();
  expect(nextVoice(chat, 'c3')).toBeNull();
});
test('mitayi hui awaz ya abhi ja rahi awaz nahi chalti', () => {
  expect(nextVoice(chatOf(msg(1, 'voice'), msg(2, 'voice', { deleted: true })), 'c1')).toBeNull();
  expect(nextVoice(chatOf(msg(1, 'voice'), msg(undefined, 'voice')), 'c1')).toBeNull();
});
test('tarteeb server ke number se, aane ke waqt se nahi', () => {
  const late = { ...msg(2, 'voice'), ts: 1 } as Item; // ghari peeche thi
  expect(nextVoice(chatOf(msg(1, 'voice'), late), 'c1')?.cid).toBe('c2');
});
