/**
 * Extract Audio core — pure JS WAV encoder + cap logic.
 * Runs on the MAIN THREAD (AudioContext.decodeAudioData is a DOM API;
 * see AGENTS.md). No worker, no WASM, zero network.
 */

/** Hard limits with clear errors (requested caps) */
export const MAX_DURATION_SECONDS = 30 * 60; // 30 minutes
export const MAX_FILE_BYTES = 200 * 1024 * 1024; // 200 MB
/** Decoded PCM must stay under this (float32 in memory during decode) */
export const MAX_PCM_BYTES = 750 * 1024 * 1024;

export interface WavEncodeInput {
  /** Planar channel data as returned by AudioBuffer.getChannelData */
  readonly channels: readonly Float32Array[];
  readonly sampleRate: number;
}

export interface WavEncodeOutput {
  blob: Blob;
  mime: string;
  bytes: Uint8Array;
  durationSeconds: number;
}

/** Estimated decoded size before encoding (sampleRate × channels × 4 B × s) */
export function estimatePcmBytes(sampleRate: number, channels: number, durationSeconds: number): number {
  return sampleRate * channels * 4 * durationSeconds;
}

export function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}h ${m}m ${sec}s` : m > 0 ? `${m}m ${sec}s` : `${sec}s`;
}

/**
 * Encode interleaved 16-bit PCM WAV (RIFF).
 * Layout: RIFF header (44 bytes) + data. Mono/stereo/multichannel interleaved.
 */
export function encodeWav({ channels, sampleRate }: WavEncodeInput): WavEncodeOutput {
  if (channels.length === 0) throw new Error('No audio channels to encode');
  const numChannels = channels.length;
  const numFrames = channels[0].length;
  const bitsPerSample = 16;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataBytes = numFrames * blockAlign;

  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);            // fmt chunk size
  view.setUint16(20, 1, true);             // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  // Interleave + convert float32 → int16 with clipping
  let offset = 44;
  for (let frame = 0; frame < numFrames; frame++) {
    for (let ch = 0; ch < numChannels; ch++) {
      let sample = channels[ch][frame];
      sample = sample < -1 ? -1 : sample > 1 ? 1 : sample;
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  const durationSeconds = numFrames / sampleRate;
  return {
    blob: new Blob([buffer], { type: 'audio/wav' }),
    mime: 'audio/wav',
    bytes: new Uint8Array(buffer),
    durationSeconds,
  };
}

/** Shared cap checks so process() and tests exercise the same messages */
export function checkFileCap(sizeBytes: number): void {
  if (sizeBytes > MAX_FILE_BYTES) {
    throw new Error(`File too large: ${(sizeBytes / 1024 / 1024).toFixed(0)} MB (max ${MAX_FILE_BYTES / 1024 / 1024} MB)`);
  }
}

export function checkDurationCap(durationSeconds: number): void {
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) {
    throw new Error('Could not read the video duration — the file may be corrupt or incomplete');
  }
  if (durationSeconds > MAX_DURATION_SECONDS) {
    throw new Error(
      `Video is ${formatDuration(durationSeconds)} long — the limit is ${formatDuration(MAX_DURATION_SECONDS)} (decoded audio would need too much memory)`,
    );
  }
}

export function checkPcmCap(pcmBytes: number): void {
  if (pcmBytes > MAX_PCM_BYTES) {
    throw new Error(`Decoded audio would need ${(pcmBytes / 1024 / 1024).toFixed(0)} MB of memory (limit ${MAX_PCM_BYTES / 1024 / 1024} MB) — try a shorter clip`);
  }
}