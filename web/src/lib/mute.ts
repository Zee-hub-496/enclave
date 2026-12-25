// Chat ko khamosh karna: hamesha (true), ya kisi waqt tak (milli second). Waqt guzar jaye to khud khatam.
export type Mute = true | number;
const HOUR = 3_600_000;
/** Kitni der: 8 ghante, ek hafta, ya hamesha. WhatsApp jaise. */
export const MUTE_FOR: [label: string, ms: number | null][] = [['For 8 hours', 8 * HOUR], ['For 1 week', 7 * 24 * HOUR], ['Always', null]];
/** Chunao se mute: null hamesha, warna abhi se itni der. */
export const muteFrom = (ms: number | null, now: number): Mute => (ms === null ? true : now + ms);
/** Abhi khamosh hai? */
export const mutedNow = (m: Mute | undefined, now: number) => m === true || (typeof m === 'number' && m > now);
/** Jin ki muddat guzar gayi, un chats ke naam. */
export const endedMutes = (all: Readonly<Record<string, Mute>>, now: number) => Object.entries(all).filter(([, m]) => !mutedNow(m, now)).map(([id]) => id);
/** Agla mute kab khatam hoga (sab se pehla). Koi waqt wala na ho to null. */
export function nextMuteEnd(all: Readonly<Record<string, Mute>>, now: number): number | null {
  const ends = Object.values(all).filter((m): m is number => typeof m === 'number' && m > now);
  return ends.length ? Math.min(...ends) : null;
}
/** Server aur Android ko: hamesha wala sirf naam, waqt wala [naam, kab tak]. Band app bhi waqt par khud khol de. */
export const muteList = (all: Readonly<Record<string, Mute>>) => Object.entries(all).map(([id, m]) => (m === true ? id : [id, m] as [string, number]));
/** "Muted until 21:30", ya kal ke baad "Muted until Mon 21:30". */
export function muteText(m: Mute, now: number) {
  if (m === true) return 'Muted';
  const at = new Date(m);
  const time = at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const sameDay = new Date(now).toDateString() === at.toDateString();
  return `Muted until ${sameDay ? time : `${at.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' })}, ${time}`}`;
}
