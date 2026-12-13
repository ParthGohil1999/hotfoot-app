import Ionicons from '@expo/vector-icons/Ionicons';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HubFormCard, HubHintRow, HubSectionTitle } from '@/components/hub';
import { SubpageHeader } from '@/components/shell/headers';
import { Field } from '@/components/ui/field';
import { Screen } from '@/components/ui/screen';
import { SettingsGroup, SettingsRow } from '@/components/ui/settings-group';
import { Colors, Radius, Type } from '@/constants/theme';
import { useAuth } from '@/lib/auth/session';
import { exportBackup, importBackupFromString } from '@/lib/backup/export';
import { initials } from '@/lib/format';
import { getInferenceEngine } from '@/lib/inference';
import { listPublished, paymentsEnabled, publishTool } from '@/lib/marketplace/client';
import { ramTierGb } from '@/lib/models/registry';
import { getSetting, setSetting } from '@/lib/storage/db';
import { listTools } from '@/lib/tools/store';
import { SEARCH_API_KEY } from '@/lib/tools/web-search';

export default function SettingsScreen() {
  const insets = useSafeAreaInsets();
  const { session, signOut } = useAuth();
  const engine = getInferenceEngine();
  const [advanced, setAdvanced] = useState(false);
  const [editingKey, setEditingKey] = useState(false);
  const [temperature, setTemperature] = useState('0.6');
  const [topP, setTopP] = useState('0.9');
  const [maxTokens, setMaxTokens] = useState('256');
  const [context, setContext] = useState<'sliding' | 'count' | 'noop'>('sliding');
  const [searchKey, setSearchKey] = useState('');
  const [strictFacts, setStrictFacts] = useState(true);

  useEffect(() => {
    void (async () => {
      try {
        setTemperature((await getSetting('temperature')) ?? '0.6');
        setTopP((await getSetting('topP')) ?? '0.9');
        setMaxTokens((await getSetting('maxTokens')) ?? '256');
        const cs = (await getSetting('contextStrategy')) as typeof context | null;
        if (cs === 'sliding' || cs === 'count' || cs === 'noop') setContext(cs);
        const sf = await getSetting('strictFacts');
        setStrictFacts(sf !== '0');
        const key = (await getSetting(SEARCH_API_KEY)) ?? '';
        setSearchKey(key || process.env.EXPO_PUBLIC_TAVILY_API_KEY?.trim() || '');
      } catch {
        /* db after native rebuild */
      }
    })();
  }, []);

  async function saveKnob(key: string, value: string) {
    await setSetting(key, value);
  }

  function pickContext() {
    Alert.alert('Context', 'How the on-device model keeps earlier turns.', [
      {
        text: 'Sliding',
        onPress: () => {
          setContext('sliding');
          void saveKnob('contextStrategy', 'sliding');
        },
      },
      {
        text: 'Count',
        onPress: () => {
          setContext('count');
          void saveKnob('contextStrategy', 'count');
        },
      },
      {
        text: 'Off',
        onPress: () => {
          setContext('noop');
          void saveKnob('contextStrategy', 'noop');
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  return (
    <Screen>
      <SubpageHeader title="Settings" />
      <ScrollView
        contentContainerStyle={[styles.wrap, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}>
        <HubFormCard>
          <View style={styles.profile}>
            <View style={styles.avatar}>
              <Text style={styles.avatarLetter}>{initials(session?.name ?? session?.email)}</Text>
              <View style={styles.pencil}>
                <Ionicons name="person" size={11} color="#FFFFFF" />
              </View>
            </View>
            <View style={styles.profileMeta}>
              <Text style={styles.name}>{session?.name ?? 'Wingman'}</Text>
              <Text style={styles.email}>{session?.email ?? 'Not signed in'}</Text>
            </View>
          </View>
          <HubHintRow text="Everything stays on this phone unless you publish or back up." />
        </HubFormCard>

        <SettingsGroup title="Storage">
          <SettingsRow
            icon="server-outline"
            label="SQLite & vector store"
            chevron
            last
            onPress={() => router.push('/(app)/database')}
          />
        </SettingsGroup>

        {process.env.EXPO_PUBLIC_WINGMAN_RESEARCH === '1' && Platform.OS !== 'web' ? (
          <SettingsGroup title="Research build">
            <SettingsRow
              icon="flask-outline"
              label="Run local model probes"
              chevron
              last
              onPress={() => router.push('/research-probe' as never)}
            />
          </SettingsGroup>
        ) : null}

        <SettingsGroup title="Account">
          <SettingsRow icon="mail-outline" label="Email" value={session?.email ?? '—'} />
          <SettingsRow
            icon={session?.provider === 'apple' ? 'logo-apple' : 'logo-google'}
            label="Signed in"
            value={session?.provider === 'apple' ? 'Apple' : session?.provider === 'google' ? 'Google' : '—'}
          />
          <SettingsRow icon="phone-portrait-outline" label="RAM" value={`~${ramTierGb()} GB`} />
          <SettingsRow
            icon="flash-outline"
            label="ExecuTorch"
            value={engine.isNativeAvailable ? 'Ready' : 'Not linked'}
          />
          <SettingsRow
            icon="search-outline"
            label="Live search"
            value={searchKey ? 'Set' : 'Add key'}
            chevron
            onPress={() => setEditingKey((v) => !v)}
          />
          {editingKey ? (
            <View style={styles.embed}>
              <HubSectionTitle title="Tavily API key" />
              <Field
                value={searchKey}
                onChangeText={setSearchKey}
                onEndEditing={() => saveKnob(SEARCH_API_KEY, searchKey.trim())}
                placeholder="Tavily API key"
                autoCapitalize="none"
                autoCorrect={false}
                secureTextEntry
                textContentType="password"
                style={styles.embedField}
              />
            </View>
          ) : null}
          <SettingsRow
            icon="cloud-upload-outline"
            label="Mailbox"
            value={paymentsEnabled() ? 'On' : 'Off'}
            chevron
            onPress={async () => {
              try {
                const tools = await listTools();
                const listed = await listPublished();
                Alert.alert(
                  'Mailbox',
                  listed.length
                    ? `${listed.length} published tools`
                    : 'No Firebase yet. Add EXPO_PUBLIC_FIREBASE_* to .env.',
                );
                if (tools[0] && process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID) {
                  await publishTool(tools[0], session?.email);
                }
              } catch (e) {
                Alert.alert('Mailbox', e instanceof Error ? e.message : String(e));
              }
            }}
          />
          <SettingsRow icon="download-outline" label="Export backup" chevron onPress={() => exportBackup()} />
          <SettingsRow
            icon="cloud-download-outline"
            label="Import backup"
            chevron
            onPress={async () => {
              const DocumentPicker = await import('expo-document-picker');
              const res = await DocumentPicker.getDocumentAsync({ type: 'application/json' });
              if (res.canceled || !res.assets[0]) return;
              const raw = await new File(res.assets[0].uri).text();
              await importBackupFromString(raw);
              Alert.alert('Imported', 'Chats and tools restored on this phone.');
            }}
          />
          <SettingsRow icon="log-out-outline" label="Sign out" danger last onPress={() => signOut()} />
        </SettingsGroup>

        <SettingsGroup title="On-device">
          <SettingsRow icon="layers-outline" label="Context" value={context} chevron onPress={pickContext} />
          <SettingsRow
            icon="options-outline"
            label="Advanced knobs"
            last={!advanced}
            trailing={
              <Switch
                value={advanced}
                onValueChange={setAdvanced}
                trackColor={{ true: Colors.dark.accent, false: Colors.dark.backgroundSelected }}
              />
            }
          />
          {advanced ? (
            <View style={styles.embed}>
              <HubSectionTitle title="Generation" />
              <Field
                value={temperature}
                onChangeText={setTemperature}
                onEndEditing={() => saveKnob('temperature', temperature)}
                placeholder="temperature"
                keyboardType="decimal-pad"
                style={styles.embedField}
              />
              <Field
                value={topP}
                onChangeText={setTopP}
                onEndEditing={() => saveKnob('topP', topP)}
                placeholder="top_p"
                keyboardType="decimal-pad"
                style={styles.embedField}
              />
              <Field
                value={maxTokens}
                onChangeText={setMaxTokens}
                onEndEditing={() => saveKnob('maxTokens', maxTokens)}
                placeholder="max tokens"
                keyboardType="number-pad"
                style={styles.embedField}
              />
              <HubSectionTitle title="Chat policy" />
              <SettingsRow
                icon="shield-checkmark-outline"
                label="Strict facts"
                value={strictFacts ? 'On' : 'Off'}
                last
                trailing={
                  <Switch
                    value={strictFacts}
                    onValueChange={(v) => {
                      setStrictFacts(v);
                      void saveKnob('strictFacts', v ? '1' : '0');
                    }}
                    trackColor={{ true: Colors.dark.accent, false: Colors.dark.backgroundSelected }}
                  />
                }
              />
            </View>
          ) : null}
        </SettingsGroup>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 8, gap: 20 },
  profile: { alignItems: 'center', gap: 12 },
  avatar: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: Colors.dark.info,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  avatarLetter: { color: '#FFFFFF', fontSize: 28, fontWeight: '700' },
  pencil: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 2,
    borderColor: Colors.dark.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileMeta: { alignItems: 'center', gap: 2 },
  name: { ...Type.title, color: Colors.dark.text, fontSize: 20, textAlign: 'center' },
  email: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'center' },
  embed: { paddingHorizontal: 14, paddingBottom: 12, gap: 8 },
  embedField: { minHeight: 44 },
});
