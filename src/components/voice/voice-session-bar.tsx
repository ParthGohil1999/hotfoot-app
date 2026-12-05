import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Colors, Type } from '@/constants/theme';
import { impact } from '@/lib/haptics';
import type { VoicePhase } from '@/lib/voice/types';

type Props = {
  phase: VoicePhase;
  liveTranscript?: string;
  onStopSession: () => void;
  onCancelSpeech: () => void;
  onFinishUtterance: () => void;
};

const LABELS: Record<Exclude<VoicePhase, 'idle'>, string> = {
  listening: 'Listening…',
  processing: 'Thinking…',
  speaking: 'Speaking…',
};

export function VoiceSessionBar({
  phase,
  liveTranscript,
  onStopSession,
  onCancelSpeech,
  onFinishUtterance,
}: Props) {
  if (phase === 'idle') return null;

  const label = LABELS[phase];
  const showTranscript = phase === 'listening' && liveTranscript?.trim();

  return (
    <View style={styles.wrap}>
      <Pressable
        style={styles.main}
        onPress={() => {
          if (phase === 'listening') onFinishUtterance();
          else if (phase === 'speaking') onCancelSpeech();
        }}
        accessibilityLabel={phase === 'speaking' ? 'Stop speaking' : 'Finish speaking'}>
        <View style={[styles.dot, phase === 'listening' && styles.dotListen, phase === 'speaking' && styles.dotSpeak]} />
        <View style={styles.textCol}>
          <Text style={styles.label}>{label}</Text>
          {showTranscript ? (
            <Text numberOfLines={2} style={styles.transcript}>
              {liveTranscript}
            </Text>
          ) : phase === 'listening' ? (
            <Text style={styles.hint}>Tap when done speaking</Text>
          ) : phase === 'speaking' ? (
            <Text style={styles.hint}>Tap to stop speech</Text>
          ) : null}
        </View>
      </Pressable>
      <Pressable onPress={onStopSession} style={styles.stopBtn} accessibilityLabel="Stop voice session">
        <Ionicons name="close" size={18} color={Colors.dark.danger} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
    paddingHorizontal: 4,
  },
  main: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 14,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: Colors.dark.textMute,
  },
  dotListen: { backgroundColor: Colors.dark.danger },
  dotSpeak: { backgroundColor: Colors.dark.info },
  textCol: { flex: 1, gap: 2 },
  label: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  transcript: { ...Type.meta, color: Colors.dark.textSecondary },
  hint: { ...Type.meta, color: Colors.dark.textMute },
  stopBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
});
