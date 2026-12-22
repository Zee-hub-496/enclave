import * as crypt from './crypto.js';

const $ = (id) => document.getElementById(id);
const KEY = 'baithak.session';

const ERRORS = {
  bad_invite: 'Yeh invite code ghalat hai ya khatam ho chuka hai.',
  bad_username: 'Username 3 se 20 characters ka ho: a-z, 0-9 aur _',
  bad_name: 'Apna naam likhein.',
  username_taken: 'Yeh username kisi aur ne le liya hai.',
  bad_login: 'Username ya password ghalat hai.',
  too_many: 'Bohat zyada koshishein ho gayin. Thori dair baad dobara try karein.',
  offline: 'Server se rabta nahi ho raha. Internet check karein.',
};
const errorText = (e) => ERRORS[e.code] ?? 'Kuch ghalat ho gaya. Dobara try karein.';

async function api(path, body) {
  let res;
  try {
    res = await fetch(`/api/${path}`, body && {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  } catch {
    throw Object.assign(new Error('offline'), { code: 'offline' });
  }
  const data = await res.json().catch(() => ({ error: 'server' }));
  if (!res.ok) throw Object.assign(new Error(data.error), { code: data.error });
  return data;
}

// ---------- state ----------
let me = null;           // { username, name, isAdmin, publicKey, secretKey }
let members = new Map(); // username -> member
let chats = new Map();   // username -> { items: Map(cid -> message), more, loaded }
let current = null;      // khuli hui chat ka username
let ws = null;
let retry = 0;
let retryTimer = null;
const outbox = [];
let flushing = false;

const pins = {
  all: () => JSON.parse(localStorage.getItem(`baithak.pins.${me.username}`) ?? '{}'),
  set(username, key) {
    localStorage.setItem(`baithak.pins.${me.username}`, JSON.stringify({ ...this.all(), [username]: key }));
  },
};

const chatOf = (u) => {
  if (!chats.has(u)) chats.set(u, { items: new Map(), more: false, loaded: false });
  return chats.get(u);
};
const peerIn = (m) => (m.from === me.username ? m.to : m.from);
const byOrder = (a, b) => (a.id ?? Infinity) - (b.id ?? Infinity) || a.ts - b.ts;

function open(message) {
  const member = members.get(peerIn(message));
  const text = member && !member.keyChanged ? crypt.decrypt(member.shared, message) : null;
  return { ...message, text };
}

// ---------- login / signup ----------
function showAuth(which) {
  $('app').hidden = true;
  $('auth').hidden = false;
  $('login').hidden = which !== 'login';
  $('signup').hidden = which !== 'signup';
  const form = $(which);
  [...form.querySelectorAll('input')].find((i) => !i.value)?.focus();
}

function onSubmit(form, busyText, action) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const button = form.querySelector('.primary');
    const error = form.querySelector('.error');
    const label = button.textContent;
    error.textContent = '';
    button.disabled = true;
    button.textContent = busyText;
    // Key banane mein lamha lagta hai; pehle screen ko update hone dein.
    await new Promise((r) => setTimeout(r, 50));
    try {
      await action(Object.fromEntries(new FormData(form)));
      form.reset();
    } catch (err) {
      if (!err.code) console.error(err);
      error.textContent = err.message && err.code === 'local' ? err.message : errorText(err);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
}
const localError = (message) => Object.assign(new Error(message), { code: 'local' });

onSubmit($('login'), 'Khol rahe hain…', async ({ username, password }) => {
  username = username.trim().toLowerCase();
  if (!username || !password) throw localError('Username aur password dono likhein.');
  const { salt } = await api('salt', { username });
  const { authKey, wrapKey } = crypt.loginKeys(password, salt);
  const { publicKey, wrappedKey } = await api('login', { username, authKey });
  const secretKey = crypt.unwrapSecretKey(wrappedKey, wrapKey);
  if (crypt.publicKeyOf(secretKey) !== publicKey) throw localError('Account ki key theek nahi. Admin se baat karein.');
  localStorage.setItem(KEY, JSON.stringify({ username, secretKey }));
  await start();
});

onSubmit($('signup'), 'Keys bana rahe hain…', async ({ invite, name, username, password }) => {
  username = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) throw localError(ERRORS.bad_username);
  if (password.length < 10) throw localError('Password kam se kam 10 characters ka rakhein.');
  const { secretKey, upload } = crypt.createAccount(password);
  await api('signup', { invite: invite.trim(), name, username, ...upload });
  localStorage.setItem(KEY, JSON.stringify({ username, secretKey }));
  history.replaceState(null, '', '/');
  await start();
});

for (const b of document.querySelectorAll('[data-show]')) {
  b.addEventListener('click', () => showAuth(b.dataset.show));
}

function signOut() {
  localStorage.removeItem(KEY);
  clearTimeout(retryTimer);
  me = null; // pehle null, taake socket band hone par dobara connect na ho
  ws?.close();
  members = new Map();
  chats = new Map();
  outbox.length = 0;
  current = null;
  $('messages').replaceChildren();
  $('members').replaceChildren();
  $('text').value = '';
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  document.title = 'Baithak';
  showAuth('login');
}

$('logout').addEventListener('click', async () => {
  if (outbox.length && !confirm('Kuch messages abhi bheje nahi gaye. Phir bhi logout karein?')) return;
  try {
    await api('logout', {});
  } catch (e) {
    if (e.code === 'offline') return alert(ERRORS.offline);
  }
  signOut();
});

// ---------- data load ----------
async function refresh() {
  const data = await api('me');
  const session = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (!session || session.username !== data.me.username || crypt.publicKeyOf(session.secretKey) !== data.me.publicKey) {
    throw Object.assign(new Error('signed_out'), { code: 'signed_out' });
  }
  me = { ...data.me, secretKey: session.secretKey };
  const known = pins.all();
  members = new Map(data.members.map((m) => {
    if (!known[m.username]) pins.set(m.username, m.publicKey);
    m.keyChanged = !!known[m.username] && known[m.username] !== m.publicKey;
    m.shared = crypt.sharedKey(m.publicKey, me.secretKey);
    return [m.username, m];
  }));
  for (const m of members.values()) if (m.last) m.last = open(m.last);

  $('my-name').textContent = me.name;
  $('my-username').textContent = `@${me.username}`;
  $('invite').hidden = !me.isAdmin;
  $('ttl').textContent = `Messages ${data.ttlDays} din baad khud delete ho jate hain.`;
  if (current && !members.has(current)) closeChat();
}

async function start() {
  await refresh();
  $('auth').hidden = true;
  $('app').hidden = false;
  render();
  connect();
}

// Server se data aate waqt live events rok kar rakhte hain aur baad mein lagate hain,
// warna thora purana jawab naye message ya online status ko mita deta.
let loading = 0;
const held = [];
async function holdingEvents(work) {
  loading++;
  try {
    return await work();
  } finally {
    if (!--loading) for (const e of held.splice(0)) onEvent(e);
  }
}

// Connection wapas aane par jo kuch miss hua woh dobara server se lete hain.
async function resync() {
  await holdingEvents(async () => {
    await refresh();
    for (const c of chats.values()) c.loaded = false;
    if (current) await loadChat(current);
  });
  markRead();
  render();
  flush();
}

function connect() {
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = socket;
  socket.onopen = () => {
    retry = 0;
    $('offline').hidden = true;
    resync().catch(onSyncError);
  };
  socket.onmessage = (e) => onEvent(JSON.parse(e.data));
  socket.onclose = () => {
    if (!me || ws !== socket) return;
    $('offline').hidden = false;
    retryTimer = setTimeout(reconnect, Math.min(15_000, 500 * 2 ** retry++));
  };
}
function reconnect() {
  api('me').then(connect, (e) => {
    if (e.code === 'signed_out') return signOut();
    retryTimer = setTimeout(reconnect, Math.min(15_000, 500 * 2 ** retry++));
  });
}
function onSyncError(e) {
  if (e.code === 'signed_out') signOut();
  else ws?.close();
}
function hurry() {
  if (!me || document.hidden || $('offline').hidden) return;
  clearTimeout(retryTimer);
  retry = 0;
  reconnect();
}
addEventListener('online', hurry);
document.addEventListener('visibilitychange', () => { hurry(); markRead(); });

function onEvent(e) {
  if (!me) return;
  if (loading) { held.push(e); return; }
  if (e.type === 'members') {
    resync().catch(onSyncError);
    return;
  }
  const m = members.get(e.username ?? e.by ?? e.peer ?? (e.message && peerIn(e.message)));
  if (!m) return;
  if (e.type === 'presence') m.online = e.online;
  if (e.type === 'seen') m.seen = Math.max(m.seen, e.id);
  if (e.type === 'read' && !(m.last?.from === m.username && m.last.id > e.id)) m.unread = 0;
  if (e.type === 'message') addMessage(m, e.message);
  if (e.type === 'deleted') {
    const chat = chatOf(m.username);
    for (const [cid, item] of chat.items) if (item.id === e.id) chat.items.delete(cid);
    if (m.last?.id === e.id) m.last = [...chat.items.values()].filter((i) => i.id).sort(byOrder).at(-1) ?? null;
    if (m.last === null || m.unread) resync().catch(onSyncError);
  }
  render();
}

function addMessage(member, raw) {
  const chat = chatOf(member.username);
  const item = open(raw);
  const isNew = !member.last || member.last.id < raw.id;
  chat.items.set(raw.cid, item);
  if (isNew) member.last = item;
  if (isNew && raw.from !== me.username) {
    member.unread++;
    if (current === member.username) markRead();
  }
}

async function loadChat(username, before) {
  const chat = chatOf(username);
  const data = await api(`messages?with=${username}${before ? `&before=${before}` : ''}`);
  if (!before) {
    // Taaza safha: server par delete ho chuke messages yahan se bhi hata dein.
    for (const [cid, i] of chat.items) if (i.id) chat.items.delete(cid);
  }
  for (const m of data.messages) chat.items.set(m.cid, open(m));
  chat.more = data.more;
  chat.loaded = true;
}

function markRead() {
  const m = members.get(current);
  if (!m || document.hidden || m.keyChanged) return;
  const last = [...chatOf(current).items.values()].filter((i) => i.id && i.from === current).sort(byOrder).at(-1);
  if (!last || !m.unread) return;
  m.unread = 0;
  api('read', { peer: current, id: last.id }).catch(() => {});
}

// ---------- bhejna ----------
$('composer').addEventListener('submit', (e) => {
  e.preventDefault();
  const m = members.get(current);
  const text = $('text').value.trim();
  if (!text || !m || m.keyChanged) return;
  const item = { from: me.username, to: m.username, cid: crypt.randomId(), text, ts: Date.now() };
  item.box = crypt.encrypt(m.shared, item);
  chatOf(m.username).items.set(item.cid, item);
  outbox.push(item);
  $('text').value = '';
  grow();
  render(true);
  flush();
});

async function flush() {
  if (flushing) return;
  flushing = true;
  try {
    while (outbox.length) {
      const item = outbox[0];
      try {
        const { message } = await api('send', { to: item.to, cid: item.cid, box: item.box });
        const m = members.get(item.to);
        if (m) addMessage(m, message);
      } catch (e) {
        if (e.code === 'signed_out') return signOut();
        if (e.code === 'offline') { setTimeout(flush, 3000); return; }
        item.failed = true;
      }
      if (outbox[0] === item) outbox.shift();
      if (me) render();
    }
  } finally {
    flushing = false;
  }
}

function resend(item) {
  item.failed = false;
  outbox.push(item);
  render();
  flush();
}

async function remove(item) {
  if (!confirm('Yeh message dono taraf se delete karein?')) return;
  try { await api('delete', { id: item.id }); } catch (e) { if (e.code !== 'no_message') alert(errorText(e)); }
}

// ---------- screen ----------
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c != null));
  return el;
}
const clock = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
function dayName(ts) {
  const midnight = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(ts)) / 86_400_000);
  if (days <= 0) return 'Aaj';
  if (days === 1) return 'Kal';
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function render(toBottom = false) {
  if (!me) return;
  renderMembers();
  renderChat(toBottom);
  const unread = [...members.values()].reduce((n, m) => n + m.unread, 0);
  document.title = unread ? `(${unread}) Baithak` : 'Baithak';
}

function renderMembers() {
  const list = [...members.values()].sort((a, b) => (b.last?.ts ?? 0) - (a.last?.ts ?? 0) || a.name.localeCompare(b.name));
  const focused = document.activeElement?.dataset?.user;
  $('members').replaceChildren(...list.map((m) => {
    const last = m.last && (m.last.text ?? 'Yeh message khul nahi saka');
    const row = h('button', { className: 'member' },
      h('span', { className: `avatar${m.online ? ' online' : ''}`, ariaHidden: 'true' }, [...m.name][0].toUpperCase()),
      h('span', { className: 'member-main' },
        h('span', { className: 'member-name', textContent: m.name }),
        h('span', { className: 'member-last', dir: 'auto' },
          last ? (m.last.from === me.username ? `Aap: ${last}` : last) : 'Abhi koi message nahi')),
      h('span', { className: 'member-side' },
        m.last && h('time', { textContent: dayName(m.last.ts) === 'Aaj' ? clock(m.last.ts) : dayName(m.last.ts) }),
        m.unread ? h('span', { className: 'badge', textContent: m.unread, ariaLabel: `${m.unread} naye messages` }) : null));
    row.dataset.user = m.username;
    if (m.username === current) row.setAttribute('aria-current', 'true');
    row.addEventListener('click', () => openChat(m.username));
    return row;
  }));
  if (focused) $('members').querySelector(`[data-user="${focused}"]`)?.focus();
  $('nochat-text').textContent = list.length ? 'Baat shuru karne ke liye koi dost chunein.'
    : me.isAdmin ? 'Baithak abhi khali hai. "Dost bulayein" se pehla invite link banayein.'
      : 'Abhi yahan koi aur dost nahi hai.';
}

function renderChat(toBottom) {
  const m = members.get(current);
  $('app').classList.toggle('in-chat', !!m);
  $('open').hidden = !m;
  $('nochat').hidden = !!m;
  if (!m) return;

  $('peer-name').textContent = m.name;
  $('peer-state').textContent = m.online ? 'Online' : `@${m.username}`;
  $('warning').hidden = !m.keyChanged;
  $('text').disabled = m.keyChanged;

  const chat = chatOf(current);
  const scroll = $('scroll');
  const nearEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
  const fromEnd = scroll.scrollHeight - scroll.scrollTop;
  $('older').hidden = !chat.more;

  const rows = [];
  let day = null;
  for (const item of [...chat.items.values()].sort(byOrder)) {
    const d = dayName(item.ts);
    if (d !== day) rows.push(h('li', { className: 'day', textContent: (day = d) }));
    rows.push(messageRow(item, m));
  }
  if (!rows.length && chat.loaded) {
    rows.push(h('li', { className: 'day', textContent: 'Yahan ke messages sirf aap dono parh sakte hain.' }));
  }
  $('messages').replaceChildren(...rows);
  scroll.scrollTop = toBottom || nearEnd ? scroll.scrollHeight : scroll.scrollHeight - fromEnd;
}

function messageRow(item, m) {
  const mine = item.from === me.username;
  const status = !mine ? '' : item.failed ? ' · Nahi gaya' : !item.id ? ' · Bhej rahe hain…'
    : item.id <= m.seen ? ' · Dekh liya' : ' · Bhej diya';
  let action = null;
  if (item.failed) {
    action = h('button', { className: 'link', textContent: 'Dobara bhejein' });
    action.addEventListener('click', () => resend(item));
  } else if (mine && item.id) {
    action = h('button', { className: 'link delete', textContent: 'Delete' });
    action.addEventListener('click', () => remove(item));
  }
  return h('li', { className: `message ${mine ? 'mine' : 'theirs'}` },
    h('p', { className: `bubble${item.text === null ? ' broken' : ''}`, dir: 'auto',
      textContent: item.text ?? 'Yeh message khul nahi saka' }),
    h('div', { className: 'info' }, action, h('span', { textContent: clock(item.ts) + status })));
}

// ---------- chat kholna / band karna ----------
const drafts = new Map();

async function openChat(username) {
  if (current === username) return;
  if (current) drafts.set(current, $('text').value);
  const state = { chat: username };
  if (history.state?.chat) history.replaceState(state, '');
  else history.pushState(state, '');
  current = username;
  $('text').value = drafts.get(username) ?? '';
  render(true);
  grow();
  if (matchMedia('(pointer: fine)').matches) $('text').focus();
  try {
    if (!chatOf(username).loaded) await holdingEvents(() => loadChat(username));
  } catch (e) {
    if (e.code === 'signed_out') return signOut();
  }
  if (current !== username) return;
  markRead();
  render(true);
}

function closeChat() {
  if (current) drafts.set(current, $('text').value);
  current = null;
  render();
}
addEventListener('popstate', () => { if (me && !history.state?.chat) closeChat(); });
$('back').addEventListener('click', () => (history.state?.chat ? history.back() : closeChat()));

$('older').addEventListener('click', async () => {
  const username = current;
  const oldest = Math.min(...[...chatOf(username).items.values()].map((i) => i.id ?? Infinity));
  try {
    await holdingEvents(() => loadChat(username, oldest));
    render();
  } catch (e) { alert(errorText(e)); }
});

function grow() {
  const t = $('text');
  t.style.height = 'auto';
  t.style.height = `${Math.min(t.scrollHeight, 140)}px`;
}
$('text').addEventListener('input', grow);
$('text').addEventListener('keydown', (e) => {
  // Computer par Enter bhejta hai; phone par Enter nayi line banata hai.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});

// ---------- dialogs ----------
for (const b of document.querySelectorAll('[data-close]')) {
  b.addEventListener('click', () => b.closest('dialog').close());
}

$('invite').addEventListener('click', async () => {
  try {
    const { code, days } = await api('invite', {});
    $('invite-link').value = `${location.origin}/#invite=${code}`;
    $('invite-days').textContent = days;
    $('copy').textContent = 'Link copy karein';
    $('invite-dialog').showModal();
  } catch (e) { alert(errorText(e)); }
});
$('copy').addEventListener('click', async () => {
  $('invite-link').select();
  try {
    await navigator.clipboard.writeText($('invite-link').value);
    $('copy').textContent = 'Copy ho gaya';
  } catch {
    $('copy').textContent = 'Link select hai, khud copy karein';
  }
});

$('verify').addEventListener('click', () => {
  const m = members.get(current);
  $('verify-title').textContent = `${m.name} ko verify karein`;
  $('safety').replaceChildren(...crypt.safetyNumber(me, m).map((g) => h('span', { textContent: g })));
  $('remove').hidden = !me.isAdmin;
  $('verify-dialog').showModal();
});
$('remove').addEventListener('click', async () => {
  const m = members.get(current);
  if (!confirm(`${m.name} ka account aur us ke saare messages delete ho jayenge. Pakka?`)) return;
  try {
    await api('remove', { username: m.username });
    $('verify-dialog').close();
  } catch (e) { alert(errorText(e)); }
});
$('accept-key').addEventListener('click', () => {
  const m = members.get(current);
  pins.set(m.username, m.publicKey);
  resync().catch(onSyncError);
});

// ---------- shuruaat ----------
await crypt.ready;
history.replaceState(null, '');
// Invite code # ke baad hota hai, is liye link kholne par server ke log mein nahi jata.
function inviteFromLink() {
  const code = new URLSearchParams(location.hash.slice(1)).get('invite');
  if (code) $('signup').elements.invite.value = code;
  return code;
}
const invite = inviteFromLink();
addEventListener('hashchange', () => { if (inviteFromLink() && !me) showAuth('signup'); });
if (localStorage.getItem(KEY)) {
  try {
    await start();
  } catch (e) {
    if (e.code === 'signed_out') signOut();
    else {
      // Server band hai: login na hatayein, bas dobara koshish karte rahein.
      showAuth('login');
      $('login').querySelector('.error').textContent = errorText(e);
      const again = setInterval(() => start().then(() => clearInterval(again), (x) => {
        if (x.code === 'signed_out') { clearInterval(again); signOut(); }
      }), 4000);
    }
  }
} else {
  showAuth(invite ? 'signup' : 'login');
}
