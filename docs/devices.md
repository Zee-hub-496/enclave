# Phones and computers

## iPhone, iPad and computers

- **iPhone and iPad (iOS 16.4 or later):** open the link in Safari, tap Share, then Add to Home Screen. Open Enclave from there, log in, and turn on notifications in Settings.
- **Windows, Mac, Linux:** open the link in Chrome or Edge and choose Install, or simply use it in the browser.

Notifications here pass through Apple, Google, Mozilla or Microsoft, because browsers allow no other way. The server sends them an empty signal: no name, no text. They can still see that your server woke that device, and when. The Android app does not use this.

## Android app

The server offers `public/enclave.apk` at `/enclave.apk`, and the login page links to it on Android phones.

This repository does not include an APK or a signing key, because an APK only works with the one server address built into it. Build your own as described below. Without one, the login page simply does not show the link.

- The app's code is inside the APK and is not loaded from the server.
- Notifications come straight from your server, not through Google. This needs a small permanent notification. Message notifications show the person or group name, never the text. The server is not told who was mentioned, so a notification that arrives while the app is closed says only that there is a new message.
- An APK shows the version of the app it was built with. After updating the server, build a new one to get the new features on Android. An older app keeps working, but newer kinds of messages, such as polls, say "This message could not be opened".
- To build a new APK: set the server address in `android/gradle.properties`, raise `versionCode` in `android/app/build.gradle.kts`, run `npm install` in the main folder and `npm run build` in `web`, then make a release build of `android` in Android Studio.
- **Never share or lose** the files in `android/signing/`, and never add them to this repository. Only an APK signed with them can update an installed app.
