import * as crypt from './crypto.js';
import { api, errorText, failure, upload } from './net.js';
import * as media from './media.js';
import { ask, burst, centre, flip, messageIn, messageOut, move, onSwipe, toast, transition, zoom } from './motion.js';

const $ = (id) => document.getElementById(id);
const native = window.BaithakAndroid; // sirf Android app ke andar hota hai
const KEY = 'baithak.session';
const KINDS = new Set(['text', 'image', 'video', 'voice', 'file']);
const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const EMOJI = {
  Smileys: '😀😁😂🤣😊😇🙂😉😍🥰😘😋😜🤪😎🤓🥳🤗🤔🤨😐😏🙄😬😴🤤😷🤒😮😳🥺😢😭😤😡🤯😱😰😈💀🤡👻',
  People: '👍👎👌🤞🤟🤘🤙👋👏🙌🙏💪🤝👊🤛🤜👉👈👆👇🤷🤦🙋🏃💃🕺👶👦👧👨👩👴👵',
  Symbols: '💛💚💙💜🖤🤍💔💕💖💯🔥✨💥💫⭐✅❌❓❗💤🎵🔔🔒🔑',
  'Food and nature': '🍵🍛🍕🍔🍟🍗🍖🍎🥭🍉🍇🍓🍰🎂🍩🍪🍫🥤🌹🌸🌻🌳🌙🌞🌈🌊🐱🐶🐄🐐🐓🦁',
  Things: '🎉🎁🎈🏏⚽🏀🎮🎬📷📱💻📚📝📞💰💳🚗🏠🚀🛫🕌🏥🏫⏰📅📍🛒👕👟💍',
};

// ---------- state ----------
let me = null;            // { username, name, isAdmin, publicKey, secretKey, self, photo, about }
let people = new Map();   // username -> dost
let chats = new Map();    // chat id -> chat
let current = null;       // khuli hui chat ki id
let settings = { ttlDays: 7, maxFile: 25 * 1024 * 1024 };
let ws = null;
let retry = 0;
let retryTimer = null;
let asleep = false;       // Android app background mein: wahan service notifications sambhalti hai
let wanted = null;        // notification se aayi chat, login mukammal hone tak
const outbox = { text: [], file: [] };
const drafts = new Map(); // chat id -> { text, reply, edit }

const store = (name) => {
  const key = () => `baithak.${name}.${me.username}`;
  return {
    all: () => JSON.parse(localStorage.getItem(key()) ?? '{}'),
    set(id, value) {
      const all = this.all();
      if (value === undefined) delete all[id]; else all[id] = value;
      localStorage.setItem(key(), JSON.stringify(all));
    },
  };
};
const pins = store('pins');     // har dost ki pehli dafa dekhi hui key
const groups = store('groups'); // group ki aakhri sahi maloomat, taake server purani wapas na de sake
const muted = store('muted');

const directId = (a, b) => [a, b].sort().join(':');
const peerOf = (chat) => chat.id.split(':').find((u) => u !== me.username);
const personName = (username) => (username === me.username ? 'You' : people.get(username)?.name ?? username);
const contacts = () => [...people.values()].filter((p) => p.friend);
const titleOf = (chat) => (chat.kind === 'group' ? chat.title : personName(peerOf(chat)));
const photoOf = (chat) => (chat.kind === 'group' ? chat.photo : people.get(peerOf(chat))?.photo);
const isMuted = (id) => !!muted.all()[id];
const byOrder = (a, b) => (a.id ?? Infinity) - (b.id ?? Infinity) || a.ts - b.ts;
const sorted = (chat) => [...chat.items.values()].sort(byOrder);
const sharedWith = (username) => {
  if (username === me.username) return me.self;
  const p = people.get(username);
  return p && !p.keyChanged ? p.shared : null;
};

function newChat(id, kind) {
  return { id, kind, members: new Map(), unread: 0, last: null, items: new Map(), more: false, loaded: false, typing: new Map(), rows: new Map(), fresh: new Set() };
}

// Message sirf un logon ke liye lock hota hai jo group ke malik ki seal shuda list mein hain.
function recipients(chat) {
  const names = chat.kind === 'group' ? chat.sealedMembers.filter((u) => chat.members.has(u)) : [peerOf(chat)];
  return [me.username, ...names.filter((u) => u !== me.username)]
    .map((username) => ({ username, shared: sharedWith(username) })).filter((r) => r.shared);
}

// Dost ka app badla hua bhi ho sakta hai: sirf jaani pehchani shakal ka data aage jane dein.
function checked(c) {
  if (!KINDS.has(c?.kind) || (c.kind === 'text' ? typeof c.text !== 'string' : typeof c.file?.id !== 'string' || typeof c.file.key !== 'string')) return null;
  const text = (v) => (typeof v === 'string' ? v : '');
  const file = c.kind === 'text' ? undefined : { ...c.file, name: text(c.file.name).slice(0, 120) || 'file', type: text(c.file.type), size: Number(c.file.size) || 0, thumb: text(c.file.thumb) };
  const reply = c.reply ? { cid: text(c.reply.cid), from: text(c.reply.from), text: text(c.reply.text) } : null;
  return { kind: c.kind, text: text(c.text), file, reply, forwarded: !!c.forwarded };
}

function readMessage(raw) {
  const chat = chats.get(raw.chat);
  let content = null;
  if (raw.v1) {
    const peer = peerOf(chat);
    const shared = sharedWith(peer);
    content = shared && crypt.decryptV1(shared, raw, raw.from === me.username ? peer : me.username);
  } else {
    const shared = sharedWith(raw.from);
    content = shared && raw.key ? crypt.unseal(raw, raw, shared) : null;
  }
  content = checked(content);
  const reactions = [];
  for (const r of raw.reactions) {
    const shared = sharedWith(r.from);
    const c = shared && r.key && crypt.unseal(r, { from: r.from, chat: raw.chat }, shared);
    if (c?.kind === 'react' && c.target === raw.cid && typeof c.emoji === 'string') reactions.push({ from: r.from, emoji: c.emoji.slice(0, 16) });
  }
  return { id: raw.id, chat: raw.chat, cid: raw.cid, from: raw.from, ts: raw.ts, edited: raw.edited, content, reactions };
}

function readGroup(chat, raw) {
  const known = groups.all()[chat.id];
  const from = raw.info?.from;
  const shared = from && sharedWith(from);
  const info = shared && raw.info.key && (!known || known.owner === from)
    ? crypt.unseal(raw.info, { from, chat: chat.id }, shared) : null;
  let best = known;
  if (info?.kind === 'group' && Array.isArray(info.members) && (!known || info.version >= known.version)) {
    best = { owner: from, version: info.version, name: String(info.name).slice(0, 40), photo: typeof info.photo === 'string' ? info.photo : null, members: info.members };
    if (JSON.stringify(best) !== JSON.stringify(known)) groups.set(chat.id, best);
  }
  chat.owner = raw.owner;
  chat.version = best?.version ?? 0;
  chat.title = best?.name ?? 'Group';
  chat.photo = best?.photo;
  chat.sealedMembers = best?.members ?? [];
}

// ---------- server se data ----------
async function refresh() {
  const data = await api('me');
  const session = JSON.parse(localStorage.getItem(KEY) ?? 'null');
  if (!session || session.username !== data.me.username || crypt.publicKeyOf(session.secretKey) !== data.me.publicKey) {
    throw failure('signed_out');
  }
  const newRequest = data.requests.find((r) => !settings.requests?.some((k) => k.username === r.username));
  if (newRequest && settings.requests) notifyBrowser('requests', 'Enclave', `${newRequest.name} wants to add you as a contact`);
  settings = data;
  const self = crypt.sharedKey(data.me.publicKey, session.secretKey);
  me = { ...data.me, secretKey: session.secretKey, self };
  const mine = data.me.profile?.key && crypt.unseal(data.me.profile, { from: me.username, chat: 'profile' }, self);
  me.photo = mine?.photo ?? null;
  me.about = mine?.about ?? '';

  const known = pins.all();
  people = new Map(data.members.map((p) => {
    if (!known[p.username]) pins.set(p.username, p.publicKey);
    p.keyChanged = !!known[p.username] && known[p.username] !== p.publicKey;
    p.shared = crypt.sharedKey(p.publicKey, me.secretKey);
    const profile = !p.keyChanged && p.profile?.key && crypt.unseal(p.profile, { from: p.username, chat: 'profile' }, p.shared);
    p.photo = typeof profile?.photo === 'string' ? profile.photo : null;
    p.about = typeof profile?.about === 'string' ? profile.about : '';
    return [p.username, p];
  }));

  const old = chats;
  chats = new Map();
  for (const raw of data.chats) {
    const chat = old.get(raw.id) ?? newChat(raw.id, raw.kind);
    chat.members = new Map(raw.members.map((m) => [m.username, m]));
    chat.unread = raw.unread;
    if (raw.kind === 'group') readGroup(chat, raw);
    chats.set(raw.id, chat);
    chat.last = raw.last && readMessage(raw.last);
  }
  // Jin contacts se abhi baat nahi hui woh bhi list mein hon.
  for (const { username } of contacts()) {
    const id = directId(me.username, username);
    if (chats.has(id)) continue;
    const chat = old.get(id) ?? newChat(id, 'direct');
    for (const u of [me.username, username]) chat.members.set(u, { username: u, read: 0, delivered: 0 });
    chats.set(id, chat);
  }
  if (current && !chats.has(current)) closeChat();

  // Naya dost aaye to meri photo aur status us ke liye bhi lock kar dein.
  if (mine && profileReaders().some((u) => !data.me.profileFor.includes(u))) {
    saveProfile(me.name, me.photo, me.about, true).catch(() => {});
  }
}

// Photo aur status contacts aur group ke saathi dekh sakte hain; block kiye hue nahi.
function profileReaders() {
  const hidden = new Set(settings.blocked.map((b) => b.username));
  return [...people.values()].filter((p) => !p.keyChanged && !hidden.has(p.username))
    .sort((a, b) => b.friend - a.friend).slice(0, 900).map((p) => p.username);
}
function saveProfile(name, photo, about, quiet = false) {
  const to = [me.username, ...profileReaders()].map((username) => ({ username, shared: sharedWith(username) })).filter((r) => r.shared);
  return api('profile', { name, quiet, ...crypt.seal({ kind: 'profile', photo, about }, { from: me.username, chat: 'profile', cid: crypt.randomId() }, to) });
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

async function loadChat(chat, before) {
  const data = await api(`messages?chat=${encodeURIComponent(chat.id)}${before ? `&before=${before}` : ''}`);
  if (!before) for (const [cid, i] of chat.items) if (i.id) chat.items.delete(cid);
  for (const raw of data.messages) chat.items.set(raw.cid, readMessage(raw));
  chat.more = data.more;
  chat.loaded = true;
}

async function resync() {
  await holdingEvents(async () => {
    await refresh();
    for (const c of chats.values()) c.loaded = false;
    if (current) await loadChat(chats.get(current));
  });
  if (!me) return;
  markRead();
  render();
  openWanted();
  wanted = null;
  flush('text');
  flush('file');
}

// Notification dabane par app ke paas aksar purani list hoti hai: jo chahiye woh na mile to server se taza list ke baad kholein.
function openWanted() {
  if (!me || !wanted) return;
  if (wanted === 'requests' ? !settings.requests.length : !chats.has(wanted)) return;
  const id = wanted;
  wanted = null;
  if (id === 'requests') showRequests(); else openChat(id);
}

async function start() {
  await refresh();
  if (!me) return;
  // Login ke baad app mehrab se khulti hai.
  await transition($('auth').hidden ? 'fade' : 'open', () => {
    $('boot').hidden = $('auth').hidden = true;
    $('app').hidden = false;
    stopHero();
    render();
  }, $('auth').hidden ? null : centre($('hero')));
  openWanted();
  connect();
  keepPush();
  native?.signedIn();
}

function connect() {
  if (asleep) return;
  const socket = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws = socket;
  socket.onopen = () => {
    retry = 0;
    $('offline').hidden = true;
    resync().catch(onSyncError);
  };
  socket.onmessage = (e) => onEvent(JSON.parse(e.data));
  socket.onclose = () => {
    if (!me || ws !== socket || asleep) return;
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
  if (e.code === 'signed_out') return signOut();
  if (!e.code) console.error(e);
  ws?.close();
}
function hurry() {
  if (!me || document.hidden || $('offline').hidden) return;
  clearTimeout(retryTimer);
  retry = 0;
  reconnect();
}
addEventListener('online', hurry);
document.addEventListener('visibilitychange', () => {
  if ((native || pushOn) && me) {
    asleep = document.hidden;
    clearTimeout(retryTimer);
    retry = 0;
    if (asleep) ws?.close();
    else reconnect();
  } else {
    hurry();
  }
  markRead();
});

// ---------- live khabrein ----------
function onEvent(e) {
  if (!me) return;
  if (loading) { held.push(e); return; }
  if (e.type === 'members' || e.type === 'chats') return void resync().catch(onSyncError);
  if (e.type === 'presence') {
    const p = people.get(e.username);
    if (p) { p.online = e.online; p.lastSeen = e.lastSeen ?? p.lastSeen; }
    return render();
  }
  const chat = chats.get(e.chat ?? e.message?.chat);
  if (!chat) return void resync().catch(onSyncError);
  if (e.type === 'message') addMessage(chat, e.message);
  if (e.type === 'update') {
    const item = readMessage(e.message);
    if (chat.items.has(item.cid)) chat.items.set(item.cid, item);
    if (chat.last?.id === item.id) chat.last = item;
  }
  if (e.type === 'receipt') {
    const m = chat.members.get(e.username);
    if (m) { m.read = Math.max(m.read, e.read ?? 0); m.delivered = Math.max(m.delivered, e.delivered ?? 0); }
  }
  if (e.type === 'read' && !(chat.last && chat.last.from !== me.username && chat.last.id > e.id)) chat.unread = 0;
  if (e.type === 'typing') {
    chat.typing.set(e.username, { kind: e.kind, until: Date.now() + 5000 });
    setTimeout(() => me && render(), 5100);
  }
  if (e.type === 'deleted') {
    const [cid] = [...chat.items].find(([, i]) => i.id === e.id) ?? [];
    const drop = () => {
      chat.items.delete(cid);
      if (!me) return;
      if (chat.last?.id === e.id || chat.unread) resync().catch(onSyncError);
      render();
    };
    if (chat.id === current && cid) return void messageOut(chat.rows.get(cid)?.el).then(drop);
    return drop();
  }
  render();
}

function addMessage(chat, raw) {
  const item = readMessage(raw);
  const isNew = !chat.last || chat.last.id < raw.id;
  if (isNew && !chat.items.has(raw.cid)) chat.fresh.add(raw.cid);
  chat.items.set(raw.cid, item);
  if (isNew) chat.last = item;
  if (!isNew || raw.from === me.username) return;
  chat.typing.delete(raw.from);
  chat.unread++;
  if (current === chat.id && !document.hidden) markRead();
  else if (!isMuted(chat.id)) notifyBrowser(chat.id, titleOf(chat), 'New message');
}

function notifyBrowser(tag, title, body) {
  if (native || !document.hidden || window.Notification?.permission !== 'granted') return;
  try {
    const n = new Notification(title, { body, tag, icon: '/icon-192.png' });
    n.onclick = () => { window.focus(); window.baithak.open(tag); n.close(); };
  } catch { /* phone browsers yeh tareeqa nahi mante */ }
}

function markRead() {
  const chat = chats.get(current);
  if (!chat || document.hidden || !chat.unread || !chat.loaded) return;
  const last = sorted(chat).filter((i) => i.id).at(-1);
  if (!last) return;
  chat.unread = 0;
  api('read', { chat: chat.id, id: last.id }).catch(() => {});
}

// ---------- bhejna ----------
function queue(chat, content, blob) {
  const item = { chat: chat.id, cid: crypt.randomId(), from: me.username, ts: Date.now(), content, blob, reactions: [], progress: 0 };
  chat.items.set(item.cid, item);
  chat.fresh.add(item.cid);
  const lane = blob ? 'file' : 'text';
  outbox[lane].push(item);
  if (chat.id === current) render(true);
  flush(lane);
}

const flushing = { text: false, file: false };
async function flush(lane) {
  if (flushing[lane] || !me) return;
  flushing[lane] = true;
  const list = outbox[lane];
  try {
    while (list.length) {
      const item = list[0];
      try {
        await deliver(item);
      } catch (e) {
        if (e.code === 'signed_out') return signOut();
        if (e.code === 'offline') { setTimeout(() => flush(lane), 3000); return; }
        if (!e.code) console.error(e);
        item.failed = e.code === 'server' ? 'Not sent.' : errorText(e);
      }
      if (list[0] === item) list.shift();
      if (me) render();
    }
  } finally {
    flushing[lane] = false;
  }
}

async function deliver(item) {
  const chat = chats.get(item.chat);
  if (!chat) throw failure('no_chat');
  if (item.blob && !item.content.file.id) {
    const { key, data } = crypt.encryptFile(new Uint8Array(await item.blob.arrayBuffer()));
    const id = await upload(chat.id, data, (p) => { item.progress = p; if (current === chat.id) render(); });
    media.rememberBlob(id, item.blob);
    item.content = { ...item.content, file: { ...item.content.file, id, key } };
  }
  const sealed = crypt.seal(item.content, { from: me.username, chat: chat.id, cid: item.cid }, recipients(chat));
  const { message } = await api('send', { chat: chat.id, ...sealed, file: item.content.file?.id });
  if (chats.has(chat.id)) addMessage(chats.get(chat.id), message);
}

function resend(item) {
  item.failed = null;
  const lane = item.blob ? 'file' : 'text';
  outbox[lane].push(item);
  render();
  flush(lane);
}

const draft = () => {
  if (!drafts.has(current)) drafts.set(current, { text: '', reply: null, edit: null });
  return drafts.get(current);
};
const quoteOf = (item) => item && { cid: item.cid, from: item.from, text: previewOf(item.content).slice(0, 160) };

$('composer').addEventListener('submit', async (e) => {
  e.preventDefault();
  const chat = chats.get(current);
  const text = $('text').value.trim();
  if (!text || !chat || blockedBy(chat)) return;
  const { reply, edit } = draft();
  $('text').value = '';
  drafts.delete(current);
  lastTyping = 0;
  grow();
  if (edit) {
    render();
    if (text === edit.content.text) return;
    const content = { ...edit.content, text };
    try {
      await api('edit', { id: edit.id, ...crypt.seal(content, { from: me.username, chat: chat.id, cid: edit.cid }, recipients(chat)) });
    } catch (err) { toast(errorText(err)); }
  } else {
    queue(chat, { kind: 'text', text, reply: quoteOf(reply) });
  }
});

async function react(item, emoji) {
  const chat = chats.get(item.chat);
  const mine = item.reactions.find((r) => r.from === me.username);
  try {
    if (mine?.emoji === emoji) await api('react', { id: item.id });
    else {
      await api('react', { id: item.id, ...crypt.seal({ kind: 'react', target: item.cid, emoji },
        { from: me.username, chat: chat.id, cid: crypt.randomId() }, recipients(chat)) });
    }
  } catch (e) { toast(errorText(e)); }
}

async function removeMessage(item) {
  if (!await ask('Delete this message for everyone?', 'Delete')) return;
  if (!item.id) { chats.get(item.chat).items.delete(item.cid); return render(); }
  try { await api('delete', { id: item.id }); } catch (e) { if (e.code !== 'no_message') toast(errorText(e)); }
}

let lastTyping = 0;
function sendTyping(kind) {
  if (Date.now() - lastTyping < 2500 || ws?.readyState !== 1) return;
  lastTyping = Date.now();
  ws.send(JSON.stringify({ typing: kind, chat: current }));
}

// ---------- photo, video, file ----------
let picked = [];
function offerFiles(files) {
  const chat = chats.get(current);
  files = [...files];
  if (!files.length || !chat || blockedBy(chat)) return;
  const small = files.filter((f) => f.type.startsWith('image/') || f.size <= settings.maxFile);
  if (small.length < files.length) toast(`Files can be up to ${Math.floor(settings.maxFile / 1048576)} MB.`);
  if (!small.length) return;
  picked = small;
  const first = picked[0];
  const kind = first.type.split('/')[0];
  const url = URL.createObjectURL(first);
  $('preview-title').textContent = picked.length > 1 ? `Send ${picked.length} files` : `Send to ${titleOf(chat)}`;
  $('preview-body').replaceChildren(
    kind === 'image' ? h('img', { src: url, alt: '' })
      : kind === 'video' ? h('video', { src: url, controls: true })
        : h('p', { textContent: `${first.name} (${sizeText(first.size)})` }));
  $('caption').value = '';
  $('preview').showModal();
  $('preview').addEventListener('close', () => URL.revokeObjectURL(url), { once: true });
}

$('preview-send').addEventListener('click', async () => {
  const chat = chats.get(current);
  const caption = $('caption').value.trim();
  const files = picked;
  $('preview').close();
  for (const [n, f] of files.entries()) await queueFile(chat, f, n ? '' : caption);
});

async function queueFile(chat, f, text = '') {
  const reply = quoteOf(drafts.get(chat.id)?.reply);
  if (reply) drafts.get(chat.id).reply = null;
  const base = { name: (f.name ?? 'file').slice(0, 120), type: f.type, size: f.size };
  if (f.type.startsWith('image/')) {
    try {
      const { blob, ...shape } = await media.preparePhoto(f);
      return queue(chat, { kind: 'image', text, reply, file: { ...base, ...shape, type: blob.type, size: blob.size } }, blob);
    } catch { /* browser yeh photo nahi khol sakta: aam file ki tarah bhejein */ }
  }
  if (f.size > settings.maxFile) return toast(errorText({ code: 'too_big' }));
  queue(chat, { kind: /^video\/(mp4|webm|quicktime|3gpp)$/.test(f.type) ? 'video' : 'file', text, reply, file: base }, f);
}

async function saveFile(file) {
  try {
    const { blob, url } = await media.fileBlob(file);
    if (!native) return h('a', { href: url, download: file.name }).click();
    native.saveStart(file.name, file.type || 'application/octet-stream');
    const bytes = new Uint8Array(await blob.arrayBuffer());
    for (let i = 0; i < bytes.length; i += 393_216) {
      let text = '';
      for (const b of bytes.subarray(i, i + 393_216)) text += String.fromCharCode(b);
      native.saveChunk(btoa(text));
    }
    native.saveEnd();
  } catch (e) { toast(e.code === 'no_file' ? 'This file is no longer on the server.' : errorText(e)); }
}

async function forward(item, chat) {
  const { file, kind, text } = item.content;
  if (!file) return queue(chat, { kind, text, forwarded: true });
  try {
    const { blob } = await media.fileBlob(file);
    const { id, key, ...shape } = file;
    queue(chat, { kind, text, file: shape, forwarded: true }, blob);
  } catch (e) { toast(errorText(e)); }
}

// ---------- voice note ----------
let recording = null;
async function record() {
  const chat = chats.get(current);
  if (recording || !chat || blockedBy(chat)) return;
  try {
    media.stopPlayer();
    recording = await media.startRecording((seconds, level) => {
      $('rec-time').textContent = minutes(seconds);
      showLevel(level);
      sendTyping('voice');
      if (seconds > 900) finishRecording(true);
    });
    recording.chat = chat.id;
  } catch {
    recording = null;
    return toast('Microphone access is blocked. Allow it in your phone or browser settings.');
  }
  $('rec-time').textContent = '0:00';
  $('rec-wave').replaceChildren();
  render();
}
// Awaaz ke sath sath barhti ghat-ti lakeerein
function showLevel(level) {
  const bar = h('i');
  bar.style.height = `${Math.round(Math.min(1, level * 2.2) * 30)}px`;
  const wave = $('rec-wave');
  wave.append(bar);
  if (wave.children.length > 90) wave.firstChild.remove();
  move(bar, [{ transform: 'scaleY(.1)' }, { transform: 'none' }], { duration: 180 });
}
async function finishRecording(send) {
  const r = recording;
  recording = null;
  if (!r) return;
  render();
  if (!send) return r.cancel();
  const { blob, seconds, peaks } = await r.finish();
  const chat = chats.get(r.chat);
  if (seconds < 0.7 || !chat) return;
  const reply = quoteOf(drafts.get(chat.id)?.reply);
  if (reply) drafts.get(chat.id).reply = null;
  queue(chat, { kind: 'voice', reply, file: { name: 'voice', type: blob.type, size: blob.size, seconds, peaks } }, blob);
}
$('mic').addEventListener('click', record);
$('rec-cancel').addEventListener('click', () => finishRecording(false));
$('rec-send').addEventListener('click', () => finishRecording(true));
media.player.onChange = () => { if (me && current) renderChat(); };

// ---------- chhote auzaar ----------
function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter((c) => c != null && c !== false));
  return el;
}
function icon(name, className = '') {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#i-${name}`);
  if (className) svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  svg.append(use);
  return svg;
}
const button = (props, onclick, ...children) => {
  const b = h('button', { type: 'button', ...props }, ...children);
  b.addEventListener('click', onclick);
  return b;
};
const hue = (text) => [...text].reduce((n, c) => (n * 31 + c.codePointAt(0)) >>> 0, 7) % 8;
const initials = (name) => {
  const words = name.trim().split(/\s+/).filter((w) => /^[\p{L}\p{N}+]/u.test(w));
  return ((words.length > 1 ? [words[0], words.at(-1)] : words).map((w) => [...w][0]).join('') || '?').toUpperCase();
};
function avatar(name, photo, seed, extra = '') {
  const url = photo && media.photoUrl(photo);
  return h('span', { className: `avatar k${hue(seed)} ${extra}`, ariaHidden: 'true' },
    url ? h('img', { src: url, alt: '' }) : initials(name));
}
const clock = (ts) => new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const minutes = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const sizeText = (n) => (n < 1048576 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1048576).toFixed(1)} MB`);
function dayName(ts) {
  const midnight = (d) => new Date(d).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(ts)) / 86_400_000);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return new Date(ts).toLocaleDateString('en-GB', { weekday: 'long' });
  const year = new Date(ts).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {};
  return new Date(ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...year });
}
const KIND = { image: ['photo', 'Photo'], video: ['video', 'Video'], voice: ['mic', 'Voice note'], file: ['file', 'File'] };
function previewOf(c) {
  if (!c) return 'This message could not be opened';
  if (c.text || c.kind === 'text') return c.text;
  return c.kind === 'voice' ? `Voice note ${minutes(c.file?.seconds ?? 0)}` : c.kind === 'file' ? c.file?.name ?? 'File' : KIND[c.kind][1];
}
function statusOf(chat, item) {
  if (!item.id) return 'clock';
  const others = [...chat.members.values()].filter((m) => m.username !== me.username);
  if (others.length && others.every((m) => m.read >= item.id)) return 'read';
  return others.length && others.every((m) => m.delivered >= item.id) ? 'two' : 'one';
}
const STATUS = { clock: 'Sending', one: 'Sent', two: 'Delivered', read: 'Seen' };
function tick(status) {
  const svg = icon(status === 'read' ? 'two' : status, status === 'read' ? 'read' : '');
  svg.removeAttribute('aria-hidden');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', STATUS[status]);
  return svg;
}
function typingText(chat) {
  const now = Date.now();
  const active = [...chat.typing].filter(([, t]) => t.until > now);
  if (!active.length) return null;
  const [username, { kind }] = active[0];
  const what = kind === 'voice' ? 'recording…' : 'typing…';
  return chat.kind === 'group' ? `${personName(username)}: ${what}` : what;
}
function stateText(chat) {
  if (chat.kind === 'group') return [...chat.members.keys()].filter((u) => u !== me.username).map(personName).concat('You').join(', ');
  const p = people.get(peerOf(chat));
  if (p.online) return 'Online';
  if (!p.lastSeen) return `@${p.username}`;
  const day = dayName(p.lastSeen);
  return `Last seen ${/day$/.test(day) && /^(To|Yes)/.test(day) ? day.toLowerCase() : `on ${day}`} at ${clock(p.lastSeen)}`;
}
// Jis dost ki key badal jaye us se baat tab tak band jab tak user tasdeeq na kare.
const blockedBy = (chat) => (chat.kind === 'direct' && people.get(peerOf(chat))?.keyChanged ? peerOf(chat) : null);

// Sirf woh nodes badalta hai jo waqai badle hain, taake photo, video aur scroll na jhatkein.
function reconcile(parent, nodes) {
  let at = parent.firstChild;
  for (const n of nodes) {
    if (n === at) at = at.nextSibling;
    else parent.insertBefore(n, at);
  }
  while (at) { const next = at.nextSibling; at.remove(); at = next; }
}

// ---------- list ----------
function render(toBottom = false) {
  if (!me) return;
  renderFrame();
  renderList();
  renderChat(toBottom);
  const unread = [...chats.values()].reduce((n, c) => n + (isMuted(c.id) ? 0 : c.unread), 0);
  document.title = unread ? `(${unread}) Enclave` : 'Enclave';
  tellNative();
}

// Notification banane wale hisse (Android service ya service worker) ko naam aur mute batana.
let told = '';
function tellNative() {
  if (!native && !pushOn) return;
  const list = JSON.stringify([...chats.values()].map((c) => ({ id: c.id, name: titleOf(c), group: c.kind === 'group', muted: isMuted(c.id) })));
  if (list === told) return;
  told = list;
  if (native) return native.chats(list);
  caches.open('enclave').then((c) => c.put('/local/chats', new Response(list))).catch(() => {});
  sendPush().catch(() => {});
}

const listRows = new Map();
let filter = 'all';
const FILTERS = { all: () => true, unread: (c) => c.unread || c.id === current, groups: (c) => c.kind === 'group' };
for (const b of document.querySelectorAll('[data-filter]')) {
  b.addEventListener('click', () => {
    filter = b.dataset.filter;
    for (const o of document.querySelectorAll('[data-filter]')) o.ariaPressed = String(o === b);
    renderList();
  });
}
function renderList() {
  $('filters').hidden = chats.size < 4 && filter === 'all';
  const search = $('search').value.trim().toLowerCase();
  const list = [...chats.values()].filter(FILTERS[filter])
    .filter((c) => !search || titleOf(c).toLowerCase().includes(search) || (c.kind === 'direct' && peerOf(c).includes(search)))
    .sort((a, b) => (b.last?.ts ?? 0) - (a.last?.ts ?? 0) || titleOf(a).localeCompare(titleOf(b)));
  const nodes = list.length ? list.map(listRow) : [emptyList(search ? 'No chats found.' : { unread: 'You have read everything.', groups: 'No groups yet.' }[filter] ?? '')];
  const now = [...$('chats').children];
  if (now.length === nodes.length && now.every((n, i) => n === nodes[i])) return;
  if (search || now.length > 200) reconcile($('chats'), nodes);
  else flip($('chats'), () => reconcile($('chats'), nodes));
}
const empties = new Map();
function emptyList(text) {
  if (!empties.has(text)) {
    empties.set(text, text ? h('p', { className: 'empty', textContent: text })
      : h('div', { className: 'empty' }, h('p', { textContent: 'No contacts yet. Add someone by username, or send them an invite link.' }),
        button({ className: 'primary', textContent: 'Add your first contact' }, () => openAdd())));
  }
  return empties.get(text);
}
function renderFrame() {
  $('me').replaceChildren(avatar(me.name, me.photo, me.username, 'tiny'));
  $('requests-count').hidden = !settings.requests.length;
  $('requests-count').textContent = settings.requests.length;

  $('nochat-text').textContent = chats.size ? 'Select a chat to start messaging.' : 'Add your first contact to start messaging.';
}

function listRow(chat) {
  const title = titleOf(chat);
  const typing = typingText(chat);
  const last = chat.last;
  const mine = last?.from === me.username;
  const status = mine ? statusOf(chat, last) : null;
  const unsent = chat.id !== current && drafts.get(chat.id)?.text.trim();
  const text = unsent ? unsent : !last ? 'No messages yet'
    : (mine ? '' : chat.kind === 'group' ? `${personName(last.from)}: ` : '') + previewOf(last.content);
  const when = last && (dayName(last.ts) === 'Today' ? clock(last.ts) : dayName(last.ts));
  const sign = !unsent && !typing && KIND[last?.content?.kind]?.[0];
  const online = chat.kind === 'direct' && people.get(peerOf(chat)).online;
  const photo = photoOf(chat);
  const signature = JSON.stringify([title, typing, status, text, !!unsent, sign, when, online, photo?.length, photo?.slice(-24), chat.unread, isMuted(chat.id), chat.id === current]);
  const old = listRows.get(chat.id);
  if (old?.signature === signature) return old.el;
  const el = old?.el ?? button({}, () => openChat(chat.id));
  el.className = `row-chat${chat.unread ? ' new' : ''}`;
  el.dataset.chat = chat.id;
  el.toggleAttribute('aria-current', chat.id === current);
  if (chat.id === current) el.setAttribute('aria-current', 'true');
  el.replaceChildren(
    avatar(title, photo, chat.id, online ? 'online' : ''),
    h('span', { className: 'row-main' },
      h('span', { className: 'row-line' }, h('span', { className: 'row-name cut', textContent: title }), when && h('time', { textContent: when })),
      h('span', { className: 'row-line' },
        !typing && !unsent && status && tick(status),
        unsent && h('span', { className: 'unsent', textContent: 'Draft:' }),
        sign && icon(sign, 'sign'),
        h('span', { className: `row-last cut${typing ? ' live' : ''}`, dir: 'auto', textContent: typing ?? text }),
        isMuted(chat.id) && icon('mute'),
        chat.unread ? h('span', { className: `badge${chat.unread !== old?.unread ? ' bump' : ''}`, textContent: chat.unread, ariaLabel: `${chat.unread} new messages` }) : null)));
  listRows.set(chat.id, { signature, el, unread: chat.unread });
  return el;
}
$('search').addEventListener('input', renderList);

// ---------- khuli hui chat ----------
function renderChat(toBottom = false) {
  const chat = chats.get(current);
  $('app').classList.toggle('in-chat', !!chat);
  $('open').hidden = !chat;
  $('nochat').hidden = !!chat;
  if (!chat) return;

  const typing = typingText(chat);
  const title = titleOf(chat);
  $('chat-info').replaceChildren(avatar(title, photoOf(chat), chat.id, 'small'),
    h('span', { className: 'row-main' }, h('strong', { className: 'cut', textContent: title }),
      h('span', { className: `state cut${typing ? ' live' : ''}`, textContent: typing ?? stateText(chat) })));

  const blocked = blockedBy(chat);
  $('warning').hidden = !blocked;
  if (blocked) $('warning-who').textContent = `${personName(blocked)} has a new security key.`;
  $('text').disabled = !!blocked;
  $('composer').hidden = !!recording;
  $('recording').hidden = !recording;
  const hasText = !!$('text').value.trim();
  const { reply, edit } = draft();
  $('send').hidden = !hasText && !edit;
  $('mic').hidden = hasText || !!edit;
  $('context').hidden = !reply && !edit;
  $('context-title').textContent = edit ? 'Editing message' : reply ? personName(reply.from) : '';
  $('context-text').textContent = previewOf((edit ?? reply)?.content);
  $('older').hidden = !chat.more;

  const scroll = $('scroll');
  const nearEnd = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 90;
  const fromEnd = scroll.scrollHeight - scroll.scrollTop;
  const rows = [];
  let day = null;
  let previous = null;
  for (const item of sorted(chat)) {
    const d = dayName(item.ts);
    if (d !== day) { rows.push(note(chat, `day ${d}`, 'day', d)); previous = null; }
    day = d;
    if (chat.firstUnread && item.id === chat.firstUnread) { rows.push(note(chat, 'unread', 'unread-line', 'New messages')); previous = null; }
    rows.push(messageRow(chat, item, previous?.from !== item.from));
    previous = item;
  }
  $('skeleton').hidden = chat.loaded || !!rows.length;
  if (!rows.length && chat.loaded) rows.push(note(chat, 'empty', 'day', 'Only the people in this chat can read its messages.'));
  if (typing && chat.loaded) {
    if (!chat.rows.has('typing')) chat.rows.set('typing', { el: h('li', { className: 'dots', ariaHidden: 'true' }, h('i'), h('i'), h('i')) });
    rows.push(chat.rows.get('typing').el);
  }
  const list = $('messages');
  const same = list.dataset.chat === chat.id && chat.loaded && list.childElementCount;
  const tall = list.offsetHeight;
  reconcile(list, rows);
  list.dataset.chat = chat.id;
  // Naya message aaye to purane jhatke ke bajaye upar khisakte hain.
  const grew = list.offsetHeight - tall;
  if (same && (toBottom || nearEnd) && grew > 0 && grew < 500 && scroll.scrollHeight > scroll.clientHeight + 1) {
    move(list, [{ transform: `translateY(${grew}px)` }, { transform: 'none' }], { duration: 340 });
  }
  if (toBottom || nearEnd) scroll.scrollTop = scroll.scrollHeight;
  else if (Math.abs(scroll.scrollHeight - scroll.scrollTop - fromEnd) > 1 && scroll.scrollTop < 200) scroll.scrollTop = scroll.scrollHeight - fromEnd;
  showToEnd();
}
function note(chat, key, className, textContent) {
  if (!chat.rows.has(key)) chat.rows.set(key, { el: h('li', { className, textContent }) });
  return chat.rows.get(key).el;
}
const showToEnd = () => {
  const s = $('scroll');
  $('to-end').hidden = s.scrollHeight - s.scrollTop - s.clientHeight < 300;
};
$('scroll').addEventListener('scroll', showToEnd, { passive: true });
$('to-end').addEventListener('click', () => { $('scroll').scrollTop = $('scroll').scrollHeight; });
// Keyboard khulne par aakhri message nazar aata rahe.
new ResizeObserver(() => { if (current && $('to-end').hidden) $('scroll').scrollTop = $('scroll').scrollHeight; }).observe($('scroll'));

function messageRow(chat, item, first) {
  const mine = item.from === me.username;
  const c = item.content;
  const status = mine ? statusOf(chat, item) : null;
  const playing = c?.kind === 'voice' && media.player.cid === item.cid ? [media.player.playing, Math.round(media.player.at * 5), media.player.speed] : null;
  const signature = JSON.stringify([item.id, first, status, item.edited, item.failed, item.blob && Math.round(item.progress * 50), c, item.reactions, playing, item.openVideo, chat.kind === 'group' && [personName(item.from), people.get(item.from)?.photo?.slice(-24)]]);
  const old = chat.rows.get(item.cid);
  if (old?.signature === signature) return old.el;

  const el = old?.el ?? h('li');
  el.className = `message ${mine ? 'mine' : 'theirs'}${first ? ' first' : ''}${chat.kind === 'group' && !mine ? ' grouped' : ''}`;
  const bubble = h('div', { className: 'bubble' });
  if (first && !mine && chat.kind === 'group') bubble.append(h('div', { className: `sender n${hue(directId(me.username, item.from))}`, textContent: personName(item.from) }));
  if (c?.forwarded) bubble.append(h('div', { className: 'tag', textContent: 'Forwarded' }));
  if (c?.reply) {
    bubble.append(button({ className: 'quote' }, () => jumpTo(c.reply.cid),
      h('strong', { textContent: personName(c.reply.from) }), h('span', { dir: 'auto', textContent: String(c.reply.text) })));
  }
  if (c?.file) bubble.append(fileView(item));
  const mark = status && !item.failed && tick(status);
  if (mark && old?.status && old.status !== status) mark.classList.add('fresh');
  const meta = h('span', { className: 'meta' }, item.edited && 'edited', clock(item.ts), mark);
  const body = !c ? h('span', { className: 'body broken', textContent: previewOf(null) })
    : c.text ? h('span', { className: `body${/^(\p{Extended_Pictographic}\uFE0F?){1,3}$/u.test(c.text) ? ' big' : ''}`, dir: 'auto' }, ...linkify(c.text)) : null;
  bubble.append(...[body, meta].filter(Boolean));
  const face = first && !mine && chat.kind === 'group' && avatar(personName(item.from), people.get(item.from)?.photo, directId(me.username, item.from), 'face');
  el.replaceChildren(...(face ? [face] : []), bubble,
    ...(item.reactions.length ? [reactionRow(item, old?.emoji)] : []),
    ...(item.failed ? [button({ className: 'retry', textContent: `${item.failed} Try again` }, () => resend(item))] : []),
    button({ className: 'more', ariaLabel: 'Message options' }, (e) => openSheet(chat.id, item.cid, e), icon('down')));
  if (!old) {
    onLongPress(el, (e) => openSheet(chat.id, item.cid, e));
    onSwipe(el, () => h('span', { className: 'swipe' }, icon('reply')), () => {
      const now = chat.items.get(item.cid);
      if (now?.id && now.content && !blockedBy(chat)) { Object.assign(draft(), { reply: now, edit: null }); render(); $('text').focus(); }
    });
    if (chat.fresh.delete(item.cid)) {
      messageIn(el, mine);
      if (body?.classList.contains('big')) burst(bubble, c.text);
    }
  }
  chat.rows.set(item.cid, { signature, el, status, emoji: item.reactions.map((r) => r.emoji) });
  return el;
}

function linkify(text) {
  return text.split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) => (i % 2
    ? h('a', { href: part, target: '_blank', rel: 'noopener noreferrer', textContent: part }) : part));
}

function reactionRow(item, before) {
  const counts = new Map();
  for (const r of item.reactions) counts.set(r.emoji, [...(counts.get(r.emoji) ?? []), r.from]);
  return h('div', { className: 'reactions' }, ...[...counts].map(([emoji, who]) => button({
    className: `${who.includes(me.username) ? 'own' : ''}${before && before.filter((e) => e === emoji).length < who.length ? ' fresh' : ''}`, title: who.map(personName).join(', '),
    ariaLabel: `${emoji} ${who.map(personName).join(', ')}`, textContent: who.length > 1 ? `${emoji} ${who.length}` : emoji,
  }, () => react(item, emoji))));
}

function fileView(item) {
  const { kind, file } = item.content;
  const sending = item.blob && !item.id;
  const percent = sending && !item.failed ? h('span', { className: 'round', textContent: `${Math.round(item.progress * 100)}%` }) : null;

  if (kind === 'image' || (kind === 'video' && item.openVideo)) {
    const w = Math.min(Math.max(Number(file.w) || 300, 90), 10000);
    const ht = Math.min(Math.max(Number(file.h) || 300, 90), 10000);
    const box = button({ className: 'picture', ariaLabel: 'Open photo' }, () => kind === 'image' && openViewer(item, box));
    const shown = Math.min(300, w, (360 * w) / ht);
    box.style.width = `${Math.max(120, shown)}px`;
    box.style.maxWidth = 'calc(100% + 10px)';
    if (kind === 'video') {
      const view = h('div', { className: 'picture' }, h('video', { src: item.openVideo, controls: true, autoplay: true, playsInline: true }));
      view.style.width = '300px';
      return view;
    }
    box.style.aspectRatio = `${Math.max(w, ht / 2)} / ${ht}`;
    const thumb = file.thumb && media.photoUrl(file.thumb);
    const img = h('img', { alt: 'Photo', className: 'blur', ...(thumb ? { src: thumb } : {}) });
    box.append(img);
    if (percent) box.append(h('span', { className: 'cover' }, percent));
    const ready = item.blob && !file.id ? Promise.resolve({ url: (item.localUrl ??= URL.createObjectURL(item.blob)) }) : media.fileBlob(file);
    ready.then(({ url }) => { img.src = url; img.className = ''; }, () => { img.alt = 'Photo could not be opened'; });
    return box;
  }
  if (kind === 'video') {
    const box = button({ className: 'file', ariaLabel: `Play video, ${sizeText(file.size)}` }, async () => {
      if (sending) return;
      try { item.openVideo = (await media.fileBlob(file)).url; renderChat(); } catch (e) { toast(errorText(e)); }
    }, percent ?? h('span', { className: 'round' }, icon('play')), h('span', { className: 'row-main' }, h('span', { textContent: 'Video' }), h('small', { textContent: sizeText(file.size) })));
    return box;
  }
  if (kind === 'voice') {
    const { player } = media;
    const active = player.cid === item.cid;
    const seconds = Number(file.seconds) || 0;
    const at = active ? Math.min(1, player.at / (seconds || 1)) : 0;
    const peaks = (Array.isArray(file.peaks) ? file.peaks : []).slice(0, 48);
    const wave = h('span', { className: 'wave' }, ...peaks.map((p, i) => {
      const bar = h('i', { className: i / peaks.length < at ? 'on' : '' });
      bar.style.height = `${Math.max(10, Math.min(1, Number(p) || 0) * 100)}%`;
      return bar;
    }));
    wave.addEventListener('click', (e) => {
      const r = wave.getBoundingClientRect();
      media.seek(item.cid, ((e.clientX - r.left) / r.width) * seconds);
    });
    return h('div', { className: 'voice' },
      button({ className: 'icon', disabled: sending, ariaLabel: active && player.playing ? 'Pause' : 'Play voice note' },
        () => media.togglePlay(item.cid, file).catch((e) => toast(errorText(e))), icon(active && player.playing ? 'pause' : 'play')),
      wave,
      active ? button({ className: 'speed', ariaLabel: 'Change speed', textContent: `${player.speed}x` }, media.nextSpeed) : null,
      h('span', { className: 'voice-time', textContent: minutes(active && player.at ? player.at : seconds) }));
  }
  return button({ className: 'file', disabled: sending }, () => saveFile(file), percent ?? icon('file'),
    h('span', { className: 'row-main' }, h('span', { className: 'cut', textContent: file.name }), h('small', { textContent: `${sizeText(file.size)} · Download` })));
}

function jumpTo(cid) {
  const row = chats.get(current)?.rows.get(cid)?.el;
  if (!row?.isConnected) return;
  row.scrollIntoView({ block: 'center' });
  row.classList.remove('flash');
  void row.offsetWidth;
  row.classList.add('flash');
}

function onLongPress(el, action) {
  let timer = null;
  const cancel = () => clearTimeout(timer);
  el.addEventListener('touchstart', () => { timer = setTimeout(() => { navigator.vibrate?.(15); action(); }, 450); }, { passive: true });
  for (const e of ['touchend', 'touchmove', 'touchcancel']) el.addEventListener(e, cancel, { passive: true });
  el.addEventListener('contextmenu', (e) => {
    if (e.target.closest('a')) return;
    e.preventDefault();
    cancel();
    if (!document.querySelector('dialog[open]')) action(e);
  });
}

// ---------- message ke options ----------
// Computer par menu wahin khulta hai jahan click hua; phone par neeche se aata hai.
function showSheet(e, ...content) {
  const sheet = $('sheet');
  const pop = !!e && !onPhone() && matchMedia('(pointer: fine)').matches;
  sheet.classList.toggle('pop', pop);
  sheet.style.left = sheet.style.top = '';
  sheet.replaceChildren(...content);
  if (!pop) sheet.append(h('div', { className: 'actions' }, button({}, () => sheet.close(), icon('close'), 'Close')));
  sheet.showModal();
  if (!pop) return;
  const at = e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : centre(e.currentTarget ?? e.target);
  const { offsetWidth: w, offsetHeight: t } = sheet;
  const [right, under] = [at.x + w + 8 > innerWidth, at.y + t + 8 > innerHeight];
  sheet.style.left = `${Math.max(8, right ? at.x - w : at.x)}px`;
  sheet.style.top = `${Math.max(8, under ? Math.min(at.y - 8, innerHeight - 8) - t : at.y)}px`;
  sheet.style.transformOrigin = `${right ? '100%' : '0'} ${under ? '100%' : '0'}`;
}
function openSheet(chatId, cid, e) {
  const chat = chats.get(chatId);
  const item = chat?.items.get(cid);
  const sheet = $('sheet');
  if (!item || sheet.open) return;
  const c = item.content;
  const mine = item.from === me.username;
  const own = item.reactions.find((r) => r.from === me.username)?.emoji;
  const act = (label, sign, fn, className = '') => button({ className }, () => { sheet.close(); fn(); }, icon(sign), label);
  const usable = c && item.id && !blockedBy(chat);
  showSheet(e,
    ...(usable ? [h('div', { className: 'quick' }, ...QUICK.map((e) => button({ textContent: e, className: own === e ? 'own' : '' }, () => { sheet.close(); react(item, e); })))] : []),
    h('div', { className: 'actions' },
      usable && act('Reply', 'reply', () => { Object.assign(draft(), { reply: item, edit: null }); render(); $('text').focus(); }),
      c?.text && act('Copy text', 'copy', () => copyText(c.text)),
      c?.file?.id && act('Save', 'save', () => saveFile(c.file)),
      usable && act('Forward', 'forward', () => chooseChat(item)),
      usable && mine && c.kind === 'text' && act('Edit', 'edit', () => {
        Object.assign(draft(), { edit: item, reply: null });
        $('text').value = c.text;
        grow(); render(); $('text').focus();
      }),
      mine && (item.id || item.failed) && act('Delete for everyone', 'bin', () => removeMessage(item), 'danger')));
}
async function copyText(text) {
  if (native) { native.copy(text); return toast('Copied'); }
  try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('This browser did not allow copying.'); }
}
function chooseChat(item) {
  const list = [...chats.values()].filter((c) => !blockedBy(c)).sort((a, b) => (b.last?.ts ?? 0) - (a.last?.ts ?? 0));
  showInfo('Forward to', [h('div', { className: 'people' }, ...list.map((c) => button({ className: 'person' }, () => { $('info').close(); forward(item, c); openChat(c.id); },
      avatar(titleOf(c), photoOf(c), c.id, 'small'), titleOf(c))))]);
}
function showInfo(title, content, page = false) {
  const info = $('info');
  info.className = page ? 'page right' : 'bottom';
  info.replaceChildren(h('header', { className: page ? 'page-head' : 'dialog-head' },
    page && button({ className: 'icon', ariaLabel: 'Close' }, () => info.close(), icon('close')),
    h('h2', { id: 'info-title', textContent: title }),
    !page && button({ className: 'icon', ariaLabel: 'Close' }, () => info.close(), icon('close'))), ...content.filter(Boolean));
  if (!info.open) info.showModal();
  info.scrollTop = 0;
}

function openViewer(item, box) {
  const { file, text } = item.content;
  if (!file.id) return;
  media.fileBlob(file).then(async ({ url }) => {
    const big = h('img', { src: url, alt: 'Photo' });
    await big.decode().catch(() => {});
    $('viewer').replaceChildren(
      h('div', { className: 'bar' }, button({ className: 'icon', ariaLabel: 'Close' }, async () => { await zoom(big, box?.isConnected && box.getBoundingClientRect(), true); $('viewer').close(); }, icon('close')),
        h('span', { className: 'grow', textContent: `${personName(item.from)}, ${dayName(item.ts)} ${clock(item.ts)}` }),
        button({ className: 'quiet', textContent: 'Save' }, () => saveFile({ ...file, name: file.name.replace(/\.\w+$/, '') + (file.type === 'image/gif' ? '.gif' : '.jpg') }))),
      big, text ? h('p', { dir: 'auto', textContent: text }) : '');
    if ($('viewer').open) return;
    $('viewer').showModal();
    zoom(big, box?.getBoundingClientRect());
  }, () => toast('This photo is no longer on the server.'));
}

// ---------- chat ki maloomat ----------
const line = (sign, text, onclick, className = '', extra) => button({ className: `line ${className}` }, onclick, icon(sign), h('span', { textContent: text }), extra);
$('chat-info').addEventListener('click', () => showChatInfo());
function showChatInfo() {
  const chat = chats.get(current);
  const info = $('info');
  const direct = chat.kind === 'direct';
  const p = direct && people.get(peerOf(chat));
  const done = (fn) => () => { info.close(); fn(); };
  const mute = button({ className: 'line', role: 'switch', ariaChecked: String(isMuted(chat.id)) }, () => {
    muted.set(chat.id, isMuted(chat.id) ? undefined : true);
    mute.ariaChecked = String(isMuted(chat.id));
    render();
  }, icon('mute'), h('span', { textContent: 'Mute notifications' }), h('i', { className: 'switch' }));
  const head = h('div', { className: 'info-head' }, avatar(titleOf(chat), photoOf(chat), chat.id, 'big'),
    h('strong', { className: 'info-name', dir: 'auto', textContent: titleOf(chat) }),
    h('p', { dir: 'auto', textContent: direct ? `@${p.username}` : `Group, ${chat.members.size} members` }));
  const photos = sorted(chat).filter((i) => i.id && i.content?.kind === 'image' && i.content.file.thumb).reverse().slice(0, 9);
  const media9 = photos.length > 0 && h('section', { className: 'lines' }, h('h3', { textContent: 'Photos' }),
    h('div', { className: 'shots' }, ...photos.map((i) => {
      const b = button({ ariaLabel: `Photo, ${dayName(i.ts)}` }, () => openViewer(i, b), h('img', { src: media.photoUrl(i.content.file.thumb), alt: '' }));
      media.fileBlob(i.content.file).then(({ url }) => { b.firstChild.src = url; }, () => {});
      return b;
    })));
  if (direct) {
    const safety = h('details', { className: 'lines verify' }, h('summary', { className: 'line' }, icon('lock'), h('span', { textContent: 'Security number' })),
      h('p', { className: 'hint', textContent: 'Compare this number with the one on their phone, in person or on a call. If they match, no one is intercepting your messages.' }),
      h('p', { id: 'safety', className: 'safety' }, ...crypt.safetyNumber(me, p).map((g) => h('span', { textContent: g }))));
    return showInfo('Contact info', [head, p.about && h('section', { className: 'lines' }, h('h3', { textContent: 'Status' }), h('p', { className: 'about', dir: 'auto', textContent: p.about })),
      media9, h('section', { className: 'lines' }, mute), safety,
      h('section', { className: 'lines' }, line('minus', 'Remove contact', () => removeContact(p), 'danger'),
        line('block', 'Block', () => block(p), 'danger'), line('flag', 'Report', () => report(p), 'danger'),
        me.isAdmin && line('bin', 'Remove from Enclave', () => removePerson(p), 'danger'))], true);
  }
  const owner = chat.owner === me.username;
  showInfo('Group info', [head, media9, h('section', { className: 'lines' }, mute,
    owner && line('edit', 'Edit name, photo or members', done(() => editGroup(chat)))),
  h('section', { className: 'lines' }, h('h3', { textContent: 'Members' }), ...[...chat.members.keys()].map((u) => {
    const who = people.get(u);
    return button({ className: 'person', disabled: !who }, done(() => (who.friend ? openChat(directId(me.username, u)) : showPerson(who))),
      avatar(who?.name ?? me.name, who ? who.photo : me.photo, who ? directId(me.username, u) : me.username, 'small'),
      h('span', { className: 'grow cut', textContent: personName(u) }), chat.owner === u && h('small', { textContent: 'Owner' }));
  })),
  h('section', { className: 'lines' }, line(owner ? 'bin' : 'exit', owner ? 'Delete group' : 'Leave group', () => leaveGroup(chat, owner), 'danger'))], true);
}
async function removePerson(p) {
  if (!await ask(`This deletes ${p.name}’s account and all of their messages. Continue?`, 'Delete account')) return false;
  try { await api('remove', { username: p.username }); $('info').close(); return true; } catch (e) { toast(errorText(e)); return false; }
}

// ---------- contacts ----------
const act = (path, username, done) => async () => {
  try {
    await api(path, { username });
    await resync();
    done?.();
  } catch (e) { toast(errorText(e)); }
};
const personLine = (p) => h('div', { className: 'person' }, avatar(p.name, people.get(p.username)?.photo, directId(me.username, p.username), 'small'),
  h('span', { className: 'row-main' }, h('strong', { className: 'cut', dir: 'auto', textContent: p.name }), h('small', { textContent: `@${p.username}` })));
const small = (textContent, onclick, className = 'quiet') => button({ className, textContent }, onclick);

async function removeContact(p) {
  if (!await ask(`Remove ${p.name} from your contacts? You will no longer be able to message each other.`, 'Remove')) return;
  act('unlink', p.username, () => $('info').close())();
}
async function block(p) {
  if (!await ask(`Block ${p.name}? They cannot message you or send you contact requests.`, 'Block')) return;
  act('block', p.username, () => { $('info').close(); $('found').replaceChildren(); })();
}
function report(p) {
  const reason = h('textarea', { className: 'reason', maxLength: 500, dir: 'auto', ariaLabel: 'What happened?', placeholder: 'What happened?' });
  const error = h('p', { className: 'error', role: 'alert' });
  showInfo(`Report ${p.name}`, [h('p', { textContent: 'The admin sees what you write here, your username and theirs. The admin cannot see your messages.' }), reason, error,
    h('div', { className: 'row' }, small('Send report', async () => {
      if (!reason.value.trim()) { error.textContent = 'Describe what happened.'; return; }
      try {
        await api('report', { username: p.username, reason: reason.value });
        $('info').close();
        toast('Your report was sent to the admin.');
      } catch (e) { error.textContent = errorText(e); }
    }, 'primary'), small('Cancel', () => $('info').close()))]);
  reason.focus();
}

// Kisi shakhs ke liye munasib buttons, us se taalluq ke hisaab se.
function personButtons(p, state, done) {
  const ask = (label, path) => small(label, act(path, p.username, done), 'primary');
  return h('div', { className: 'row' }, ...({
    none: [ask('Send contact request', 'request')],
    sent: [small('Cancel request', act('unlink', p.username, done))],
    received: [ask('Accept', 'accept'), small('Decline', act('unlink', p.username, done)), small('Block', () => block(p), 'quiet danger')],
    friends: [small('Open chat', () => { $('add-dialog').close(); $('info').close(); openChat(directId(me.username, p.username)); }, 'primary')],
    blocked: [small('Unblock', act('unlink', p.username, done))],
  })[state]);
}
const stateOf = (username) => {
  const has = (list) => list.some((x) => x.username === username);
  return people.get(username)?.friend ? 'friends' : has(settings.blocked) ? 'blocked' : has(settings.requests) ? 'received' : has(settings.sent) ? 'sent' : 'none';
};

// Group ka saathi jo contact nahi hai.
function showPerson(p) {
  const state = stateOf(p.username);
  showInfo('Group member', [personLine(p),
    personButtons(p, state, () => ($('info').open ? showPerson(people.get(p.username) ?? p) : null)),
    h('div', { className: 'actions' },
      state !== 'blocked' && line('block', 'Block', () => block(p), 'danger'),
      line('flag', 'Report', () => report(p), 'danger'))]);
}

function showRequests() {
  const { requests, sent } = settings;
  const again = () => (settings.requests.length + settings.sent.length ? showRequests() : $('info').close());
  const section = (title, list, state) => (list.length ? [h('h3', { textContent: title }),
    ...list.map((p) => h('div', { className: 'contact' }, personLine(p), personButtons(p, state, again)))] : []);
  showInfo('Contact requests', [
    ...(requests.length + sent.length ? [] : [h('p', { textContent: 'No requests right now. When someone wants to add you, it appears here.' })]),
    ...section('Received', requests, 'received'), ...section('Sent', sent, 'sent')]);
}
$('requests').addEventListener('click', showRequests);

$('blocked').addEventListener('click', () => { $('settings').close(); showBlocked(); });
function showBlocked() {
  if (!settings.blocked.length) return $('info').close();
  showInfo('Blocked people', [...settings.blocked.map((p) => h('div', { className: 'contact' }, personLine(p), personButtons(p, 'blocked', showBlocked)))]);
}

function openAdd() {
  $('find-form').reset();
  $('find-form').querySelector('.error').textContent = '';
  $('found').replaceChildren();
  $('own-username').textContent = `Your username is @${me.username}. Others can add you with it.`;
  $('invite-part').hidden = !settings.canInvite;
  $('invite').hidden = false;
  $('invite-ready').hidden = true;
  $('add-dialog').showModal();
}
$('add').addEventListener('click', openAdd);
onSubmit($('find-form'), 'Searching…', async ({ who }) => {
  $('found').replaceChildren();
  if (who.includes('invite=')) return useInvite(codeFrom(who), false);
  const username = who.trim().toLowerCase().replace(/^@/, '');
  if (username === me.username) throw failure('local', 'That is your own username.');
  if (!/^[a-z0-9_]{3,20}$/.test(username)) throw failure('bad_username');
  const p = await api('find', { username });
  const show = () => $('found').replaceChildren(personLine(p), personButtons(p, stateOf(username), show));
  $('found').replaceChildren(personLine(p), personButtons(p, p.state, show));
});

// Invite link: bhejne wala foran contact ban jata hai.
async function useInvite(code, check = true) {
  if (check && !await ask('Add the person who sent you this link as a contact?', 'Add contact', false)) return;
  const { username } = await api('connect', { code });
  await resync();
  $('add-dialog').close();
  openChat(directId(me.username, username));
}

// ---------- admin ----------
$('admin').addEventListener('click', () => { $('settings').close(); showAdmin(); });
async function showAdmin() {
  let data;
  try { data = await api('admin'); } catch (e) { return toast(errorText(e)); }
  const stat = (name, value) => [h('dt', { textContent: name }), h('dd', { textContent: value })];
  const open = h('input', { type: 'checkbox', checked: data.join === 'open' });
  open.addEventListener('change', async () => {
    try { await api('join-mode', { join: open.checked ? 'open' : 'invite' }); await resync(); } catch (e) { open.checked = !open.checked; toast(errorText(e)); }
  });
  showInfo('Admin', [h('dl', { className: 'stats' }, ...stat('Accounts', `${data.users} of ${data.maxUsers}`), ...stat('Online now', data.online), ...stat('File storage', `${data.storedMb} of ${data.maxStorageMb} MB`)),
    h('label', { className: 'check' }, open, 'Anyone can create an account'),
    h('p', { className: 'hint', textContent: 'When this is off, new accounts need an invite link from you.' }),
    h('h3', { textContent: 'Reports' }),
    ...(data.reports.length ? data.reports.map((r) => h('div', { className: 'contact' }, personLine(r),
      h('p', { dir: 'auto', textContent: r.reason }), h('small', { className: 'hint', textContent: `Reported by @${r.reporter}, ${dayName(r.ts)} ${clock(r.ts)}` }),
      h('div', { className: 'row' }, small('Dismiss', async () => { try { await api('dismiss', { id: r.id }); showAdmin(); } catch (e) { toast(errorText(e)); } }),
        r.username !== me.username && small('Delete account', async () => { if (await removePerson(r)) showAdmin(); }, 'quiet danger'))))
      : [h('p', { className: 'hint', textContent: 'No reports.' })])]);
}

$('delete-open').addEventListener('click', () => { $('settings').close(); $('delete-form').querySelector('.error').textContent = ''; $('delete-dialog').showModal(); });
onSubmit($('delete-form'), 'Deleting…', async ({ password }) => {
  const { salt } = await api('salt', { username: me.username });
  await api('delete-account', { authKey: crypt.loginKeys(password, salt).authKey });
  signOut();
});
async function leaveGroup(chat, owner) {
  if (!await ask(owner ? 'This deletes the group and its messages for everyone. Continue?' : 'Leave this group?', owner ? 'Delete group' : 'Leave')) return;
  try { await api('leave', { chat: chat.id }); groups.set(chat.id, undefined); $('info').close(); } catch (e) { toast(errorText(e)); }
}
$('accept-key').addEventListener('click', () => {
  const p = people.get(blockedBy(chats.get(current)));
  pins.set(p.username, p.publicKey);
  resync().catch(onSyncError);
});

// ---------- group banana ----------
let photoFor = null; // { set(photo) } - photo chunne ke baad kahan lagani hai
let groupDraft = null;
function editGroup(chat) {
  groupDraft = { chat, photo: chat?.photo ?? null };
  $('group-title').textContent = chat ? 'Edit group' : 'New group';
  const form = $('group-form');
  form.elements.name.value = chat ? chat.title : '';
  form.querySelector('.error').textContent = '';
  $('group-people').replaceChildren(...[...people.values()].filter((p) => !p.keyChanged && (p.friend || chat?.members.has(p.username))).map((p) => h('label', { className: 'person' },
    avatar(p.name, p.photo, directId(me.username, p.username), 'small'), h('span', { className: 'grow cut', textContent: p.name }),
    h('input', { type: 'checkbox', name: 'member', value: p.username, checked: !!chat?.members.has(p.username) }))));
  const paint = () => $('group-photo').replaceChildren(avatar(form.elements.name.value || '+', groupDraft.photo, chat?.id ?? 'group'));
  paint();
  $('group-photo').onclick = () => { photoFor = (photo) => { groupDraft.photo = photo; paint(); }; $('pick-avatar').click(); };
  $('group').showModal();
}
$('new-group').addEventListener('click', () => {
  if (contacts().length) return editGroup(null);
  openAdd();
  toast('Add a contact first, then you can start a group.');
});
onSubmit($('group-form'), 'Saving…', async (data, form) => {
  const members = [...form.querySelectorAll('[name=member]:checked')].map((i) => i.value);
  const name = data.name.trim();
  if (!name) throw failure('local', 'Enter a group name.');
  if (!members.length) throw failure('local', 'Choose at least one member.');
  const { chat, photo } = groupDraft;
  const id = chat?.id ?? `g:${crypt.randomId()}`;
  const all = [me.username, ...members];
  const content = { kind: 'group', version: (chat?.version ?? 0) + 1, name, photo, members: all };
  await api('group', { id, ...crypt.seal(content, { from: me.username, chat: id, cid: crypt.randomId() }, all.map((username) => ({ username, shared: sharedWith(username) }))) });
  $('group').close();
  await resync();
  if (!chat) openChat(id);
});

// ---------- meri profile ----------
let myPhoto = null;
$('me').addEventListener('click', () => {
  const form = $('profile-form');
  myPhoto = me.photo;
  form.elements.name.value = me.name;
  form.elements.about.value = me.about;
  form.querySelector('.error').textContent = '';
  form.classList.remove('changed');
  const paint = () => $('my-photo').replaceChildren(avatar(me.name, myPhoto, me.username, 'big'), h('span', { className: 'pen' }, icon('camera')));
  paint();
  $('my-photo').onclick = () => { photoFor = (photo) => { myPhoto = photo; form.classList.add('changed'); paint(); }; $('pick-avatar').click(); };
  $('my-username').textContent = `@${me.username}`;
  $('ttl').textContent = settings.ttlDays ? `Messages are deleted automatically after ${settings.ttlDays} days.` : 'Messages are kept until you delete them.';
  $('web-notify').hidden = !!native || !window.Notification || Notification.permission !== 'default';
  $('blocked').hidden = !settings.blocked.length;
  $('admin').hidden = !me.isAdmin;
  $('blocked-count').textContent = settings.blocked.length || '';
  $('admin-note').textContent = settings.reports ? `${settings.reports} new ${settings.reports === 1 ? 'report' : 'reports'}` : '';
  $('delete-open').hidden = me.isAdmin;
  $('settings').showModal();
  $('settings').scrollTop = 0;
});
$('profile-form').addEventListener('input', () => $('profile-form').classList.add('changed'));
onSubmit($('profile-form'), 'Saving…', async ({ name, about }) => {
  if (!name.trim()) throw failure('bad_name');
  await saveProfile(name.trim(), myPhoto, about.trim());
  $('settings').close();
  await resync();
});
$('web-notify').addEventListener('click', async () => {
  await Notification.requestPermission();
  $('web-notify').hidden = true;
  keepPush();
});

// ---------- iPhone aur browsers: app band ho tab bhi notification ----------
let pushOn = false;
async function sendPush() {
  const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
  if (sub && me) await api('push', { endpoint: sub.endpoint, muted: Object.keys(muted.all()) });
  return !!sub;
}
async function keepPush() {
  if (native || !me || !('PushManager' in window) || window.Notification?.permission !== 'granted') return;
  try {
    const reg = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(settings.vapid.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    // Phone par app peeche jate hi connection chhor dete hain, taake server foran push bheje.
    pushOn = await sendPush() && matchMedia('(pointer: coarse)').matches;
    told = '';
    tellNative();
  } catch { /* is browser mein push nahi chalta; app khuli ho to notification phir bhi aati hai */ }
}
if (!native && navigator.serviceWorker) {
  navigator.serviceWorker.register('/sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('message', (e) => { if (typeof e.data?.open === 'string') window.baithak.open(e.data.open); });
}

// ---------- app install karna ----------
let installEvent = null;
function paintInstall() {
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
  const installed = native || matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  for (const box of document.querySelectorAll('[data-install]')) {
    box.hidden = !!installed || !(iphone || installEvent);
    if (box.hidden) continue;
    box.replaceChildren(iphone
      ? h('p', { className: 'hint', textContent: 'To install Enclave and get notifications on iPhone or iPad: open this page in Safari, tap Share, then Add to Home Screen.' })
      : button({ className: 'quiet', textContent: 'Install Enclave on this device' }, () => installEvent?.prompt()));
  }
}
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent = e; paintInstall(); });
addEventListener('appinstalled', () => { installEvent = null; paintInstall(); });
$('pick-avatar').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  try { photoFor(await media.prepareAvatar(f)); } catch { toast('This photo could not be opened.'); }
});

// ---------- chat kholna aur likhna ----------
const onPhone = () => matchMedia('(max-width: 760px)').matches;
async function openChat(id) {
  if (current === id || !chats.has(id) || recording) return;
  if (current) draft().text = $('text').value;
  const chat = chats.get(id);
  const state = { chat: id };
  if (history.state?.chat) history.replaceState(state, '');
  else history.pushState(state, '');
  current = id;
  const unread = chat.unread;
  chat.fresh.clear();
  chat.firstUnread = null;
  $('emoji').hidden = true;
  $('emoji-open').ariaExpanded = 'false';
  if (!$('seek').hidden) showSeek(false);
  await transition(onPhone() ? 'into' : null, () => {
    if (current !== id) return;
    $('text').value = draft().text;
    render(true);
    grow();
    if (matchMedia('(pointer: fine)').matches) $('text').focus();
  });
  if (!onPhone()) move($('messages'), [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 280 });
  if (current !== id) return;
  try {
    if (!chat.loaded) await holdingEvents(() => loadChat(chat));
  } catch (e) {
    if (e.code === 'signed_out') return signOut();
  }
  if (current !== id) return;
  if (unread) chat.firstUnread = sorted(chat).filter((i) => i.id && i.from !== me.username).slice(-unread)[0]?.id;
  markRead();
  render(true);
}
// ---------- isi chat mein talash: yahin device par hoti hai, server ko kuch pata nahi chalta ----------
let hits = [];
let hit = null;
let seeking = 0;
function paintSeek(searching) {
  const at = hits.indexOf(hit);
  $('seek-count').textContent = hits.length ? `${hits.length - at} of ${hits.length}` : searching ? 'Searching…' : $('seek-text').value.trim() ? 'No results' : '';
  $('seek-up').disabled = at <= 0;
  $('seek-down').disabled = at < 0 || at === hits.length - 1;
}
async function seek() {
  const mine = ++seeking;
  const chat = chats.get(current);
  const word = $('seek-text').value.trim().toLowerCase();
  hits = [];
  hit = null;
  const look = () => {
    const had = hit;
    hits = !word ? [] : sorted(chat).filter((i) => `${i.content?.text ?? ''} ${i.content?.kind === 'file' ? i.content.file.name : ''}`.toLowerCase().includes(word)).map((i) => i.cid);
    hit = hits.includes(had) ? had : hits.at(-1) ?? null;
    if (hit && hit !== had) jumpTo(hit);
  };
  look();
  paintSeek(chat.more);
  for (let page = 0; word && chat.more && page < 30; page++) {
    try { await holdingEvents(() => loadChat(chat, sorted(chat).find((i) => i.id)?.id)); } catch { break; }
    if (mine !== seeking || current !== chat.id) return;
    render();
    look();
    paintSeek(chat.more);
  }
  paintSeek(false);
}
function stepSeek(by) {
  const next = hits[hits.indexOf(hit) + by];
  if (next) { hit = next; jumpTo(hit); paintSeek(); }
}
function showSeek(on) {
  $('seek').hidden = !on;
  $('open').classList.toggle('seeking', on);
  seeking++;
  $('seek-text').value = '';
  hits = [];
  paintSeek();
  if (on) $('seek-text').focus();
}
let seekSoon = null;
$('seek-open').addEventListener('click', () => showSeek(true));
$('seek-close').addEventListener('click', () => showSeek(false));
$('seek-up').addEventListener('click', () => stepSeek(-1));
$('seek-down').addEventListener('click', () => stepSeek(1));
$('seek-text').addEventListener('input', () => { clearTimeout(seekSoon); seekSoon = setTimeout(() => current && seek(), 250); });
$('seek-text').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') stepSeek(e.shiftKey ? 1 : -1);
  if (e.key === 'Escape') showSeek(false);
});

function closeChat() {
  if (recording) finishRecording(false);
  if (current) draft().text = $('text').value;
  const was = current;
  current = null;
  transition(was && onPhone() ? 'back' : null, () => render());
}
addEventListener('popstate', () => { if (me && !history.state?.chat) closeChat(); });
$('back').addEventListener('click', () => (history.state?.chat ? history.back() : closeChat()));
$('older').addEventListener('click', async () => {
  const chat = chats.get(current);
  try {
    await holdingEvents(() => loadChat(chat, sorted(chat)[0].id));
    render();
  } catch (e) { toast(errorText(e)); }
});
$('context-close').addEventListener('click', () => {
  if (draft().edit) $('text').value = '';
  Object.assign(draft(), { reply: null, edit: null });
  grow();
  render();
});

function grow() {
  const t = $('text');
  t.style.height = 'auto';
  t.style.height = `${Math.min(t.scrollHeight + 2, 140)}px`;
}
$('text').addEventListener('input', () => {
  grow();
  if ($('text').value.trim()) sendTyping('text');
  renderChat();
});
$('text').addEventListener('keydown', (e) => {
  // Computer par Enter bhejta hai; phone par Enter nayi line banata hai.
  if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer: fine)').matches) {
    e.preventDefault();
    $('composer').requestSubmit();
  }
});
$('text').addEventListener('paste', (e) => {
  if (e.clipboardData.files.length) { e.preventDefault(); offerFiles(e.clipboardData.files); }
});
$('scroll').addEventListener('dragover', (e) => e.preventDefault());
$('scroll').addEventListener('drop', (e) => { e.preventDefault(); offerFiles(e.dataTransfer.files); });

const recent = () => JSON.parse(localStorage.getItem('baithak.emoji') ?? '[]');
function paintEmoji() {
  const one = (e) => button({ textContent: e }, () => {
    const t = $('text');
    t.setRangeText(e, t.selectionStart, t.selectionEnd, 'end');
    t.dispatchEvent(new Event('input'));
    localStorage.setItem('baithak.emoji', JSON.stringify([e, ...recent().filter((x) => x !== e)].slice(0, 16)));
  });
  const part = (title, list) => (list.length ? [h('h3', { textContent: title }), ...list.map(one)] : []);
  $('emoji').replaceChildren(...part('Recent', recent()), ...Object.entries(EMOJI).flatMap(([title, all]) => part(title, [...all])));
}
$('emoji-open').addEventListener('click', () => {
  if ($('emoji').hidden) paintEmoji();
  $('emoji').hidden = !$('emoji').hidden;
  $('emoji-open').ariaExpanded = String(!$('emoji').hidden);
});

$('attach').addEventListener('click', (e) => {
  const sheet = $('sheet');
  const pick = (label, sign, id) => button({}, () => { sheet.close(); $(id).click(); }, icon(sign), label);
  showSheet(e, h('div', { className: 'actions' }, pick('Photo or video', 'photo', 'pick-media'),
    matchMedia('(pointer: coarse)').matches && pick('Camera', 'camera', 'pick-camera'), pick('File', 'file', 'pick-file')));
});
for (const id of ['pick-media', 'pick-camera', 'pick-file']) {
  $(id).addEventListener('change', (e) => { const files = [...e.target.files]; e.target.value = ''; offerFiles(files); });
}

for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
// Dialog ke bahar dabane se band ho jaye.
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', (e) => { if (e.target === d && d.id !== 'viewer') d.close(); });

$('invite').addEventListener('click', async () => {
  try {
    const { code, days } = await api('invite', {});
    $('invite-link').value = `${location.origin}/#invite=${code}`;
    $('invite-days').textContent = days;
    $('copy').textContent = native ? 'Share link' : 'Copy link';
    $('invite').hidden = true;
    $('invite-ready').hidden = false;
  } catch (e) { toast(errorText(e)); }
});
$('copy').addEventListener('click', async () => {
  if (native) return native.share($('invite-link').value);
  $('invite-link').select();
  try {
    await navigator.clipboard.writeText($('invite-link').value);
    $('copy').textContent = 'Copied';
  } catch {
    $('copy').textContent = 'Link selected, copy it manually';
  }
});

// ---------- login / signup ----------
let heroOff = null;
function stopHero() { heroOff?.(); heroOff = null; }
function startHero() {
  if (heroOff) return;
  heroOff = () => {};
  import('./hero.js').then((m) => { if (heroOff && !$('auth').hidden) heroOff = m.startHero($('hero')); }, () => {});
}
for (const b of document.querySelectorAll('.peek')) {
  b.addEventListener('click', () => {
    const input = b.previousElementSibling;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.ariaPressed = String(show);
    b.ariaLabel = show ? 'Hide password' : 'Show password';
  });
}
function showAuth(which) {
  $('boot').hidden = $('app').hidden = true;
  $('auth').hidden = false;
  startHero();
  for (const id of ['login', 'signup', 'wait']) $(id).hidden = which !== id;
  [...$(which).querySelectorAll('input')].find((i) => !i.value)?.focus();
}
for (const b of document.querySelectorAll('[data-show]')) b.addEventListener('click', () => showAuth(b.dataset.show));

function onSubmit(form, busyText, action) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const submit = form.querySelector('.primary');
    const error = form.querySelector('.error');
    const label = submit.textContent;
    error.textContent = '';
    submit.disabled = true;
    submit.textContent = busyText;
    // Key banane mein lamha lagta hai; pehle screen ko update hone dein.
    await new Promise((r) => setTimeout(r, 50));
    try {
      await action(Object.fromEntries(new FormData(form)), form);
      form.reset();
    } catch (err) {
      if (!err.code) console.error(err);
      error.textContent = errorText(err);
    } finally {
      submit.disabled = false;
      submit.textContent = label;
    }
  });
}

onSubmit($('login'), 'Logging in…', async ({ username, password }) => {
  username = username.trim().toLowerCase();
  if (!username || !password) throw failure('local', 'Enter your username and password.');
  const { salt } = await api('salt', { username });
  const { authKey, wrapKey } = crypt.loginKeys(password, salt);
  const { publicKey, wrappedKey } = await api('login', { username, authKey });
  const secretKey = crypt.unwrapSecretKey(wrappedKey, wrapKey);
  if (crypt.publicKeyOf(secretKey) !== publicKey) throw failure('local', 'This account’s key is not valid. Contact the admin.');
  localStorage.setItem(KEY, JSON.stringify({ username, secretKey }));
  await start();
});

// Log aksar poora link paste karte hain, sirf code nahi.
const codeFrom = (text) => text.trim().split('invite=').at(-1);
onSubmit($('signup'), 'Creating account…', async ({ invite, name, username, password }) => {
  username = username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) throw failure('bad_username');
  if (password.length < 10) throw failure('local', 'Use a password of at least 10 characters.');
  const { secretKey, upload: keys } = crypt.createAccount(password);
  const code = codeFrom(invite);
  await api('signup', { invite: code, name, username, ...keys });
  localStorage.setItem(KEY, JSON.stringify({ username, secretKey }));
  history.replaceState(null, '', '/');
  await start();
  if (code && !contacts().length && !me.isAdmin) toast('Your account is ready, but this invite link is no longer valid. Add your contact by username instead.');
});

function signOut() {
  native?.signedOut();
  if (!native) {
    pushOn = false;
    navigator.serviceWorker?.getRegistration().then(async (reg) => { await (await reg?.pushManager?.getSubscription())?.unsubscribe(); }).catch(() => {});
    window.caches?.delete('enclave').catch(() => {});
  }
  localStorage.removeItem(KEY);
  clearTimeout(retryTimer);
  me = null; // pehle null, taake socket band hone par dobara connect na ho
  ws?.close();
  recording?.cancel();
  recording = null;
  media.stopPlayer();
  media.forgetFiles();
  people = new Map();
  chats = new Map();
  listRows.clear();
  drafts.clear();
  outbox.text.length = outbox.file.length = 0;
  current = null;
  settings = {};
  told = '';
  $('messages').replaceChildren();
  $('chats').replaceChildren();
  $('text').value = '';
  $('app').classList.remove('in-chat');
  document.querySelectorAll('dialog[open]').forEach((d) => d.close());
  document.title = 'Enclave';
  showAuth('login');
}
$('logout').addEventListener('click', async () => {
  if (outbox.text.length + outbox.file.length && !await ask('Some messages have not been sent yet. Log out anyway?', 'Log out')) return;
  try {
    await api('logout', {});
  } catch (e) {
    if (e.code === 'offline') return toast(errorText(e));
  }
  signOut();
});

// ---------- Android app ----------
window.baithak = {
  // Notification dabane par woh chat khulti hai.
  open(id) {
    wanted = id;
    openWanted();
    if (wanted && me) resync().catch(onSyncError);
  },
  // Phone ka back button. false ka matlab: app khud peeche chali jaye.
  back() {
    const dialog = [...document.querySelectorAll('dialog[open]')].at(-1);
    if (dialog) dialog.close();
    else if (!$('emoji').hidden) $('emoji').hidden = true;
    else if (recording) finishRecording(false);
    else if (current) $('back').click();
    else return false;
    return true;
  },
};
async function offerApk() {
  if (native || !/Android/.test(navigator.userAgent)) return;
  const res = await fetch('/enclave.apk', { method: 'HEAD' }).catch(() => null);
  $('apk').hidden = !res?.ok;
}

// ---------- rang: light / dark ----------
const darkPhone = matchMedia('(prefers-color-scheme: dark)');
const themeNow = () => localStorage.getItem('baithak.theme') ?? 'system';
function paintTheme() {
  const theme = themeNow();
  const dark = theme === 'dark' || (theme === 'system' && darkPhone.matches);
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme; else root.dataset.theme = theme;
  root.toggleAttribute('data-dark', dark);
  for (const m of document.querySelectorAll('meta[name=theme-color]')) m.content = dark ? '#17191d' : '#ffffff';
  for (const i of document.querySelectorAll('#appearance input')) i.checked = i.value === theme;
  native?.theme?.(dark);
}
function setTheme(theme, from) {
  if (theme === 'system') localStorage.removeItem('baithak.theme'); else localStorage.setItem('baithak.theme', theme);
  return transition('open', paintTheme, centre(from));
}
for (const i of document.querySelectorAll('#appearance input')) i.addEventListener('change', () => setTheme(i.value, i.nextElementSibling));
darkPhone.addEventListener('change', paintTheme);
paintTheme();

// ---------- shuruaat ----------
offerApk();
paintInstall();
await crypt.ready;
history.replaceState(null, '');
// Invite code # ke baad hota hai, is liye link kholne par server ke log mein nahi jata.
function inviteFromLink() {
  const code = new URLSearchParams(location.hash.slice(1)).get('invite');
  if (code) $('signup').elements.invite.value = code;
  return code;
}
const invite = inviteFromLink();
wanted ??= new URLSearchParams(location.hash.slice(1)).get('open');
function linkWhileSignedIn(code) {
  history.replaceState(history.state, '', '/');
  $('signup').elements.invite.value = '';
  if (code) useInvite(code).catch((e) => toast(errorText(e)));
}
addEventListener('hashchange', () => {
  const code = inviteFromLink();
  if (me) linkWhileSignedIn(code);
  else if (code) showAuth('signup');
});
api('info').then(({ join }) => { if (join === 'open') $('invite-label').textContent = 'Invite link (optional)'; }, () => {});
if (localStorage.getItem(KEY)) {
  try {
    await start();
    linkWhileSignedIn(invite);
  } catch (e) {
    if (e.code === 'signed_out') signOut();
    else {
      // Internet ya server band hai: login na hatayein, bas dobara koshish karte rahein.
      if (!e.code) console.error(e);
      showAuth('wait');
      $('wait').textContent = `${errorText(e)} Trying again…`;
      const again = setInterval(() => start().then(() => clearInterval(again), (x) => {
        if (x.code === 'signed_out') { clearInterval(again); signOut(); }
      }), 4000);
    }
  }
} else {
  showAuth(invite ? 'signup' : 'login');
}
