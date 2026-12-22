// Notifications: Android service, service worker, aur khuli hui browser tab.
import { native } from '../lib/local';
import { api } from '../lib/net';
import { titleOf } from './select';
import { get, useApp } from './store';

export function notifyBrowser(tag: string, title: string, body: string) {
  if (native || !document.hidden || window.Notification?.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body, tag, icon: '/icon-192.png' });
    n.onclick = () => { window.focus(); window.baithak.open(tag); n.close(); };
  } catch { /* phone browsers yeh tareeqa nahi mante */ }
}

let on = false;
let told = '';
export const pushOn = () => on;

// Notification banane wale hisse (Android service ya service worker) ko naam aur mute batana.
function tell() {
  const s = get();
  if (!s.me || (!native && !on)) return;
  const list = JSON.stringify([...s.chats.values()].map((c) => ({ id: c.id, name: titleOf(s, c), group: c.kind === 'group', muted: !!s.muted[c.id] })));
  if (list === told) return;
  told = list;
  if (native) return native.chats(list);
  caches.open('enclave').then((c) => c.put('/local/chats', new Response(list))).catch(() => {});
  sendPush().catch(() => {});
}
/** Title mein unread ginti, aur upar wali khabar jab bhi chats badlein. */
export function watchChats() {
  useApp.subscribe((s, was) => {
    if (s.chats === was.chats && s.people === was.people && s.muted === was.muted && s.phase === was.phase) return;
    const unread = [...s.chats.values()].reduce((n, c) => n + (s.muted[c.id] ? 0 : c.unread), 0);
    document.title = unread ? `(${unread}) Enclave` : 'Enclave';
    if (s.phase === 'app') tell();
  });
}

async function sendPush() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  const s = get();
  if (sub && s.me) await api('push', { endpoint: sub.endpoint, muted: Object.keys(s.muted) });
  return !!sub;
}
export async function keepPush() {
  const s = get();
  if (native || !s.me || !('PushManager' in window) || window.Notification?.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(s.server.vapid.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    // Phone par app peeche jate hi connection chhor dete hain, taake server foran push bheje.
    on = await sendPush() && matchMedia('(pointer: coarse)').matches;
    told = '';
    tell();
  } catch { /* is browser mein push nahi chalta; app khuli ho to notification phir bhi aati hai */ }
}
export function forgetPush() {
  on = false;
  told = '';
  navigator.serviceWorker?.getRegistration().then(async (reg) => { await (await reg?.pushManager?.getSubscription())?.unsubscribe(); }).catch(() => {});
  window.caches?.delete('enclave').catch(() => {});
}
export function watchWorker() {
  if (native || !navigator.serviceWorker) return;
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ open?: unknown }>) => {
    if (typeof e.data?.open === 'string') window.baithak.open(e.data.open);
  });
}
