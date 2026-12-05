import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { GlassSurface } from '@/components/ui/glass-surface';
import type { WeatherConditionCode, WeatherData } from '@/lib/widgets/kinds';

const ICONS: Record<WeatherConditionCode, keyof typeof Ionicons.glyphMap> = {
  clear: 'sunny',
  'partly-cloudy': 'partly-sunny',
  cloudy: 'cloudy',
  overcast: 'cloudy',
  fog: 'cloud',
  drizzle: 'rainy',
  rain: 'rainy',
  'heavy-rain': 'rainy',
  thunderstorm: 'thunderstorm',
  snow: 'snow',
  sleet: 'snow',
  hail: 'snow',
  windy: 'flag',
};

const COPY: Record<WeatherConditionCode, string> = {
  clear: 'Clear sky',
  'partly-cloudy': 'Partly cloudy',
  cloudy: 'Cloudy',
  overcast: 'Overcast',
  fog: 'Foggy',
  drizzle: 'Light drizzle',
  rain: 'Rain',
  'heavy-rain': 'Heavy rain',
  thunderstorm: 'Thunderstorms',
  snow: 'Snow',
  sleet: 'Sleet',
  hail: 'Hail',
  windy: 'Windy',
};

type Palette = {
  top: string;
  mid: string;
  glow: string;
  ink: string;
  mute: string;
  glass: string;
  icon: string;
};

function dayPart(t?: number): 'night' | 'dawn' | 'day' | 'dusk' {
  const x = t ?? 0.5;
  if (x < 0.22 || x >= 0.82) return 'night';
  if (x < 0.34) return 'dawn';
  if (x < 0.72) return 'day';
  return 'dusk';
}

function paletteFor(cond: WeatherConditionCode, part: ReturnType<typeof dayPart>): Palette {
  const storm = cond === 'thunderstorm' || cond === 'heavy-rain';
  const wet = cond === 'rain' || cond === 'drizzle' || cond === 'sleet';
  const snow = cond === 'snow' || cond === 'hail';
  const fog = cond === 'fog' || cond === 'overcast' || cond === 'cloudy';

  if (storm) {
    return {
      top: '#12101C',
      mid: '#2C2448',
      glow: 'rgba(167,139,250,0.5)',
      ink: '#F8F5FF',
      mute: 'rgba(248,245,255,0.72)',
      glass: 'rgba(28,22,48,0.42)',
      icon: '#E9D5FF',
    };
  }
  if (wet) {
    return {
      top: '#1C2838',
      mid: '#3D5368',
      glow: 'rgba(125,211,252,0.4)',
      ink: '#F3FAFF',
      mute: 'rgba(243,250,255,0.7)',
      glass: 'rgba(20,32,46,0.4)',
      icon: '#BAE6FD',
    };
  }
  if (snow) {
    return {
      top: '#6D8296',
      mid: '#D5E4EF',
      glow: 'rgba(255,255,255,0.75)',
      ink: '#1A2430',
      mute: 'rgba(26,36,48,0.62)',
      glass: 'rgba(255,255,255,0.38)',
      icon: '#0F172A',
    };
  }
  if (fog) {
    return {
      top: '#3F4650',
      mid: '#8B95A3',
      glow: 'rgba(226,232,240,0.45)',
      ink: '#F8FAFC',
      mute: 'rgba(248,250,252,0.72)',
      glass: 'rgba(30,35,42,0.38)',
      icon: '#E2E8F0',
    };
  }
  if (part === 'night') {
    return {
      top: '#070B18',
      mid: '#1B2A4A',
      glow: 'rgba(253,230,138,0.32)',
      ink: '#F8FAFF',
      mute: 'rgba(248,250,255,0.7)',
      glass: 'rgba(10,14,28,0.45)',
      icon: '#FDE68A',
    };
  }
  if (part === 'dawn' || part === 'dusk') {
    return {
      top: '#2A1840',
      mid: '#E07A5F',
      glow: 'rgba(255,184,108,0.6)',
      ink: '#FFF8F2',
      mute: 'rgba(255,248,242,0.78)',
      glass: 'rgba(42,24,48,0.35)',
      icon: '#FFE4C4',
    };
  }
  return {
    top: '#1D4E89',
    mid: '#6EC1F6',
    glow: 'rgba(255,224,122,0.6)',
    ink: '#FFFFFF',
    mute: 'rgba(255,255,255,0.78)',
    glass: 'rgba(12,40,72,0.28)',
    icon: '#FFF3C4',
  };
}

function wet(cond: WeatherConditionCode) {
  return cond === 'rain' || cond === 'drizzle' || cond === 'heavy-rain' || cond === 'thunderstorm' || cond === 'sleet';
}
function icy(cond: WeatherConditionCode) {
  return cond === 'snow' || cond === 'hail';
}

function GlowOrb({ color }: { color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 4200, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [t]);
  const a = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(t.value, [0, 1], [0.86, 1.12]) }],
    opacity: interpolate(t.value, [0, 1], [0.55, 0.95]),
  }));
  const b = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(t.value, [0, 1], [1.08, 0.92]) }],
    opacity: interpolate(t.value, [0, 1], [0.4, 0.22]),
  }));
  return (
    <>
      <Animated.View style={[styles.glow, { backgroundColor: color }, a]} />
      <Animated.View style={[styles.glowSoft, { backgroundColor: color }, b]} />
    </>
  );
}

function Horizon({ color }: { color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 14000, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [t]);
  const drift = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(t.value, [0, 1], [-18, 22]) }],
    opacity: interpolate(t.value, [0, 1], [0.78, 0.95]),
  }));
  return <Animated.View style={[styles.wash, { backgroundColor: color }, drift]} />;
}

function RainDrop({ i }: { i: number }) {
  const y = useSharedValue(-40);
  useEffect(() => {
    y.value = withDelay(
      (i * 97) % 900,
      withRepeat(withTiming(320, { duration: 620 + (i % 6) * 140, easing: Easing.linear }), -1, false),
    );
  }, [i, y]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: y.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.drop,
        style,
        {
          left: `${4 + ((i * 17) % 90)}%`,
          height: 12 + (i % 4) * 5,
          opacity: 0.28 + (i % 5) * 0.08,
        },
      ]}
    />
  );
}

function Flake({ i }: { i: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      (i * 140) % 1100,
      withRepeat(withTiming(1, { duration: 3200 + (i % 5) * 600, easing: Easing.linear }), -1, false),
    );
  }, [i, t]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(t.value, [0, 1], [-16, 280]) },
      { translateX: interpolate(t.value, [0, 0.5, 1], [0, i % 2 ? 12 : -14, 0]) },
    ],
    opacity: interpolate(t.value, [0, 0.12, 0.85, 1], [0, 0.9, 0.9, 0]),
  }));
  const size = 4 + (i % 4) * 2;
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.flake,
        style,
        { left: `${6 + ((i * 19) % 88)}%`, width: size, height: size, borderRadius: size / 2 },
      ]}
    />
  );
}

function Star({ i }: { i: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      (i * 220) % 1600,
      withRepeat(withTiming(1, { duration: 1800 + (i % 4) * 400, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [i, t]);
  const style = useAnimatedStyle(() => ({ opacity: interpolate(t.value, [0, 1], [0.15, 0.95]) }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.star,
        style,
        { left: `${10 + ((i * 23) % 80)}%`, top: 12 + (i % 5) * 18, width: 2 + (i % 2), height: 2 + (i % 2) },
      ]}
    />
  );
}

function FogBank({ i, color }: { i: number; color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      i * 400,
      withRepeat(withTiming(1, { duration: 9000 + i * 1200, easing: Easing.inOut(Easing.sin) }), -1, true),
    );
  }, [i, t]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(t.value, [0, 1], i % 2 ? [-30, 24] : [22, -28]) }],
    opacity: interpolate(t.value, [0, 1], [0.18, 0.34]),
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.fog,
        style,
        { backgroundColor: color, top: 40 + i * 36, width: 180 + i * 40, left: i * 20 - 40 },
      ]}
    />
  );
}

function Gust({ i }: { i: number }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withDelay(
      i * 180,
      withRepeat(withTiming(1, { duration: 1400 + i * 120, easing: Easing.inOut(Easing.quad) }), -1, false),
    );
  }, [i, t]);
  const style = useAnimatedStyle(() => ({
    transform: [{ translateX: interpolate(t.value, [0, 1], [-40, 280]) }],
    opacity: interpolate(t.value, [0, 0.2, 0.8, 1], [0, 0.45, 0.45, 0]),
  }));
  return <Animated.View pointerEvents="none" style={[styles.gust, style, { top: 50 + i * 28 }]} />;
}

function SunRays({ color }: { color: string }) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 22000, easing: Easing.linear }), -1, false);
  }, [t]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${t.value * 360}deg` }] }));
  return (
    <Animated.View pointerEvents="none" style={[styles.rays, spin]}>
      {Array.from({ length: 8 }).map((_, i) => (
        <View
          key={i}
          style={[
            styles.ray,
            { backgroundColor: color, transform: [{ rotate: `${i * 22.5}deg` }] },
          ]}
        />
      ))}
    </Animated.View>
  );
}

function Lightning() {
  const f = useSharedValue(0);
  useEffect(() => {
    f.value = withRepeat(
      withSequence(
        withTiming(0, { duration: 2400 }),
        withTiming(0.7, { duration: 50 }),
        withTiming(0, { duration: 70 }),
        withTiming(0.4, { duration: 40 }),
        withTiming(0, { duration: 1800 }),
      ),
      -1,
      false,
    );
  }, [f]);
  const style = useAnimatedStyle(() => ({ opacity: f.value }));
  return <Animated.View pointerEvents="none" style={[styles.flash, style]} />;
}

function WeatherFX({ cond, night, glow }: { cond: WeatherConditionCode; night: boolean; glow: string }) {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {night && cond === 'clear' ? Array.from({ length: 10 }).map((_, i) => <Star key={i} i={i} />) : null}
      {cond === 'clear' && !night ? <SunRays color="rgba(255,236,170,0.28)" /> : null}
      {wet(cond) ? Array.from({ length: cond === 'drizzle' ? 8 : 14 }).map((_, i) => <RainDrop key={i} i={i} />) : null}
      {icy(cond) ? Array.from({ length: 12 }).map((_, i) => <Flake key={i} i={i} />) : null}
      {cond === 'thunderstorm' ? <Lightning /> : null}
      {cond === 'fog' || cond === 'overcast' || cond === 'cloudy' || cond === 'partly-cloudy'
        ? [0, 1, 2].map((i) => <FogBank key={i} i={i} color={glow} />)
        : null}
      {cond === 'windy' ? [0, 1, 2, 3, 4].map((i) => <Gust key={i} i={i} />) : null}
    </View>
  );
}

function FancyIcon({
  name,
  color,
  cond,
}: {
  name: keyof typeof Ionicons.glyphMap;
  color: string;
  cond: WeatherConditionCode;
}) {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: cond === 'clear' ? 10000 : 2800, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [cond, t]);
  const float = useAnimatedStyle(() => {
    if (cond === 'clear') {
      return { transform: [{ rotate: `${t.value * 28 - 14}deg` }, { scale: interpolate(t.value, [0, 1], [0.94, 1.06]) }] };
    }
    return {
      transform: [
        { translateY: interpolate(t.value, [0, 1], [0, -8]) },
        { rotate: `${interpolate(t.value, [0, 1], [-6, 6])}deg` },
      ],
    };
  });
  return (
    <Animated.View style={[styles.iconWrap, float]}>
      <Ionicons name={name} size={72} color={color} />
    </Animated.View>
  );
}

function LiveDot({ color }: { color: string }) {
  const t = useSharedValue(0.35);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.sin) }), -1, true);
  }, [t]);
  const a = useAnimatedStyle(() => ({ opacity: t.value, transform: [{ scale: interpolate(t.value, [0.35, 1], [0.8, 1.35]) }] }));
  return (
    <View style={styles.liveDotWrap}>
      <Animated.View style={[styles.liveHalo, { backgroundColor: color }, a]} />
      <View style={[styles.liveDot, { backgroundColor: color }]} />
    </View>
  );
}

function RangeBar({ top, height, color }: { top: number; height: number; color: string }) {
  const h = useSharedValue(0);
  useEffect(() => {
    h.value = withDelay(180, withTiming(height, { duration: 700, easing: Easing.out(Easing.cubic) }));
  }, [h, height]);
  const style = useAnimatedStyle(() => ({ height: h.value, marginTop: top }));
  return <Animated.View style={[styles.rangeFill, { backgroundColor: color }, style]} />;
}

export function WeatherWidget({ data }: { data: WeatherData }) {
  const u = '°';
  const unitTag = data.units.temperature === 'celsius' ? 'C' : 'F';
  const part = dayPart(data.time?.localTimeOfDay);
  const pal = paletteFor(data.current.conditionCode, part);
  const icon = ICONS[data.current.conditionCode];
  const days = data.forecast?.slice(0, 5) ?? [];
  const lo = Math.min(data.current.tempMin, ...days.map((d) => d.tempMin));
  const hi = Math.max(data.current.tempMax, ...days.map((d) => d.tempMax));
  const span = Math.max(1, hi - lo);
  const src =
    data.source === 'gps' ? 'Near you' : data.source === 'ip' ? 'Network location' : 'Live';
  const intro = useSharedValue(0);
  useEffect(() => {
    intro.value = withTiming(1, { duration: 520, easing: Easing.out(Easing.cubic) });
  }, [intro]);
  const rise = useAnimatedStyle(() => ({
    opacity: intro.value,
    transform: [{ translateY: interpolate(intro.value, [0, 1], [10, 0]) }],
  }));

  return (
    <View style={[styles.card, { backgroundColor: pal.top }]}>
      <Horizon color={pal.mid} />
      <GlowOrb color={pal.glow} />
      <WeatherFX cond={data.current.conditionCode} night={part === 'night'} glow={pal.glow} />

      <Animated.View style={[styles.top, rise]}>
        <View style={styles.place}>
          <Ionicons name="location" size={13} color={pal.mute} />
          <Text style={[styles.city, { color: pal.ink }]} numberOfLines={1}>
            {data.location.name}
          </Text>
        </View>
        <View style={[styles.live, { backgroundColor: pal.glass }]}>
          <LiveDot color={pal.icon} />
          <Text style={[styles.liveTxt, { color: pal.ink }]}>{src}</Text>
        </View>
      </Animated.View>

      <Animated.View style={[styles.hero, rise]}>
        <View style={styles.heroCopy}>
          <View style={styles.tempRow}>
            <Text style={[styles.temp, { color: pal.ink }]}>{Math.round(data.current.temperature)}</Text>
            <Text style={[styles.deg, { color: pal.mute }]}>
              {u}
              {unitTag}
            </Text>
          </View>
          <Text style={[styles.cond, { color: pal.ink }]}>{COPY[data.current.conditionCode]}</Text>
          <View style={styles.stats}>
            <View style={[styles.stat, { backgroundColor: pal.glass }]}>
              <Text style={[styles.statK, { color: pal.mute }]}>H</Text>
              <Text style={[styles.statV, { color: pal.ink }]}>
                {Math.round(data.current.tempMax)}
                {u}
              </Text>
            </View>
            <View style={[styles.stat, { backgroundColor: pal.glass }]}>
              <Text style={[styles.statK, { color: pal.mute }]}>L</Text>
              <Text style={[styles.statV, { color: pal.ink }]}>
                {Math.round(data.current.tempMin)}
                {u}
              </Text>
            </View>
            {data.current.windSpeed != null ? (
              <View style={[styles.stat, { backgroundColor: pal.glass }]}>
                <Ionicons name="flag" size={11} color={pal.mute} />
                <Text style={[styles.statV, { color: pal.ink }]}>{Math.round(data.current.windSpeed)} km/h</Text>
              </View>
            ) : null}
          </View>
        </View>
        <FancyIcon name={icon} color={pal.icon} cond={data.current.conditionCode} />
      </Animated.View>

      {days.length ? (
        <GlassSurface style={styles.strip} tintColor={pal.glass}>
          {days.map((d, i) => {
            const topPad = ((hi - d.tempMax) / span) * 28;
            const barH = Math.max(8, ((d.tempMax - d.tempMin) / span) * 28);
            return (
              <View key={`${d.label}-${i}`} style={styles.day}>
                <Text style={[styles.dayL, { color: pal.mute }]}>{d.label}</Text>
                <Ionicons name={ICONS[d.conditionCode]} size={18} color={pal.icon} />
                <View style={styles.range}>
                  <View style={[styles.rangeTrack, { backgroundColor: 'rgba(255,255,255,0.16)' }]}>
                    <RangeBar top={topPad} height={barH} color={pal.icon} />
                  </View>
                </View>
                <Text style={[styles.dayH, { color: pal.ink }]}>{Math.round(d.tempMax)}°</Text>
                <Text style={[styles.dayLo, { color: pal.mute }]}>{Math.round(d.tempMin)}°</Text>
              </View>
            );
          })}
        </GlassSurface>
      ) : null}

      {data.source === 'ip' ? (
        <Text style={[styles.note, { color: pal.mute }]}>Guessed from your network, not GPS.</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 24,
    overflow: 'hidden',
    padding: 16,
    minHeight: 168,
    alignSelf: 'stretch',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  wash: {
    position: 'absolute',
    left: -48,
    right: -48,
    bottom: -90,
    height: '74%',
    borderTopLeftRadius: 220,
    borderTopRightRadius: 220,
    opacity: 0.9,
  },
  glow: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    top: -70,
    right: -50,
  },
  glowSoft: {
    position: 'absolute',
    width: 140,
    height: 140,
    borderRadius: 70,
    top: 18,
    right: 18,
  },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    zIndex: 2,
  },
  place: { flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1 },
  city: { fontSize: 14, fontWeight: '600', letterSpacing: 0.1, flexShrink: 1 },
  live: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 9,
    height: 24,
    borderRadius: 12,
    overflow: 'visible',
  },
  liveHalo: {
    position: 'absolute',
    width: 10,
    height: 10,
    borderRadius: 5,
    left: -2,
    top: -2,
  },
  liveDotWrap: { width: 6, height: 6 },
  liveDot: { width: 6, height: 6, borderRadius: 3 },
  liveTxt: { fontSize: 11, fontWeight: '700', letterSpacing: 0.3 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 10,
    zIndex: 2,
  },
  heroCopy: { flex: 1, minWidth: 0 },
  tempRow: { flexDirection: 'row', alignItems: 'flex-start' },
  temp: {
    fontSize: 72,
    fontWeight: '200',
    letterSpacing: -4,
    lineHeight: 76,
  },
  deg: { fontSize: 22, fontWeight: '500', marginTop: 10, letterSpacing: 0.4 },
  cond: { fontSize: 16, fontWeight: '600', marginTop: -4, letterSpacing: -0.2 },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    height: 28,
    borderRadius: 14,
  },
  statK: { fontSize: 11, fontWeight: '800', letterSpacing: 0.6 },
  statV: { fontSize: 13, fontWeight: '600' },
  iconWrap: { width: 88, height: 88, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  strip: {
    marginTop: 16,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 6,
    flexDirection: 'row',
    zIndex: 2,
  },
  day: { flex: 1, alignItems: 'center', gap: 6 },
  dayL: { fontSize: 11, fontWeight: '700', letterSpacing: 0.4 },
  range: { height: 36, justifyContent: 'flex-start' },
  rangeTrack: { width: 4, height: 32, borderRadius: 2, overflow: 'hidden' },
  rangeFill: { width: 4, borderRadius: 2, opacity: 0.95 },
  dayH: { fontSize: 13, fontWeight: '700' },
  dayLo: { fontSize: 11, fontWeight: '600' },
  note: { marginTop: 10, fontSize: 12, zIndex: 2 },
  drop: {
    position: 'absolute',
    top: 0,
    width: 1.5,
    borderRadius: 1,
    backgroundColor: 'rgba(226,246,255,0.85)',
  },
  flake: {
    position: 'absolute',
    top: 0,
    backgroundColor: 'rgba(255,255,255,0.92)',
  },
  star: {
    position: 'absolute',
    borderRadius: 2,
    backgroundColor: '#fff',
  },
  fog: {
    position: 'absolute',
    height: 52,
    borderRadius: 40,
  },
  gust: {
    position: 'absolute',
    left: 0,
    width: 46,
    height: 2,
    borderRadius: 1,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
  rays: {
    position: 'absolute',
    width: 220,
    height: 220,
    right: -36,
    top: -24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ray: {
    position: 'absolute',
    width: 6,
    height: 220,
    borderRadius: 3,
    opacity: 0.7,
  },
  flash: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(255,255,255,0.55)',
  },
});
