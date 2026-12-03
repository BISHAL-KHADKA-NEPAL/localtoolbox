/**
 * Compress Image — pure core, runs INSIDE the Web Worker.
 * JPEG  → decode → MozJPEG re-encode (quality/progressive)
 * PNG   → OxiPNG lossless optimise (effort mapped from quality)
 * Abort-safe: checks the signal between every stage.
 */

import { decode as jpegDecode, encode as jpegEncode } from '@jsquash/jpeg';
import { optimise as oxipngOptimise } from '@jsquash/oxipng';

export interface CompressCoreInput {
  readonly buffer: ArrayBuffer;
  readonly mime: string;
  readonly options: Readonly<Record<string, unknown>>;
  readonly signal: AbortSignal;
  readonly onProgress: (progress: number, stage?: string) => void;
}

export interface CompressCoreOutput {
  blob: Blob;
  mime: string;
  meta: Record<string, unknown>;
}

function checkAborted(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('Operation cancelled', 'AbortError');
}

/** Map UI quality (10..95) to OxiPNG optimisation level (1..6) */
export function qualityToOxipngLevel(quality: number): number {
  const q = Math.min(95, Math.max(10, quality));
  if (q >= 80) return 2;
  if (q >= 50) return 4;
  return 6;
}

export async function compressImage({
  buffer,
  mime,
  options,
  signal,
  onProgress,
}: CompressCoreInput): Promise<CompressCoreOutput> {
  const quality = typeof options.quality === 'number' ? options.quality : 60;
  const progressive = options.progressive !== false;
  const originalSize = buffer.byteLength;

  onProgress(0.05, 'Starting');

  if (mime === 'image/jpeg') {
    checkAborted(signal);
    onProgress(0.15, 'Decoding JPEG');
    const imageData = await jpegDecode(buffer);

    checkAborted(signal);
    onProgress(0.45, 'Encoding with MozJPEG');
    const encoded = await jpegEncode(imageData, { quality, progressive });

    checkAborted(signal);
    onProgress(1, 'Done');
    return {
      blob: new Blob([encoded], { type: 'image/jpeg' }),
      mime: 'image/jpeg',
      meta: {
        originalSize,
        compressedSize: encoded.byteLength,
        quality,
        progressive,
        codec: 'mozjpeg',
        width: imageData.width,
        height: imageData.height,
      },
    };
  }

  if (mime === 'image/png') {
    checkAborted(signal);
    onProgress(0.25, 'Optimising with OxiPNG');
    const level = qualityToOxipngLevel(quality);
    const optimised = await oxipngOptimise(buffer, { level, interlace: false, optimiseAlpha: true });

    checkAborted(signal);
    onProgress(1, 'Done');
    return {
      blob: new Blob([optimised], { type: 'image/png' }),
      mime: 'image/png',
      meta: {
        originalSize,
        compressedSize: optimised.byteLength,
        level,
        codec: 'oxipng',
      },
    };
  }

  throw new Error(`Unsupported image type: ${mime}`);
}