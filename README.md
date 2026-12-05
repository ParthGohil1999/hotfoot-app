# Wingman

On-device AI assistant (iOS + Android). **Brain = ExecuTorch 0.9** (`react-native-executorch`).

## Do not use Expo Go

ExecuTorch native libs and SQLCipher need a **development build**. iOS 17+ (device, not simulator for release). Android 13+ (`minSdkVersion` 33, XNNPACK default).

```bash
npm install
npx expo prebuild --clean
npx expo run:ios --device
# or
npx expo run:android
# or EAS:
eas build --profile development --platform ios
eas build --profile development --platform android
```

First line of the JS runtime calls `initExecutorch({ resourceFetcher: ExpoResourceFetcher })`. Chat, voice, RAG, and agent tools use TypeScript **modules**.

TTS is **Kokoro** (`InferenceEngine.speak`). `expo-speech` is not used.

## Screens

- Chat — local `LLMModule.generate`, hold-to-talk Whisper + VAD, Kokoro TTS, files, images, maps
- Models — Get every 0.9 preset (quant + base), OCR languages, Kokoro voices; deprecated rows stay Unavailable
- Tools — declarative JSON tools plus seeded CV tools (`detect_objects`, OCR, T2I, …)
- Settings — context strategy, export backup, sign out

Login: Google + Apple (iOS). Chats never go to the mailbox backend.

If you still have Cactus CQ folders from an older build, Models and Chat show a one-tap wipe. Then re-Get `.pte` models. Default chat model: **LFM2.5-VL 450M quantized**.
