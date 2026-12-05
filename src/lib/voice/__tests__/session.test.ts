import { describe, expect, it, vi } from 'vitest';

import { VoiceSessionController, type VoiceSessionCallbacks } from '@/lib/voice/session';

function makeController(overrides: Partial<VoiceSessionCallbacks> = {}) {
  const cb: VoiceSessionCallbacks = {
    onPhase: vi.fn(),
    onTranscriptPartial: vi.fn(),
    onStartListening: vi.fn().mockResolvedValue(undefined),
    onStopListening: vi.fn().mockResolvedValue('hello world'),
    onProcessUtterance: vi.fn().mockResolvedValue('Hi there'),
    onSpeak: vi.fn().mockResolvedValue(undefined),
    onCancelSpeech: vi.fn(),
    onError: vi.fn(),
    ...overrides,
  };
  const ctrl = new VoiceSessionController(cb);
  return { ctrl, cb };
}

describe('VoiceSessionController', () => {
  it('starts in listening phase', async () => {
    const { ctrl, cb } = makeController();
    await ctrl.start();
    expect(ctrl.isActive()).toBe(true);
    expect(cb.onPhase).toHaveBeenCalledWith('listening', undefined);
    expect(cb.onStartListening).toHaveBeenCalled();
  });

  it('processes utterance after manual finish', async () => {
    const onProcessUtterance = vi.fn().mockResolvedValue('Hi there');
    const { ctrl, cb } = makeController({ onProcessUtterance });
    await ctrl.start();
    await ctrl.finishUtterance();
    expect(cb.onStopListening).toHaveBeenCalled();
    expect(onProcessUtterance).toHaveBeenCalledWith('hello world');
    expect(cb.onSpeak).not.toHaveBeenCalled();
  });

  it('returns to listening on empty transcript', async () => {
    const { ctrl, cb } = makeController({
      onStopListening: vi.fn().mockResolvedValue(''),
    });
    await ctrl.start();
    await ctrl.finishUtterance();
    expect(cb.onProcessUtterance).not.toHaveBeenCalled();
    expect(cb.onStartListening).toHaveBeenCalledTimes(2);
  });

  it('stop ends session', async () => {
    const { ctrl, cb } = makeController();
    await ctrl.start();
    await ctrl.stop();
    expect(ctrl.isActive()).toBe(false);
    expect(ctrl.getPhase()).toBe('idle');
    expect(cb.onCancelSpeech).toHaveBeenCalled();
  });

  it('cancelSpeech skips to listening without ending session', async () => {
    let ctrl!: VoiceSessionController;
    const onProcessUtterance = vi.fn(async () => {
      ctrl.beginSpeaking();
      await new Promise((r) => setTimeout(r, 50));
      return 'Hi there';
    });
    const { ctrl: c, cb } = makeController({ onProcessUtterance });
    ctrl = c;
    await ctrl.start();
    const finish = ctrl.finishUtterance();
    await new Promise((r) => setTimeout(r, 15));
    await ctrl.cancelSpeech();
    await finish;
    expect(ctrl.isActive()).toBe(true);
    expect(cb.onCancelSpeech).toHaveBeenCalled();
  });
});
