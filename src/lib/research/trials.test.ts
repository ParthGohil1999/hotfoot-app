import { describe, expect, it } from 'vitest';
import { exactAnswer, firstChunkClock, readPcmFixture } from './trials';

function wave() {
  const bytes = new Uint8Array(48);
  const view = new DataView(bytes.buffer);
  for (const [offset, marker] of [[0, 'RIFF'], [8, 'WAVE'], [12, 'fmt '], [36, 'data']] as const) {
    [...marker].forEach((ch, index) => { bytes[offset + index] = ch.charCodeAt(0); });
  }
  view.setUint32(4, 40, true);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16000, true);
  view.setUint32(28, 32000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(40, 4, true);
  view.setInt16(44, -32768, true);
  view.setInt16(46, 16384, true);
  return bytes;
}

describe('research fixture helpers', () => {
  it('distinguishes an exact answer from a number embedded in a longer wrong answer', () => {
    expect(exactAnswer('  Blue. ', 'blue')).toBe(true);
    expect(exactAnswer('430', '43')).toBe(false);
    expect(exactAnswer('It is not 43.', '43')).toBe(false);
  });

  it('uses first nonempty JS chunk only', () => {
    let t = 20;
    const clock = firstChunkClock(10, () => t);
    clock.accept('');
    expect(clock.elapsed).toBeNull();
    clock.accept('a group of tokens');
    t = 80;
    clock.accept('another group');
    expect(clock.elapsed).toBe(10);
  });

  it('reads canonical PCM16 with sample alignment', () => {
    expect([...readPcmFixture(wave())]).toEqual([-1, 0.5]);
    const backing = new Uint8Array(60);
    backing.set(wave(), 4);
    expect([...readPcmFixture(backing.subarray(4, 52))]).toEqual([-1, 0.5]);
  });

  it('rejects invalid rate, truncated header and malformed chunk sizes', () => {
    const wrongRate = wave();
    new DataView(wrongRate.buffer).setUint32(24, 44100, true);
    expect(() => readPcmFixture(wrongRate)).toThrow('canonical WAV');
    expect(() => readPcmFixture(wave().subarray(0, 12))).toThrow('canonical WAV');
    const wrongLength = wave();
    new DataView(wrongLength.buffer).setUint32(40, 6, true);
    expect(() => readPcmFixture(wrongLength)).toThrow('canonical WAV');
  });
});
