# Enclave

Private messaging for a small circle, on your own server. Messages, photos and voice notes are encrypted on the sender's device and can only be opened by the people in the chat. The server stores encrypted data only.

**Included:** direct and group chats between any members, photos, videos, files (up to 25 MB), voice notes, replies, emoji reactions, edit, forward, delete for everyone, typing indicators, sent / delivered / seen ticks, online and last seen, profile photos, mute, invite-only accounts, automatic message deletion, and an Android app with notifications.

**Not included:** voice and video calls, status posts, searching inside messages, notifications on iPhone.

## Install or update on a home server

Requires Docker, and Tailscale Funnel for access from outside. In this folder:

```bash
sudo bash update.sh
```

```bash
sudo tailscale funnel --bg 3000
```

The script backs up existing data, then starts the new version. Accounts and messages are kept. Once data from version 1 has been converted, version 1 can no longer read it, so keep the backup.

On a first install, get the invite code for the admin account with:

```bash
sudo docker logs baithak
```

The Docker container and volume are still called `baithak`, the app's first name, so that existing data stays attached.

## Install on a VPS with a domain

Point the domain's A record at the server and open ports 80 and 443. Create a `.env` file:

```
DOMAIN=chat.example.com
MESSAGE_DAYS=7
```

```bash
docker compose up -d --build
```

HTTPS is set up automatically. **Always use HTTPS with other people.** Over plain HTTP the app's code can be altered on the way, which defeats the encryption.

## Run on your own computer

Install [Node.js](https://nodejs.org) 22.13 or later, then:

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000 and use the invite code shown in the terminal. The first account is the admin.

## Android app

The server offers `public/enclave.apk` at `/enclave.apk`, and the login page links to it on Android phones.

- The app's code is inside the APK and is not loaded from the server.
- Notifications come straight from your server, not through Google. This needs a small permanent notification. Message notifications show the person or group name, never the text.
- To build a new APK: set the server address in `android/gradle.properties`, raise `versionCode` in `android/app/build.gradle.kts`, run `npm install` in the parent folder, then make a release build of `android` in Android Studio.
- **Never share or lose** the files in `android/signing/`. Only an APK signed with them can update an installed app.

## Good to know

- **Passwords cannot be reset.** The password unlocks the encryption key. If someone forgets it, the admin can remove the account and send a new invite, but old messages are lost.
- **Verify your contacts.** Tap the name at the top of a chat and compare the security number in person or on a call.
- **Log out** on computers that are not yours. The key stays in the browser while you are logged in.
- Only the admin can invite people. Every member can see and message every other member.

## What is and is not protected

| Data | Protection |
|---|---|
| Messages, photos, videos, voice notes, files, reactions | The server cannot open them (X25519 + XSalsa20-Poly1305, libsodium) |
| Group names and photos, profile photos, status text | The server cannot open them |
| Passwords | Never sent to the server; keys are derived with Argon2id |
| Who messaged whom, when, and when it was seen | **Visible to the server** until deleted |
| Names, usernames, group membership, last seen, file sizes | **Visible to the server** |
| IP addresses | Not saved by the app; network and hosting providers may have them |

Known limits:

- Someone removed from a group cannot read new messages, but may keep what they already saw.
- Anyone holding an unlocked phone or a logged-in browser can read the chats there.
- **In a browser**, the app's code comes from the server (not so in the Android app). Someone who takes over the server could change that code to capture **future** messages.
- There is no forward secrecy: if a key is stolen, old messages still on the server can be opened with it. Signal is stronger here.
- Database backups may contain (encrypted) messages that were deleted later.
- This code has not been audited by an outside security expert. Where someone's life or freedom is at risk, use Signal.

## Settings

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Server port | 3000 |
| `MESSAGE_DAYS` | Days before messages and files are deleted. `0` = never | 7 |
| `DB_PATH` | Database file | `data/baithak.db` |
| `FILES_PATH` | Folder for encrypted photos and files | `files/` next to the database |
| `MAX_STORAGE_MB` | Total space for files | 5000 |
| `TRUST_PROXY` | Set to `1` only behind Tailscale Funnel, Caddy or nginx | off |

Tests: `npm test`
