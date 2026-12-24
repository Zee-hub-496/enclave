// Database ka dhancha, aur pehle version ke data ko naye mein lana.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const directId = (a, b) => [a, b].sort().join(':');

const BASE = `
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS users (
    username TEXT PRIMARY KEY, name TEXT NOT NULL, is_admin INTEGER NOT NULL,
    salt TEXT NOT NULL, auth_hash BLOB NOT NULL,
    public_key TEXT NOT NULL, wrapped_key TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS sessions (
    hash BLOB PRIMARY KEY, username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS invites (hash BLOB PRIMARY KEY, expires INTEGER NOT NULL);
`;

// box = lock shuda cheez, keys = {username: us ke liye lock shuda chaabi}
const V2 = `
  ALTER TABLE users ADD COLUMN last_seen INTEGER;
  ALTER TABLE users ADD COLUMN profile TEXT;
  CREATE TABLE chats (
    id TEXT PRIMARY KEY, kind TEXT NOT NULL,
    owner TEXT REFERENCES users ON DELETE SET NULL, info TEXT);
  CREATE TABLE chat_members (
    chat TEXT NOT NULL REFERENCES chats ON DELETE CASCADE,
    username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    since INTEGER NOT NULL DEFAULT 0, read_id INTEGER NOT NULL DEFAULT 0, delivered_id INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (chat, username));
  CREATE INDEX chat_members_user ON chat_members (username);
  CREATE TABLE msgs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat TEXT NOT NULL REFERENCES chats ON DELETE CASCADE,
    sender TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT, file TEXT, ts INTEGER NOT NULL,
    edited INTEGER, UNIQUE (sender, cid));
  CREATE INDEX msgs_chat ON msgs (chat, id);
  CREATE INDEX msgs_ts ON msgs (ts);
  CREATE TABLE reactions (
    message INTEGER NOT NULL REFERENCES msgs ON DELETE CASCADE,
    username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT NOT NULL,
    PRIMARY KEY (message, username));
  CREATE TABLE files (
    id TEXT PRIMARY KEY, chat TEXT NOT NULL, owner TEXT NOT NULL, size INTEGER NOT NULL, ts INTEGER NOT NULL);
`;

// links: do logon ka taalluq. a < b, aur by woh jis ne request bheji ya block kiya.
const V3 = `
  CREATE TABLE links (
    a TEXT NOT NULL REFERENCES users ON DELETE CASCADE, b TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    state TEXT NOT NULL, by TEXT NOT NULL, ts INTEGER NOT NULL, PRIMARY KEY (a, b), CHECK (a < b));
  CREATE INDEX links_b ON links (b);
  ALTER TABLE invites ADD COLUMN inviter TEXT REFERENCES users ON DELETE CASCADE;
  CREATE TABLE reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT, reporter TEXT NOT NULL,
    username TEXT NOT NULL REFERENCES users ON DELETE CASCADE, reason TEXT NOT NULL, ts INTEGER NOT NULL);
  CREATE TABLE push_subs (
    endpoint TEXT PRIMARY KEY, session BLOB NOT NULL REFERENCES sessions ON DELETE CASCADE,
    username TEXT NOT NULL REFERENCES users ON DELETE CASCADE, site TEXT NOT NULL, muted TEXT NOT NULL);
  CREATE INDEX push_subs_user ON push_subs (username);
  CREATE INDEX files_owner ON files (owner);
  -- Ab tak sab members aik doosre ko dekhte thay: un ka taalluq qaim rahe.
  INSERT INTO links SELECT x.username, y.username, 'friends', x.username, 0 FROM users x JOIN users y ON x.username < y.username;
`;

// pins: chat mein upar tika hua message. Message mitne par pin bhi khud mit jata hai.
const V4 = `
  CREATE TABLE pins (
    message INTEGER PRIMARY KEY REFERENCES msgs ON DELETE CASCADE,
    chat TEXT NOT NULL REFERENCES chats ON DELETE CASCADE,
    by TEXT NOT NULL, ts INTEGER NOT NULL);
  CREATE INDEX pins_chat ON pins (chat, ts);
`;

// hidden: jo messages kisi ne sirf apne liye mitaye. Baqi logon ke paas rehte hain.
const V5 = `
  CREATE TABLE hidden (
    username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    message INTEGER NOT NULL REFERENCES msgs ON DELETE CASCADE,
    PRIMARY KEY (username, message));
  CREATE INDEX hidden_message ON hidden (message);
`;

// Raaz ki settings, poll ke vote, ghaib hone wale messages aur group admins. Poll ke vote (reaction ki tarah lock shuda: server ko pata nahi kis ko vote diya).
const V6 = `
  ALTER TABLE users ADD COLUMN hide_presence INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE users ADD COLUMN no_receipts INTEGER NOT NULL DEFAULT 0;
  CREATE TABLE votes (
    message INTEGER NOT NULL REFERENCES msgs ON DELETE CASCADE,
    username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT NOT NULL,
    PRIMARY KEY (message, username));
  -- Ghaib hone wale messages: chat ka timer (seconds), aur har message ki apni muddat jo bhejte waqt lagti hai.
  ALTER TABLE chats ADD COLUMN ttl INTEGER;
  ALTER TABLE msgs ADD COLUMN expires INTEGER;
  CREATE INDEX msgs_expires ON msgs (expires) WHERE expires IS NOT NULL;
  -- Group ke admins (JSON list). Malik hamesha admin hai, is list mein nahi.
  ALTER TABLE chats ADD COLUMN admins TEXT;
  -- Baad mein jane wale messages: bhejne wale ke device par lock ho chuke, server waqt aane tak rakhta hai.
  CREATE TABLE scheduled (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    chat TEXT NOT NULL REFERENCES chats ON DELETE CASCADE,
    sender TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
    cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT NOT NULL, due INTEGER NOT NULL,
    UNIQUE (sender, cid));
  CREATE INDEX scheduled_due ON scheduled (due);
`;

// Version 6 ki kuch pehli shaklein (jo kisi ne beech mein chalayin) mein sab kuch nahi tha.
// Yeh qadam sirf woh daalta hai jo maujood nahi, is liye version 6 ya 7 ki kisi bhi shakal par chal sakta hai.
function fillGaps(db) {
  const has = (table, column) => db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  const add = (table, column, type) => { if (!has(table, column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`); };
  add('users', 'hide_presence', 'INTEGER NOT NULL DEFAULT 0');
  add('users', 'no_receipts', 'INTEGER NOT NULL DEFAULT 0');
  add('chats', 'ttl', 'INTEGER');
  add('chats', 'admins', 'TEXT');
  add('msgs', 'expires', 'INTEGER');
  // Version 8. once: photo jo har shakhs sirf ek dafa khol sakta hai, aur opened: kis ne khol li. closes: poll band hone ka waqt.
  add('msgs', 'once', 'INTEGER NOT NULL DEFAULT 0');
  add('msgs', 'closes', 'INTEGER');
  // Version 9. sender bhi index mein hai: na parhe hue ginne aur group ke log dhoondne ke liye poore messages disk se nahi parhne parte.
  db.exec(`
    CREATE TABLE IF NOT EXISTS votes (
      message INTEGER NOT NULL REFERENCES msgs ON DELETE CASCADE,
      username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT NOT NULL,
      PRIMARY KEY (message, username));
    CREATE INDEX IF NOT EXISTS msgs_expires ON msgs (expires) WHERE expires IS NOT NULL;
    CREATE TABLE IF NOT EXISTS scheduled (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      chat TEXT NOT NULL REFERENCES chats ON DELETE CASCADE,
      sender TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT NOT NULL, due INTEGER NOT NULL,
      UNIQUE (sender, cid));
    CREATE INDEX IF NOT EXISTS scheduled_due ON scheduled (due);
    CREATE INDEX IF NOT EXISTS msgs_chat_sender ON msgs (chat, id, sender);
    DROP INDEX IF EXISTS msgs_chat;
    CREATE INDEX IF NOT EXISTS msgs_once ON msgs (file) WHERE once = 1;
    CREATE TABLE IF NOT EXISTS opened (
      message INTEGER NOT NULL REFERENCES msgs ON DELETE CASCADE,
      username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      PRIMARY KEY (message, username));
  `);
  // Version 10. Typing chhupana; sirf admin bolen (announce) aur dheema group (slow, seconds);
  // purani likhai (edits, lock shuda); group ka link aur us se aayi darkhwastein.
  add('users', 'no_typing', 'INTEGER NOT NULL DEFAULT 0');
  add('chats', 'announce', 'INTEGER NOT NULL DEFAULT 0');
  add('chats', 'slow', 'INTEGER NOT NULL DEFAULT 0');
  db.exec(`
    CREATE TABLE IF NOT EXISTS edits (
      message INTEGER NOT NULL REFERENCES msgs ON DELETE CASCADE,
      box TEXT NOT NULL, keys TEXT NOT NULL, ts INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS edits_message ON edits (message, ts);
    CREATE TABLE IF NOT EXISTS group_links (
      hash BLOB PRIMARY KEY, chat TEXT NOT NULL UNIQUE REFERENCES chats ON DELETE CASCADE, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS group_requests (
      chat TEXT NOT NULL REFERENCES chats ON DELETE CASCADE,
      username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      ts INTEGER NOT NULL, PRIMARY KEY (chat, username));
    CREATE INDEX IF NOT EXISTS group_requests_user ON group_requests (username);
  `);
  // Version 11. Khamosh message ki notification na server ke ishare se banti hai, na us ginti se jo app band hone par li jati hai.
  add('msgs', 'silent', 'INTEGER NOT NULL DEFAULT 0');
  add('scheduled', 'silent', 'INTEGER NOT NULL DEFAULT 0');
  // Version 12. Stories: 24 ghante, sirf un contacts ke liye jin ki chaabi keys mein hai. story_views: kis ne dekhi.
  db.exec(`
    CREATE TABLE IF NOT EXISTS stories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      cid TEXT NOT NULL, box TEXT NOT NULL, keys TEXT NOT NULL, file TEXT, ts INTEGER NOT NULL, expires INTEGER NOT NULL,
      UNIQUE (owner, cid));
    CREATE INDEX IF NOT EXISTS stories_expires ON stories (expires);
    CREATE INDEX IF NOT EXISTS stories_file ON stories (file) WHERE file IS NOT NULL;
    CREATE TABLE IF NOT EXISTS story_views (
      story INTEGER NOT NULL REFERENCES stories ON DELETE CASCADE,
      username TEXT NOT NULL REFERENCES users ON DELETE CASCADE,
      ts INTEGER NOT NULL, PRIMARY KEY (story, username));
  `);
  // Version 13. Sab ke liye mitaya hua message: jagah rehti hai ("This message was deleted"), mawad nahi.
  add('msgs', 'gone', 'INTEGER NOT NULL DEFAULT 0');
}

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  // WAL: backup aur likhna aik sath chal sakte hain. FULL: bijli jane par bhi bheja hua message mehfooz rehta hai.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL; PRAGMA foreign_keys = ON; PRAGMA secure_delete = ON;');
  const { user_version: version } = db.prepare('PRAGMA user_version').get();
  if (version >= 13) return db;

  db.exec('BEGIN');
  try {
    if (version < 2) {
      db.exec(BASE + V2);
      if (db.prepare("SELECT 1 FROM sqlite_master WHERE name = 'messages'").get()) fromV1(db);
    }
    if (version < 3) db.exec(V3);
    if (version < 4) db.exec(V4);
    if (version < 5) db.exec(V5);
    if (version < 6) db.exec(V6);
    fillGaps(db);
    db.exec('PRAGMA user_version = 13; COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
  return db;
}

/**
 * Kaunsi chat ya shakhs kab badla, taake wapas aane wale ko sirf nayi cheezein bhejni paren.
 * Database khud (triggers) likhta hai: code ki koi bhi tabdeeli, ya kisi ke mitne se khud mitne wali cheez, is se chhoot nahi sakti.
 * Sirf memory mein (TEMP): disk par kuch nahi barhta. Server dobara chale to ginti nayi, aur sab ko ek dafa poori list milti hai.
 */
export function watchChanges(db) {
  db.exec(`
    PRAGMA temp_store = MEMORY;
    CREATE TEMP TABLE clock (n INTEGER NOT NULL);
    INSERT INTO clock VALUES (0);
    CREATE TEMP TABLE changed (key TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;`);
  let id = 0;
  // DELETE phir INSERT, "OR REPLACE" nahi: bahar wala hukm OR IGNORE ho to SQLite andar bhi wohi lagata hai aur nayi ginti reh jati.
  const on = (events, table, rows, when = '') => {
    for (const event of events) {
      db.exec(`CREATE TEMP TRIGGER changed_${++id} AFTER ${event} ON main.${table} ${when} BEGIN
        UPDATE clock SET n = n + 1;
        ${rows(event.startsWith('DELETE') ? 'OLD' : 'NEW').map((keys) => `
          DELETE FROM changed WHERE key IN (${keys});
          INSERT INTO changed SELECT k.key, clock.n FROM (${keys}) k, clock;`).join('')}
      END`);
    }
  };
  const all = ['INSERT', 'UPDATE', 'DELETE'];
  const chat = (value) => `SELECT 'chat ' || ${value} AS key`;
  const user = (value) => `SELECT 'user ' || ${value} AS key`;
  on(all, 'chats', (r) => [chat(`${r}.id`)]);
  on(all, 'chat_members', (r) => [chat(`${r}.chat`)]);
  on(all, 'msgs', (r) => [chat(`${r}.chat`)]);
  on(all, 'pins', (r) => [chat(`${r}.chat`)]);
  // Message mitne se yeh khud mit-te hain; tab message ki apni khabar kaafi hai.
  for (const table of ['reactions', 'votes', 'opened', 'hidden']) on(all, table, (r) => [`SELECT 'chat ' || chat AS key FROM msgs WHERE id = ${r}.message`]);
  on(['INSERT', 'UPDATE OF name, public_key, profile'], 'users', (r) => [user(`${r}.username`)]);
  // "Parh liya" chhupana us ki har chat mein doosron ko dikhne wali list badalta hai.
  on(['UPDATE OF no_receipts'], 'users', (r) => [`SELECT 'chat ' || chat AS key FROM chat_members WHERE username = ${r}.username`]);
  // Link se aane wala: group chalane walon ko us ka naam aur key bhi chahiye.
  on(all, 'group_requests', (r) => [chat(`${r}.chat`), user(`${r}.username`)]);
  on(all, 'links', (r) => [user(`${r}.a`), user(`${r}.b`)]);
}

// Purane messages waise hi rehte hain; keys khali hone se app unhein purane tareeqe se kholti hai.
function fromV1(db) {
  const addChat = db.prepare("INSERT OR IGNORE INTO chats (id, kind) VALUES (?, 'direct')");
  const addMember = db.prepare('INSERT OR IGNORE INTO chat_members (chat, username) VALUES (?, ?)');
  const addMessage = db.prepare('INSERT INTO msgs (id, chat, sender, cid, box, ts) VALUES (?, ?, ?, ?, ?, ?)');
  for (const m of db.prepare('SELECT * FROM messages ORDER BY id').all()) {
    const chat = directId(m.sender, m.recipient);
    addChat.run(chat);
    addMember.run(chat, m.sender);
    addMember.run(chat, m.recipient);
    addMessage.run(m.id, chat, m.sender, m.cid, m.box, m.ts);
  }
  const setRead = db.prepare('UPDATE chat_members SET read_id = ?1, delivered_id = ?1 WHERE chat = ?2 AND username = ?3');
  for (const r of db.prepare('SELECT * FROM reads').all()) setRead.run(r.last_id, directId(r.reader, r.peer), r.reader);
  db.exec('DROP TABLE reads; DROP TABLE messages;');
}
