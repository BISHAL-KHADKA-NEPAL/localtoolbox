import type { FileToolMeta } from '@/lib/registry';

export const meta: FileToolMeta = {
  slug: 'extract-audio',
  category: 'media',
  title: 'Extract Audio from Video (WAV)',
  description:
    'Pull the audio track out of a video and download it as a WAV file, decoded natively by your browser — no uploads, no server. MP3 output is not supported (WAV only). Runs entirely on your device.',
  keywords: ['extract', 'audio', 'video', 'wav', 'sound', 'mp4', 'webm', 'separate'],
  status: 'live',
  shell: 'file',
  version: 1,
  config: {
    accept: ['video/mp4', 'video/webm', 'video/quicktime', 'video/x-matroska'],
    maxFileSize: 200 * 1024 * 1024, // 200 MB — enforced again in-process with a clearer error
    maxFiles: 1,
    outputFormat: 'wav',
    options: [],
  },
  // Runs on the MAIN THREAD (AudioContext.decodeAudioData is a DOM API) — see AGENTS.md
  dependencies: { wasm: [], worker: false, estimatedMemoryMB: 800 },
};