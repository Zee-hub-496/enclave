// Saanjhi deewar (Wall) ka hisaab. Note ki mawad sirf likhne wale ki hai; tick, jagah, reaction aur list mein jori cheezein
// har shakhs ke apne nishan mein hain, aur dikhate waqt sab nishan mila kar aik haalat banti hai.
import type { FileInfo } from '../types';

export const MAX_NOTE = 400;
export const MAX_ITEMS = 25;
export const MAX_LETTER = 2000;
export const MAX_PREVIEW = 18_000; // poora note 30,000 huroof ke dabbe mein aata hai
export const MAX_SEALED = 3650 * 86_400_000;
const MAX_ITEM = 100;
export type Form = 'note' | 'list' | 'photo' | 'letter' | 'days';
export interface NoteItem { id: string; text: string }
/** photo: file aur preview (chhoti tasveer, note ke andar). letter: opens; khat khud alag lock mein hai (Note.letter). */
export interface NoteBody { form: Form; text: string; tint: number; items: NoteItem[]; day: string | null; file?: FileInfo; preview?: string; opens?: number }
export interface Added extends NoteItem { ts: number }
/** done: cheez ka id -> [hua ya nahi, kab]. place: [darja, kab rakha]. Bara darja pehle. */
export interface Mark { done: Record<string, [on: boolean, ts: number]>; place: [rank: number, ts: number] | null; emoji: string; more: Added[]; opened?: boolean }
/** letter: khat ki likhai. Waqt se pehle sirf likhne wale ke paas hoti hai; doosron ko server deta hi nahi. */
export interface Note { id: number; cid: string; chat: string; from: string; ts: number; edited: boolean; body: NoteBody; letter?: string; marks: Readonly<Record<string, Mark>> }

type Loose = Record<string, unknown>;
const isObject = (v: unknown): v is Loose => !!v && typeof v === 'object' && !Array.isArray(v);
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const ID = /^[\w-]{1,24}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** "2027-03-20", apne calendar ka din. Na mumkin tareekh (31 February) null. */
export function dayOf(day: unknown): Date | null {
  if (typeof day !== 'string' || !DAY.test(day)) return null;
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  const at = new Date(y, m - 1, d);
  return at.getMonth() === m - 1 && at.getDate() === d ? at : null;
}
export const dayText = (at: Date) => `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
/** Aadhi raat se aadhi raat tak ke din. Ghari aage peeche hone wale din 23 ya 25 ghante ke hote hain, is liye round. */
export const daysTo = (day: string, now: number) => { const at = dayOf(day); return at ? Math.round((at.getTime() - new Date(now).setHours(0, 0, 0, 0)) / 86_400_000) : 0; };

const readItems = (v: unknown): NoteItem[] => {
  const seen = new Set<string>();
  return (Array.isArray(v) ? v : []).slice(0, MAX_ITEMS).flatMap((i) => {
    const text = isObject(i) ? words(i.text, MAX_ITEM) : '';
    if (!isObject(i) || typeof i.id !== 'string' || !ID.test(i.id) || !text || seen.has(i.id)) return [];
    seen.add(i.id);
    return [{ id: i.id, text }];
  });
};
const isNumber = (v: unknown, least: number, most: number): v is number => typeof v === 'number' && v >= least && v <= most;
function readPhoto(v: unknown): FileInfo | undefined {
  if (!isObject(v) || typeof v.id !== 'string' || !/^[\w-]{10,64}$/.test(v.id) || typeof v.key !== 'string' || !/^[\w+/=-]{20,100}$/.test(v.key)) return;
  if (typeof v.type !== 'string' || !/^image\/(jpeg|png|gif|webp|avif)$/.test(v.type) || ![v.w, v.h].every((n) => isNumber(n, 1, 20_000))) return;
  return { id: v.id, key: v.key, name: 'photo', type: v.type, size: isNumber(v.size, 0, 1e10) ? v.size : 0, w: v.w as number, h: v.h as number };
}
/** Dost ka app badla hua bhi ho sakta hai: shakal theek na ho to note dikhta hi nahi. */
export function readBody(c: unknown): NoteBody | null {
  if (!isObject(c) || c.kind !== 'note') return null;
  const { form } = c;
  if (form !== 'note' && form !== 'list' && form !== 'days' && form !== 'photo' && form !== 'letter') return null;
  const text = words(c.text, MAX_NOTE);
  const file = form === 'photo' ? readPhoto(c.file) : undefined;
  const preview = file && typeof c.preview === 'string' && c.preview.length <= MAX_PREVIEW && /^[\w+/=]+$/.test(c.preview) ? c.preview : undefined;
  const opens = form === 'letter' && isNumber(c.opens, 1, 8e15) ? c.opens : undefined;
  const items = form === 'list' ? readItems(c.items) : [];
  const day = form === 'days' && dayOf(c.day) ? (c.day as string) : null;
  if ((form === 'days' && !day) || (form === 'photo' && !file) || (form === 'letter' && !opens)) return null;
  if (form === 'list' ? !text && !items.length : !text && form !== 'photo' && form !== 'letter') return null;
  const tint = Number.isInteger(c.tint) && (c.tint as number) >= 0 && (c.tint as number) < 8 ? (c.tint as number) : 0;
  return { form, text, tint, items, day, ...(file && { file }), ...(preview && { preview }), ...(opens && { opens }) };
}
export const noMark: Mark = { done: {}, place: null, emoji: '', more: [] };
export function readMark(c: unknown, target: string): Mark | null {
  if (!isObject(c) || c.kind !== 'mark' || c.target !== target) return null;
  const done: Mark['done'] = {};
  for (const [id, v] of Object.entries(isObject(c.done) ? c.done : {}).slice(0, 200)) if (ID.test(id) && Array.isArray(v) && Number.isFinite(v[1])) done[id] = [v[0] === true, v[1] as number];
  const place = Array.isArray(c.place) && c.place.length === 2 && c.place.every(Number.isFinite) ? (c.place as [number, number]) : null;
  const more = readItems(c.more).map((i) => ({ ...i, ts: Number((c.more as Loose[]).find((m) => m.id === i.id)!.ts) || 0 }));
  return { done, place, emoji: typeof c.emoji === 'string' ? c.emoji.slice(0, 16) : '', more, ...(c.opened === true && { opened: true }) };
}

/** target: khat isi lifafe ka ho. Server kisi aur lifafe ka khat yahan nahi rakh sakta. */
export const readLetter = (c: unknown, target: string) => (isObject(c) && c.kind === 'letter' && c.target === target && words(c.text, MAX_LETTER)) || undefined;
/** Khul sakta hai? Doosron ke paas khat tab hi aata hai jab waqt ho jaye; likhne wale ke paas shuru se hai, is liye us ke liye ghari. */
export const canOpen = (note: Note, me: string, now: number) => note.letter !== undefined && (note.from !== me || now >= note.body.opens!);
const many = (n: number, word: string) => `${n.toLocaleString('en-GB')} ${word}${n === 1 ? '' : 's'}`;
export function opensText(opens: number, now: number) {
  const s = Math.ceil((opens - now) / 1000);
  if (s <= 0) return 'Opens any moment now';
  if (s < 60) return `Opens in ${many(s, 'second')}`;
  if (s < 3600) return `Opens in ${many(Math.ceil(s / 60), 'minute')}`;
  return `Opens in ${s < 48 * 3600 ? many(Math.ceil(s / 3600), 'hour') : many(Math.ceil(s / 86_400), 'day')}`;
}
/** Kitna baqi: [din, ghante, minute, second]. */
export const leftOf = (opens: number, now: number) => { const s = Math.max(0, Math.ceil((opens - now) / 1000)); return [Math.floor(s / 86_400), Math.floor(s / 3600) % 24, Math.floor(s / 60) % 60, s % 60] as const; };

/** due: doosron ka jo lifafa aakhir mein khulne laiq hua. next: agla kab. */
export interface WallNews { notes: number; last: number; due: number; next: number | null }
export const letterKey = (chat: string) => `letter|${chat}`;
/** Is deewar par kuch naya hai: naya kaghaz, ya koi lifafa jo ab khul sakta hai. */
export const freshWall = (s: { wallNews: Readonly<Record<string, WallNews>>; wallSeen: Readonly<Record<string, number>> }, id: string) => {
  const w = s.wallNews[id];
  return !!w && (w.last > (s.wallSeen[id] ?? 0) || w.due > (s.wallSeen[letterKey(id)] ?? 0));
};

export interface Line extends NoteItem { by: string; done: string | null }
/** List ki har cheez: kis ne likhi, aur kis ne ki (null: baqi hai). Do logon ke nishan alag hon to baad wala chalta hai. */
export function linesOf(note: Note): Line[] {
  const seen = new Set<string>();
  const added = Object.entries(note.marks).flatMap(([by, m]) => m.more.map((i) => ({ ...i, by }))).sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id));
  return [...note.body.items.map((i) => ({ ...i, by: note.from })), ...added].flatMap(({ id, text, by }) => {
    if (seen.has(id)) return [];
    seen.add(id);
    let last: { who: string; on: boolean; ts: number } | null = null;
    for (const [who, m] of Object.entries(note.marks)) {
      const v = Object.hasOwn(m.done, id) ? m.done[id] : undefined;
      if (v && (!last || v[1] > last.ts || (v[1] === last.ts && who > last.who))) last = { who, on: v[0], ts: v[1] };
    }
    return [{ id, text, by, done: last?.on ? last.who : null }];
  });
}
export const reactionsOf = (note: Note) => Object.entries(note.marks).flatMap(([who, m]) => (m.emoji ? [{ from: who, emoji: m.emoji }] : []));

const rankOf = (note: Note) => {
  let last: [number, number] = [note.ts, 0];
  for (const m of Object.values(note.marks)) if (m.place && m.place[1] > last[1]) last = m.place;
  return last[0];
};
/** Naya sab se pehle, jab tak koi utha kar kahin aur na rakhe. */
export const arranged = (notes: readonly Note[]) => [...notes].sort((a, b) => rankOf(b) - rankOf(a) || b.id - a.id);
/** list (yeh note nikaal kar) mein is jagah aane ka darja: donon parosiyon ke beech. */
export function rankAt(others: readonly Note[], at: number): number {
  const before = others[at - 1];
  const after = others[at];
  if (before && after) return (rankOf(before) + rankOf(after)) / 2;
  return before ? rankOf(before) - 60_000 : after ? rankOf(after) + 60_000 : 0;
}

export interface Seat { x: number; y: number }
/** Eenton wali deewar: har note sab se chhote khane mein. Pehle note pehle, is liye aankh upar se neeche chalti hai. */
export function seats(heights: readonly number[], columns: number, width: number, gap: number): { seats: Seat[]; height: number } {
  const ends = Array<number>(Math.max(1, columns)).fill(0);
  const list = heights.map((h) => {
    const least = Math.min(...ends);
    const c = ends.findIndex((e) => e <= least + 1);
    const seat = { x: c * (width + gap), y: ends[c]! };
    ends[c] = ends[c]! + h + gap;
    return seat;
  });
  return { seats: list, height: Math.max(0, Math.max(...ends) - (heights.length ? gap : 0)) };
}
/** Note thore tirche lagte hain, har screen par aik jaise. */
export const tiltOf = (cid: string) => ([...cid].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % 41) / 10 - 2;
