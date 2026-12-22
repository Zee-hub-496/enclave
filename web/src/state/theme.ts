import { native } from '../lib/local';
import { centre, transition } from '../lib/motion';
import type { Theme } from '../types';
import { set } from './store';

// theme.js (head mein) yehi kaam style se pehle karta hai, taake dark walon ko safed jhalak na mile.
const KEY = 'baithak.theme';
const system = matchMedia('(prefers-color-scheme: dark)');
function paint() {
  const saved = localStorage.getItem(KEY);
  const theme: Theme = saved === 'light' || saved === 'dark' ? saved : 'system';
  const dark = theme === 'dark' || (theme === 'system' && system.matches);
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme; else root.dataset.theme = theme;
  root.toggleAttribute('data-dark', dark);
  for (const m of document.querySelectorAll<HTMLMetaElement>('meta[name=theme-color]')) m.content = dark ? '#17191d' : '#ffffff';
  set({ theme });
  native?.theme?.(dark);
}
export function setTheme(theme: Theme, from: Element) {
  if (theme === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, theme);
  return transition('open', paint, centre(from));
}
export function watchTheme() {
  system.addEventListener('change', paint);
  paint();
}
