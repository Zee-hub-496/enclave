// App ki files is device par rakhta hai, taake Enclave foran khule chahe internet dheema ho.
// Server is file mein har file ka pata uski pehchan ke sath likhta hai (server.js). List badle to browser naya set khud utarta hai.
const SHELL = [];
const STORE = `shell-${SHELL[0]}`;
const kept = new Map(SHELL.map((url) => [url.split('?')[0], url]));

self.addEventListener('install', (e) => e.waitUntil((async () => {
  if (SHELL.length) {
    const store = await caches.open(STORE);
    await Promise.all(SHELL.map(async (url) => {
      const res = await fetch(url);
      // Isi lamhe server badal gaya ho to purani aur nayi files na milen: poora set agli dafa.
      if (!res.ok || !/immutable/.test(res.headers.get('Cache-Control'))) throw new Error(url);
      await store.put(url, res);
    }));
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith('shell-') && name !== STORE) await caches.delete(name);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  const { origin, pathname, search } = new URL(request.url);
  const url = kept.get(pathname);
  if (!url || request.method !== 'GET' || origin !== location.origin) return;
  if (request.mode !== 'navigate' && search && pathname + search !== url) return; // kisi aur version ki file
  e.respondWith((async () => {
    const hit = await caches.open(STORE).then((s) => s.match(url)).catch(() => undefined);
    return hit ?? fetch(request);
  })());
});

// Browser aur iPhone par notifications. Push khali aata hai (us mein koi naam ya text nahi);
// naam yahan, isi device par, server ke jawab se banta hai.

async function local() {
  const saved = await (await caches.open('enclave')).match('/local/chats');
  return new Map((saved ? await saved.json() : []).map((c) => [c.id, c]));
}

/** Khamosh hai? Waqt wala mute muddat guzarne par khud khatam, chahe app band ho. */
const quiet = (c) => !!c?.muted && (!c.until || c.until > Date.now());
async function describe() {
  const res = await fetch('/api/me?brief=1');
  if (!res.ok) return null;
  const data = await res.json();
  const known = await local();
  const names = new Map(data.members.map((m) => [m.username, m.name]));
  const list = data.chats.filter((c) => c.unread && c.last && !quiet(known.get(c.id))).map((c) => {
    const sender = names.get(c.last.from) ?? 'Someone';
    const group = c.kind === 'group';
    return {
      at: c.last.ts, tag: c.id, title: known.get(c.id)?.name ?? (group ? 'Group' : sender),
      body: c.unread > 1 ? `${c.unread} new messages` : group ? `${sender}: new message` : 'New message',
    };
  });
  for (const c of data.chats) {
    if (!c.asking?.length || quiet(known.get(c.id))) continue;
    list.push({ at: c.askedAt, tag: `join:${c.id}`, title: known.get(c.id)?.name ?? 'Group', body: c.asking.length > 1 ? `${c.asking.length} people want to join` : `${names.get(c.asking[0]) ?? 'Someone'} wants to join` });
  }
  for (const r of data.requests) list.push({ at: r.ts, tag: 'requests', title: 'Enclave', body: `${r.name} wants to add you as a contact` });
  return list.sort((a, b) => b.at - a.at)[0];
}

/** Settings ka "Send a test notification" abhi dabaya gaya ho. */
async function test() {
  const store = await caches.open('enclave');
  const at = await (await store.match('/local/test'))?.text();
  if (!at) return null;
  await store.delete('/local/test');
  return Date.now() - Number(at) < 120_000 ? { tag: 'test', title: 'Enclave', body: 'Notifications are working on this device.' } : null;
}

self.addEventListener('push', (e) => e.waitUntil((async () => {
  const n = (await test().catch(() => null)) ?? (await describe().catch(() => null)) ?? { tag: 'enclave', title: 'Enclave', body: 'New message' };
  await self.registration.showNotification(n.title, { body: n.body, tag: n.tag, renotify: true, icon: '/icon-192.png', data: n.tag });
})()));

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(`/#open=${encodeURIComponent(e.notification.data)}`);
    await open.focus();
    open.postMessage({ open: e.notification.data });
  })());
});
