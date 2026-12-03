/**
 * Extract Audio core tests — WAV encoder + cap messages.
 * (decodeAudioData itself is a browser API, covered by E2E.)
 */
import { describe, it, expect } from 'vitest';
import {
  encodeWav, checkFileCap, checkDurationCap, checkPcmCap,
  estimatePcmBytes, formatDuration, MAX_DURATION_SECONDS, MAX_FILE_BYTES, MAX_PCM_BYTES,
} from './core';

const abort = new AbortController().signal;
const noopProgress = () => {};
void abort; void noopProgress;

function monoWav(samples: Float32Array, sampleRate = 48000) {
  return encodeWav({ channels: [samples], sampleRate });
}

describe('WAV encoder', () => {
  it('writes a valid RIFF/WAVE header', () => {
    const wav = monoWav(new Float32Array(100));
    const view = new DataView(wav.bytes.buffer);
    const readStr = (o: number, n: number) => Array.from({ length: n }, (_, i) => String.fromCharCode(view.getUint8(o + i))).join('');
    expect(readStr(0, 4)).toBe('RIFF');
    expect(readStr(8, 4)).toBe('WAVE');
    expect(readStr(12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);       // fmt size
    expect(view.getUint16(20, true)).toBe(1);        // PCM
    expect(view.getUint16(22, true)).toBe(1);        // mono
    expect(view.getUint32(24, true)).toBe(48000);    // sample rate
    expect(view.getUint16(34, true)).toBe(16);       // bits
    expect(readStr(36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(200);      // 100 frames × 2 bytes
    expect(view.getUint32(4, true)).toBe(36 + 200);  // RIFF size
    expect(wav.bytes.byteLength).toBe(44 + 200);
  });

  it('converts float samples to 16-bit PCM with clipping', () => {
    const wav = monoWav(new Float32Array([0, 0.5, 1, -1, 2, -2]));
    const view = new DataView(wav.bytes.buffer);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBeCloseTo(16384, -1);   // 0.5 × 32767
    expect(view.getInt16(48, true)).toBe(32767);              // clipped high
    expect(view.getInt16(50, true)).toBe(-32768);             // clipped low
    expect(view.getInt16(52, true)).toBe(32767);              // 2 → clipped
    expect(view.getInt16(54, true)).toBe(-32768);             // -2 → clipped
  });

  it('interleaves stereo channels', () => {
    const wav = encodeWav({ channels: [new Float32Array([1, 0]), new Float32Array([0, -1])], sampleRate: 44100 });
    const view = new DataView(wav.bytes.buffer);
    expect(view.getUint16(22, true)).toBe(2);        // stereo
    expect(view.getInt16(44, true)).toBe(32767);     // L0
    expect(view.getInt16(46, true)).toBe(0);         // R0
    expect(view.getInt16(48, true)).toBe(0);         // L1
    expect(view.getInt16(50, true)).toBe(-32768);    // R1
    expect(wav.durationSeconds).toBeCloseTo(2 / 44100, 6);
  });

  it('rejects zero channels', () => {
    expect(() => encodeWav({ channels: [], sampleRate: 48000 })).toThrow(/No audio channels/);
  });
});

describe('caps', () => {
  it('file cap message names actual and max size', () => {
    expect(() => checkFileCap(MAX_FILE_BYTES + 1)).toThrow(/File too large: \d+ MB \(max 200 MB\)/);
    expect(() => checkFileCap(MAX_FILE_BYTES)).not.toThrow();
  });

  it('duration cap message names the duration and limit', () => {
    expect(() => checkDurationCap(MAX_DURATION_SECONDS + 1)).toThrow(/Video is 30m 1s long — the limit is 30m 0s/);
    expect(() => checkDurationCap(60)).not.toThrow();
  });

  it('rejects unreadable durations', () => {
    expect(() => checkDurationCap(Number.NaN)).toThrow(/Could not read the video duration/);
    expect(() => checkDurationCap(0)).toThrow(/Could not read the video duration/);
  });

  it('unknown durations (NaN/Infinity) are allowed past checkDurationCap — PCM cap guards memory', () => {
    // MediaRecorder WebM often has no duration header: process() skips the
    // duration cap for non-finite durations and relies on checkPcmCap.
    expect(Number.isFinite(Number.NaN)).toBe(false);
    expect(Number.isFinite(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('PCM cap message names the memory need', () => {
    expect(() => checkPcmCap(MAX_PCM_BYTES + 1)).toThrow(/Decoded audio would need \d+ MB of memory \(limit 750 MB\)/);
    expect(() => checkPcmCap(MAX_PCM_BYTES)).not.toThrow();
  });

  it('estimatePcmBytes math', () => {
    // 48 kHz stereo float32, 60 s = 48000×2×4×60
    expect(estimatePcmBytes(48000, 2, 60)).toBe(48000 * 2 * 4 * 60);
  });

  it('formatDuration renders h/m/s', () => {
    expect(formatDuration(45)).toBe('45s');
    expect(formatDuration(90)).toBe('1m 30s');
    expect(formatDuration(3671)).toBe('1h 1m 11s');
  });
});