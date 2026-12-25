// Notifications: Android service, service worker, aur khuli hui browser tab.
import { muted, native } from '../lib/local';
import { endedMutes, muteList, nextMuteEnd } from '../lib/mute';
import { hasMouse } from '../lib/motion';
import { api } from '../lib/net';
import { unsent } from './outbox';
import { titleOf } from './select';
import { get, set, useApp } from './store';

export function notifyBrowser(tag: string, title: string, body: string) {
  // Computer par khirki saamne ho magar kaam kisi aur khirki mein: tab bhi. Jahan push chalti hai wahan yeh kaam push ka hai.
  if (native || on || !(document.hidden || (hasMouse() && !document.hasFocus())) || window.Notification?.permission !== 'granted') return;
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
  const list = JSON.stringify([...s.chats.values()].map((c) => ({ id: c.id, name: titleOf(s, c), group: c.kind === 'group', muted: !!s.muted[c.id], until: typeof s.muted[c.id] === 'number' ? s.muted[c.id] : 0 })));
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
  if (sub && s.me) await api('push', { endpoint: sub.endpoint, muted: muteList(s.muted) });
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
export interface Health {
  allowed: boolean;    // ijazat
  battery: boolean;    // battery bachane wali rok nahi
  autostart: boolean;  // is brand ke phone par "Autostart" ka alag safha hai
  connected: boolean;  // service abhi server se juri hui hai
  blocked: boolean;    // browser mein mana kiya hua
  possible: boolean;   // yeh device notification dikha sakta hai
}
export function health(): Health {
  const base = { allowed: true, battery: true, autostart: false, connected: true, blocked: false, possible: true };
  if (native) return { ...base, ...(native.health && JSON.parse(native.health()) as Partial<Health>) };
  const state = window.Notification?.permission;
  return { ...base, possible: !!state, allowed: state === 'granted', blocked: state === 'denied' };
}
/** App band ho tab bhi khabar aayegi? */
export async function pushReady() {
  const reg = await navigator.serviceWorker?.getRegistration();
  return !!await reg?.pushManager?.getSubscription().catch(() => null);
}
/** Agli push test hai: push khali aati hai, is liye service worker ko yahan se pata chalta hai. */
export const markTest = async () => { if (!native) await caches.open('enclave').then((c) => c.put('/local/test', new Response(String(Date.now())))).catch(() => {}); };
/** Chat parh li: us ki purani notification bhi hat jaye. */
export function clearNotice(chat: string) {
  if (native) return;
  navigator.serviceWorker?.getRegistration().then(async (reg) => { for (const n of await reg?.getNotifications?.({ tag: chat }) ?? []) n.close(); }).catch(() => {});
}
export function forgetPush() {
  on = false;
  told = '';
  navigator.serviceWorker?.getRegistration().then(async (reg) => { await (await reg?.pushManager?.getSubscription())?.unsubscribe(); }).catch(() => {});
  window.caches?.delete('enclave').catch(() => {});
}
/** Koi likhi hui baat, awaz, file ya khula hua dialog to nahi jo reload se chala jaye? */
const idle = () => !get().recording && !unsent() && !get().preview && ![...get().drafts.values()].some((d) => d.text.trim() || d.edit || d.reply)
  && !document.querySelector('dialog[open]') && ![...document.querySelectorAll('input, textarea')].some((i) => (i as HTMLInputElement).value);
export function watchWorker() {
  if (native || !navigator.serviceWorker) return;
  const { serviceWorker } = navigator;
  // Files is device par rakhna safha khulne ke baad ka kaam hai: pehli dafa khulne mein hissa na bataye.
  const keep = () => void serviceWorker.register('/sw.js').then((reg) => {
    let looked = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - looked < 1_800_000) return;
      looked = Date.now();
      reg.update().catch(() => {});
    });
  }, () => {});
  if (document.readyState === 'complete') keep(); else addEventListener('load', keep, { once: true });
  // Server par naya version aaya aur us ki files utar chuki hain. Kaam ke beech safha kabhi nahi badalta.
  if (serviceWorker.controller) serviceWorker.addEventListener('controllerchange', () => {
    const opened = performance.now();
    const change = () => { if (idle()) location.reload(); };
    if (opened < 15_000) change();
    document.addEventListener('visibilitychange', () => { if (document.hidden) change(); });
  });
  navigator.serviceWorker.addEventListener('message', (e: MessageEvent<{ open?: unknown }>) => {
    if (typeof e.data?.open === 'string') window.baithak.open(e.data.open);
  });
}

// ---------- waqt wala mute ----------
let muteTimer = 0;
/** Jin chats ki muddat guzar gayi unhein khol do, aur agli muddat par phir dekho. Phone so jaye to timer ruk jata hai: wapas aane par bhi. */
function sweepMutes() {
  clearTimeout(muteTimer);
  const s = get();
  if (!s.me) return;
  const now = Date.now();
  const gone = endedMutes(s.muted, now);
  if (gone.length) {
    let all = s.muted;
    for (const id of gone) all = muted.set(s.me.username, id, undefined);
    return set({ muted: all }); // badalne par neeche wala subscribe phir bulata hai
  }
  const next = nextMuteEnd(s.muted, now);
  if (next !== null) muteTimer = window.setTimeout(sweepMutes, Math.min(next - now + 500, 2 ** 31 - 1));
}
export function watchMutes() {
  useApp.subscribe((s, was) => { if (s.muted !== was.muted || s.me !== was.me) sweepMutes(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sweepMutes(); });
  sweepMutes();
}
