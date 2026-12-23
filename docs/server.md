# Running a server

## Install or update on a home server

Requires Docker, and Tailscale Funnel for access from outside. In the main folder of the project:

```bash
sudo bash update.sh
```

```bash
sudo tailscale funnel --bg 3000
```

The script copies existing data to `enclave-backups` next to the project folder, then starts the new version. Accounts and messages are kept. Once data from version 1 has been converted, version 1 can no longer read it, so keep the backup.

Enclave does not open for someone? This looks for the reason (the app, this computer, the home internet, the public link) and says what to do. It changes nothing:

```bash
sudo bash check.sh
```

On a first install, get the invite code for the admin account with:

```bash
sudo docker logs baithak
```

The Docker container and volume are still called `baithak`, the app's first name, so that existing data stays attached.

If your server already offers an APK, copy `public/enclave.apk` from the old folder into this one before updating. It is not part of this repository.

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

## Backups

The server makes a full backup when it first starts and then every day, and keeps the newest three. They are in `enclave-backups`, next to the project folder. Photos and files that have not changed are not stored twice. `update.sh` also keeps a copy from before each of the last three updates.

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

## Good to know

- **Passwords cannot be reset.** The password unlocks the encryption key. If someone forgets it, the admin can remove the account and send a new invite, but old messages are lost.
- **Verify your contacts.** Tap the name at the top of a chat and compare the security number in person or on a call.
- **Log out** on computers that are not yours. The key stays in the browser while you are logged in, and so does the last list of chats (names, and the newest message of each chat, still encrypted), so that Enclave opens at once. Logging out removes both.
- When updating from version 2, everyone who was already a member stays in everyone else's contacts.
