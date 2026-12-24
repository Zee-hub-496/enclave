// Jo message abhi server tak nahi pohancha woh is device par, meri apni key se lock. App band ho jaye to agli dafa khulte hi chala jata hai.
import * as crypt from '../lib/crypto';
import type { Content, Item } from '../types';
import { NAME } from './keep';
import { get, myself } from './store';

const KEY = '/local/unsent/';
const FILE = '/local/unsent-file/';
interface Kept { user: string; chat: string; cid: string; ts: number; box: string; key: string; failed?: string | null }

let queue: Promise<unknown> = Promise.resolve();
function inLine<T>(work: (store: Cache) => Promise<T>): Promise<T> {
  const job = queue.then(async () => {
    if (!get().me) throw new Error('signed out');
    const out = await work(await caches.open(NAME));
    if (!get().me) await caches.delete(NAME);
    return out;
  });
  queue = job.catch(() => {});
  return job;
}
const waiting = (item: Item) => get().chats.get(item.chat)?.items.get(item.cid)?.id === undefined && !!get().chats.get(item.chat)?.items.has(item.cid);

export function keepUnsent(item: Item) {
  void inLine(async (store) => {
    if (!item.content || !waiting(item)) return; // itni der mein chala gaya, ya wapas le liya
    const { username, self } = myself();
    let file;
    if (item.blob) {
      const locked = crypt.encryptFile(new Uint8Array(await item.blob.arrayBuffer()));
      await store.put(FILE + item.cid, new Response(locked.data as BufferSource));
      file = { key: locked.key, type: item.blob.type };
    }
    const sealed = crypt.seal({ content: item.content, file }, { from: username, chat: 'unsent', cid: item.cid }, [{ username, shared: self }]);
    const kept: Kept = { user: username, chat: item.chat, cid: item.cid, ts: item.ts, box: sealed.box, key: sealed.keys[username]!, failed: item.failed };
    await store.put(KEY + item.cid, new Response(JSON.stringify(kept)));
  }).catch(() => {}); // jagah na ho ya browser na rakhne de: message phir bhi jata hai, bas app khuli rehni chahiye
}
export function dropUnsent(cid: string) {
  void inLine(async (store) => { await store.delete(KEY + cid); await store.delete(FILE + cid); }).catch(() => {});
}
/** Pichhli dafa jo reh gaye, purana pehle. */
export const keptUnsent = (): Promise<Item[]> => inLine(async (store) => {
  const { username, self } = myself();
  const items: Item[] = [];
  for (const request of await store.keys()) {
    if (!new URL(request.url).pathname.startsWith(KEY)) continue;
    const kept = await (await store.match(request))!.json() as Kept;
    if (kept.user !== username) continue;
    // Sirf meri apni key se khulta hai, yani likha bhi isi app ne tha.
    const inside = crypt.unseal(kept, { from: username, chat: 'unsent' }, self) as { content: Content; file?: { key: string; type: string } } | null;
    let blob: Blob | undefined;
    if (inside?.file) {
      const data = await (await store.match(FILE + kept.cid))?.arrayBuffer();
      if (!data) continue;
      blob = new Blob([crypt.decryptFile(new Uint8Array(data), inside.file.key) as BufferSource], { type: inside.file.type });
    }
    if (inside) items.push({ chat: kept.chat, cid: kept.cid, from: username, ts: kept.ts, content: inside.content, blob, reactions: [], failed: kept.failed });
  }
  return items.sort((a, b) => a.ts - b.ts);
}).catch(() => []);
