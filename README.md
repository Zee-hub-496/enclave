# Baithak

Doston ke liye private chat. Messages, photos aur voice notes aap ke phone ya browser mein lock (encrypt) hote hain aur sirf dost ke paas khulte hain. Server par sirf lock shuda data hota hai.

**Is version mein:** group chat, photos, videos, files (25 MB tak), voice notes, reply, emoji reactions, edit, forward, sab ke liye delete, typing…, ✓ bhej diya / ✓✓ pohanch gaya / rangeen ✓✓ dekh liya, online aur last seen, profile photo, mute, invite link se account, purane messages ka auto-delete. Phone aur computer dono par, Android app (APK) notifications ke saath.

**Abhi nahi hai:** voice/video call, status, messages ke andar search, iPhone par notifications.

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

### Ya ghar ke server par, Tailscale Funnel ke saath

Domain, port forwarding ya public IP ki zaroorat nahi:

```bash
sudo docker build -t baithak .
```

```bash
sudo docker run -d --name baithak --restart unless-stopped -p 127.0.0.1:3000:3000 -e TRUST_PROXY=1 -v baithak:/data baithak
```

```bash
sudo tailscale funnel --bg 3000
```

### Naya version lagana

Nayi zip khol kar us folder mein:

```bash
sudo bash update.sh
```

Yeh pehle data ka backup leta hai, phir naya version chalata hai. Accounts aur messages rehte hain. Pehle version ka data naye version mein badalne ke baad purana version us par nahi chalta, is liye backup sambhal kar rakhein.

## Android app

`public/baithak.apk` server khud `/baithak.apk` par deta hai, aur Android phone par login page par download ka link aata hai.

- App ka code APK ke andar hai, server se nahi aata.
- Notifications Google ke zariye nahi, seedha aap ke server se aati hain. Is ke liye ek chhoti si mustaqil notification rehti hai. Notification mein sirf dost ya group ka naam hota hai, message ka text nahi.
- Naya APK banana: `android/gradle.properties` mein server ka address, `android/app/build.gradle.kts` mein `versionCode` barhayein, upar wale folder mein `npm install`, phir Android Studio mein `android` folder khol kar release build karein.
- `android/signing/` ki files **kisi ko na dein aur kho na dein**: inhi se bana APK purani app ko update kar sakta hai.

## 3. Yaad rakhein

- **Password reset nahi hai.** Password hi aap ki key kholta hai. Bhool gaye to admin account hata kar naya invite de, purane messages wapas nahi aayenge. Admin apna password khaas taur par sambhal kar rakhe.
- **Verify karein.** Chat mein upar dost ke naam par dabayein aur "Security number" aamne samne ya call par milayein.
- Kisi aur ke computer par istemal ke baad **Logout** karein. Login ke dauran key us browser mein save rehti hai.

## 4. Security: kya mehfooz hai, kya nahi

| Cheez | Haalat |
|---|---|
| Message, photo, video, voice note, file, reaction | Server nahi khol sakta (X25519 + XSalsa20-Poly1305, libsodium) |
| Group ka naam aur photo, profile photo, About | Server nahi khol sakta |
| Password | Server tak nahi jata; is se Argon2id ke zariye keys banti hain |
| Kis ne kis ko, kab message bheja, kab dekha | **Server par hota hai**, auto-delete tak |
| Naam, username, kaun kis group mein hai, last seen, file ka size | **Server par hota hai** |
| IP address | App disk par save nahi karti; hosting company ke paas ho sakta hai |

Yeh hadein bhi hain:

- Group se nikala gaya dost naye messages nahi dekh sakta, lekin jo pehle dekh chuka woh us ke paas reh sakta hai.
- Khula hua phone ya login shuda browser jis ke haath mein ho, woh chats parh sakta hai. Dost screenshot bhi le sakta hai.
- **Browser mein** app ka code server se aata hai (Android app mein nahi). Server kisi ghalat haath mein chala jaye to woh code badal kar **aage ke** messages churane ki koshish kar sakta hai.
- Forward secrecy nahi hai: kisi ki key chori ho jaye to us ke server par maujood purane messages bhi khul sakte hain. Signal mein yeh behtar hai.
- Database ke backup banayein to un mein delete shuda (encrypted) messages reh sakte hain.
- Is code ka kisi bahar ke security expert ne audit nahi kiya. Jahan jaan ya azadi ka khatra ho wahan Signal istemal karein.

## Settings

| Variable | Matlab | Default |
|---|---|---|
| `PORT` | Server ka port | 3000 |
| `MESSAGE_DAYS` | Kitne din baad messages aur files delete hon. `0` = kabhi nahi | 7 |
| `DB_PATH` | Database file | `data/baithak.db` |
| `FILES_PATH` | Lock shuda photos aur files ka folder | database ke saath `files/` |
| `MAX_STORAGE_MB` | Saari files mila kar kitni jagah le sakti hain | 5000 |
| `TRUST_PROXY` | `1` sirf tab jab aage Caddy/nginx ho | band |

Tests: `npm test`
