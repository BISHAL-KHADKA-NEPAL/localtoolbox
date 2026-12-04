<!--
  FileShell — File in → File out
  Used for: compress, resize, convert, hash-file, extract-audio, trim-video
  Features: drag-drop, per-file progress + cancel, worker processing,
            OPFS-backed saving for large outputs.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { FileToolMeta, FileProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';
  import { saveOutput, downloadSavedOutput, type SavedOutput } from '@/lib/core/opfs';

  interface Props {
    meta: FileToolMeta;
  }

  let { meta }: Props = $props();

  interface ItemState {
    file: File;
    progress: number;
    stage?: string;
    saved?: SavedOutput;
    error?: string;
  }

  let items = $state<ItemState[]>([]);
  let processing = $state(false);
  let processFn: FileProcessFn | null = null;
  let controller: AbortController | null = null;

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as FileProcessFn | undefined ?? null;
    if (!processFn) {
      console.error(`No process function found for ${meta.category}/${meta.slug}`);
    }
  });

  function mimeAllowed(type: string, name: string): boolean {
    return meta.config.accept.some((pattern) => {
      // Extension patterns (e.g. ".docx") match on the file name — some
      // formats are easier to express as extensions, and the copy stays human.
      if (pattern.startsWith('.')) return name.toLowerCase().endsWith(pattern.toLowerCase());
      if (pattern.endsWith('/*')) return type.startsWith(pattern.slice(0, -1));
      return type === pattern;
    });
  }

  function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function addFiles(newFiles: File[]): void {
    for (const file of newFiles) {
      if (!mimeAllowed(file.type, file.name)) {
        alert(`File type not allowed: ${file.type || 'unknown'} (accepted: ${meta.config.accept.join(', ')})`);
        continue;
      }
      if (file.size > meta.config.maxFileSize) {
        alert(`File too large: ${formatBytes(file.size)} (max ${formatBytes(meta.config.maxFileSize)})`);
        continue;
      }
      if (items.length >= meta.config.maxFiles) {
        alert(`Maximum ${meta.config.maxFiles} file${meta.config.maxFiles === 1 ? '' : 's'} allowed`);
        break;
      }
      items = [...items, { file, progress: 0 }];
    }
  }

  function handleDrop(event: DragEvent): void {
    event.preventDefault();
    addFiles(Array.from(event.dataTransfer?.files || []));
  }

  function handleFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files) addFiles(Array.from(input.files));
    input.value = '';
  }

  function removeItem(index: number): void {
    items = items.filter((_, i) => i !== index);
  }

  function clearAll(): void {
    if (processing) return;
    items = [];
  }

  async function processAll(): Promise<void> {
    if (!processFn || processing) return;
    processing = true;
    controller = new AbortController();
    try {
      for (let i = 0; i < items.length; i++) {
        if (controller.signal.aborted) break;
        const item = items[i];
        items[i] = { ...item, progress: 0, stage: undefined, error: undefined, saved: undefined };
        try {
          const result = await processFn({
            file: item.file,
            options: getOptions(),
            signal: controller.signal,
            onProgress: (p, stage) => {
              items = items.map((it, idx) => (idx === i ? { ...it, progress: p, stage } : it));
            },
          });
          const meta = (result.meta ?? {}) as Record<string, unknown>;
          const outName = typeof meta.outputName === 'string' && meta.outputName
            ? meta.outputName
            : `${item.file.name.replace(/\.[^.]+$/, '')}-output.${extFromMime(result.mime)}`;
          const saved = await saveOutput(result.blob, outName);
          items = items.map((it, idx) => (idx === i ? { ...it, progress: 1, saved } : it));
        } catch (e) {
          const aborted = e instanceof DOMException && e.name === 'AbortError';
          items = items.map((it, idx) =>
            idx === i
              ? { ...it, error: aborted ? 'Cancelled' : e instanceof Error ? e.message : 'Processing failed' }
              : it,
          );
        }
      }
    } finally {
      processing = false;
      controller = null;
    }
  }

  function cancelProcessing(): void {
    controller?.abort();
  }

  function getOptions(): Record<string, unknown> {
    const opts: Record<string, unknown> = {};
    for (const opt of meta.config.options) opts[opt.key] = optionValues[opt.key];
    return opts;
  }

  function extFromMime(mime: string): string {
    if (mime === 'image/jpeg') return 'jpg';
    if (mime === 'application/pdf') return 'pdf';
    return mime.split('/')[1]?.replace('jpeg', 'jpg') || 'bin';
  }

  let optionValues = $state<Record<string, unknown>>({});
  onMount(() => {
    for (const opt of meta.config.options) optionValues[opt.key] = opt.default;
  });

  let busy = $derived(processing);
  let hasResults = $derived(items.some((it) => it.saved));
</script>

<div class="file-shell">
  <section class="dropzone" ondragenter={(e) => e.preventDefault()} ondragover={(e) => e.preventDefault()} ondrop={handleDrop}>
    <input type="file" id="file-input" multiple={meta.config.maxFiles > 1} accept={meta.config.accept.join(',')} onchange={handleFileSelect} class="visually-hidden" />
    <label for="file-input" class="dropzone-label">
      <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
        <polyline points="17 8 12 3 7 8" />
        <line x1="12" y1="3" x2="12" y2="15" />
      </svg>
      <p>Drag &amp; drop {meta.config.maxFiles === 1 ? 'a file' : 'files'} here, or <span class="btn-link">browse</span></p>
      <p class="hint">Accepts: {meta.config.accept.join(', ')} • Max: {formatBytes(meta.config.maxFileSize)} each • Up to {meta.config.maxFiles} file{meta.config.maxFiles === 1 ? '' : 's'}</p>
    </label>
  </section>

  {#if items.length > 0}
    <section class="file-list">
      {#each items as item, i}
        <article class="file-item">
          <div class="file-info">
            <strong>{item.file.name}</strong>
            <span>{formatBytes(item.file.size)} • {item.file.type || 'unknown'}</span>
          </div>
          <div class="file-progress">
            {#if busy && !item.saved && !item.error}
              <progress value={item.progress} max="1" aria-label="Processing progress"></progress>
              <span class="progress-label">{item.stage || 'Processing'} {Math.round(item.progress * 100)}%</span>
              <button onclick={cancelProcessing} class="secondary">Cancel</button>
            {:else if item.error}
              <span class="error" role="alert">{item.error}</span>
              <button onclick={() => removeItem(i)} class="secondary">Remove</button>
            {:else if item.saved}
              <button onclick={() => item.saved && downloadSavedOutput(item.saved, item.file.type)}>Download</button>
              {#if item.saved.opfs}
                <span class="hint">Saved to browser storage (large file)</span>
              {/if}
              <button onclick={() => removeItem(i)} class="secondary">Remove</button>
            {:else}
              <span class="hint">Queued</span>
              <button onclick={() => removeItem(i)} class="secondary">Remove</button>
            {/if}
          </div>
        </article>
      {/each}
      <div class="batch-actions">
        {#if busy}
          <button onclick={cancelProcessing} class="secondary">Cancel all</button>
        {:else}
          <button onclick={processAll} disabled={items.length === 0 || !processFn}>Process</button>
          <button onclick={clearAll} class="secondary" disabled={items.length === 0}>Clear</button>
        {/if}
      </div>
    </section>
  {/if}

  {#if meta.config.options.length > 0}
    <aside class="options-panel">
      <h3>Options</h3>
      {#each meta.config.options as opt}
        <div class="option">
          <!-- booleans carry their own checkbox label; a second label here would duplicate the text -->
          {#if opt.type !== 'boolean'}<label for={opt.key}>{opt.label}</label>{/if}
          {#if opt.type === 'range'}
            <input type="range" id={opt.key} min={opt.min} max={opt.max} step={opt.step || 1} bind:value={optionValues[opt.key]} />
            <output>{optionValues[opt.key]}</output>
          {:else if opt.type === 'select'}
            <select id={opt.key} bind:value={optionValues[opt.key]}>
              {#each opt.options as o}
                <option value={o.value}>{o.label}</option>
              {/each}
            </select>
          {:else if opt.type === 'boolean'}
            <label class="checkbox"><input type="checkbox" id={opt.key} bind:checked={optionValues[opt.key]} /> {opt.label}</label>
          {:else if opt.type === 'text'}
            <input type="text" id={opt.key} placeholder={opt.placeholder} bind:value={optionValues[opt.key]} />
          {:else if opt.type === 'color'}
            <input type="color" id={opt.key} bind:value={optionValues[opt.key]} />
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
  .file-progress { display: flex; align-items: center; gap: 0.75rem; white-space: nowrap; flex-wrap: wrap; }
  .file-progress progress { width: 120px; height: 6px; }
  .progress-label { font-size: 0.8rem; color: var(--color-muted, #666); }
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