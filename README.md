# Wingman

On-device AI assistant (iOS + Android). **Brain = Cactus Compute v2.0.1.**

## Do not use Expo Go

Cactus native libs and SQLCipher need a **development build**.

```bash
npm install
npx expo prebuild
npx expo run:ios
# or
npx expo run:android
# or EAS:
eas build --profile development --platform ios
```

Also build Cactus engine libs (once per machine):

```bash
# from https://github.com/cactus-compute/cactus/releases/tag/v2.0.1
cactus build --apple
cactus build --android
```

The Expo config plugin `plugins/withCactus.js` copies `src/modules/cactus` into native projects. Link `libcactus` in Xcode/Gradle after `cactus build`.

TTS is **Cactus only** (`InferenceEngine.speak`). `expo-speech` is not used.

## Screens

- Chat — local complete, hold-to-talk STT, Cactus TTS, files, images, maps
- Models — download CQ starters, RAM warning
- Tools — declarative JSON tools
- Settings — export backup, sign out

Login: Google + Apple (iOS). Chats never go to the mailbox backend.
