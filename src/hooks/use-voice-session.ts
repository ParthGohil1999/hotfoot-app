import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert } from 'react-native';
import type { AudioRecorder } from 'expo-audio';

import type { OrbState } from '@/components/thinking-orb';
import { getInferenceEngine } from '@/lib/inference';
import {
  ChatModelNeedError,
  setVoiceSessionActive,
} from '@/lib/models/load';
import type { StoredMessage } from '@/lib/storage/chats';
import { VoiceSttCapture } from '@/lib/voice/stt-stream';
import { VoiceSessionController } from '@/lib/voice/session';
import {
  cancelSpeech as cancelPlayback,
  prepareTts,
  speakSentences,
} from '@/lib/voice/tts-playback';
import type { SendOpts, VoicePhase } from '@/lib/voice/types';

type PendingSend = {
  images?: string[];
  files?: { uri: string; name?: string; mime?: string }[];
};

type Args = {
  recorder: AudioRecorder;
  hasModel: boolean;
  voiceAvailable: boolean;
  getPending: () => PendingSend;
  send: (
    content: string,
    imagePaths?: string[],
    echoUser?: boolean,
    historyBase?: StoredMessage[],
    files?: { uri: string; name?: string; mime?: string }[],
    forceFlowId?: string,
    opts?: SendOpts,
  ) => Promise<string | undefined>;
  needModelAlert: (err: ChatModelNeedError) => void;
  setOrb: (orb: OrbState) => void;
  paused: boolean;
};

export function useVoiceSession({
  recorder,
  hasModel,
  voiceAvailable,
  getPending,
  send,
  needModelAlert,
  setOrb,
  paused,
}: Args) {
  const [phase, setPhase] = useState<VoicePhase>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const [lockedTranscript, setLockedTranscript] = useState('');
  const [sessionReply, setSessionReply] = useState('');
  const [sessionKey, setSessionKey] = useState(0);
  const captureRef = useRef<VoiceSttCapture | null>(null);
  const ctrlRef = useRef<VoiceSessionController | null>(null);
  const liveTranscriptRef = useRef('');

  const voiceSessionActive = phase !== 'idle';

  const mapOrb = useCallback(
    (p: VoicePhase) => {
      if (p === 'listening') setOrb('listening');
      else if (p === 'speaking') setOrb('composing');
      else if (p === 'processing') setOrb('working');
      else setOrb('breathing');
    },
    [setOrb],
  );

  useEffect(() => {
    if (!ctrlRef.current) {
      captureRef.current = new VoiceSttCapture(recorder, {
        onPartial: (t) => {
          liveTranscriptRef.current = t;
          setLiveTranscript(t);
          ctrlRef.current?.notifyTranscriptPartial(t);
        },
        onSpeechActivity: () => ctrlRef.current?.notifySpeechActivity(),
      });
      ctrlRef.current = new VoiceSessionController({
        onPhase: (p, meta) => {
          setPhase(p);
          if (meta?.transcript) setLockedTranscript(meta.transcript);
          if (p === 'listening') {
            setLockedTranscript('');
            setSessionReply('');
          }
          mapOrb(p);
        },
        onTranscriptPartial: (t) => {
          liveTranscriptRef.current = t;
          setLiveTranscript(t);
        },
        onStartListening: async () => {
          try {
            await captureRef.current!.start();
          } catch (e) {
            if (e instanceof ChatModelNeedError) needModelAlert(e);
            throw e;
          }
        },
        onStopListening: async () => captureRef.current!.stop(),
        onProcessUtterance: async (transcript) => {
          const { images, files } = getPending();
          const reply = await send(
            transcript,
            images?.length ? images : undefined,
            true,
            undefined,
            files,
            undefined,
            { voiceTurn: true },
          );
          if (!reply?.trim()) return null;
          setSessionReply(reply);
          ctrlRef.current?.beginSpeaking();
          await prepareTts();
          await speakSentences(reply);
          return reply;
        },
        onSpeak: async (text) => {
          await speakSentences(text);
        },
        onCancelSpeech: () => cancelPlayback(),
        onError: (msg) => {
          if (msg.includes('speech-to-text') || msg.includes('Whisper') || msg.includes('STT')) {
            needModelAlert(new ChatModelNeedError('stt', true));
            return;
          }
          Alert.alert('Voice', msg);
        },
      });
    }
  }, [recorder, send, getPending, mapOrb, needModelAlert]);

  useEffect(() => {
    if (paused && ctrlRef.current?.isActive()) {
      ctrlRef.current.pause();
    } else if (!paused && ctrlRef.current?.isActive() && phase === 'listening') {
      void ctrlRef.current.resume();
    }
  }, [paused, phase]);

  const startVoiceSession = useCallback(async () => {
    if (!hasModel) return;
    if (!voiceAvailable) {
      Alert.alert('Voice', 'Voice mode requires a development build with ExecuTorch.');
      return;
    }
    try {
      setSessionKey((k) => k + 1);
      setLockedTranscript('');
      setSessionReply('');
      setVoiceSessionActive(true);
      await ctrlRef.current!.start();
    } catch (e) {
      setVoiceSessionActive(false);
      if (e instanceof ChatModelNeedError) needModelAlert(e);
      else Alert.alert('Voice', e instanceof Error ? e.message : String(e));
    }
  }, [hasModel, voiceAvailable, needModelAlert]);

  const stopVoiceSession = useCallback(async () => {
    setVoiceSessionActive(false);
    cancelPlayback();
    await captureRef.current?.cancel();
    await ctrlRef.current?.stop();
    liveTranscriptRef.current = '';
    setLiveTranscript('');
    setLockedTranscript('');
    setSessionReply('');
    setOrb('breathing');
  }, [setOrb]);

  const cancelSpeechOnly = useCallback(async () => {
    await ctrlRef.current?.cancelSpeech();
  }, []);

  const finishUtterance = useCallback(async () => {
    await ctrlRef.current?.finishUtterance();
  }, []);

  const deliverReply = useCallback(async (text: string) => {
    await ctrlRef.current?.deliverExternalReply(text);
  }, []);

  const interruptForTextSend = useCallback(async () => {
    if (phase === 'listening') {
      ctrlRef.current?.pause();
      await captureRef.current?.cancel();
    }
  }, [phase]);

  useEffect(() => {
    return () => {
      setVoiceSessionActive(false);
      void captureRef.current?.cancel();
      void ctrlRef.current?.stop();
    };
  }, []);

  return {
    phase,
    liveTranscript,
    lockedTranscript,
    sessionReply,
    sessionKey,
    voiceSessionActive,
    startVoiceSession,
    stopVoiceSession,
    cancelSpeechOnly,
    finishUtterance,
    deliverReply,
    interruptForTextSend,
  };
}

export function isVoiceNativeAvailable(): boolean {
  return getInferenceEngine().isNativeAvailable;
}
