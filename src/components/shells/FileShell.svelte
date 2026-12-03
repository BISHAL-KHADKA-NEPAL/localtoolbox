<!--
  FileShell — File in → File out
  Used for: compress, resize, convert, hash-file, extract-audio, trim-video
  Features: drag-drop, progress, streaming to worker, OPFS for large files
-->
<script lang="ts">
  import type { ToolMeta } from '@/lib/registry';
  import { onMount } from 'svelte';

  interface Props {
    meta: ToolMeta & { shell: 'file'; config: import('@/components/shells/types').FileShellConfig };
  }

  let { meta }: Props = $props();

  let files = $state<File[]>([]);
  let processing = $state<Map<string, { progress: number; result?: Blob; error?: string }>>(new Map());
  let processFn: import('@/lib/registry').FileProcessFn | null = null;

  onMount(async () => {
    const mod = await import(`../../../tools/${meta.category}/${meta.slug}/process.ts`);
    processFn = mod.process;
  });

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    const dropped = Array.from(event.dataTransfer?.files || []);
    addFiles(dropped);
  }

  function handleFileSelect(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files) addFiles(Array.from(input.files));
  }

  function addFiles(newFiles: File[]) {
    for (const file of newFiles) {
      if (!meta.config.accept.some((t) => file.type.match(t.replace('*', '.*')))) {
        alert(`File type not allowed: ${file.type}`);
        continue;
      }
      if (file.size > meta.config.maxFileSize) {
        alert(`File too large: ${formatBytes(file.size)} (max ${formatBytes(meta.config.maxFileSize)})`);
        continue;
      }
      if (files.length >= meta.config.maxFiles) {
        alert(`Maximum ${meta.config.maxFiles} files allowed`);
        break;
      }
      files = [...files, file];
      processing.set(file.name, { progress: 0 });
    }
  }

  function removeFile(name: string) {
    files = files.filter((f) => f.name !== name);
    processing.delete(name);
  }

  async function processAll() {
    if (!processFn || files.length === 0) return;
    for (const file of files) {
      processing.set(file.name, { progress: 0 });
      try {
        const controller = new AbortController();
        const result = await processFn({
          input: { files: [file], options: getOptions() },
          signal: controller.signal,
          reportProgress: (p) => {
            processing.set(file.name, { progress: p });
          },
          log: () => {},
        });
        if (result.files[0]?.blob) {
          processing.set(file.name, { progress: 1, result: result.files[0].blob });
        }
      } catch (e) {
        processing.set(file.name, { progress: 1, error: e instanceof Error ? e.message : 'Failed' });
      }
    }
  }

  function getOptions() {
    const opts: Record<string, unknown> = {};
    for (const opt of meta.config.options) opts[opt.key] = opt.default;
    return opts;
  }

  function downloadResult(fileName: string, blob: Blob) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    URL.revokeObjectURL(url);
  }

  function formatBytes(bytes: number) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function getProgress(name: string) {
    return processing.get(name)?.progress ?? 0;
  }

  function getResult(name: string) {
    return processing.get(name)?.result;
  }

  function getError(name: string) {
    return processing.get(name)?.error;
  }
</script>

<div class="file-shell">
  <section class="dropzone" ondragenter={(e) => e.preventDefault()} ondragover={(e) => e.preventDefault()} ondrop={handleDrop}>
    <input type="file" id="file-input" multiple accept={meta.config.accept.join(',')} onchange={handleFileSelect} class="visually-hidden" />
    <label for="file-input" class="dropzone-label">
      <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="17 8 12 3 7 8" />
        <line x1="12" y1="3" x2="12" y2="15" />
      </svg>
      <p>Drag &amp; drop files here, or <span class="btn-link">browse</span></p>
      <p class="hint">Accepts: {meta.config.accept.join(', ')} • Max: {formatBytes(meta.config.maxFileSize)} each • Up to {meta.config.maxFiles} files</p>
    </label>
  </section>

  {#if files.length > 0}
    <section class="file-list">
      {#each files as file}
        <article class="file-item">
          <div class="file-info">
            <strong>{file.name}</strong>
            <span>{formatBytes(file.size)} • {file.type || 'unknown'}</span>
          </div>
          <div class="file-progress">
            {#if getProgress(file.name) < 1}
              <progress value={getProgress(file.name)} max="1" aria-label="Processing progress"></progress>
              <span>{Math.round(getProgress(file.name) * 100)}%</span>
            {:else if getError(file.name)}
              <span class="error" role="alert">Error: {getError(file.name)}</span>
              <button onclick={() => removeFile(file.name)}>Remove</button>
            {:else}
              <button onclick={() => downloadResult(file.name, getResult(file.name)!)}>Download</button>
              <button onclick={() => removeFile(file.name)} class="secondary">Remove</button>
            {/if}
          </div>
        </article>
      {/each}
      <div class="batch-actions">
        <button onclick={processAll} disabled={files.length === 0 || Array.from(processing.values()).some((p) => p.progress > 0 && p.progress < 1)}>
          {Array.from(processing.values()).some((p) => p.progress > 0 && p.progress < 1) ? 'Processing…' : 'Process All'}
        </button>
        <button onclick={() => { files = []; processing.clear(); }} class="secondary">Clear All</button>
      </div>
    </section>
  {/if}

  {#if meta.config.options.length > 0}
    <aside class="options-panel">
      <h3>Options</h3>
      {#each meta.config.options as opt}
        <div class="option">
          <label for={opt.key}>{opt.label}</label>
          {#if opt.type === 'range'}
            <input type="range" id={opt.key} min={opt.min} max={opt.max} step={opt.step || 1} value={opt.default} />
            <output>{opt.default}</output>
          {:else if opt.type === 'select'}
            <select id={opt.key} value={opt.default}>
              {#each opt.options as o}
                <option value={o.value}>{o.label}</option>
              {/each}
            </select>
          {:else if opt.type === 'boolean'}
            <label class="checkbox"><input type="checkbox" id={opt.key} checked={opt.default} /> {opt.label}</label>
          {:else if opt.type === 'text'}
            <input type="text" id={opt.key} placeholder={opt.placeholder} value={opt.default} />
          {:else if opt.type === 'color'}
            <input type="color" id={opt.key} value={opt.default} />
          {/if}
          {#if opt.help}<span class="help">{opt.help}</span>{/if}
        </div>
      {/each}
    </aside>
  {/if}
</div>

<style>
  .file-shell { display: grid; grid-template-columns: 1fr; gap: 1.5rem; }
  @media (min-width: 768px) { .file-shell { grid-template-columns: 1fr 280px; } }
  .dropzone { border: 2px dashed var(--color-border, #ccc); border-radius: 8px; padding: 3rem 1.5rem; text-align: center; background: var(--color-bg, white); transition: border-color 0.2s, background 0.2s; }
  .dropzone:hover, .dropzone:focus-within { border-color: var(--color-primary, #0066cc); background: var(--color-bg-hover, #f0f7ff); }
  .dropzone-label { display: flex; flex-direction: column; gap: 0.5rem; cursor: pointer; color: var(--color-text, #333); }
  .dropzone svg { color: var(--color-muted, #999); margin: 0 auto; }
  .btn-link { color: var(--color-primary, #0066cc); text-decoration: underline; cursor: pointer; }
  .hint { font-size: 0.8rem; color: var(--color-muted, #999); margin: 0; }
  .file-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .file-item { display: grid; grid-template-columns: 1fr auto; gap: 1rem; align-items: center; padding: 1rem; border: 1px solid var(--color-border, #ddd); border-radius: 6px; background: var(--color-bg, white); }
  .file-info { display: flex; flex-direction: column; gap: 0.25rem; min-width: 0; }
  .file-info strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .file-info span { font-size: 0.8rem; color: var(--color-muted, #666); }
  .file-progress { display: flex; align-items: center; gap: 0.75rem; white-space: nowrap; }
  .file-progress progress { width: 120px; height: 6px; }
  .batch-actions { display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--color-border, #ddd); }
  .options-panel { border: 1px solid var(--color-border, #ddd); border-radius: 6px; padding: 1rem; background: var(--color-bg, white); height: fit-content; }
  .options-panel h3 { margin: 0 0 1rem; font-size: 1rem; }
  .option { margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
  .option label { font-weight: 500; font-size: 0.875rem; }
  .option input[type="range"] { width: 100%; }
  .option output { font-size: 0.75rem; color: var(--color-muted, #666); }
  .option .help { font-size: 0.75rem; color: var(--color-muted, #666); }
  .checkbox { display: flex; align-items: center; gap: 0.5rem; font-weight: normal; cursor: pointer; }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; }
  button { padding: 0.5rem 1rem; border: 1px solid var(--color-border, #ddd); border-radius: 4px; background: var(--color-bg, white); color: var(--color-text, #111); cursor: pointer; font-size: 0.875rem; }
  button:hover:not(:disabled) { background: var(--color-bg-hover, #f5f5f5); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.secondary { background: transparent; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>