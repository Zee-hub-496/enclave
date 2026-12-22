import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { WebSocket } from 'ws';
import { createApp } from '../server.js';

const b = (n) => randomBytes(n).toString('base64url');
let app, base;

before(async () => {
  app = createApp({ dbPath: ':memory:', ttlDays: 7, log: () => {} });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => app.close());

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
  listen() {
    const ws = new WebSocket(`${base.replace('http', 'ws')}/ws`, { headers: { cookie: this.cookie ?? '', origin: base } });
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
  assert.equal((await new Client().call('messages?with=ali')).status, 401);
  assert.equal((await ali.call('invite', {}, { origin: 'https://evil.example' })).error, 'bad_origin');
  await assert.rejects(new Client().listen());
});

test('message foran pohanchta hai, retry se double nahi hota, teesra nahi dekh sakta', async () => {
  const live = await sara.listen();
  const other = await omar.listen();
  const body = { to: 'sara', cid: b(16), box: b(300) };
  const first = await ali.call('send', body);
  const again = await ali.call('send', body);
  assert.equal(first.message.id, again.message.id);
  await until(() => live.events.some((e) => e.type === 'message'));
  assert.equal(live.events.filter((e) => e.type === 'message').length, 1);
  assert.equal(other.events.filter((e) => e.type === 'message').length, 0);
  assert.equal((await sara.call('messages?with=ali')).messages[0].box, body.box);
  assert.equal((await omar.call('messages?with=ali')).messages.length, 0);
  assert.equal((await omar.call('messages?with=sara')).messages.length, 0);

  const unread = async () => (await sara.call('me')).members.find((m) => m.username === 'ali').unread;
  assert.equal(await unread(), 1);
  await sara.call('read', { peer: 'ali', id: first.message.id });
  assert.equal(await unread(), 0);

  assert.equal((await sara.call('delete', { id: first.message.id })).status, 404);
  assert.equal((await ali.call('delete', { id: first.message.id })).status, 200);
  assert.equal((await sara.call('messages?with=ali')).messages.length, 0);
  live.ws.close(); other.ws.close();
});

test('purane messages safhon mein aate hain', async () => {
  for (let i = 0; i < 55; i++) await ali.call('send', { to: 'omar', cid: b(16), box: b(60) });
  const p1 = await omar.call('messages?with=ali');
  assert.deepEqual([p1.messages.length, p1.more], [50, true]);
  const p2 = await omar.call(`messages?with=ali&before=${p1.messages[0].id}`);
  assert.deepEqual([p2.messages.length, p2.more], [5, false]);
});

test('messages muddat ke baad delete ho jate hain', async () => {
  app.db.prepare('UPDATE messages SET ts = ts - ?').run(8 * 86_400_000);
  app.sweep();
  assert.equal(app.db.prepare('SELECT COUNT(*) n FROM messages').get().n, 0);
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
