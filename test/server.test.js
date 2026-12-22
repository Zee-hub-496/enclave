import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WebSocket } from 'ws';
import { createApp } from '../server.js';
import { openDb } from '../db.js';

const b = (n) => randomBytes(n).toString('base64url');
const dir = mkdtempSync(join(tmpdir(), 'baithak-'));
const sealed = (...users) => ({ cid: b(16), box: b(300), keys: Object.fromEntries(users.map((u) => [u, b(104)])) });
let app, base;

before(async () => {
  app = createApp({ dbPath: ':memory:', filesPath: join(dir, 'files'), ttlDays: 7, log: () => {} });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(async () => { await app.close(); rmSync(dir, { recursive: true }); });

class Client {
  async call(path, body, headers = {}) {
    const res = await fetch(`${base}/api/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: { cookie: this.cookie ?? '', origin: base, 'content-type': 'application/json', ...headers },
      body: body && JSON.stringify(body),
    });
    const set = res.headers.get('set-cookie');
    if (set) { this.cookie = set.split(';')[0]; this.setCookie = set; }
    return { status: res.status, ...(await res.json()) };
  }
  async signup(username, invite) {
    this.authKey = b(32);
    return this.call('signup', {
      invite, username, name: username, salt: b(16), authKey: this.authKey, publicKey: b(32), wrappedKey: b(72),
    });
  }
  listen(query = '') {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws${query}`, { headers: { cookie: this.cookie ?? '', origin: base } });
    const events = [];
    ws.on('message', (d) => events.push(JSON.parse(d)));
    return new Promise((resolve, reject) => {
      ws.on('open', () => resolve({ ws, events }));
      ws.on('error', reject);
    });
  }
}
const until = async (fn) => {
  for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise((r) => setTimeout(r, 10)); }
  assert.fail('waqt par nahi hua');
};
const ali = new Client(), sara = new Client(), omar = new Client();

test('invite ke baghair account nahi banta, aur invite ek hi dafa chalta hai', async () => {
  assert.equal((await ali.signup('ali', 'ghalat')).error, 'bad_invite');
  assert.equal((await ali.signup('ali', app.firstInvite)).status, 200);
  assert.match(ali.setCookie, /HttpOnly; SameSite=Strict/);
  assert.equal((await sara.signup('sara', app.firstInvite)).error, 'bad_invite');
  for (const [c, n] of [[sara, 'sara'], [omar, 'omar']]) {
    assert.equal((await c.signup(n, (await ali.call('invite', {})).code)).status, 200);
  }
});

test('sirf admin invite aur remove kar sakta hai', async () => {
  assert.equal((await sara.call('invite', {})).status, 403);
  assert.equal((await sara.call('remove', { username: 'omar' })).status, 403);
});

test('login ke baghair ya doosri website se kuch nahi milta', async () => {
  assert.equal((await new Client().call('me')).status, 401);
  assert.equal((await new Client().call('messages?chat=ali:sara')).status, 401);
  assert.equal((await ali.call('invite', {}, { origin: 'https://evil.example' })).error, 'bad_origin');
  await assert.rejects(new Client().listen());
});

const chatOf = async (c, id) => (await c.call('me')).chats.find((x) => x.id === id);

test('message foran pohanchta hai, retry se double nahi hota, teesra nahi dekh sakta', async () => {
  const live = await sara.listen();
  const other = await omar.listen();
  const body = { chat: 'ali:sara', ...sealed('ali', 'sara') };
  const first = await ali.call('send', body);
  const again = await ali.call('send', body);
  assert.equal(first.message.id, again.message.id);
  await until(() => live.events.some((e) => e.type === 'message'));
  const got = live.events.filter((e) => e.type === 'message');
  assert.equal(got.length, 1);
  assert.equal(got[0].message.key, body.keys.sara); // sirf apni chaabi
  assert.equal(JSON.stringify(got[0]).includes(body.keys.ali), false);
  assert.equal(other.events.filter((e) => e.type !== 'presence').length, 0);
  assert.equal((await omar.call('messages?chat=ali:sara')).status, 404);
  assert.equal((await omar.call('send', { chat: 'ali:sara', ...sealed('omar') })).status, 404);
  assert.equal((await omar.call('react', { id: first.message.id, ...sealed('omar') })).status, 404);

  const { id } = first.message;
  const member = async (u) => (await chatOf(ali, 'ali:sara')).members.find((m) => m.username === u);
  assert.equal((await member('sara')).delivered, id);
  assert.equal((await member('sara')).read, 0);
  assert.equal((await chatOf(sara, 'ali:sara')).unread, 1);
  await sara.call('read', { chat: 'ali:sara', id });
  assert.equal((await member('sara')).read, id);
  assert.equal((await chatOf(sara, 'ali:sara')).unread, 0);

  assert.equal((await sara.call('react', { id, ...sealed('ali', 'sara') })).status, 200);
  assert.equal((await ali.call('messages?chat=ali:sara')).messages[0].reactions[0].from, 'sara');
  await sara.call('react', { id });
  assert.equal((await ali.call('messages?chat=ali:sara')).messages[0].reactions.length, 0);

  const edit = { id, ...sealed('ali', 'sara'), cid: body.cid };
  assert.equal((await sara.call('edit', edit)).status, 404);
  assert.equal((await ali.call('edit', edit)).status, 200);
  const now = (await sara.call('messages?chat=ali:sara')).messages[0];
  assert.deepEqual([now.box, now.edited, now.id], [edit.box, true, id]);

  assert.equal((await sara.call('delete', { id })).status, 404);
  assert.equal((await ali.call('delete', { id })).status, 200);
  assert.equal((await sara.call('messages?chat=ali:sara')).messages.length, 0);
  live.ws.close(); other.ws.close();
});

test('group: naya member purane messages nahi dekhta, nikala gaya member naye nahi dekhta', async () => {
  const id = `g:${b(16)}`;
  assert.equal((await ali.call('group', { id, ...sealed('ali', 'sara') })).status, 200);
  await ali.call('send', { chat: id, ...sealed('ali', 'sara') });
  assert.equal((await sara.call('group', { id, ...sealed('sara') })).status, 403);
  assert.equal((await omar.call('messages?chat=' + id)).status, 404);
  await ali.call('group', { id, ...sealed('ali', 'sara', 'omar') });
  assert.equal((await omar.call('messages?chat=' + id)).messages.length, 0);
  await sara.call('send', { chat: id, ...sealed('ali', 'sara', 'omar') });
  assert.equal((await omar.call('messages?chat=' + id)).messages.length, 1);
  assert.equal((await chatOf(omar, id)).unread, 1);
  await ali.call('group', { id, ...sealed('ali', 'omar') });
  assert.equal((await sara.call('messages?chat=' + id)).status, 404);
  assert.equal(await chatOf(sara, id), undefined);
  await omar.call('leave', { chat: id });
  assert.equal(await chatOf(omar, id), undefined);
  await ali.call('leave', { chat: id });
  assert.equal(await chatOf(ali, id), undefined);
});

test('file sirf chat ke log khol sakte hain, aur message ke saath delete hoti hai', async () => {
  const bytes = randomBytes(300_000);
  const up = (c, chat, body, origin = base) => fetch(`${base}/api/file?chat=${chat}`, { method: 'POST', body, headers: { cookie: c.cookie, origin } });
  assert.equal((await up(ali, 'ali:sara', bytes, 'https://evil.example')).status, 403);
  assert.equal((await up(omar, 'ali:sara', bytes)).status, 404);
  const { id } = await (await up(ali, 'ali:sara', bytes)).json();
  const down = (c) => fetch(`${base}/api/file?id=${id}`, { headers: { cookie: c.cookie } });
  assert.deepEqual(Buffer.from(await (await down(sara)).arrayBuffer()), bytes);
  assert.equal((await down(omar)).status, 404);
  assert.equal((await fetch(`${base}/api/file?id=${id}`)).status, 401);
  assert.equal((await ali.call('send', { chat: 'ali:omar', file: id, ...sealed('ali', 'omar') })).error, 'no_file');
  const { message } = await ali.call('send', { chat: 'ali:sara', file: id, ...sealed('ali', 'sara') });
  await ali.call('delete', { id: message.id });
  assert.equal((await down(sara)).status, 404);
  assert.equal(existsSync(join(dir, 'files', id)), false);
  const big = await up(ali, 'ali:sara', Buffer.alloc(26 * 1024 * 1024)).catch(() => ({ status: 413 }));
  assert.equal(big.status, 413);
  assert.equal(readdirSync(join(dir, 'files')).length, 0);
});

test('typing sirf us chat ke logon ko jata hai', async () => {
  const [a, sa, o] = [await ali.listen(), await sara.listen(), await omar.listen()];
  o.ws.send(JSON.stringify({ typing: 'text', chat: 'ali:sara' }));
  a.ws.send(JSON.stringify({ typing: 'voice', chat: 'ali:sara' }));
  await until(() => sa.events.some((e) => e.type === 'typing'));
  assert.deepEqual(sa.events.filter((e) => e.type === 'typing'), [{ type: 'typing', chat: 'ali:sara', username: 'ali', kind: 'voice' }]);
  assert.equal([...a.events, ...o.events].some((e) => e.type === 'typing'), false);
  for (const c of [a, sa, o]) c.ws.close();
});

test('pehle version ka data naye version mein mehfooz rehta hai', () => {
  const path = join(dir, 'v1.db');
  const old = new DatabaseSync(path);
  old.exec(`CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE users (username TEXT PRIMARY KEY, name TEXT NOT NULL, is_admin INTEGER NOT NULL, salt TEXT NOT NULL, auth_hash BLOB NOT NULL, public_key TEXT NOT NULL, wrapped_key TEXT NOT NULL);
    CREATE TABLE sessions (hash BLOB PRIMARY KEY, username TEXT NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE invites (hash BLOB PRIMARY KEY, expires INTEGER NOT NULL);
    CREATE TABLE messages (id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL REFERENCES users ON DELETE CASCADE, recipient TEXT NOT NULL REFERENCES users ON DELETE CASCADE, cid TEXT NOT NULL, box TEXT NOT NULL, ts INTEGER NOT NULL, UNIQUE (sender, cid));
    CREATE TABLE reads (reader TEXT NOT NULL REFERENCES users ON DELETE CASCADE, peer TEXT NOT NULL REFERENCES users ON DELETE CASCADE, last_id INTEGER NOT NULL, PRIMARY KEY (reader, peer));
    INSERT INTO users VALUES ('zara','Zara',1,'s',x'00','p','w'), ('bilal','Bilal',0,'s',x'00','p','w');
    INSERT INTO messages VALUES (4,'zara','bilal','c1','b1',111), (9,'bilal','zara','c2','b2',222);
    INSERT INTO reads VALUES ('bilal','zara',4);`);
  old.close();
  for (let i = 0; i < 2; i++) { // dobara kholne par kuch nahi badalta
    const db = openDb(path);
    assert.deepEqual(db.prepare('SELECT id, chat, sender, box, keys FROM msgs').all().map((r) => ({ ...r })), [
      { id: 4, chat: 'bilal:zara', sender: 'zara', box: 'b1', keys: null }, { id: 9, chat: 'bilal:zara', sender: 'bilal', box: 'b2', keys: null }]);
    assert.equal(db.prepare("SELECT read_id FROM chat_members WHERE username = 'bilal'").get().read_id, 4);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 2);
    db.close();
  }
});

test('background connection ko message milta hai lekin online nahi dikhata', async () => {
  const online = async () => (await ali.call('me')).members.find((m) => m.username === 'sara').online;
  const watcher = await ali.listen();
  const bg = await sara.listen('?background=1');
  assert.equal(await online(), false);
  const { message } = await ali.call('send', { chat: 'ali:sara', ...sealed('ali', 'sara') });
  await until(() => bg.events.some((e) => e.message?.id === message.id));
  const fg = await sara.listen();
  assert.equal(await online(), true);
  fg.ws.close();
  await until(() => {
    const sarasEvents = watcher.events.filter((e) => e.username === 'sara').map((e) => e.online);
    return sarasEvents.includes(true) && sarasEvents.at(-1) === false;
  });
  assert.equal(await online(), false);
  assert.equal(bg.ws.readyState, 1);
  bg.ws.close(); watcher.ws.close();
});

test('istemal hota login khud barh jata hai', async () => {
  sara.setCookie = null;
  await sara.call('me');
  assert.equal(sara.setCookie, null);
  app.db.prepare('UPDATE sessions SET expires = expires - ?').run(10 * 86_400_000);
  const before = sara.cookie;
  await sara.call('me');
  assert.match(sara.setCookie, /Max-Age=2592000/);
  assert.equal(sara.cookie, before);
});

test('purane messages safhon mein aate hain', async () => {
  for (let i = 0; i < 55; i++) await ali.call('send', { chat: 'ali:omar', ...sealed('ali', 'omar') });
  const p1 = await omar.call('messages?chat=ali:omar');
  assert.deepEqual([p1.messages.length, p1.more], [50, true]);
  const p2 = await omar.call(`messages?chat=ali:omar&before=${p1.messages[0].id}`);
  assert.deepEqual([p2.messages.length, p2.more], [5, false]);
});

test('messages muddat ke baad delete ho jate hain', async () => {
  app.db.prepare('UPDATE msgs SET ts = ts - ?').run(8 * 86_400_000);
  app.sweep();
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM msgs').get().n, 0);
});

test('logout aur remove se session aur live connection foran khatam', async () => {
  const live = await sara.listen();
  let closed = 0;
  live.ws.on('close', () => closed++);
  const old = sara.cookie;
  await sara.call('logout', {});
  sara.cookie = old;
  assert.equal((await sara.call('me')).status, 401);
  await until(() => closed === 1);

  const live2 = await omar.listen();
  live2.ws.on('close', () => closed++);
  assert.equal((await ali.call('remove', { username: 'omar' })).status, 200);
  await until(() => closed === 2);
  assert.equal((await omar.call('me')).status, 401);
});

test('salt se pata nahi chalta ke member kaun hai, aur password guessing rukti hai', async () => {
  const c = new Client();
  const [x, y] = [await c.call('salt', { username: 'koi_nahi' }), await c.call('salt', { username: 'koi_nahi' })];
  assert.equal(x.salt, y.salt);
  assert.equal(Buffer.from(x.salt, 'base64url').length, 16);
  let last;
  for (let i = 0; i < 11; i++) last = await c.call('login', { username: 'sara', authKey: b(32) });
  assert.equal(last.error, 'too_many');
});
