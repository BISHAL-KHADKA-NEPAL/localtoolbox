/**
 * Extract Audio from Video (WAV) — main-thread process.
 * Runs on the MAIN THREAD, not in a worker (AudioContext.decodeAudioData is a
 * DOM API; see AGENTS.md). Pipeline:
 *   1. size + duration caps (metadata probe via <video>)
 *   2. AudioContext.decodeAudioData (browser-native decode)
 *   3. pure-JS WAV encode (16-bit PCM)
 */

import type { FileProcessFn } from '@/lib/registry';
import {
  checkFileCap, checkDurationCap, checkPcmCap, estimatePcmBytes, encodeWav,
} from './core';

export const NO_AUDIO_MESSAGE =
  'No audio track found — this video has no audio, or its audio codec is not supported by this browser';

/** Read duration via a <video> metadata probe (DOM required — main thread).
 *  Resolves NaN/Infinity for containers without a duration header
 *  (e.g. MediaRecorder WebM) — callers must treat non-finite as "unknown". */
export function probeDuration(file: File, signal: AbortSignal): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;

    const cleanup = () => {
      video.onloadedmetadata = null;
      video.onerror = null;
      URL.revokeObjectURL(url);
    };
    signal.addEventListener('abort', () => {
      cleanup();
      reject(new DOMException('Operation cancelled', 'AbortError'));
    }, { once: true });

    video.onloadedmetadata = () => {
      const duration = video.duration;
      cleanup();
      resolve(duration);
    };
    video.onerror = () => {
      cleanup();
      // Unknown container — let decodeAudioData produce the definitive
      // "no audio / unsupported codec" message instead of failing here.
      resolve(Number.NaN);
    };
    video.src = url;
  });
}

export const process: FileProcessFn = async ({ file, options, signal, onProgress }) => {
  void options;
  checkFileCap(file.size);

  onProgress(0.05, 'Reading video metadata');
  const duration = await probeDuration(file, signal);
  // Duration cap only applies when the container reports a usable duration
  if (Number.isFinite(duration)) checkDurationCap(duration);
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  onProgress(0.2, 'Decoding audio');
  const arrayBuffer = await file.arrayBuffer();

  // AudioContext is created per-run and closed after decode
  const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) throw new Error('Web Audio API is not available in this browser');
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer);
  } catch {
    throw new Error(NO_AUDIO_MESSAGE);
  } finally {
    void ctx.close();
  }
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  if (decoded.length === 0 || decoded.numberOfChannels === 0) {
    throw new Error(NO_AUDIO_MESSAGE);
  }

  // Memory guard for unknown-duration inputs (e.g. MediaRecorder WebM)
  const pcmBytes = estimatePcmBytes(decoded.sampleRate, decoded.numberOfChannels, decoded.duration);
  checkPcmCap(pcmBytes);

  onProgress(0.7, 'Encoding WAV');
  const channels: Float32Array[] = [];
  for (let ch = 0; ch < decoded.numberOfChannels; ch++) channels.push(decoded.getChannelData(ch));
  const wav = encodeWav({ channels, sampleRate: decoded.sampleRate });
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');

  onProgress(1, 'Done');
  const base = file.name.replace(/\.[^.]+$/, '');
  return {
    blob: wav.blob,
    mime: wav.mime,
    meta: {
      outputName: `${base}.wav`,
      durationSeconds: Math.round(wav.durationSeconds * 100) / 100,
      sampleRate: decoded.sampleRate,
      channels: decoded.numberOfChannels,
      sizeBytes: wav.bytes.byteLength,
    },
  };
};