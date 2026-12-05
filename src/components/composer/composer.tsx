import Ionicons from '@expo/vector-icons/Ionicons';
import { Image } from 'expo-image';
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { VoiceActionButton } from '@/components/composer/voice-action-button';
import { Colors, Type } from '@/constants/theme';

type Props = {
  value: string;
  onChange: (v: string) => void;
  listening: boolean;
  disabled?: boolean;
  voiceAvailable?: boolean;
  voiceSessionActive?: boolean;
  micDisabled?: boolean;
  placeholder?: string;
  modelLabel: string;
  toolsEnabled?: boolean;
  onToolsToggle?: () => void;
  pendingImages?: string[];
  hasFile?: boolean;
  onRemoveImage?: (index: number) => void;
  onAttach: () => void;
  onModel: () => void;
  onSend: () => void;
  onVoiceStart: () => void;
  onVoiceStop: () => void;
  onMicIn: () => void;
  onMicOut: () => void;
};

export function Composer({
  value,
  onChange,
  listening,
  disabled,
  voiceAvailable = true,
  voiceSessionActive = false,
  micDisabled = false,
  placeholder,
  modelLabel,
  toolsEnabled = true,
  onToolsToggle,
  pendingImages = [],
  hasFile,
  onRemoveImage,
  onAttach,
  onModel,
  onSend,
  onVoiceStart,
  onVoiceStop,
  onMicIn,
  onMicOut,
}: Props) {
  const canSend = (value.trim().length > 0 || pendingImages.length > 0 || hasFile) && !disabled;
  const showSend = canSend;
  const showStopVoice = !canSend && voiceSessionActive;

  return (
    <View style={[styles.card, listening && styles.live, disabled && styles.disabled]}>
      {pendingImages.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
          {pendingImages.map((uri, i) => (
            <View key={`${uri}-${i}`} style={styles.thumbWrap}>
              <Image source={{ uri }} style={styles.thumb} contentFit="cover" />
              <Pressable
                onPress={() => onRemoveImage?.(i)}
                style={styles.thumbX}
                accessibilityLabel="Remove photo">
                <Ionicons name="close" size={12} color="#FFFFFF" />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : null}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ?? (listening ? 'Listening… release to send' : 'Send a message...')}
        placeholderTextColor={Colors.dark.textMute}
        selectionColor={Colors.dark.text}
        style={styles.input}
        multiline
        editable={!listening && !disabled}
        onSubmitEditing={() => canSend && onSend()}
        blurOnSubmit
      />
      <View style={styles.toolbar}>
        <Pressable
          onPress={disabled ? undefined : onAttach}
          disabled={disabled}
          accessibilityLabel="Add"
          style={styles.iconBtn}>
          <Ionicons name="add" size={22} color={Colors.dark.text} />
        </Pressable>
        <Pressable onPress={onModel} accessibilityLabel="Model" style={styles.modelPill}>
          <Text numberOfLines={1} style={styles.modelLabel}>{modelLabel}</Text>
          <Ionicons name="chevron-down" size={12} color={Colors.dark.textMute} />
        </Pressable>
        {/* Tools toggle hidden in composer — restore by passing onToolsToggle from chat.tsx
        {onToolsToggle ? (
          <Pressable onPress={onToolsToggle} accessibilityLabel="Toggle tools" style={[styles.toolsPill, !toolsEnabled && styles.toolsOff]}>
            <Ionicons name="construct-outline" size={14} color={toolsEnabled ? Colors.dark.text : Colors.dark.textMute} />
            <Text style={[styles.toolsLabel, !toolsEnabled && styles.toolsLabelOff]}>Tools</Text>
          </Pressable>
        ) : null}
        */}
        <View style={styles.spacer} />
        <Pressable
          onPressIn={disabled || micDisabled ? undefined : onMicIn}
          onPressOut={disabled || micDisabled ? undefined : onMicOut}
          disabled={disabled || micDisabled}
          accessibilityLabel="Hold to dictate"
          style={[styles.iconBtn, micDisabled && styles.iconOff]}>
          <Ionicons
            name={listening ? 'radio-button-on' : 'mic-outline'}
            size={20}
            color={listening ? Colors.dark.danger : micDisabled ? Colors.dark.textMute : Colors.dark.textMute}
          />
        </Pressable>
        <VoiceActionButton
          mode={showSend ? 'send' : showStopVoice ? 'stop' : 'voice'}
          disabled={
            disabled ||
            (!showSend && !showStopVoice && !voiceAvailable)
          }
          onPress={() => {
            if (showSend) onSend();
            else if (showStopVoice) onVoiceStop();
            else if (voiceAvailable) onVoiceStart();
          }}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 20,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    paddingTop: 12,
    paddingBottom: 8,
    paddingHorizontal: 8,
    minHeight: 108,
  },
  live: {
    borderWidth: 1,
    borderColor: Colors.dark.danger,
  },
  disabled: { opacity: 0.7 },
  thumbs: { gap: 8, paddingHorizontal: 8, paddingBottom: 8 },
  thumbWrap: { width: 64, height: 64 },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: Colors.dark.surfaceHover },
  thumbX: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: Colors.dark.info,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    color: Colors.dark.text,
    fontSize: 16,
    lineHeight: 22,
    minHeight: 44,
    maxHeight: 120,
    paddingHorizontal: 10,
    paddingTop: Platform.OS === 'ios' ? 4 : 2,
    paddingBottom: 8,
  },
  toolbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 2,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modelPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    maxWidth: 150,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  modelLabel: { ...Type.meta, color: Colors.dark.text },
  toolsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  toolsOff: { opacity: 0.55 },
  toolsLabel: { ...Type.meta, color: Colors.dark.text },
  toolsLabelOff: { color: Colors.dark.textMute },
  spacer: { flex: 1 },
  iconOff: { opacity: 0.45 },
});
