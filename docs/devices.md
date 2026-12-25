# Phones and computers

## Installing Enclave

- **Android:** open the link in Chrome and tap Install Enclave on the login page, or choose Install app in the browser's menu.
- **iPhone and iPad (iOS 16.4 or later):** open the link in Safari, tap Share, then Add to Home Screen. Open Enclave from there.
- **Windows, Mac, Linux:** open the link in Chrome or Edge and choose Install, or simply use it in the browser.

Then log in, and turn notifications on in Settings > Notifications. The installed app is always the version your server runs. There is nothing to update by hand.

Notifications pass through Apple, Google, Mozilla or Microsoft, because browsers allow no other way. The server sends them an empty signal: no name, no text. They can still see that your server woke that device, and when.

## Notifications do not arrive

Open Settings > Notifications on that device. The page shows what is switched off, and can send a test. The test comes from your server, the same way a real message does.

On Android, battery saving is the most common reason. Allow the browser you installed Enclave from, usually Chrome, to run in the background. Some phone brands, such as Xiaomi, Oppo, Vivo, Infinix and Tecno, also close apps on their own: turn on Autostart for that browser.

## Moving from the old Android app

Up to version 6.0 there was also an Android app, installed from an APK file. It is no longer developed. An installed copy keeps working for now, but gets no new features, and newer kinds of messages may not open in it.

1. Install Enclave from the browser as described above, and log in with the same username and password.
2. Turn on notifications and send yourself a test.
3. Uninstall the old app.

Messages still on the server appear after logging in. Starred messages, folders, archived chats, nicknames and app lock are kept on each device, so they do not move over.

Its code is still in the repository's history, under the tag `v6.0`.
