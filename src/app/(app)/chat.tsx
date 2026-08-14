import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, TextInput } from 'react-native';

import { ChatMap, type MapPlace } from '@/components/chat-map';
import { StatusOrb, type OrbState } from '@/components/status-orb';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { runAgentLoop } from '@/lib/agent/loop';
import { getInferenceEngine } from '@/lib/inference';
import { ingestText, retrieve } from '@/lib/rag';
import { insertMessage, listMessages, type StoredMessage } from '@/lib/storage/chats';
import { CACTUS_STT_RECORDING, ensureMic, speakWithCactus } from '@/lib/voice/cactus-audio';

export default function ChatScreen() {
  const [text, setText] = useState('');
  const [messages, setMessages] = useState<StoredMessage[]>([]);
  const [orb, setOrb] = useState<OrbState>('shaping');
  const [places, setPlaces] = useState<MapPlace[]>([]);
  const [listening, setListening] = useState(false);
  const recorder = useAudioRecorder(CACTUS_STT_RECORDING);

  const reload = useCallback(async () => {
    try {
      setMessages(await listMessages());
    } catch {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function send(content: string, imagePaths?: string[]) {
    const userMsg: Omit<StoredMessage, 'id'> = {
      conversationId: 'default',
      role: 'user',
      content,
      images: imagePaths,
      createdAt: Date.now(),
    };
    try {
      await insertMessage(userMsg);
    } catch {
      /* db may not be open on web */
    }
    setMessages((m) => [...m, { ...userMsg, id: Date.now() }]);
    setText('');
    setOrb('working');
    let ragPrefix = '';
    try {
      const chunks = await retrieve(content, 3);
      if (chunks.length) {
        ragPrefix = `Context:\n${chunks.map((c) => c.content).join('\n---\n')}\n\n`;
      }
    } catch {
      /* rag optional */
    }
    const history = [
      ...messages.map((m) => ({ role: m.role, content: m.content, images: m.images })),
      { role: 'user' as const, content: ragPrefix + content, images: imagePaths },
    ];
    const reply = await runAgentLoop({
      messages: history,
      onEvent: (e) => {
        if (e.type === 'status') setOrb(e.state);
        if (e.type === 'map') setPlaces(e.places);
      },
    });
    const assistant: Omit<StoredMessage, 'id'> = {
      conversationId: 'default',
      role: 'assistant',
      content: reply,
      createdAt: Date.now(),
    };
    try {
      await insertMessage(assistant);
    } catch {
      /* ignore */
    }
    setMessages((m) => [...m, { ...assistant, id: Date.now() + 1 }]);
    setOrb('composing');
    const ttsErr = await speakWithCactus(reply);
    if (ttsErr && !ttsErr.startsWith('file') && ttsErr.includes('Cactus')) {
      /* keep on-device TTS only; show error in chat if native missing */
    }
  }

  async function pickDoc() {
    const res = await DocumentPicker.getDocumentAsync({ type: ['text/plain', 'application/pdf'] });
    if (res.canceled || !res.assets[0]) return;
    const asset = res.assets[0];
    let body = `Imported file ${asset.name}`;
    try {
      body = await new File(asset.uri).text();
    } catch {
      /* PDFs stay as a filename note until a CQ vision/VLM pass */
    }
    await ingestText(asset.name, body.slice(0, 20000));
    Alert.alert('Filed', 'Document stored for RAG.');
  }

  async function pickImage() {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
    if (res.canceled || !res.assets[0]) return;
    await send("What's in this image?", [res.assets[0].uri]);
  }

  async function holdMic() {
    const ok = await ensureMic();
    if (!ok) return;
    setListening(true);
    setOrb('listening');
    await recorder.prepareToRecordAsync();
    recorder.record();
  }

  async function releaseMic() {
    setListening(false);
    await recorder.stop();
    const uri = recorder.uri;
    if (!uri) return;
    const engine = getInferenceEngine();
    const stt = await engine.transcribe({ audioPath: uri });
    if (stt.response) await send(stt.response);
    else Alert.alert('Ears', stt.error ?? 'No speech.');
  }

  return (
    <ThemedView style={styles.wrap}>
      <StatusOrb state={listening ? 'listening' : orb} />
      <ScrollView style={styles.list} contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        {messages.map((m) => (
          <ThemedView key={m.id} type="backgroundElement" style={styles.bubble}>
            <ThemedText type="smallBold">{m.role}</ThemedText>
            <ThemedText>{m.content}</ThemedText>
          </ThemedView>
        ))}
        {places.length ? <ChatMap places={places} /> : null}
      </ScrollView>
      <TextInput
        value={text}
        onChangeText={setText}
        placeholder="Ask the on-device brain"
        style={styles.input}
        onSubmitEditing={() => text && send(text)}
      />
      <ThemedView style={styles.row}>
        <Pressable style={styles.chip} onPress={() => text && send(text)}>
          <ThemedText type="smallBold">Send</ThemedText>
        </Pressable>
        <Pressable style={styles.chip} onPressIn={holdMic} onPressOut={releaseMic}>
          <ThemedText type="smallBold">{listening ? 'Listening' : 'Hold to talk'}</ThemedText>
        </Pressable>
        <Pressable style={styles.chip} onPress={pickDoc}>
          <ThemedText type="smallBold">File</ThemedText>
        </Pressable>
        <Pressable style={styles.chip} onPress={pickImage}>
          <ThemedText type="smallBold">Image</ThemedText>
        </Pressable>
      </ThemedView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, padding: Spacing.three, gap: Spacing.two },
  list: { flex: 1 },
  bubble: { padding: Spacing.two, borderRadius: 12 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 12, padding: 12 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: '#eee' },
});
