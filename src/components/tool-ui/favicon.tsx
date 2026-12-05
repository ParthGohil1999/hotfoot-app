import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';

import { Colors, Type } from '@/constants/theme';

export function hostOf(domain?: string, href?: string): string {
  const raw = (domain ?? '').replace(/^www\./i, '').trim();
  if (raw) return raw.split('/')[0] ?? raw;
  try {
    return new URL(href ?? '').hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function faviconUri(domain?: string, href?: string): string | undefined {
  const host = hostOf(domain, href);
  if (!host) return undefined;
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=128`;
}

export function Favicon({
  domain,
  href,
  size = 22,
}: {
  domain?: string;
  href?: string;
  size?: number;
}) {
  const [failed, setFailed] = useState(false);
  const host = hostOf(domain, href);
  const uri = faviconUri(domain, href);
  const letter = (host[0] ?? '?').toUpperCase();
  if (!uri || failed) {
    return (
      <View style={[styles.fallback, { width: size, height: size, borderRadius: size / 2 }]}>
        <Text style={[styles.letter, { fontSize: Math.max(10, size * 0.42) }]}>{letter}</Text>
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: Colors.dark.bgRaised }}
      contentFit="cover"
      cachePolicy="disk"
      onError={() => setFailed(true)}
      accessibilityLabel={host}
    />
  );
}

export function FaviconStack({
  items,
}: {
  items: { id?: string; domain?: string; href?: string }[];
}) {
  const shown: { id?: string; domain?: string; href?: string }[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const host = hostOf(it.domain, it.href) || it.href || '';
    if (!host || seen.has(host)) continue;
    seen.add(host);
    shown.push(it);
    if (shown.length >= 4) break;
  }
  if (!shown.length) return null;
  return (
    <View style={styles.stack}>
      {shown.map((it, i) => (
        <View
          key={`${hostOf(it.domain, it.href)}-${it.href ?? it.id ?? i}`}
          style={[styles.dot, { marginLeft: i === 0 ? 0 : -7, zIndex: 8 - i }]}>
          <Favicon domain={it.domain} href={it.href} size={18} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  fallback: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.infoDim,
  },
  letter: { ...Type.meta, color: Colors.dark.info, fontWeight: '700' },
  stack: { flexDirection: 'row', alignItems: 'center', paddingRight: 6 },
  dot: {
    borderWidth: 1.5,
    borderColor: Colors.dark.surface,
    borderRadius: 11,
  },
});
