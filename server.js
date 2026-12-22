// Baithak server: sirf encrypted messages aage pohanchata hai, parh nahi sakta.
import { createServer } from 'node:http';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { WebSocketServer } from 'ws';

const ROOT = dirname(fileURLToPath(import.meta.url));
const DAY = 86_400_000;
const SESSION_MS = 30 * DAY;
const INVITE_MS = 7 * DAY;
const MAX_BOX = 24_000; // base64 characters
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

export function createApp({ dbPath, ttlDays = 7, trustProxy = false, log = console.log }) {
  if (dbPath !== ':memory:') mkdirSync(dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA secure_delete = ON;
    CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY, name TEXT NOT NULL, is_admin INTEGER NOT NULL,
      salt TEXT NOT NULL, auth_hash BLOB NOT NULL,
      public_key TEXT NOT NULL, wrapped_key TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions (
      hash BLOB PRIMARY KEY, username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS invites (hash BLOB PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      sender TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      recipient TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      cid TEXT NOT NULL, box TEXT NOT NULL, ts INTEGER NOT NULL,
      UNIQUE (sender, cid));
    CREATE INDEX IF NOT EXISTS messages_pair ON messages (sender, recipient, id);
    CREATE INDEX IF NOT EXISTS messages_ts ON messages (ts);
    CREATE TABLE IF NOT EXISTS reads (
      reader TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      peer TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      last_id INTEGER NOT NULL, PRIMARY KEY (reader, peer));
  `);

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
  const sweep = () => {
    const now = Date.now();
    q('DELETE FROM messages WHERE ts < ?').run(now - ttlDays * DAY);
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
  const publicMessage = (m) => m && { id: m.id, from: m.sender, to: m.recipient, cid: m.cid, box: m.box, ts: m.ts };
  const peerOf = (me, username) => {
    if (!isUsername(username) || username === me.username) fail(400, 'bad_request');
    return q('SELECT * FROM users WHERE username = ?').get(username) ?? fail(404, 'no_user');
  };
  const lastRead = (reader, peer) =>
    q('SELECT last_id FROM reads WHERE reader = ? AND peer = ?').get(reader, peer)?.last_id ?? 0;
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
      q('INSERT INTO users VALUES (?, ?, ?, ?, ?, ?, ?)')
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
    'GET /api/me'({ me }) {
      const members = q('SELECT username, name, public_key FROM users WHERE username != ? ORDER BY name').all(me.username);
      return {
        me: { username: me.username, name: me.name, isAdmin: !!me.is_admin, publicKey: me.public_key },
        ttlDays,
        members: members.map((u) => ({
          username: u.username, name: u.name, publicKey: u.public_key,
          online: sockets.has(u.username),
          seen: lastRead(u.username, me.username),
          unread: q('SELECT COUNT(*) n FROM messages WHERE sender = ? AND recipient = ? AND id > ?')
            .get(u.username, me.username, lastRead(me.username, u.username)).n,
          last: publicMessage(q(`SELECT * FROM messages WHERE (sender = ?1 AND recipient = ?2)
                                 OR (sender = ?2 AND recipient = ?1) ORDER BY id DESC LIMIT 1`)
            .get(me.username, u.username)) ?? null,
        })),
      };
    },

    'GET /api/messages'({ me, url }) {
      const peer = peerOf(me, url.searchParams.get('with'));
      const before = Number(url.searchParams.get('before')) || Number.MAX_SAFE_INTEGER;
      const rows = q(`SELECT * FROM messages WHERE ((sender = ?1 AND recipient = ?2)
                      OR (sender = ?2 AND recipient = ?1)) AND id < ?3 ORDER BY id DESC LIMIT ?4`)
        .all(me.username, peer.username, before, PAGE + 1);
      return { messages: rows.slice(0, PAGE).reverse().map(publicMessage), more: rows.length > PAGE };
    },

    'POST /api/send'({ me, body }) {
      limit(`send|${me.username}`, 120, 60_000);
      const peer = peerOf(me, body.to);
      if (!isB64(body.cid, 16) || !isB64Max(body.box, MAX_BOX)) fail(400, 'bad_request');
      // Wohi cid dobara aaye (network retry) to message double nahi hota.
      const { changes } = q(`INSERT INTO messages (sender, recipient, cid, box, ts) VALUES (?, ?, ?, ?, ?)
                             ON CONFLICT DO NOTHING`)
        .run(me.username, peer.username, body.cid, body.box, Date.now());
      const message = publicMessage(q('SELECT * FROM messages WHERE sender = ? AND cid = ?').get(me.username, body.cid));
      if (changes) {
        push(peer.username, { type: 'message', message });
        push(me.username, { type: 'message', message });
      }
      return { message };
    },

    'POST /api/read'({ me, body }) {
      const peer = peerOf(me, body.peer);
      // Sirf us aakhri message tak jo waqai is chat mein aaya hai.
      const id = q('SELECT MAX(id) id FROM messages WHERE sender = ? AND recipient = ? AND id <= ?')
        .get(peer.username, me.username, Number.isSafeInteger(body.id) ? body.id : 0).id;
      if (id && id > lastRead(me.username, peer.username)) {
        q('INSERT INTO reads VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET last_id = excluded.last_id')
          .run(me.username, peer.username, id);
        push(peer.username, { type: 'seen', by: me.username, id });
        push(me.username, { type: 'read', peer: peer.username, id });
      }
      return { ok: true };
    },

    'POST /api/delete'({ me, body }) {
      const m = Number.isSafeInteger(body.id) &&
        q('SELECT * FROM messages WHERE id = ? AND sender = ?').get(body.id, me.username);
      if (!m) fail(404, 'no_message');
      q('DELETE FROM messages WHERE id = ?').run(m.id);
      push(m.recipient, { type: 'deleted', peer: m.sender, id: m.id });
      push(m.sender, { type: 'deleted', peer: m.recipient, id: m.id });
      return { ok: true };
    },

    'POST /api/invite'({ me }) {
      requireAdmin(me);
      return { code: newInvite(), days: INVITE_MS / DAY };
    },

    'POST /api/remove'({ me, body }) {
      requireAdmin(me);
      const peer = peerOf(me, body.username);
      q('DELETE FROM users WHERE username = ?').run(peer.username);
      for (const ws of sockets.get(peer.username) ?? []) ws.close(4001);
      broadcast({ type: 'members' });
      return { ok: true };
    },
  };

  // ---------- static files ----------
  const MIME = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
    '.webmanifest': 'application/manifest+json',
  };
  const files = new Map();
  const addFile = (url, path) => {
    const body = readFileSync(join(ROOT, path));
    const type = MIME[extname(path)];
    files.set(url, {
      type, body, etag: `"${sha256(body).toString('base64url')}"`,
      gzip: type === 'image/png' ? null : gzipSync(body),
    });
  };
  addFile('/', 'public/index.html');
  for (const f of ['app.js', 'crypto.js', 'style.css', 'manifest.webmanifest', 'icon.svg', 'jaali.svg', 'icon-192.png', 'icon-512.png']) {
    addFile(`/${f}`, `public/${f}`);
  }
  addFile('/vendor/libsodium.js', 'node_modules/libsodium-sumo/dist/modules-sumo/libsodium-sumo.js');
  addFile('/vendor/sodium.js', 'node_modules/libsodium-wrappers-sumo/dist/modules-sumo/libsodium-wrappers.js');

  const SECURITY = {
    'Content-Security-Policy':
      "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self'; img-src 'self'; " +
      "connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };

  const readBody = async (req) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] ?? '')) fail(415, 'bad_request');
    const chunks = [];
    let size = 0;
    for await (const c of req) {
      if ((size += c.length) > 64_000) fail(413, 'too_big');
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
      ctx.body = await readBody(req);
    }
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
    const me = req.url === '/ws' && sameOrigin(req) && currentUser(req);
    if (!me) return socket.end('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    wss.handleUpgrade(req, socket, head, (ws) => {
      const name = me.username;
      ws.sessionHash = sessionHash(req);
      ws.alive = true;
      ws.on('pong', () => { ws.alive = true; });
      ws.on('error', () => {});
      const isNew = !sockets.has(name);
      if (isNew) sockets.set(name, new Set());
      sockets.get(name).add(ws);
      if (isNew) broadcast({ type: 'presence', username: name, online: true });
      ws.on('close', () => {
        const set = sockets.get(name);
        set.delete(ws);
        if (!set.size) {
          sockets.delete(name);
          broadcast({ type: 'presence', username: name, online: false });
        }
      });
    });
  });
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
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
    server.close(() => { db.close(); resolve(); });
    server.closeAllConnections();
  });

  return { server, db, sweep, firstInvite, close };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 3000;
  const ttlDays = Number(process.env.MESSAGE_DAYS) || 7;
  const app = createApp({
    dbPath: process.env.DB_PATH || join(ROOT, 'data', 'baithak.db'),
    ttlDays,
    trustProxy: process.env.TRUST_PROXY === '1',
  });
  app.server.listen(port, () => {
    console.log(`Baithak chal rahi hai: http://localhost:${port}`);
    console.log(`Messages ${ttlDays} din baad khud delete honge.`);
    if (app.firstInvite) {
      console.log(`\nPehla account (admin) banane ka invite code:\n\n    ${app.firstInvite}\n`);
    }
  });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => app.close().then(() => process.exit(0)));
}
