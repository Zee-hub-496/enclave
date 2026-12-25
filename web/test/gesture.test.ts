import { expect, test } from 'vitest';
import { backAt, drag, nextTab, rowAction, wayOf } from '../src/lib/gesture';
test('ishare ki taraf: 10 px se pehle faisla nahi, seedha jidhar zyada gaya wohi', () => {
  expect(wayOf(4, 5)).toBeUndefined();
  expect(wayOf(30, 5)).toBe('right');
  expect(wayOf(-30, 8)).toBe('left');
  expect(wayOf(3, 40)).toBe('down');
});
test('tircha ya upar ki taraf: koi ishara nahi, list scroll hoti hai', () => {
  expect(wayOf(20, 20)).toBeNull();
  expect(wayOf(2, -40)).toBeNull();
});
test('kheenchna ungli se peeche chalta hai aur hadd se aage nahi', () => {
  expect(drag(100, 200)).toBeCloseTo(55);
  expect(drag(-50, 200)).toBe(0);
  expect(drag(1000, 90)).toBe(90);
});
test('tab: Chats, Stories, Wall ki tarteeb mein aage peeche, kinaron ke aage kuch nahi', () => {
  expect(nextTab('chats', 'left')).toBe('stories');
  expect(nextTab('stories', 'left')).toBe('wall');
  expect(nextTab('wall', 'right')).toBe('stories');
  expect(nextTab('stories', 'right')).toBe('chats');
  expect(nextTab('chats', 'right')).toBeNull();
  expect(nextTab('wall', 'left')).toBeNull();
});
test('qatar: daayein parha ya na parha, baayein archive', () => {
  expect(rowAction('right')).toBe('unread');
  expect(rowAction('left')).toBe('archive');
});
test('wapas jane ki hadd: chhoti screen par teesra hissa, bari par 120 px', () => {
  expect(backAt(300)).toBe(90);
  expect(backAt(1000)).toBe(120);
});
