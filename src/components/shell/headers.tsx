import Ionicons from '@expo/vector-icons/Ionicons';
import { type ReactNode } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { useAppNav } from '@/components/shell/app-nav';
import { IconCircle } from '@/components/ui/icon-circle';
import { Colors, Type } from '@/constants/theme';

type ChatHeaderProps = {
  shareText?: string;
  menuDisabled?: boolean;
};

export function ChatHeader({ shareText, menuDisabled }: ChatHeaderProps) {
  const insets = useSafeAreaInsets();
  const { open, setOpen, newChat } = useAppNav();

  return (
    <View style={[styles.bar, { paddingTop: insets.top + 2 }]}>
      <View style={styles.left}>
        <IconCircle
          name="menu-outline"
          size={22}
          accessibilityLabel="Open menu"
          disabled={menuDisabled}
          onPress={() => {
            if (menuDisabled || open) return;
            setOpen(true);
          }}
        />
        <Pressable onPress={newChat} accessibilityLabel="New chat" hitSlop={8}>
          <Text style={styles.chatTitle}>New Chat</Text>
        </Pressable>
      </View>
      <IconCircle
        name="share-outline"
        size={20}
        accessibilityLabel="Share"
        onPress={() => {
          void Share.share({ message: shareText?.trim() || 'Wingman chat' });
        }}
      />
    </View>
  );
}

export function HeaderTextButton({
  label,
  onPress,
  disabled,
  color,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  color?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityLabel={label}
      hitSlop={8}
      style={styles.headerTextBtn}>
      <Text style={[styles.headerText, { color: color ?? Colors.dark.text }, disabled && styles.headerTextOff]}>{label}</Text>
    </Pressable>
  );
}

export function SubpageHeader({ title, trailing }: { title: string; trailing?: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bar, { paddingTop: insets.top + 4 }]}>
      <IconCircle
        name="chevron-back"
        accessibilityLabel="Back"
        onPress={() => {
          if (router.canGoBack()) router.back();
          else router.replace('/(app)/chat');
        }}
      />
      <Text style={styles.title}>{title}</Text>
      {trailing ?? <View style={{ width: 40 }} />}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingBottom: 8,
    gap: 8,
  },
  left: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chatTitle: { ...Type.title, color: Colors.dark.text },
  title: {
    ...Type.title,
    color: Colors.dark.text,
    flex: 1,
    textAlign: 'center',
  },
  headerTextBtn: {
    minWidth: 48,
    minHeight: 40,
    paddingHorizontal: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerText: { ...Type.title, color: Colors.dark.text },
  headerTextOff: { color: Colors.dark.textMute },
});
