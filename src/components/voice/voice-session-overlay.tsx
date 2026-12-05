import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeOut,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { TextSkimmer } from '@/components/chat/text-skimmer';
import { ThinkingOrb, type OrbState } from '@/components/thinking-orb';
import { Colors, Motion, Type } from '@/constants/theme';
import { buildTrace, type ThinkNote, type TraceStep } from '@/lib/agent/trace';
import { impact } from '@/lib/haptics';
import { looksLikeJsonPayload } from '@/lib/inference/guardrails';
import type { ToolHit } from '@/lib/tools/types';
import type { VoicePhase } from '@/lib/voice/types';
import type { WidgetPayload } from '@/lib/widgets/kinds';

type Props = {
  phase: VoicePhase;
  liveTranscript?: string;
  lockedTranscript?: string;
  sessionReply?: string;
  sessionKey: number;
  orb: OrbState;
  busy: boolean;
  draft?: string;
  toolHits?: ToolHit[];
  liveThink?: ThinkNote[];
  liveWidgets?: WidgetPayload[];
  liveRoute?: { name: string; reason: string } | null;
  composerInset?: number;
  onStopSession: () => void;
};

const ORB_STATUS: Record<OrbState, string> = {
  working: 'Thinking',
  solving: 'Reasoning',
  searching: 'Searching the web',
  composing: 'Writing reply',
  listening: 'Listening',
  shaping: 'Preparing',
  connecting: 'Loading model',
  weaving: 'Writing reply',
  breathing: 'Ready',
};

export function VoiceSessionOverlay({
  phase,
  liveTranscript,
  lockedTranscript,
  sessionReply,
  sessionKey,
  orb,
  busy,
  draft,
  toolHits = [],
  liveThink = [],
  liveWidgets = [],
  liveRoute,
  composerInset = 132,
  onStopSession,
}: Props) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ScrollView>(null);
  const launch = useSharedValue(0);
  const beat = useSharedValue(1);
  const compact = useSharedValue(0);
  const [hasSpoken, setHasSpoken] = useState(false);
  const previousPhase = useRef<VoicePhase>('idle');
  const dockClear = composerInset + Math.max(insets.bottom, 10);

  const userText =
    phase === 'listening' ? liveTranscript?.trim() || '' : lockedTranscript?.trim() || '';

  const assistantText = (() => {
    if (phase === 'listening') return '';
    if (draft?.trim() && !looksLikeJsonPayload(draft)) return draft.trim();
    return sessionReply?.trim() || '';
  })();

  const stageOpen = !hasSpoken;
  const showTurn = hasSpoken && Boolean(userText);
  const awaitingReply = showTurn && !assistantText && (busy || phase === 'processing');

  const traceSteps = useMemo(
    () => buildTrace({ tools: toolHits, widgets: liveWidgets, notes: liveThink }),
    [toolHits, liveWidgets, liveThink],
  );

  const timeline = useMemo(() => {
    if (phase === 'listening') return [];
    const steps = traceSteps.slice(-4);
    if (phase === 'processing' && steps.length === 0) {
      return [
        {
          id: 'live-status',
          kind: 'think' as const,
          title: ORB_STATUS[orb] ?? 'Thinking',
        },
      ];
    }
    return steps;
  }, [phase, traceSteps, orb]);

  const statusLabel =
    phase === 'listening'
      ? userText
        ? 'Hearing you'
        : 'Listening'
      : phase === 'speaking'
        ? 'Speaking'
        : ORB_STATUS[orb] ?? 'Thinking';

  useEffect(() => {
    launch.value = 0;
    launch.value = withSpring(1, { damping: 15, stiffness: 120, mass: 0.9 });
  }, [sessionKey, launch]);

  useEffect(() => {
    const was = previousPhase.current;
    previousPhase.current = phase;

    if (phase === 'listening' && was !== 'listening') {
      setHasSpoken(false);
      return;
    }
    if (liveTranscript?.trim() || lockedTranscript?.trim()) {
      setHasSpoken(true);
    }
  }, [phase, liveTranscript, lockedTranscript]);

  useEffect(() => {
    compact.value = withSpring(hasSpoken ? 1 : 0, Motion.spring);
  }, [hasSpoken, compact]);

  useEffect(() => {
    beat.value = withRepeat(
      withSequence(
        withTiming(1.12, { duration: 280, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 420, easing: Easing.inOut(Easing.quad) }),
        withTiming(1.07, { duration: 180, easing: Easing.out(Easing.quad) }),
        withTiming(1, { duration: 640, easing: Easing.inOut(Easing.quad) }),
      ),
      -1,
      false,
    );
    return () => cancelAnimation(beat);
  }, [beat]);

  const orbShell = useAnimatedStyle(() => ({
    transform: [
      {
        scale:
          interpolate(launch.value, [0, 1], [0.2, 1]) *
          beat.value *
          interpolate(compact.value, [0, 1], [1, 0.86]),
      },
    ],
    opacity: interpolate(launch.value, [0, 0.35, 1], [0, 0.8, 1]),
  }));

  const heroStyle = useAnimatedStyle(() => ({
    height: interpolate(compact.value, [0, 1], [260, 174]),
    marginTop: interpolate(compact.value, [0, 1], [4, 0]),
  }));

  useEffect(() => {
    scrollRef.current?.scrollToEnd({ animated: true });
  }, [timeline.length, userText, assistantText, phase]);

  if (phase === 'idle') return null;

  const orbBlock = (
    <View style={styles.stage}>
      <Animated.View style={[styles.hero, heroStyle]} pointerEvents="none">
        <Animated.View style={[styles.orbWrap, orbShell]}>
          <ThinkingOrb state="breathing" size={180} speed={1.25} />
        </Animated.View>
      </Animated.View>
      <View style={styles.statusLabel}>
        <TextSkimmer text={statusLabel} />
      </View>
    </View>
  );

  return (
    <Animated.View entering={FadeIn.duration(260)} exiting={FadeOut.duration(200)} style={styles.root}>
      <View style={[styles.bgLayer, { paddingTop: insets.top, paddingBottom: dockClear }]}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Voice</Text>
          <Pressable
            onPress={() => {
              impact('light');
              onStopSession();
            }}
            style={styles.closeBtn}
            accessibilityLabel="Close voice session">
            <Ionicons name="close" size={20} color={Colors.dark.textMute} />
          </Pressable>
        </View>

        {stageOpen ? (
          <View style={styles.stageOpen}>
            <View style={styles.stageCenter}>{orbBlock}</View>
            {userText ? (
              <Animated.Text
                entering={FadeIn.duration(200)}
                style={styles.liveWords}
                numberOfLines={6}>
                {userText}
              </Animated.Text>
            ) : null}
          </View>
        ) : (
          <>
            {orbBlock}
            {showTurn ? (
              <ScrollView
                ref={scrollRef}
                style={styles.scroll}
                contentContainerStyle={styles.scrollContent}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled">
                <TurnColumn
                  userText={userText}
                  timeline={timeline}
                  live={phase === 'processing'}
                  assistantText={assistantText}
                  awaitingReply={awaitingReply}
                  route={liveRoute}
                  showRoute={Boolean(liveRoute) && (busy || Boolean(assistantText))}
                />
              </ScrollView>
            ) : null}
          </>
        )}
      </View>
    </Animated.View>
  );
}

function TurnColumn({
  userText,
  timeline,
  live,
  assistantText,
  awaitingReply,
  route,
  showRoute,
}: {
  userText: string;
  timeline: TraceStep[];
  live: boolean;
  assistantText: string;
  awaitingReply: boolean;
  route?: { name: string; reason: string } | null;
  showRoute: boolean;
}) {
  return (
    <View style={styles.turn}>
      <Animated.View entering={FadeInDown.duration(280)}>
        <Text style={styles.youText}>{userText}</Text>
      </Animated.View>

      {timeline.length ? (
        <Animated.View entering={FadeInDown.delay(50).duration(240)} style={styles.steps}>
          {timeline.map((step, i) => {
            const active = live && i === timeline.length - 1;
            return (
              <View key={step.id} style={styles.step}>
                {active ? (
                  <TextSkimmer text={step.title} />
                ) : (
                  <Text style={styles.stepTitle} numberOfLines={1}>
                    {step.title}
                  </Text>
                )}
              </View>
            );
          })}
        </Animated.View>
      ) : null}

      {assistantText || awaitingReply ? (
        <Animated.View entering={FadeInDown.delay(90).duration(280)} style={styles.replyBlock}>
          {assistantText ? (
            <Text style={styles.replyText}>{assistantText}</Text>
          ) : (
            <TextSkimmer text="Writing reply" />
          )}
          {showRoute && route ? (
            <Text style={styles.routeMeta} numberOfLines={1}>
              {route.name}
              {route.reason ? ` · ${route.reason}` : ''}
            </Text>
          ) : null}
        </Animated.View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFill,
    zIndex: 40,
    backgroundColor: Colors.dark.bg,
  },
  bgLayer: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  headerTitle: {
    ...Type.title,
    color: Colors.dark.text,
  },
  closeBtn: {
    position: 'absolute',
    right: 16,
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.dark.surfaceHover,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  stageOpen: {
    flex: 1,
  },
  stageCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: 36,
  },
  stage: {
    alignItems: 'center',
    paddingHorizontal: 28,
    gap: 8,
  },
  hero: {
    width: 260,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusLabel: {
    alignItems: 'center',
    paddingHorizontal: 12,
    minHeight: 18,
  },
  liveWords: {
    ...Type.title,
    color: Colors.dark.text,
    textAlign: 'center',
    lineHeight: 26,
    position: 'absolute',
    left: 28,
    right: 28,
    top: '62%',
  },
  scroll: { flex: 1 },
  scrollContent: {
    paddingHorizontal: 28,
    paddingTop: 20,
    paddingBottom: 28,
  },
  turn: {
    gap: 16,
  },
  youText: {
    ...Type.body,
    color: Colors.dark.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
  },
  steps: {
    alignItems: 'center',
    gap: 6,
  },
  step: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: Colors.dark.surface,
    borderWidth: 1,
    borderColor: Colors.dark.ring,
  },
  stepTitle: {
    ...Type.meta,
    color: Colors.dark.textMute,
  },
  replyBlock: {
    gap: 8,
    alignItems: 'center',
  },
  replyText: {
    ...Type.body,
    color: Colors.dark.text,
    textAlign: 'center',
    lineHeight: 24,
  },
  routeMeta: {
    ...Type.meta,
    color: Colors.dark.textMute,
    textAlign: 'center',
  },
});
