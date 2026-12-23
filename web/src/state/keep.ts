// Aakhri dafa server ne chats ki jo list di thi, is device par: agli dafa app isi se foran khulti hai aur taaza list peeche se aati hai.
// Messages us mein waise hi lock hote hain jaise server par. Log out par mit jati hai.
import type { Chat, MeResponse, RawMessage } from '../types';
import { get } from './store';

const NAME = 'enclave-data';
const KEY = '/local/me';
let list: MeResponse | null = null;
let timer = 0;
async function write() {
  clearTimeout(timer);
  timer = 0;
  if (!list) return;
  await (await caches.open(NAME)).put(KEY, new Response(JSON.stringify(list)));
  if (!get().me) await caches.delete(NAME); // isi dauran log out ho gaya
}
const later = () => { timer ||= window.setTimeout(() => void write().catch(() => {}), 1500); };
export function keepList(data: MeResponse) {
  list = data;
  later();
}
/** Live aane wali baat bhi isi list mein, warna agli dafa app purani khabar se khulti. */
export function keepNews({ id, kind, members, unread }: Chat, last?: RawMessage) {
  if (!list) return;
  const known = list.chats.find((c) => c.id === id);
  if (!known && (kind !== 'direct' || !last)) return; // naye group ki poori maloomat server ki agli list mein aati hai
  const now = { ...(known ?? { id, kind, members: [...members.values()], last: null }), ...(last && { last }), unread };
  list = { ...list, chats: [...list.chats.filter((c) => c !== known), now] };
  later();
}
addEventListener('pagehide', () => { if (timer) void write().catch(() => {}); });
export async function keptList(username: string): Promise<MeResponse | null> {
  try {
    const data = await (await (await caches.open(NAME)).match(KEY))?.json() as MeResponse | undefined;
    if (data?.me.username !== username) return null;
    return { ...data, members: data.members.map((m) => ({ ...m, online: false })) }; // kaun online hai yeh purani list nahi bata sakti
  } catch { return null; }
}
export const forgetList = () => { list = null; window.caches?.delete(NAME).catch(() => {}); };
