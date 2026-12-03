import { describe, it, expect } from 'vitest';
import { shouldUseOPFS, OPFS_THRESHOLD_BYTES } from '../../src/lib/core/opfs';

describe('shouldUseOPFS', () => {
  it('routes outputs above the threshold to OPFS when available', () => {
    expect(shouldUseOPFS(OPFS_THRESHOLD_BYTES + 1, true)).toBe(true);
  });

  it('keeps outputs at or below the threshold as object URLs', () => {
    expect(shouldUseOPFS(OPFS_THRESHOLD_BYTES, true)).toBe(false);
    expect(shouldUseOPFS(1024, true)).toBe(false);
    expect(shouldUseOPFS(0, true)).toBe(false);
  });

  it('never uses OPFS when unavailable', () => {
    expect(shouldUseOPFS(OPFS_THRESHOLD_BYTES + 1, false)).toBe(false);
  });
});