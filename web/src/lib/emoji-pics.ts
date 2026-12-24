// Windows 11 ke emoji baray vector drawing hain: browser har dafa scroll par unhein naye siray se draw karta hai (aik emoji ~5 ms) aur picker atakta hai.
// Is liye wahan har emoji alag thread mein aik dafa tasveer banta hai. Phones aur Mac ke emoji pehle se tasveerein hain: wahan seedha text.
import { useEffect, useState } from 'react';

export const PIC = 36; // style.css ke .picker img wala paimana
const TEXT = 24;
const BATCH = 8;
let draws = typeof navigator !== 'undefined' && /Windows NT/.test(navigator.userAgent) && typeof OffscreenCanvas === 'function' && typeof Worker === 'function';
const pics = new Map<string, string>(); // emoji -> blob URL
let sharp = 0; // kis bareeki (devicePixelRatio) par bani thin
interface Wish { list: readonly string[]; done(): void }
const wishes = new Set<Wish>();
let rest: readonly string[] = []; // picker khula ho aur kuch na manga ja raha ho to baqi emoji bhi bante rehte hain
let at = 0;
let worker: Worker | null = null;
let busy = false;

export const picOf = (e: string) => pics.get(e);
const ready = (list: readonly string[]) => list.every((e) => pics.has(e));
function settle() {
  for (const w of [...wishes]) if (!draws || ready(w.list)) { wishes.delete(w); w.done(); }
}
function giveUp() { // thread na chale: seedha text, jaisa pehle tha
  draws = false;
  worker?.terminate();
  worker = null;
  settle();
}
function next() {
  if (busy || !draws) return;
  const [wish] = wishes; // jo pehle manga: nazar aane wali qataarein pehle banti hain
  let list = wish ? wish.list.filter((e) => !pics.has(e)).slice(0, BATCH) : [];
  while (!list.length && at < rest.length) { list = rest.slice(at, at + BATCH).filter((e) => !pics.has(e)); at += BATCH; }
  if (!list.length) return;
  try {
    worker ??= Object.assign(new Worker(new URL('./emoji-worker.ts', import.meta.url), { type: 'module' }), { onerror: giveUp });
  } catch { return giveUp(); }
  busy = true;
  const made = sharp;
  worker.onmessage = ({ data }: MessageEvent<Blob[] | null>) => {
    busy = false;
    if (!data) return giveUp();
    if (made === sharp) list.forEach((e, i) => pics.set(e, URL.createObjectURL(data[i]!)));
    settle();
    next();
  };
  worker.postMessage({ list, box: Math.round(PIC * sharp), font: TEXT * sharp });
}
/** Picker khula: baqi emoji bhi araam se banao. Lautata hai: band hone par rok do. */
export function drawAll(list: readonly string[]) {
  if (!draws) return;
  rest = list;
  at = 0;
  next();
  return () => { rest = []; };
}
/** Browser ka zoom ya screen badli ho to dhundli na dikhein. Picker banne se pehle. */
export function freshPics() {
  const now = Math.min(3, Math.max(1, devicePixelRatio));
  if (now === sharp) return;
  sharp = now;
  for (const url of pics.values()) URL.revokeObjectURL(url);
  pics.clear();
}
/** wait: ban rahi hai. pic: picOf se lo. text: seedha emoji likho. */
export function usePics(list: readonly string[]): 'wait' | 'pic' | 'text' {
  const [, again] = useState(0);
  const now = !draws ? 'text' : ready(list) ? 'pic' : 'wait';
  useEffect(() => {
    if (now !== 'wait') return;
    if (!draws || ready(list)) return again((n) => n + 1); // banne aur yahan pohanchne ke beech tayar ho gayi
    const wish: Wish = { list, done: () => again((n) => n + 1) };
    wishes.add(wish);
    next();
    return () => { wishes.delete(wish); };
  }, [list, now]);
  return now;
}
