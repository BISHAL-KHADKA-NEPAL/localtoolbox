<!--
  BatchShell — Multiple files → Single output
  Used for: merge PDFs, extract frames → ZIP, images to PDF
  Features: drag-drop with reorder, combined progress, single download
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { BatchToolMeta, BatchProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';

  interface Props {
    meta: BatchToolMeta;
  }

  let { meta }: Props = $props();

  let files = $state<File[]>([]);
  let processing = $state(false);
  let progress = $state(0);
  let result: Blob | null = $state(null);
  let error = $state<string | null>(null);
  let processFn: BatchProcessFn | null = null;

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as BatchProcessFn | undefined ?? null;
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
    }
  }

  function removeFile(index: number) {
    files = files.filter((_, i) => i !== index);
  }

  function moveFile(index: number, direction: number) {
    const newIndex = index + direction;
    if (newIndex < 0 || newIndex >= files.length) return;
    files = [...files];
    [files[index], files[newIndex]] = [files[newIndex], files[index]];
  }

  async function processBatch() {
    if (!processFn || files.length === 0 || processing) return;
    processing = true;
    progress = 0;
    error = null;
    result = null;
    try {
      const controller = new AbortController();
      const res = await processFn({
        files,
        options: getOptions(),
        signal: controller.signal,
        onProgress: (p) => { progress = p; },
      });
      if (res.mode === 'single' && res.blob) {
        result = res.blob;
      } else if (res.mode === 'many' && res.results[0]?.blob) {
        result = res.results[0].blob;
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Processing failed';
    } finally {
      processing = false;
      progress = 1;
    }
  }

  function getOptions() {
    const opts: Record<string, unknown> = {};
    for (const opt of meta.config.options) opts[opt.key] = opt.default;
    return opts;
  }

  function downloadResult() {
    if (!result) return;
    const name = meta.config.outputNameTemplate.replace('{date}', new Date().toISOString().split('T')[0]);
    const url = URL.createObjectURL(result);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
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

  function clearAll() {
    files = [];
    result = null;
    error = null;
    progress = 0;
  }
</script>

<div class="batch-shell">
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
      <header class="list-header">
        <h3>{files.length} file{files.length !== 1 ? 's' : ''} ready {meta.config.allowReorder ? '(drag to reorder)' : ''}</h3>
      </header>
      <ol class="files">
        {#each files as file, i}
          <li class="file-item">
            <span class="drag-handle" aria-label="Drag to reorder">⋮⋮</span>
            <div class="file-info">
              <strong>{file.name}</strong>
              <span>{formatBytes(file.size)}</span>
            </div>
            <button onclick={() => removeFile(i)} aria-label="Remove {file.name}" class="icon-btn">✕</button>
          </li>
        {/each}
      </ol>
      <div class="batch-actions">
        <button onclick={processBatch} disabled={processing || files.length === 0}>
          {processing ? `Processing… ${Math.round(progress * 100)}%` : 'Process &amp; Download'}
        </button>
        <button onclick={clearAll} class="secondary" disabled={processing}>Clear All</button>
      </div>
      {#if processing}
        <progress value={progress} max="1" class="overall-progress" aria-label="Overall progress"></progress>
      {/if}
      {#if error}
        <p class="error" role="alert">Error: {error}</p>
      {/if}
      {#if result && !processing}
        <button onclick={downloadResult} class="download-btn">Download Result</button>
      {/if}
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
  .batch-shell { display: grid; grid-template-columns: 1fr; gap: 1.5rem; }
  @media (min-width: 768px) { .batch-shell { grid-template-columns: 1fr 280px; } }
  .dropzone { border: 2px dashed var(--color-border, #ccc); border-radius: 8px; padding: 3rem 1.5rem; text-align: center; background: var(--color-bg, white); transition: border-color 0.2s, background 0.2s; }
  .dropzone:hover, .dropzone:focus-within { border-color: var(--color-primary, #0066cc); background: var(--color-bg-hover, #f0f7ff); }
  .dropzone-label { display: flex; flex-direction: column; gap: 0.5rem; cursor: pointer; color: var(--color-text, #333); }
  .dropzone svg { color: var(--color-muted, #999); margin: 0 auto; }
  .btn-link { color: var(--color-primary, #0066cc); text-decoration: underline; cursor: pointer; }
  .hint { font-size: 0.8rem; color: var(--color-muted, #999); margin: 0; }
  .file-list { display: flex; flex-direction: column; gap: 0.5rem; }
  .list-header h3 { margin: 0 0 0.5rem; font-size: 1rem; color: var(--color-muted, #666); }
  .files { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: 0.25rem; max-height: 400px; overflow-y: auto; }
  .file-item { display: grid; grid-template-columns: auto 1fr auto; gap: 0.75rem; align-items: center; padding: 0.75rem 1rem; border: 1px solid var(--color-border, #ddd); border-radius: 6px; background: var(--color-bg, white); }
  .drag-handle { color: var(--color-muted, #999); cursor: grab; padding: 0.25rem; user-select: none; }
  .drag-handle:active { cursor: grabbing; }
  .file-info { display: flex; flex-direction: column; gap: 0.125rem; min-width: 0; }
  .file-info strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .file-info span { font-size: 0.8rem; color: var(--color-muted, #666); }
  .icon-btn { background: none; border: none; padding: 0.25rem; cursor: pointer; color: var(--color-muted, #666); font-size: 1rem; line-height: 1; }
  .icon-btn:hover { color: var(--color-error, #dc2626); }
  .batch-actions { display: flex; gap: 0.5rem; justify-content: flex-end; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--color-border, #ddd); }
  .overall-progress { width: 100%; height: 6px; margin-top: 0.5rem; }
  .download-btn { width: 100%; padding: 0.75rem; font-size: 1rem; font-weight: 600; background: var(--color-primary, #0066cc); color: white; border: none; border-radius: 4px; cursor: pointer; }
  .download-btn:hover { opacity: 0.9; }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; margin: 0.5rem 0 0; }
  .options-panel { border: 1px solid var(--color-border, #ddd); border-radius: 6px; padding: 1rem; background: var(--color-bg, white); height: fit-content; }
  .options-panel h3 { margin: 0 0 1rem; font-size: 1rem; }
  .option { margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
  .option label { font-weight: 500; font-size: 0.875rem; }
  .option input[type="range"] { width: 100%; }
  .option output { font-size: 0.75rem; color: var(--color-muted, #666); }
  .option .help { font-size: 0.75rem; color: var(--color-muted, #666); }
  .checkbox { display: flex; align-items: center; gap: 0.5rem; font-weight: normal; cursor: pointer; }
  button { padding: 0.5rem 1rem; border: 1px solid var(--color-border, #ddd); border-radius: 4px; background: var(--color-bg, white); color: var(--color-text, #111); cursor: pointer; font-size: 0.875rem; }
  button:hover:not(:disabled) { background: var(--color-bg-hover, #f5f5f5); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.secondary { background: transparent; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>