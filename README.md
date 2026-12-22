# Baithak

Doston ke liye private chat. Messages aap ke browser mein lock (encrypt) hote hain aur sirf dost ke browser mein khulte hain. Server par sirf lock shuda data hota hai.

**Is version mein:** invite link se account, one-to-one chat, online status, "Dekh liya", message delete, purane messages ka auto-delete, phone aur computer dono par.

**Abhi nahi hai:** group chat, photos, notifications (jab app band ho), calls.

## 1. Apne computer par chalayein

[Node.js](https://nodejs.org) 22.13 ya us se naya install karein. Phir is folder mein terminal khol kar:

```bash
npm install
```

```bash
npm start
```

Terminal mein ek **invite code** nazar aayega. Browser mein http://localhost:3000 kholein, "Naya account banayein" dabayein aur code daalein. Pehla account admin hota hai.

Akele test karna ho to "Dost bulayein" se link banayein aur usay private/incognito window mein kholein.

## 2. Doston ke liye online lagayein

Chahiye: ek chhota Linux server (VPS) jis par Docker ho, aur ek domain jis ka A record server ke IP par ho. Port 80 aur 443 khule hon.

Folder server par copy karein, us mein `.env` file banayein:

```
DOMAIN=chat.aapkadomain.com
MESSAGE_DAYS=7
```

```bash
docker compose up -d --build
```

Pehla invite code yahan milega:

```bash
docker compose logs app
```

HTTPS certificate khud lag jata hai. **Doston ke saath hamesha HTTPS par hi istemal karein.** HTTP par raaste mein koi app ka code badal sakta hai, aur phir encryption ka faida nahi rehta.

Phone par: site kholein, browser menu se "Add to Home Screen" dabayein.

## 3. Yaad rakhein

- **Password reset nahi hai.** Password hi aap ki key kholta hai. Bhool gaye to admin account hata kar naya invite de, purane messages wapas nahi aayenge. Admin apna password khaas taur par sambhal kar rakhe.
- **Verify karein.** Har dost ke saath chat mein "Verify" dabayein aur number aamne samne ya call par milayein.
- Kisi aur ke computer par istemal ke baad **Logout** karein. Login ke dauran key us browser mein save rehti hai.

## 4. Security: kya mehfooz hai, kya nahi

| Cheez | Haalat |
|---|---|
| Message ka text | Server nahi parh sakta (X25519 + XSalsa20-Poly1305, libsodium) |
| Password | Server tak nahi jata; is se Argon2id ke zariye keys banti hain |
| Kis ne kis ko, kab message bheja, kab dekha | **Server par hota hai**, auto-delete tak |
| Naam, username, member list | Server par hoti hai |
| IP address | App disk par save nahi karti; hosting company ke paas ho sakta hai |

Yeh hadein bhi hain:

- Khula hua phone ya login shuda browser jis ke haath mein ho, woh chats parh sakta hai. Dost screenshot bhi le sakta hai.
- App ka code server se aata hai. Server kisi ghalat haath mein chala jaye to woh code badal kar **aage ke** messages churane ki koshish kar sakta hai.
- Forward secrecy nahi hai: kisi ki key chori ho jaye to us ke server par maujood purane messages bhi khul sakte hain. Signal mein yeh behtar hai.
- Database ke backup banayein to un mein delete shuda (encrypted) messages reh sakte hain.
- Is code ka kisi bahar ke security expert ne audit nahi kiya. Jahan jaan ya azadi ka khatra ho wahan Signal istemal karein.

## Settings

| Variable | Matlab | Default |
|---|---|---|
| `PORT` | Server ka port | 3000 |
| `MESSAGE_DAYS` | Kitne din baad messages delete hon | 7 |
| `DB_PATH` | Database file | `data/baithak.db` |
| `TRUST_PROXY` | `1` sirf tab jab aage Caddy/nginx ho | band |

Tests: `npm test`
