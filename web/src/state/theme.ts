import { native } from '../lib/local';
import type { Theme } from '../types';
import { set } from './store';

// theme.js (head mein) yehi kaam style se pehle karta hai, taake dark walon ko safed jhalak na mile.
const KEY = 'baithak.theme';
const WALL = { light: '#e8ebf1', dark: '#0c0f16' };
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
  const [r = 0, g = 0, b = 0] = (getComputedStyle(room).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
  const srgb = getComputedStyle(room).backgroundColor.startsWith('color('); // color-mix ka jawab 0-1 mein aata hai
  const colour = `#${[r, g, b].map((n) => Math.round(srgb ? n * 255 : n).toString(16).padStart(2, '0')).join('')}`;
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
