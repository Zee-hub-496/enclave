import { native } from '../lib/local';
import type { Theme } from '../types';
import { set } from './store';

// theme.js (head mein) yehi kaam style se pehle karta hai, taake dark walon ko safed jhalak na mile.
const KEY = 'baithak.theme';
const WALL = { light: '#eef3fa', dark: '#131a33' };
const system = matchMedia('(prefers-color-scheme: dark)');
function paint() {
  const saved = localStorage.getItem(KEY);
  const theme: Theme = saved === 'light' || saved === 'dark' ? saved : 'system';
  const dark = theme === 'dark' || (theme === 'system' && system.matches);
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme; else root.dataset.theme = theme;
  // Rang aik sath badlein: har khirki apni alag harkat na chalaye.
  root.toggleAttribute('data-still', true);
  root.toggleAttribute('data-dark', dark);
  void getComputedStyle(document.body).color;
  requestAnimationFrame(() => root.removeAttribute('data-still'));
  bars(dark ? WALL.dark : WALL.light);
  set({ theme });
  native?.theme?.(dark);
}
const bars = (colour: string) => { for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) m.content = colour; };

/** Chat khuli ho to phone ke upar neeche ke kinare bhi usi kamre ke rang ke. */
export function paintRoom(room: Element) {
  // rang oklch mein hai; phone ko #rrggbb chahiye, is liye aik nuqta rang kar parh lo
  const dot = document.createElement('canvas').getContext('2d')!;
  dot.fillStyle = getComputedStyle(room).backgroundColor;
  dot.fillRect(0, 0, 1, 1);
  const colour = `#${[...dot.getImageData(0, 0, 1, 1).data.slice(0, 3)].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  bars(colour);
  native?.room?.(colour);
  return () => {
    bars(document.documentElement.hasAttribute('data-dark') ? WALL.dark : WALL.light);
    native?.room?.('');
  };
}
export function setTheme(theme: Theme) {
  if (theme === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, theme);
  paint();
}
export function watchTheme() {
  system.addEventListener('change', paint);
  paint();
}
