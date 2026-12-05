import Ionicons from '@expo/vector-icons/Ionicons';
import { router, usePathname } from 'expo-router';
import { type ComponentProps, useCallback, useEffect, useState } from 'react';
import {
  Alert,
  BackHandler,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';

import { useAppNav } from '@/components/shell/app-nav';
import { Colors, Motion, Type } from '@/constants/theme';
import type { ConversationPreview } from '@/lib/storage/chats';

type Route =
  | '/(app)/models'
  | '/(app)/tools'
  | '/(app)/settings'
  | '/(app)/jobs'
  | '/(app)/mcp';

const NAV: { label: string; icon: ComponentProps<typeof Ionicons>['name']; path: Route }[] = [
  { label: 'Capabilities', icon: 'layers-outline', path: '/(app)/tools' },
  { label: 'Scheduler', icon: 'time-outline', path: '/(app)/jobs' },
  { label: 'MCP', icon: 'extension-puzzle-outline', path: '/(app)/mcp' },
  { label: 'Models', icon: 'hardware-chip-outline', path: '/(app)/models' },
];

export function SideDrawer() {
  const { open, setOpen, conversationId, setConversationId, newChat } = useAppNav();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const panelW = Math.min(320, width * 0.82);
  const x = useSharedValue(-panelW);
  const [chats, setChats] = useState<ConversationPreview[]>([]);

  const load = useCallback(async () => {
    try {
      const { listConversations } = await import('@/lib/storage/chats');
      setChats(await listConversations());
    } catch {
      setChats([]);
    }
  }, []);

  const close = useCallback(() => setOpen(false), [setOpen]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  useEffect(() => {
    if (!open) {
      x.value = -panelW;
      return;
    }
    x.value = withSpring(0, Motion.spring);
  }, [open, panelW, x]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  }, [open, close]);

  const panel = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  function go(path: Route) {
    close();
    router.push(path as never);
  }

  function isActive(path: Route) {
    const leaf = path.replace('/(app)/', '');
    return pathname.includes(`/${leaf}`);
  }

  async function removeChat(id: string) {
    Alert.alert('Delete chat', 'This removes the thread from this phone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const { deleteConversation } = await import('@/lib/storage/chats');
          await deleteConversation(id);
          if (id === conversationId) newChat();
          await load();
        },
      },
    ]);
  }

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={close}
      statusBarTranslucent
      supportedOrientations={['portrait', 'landscape']}>
      <View style={styles.host}>
        <Pressable style={styles.dim} onPress={close} accessibilityLabel="Close menu" />
        <Animated.View
          style={[
            styles.panel,
            panel,
            { width: panelW, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 10 },
          ]}>
          <View style={styles.head}>
            <Text style={styles.word}>Wingman</Text>
          </View>

          <Pressable onPress={newChat} accessibilityLabel="New chat" style={styles.navRow}>
            <View style={styles.railOff} />
            <Ionicons name="add" size={16} color={Colors.dark.text} />
            <Text style={[styles.navLabel, styles.navLabelOn]}>New chat</Text>
          </Pressable>

          <View style={styles.nav}>
            {NAV.map((item) => {
              const on = isActive(item.path);
              return (
                <Pressable
                  key={item.path}
                  onPress={() => go(item.path)}
                  style={[styles.navRow, on && styles.navOn]}>
                  {on ? <View style={styles.rail} /> : <View style={styles.railOff} />}
                  <Ionicons
                    name={item.icon}
                    size={16}
                    color={on ? Colors.dark.text : Colors.dark.textMute}
                  />
                  <Text style={[styles.navLabel, on && styles.navLabelOn]}>{item.label}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.rule} />

          <View style={styles.sectionRow}>
            <Text style={styles.section}>Recents</Text>
            {chats.length ? <Text style={styles.count}>{chats.length}</Text> : null}
          </View>
          <ScrollView style={styles.list} showsVerticalScrollIndicator={false}>
            {chats.length === 0 ? (
              <Text style={styles.empty}>Threads you start land here.</Text>
            ) : (
              chats.map((c) => {
                const on = c.id === conversationId;
                return (
                  <View key={c.id} style={[styles.chatRow, on && styles.chatOn]}>
                    {on ? <View style={styles.rail} /> : <View style={styles.railOff} />}
                    <Pressable
                      onPress={() => {
                        setConversationId(c.id);
                        close();
                      }}
                      style={styles.chatHit}>
                      <Text numberOfLines={1} style={[styles.chatTitle, on && styles.chatTitleOn]}>
                        {c.title}
                      </Text>
                    </Pressable>
                    <Pressable
                      hitSlop={8}
                      onPress={() => void removeChat(c.id)}
                      accessibilityLabel={`Delete ${c.title}`}
                      style={styles.trash}>
                      <Ionicons name="close" size={14} color={Colors.dark.textMute} />
                    </Pressable>
                  </View>
                );
              })
            )}
          </ScrollView>

          <View style={styles.rule} />
          <Pressable
            onPress={() => go('/(app)/settings')}
            accessibilityLabel="Settings"
            style={[styles.navRow, isActive('/(app)/settings') && styles.navOn]}>
            {isActive('/(app)/settings') ? <View style={styles.rail} /> : <View style={styles.railOff} />}
            <Ionicons
              name="settings-outline"
              size={16}
              color={isActive('/(app)/settings') ? Colors.dark.text : Colors.dark.textMute}
            />
            <Text style={[styles.navLabel, isActive('/(app)/settings') && styles.navLabelOn]}>Settings</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  host: {
    flex: 1,
  },
  dim: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0,0,0,0.62)',
  },
  panel: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    backgroundColor: Colors.dark.bgRaised,
    paddingHorizontal: 10,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    borderRightWidth: 1,
    borderRightColor: Colors.dark.ring,
  },
  head: {
    paddingHorizontal: 8,
    paddingBottom: 10,
    marginBottom: 4,
  },
  word: { fontSize: 18, fontWeight: '600', color: Colors.dark.text, letterSpacing: -0.4 },
  nav: { marginBottom: 8 },
  navRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderRadius: 10,
    overflow: 'hidden',
    gap: 10,
    paddingRight: 8,
  },
  navOn: { backgroundColor: Colors.dark.surface },
  navLabel: { flex: 1, fontSize: 14, fontWeight: '400', color: Colors.dark.textMute },
  navLabelOn: { color: Colors.dark.text, fontWeight: '500' },
  rule: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: Colors.dark.ring,
    marginHorizontal: 8,
    marginVertical: 8,
  },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    marginBottom: 6,
  },
  section: { ...Type.kicker, color: Colors.dark.textMute, letterSpacing: 1.2 },
  count: { ...Type.kicker, color: Colors.dark.textMute, letterSpacing: 0.6 },
  list: { flex: 1 },
  empty: { ...Type.meta, color: Colors.dark.textMute, paddingHorizontal: 8, paddingVertical: 10 },
  chatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 40,
    borderRadius: 10,
    overflow: 'hidden',
  },
  chatOn: { backgroundColor: Colors.dark.surface },
  rail: {
    width: 2,
    alignSelf: 'stretch',
    marginVertical: 8,
    marginLeft: 6,
    borderRadius: 1,
    backgroundColor: Colors.dark.text,
  },
  railOff: { width: 2, marginLeft: 6 },
  chatHit: {
    flex: 1,
    justifyContent: 'center',
    paddingVertical: 10,
    paddingRight: 6,
    paddingLeft: 10,
  },
  chatTitle: { fontSize: 14, fontWeight: '400', color: Colors.dark.textMute },
  chatTitleOn: { color: Colors.dark.text, fontWeight: '500' },
  trash: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
