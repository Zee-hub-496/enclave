# Enclave

A private chat app that runs on your own server. Messages, photos and voice notes are encrypted on the sender's device, and only the people in the chat can open them.

![The home screen: every person and group is a character, and new messages appear as speech bubbles](docs/images/home.webp)

Everyone in Enclave is a character. It is awake while that person is online, asleep while they are away, and it speaks up when there is a new message.

## Features

- **Chats:** direct and group, with replies, reactions, edit, forward, delete for me or for everyone, select several messages at once, and clear chat
- **Polls:** a question with up to ten answers in a group. Votes are encrypted, and everyone sees the results live. You can allow more than one answer and set a closing time
- **Stickers:** sixteen Enclave characters, one for each mood
- **View-once photos:** each person can open the photo one time. The server deletes it once everyone has. A screenshot cannot be prevented
- **Folders:** sort chats into your own folders, such as Family, Uni or Work, on your own device
- **Privacy:** hide your online and last seen, or turn off read receipts. Whoever hides them cannot see them for others either
- **Disappearing messages:** a timer per chat (1 hour, 1 day or 7 days) for new messages
- **Group admins:** the owner can make members admins, who can rename the group, change its photo and add or remove members
- **Search everywhere:** search the messages of every chat at once, on your own device
- **Archive:** move a chat out of the list without deleting it
- **Scheduled messages:** write now, send at a chosen time
- **Unread jump:** a button that goes to the first new message in a long chat
- **Group description:** a short text about the group in its info
- **Export:** save a chat as a text file, put together on your own device
- **Message info:** see who has read your message, and who it has reached
- **Mentions:** `@name` or `@everyone` in a group, and a button that jumps to the message that mentions you
- **Pinned messages:** pin up to three messages at the top of a chat for everyone in it
- **Starred messages:** keep messages in a list under Settings. Stars stay on your device, locked with your own key
- **Media:** photos, videos, voice notes (pause, listen back, then continue or send; play at 1x, 1.5x or 2x) and files up to 25 MB, with progress, time left and cancel
- **People:** contacts by username or invite link, requests, block and report. There is no public member list
- **At a glance:** typing, online, last seen, and sent, delivered and seen ticks
- **On a computer:** `Ctrl K` to go anywhere, search inside a chat, files dropped straight into it, light and dark mode
- **On a phone:** an installable web app for iPhone and Android with notifications, and a separate Android app
- **For whoever runs it:** an admin page, daily backups with restore, automatic message deletion, one command to update

There are no voice or video calls. You can change your password, but a forgotten one cannot be reset.

| A group chat | Dark mode |
|---|---|
| ![A group chat with a photo and a mention](docs/images/chat.webp) | ![The same chat in dark mode](docs/images/dark.webp) |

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
