/**
 * OPFS support for large outputs.
 *
 * Non-programmer summary: for big result files we store the output in the
 * browser's private file storage (Origin Private File System) instead of
 * holding it in memory, then stream it to disk when the user clicks Save.
 */

/** Outputs larger than this go through OPFS (64 MB) */
export const OPFS_THRESHOLD_BYTES = 64 * 1024 * 1024;

/** Decide (pure, unit-testable) whether an output should use OPFS */
export function shouldUseOPFS(sizeBytes: number, available: boolean): boolean {
  return available && sizeBytes > OPFS_THRESHOLD_BYTES;
}

/** Feature-detect OPFS + writable file streams */
export function isOPFSAvailable(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.storage?.getDirectory === 'function' &&
    typeof FileSystemFileHandle !== 'undefined' &&
    typeof FileSystemFileHandle.prototype?.createWritable === 'function'
  );
}

export interface SavedOutput {
  /** Direct download URL (object URL) — null when stored in OPFS */
  url: string | null;
  /** True when written to OPFS (retrieve with readOPFSOutput) */
  opfs: boolean;
  name: string;
}

const OUTPUT_DIR = 'tool-outputs';

/** Write a blob into OPFS under tool-outputs/<name> */
export async function writeToOPFS(name: string, blob: Blob): Promise<void> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(OUTPUT_DIR, { create: true });
  const handle = await dir.getFileHandle(name, { create: true });
  const writable = await handle.createWritable();
  await blob.stream().pipeTo(writable);
}

/** Read back a previously-written OPFS output as a File */
export async function readOPFSOutput(name: string): Promise<File> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(OUTPUT_DIR);
  const handle = await dir.getFileHandle(name);
  const file = await handle.getFile();
  return file;
}

/** List stored OPFS outputs (for a future "recent outputs" UI) */
export async function listOPFSOutputs(): Promise<string[]> {
  const root = await navigator.storage.getDirectory();
  const dir = await root.getDirectoryHandle(OUTPUT_DIR, { create: true });
  const names: string[] = [];
  for await (const [name] of (dir as unknown as AsyncIterable<[string]>)) {
    names.push(name);
  }
  return names;
}

/**
 * Prepare an output for the user: small outputs → direct object URL;
 * large outputs → OPFS (streamed back at download time).
 */
export async function saveOutput(blob: Blob, name: string): Promise<SavedOutput> {
  if (shouldUseOPFS(blob.size, isOPFSAvailable())) {
    await writeToOPFS(name, blob);
    return { url: null, opfs: true, name };
  }
  return { url: URL.createObjectURL(blob), opfs: false, name };
}

/** Trigger a browser download for a saved output (works for both paths) */
export async function downloadSavedOutput(saved: SavedOutput, mime: string): Promise<void> {
  let url = saved.url;
  let objectUrl: string | null = null;
  if (!url) {
    const file = await readOPFSOutput(saved.name);
    objectUrl = URL.createObjectURL(file);
    url = objectUrl;
  }
  const a = document.createElement('a');
  a.href = url;
  a.download = saved.name;
  a.click();
  if (objectUrl) URL.revokeObjectURL(objectUrl);
}