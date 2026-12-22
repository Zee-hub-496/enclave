// Baithak server: sirf encrypted messages aage pohanchata hai, parh nahi sakta.
import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream, mkdirSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { directId, openDb } from './db.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DAY = 86_400_000;
const SESSION_MS = 30 * DAY;
const INVITE_MS = 7 * DAY;
const MAX_BOX = 90_000; // base64 characters
const MAX_FILE = 25 * 1024 * 1024;
const MAX_GROUP = 64;
const PAGE = 50;

const sha256 = (s) => createHash('sha256').update(s).digest();
const token = (bytes) => randomBytes(bytes).toString('base64url');

class HttpError extends Error {
  constructor(status, code) { super(code); this.status = status; this.code = code; }
}
const fail = (status, code) => { throw new HttpError(status, code); };

const isB64 = (v, bytes) =>
  typeof v === 'string' && /^[A-Za-z0-9_-]+$/.test(v) && Buffer.from(v, 'base64url').length === bytes;
const isB64Max = (v, max) => typeof v === 'string' && v.length <= max && /^[A-Za-z0-9_-]+$/.test(v);
const isUsername = (v) => typeof v === 'string' && /^[a-z0-9_]{3,20}$/.test(v);
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
// { cid, box, keys: { username: key } } - server ke liye yeh sab be-maani data hai.
const checkSealed = (v) => {
  if (!isObject(v) || !isB64(v.cid, 16) || !isB64Max(v.box, MAX_BOX) || !isObject(v.keys)) fail(400, 'bad_request');
  const entries = Object.entries(v.keys);
  if (!entries.length || entries.length > 500) fail(400, 'bad_request');
  for (const [u, k] of entries) if (!isUsername(u) || !isB64Max(k, 200)) fail(400, 'bad_request');
  return { cid: v.cid, box: v.box, keys: JSON.stringify(v.keys) };
};

export function createApp({ dbPath, filesPath, ttlDays = 7, maxStorageMb = 5000, trustProxy = false, log = console.log }) {
  const db = openDb(dbPath);
  mkdirSync(filesPath, { recursive: true });

  const cache = new Map();
  const q = (sql) => {
    if (!cache.has(sql)) cache.set(sql, db.prepare(sql));
    return cache.get(sql);
  };

  // Ghalat username par bhi salt wapas jata hai, taake bahar wala members ka pata na laga sake.
  q('INSERT OR IGNORE INTO meta VALUES (?, ?)').run('salt_secret', token(32));
  const saltSecret = q('SELECT value FROM meta WHERE key = ?').get('salt_secret').value;

  // ---------- invites ----------
  const newInvite = () => {
    const code = token(12);
    q('INSERT INTO invites VALUES (?, ?)').run(sha256(code), Date.now() + INVITE_MS);
    return code;
  };
  let firstInvite = null;
  if (!q('SELECT 1 FROM users LIMIT 1').get()) {
    q('DELETE FROM invites').run();
    firstInvite = newInvite();
  }

  // ---------- safai (auto-delete) ----------
  const filePath = (id) => join(filesPath, id);
  const dropFiles = (rows) => {
    for (const { id } of rows) {
      q('DELETE FROM files WHERE id = ?').run(id);
      rmSync(filePath(id), { force: true });
    }
  };
  const sweep = () => {
    const now = Date.now();
    if (ttlDays) {
      q('DELETE FROM msgs WHERE ts < ?').run(now - ttlDays * DAY);
      dropFiles(q('SELECT id FROM files WHERE ts < ?').all(now - ttlDays * DAY));
    }
    q('DELETE FROM sessions WHERE expires < ?').run(now);
    q('DELETE FROM invites WHERE expires < ?').run(now);
    for (const [k, v] of attempts) if (v.reset < now) attempts.delete(k);
  };
  const attempts = new Map(); // sirf memory mein, disk par IP save nahi hota
  const limit = (key, max, windowMs = 15 * 60_000) => {
    const now = Date.now();
    let a = attempts.get(key);
    if (!a || a.reset < now) attempts.set(key, (a = { n: 0, reset: now + windowMs }));
    if (++a.n > max) fail(429, 'too_many');
  };
  sweep();
  const sweeper = setInterval(sweep, 10 * 60_000);
  sweeper.unref();

  // ---------- live connections ----------
  const sockets = new Map(); // username -> Set<WebSocket>
  const push = (username, data) => {
    for (const ws of sockets.get(username) ?? []) if (ws.readyState === 1) ws.send(JSON.stringify(data));
  };
  // Android app band ho to us ka background connection sirf notification ke liye hota hai, "online" nahi ginte.
  const isOnline = (username) => [...(sockets.get(username) ?? [])].some((ws) => !ws.background);
  const broadcast = (data) => { for (const u of sockets.keys()) push(u, data); };

  // ---------- helpers ----------
  const clientIp = (req) => {
    const fwd = trustProxy && req.headers['x-forwarded-for'];
    return fwd ? fwd.split(',').at(-1).trim() : req.socket.remoteAddress;
  };
  const sessionHash = (req) => {
    const m = /(?:^|;\s*)sid=([A-Za-z0-9_-]+)/.exec(req.headers.cookie ?? '');
    return m ? sha256(m[1]) : null;
  };
  const currentUser = (req) => {
    const h = sessionHash(req);
    return h && q(`SELECT u.* FROM sessions s JOIN users u USING (username)
                   WHERE s.hash = ? AND s.expires > ?`).get(h, Date.now());
  };
  const sameOrigin = (req) => {
    try { return new URL(req.headers.origin).host === req.headers.host; } catch { return false; }
  };
  const cookie = (req, value, maxAge) => {
    const https = trustProxy && req.headers['x-forwarded-proto'] === 'https';
    return `sid=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${https ? '; Secure' : ''}`;
  };
  const startSession = (req, res, username) => {
    const sid = token(32);
    q('INSERT INTO sessions VALUES (?, ?, ?)').run(sha256(sid), username, Date.now() + SESSION_MS);
    res.setHeader('Set-Cookie', cookie(req, sid, SESSION_MS / 1000));
  };
  // Jo app istemal hoti rahe us ka login khatam nahi hota.
  const extendSession = (req, res) => {
    const h = sessionHash(req);
    const { expires } = q('SELECT expires FROM sessions WHERE hash = ?').get(h);
    if (expires - Date.now() > SESSION_MS - 7 * DAY) return;
    q('UPDATE sessions SET expires = ? WHERE hash = ?').run(Date.now() + SESSION_MS, h);
    res.setHeader('Set-Cookie', cookie(req, /(?:^|;\s*)sid=([A-Za-z0-9_-]+)/.exec(req.headers.cookie)[1], SESSION_MS / 1000));
  };
  const requireChat = (me, id) => (typeof id === 'string' &&
    q('SELECT c.*, m.since, m.read_id FROM chats c JOIN chat_members m ON m.chat = c.id WHERE c.id = ? AND m.username = ?')
      .get(id, me.username)) || fail(404, 'no_chat');
  const usersIn = (chat) => q('SELECT username FROM chat_members WHERE chat = ?').all(chat).map((r) => r.username);
  const pushChat = (chat, data) => { for (const u of usersIn(chat)) push(u, data); };

  // Do doston ki chat pehle message par khud ban jati hai.
  const chatFor = (me, id) => {
    const pair = typeof id === 'string' ? id.split(':') : [];
    if (pair.length === 2 && pair.every(isUsername) && pair.includes(me.username) && pair[0] !== pair[1] && id === directId(...pair)) {
      if (!q('SELECT 1 FROM chats WHERE id = ?').get(id)) {
        for (const u of pair) if (!q('SELECT 1 FROM users WHERE username = ?').get(u)) fail(404, 'no_user');
        q("INSERT INTO chats (id, kind) VALUES (?, 'direct')").run(id);
        for (const u of pair) q('INSERT INTO chat_members (chat, username) VALUES (?, ?)').run(id, u);
      }
    }
    return requireChat(me, id);
  };

  // Har shakhs ko sirf us ki apni chaabi milti hai.
  const sealedFor = (username, v) => v && ({ cid: v.cid, box: v.box, key: JSON.parse(v.keys)[username] ?? null });
  const messageFor = (username, m) => ({
    id: m.id, chat: m.chat, from: m.sender, cid: m.cid, box: m.box, ts: m.ts, edited: !!m.edited,
    v1: m.keys === null, key: m.keys && (JSON.parse(m.keys)[username] ?? null),
    reactions: q('SELECT * FROM reactions WHERE message = ?').all(m.id)
      .map((r) => ({ from: r.username, ...sealedFor(username, r) })),
  });
  const messageById = (id) => (Number.isSafeInteger(id) && q('SELECT * FROM msgs WHERE id = ?').get(id)) || fail(404, 'no_message');
  const pushMessage = (type, m) => {
    for (const u of usersIn(m.chat)) push(u, { type, message: messageFor(u, m) });
  };
  const markDelivered = (chat, username, id) => {
    const { changes } = q('UPDATE chat_members SET delivered_id = ?1 WHERE chat = ?2 AND username = ?3 AND delivered_id < ?1')
      .run(id, chat, username);
    if (changes) pushChat(chat, { type: 'receipt', chat, username, delivered: id });
  };
  const requireAdmin = (me) => { if (!me.is_admin) fail(403, 'not_admin'); };

  // ---------- API ----------
  const open = {
    'POST /api/salt'({ body, req }) {
      limit(`salt|${clientIp(req)}`, 60);
      if (!isUsername(body.username)) fail(400, 'bad_username');
      const row = q('SELECT salt FROM users WHERE username = ?').get(body.username);
      return {
        salt: row?.salt ??
          createHmac('sha256', saltSecret).update(body.username).digest().subarray(0, 16).toString('base64url'),
      };
    },

    'POST /api/signup'({ body, req, res }) {
      limit(`signup|${clientIp(req)}`, 30);
      const { invite, username, salt, authKey, publicKey, wrappedKey } = body;
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (typeof invite !== 'string' ||
          !q('SELECT 1 FROM invites WHERE hash = ? AND expires > ?').get(sha256(invite), Date.now())) {
        fail(403, 'bad_invite');
      }
      if (!isUsername(username)) fail(400, 'bad_username');
      if (!name || name.length > 40) fail(400, 'bad_name');
      if (!isB64(salt, 16) || !isB64(authKey, 32) || !isB64(publicKey, 32) || !isB64Max(wrappedKey, 200)) {
        fail(400, 'bad_request');
      }
      if (q('SELECT 1 FROM users WHERE username = ?').get(username)) fail(409, 'username_taken');
      const isFirst = !q('SELECT 1 FROM users LIMIT 1').get();
      q(`INSERT INTO users (username, name, is_admin, salt, auth_hash, public_key, wrapped_key)
         VALUES (?, ?, ?, ?, ?, ?, ?)`)
        .run(username, name, isFirst ? 1 : 0, salt, sha256(authKey), publicKey, wrappedKey);
      q('DELETE FROM invites WHERE hash = ?').run(sha256(invite));
      startSession(req, res, username);
      broadcast({ type: 'members' });
      return { ok: true };
    },

    'POST /api/login'({ body, req, res }) {
      const { username, authKey } = body;
      if (!isUsername(username) || !isB64(authKey, 32)) fail(401, 'bad_login');
      limit(`login|${username}|${clientIp(req)}`, 10);
      limit(`login|${username}`, 60);
      const u = q('SELECT * FROM users WHERE username = ?').get(username);
      const ok = timingSafeEqual(sha256(authKey), u ? Buffer.from(u.auth_hash) : Buffer.alloc(32));
      if (!u || !ok) fail(401, 'bad_login');
      startSession(req, res, username);
      return { publicKey: u.public_key, wrappedKey: u.wrapped_key };
    },

    'POST /api/logout'({ req, res }) {
      const h = sessionHash(req);
      if (h) {
        q('DELETE FROM sessions WHERE hash = ?').run(h);
        for (const set of sockets.values()) {
          for (const ws of set) if (ws.sessionHash.equals(h)) ws.close(4001);
        }
      }
      res.setHeader('Set-Cookie', cookie(req, '', 0));
      return { ok: true };
    },
  };

  const secured = {
    'GET /api/me'({ me, req, res }) {
      extendSession(req, res);
      const chats = q(`SELECT c.*, m.since, m.read_id FROM chats c JOIN chat_members m ON m.chat = c.id
                       WHERE m.username = ?`).all(me.username).map((c) => {
        const newest = q('SELECT * FROM msgs WHERE chat = ? AND id > ? ORDER BY id DESC LIMIT 1').get(c.id, c.since);
        if (newest) markDelivered(c.id, me.username, newest.id);
        const info = c.info && JSON.parse(c.info);
        return {
          id: c.id, kind: c.kind, owner: c.owner,
          info: info && { from: info.from, ...sealedFor(me.username, info) },
          members: q('SELECT username, read_id AS read, delivered_id AS delivered FROM chat_members WHERE chat = ?').all(c.id),
          unread: q('SELECT COUNT(*) n FROM msgs WHERE chat = ? AND sender != ? AND id > ? AND id > ?')
            .get(c.id, me.username, c.read_id, c.since).n,
          last: newest ? messageFor(me.username, newest) : null,
        };
      });
      const profile = me.profile && JSON.parse(me.profile);
      return {
        me: {
          username: me.username, name: me.name, isAdmin: !!me.is_admin, publicKey: me.public_key,
          profile: sealedFor(me.username, profile), profileFor: profile ? Object.keys(JSON.parse(profile.keys)) : [],
        },
        ttlDays, maxFile: MAX_FILE,
        members: q('SELECT * FROM users WHERE username != ? ORDER BY name').all(me.username).map((u) => ({
          username: u.username, name: u.name, publicKey: u.public_key,
          online: isOnline(u.username), lastSeen: u.last_seen,
          profile: sealedFor(me.username, u.profile && JSON.parse(u.profile)),
        })),
        chats,
      };
    },

    'GET /api/messages'({ me, url }) {
      const id = url.searchParams.get('chat');
      if (!q('SELECT 1 FROM chats WHERE id = ?').get(id)) return { messages: [], more: false };
      const chat = requireChat(me, id);
      const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      const rows = q('SELECT * FROM msgs WHERE chat = ? AND id > ? AND id < ? ORDER BY id DESC LIMIT ?')
        .all(chat.id, chat.since, before, PAGE + 1);
      return { messages: rows.slice(0, PAGE).reverse().map((m) => messageFor(me.username, m)), more: rows.length > PAGE };
    },

    'POST /api/send'({ me, body }) {
      limit(`send|${me.username}`, 120, 60_000);
      const chat = chatFor(me, body.chat);
      const { cid, box, keys } = checkSealed(body);
      const file = body.file ?? null;
      if (file !== null && !q('SELECT 1 FROM files WHERE id = ? AND chat = ? AND owner = ?').get(String(file), chat.id, me.username)) {
        fail(400, 'no_file');
      }
      // Wohi cid dobara aaye (network retry) to message double nahi hota.
      const { changes } = q(`INSERT INTO msgs (chat, sender, cid, box, keys, file, ts) VALUES (?, ?, ?, ?, ?, ?, ?)
                             ON CONFLICT DO NOTHING`)
        .run(chat.id, me.username, cid, box, keys, file, Date.now());
      const m = q('SELECT * FROM msgs WHERE sender = ? AND cid = ?').get(me.username, cid);
      if (changes) {
        pushMessage('message', m);
        for (const u of usersIn(chat.id)) if (sockets.has(u)) markDelivered(chat.id, u, m.id);
      }
      return { message: messageFor(me.username, m) };
    },

    'POST /api/edit'({ me, body }) {
      const m = messageById(body.id);
      requireChat(me, m.chat);
      const { cid, box, keys } = checkSealed(body);
      if (m.sender !== me.username || m.cid !== cid) fail(404, 'no_message');
      q('UPDATE msgs SET box = ?, keys = ?, edited = 1 WHERE id = ?').run(box, keys, m.id);
      pushMessage('update', messageById(m.id));
      return { ok: true };
    },

    'POST /api/react'({ me, body }) {
      limit(`react|${me.username}`, 120, 60_000);
      const m = messageById(body.id);
      if (requireChat(me, m.chat).since >= m.id) fail(404, 'no_message');
      q('DELETE FROM reactions WHERE message = ? AND username = ?').run(m.id, me.username);
      if (body.box) {
        const { cid, box, keys } = checkSealed(body);
        q('INSERT INTO reactions VALUES (?, ?, ?, ?, ?)').run(m.id, me.username, cid, box, keys);
      }
      pushMessage('update', m);
      return { ok: true };
    },

    'POST /api/read'({ me, body }) {
      const chat = requireChat(me, body.chat);
      const id = q('SELECT MAX(id) id FROM msgs WHERE chat = ? AND id <= ?')
        .get(chat.id, Number.isSafeInteger(body.id) ? body.id : 0).id;
      if (id > chat.read_id) {
        q('UPDATE chat_members SET read_id = ?1, delivered_id = MAX(delivered_id, ?1) WHERE chat = ?2 AND username = ?3')
          .run(id, chat.id, me.username);
        pushChat(chat.id, { type: 'receipt', chat: chat.id, username: me.username, read: id, delivered: id });
        push(me.username, { type: 'read', chat: chat.id, id });
      }
      return { ok: true };
    },

    'POST /api/delete'({ me, body }) {
      const m = messageById(body.id);
      if (m.sender !== me.username) fail(404, 'no_message');
      q('DELETE FROM msgs WHERE id = ?').run(m.id);
      if (m.file) dropFiles([{ id: m.file }]);
      pushChat(m.chat, { type: 'deleted', chat: m.chat, id: m.id });
      return { ok: true };
    },

    // Naya group, ya owner ki taraf se naam, photo aur members ki tabdeeli.
    'POST /api/group'({ me, body }) {
      const { id } = body;
      if (typeof id !== 'string' || !/^g:[A-Za-z0-9_-]{22}$/.test(id)) fail(400, 'bad_request');
      const sealed = checkSealed(body);
      const wanted = Object.keys(JSON.parse(sealed.keys));
      if (!wanted.includes(me.username) || wanted.length > MAX_GROUP) fail(400, 'bad_request');
      for (const u of wanted) if (!q('SELECT 1 FROM users WHERE username = ?').get(u)) fail(404, 'no_user');
      const info = JSON.stringify({ from: me.username, ...sealed });
      const existing = q('SELECT * FROM chats WHERE id = ?').get(id);
      if (existing && existing.owner !== me.username) fail(403, 'not_owner');
      if (existing) q('UPDATE chats SET info = ? WHERE id = ?').run(info, id);
      else q("INSERT INTO chats VALUES (?, 'group', ?, ?)").run(id, me.username, info);

      const before = usersIn(id);
      // Naya member sirf apne aane ke baad ke messages dekhta hai.
      const since = q('SELECT COALESCE(MAX(id), 0) id FROM msgs').get().id;
      for (const u of wanted) {
        q('INSERT OR IGNORE INTO chat_members (chat, username, since, read_id, delivered_id) VALUES (?1, ?2, ?3, ?3, ?3)').run(id, u, since);
      }
      for (const u of before) if (!wanted.includes(u)) q('DELETE FROM chat_members WHERE chat = ? AND username = ?').run(id, u);
      for (const u of new Set([...before, ...wanted])) push(u, { type: 'chats' });
      return { ok: true };
    },

    'POST /api/leave'({ me, body }) {
      const chat = requireChat(me, body.chat);
      if (chat.kind !== 'group') fail(400, 'bad_request');
      const users = usersIn(chat.id);
      if (chat.owner === me.username) {
        dropFiles(q('SELECT id FROM files WHERE chat = ?').all(chat.id));
        q('DELETE FROM chats WHERE id = ?').run(chat.id);
      } else {
        q('DELETE FROM chat_members WHERE chat = ? AND username = ?').run(chat.id, me.username);
      }
      for (const u of users) push(u, { type: 'chats' });
      return { ok: true };
    },

    'POST /api/profile'({ me, body }) {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      if (!name || name.length > 40) fail(400, 'bad_name');
      const sealed = checkSealed(body);
      const had = me.profile ? Object.keys(JSON.parse(JSON.parse(me.profile).keys)) : [];
      q('UPDATE users SET name = ?, profile = ? WHERE username = ?').run(name, JSON.stringify(sealed), me.username);
      // quiet: profile wohi hai, sirf naye doston ke liye lock hui hai.
      if (body.quiet) for (const u of Object.keys(body.keys)) { if (!had.includes(u)) push(u, { type: 'members' }); }
      else broadcast({ type: 'members' });
      return { ok: true };
    },

    'POST /api/invite'({ me }) {
      requireAdmin(me);
      return { code: newInvite(), days: INVITE_MS / DAY };
    },

    'POST /api/remove'({ me, body }) {
      requireAdmin(me);
      const { username } = body;
      if (!isUsername(username) || username === me.username) fail(400, 'bad_request');
      dropFiles(q('SELECT id FROM files WHERE owner = ?').all(username));
      q(`DELETE FROM chats WHERE kind = 'direct' AND id IN (SELECT chat FROM chat_members WHERE username = ?)`).run(username);
      if (!q('DELETE FROM users WHERE username = ?').run(username).changes) fail(404, 'no_user');
      for (const ws of sockets.get(username) ?? []) ws.close(4001);
      broadcast({ type: 'members' });
      return { ok: true };
    },
  };

  // ---------- photos, voice notes, files (pehle se lock shuda) ----------
  const upload = async (req, me, url) => {
    limit(`file|${me.username}`, 60, 60_000);
    const chat = chatFor(me, url.searchParams.get('chat'));
    if (Number(req.headers['content-length'] ?? 0) > MAX_FILE + 100) fail(413, 'too_big');
    if (q('SELECT COALESCE(SUM(size), 0) n FROM files').get().n > maxStorageMb * 1024 * 1024) fail(507, 'storage_full');
    const id = token(16);
    let size = 0;
    try {
      await pipeline(req, async function* (source) {
        for await (const chunk of source) {
          if ((size += chunk.length) > MAX_FILE + 100) fail(413, 'too_big');
          yield chunk;
        }
      }, createWriteStream(filePath(id), { mode: 0o600 }));
    } catch (e) {
      rmSync(filePath(id), { force: true });
      throw e instanceof HttpError ? e : new HttpError(400, 'bad_request');
    }
    q('INSERT INTO files VALUES (?, ?, ?, ?, ?)').run(id, chat.id, me.username, size, Date.now());
    return { id };
  };
  const download = (res, me, url) => {
    const f = q('SELECT * FROM files WHERE id = ?').get(url.searchParams.get('id') ?? '') ?? fail(404, 'no_file');
    requireChat(me, f.chat);
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Length': f.size, 'Cache-Control': 'no-store' });
    pipeline(createReadStream(filePath(f.id)), res).catch(() => res.destroy());
  };

  // ---------- static files ----------
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json', '.apk': 'application/vnd.android.package-archive',
  };
  const files = new Map();
  const addFile = (url, path) => {
    const body = readFileSync(join(ROOT, path));
    const type = MIME[extname(path)];
    files.set(url, {
      type, body, etag: `"${sha256(body).toString('base64url')}"`,
      gzip: ['.png', '.apk'].includes(extname(path)) ? null : gzipSync(body),
    });
  };
  for (const f of readdirSync(join(ROOT, 'public'))) if (MIME[extname(f)]) addFile(`/${f}`, `public/${f}`);
  files.set('/', files.get('/index.html'));
  addFile('/vendor/libsodium.js', 'node_modules/libsodium-sumo/dist/modules-sumo/libsodium-sumo.js');
  addFile('/vendor/sodium.js', 'node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js');

  const SECURITY = {
    // Yehi file Android app bhi istemal karti hai.
    'Content-Security-Policy': readFileSync(join(ROOT, 'public/csp.txt'), 'utf8').trim(),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };

  const readBody = async (req) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) fail(415, 'bad_request');
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      if ((size += c.length) > 256_000) fail(413, 'too_big');
      chunks.push(c);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString()); } catch { fail(400, 'bad_request'); }
    if (!body || typeof body !== 'object') fail(400, 'bad_request');
    return body;
  };

  const handleApi = async (req, res, url) => {
    const key = `${req.method} ${url.pathname}`;
    const ctx = { req, res, url };
    if (req.method === 'POST') {
      if (!sameOrigin(req)) fail(403, 'bad_origin');
      if (key === 'POST /api/file') return upload(req, currentUser(req) || fail(401, 'signed_out'), url);
      ctx.body = await readBody(req);
    }
    if (key === 'GET /api/file') return download(res, currentUser(req) || fail(401, 'signed_out'), url);
    if (Object.hasOwn(open, key)) return open[key](ctx);
    if (!Object.hasOwn(secured, key)) fail(404, 'not_found');
    ctx.me = currentUser(req) || fail(401, 'signed_out');
    return secured[key](ctx);
  };

  const server = createServer(async (req, res) => {
    for (const [k, v] of Object.entries(SECURITY)) res.setHeader(k, v);
    let url;
    try { url = new URL(req.url, 'http://x'); } catch { return res.writeHead(400).end(); }

    if (url.pathname.startsWith('/api/')) {
      let status = 200, out;
      try {
        out = await handleApi(req, res, url);
      } catch (e) {
        if (!(e instanceof HttpError)) log('server error:', e);
        status = e instanceof HttpError ? e.status : 500;
        out = { error: e instanceof HttpError ? e.code : 'server' };
      }
      if (res.headersSent) return; // file download khud jawab bhejta hai
      return res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
        .end(JSON.stringify(out));
    }

    const f = files.get(url.pathname);
    if (!f || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end();
    const headers = { 'Content-Type': f.type, 'Cache-Control': 'no-cache', ETag: f.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === f.etag) return res.writeHead(304, headers).end();
    const gz = f.gzip && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
    if (gz) headers['Content-Encoding'] = 'gzip';
    const body = gz ? f.gzip : f.body;
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers).end(req.method === 'HEAD' ? undefined : body);
  });

  // ---------- WebSocket: server -> app, foran khabar ----------
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const background = req.url === '/ws?background=1';
    const me = (background || req.url === '/ws') && sameOrigin(req) && currentUser(req);
    if (!me) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    wss.handleUpgrade(req, socket, head, (ws) => {
      const name = me.username;
      ws.sessionHash = sessionHash(req);
      ws.alive = true;
      ws.on('pong', () => { ws.alive = true; });
      ws.on('error', () => {});
      ws.background = background;
      const wasOnline = isOnline(name);
      if (!sockets.has(name)) sockets.set(name, new Set());
      sockets.get(name).add(ws);
      if (!background && !wasOnline) broadcast({ type: 'presence', username: name, online: true });
      // App se sirf ek cheez aati hai: "likh raha hai" / "record kar raha hai".
      let lastTyping = 0;
      ws.on('message', (data) => {
        let m;
        try { m = JSON.parse(data); } catch { return; }
        if (!isObject(m) || !['text', 'voice'].includes(m.typing) || typeof m.chat !== 'string' || Date.now() - lastTyping < 100) return;
        lastTyping = Date.now();
        const users = usersIn(m.chat);
        if (users.includes(name)) for (const u of users) if (u !== name) push(u, { type: 'typing', chat: m.chat, username: name, kind: m.typing });
      });
      ws.on('close', () => {
        const set = sockets.get(name);
        set.delete(ws);
        if (!set.size) sockets.delete(name);
        if (background || isOnline(name)) return;
        const lastSeen = Date.now();
        q('UPDATE users SET last_seen = ? WHERE username = ?').run(lastSeen, name);
        broadcast({ type: 'presence', username: name, online: false, lastSeen });
      });
    });
  });
  let beat = 0;
  const heartbeat = setInterval(() => {
    beat++;
    for (const ws of wss.clients) {
      if (ws.background && beat % 4) continue; // phone ki battery bachane ke liye har 2 minute
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, 30_000);
  heartbeat.unref();

  const close = () => new Promise((resolve) => {
    clearInterval(sweeper);
    clearInterval(heartbeat);
    for (const ws of wss.clients) ws.terminate();
    server.close(() => setTimeout(() => { db.close(); resolve(); }, 50));
    server.closeAllConnections();
  });

  return { server, db, sweep, firstInvite, close };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 3000;
  const ttlDays = Number(process.env.MESSAGE_DAYS ?? 7); // 0 = kabhi delete na karein
  const dbPath = process.env.DB_PATH || join(ROOT, 'data', 'baithak.db');
  const app = createApp({
    dbPath,
    filesPath: process.env.FILES_PATH || join(dirname(dbPath), 'files'),
    maxStorageMb: Number(process.env.MAX_STORAGE_MB) || 5000,
    ttlDays,
    trustProxy: process.env.TRUST_PROXY === '1',
  });
  app.server.listen(port, () => {
    console.log(`Baithak chal rahi hai: http://localhost:${port}`);
    console.log(ttlDays ? `Messages ${ttlDays} din baad khud delete honge.` : 'Messages khud delete nahi honge.');
    if (app.firstInvite) {
      console.log(`\nPehla account (admin) banane ka invite code:\n\n    ${app.firstInvite}\n`);
    }
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.close().then(() => process.exit(0)));
}
