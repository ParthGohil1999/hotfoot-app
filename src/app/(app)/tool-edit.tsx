import { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { HeaderTextButton, SubpageHeader } from '@/components/shell/headers';
import { HubFieldLabel, HubFilterChips, HubFormCard, HubHintRow, HubSectionTitle } from '@/components/hub';
import { RequestTabs, type RequestTabId } from '@/components/tools/request-tabs';
import { Field } from '@/components/ui/field';
import { IconCircle } from '@/components/ui/icon-circle';
import { PressScale } from '@/components/ui/press-scale';
import { Screen } from '@/components/ui/screen';
import { Colors, Radius, Type } from '@/constants/theme';
import { hostOfUrl, normalizeUrl } from '@/lib/tools/interpolate';
import { sendToolRequest } from '@/lib/tools/send';
import { getTool, saveTool } from '@/lib/tools/store';
import {
  displayTitle,
  emptyTool,
  isCatalogBuiltin,
  snakeName,
  type DeclarativeTool,
  type ToolInputField,
  type ToolInputType,
} from '@/lib/tools/types';

const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
const TYPES: ToolInputType[] = ['string', 'number', 'boolean'];

type HeaderRow = { key: string; value: string };

function parseHeaderRows(raw: string): { rows: HeaderRow[]; auth: 'none' | 'bearer'; token: string } {
  try {
    const o = JSON.parse(raw) as Record<string, unknown>;
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      const rows: HeaderRow[] = [];
      let auth: 'none' | 'bearer' = 'none';
      let token = '';
      for (const [key, value] of Object.entries(o)) {
        const v = String(value ?? '');
        if (key.toLowerCase() === 'authorization' && /^bearer\s+/i.test(v)) {
          auth = 'bearer';
          token = v.replace(/^bearer\s+/i, '');
          continue;
        }
        rows.push({ key, value: v });
      }
      return { rows: rows.length ? rows : [{ key: '', value: '' }], auth, token };
    }
  } catch {
    /* ignore */
  }
  return { rows: [{ key: '', value: '' }], auth: 'none', token: '' };
}

function headersJson(rows: HeaderRow[], auth: 'none' | 'bearer', token: string): string {
  const o: Record<string, string> = {};
  for (const r of rows) {
    const k = r.key.trim();
    if (k) o[k] = r.value;
  }
  if (auth === 'bearer' && token.trim()) o.Authorization = `Bearer ${token.trim()}`;
  return Object.keys(o).length ? JSON.stringify(o) : '';
}

export default function ToolEditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [tool, setTool] = useState<DeclarativeTool>(emptyTool());
  const [label, setLabel] = useState('');
  const [method, setMethod] = useState<string>('GET');
  const [url, setUrl] = useState('https://');
  const [headerRows, setHeaderRows] = useState<HeaderRow[]>([{ key: '', value: '' }]);
  const [auth, setAuth] = useState<'none' | 'bearer'>('none');
  const [token, setToken] = useState('');
  const [body, setBody] = useState('');
  const [vals, setVals] = useState<Record<string, string>>({});
  const [choiceDraft, setChoiceDraft] = useState<Record<string, string>>({});
  const [tab, setTab] = useState<RequestTabId>('params');
  const [out, setOut] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id || id === 'new') return;
    if (id.startsWith('builtin-')) {
      router.replace(`/(app)/tool-detail?id=${id}` as never);
      return;
    }
    void (async () => {
      const row = await getTool(id);
      if (!row) return;
      if (isCatalogBuiltin(row)) {
        router.replace(`/(app)/tool-detail?id=${id}` as never);
        return;
      }
      setTool(row);
      setLabel(displayTitle(row));
      const http = row.steps.find((s) => s.action === 'http');
      setMethod((http?.args.method || 'GET').toUpperCase());
      setUrl(http?.args.url || 'https://');
      const parsed = parseHeaderRows(http?.args.headers || '');
      setHeaderRows(parsed.rows);
      setAuth(parsed.auth);
      setToken(parsed.token);
      setBody(http?.args.body || '');
    })();
  }, [id]);

  const canSave = Boolean(label.trim() && tool.description.trim() && url.trim() && url !== 'https://');
  const canBody = method !== 'GET' && method !== 'HEAD';

  function patchInputs(inputs: ToolInputField[]) {
    setTool((t) => ({ ...t, inputs }));
  }

  function addParam() {
    const n = tool.inputs.length + 1;
    patchInputs([...tool.inputs, { name: `param${n}`, type: 'string', description: '', required: true, choices: [] }]);
  }

  const headers = useMemo(() => headersJson(headerRows, auth, token), [headerRows, auth, token]);

  function buildTool(): DeclarativeTool {
    const href = normalizeUrl(url);
    const host = hostOfUrl(href);
    const args: Record<string, string> = { url: href, method };
    if (headers) args.headers = headers;
    if (body.trim() && canBody) args.body = body;
    return {
      ...tool,
      name: snakeName(label),
      description: tool.description.trim().slice(0, 1000),
      needsNetwork: true,
      steps: [{ action: 'http', args }],
      domainAllowlist: host ? [host] : tool.domainAllowlist,
    };
  }

  async function onSave() {
    if (!canSave) return;
    const next = buildTool();
    await saveTool(next);
    router.back();
  }

  async function onSend() {
    setBusy(true);
    setOut('');
    try {
      const ran = await sendToolRequest(buildTool(), vals);
      setOut(`${ran.status || (ran.ok ? 'ok' : 'fail')} · ${ran.ms}ms\n\n${ran.body}`);
    } catch (e) {
      setOut(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <SubpageHeader
        title={id === 'new' ? 'Advanced HTTP' : 'Edit recipe'}
        trailing={<HeaderTextButton label="Save" color="#FFFFFF" onPress={() => void onSave()} disabled={!canSave} />}
      />
      <ScrollView
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}>
        <HubFormCard>
          <HubFieldLabel label="Tool name" />
          <Field placeholder="Enter tool name..." value={label} onChangeText={setLabel} />
          <HubFieldLabel label="Description" />
          <Field
            placeholder="Describe what this tool does and when to use it..."
            value={tool.description}
            onChangeText={(description) => setTool((t) => ({ ...t, description }))}
            multiline
            style={{ minHeight: 96, textAlignVertical: 'top' }}
          />
          <Text style={styles.count}>{Math.min(tool.description.length, 1000)}/1000 characters</Text>
        </HubFormCard>

        <HubSectionTitle title="HTTP request" />
        <HubFormCard>
          <HubFilterChips
            chips={METHODS.map((m) => ({ id: m, label: m, tint: Colors.dark.accent }))}
            value={method}
            onChange={setMethod}
          />
          <View style={styles.urlRow}>
            <Field
              placeholder="https://api.example.com/v1?q={{query}}"
              autoCapitalize="none"
              autoCorrect={false}
              value={url}
              onChangeText={setUrl}
              style={styles.urlField}
            />
            <PressScale onPress={() => void onSend()} disabled={busy || !url.trim()} containerStyle={styles.send}>
              <Text style={styles.sendText}>{busy ? '…' : 'Send'}</Text>
            </PressScale>
          </View>
          <HubHintRow text="Use {{param}} in the URL, headers, or body to fill a parameter." />
        </HubFormCard>

        <RequestTabs value={tab} onChange={setTab} />

        {tab === 'params' ? (
          <>
            <HubSectionTitle title="Params" count={tool.inputs.length} />
            <PressScale onPress={addParam} containerStyle={styles.addBtnWide}>
              <Text style={styles.addText}>Add parameter</Text>
            </PressScale>
            {tool.inputs.length ? (
              tool.inputs.map((f, i) => (
                <HubFormCard key={`${f.name}-${i}`}>
                  <View style={styles.paramTop}>
                    <Text style={styles.paramTitle}>{f.name || `Parameter ${i + 1}`}</Text>
                    <PressScale onPress={() => patchInputs(tool.inputs.filter((_, j) => j !== i))} hitSlop={8}>
                      <IconCircle name="trash-outline" color={Colors.dark.danger} filled={false} />
                    </PressScale>
                  </View>
                  <HubFieldLabel label="Key" />
                  <Field
                    placeholder="Parameter name"
                    autoCapitalize="none"
                    value={f.name}
                    onChangeText={(name) => {
                      const inputs = [...tool.inputs];
                      inputs[i] = { ...f, name: snakeName(name) };
                      patchInputs(inputs);
                    }}
                  />
                  <HubFieldLabel label="Description" />
                  <Field
                    placeholder="Shown on the choose card in chat"
                    value={f.description}
                    onChangeText={(description) => {
                      const inputs = [...tool.inputs];
                      inputs[i] = { ...f, description };
                      patchInputs(inputs);
                    }}
                    multiline
                    style={{ minHeight: 72, textAlignVertical: 'top' }}
                  />
                  <View style={styles.types}>
                    {TYPES.map((ty) => (
                      <PressScale
                        key={ty}
                        onPress={() => {
                          const inputs = [...tool.inputs];
                          inputs[i] = { ...f, type: ty };
                          patchInputs(inputs);
                        }}
                        containerStyle={[styles.typePill, f.type === ty && styles.typeOn]}>
                        <Text style={[styles.typeText, f.type === ty && styles.typeTextOn]}>{ty}</Text>
                      </PressScale>
                    ))}
                    <PressScale
                      onPress={() => {
                        const inputs = [...tool.inputs];
                        inputs[i] = { ...f, required: !f.required };
                        patchInputs(inputs);
                      }}
                      containerStyle={[styles.typePill, f.required && styles.typeOn]}>
                      <Text style={[styles.typeText, f.required && styles.typeTextOn]}>required</Text>
                    </PressScale>
                  </View>
                  <HubFieldLabel label="Choices (chat shows these, plus a text box)" />
                  <View style={styles.types}>
                    {(f.choices ?? []).map((c) => (
                      <PressScale
                        key={c}
                        onPress={() => {
                          const inputs = [...tool.inputs];
                          inputs[i] = { ...f, choices: (f.choices ?? []).filter((x) => x !== c) };
                          patchInputs(inputs);
                        }}
                        containerStyle={styles.choiceChip}>
                        <Text style={styles.typeText}>{c} ×</Text>
                      </PressScale>
                    ))}
                  </View>
                  <View style={styles.urlRow}>
                    <Field
                      placeholder="Add a choice"
                      autoCapitalize="none"
                      value={choiceDraft[f.name] ?? ''}
                      onChangeText={(v) => setChoiceDraft((s) => ({ ...s, [f.name]: v }))}
                      style={styles.urlField}
                      onSubmitEditing={() => {
                        const c = (choiceDraft[f.name] ?? '').trim();
                        if (!c || c.toLowerCase() === f.name.toLowerCase()) return;
                        const inputs = [...tool.inputs];
                        const next = [...(f.choices ?? []), c].filter((x, idx, arr) => arr.indexOf(x) === idx);
                        inputs[i] = { ...f, choices: next };
                        patchInputs(inputs);
                        setChoiceDraft((s) => ({ ...s, [f.name]: '' }));
                      }}
                    />
                    <PressScale
                      onPress={() => {
                        const c = (choiceDraft[f.name] ?? '').trim();
                        if (!c || c.toLowerCase() === f.name.toLowerCase()) return;
                        const inputs = [...tool.inputs];
                        const next = [...(f.choices ?? []), c].filter((x, idx, arr) => arr.indexOf(x) === idx);
                        inputs[i] = { ...f, choices: next };
                        patchInputs(inputs);
                        setChoiceDraft((s) => ({ ...s, [f.name]: '' }));
                      }}
                      containerStyle={styles.addBtn}>
                      <Text style={styles.addText}>Add</Text>
                    </PressScale>
                  </View>
                  <HubFieldLabel label="Test value" />
                  <Field
                    placeholder={f.choices?.length ? 'Pick a choice or type a value' : `Type ${f.name || 'a value'}…`}
                    autoCapitalize="none"
                    value={vals[f.name] ?? ''}
                    onChangeText={(v) => setVals((s) => ({ ...s, [f.name]: v }))}
                  />
                </HubFormCard>
              ))
            ) : (
              <HubHintRow text="Add a param if the URL needs a value." />
            )}
          </>
        ) : null}

        {tab === 'auth' ? (
          <HubFormCard>
            <View style={styles.types}>
              <PressScale onPress={() => setAuth('none')} containerStyle={[styles.typePill, auth === 'none' && styles.typeOn]}>
                <Text style={[styles.typeText, auth === 'none' && styles.typeTextOn]}>No Auth</Text>
              </PressScale>
              <PressScale onPress={() => setAuth('bearer')} containerStyle={[styles.typePill, auth === 'bearer' && styles.typeOn]}>
                <Text style={[styles.typeText, auth === 'bearer' && styles.typeTextOn]}>Bearer Token</Text>
              </PressScale>
            </View>
            {auth === 'bearer' ? (
              <>
                <HubFieldLabel label="Token" />
                <Field
                  placeholder="Token"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={token}
                  onChangeText={setToken}
                />
              </>
            ) : (
              <HubHintRow text="This request sends no Authorization header." />
            )}
          </HubFormCard>
        ) : null}

        {tab === 'headers' ? (
          <HubFormCard>
            {headerRows.map((row, i) => (
              <View key={`h-${i}`} style={styles.kv}>
                <Field
                  placeholder="Key"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={row.key}
                  onChangeText={(key) => {
                    const next = [...headerRows];
                    next[i] = { ...row, key };
                    setHeaderRows(next);
                  }}
                  style={styles.kvField}
                />
                <Field
                  placeholder="Value"
                  autoCapitalize="none"
                  autoCorrect={false}
                  value={row.value}
                  onChangeText={(value) => {
                    const next = [...headerRows];
                    next[i] = { ...row, value };
                    setHeaderRows(next);
                  }}
                  style={styles.kvField}
                />
                <PressScale
                  onPress={() => setHeaderRows(headerRows.length === 1 ? [{ key: '', value: '' }] : headerRows.filter((_, j) => j !== i))}
                  hitSlop={8}>
                  <IconCircle name="trash-outline" color={Colors.dark.danger} filled={false} />
                </PressScale>
              </View>
            ))}
            <PressScale onPress={() => setHeaderRows([...headerRows, { key: '', value: '' }])} containerStyle={styles.addBtn}>
              <Text style={styles.addText}>Add header</Text>
            </PressScale>
          </HubFormCard>
        ) : null}

        {tab === 'body' ? (
          <HubFormCard>
            {canBody ? (
              <Field
                placeholder='{"q":"{{query}}"}'
                autoCapitalize="none"
                autoCorrect={false}
                value={body}
                onChangeText={setBody}
                multiline
                style={{ minHeight: 160, textAlignVertical: 'top' }}
              />
            ) : (
              <HubHintRow text="GET has no body. Switch to POST, PUT, or PATCH to send one." />
            )}
          </HubFormCard>
        ) : null}

        {out ? (
          <HubFormCard>
            <View style={styles.term}>
              <Text style={styles.termText}>{out}</Text>
            </View>
          </HubFormCard>
        ) : null}
        <View style={{ height: 24 }} />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingBottom: 24, gap: 10 },
  count: { ...Type.meta, color: Colors.dark.textMute, textAlign: 'right' },
  urlRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  urlField: { flex: 1 },
  send: {
    minHeight: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendText: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  addBtnWide: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    minHeight: 36,
    borderRadius: 999,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addBtn: {
    paddingHorizontal: 12,
    minHeight: 32,
    borderRadius: 8,
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addText: { ...Type.meta, color: Colors.dark.text, fontWeight: '600' },
  paramTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  paramTitle: { ...Type.title, color: Colors.dark.text },
  types: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  typePill: {
    paddingHorizontal: 12,
    minHeight: 32,
    borderRadius: 999,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeOn: { backgroundColor: Colors.dark.surfaceHover, borderColor: Colors.dark.ring },
  typeText: { ...Type.meta, color: Colors.dark.textMute },
  typeTextOn: { color: Colors.dark.text, fontWeight: '600' },
  choiceChip: {
    paddingHorizontal: 12,
    minHeight: 32,
    borderRadius: 999,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
    alignItems: 'center',
    justifyContent: 'center',
  },
  kv: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  kvField: { flex: 1, minHeight: 44 },
  term: {
    borderRadius: Radius.card,
    padding: 12,
    backgroundColor: Colors.dark.bg,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  termText: { ...Type.mono, color: Colors.dark.text, fontFamily: 'ui-monospace' },
});
