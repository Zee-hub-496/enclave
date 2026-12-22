// Saari encryption yahan, user ke browser mein hoti hai. Algorithms libsodium ke hain.
const s = window.sodium;
export const ready = s.ready;

const b64 = (bytes) => s.to_base64(bytes, s.base64_variants.URLSAFE_NO_PADDING);
const unb64 = (text) => s.from_base64(text, s.base64_variants.URLSAFE_NO_PADDING);

function concat(...parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export const randomId = () => b64(s.randombytes_buf(16));

// Password se do alag keys: ek login ke liye server ko jati hai,
// doosri secret key ko lock karti hai aur browser se bahar nahi jati.
function derive(password, salt) {
  const master = s.crypto_pwhash(32, password.normalize('NFKC'), unb64(salt),
    3, 64 * 1024 * 1024, s.crypto_pwhash_ALG_ARGON2ID13);
  return {
    authKey: b64(s.crypto_generichash(32, 'baithak-auth-v1', master)),
    wrapKey: s.crypto_generichash(32, 'baithak-wrap-v1', master),
  };
}

export function createAccount(password) {
  const salt = b64(s.randombytes_buf(s.crypto_pwhash_SALTBYTES));
  const { authKey, wrapKey } = derive(password, salt);
  const pair = s.crypto_box_keypair();
  const nonce = s.randombytes_buf(s.crypto_secretbox_NONCEBYTES);
  return {
    secretKey: b64(pair.privateKey),
    upload: {
      salt, authKey,
      publicKey: b64(pair.publicKey),
      wrappedKey: b64(concat(nonce, s.crypto_secretbox_easy(pair.privateKey, nonce, wrapKey))),
    },
  };
}

export const loginKeys = derive;

export function unwrapSecretKey(wrappedKey, wrapKey) {
  const raw = unb64(wrappedKey);
  const n = s.crypto_secretbox_NONCEBYTES;
  return b64(s.crypto_secretbox_open_easy(raw.subarray(n), raw.subarray(0, n), wrapKey));
}

export const publicKeyOf = (secretKey) => b64(s.crypto_scalarmult_base(unb64(secretKey)));

export const sharedKey = (theirPublic, mySecret) => s.crypto_box_beforenm(unb64(theirPublic), unb64(mySecret));

// from/to/cid message ke andar bhi lock hote hain, taake server
// kisi message ko kisi aur ke naam se ya kisi aur jagah na dikha sake.
export function encrypt(shared, { from, to, cid, text }) {
  const plain = s.pad(s.from_string(JSON.stringify({ v: 1, from, to, cid, text })), 256);
  const nonce = s.randombytes_buf(s.crypto_box_NONCEBYTES);
  return b64(concat(nonce, s.crypto_box_easy_afternm(plain, nonce, shared)));
}

export function decrypt(shared, message) {
  try {
    const raw = unb64(message.box);
    const n = s.crypto_box_NONCEBYTES;
    const plain = s.crypto_box_open_easy_afternm(raw.subarray(n), raw.subarray(0, n), shared);
    const p = JSON.parse(s.to_string(s.unpad(plain, 256)));
    const genuine = p.v === 1 && p.from === message.from && p.to === message.to && p.cid === message.cid;
    return genuine && typeof p.text === 'string' ? p.text : null;
  } catch {
    return null;
  }
}

// Dono doston ke phone par yeh number aik jaisa hona chahiye.
export function safetyNumber(a, b) {
  const [x, y] = [a, b].sort((p, q) => (p.username < q.username ? -1 : 1));
  const hash = s.crypto_generichash(60, JSON.stringify([x.username, x.publicKey, y.username, y.publicKey]), null);
  const groups = [];
  for (let i = 0; i < 60; i += 5) {
    const n = hash.subarray(i, i + 5).reduce((acc, byte) => acc * 256 + byte, 0);
    groups.push(String(n % 100000).padStart(5, '0'));
  }
  return groups;
}
