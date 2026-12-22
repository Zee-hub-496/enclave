import type { Content, Kind } from '../types';

export const clock = (ts: number) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
export const minutes = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
export const sizeText = (n: number) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
export const midnight = (ts: number) => new Date(ts).setHours(0, 0, 0, 0);

export function dayName(ts: number, now = Date.now()) {
  const days = Math.round((midnight(now) - midnight(ts)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(ts).toLocaleDateString('en-GB', { weekday: 'long' });
  const year = new Date(ts).getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } as const : {};
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...year });
}
export function lastSeen(ts: number, now = Date.now()) {
  const day = dayName(ts, now);
  return `Last seen ${day === 'Today' || day === 'Yesterday' ? day.toLowerCase() : `on ${day}`} at ${clock(ts)}`;
}

export const hue = (text: string) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % 8;
export function initials(name: string) {
  const words = name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}+]/u.test(w));
  const picked = words.length > 1 ? [words[0]!, words.at(-1)!] : words;
  return (picked.map((w) => [...w][0]).join('') || '?').toUpperCase();
}

const LABEL: Record<Exclude<Kind, 'text' | 'voice' | 'file'>, string> = { image: 'Photo', video: 'Video' };
export function previewOf(c: Content | null | undefined) {
  if (!c) return 'This message could not be opened';
  if (c.text || c.kind === 'text') return c.text;
  if (c.kind === 'voice') return `Voice note ${minutes(c.file?.seconds ?? 0)}`;
  return c.kind === 'file' ? c.file?.name ?? 'File' : LABEL[c.kind];
}

export const isBigEmoji = (text: string) => /^(\p{Extended_Pictographic}\uFE0F?){1,3}$/u.test(text);
/** Taaq (odd) jagah wale tukre links hain. */
export const splitLinks = (text: string) => text.split(/(https?:\/\/[^\s<>"']+)/g);
// Log aksar poora link paste karte hain, sirf code nahi.
export const codeFrom = (text: string) => text.trim().split('invite=').at(-1)!;
export const isUsername = (v: string) => /^[a-z0-9_]{3,20}$/.test(v);
