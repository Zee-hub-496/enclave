// Browser aur iPhone par notifications. Push khali aata hai (us mein koi naam ya text nahi);
// naam yahan, isi device par, server ke jawab se banta hai.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

async function local() {
  const saved = await (await caches.open('enclave')).match('/local/chats');
  return new Map((saved ? await saved.json() : []).map((c) => [c.id, c]));
}

async function describe() {
  const res = await fetch('/api/me?brief=1');
  if (!res.ok) return null;
  const data = await res.json();
  const known = await local();
  const names = new Map(data.members.map((m) => [m.username, m.name]));
  const list = data.chats.filter((c) => c.unread && c.last && !known.get(c.id)?.muted).map((c) => {
    const sender = names.get(c.last.from) ?? 'Someone';
    const group = c.kind === 'group';
    return {
      at: c.last.ts, tag: c.id, title: known.get(c.id)?.name ?? (group ? 'Group' : sender),
      body: c.unread > 1 ? `${c.unread} new messages` : group ? `${sender}: new message` : 'New message',
    };
  });
  for (const r of data.requests) list.push({ at: r.ts, tag: 'requests', title: 'Enclave', body: `${r.name} wants to add you as a contact` });
  return list.sort((a, b) => b.at - a.at)[0];
}

self.addEventListener('push', (e) => e.waitUntil((async () => {
  const n = (await describe().catch(() => null)) ?? { tag: 'enclave', title: 'Enclave', body: 'New message' };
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
