# Enclave

Private messaging on your own server, open to anyone you want to let in. Messages, photos and voice notes are encrypted on the sender's device and can only be opened by the people in the chat. The server stores encrypted data only.

**Included:** contacts by username or invite link, contact requests, block and report, direct and group chats, photos, videos, files (up to 25 MB), voice notes, replies, mentions (`@name` or `@everyone`) in groups, emoji reactions, edit, forward, delete for everyone, typing indicators, sent / delivered / seen ticks, online and last seen, profile photos, mute, automatic message deletion, account deletion, an admin page, an Android app, and an installable web app for iPhone, iPad, Windows, Mac and Linux with notifications.

**Not included:** voice and video calls, status posts, finding people by phone number, password reset.

## Install or update on a home server

Requires Docker, and Tailscale Funnel for access from outside. In this folder:

```bash
sudo bash update.sh
```

```bash
sudo tailscale funnel --bg 3000
```

The script copies existing data to `enclave-backups` next to this folder, then starts the new version. Accounts and messages are kept. Once data from version 1 has been converted, version 1 can no longer read it, so keep the backup.

Enclave does not open for someone? This looks for the reason (the app, this computer, the home internet, the public link) and says what to do. It changes nothing:

```bash
sudo bash check.sh
```

On a first install, get the invite code for the admin account with:

```bash
sudo docker logs baithak
```

The Docker container and volume are still called `baithak`, the app's first name, so that existing data stays attached.

## Backups

The server makes a full backup when it first starts and then every day, and keeps the newest three. They are in `enclave-backups`, next to this folder. Photos and files that have not changed are not stored twice. `update.sh` also keeps a copy from before each of the last three updates.

See the backups:

```bash
sudo bash restore.sh
```

Bring one back (how things were just before is saved first):

```bash
sudo bash restore.sh 2026-01-31_0310
```

- **The backups are on the same disk as the app.** If that disk fails, both are gone. Copy the folder to another computer now and then.
- A message that was deleted stays in the backups, still encrypted, for up to three more days, and longer in the copies made by `update.sh`. To keep fewer days: `sudo BACKUP_DAYS=1 bash update.sh`. `0` turns daily backups off.
- A backup is skipped if it would leave less than 300 MB free. The reason is in `sudo docker logs baithak`.
- Keep the folder private. It holds everything the server can see.

With Docker Compose the daily backups are in the `backups` volume, and `restore.sh` does not apply.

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

## Who sees whom

- Anyone can create an account. To allow invited people only, open **Settings > Admin** and turn off "Anyone can create an account".
- Each person sees only their own contacts. There is no public member list: finding someone needs their exact username.
- Two people become contacts when one accepts the other's request, or when one opens the other's invite link. Only contacts can message each other or be added to a group. People in the same group see each other's names.
- Blocking or removing a contact closes the chat for both. A person who is blocked is not told.
- Reports reach the admin with the text the reporter wrote. The admin cannot read messages, but can delete an account.

## The code

| Part | Built with |
|---|---|
| `web/` | The app people see: React, TypeScript, Zustand for state, Vite |
| `public/` | What `web/` turns into. The server and the Android app both use these files. Do not edit them by hand |
| `server.js`, `db.js`, `push.js`, `backup.js` | Node.js, WebSocket (`ws`) and SQLite |
| `android/` | Kotlin. Shows `public/` from inside the APK and handles notifications |

Installing or updating needs nothing extra: `public/` is already built. To change the app itself, go to `web/` and run:

```bash
npm install
```

```bash
npm run dev
```

This opens a development version that talks to a server on port 3000. When it is right, `npm run build` checks types, runs the tests and rebuilds `public/`.

## iPhone, iPad and computers

- **iPhone and iPad (iOS 16.4 or later):** open the link in Safari, tap Share, then Add to Home Screen. Open Enclave from there, log in, and turn on notifications in Settings.
- **Windows, Mac, Linux:** open the link in Chrome or Edge and choose Install, or simply use it in the browser.

Notifications here pass through Apple, Google, Mozilla or Microsoft, because browsers allow no other way. The server sends them an empty signal: no name, no text. They can still see that your server woke that device, and when. The Android app does not use this.

## Android app

The server offers `public/enclave.apk` at `/enclave.apk`, and the login page links to it on Android phones.

This repository does not include an APK or a signing key, because an APK only works with the one server address built into it. Build your own as described below. Without one, the login page simply does not show the link.

- The app's code is inside the APK and is not loaded from the server.
- Notifications come straight from your server, not through Google. This needs a small permanent notification. Message notifications show the person or group name, never the text. The server is not told who was mentioned, so a notification that arrives while the app is closed says only that there is a new message.
- To build a new APK: set the server address in `android/gradle.properties`, raise `versionCode` in `android/app/build.gradle.kts`, run `npm install` in the parent folder and `npm run build` in `web`, then make a release build of `android` in Android Studio.
- **Never share or lose** the files in `android/signing/`, and never add them to this repository. Only an APK signed with them can update an installed app.

## Good to know

- **Passwords cannot be reset.** The password unlocks the encryption key. If someone forgets it, the admin can remove the account and send a new invite, but old messages are lost.
- **Verify your contacts.** Tap the name at the top of a chat and compare the security number in person or on a call.
- **Log out** on computers that are not yours. The key stays in the browser while you are logged in, and so does the last list of chats (names, and the newest message of each chat, still encrypted), so that Enclave opens at once. Logging out removes both.
- When updating from version 2, everyone who was already a member stays in everyone else's contacts.

## What is and is not protected

| Data | Protection |
|---|---|
| Messages, photos, videos, voice notes, files, reactions | The server cannot open them (X25519 + XSalsa20-Poly1305, libsodium) |
| Group names and photos, profile photos, status text | The server cannot open them |
| Passwords | Never sent to the server; keys are derived with Argon2id |
| Contact lists, requests, blocks and reports | **Visible to the server** |
| Who messaged whom, when, and when it was seen | **Visible to the server** until deleted |
| Names, usernames, group membership, last seen, file sizes | **Visible to the server** |
| IP addresses | Not saved by the app; network and hosting providers may have them |

Known limits:

- One server process and one database file. This suits hundreds of people on a home connection, not many thousands. Photos and videos use the home connection's upload speed.
- If strangers can join, you are the operator of a public service. You handle reports and any legal requests about it.
- Someone removed from a group cannot read new messages, but may keep what they already saw.
- Anyone holding an unlocked phone or a logged-in browser can read the chats there.
- **In a browser**, the app's code comes from the server (not so in the Android app). Someone who takes over the server could change that code to capture **future** messages.
- There is no forward secrecy: if a key is stolen, old messages still on the server can be opened with it. Signal is stronger here.
- Backups keep (encrypted) messages for some days after they were deleted. See Backups.
- This code has not been audited by an outside security expert. Where someone's life or freedom is at risk, use Signal.

## Settings

| Variable | Meaning | Default |
|---|---|---|
| `PORT` | Server port | 3000 |
| `MESSAGE_DAYS` | Days before messages and files are deleted. `0` = never | 7 |
| `DB_PATH` | Database file | `data/baithak.db` |
| `FILES_PATH` | Folder for encrypted photos and files | `files/` next to the database |
| `BACKUP_PATH` | Folder for daily backups. Not set = no backups. `update.sh` sets it | not set |
| `BACKUP_DAYS` | How many daily backups to keep. `0` = none | 3 |
| `MAX_STORAGE_MB` | Total space for files | 5000 |
| `MAX_USER_MB` | Space for each person's files | 500 |
| `MAX_USERS` | Most accounts allowed | 2000 |
| `TRUST_PROXY` | Set to `1` only behind Tailscale Funnel, Caddy or nginx | off |

Tests: `npm test`
