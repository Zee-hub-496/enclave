# Enclave

A private chat app that runs on your own server. Messages, photos and voice notes are encrypted on the sender's device, and only the people in the chat can open them.

![The home screen: every person and group is a character, and new messages appear as speech bubbles](docs/images/home.webp)

Everyone in Enclave is a character. It is awake while that person is online, asleep while they are away, and it speaks up when there is a new message.

## Features

**Talk**
- Direct chats and groups, with replies, reactions, edit (with the earlier versions kept) and forward (with a note, if you like)
- Reply privately to someone's group message, send without sound, and hide text as a ||spoiler||
- Photos, videos and files up to 25 MB, with progress, time left and cancel
- View-once photos: each person can open the photo one time, and the server deletes it once everyone has. A screenshot cannot be prevented
- Stickers: sixteen Enclave characters, one for each mood
- Voice notes: pause, listen back, then continue or send; play at 1x, 1.5x or 2x
- Links show a small card with the site and title. It is made from the link itself, so no website is contacted
- Scheduled messages: write now, send at a chosen time
- Typing, online, last seen, and sent, delivered and seen ticks. Message info shows who has read a message and who it has reached
- Stories in a place of their own, next to your chats: text on a colour, a photo or a video, for 24 hours. Choose who can see them, see who has watched, and reply or react in the chat

**Groups**
- `@name` or `@everyone`, and a button that jumps to the message that mentions you
- Polls with up to ten answers, and results that update live. You can allow more than one answer and set a closing time
- Admins chosen by the owner, who can change the name, photo and members
- Group invite links with a QR code: whoever opens one asks to join, and the admins get a notification and approve
- Announcement groups where only admins send, and slow mode
- Pinned messages (up to three per chat, in direct chats too) and a group description

**Find and keep order**
- Search inside one chat, or through every chat at once
- `Ctrl K` to go anywhere, and a button that jumps to the first unread message
- Your own folders, such as Family, Uni or Work, kept on your device
- Starred messages, an archive, and chats kept at the front
- Export a chat as a text file
- Mark a chat as unread, give contacts your own nicknames, pick a wallpaper per chat, and set reminders on messages

**Privacy**
- Disappearing messages per chat: 1 hour, 1 day or 7 days
- Hide your online status and last seen, or turn off read receipts. Whoever hides them cannot see them for others either. You can also hide "typing…"
- App lock with a PIN, and a QR code for your contact invite link
- Delete for me or for everyone, one message or several at once. Clear a chat, or delete it from your list until someone writes again
- Contacts by username or invite link, with requests, block and report. All your contacts are in one list, and there is no public member list

**Every device**
- Computers and phones in the browser, installable, with notifications, in light and dark mode
- Opens without internet: recent chats can be read offline, and anything you write is sent when you are back, even if you closed the app
- Use less data: a setting for slow or paid internet. Photos load only when you tap them
- On a computer, drop files straight into a chat
- An Android app of its own: its notifications come straight from your server, not through Google

**For whoever runs it**
- An admin page, daily backups with restore, automatic message deletion, and one command to update

There are no voice or video calls. You can change your password, but a forgotten one cannot be reset.

| A group chat | Dark mode |
|---|---|
| ![A group chat with a pinned message, a photo, a poll and a mention](docs/images/chat.webp) | ![The same chat in dark mode](docs/images/dark.webp) |

| Stickers | A photo that opens once |
|---|---|
| ![The sticker tray with sixteen characters](docs/images/stickers.webp) | ![A chat with a mention, a sticker and a view-once photo](docs/images/once.webp) |

| Login | On a phone |
|---|---|
| ![The login page](docs/images/login.webp) | <img src="docs/images/phone.webp" width="49%" alt="A chat on a phone"> <img src="docs/images/phone-home.webp" width="49%" alt="The home screen on a phone"> |

The names and messages in these pictures are made up.

## How a message travels

```mermaid
sequenceDiagram
    participant A as Ali's device
    participant S as Server
    participant B as Sara's device
    Note over A: Locks the message with a new random key,<br/>then locks that key for each person in the chat
    A->>S: Encrypted message and locked keys (HTTPS)
    Note over S: Stores it. Cannot open it
    S->>B: The same encrypted data (WebSocket)
    Note over B: Opens her key, then the message
    B->>S: Delivered, seen
    S->>A: Ticks
```

A photo or file is encrypted with its own key, which travels inside the message. A password never leaves the device: Argon2id turns it into two separate keys, one that proves who you are to the server and one that unlocks your private key.

The server does see who talks to whom, when, and who is in which group. [Security and privacy](docs/security.md) lists exactly what is protected, what is not, and the known limits. The code has not been audited by an outside expert.

## Built with

| Part | Technology |
|---|---|
| Web app | React 19, TypeScript, Zustand, Vite, hand-written CSS |
| Server | Node.js 22 with its own HTTP module and `ws` for live messages |
| Database | SQLite in WAL mode, through Node's built-in driver |
| Encryption | libsodium: X25519, XSalsa20-Poly1305, Argon2id |
| Android app | Kotlin, Android 8 or later |
| Hosting | Docker, with Tailscale Funnel at home or Caddy on a VPS |
| Tests | Node's test runner for the server, Vitest for the web app |

The server has two dependencies: `ws` and `libsodium-wrappers-sumo`.

## Try it on your computer

You need [Node.js](https://nodejs.org) 22.13 or later.

```bash
git clone https://github.com/sananmalik/enclave.git
```

```bash
cd enclave
```

```bash
npm install
```

```bash
npm start
```

Open http://localhost:3000 and create an account with the invite code shown in the terminal. The first account is the admin. To see both sides of a chat, open a private window and create a second one.

## Put it online

On a home server with Docker:

```bash
sudo bash update.sh
```

```bash
sudo tailscale funnel --bg 3000
```

The same script installs later versions and keeps all accounts and messages. [Running a server](docs/server.md) covers the first login, a VPS with your own domain, backups and all settings.

## Work on the code

```
server.js        HTTP, WebSocket, accounts, chats, files
db.js            Database tables and upgrades from older versions
backup.js        Daily backups
push.js          Notifications for the web app
web/src/
  lib/           Encryption, media, network, animations
  state/         App data, sync, sending, notifications
  screens/       Login, chat list, chat, composer, mentions
  dialogs/       Settings, contacts, groups, photos, menus
  ui/            Characters, buttons, icons, dialogs
public/          What web/ builds into. Not edited by hand
android/         The Android app
test/, web/test/ Tests
```

Keep the server running with `npm start`. In a second terminal, start the web app with live reload:

```bash
cd web
```

```bash
npm install
```

```bash
npm run dev
```

Open the address it prints. `npm run build` in `web/` checks the types, runs the web tests and rebuilds `public/`. `npm test` in the main folder tests the server. Comments and test names in the code are in Roman Urdu.

## Project team

Enclave is a semester project for Web Technologies.

- Sanan Malik
- M. Zeeshan
- Naveed Ahmed

## More

The commit history holds every version, from 1.0 (then called Baithak) to today.

- [Running a server](docs/server.md)
- [Phones and computers, and building the Android app](docs/devices.md)
- [Security and privacy](docs/security.md)
