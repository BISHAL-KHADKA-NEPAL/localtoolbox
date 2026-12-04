<!--
  BatchShell — Multiple files → Single output OR Many-to-many
  Features: drag-drop with reorder (↑/↓ buttons when allowReorder), per-file
  progress, per-file error messages (from result meta), single download,
  OPFS-backed saving for large outputs.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { BatchToolMeta, BatchProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';
  import { saveOutput, downloadSavedOutput, type SavedOutput } from '@/lib/core/opfs';

  interface Props {
    meta: BatchToolMeta;
  }

  let { meta }: Props = $props();

  interface FileError {
    name: string;
    reason: string;
  }

  let files = $state<File[]>([]);
  let processing = $state(false);
  let progress = $state(0);
  let progressStage = $state<string | null>(null);
  let currentFile = $state<number | null>(null);
  let totalFiles = $state<number | null>(null);
  let result: Blob | null = $state(null);
  let resultSaved: SavedOutput | null = $state(null);
  let resultMeta: Record<string, unknown> | null = $state(null);
  let error = $state<string | null>(null);
  let processFn: BatchProcessFn | null = null;
  let controller: AbortController | null = null;
  let optionValues = $state<Record<string, unknown>>({});

  onMount(() => {
    for (const opt of meta.config.options) optionValues[opt.key] = opt.default;
  });

  let fileErrors = $derived<FileError[]>(
    (resultMeta?.fileErrors as FileError[] | undefined) || [],
  );
  let mergedFiles = $derived<{ name: string; pages?: number }[]>(
    (resultMeta?.mergedFiles as { name: string; pages?: number }[] | undefined) || [],
  );

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as BatchProcessFn | undefined ?? null;
  });

  function mimeAllowed(type: string, name: string): boolean {
    return meta.config.accept.some((pattern) => {
      if (pattern.endsWith('/*')) return type.startsWith(pattern.slice(0, -1));
      return type === pattern || name.toLowerCase().endsWith(pattern.replace('*', ''));
    });
  }

  function handleDrop(event: DragEvent) {
    event.preventDefault();
    addFiles(Array.from(event.dataTransfer?.files || []));
  }

  function handleFileSelect(event: Event) {
    const input = event.target as HTMLInputElement;
    if (input.files) addFiles(Array.from(input.files));
    input.value = '';
  }

  function addFiles(newFiles: File[]) {
    for (const file of newFiles) {
      if (!mimeAllowed(file.type, file.name)) {
        alert(`File type not allowed: ${file.name} (${file.type || 'unknown type'})`);
        continue;
      }
      if (file.size > meta.config.maxFileSize) {
        alert(`File too large: ${file.name} (${formatBytes(file.size)}, max ${formatBytes(meta.config.maxFileSize)})`);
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
    progressStage = null;
    currentFile = null;
    totalFiles = null;
    error = null;
    result = null;
    resultSaved = null;
    resultMeta = null;
    controller = new AbortController();
    try {
      const res = await processFn({
        files,
        options: getOptions(),
        signal: controller.signal,
        onProgress: (p, stage, cur, total) => {
          progress = p;
          progressStage = stage ?? null;
          currentFile = cur ?? null;
          totalFiles = total ?? null;
        },
      });
      if (res.mode === 'single' && res.blob) {
        result = res.blob;
        resultMeta = (res.meta as Record<string, unknown>) ?? null;
        resultSaved = await saveOutput(res.blob, outputName());
      } else if (res.mode === 'many' && res.results[0]?.blob) {
        result = res.results[0].blob;
        resultMeta = (res.meta as Record<string, unknown>) ?? null;
        resultSaved = await saveOutput(res.results[0].blob, outputName());
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Processing failed';
    } finally {
      processing = false;
      controller = null;
    }
  }

  function cancelProcessing() {
    controller?.abort();
  }

  function outputName(): string {
    return meta.config.outputNameTemplate.replace('{date}', new Date().toISOString().split('T')[0]);
  }

  function getOptions() {
    const opts: Record<string, unknown> = {};
    for (const opt of meta.config.options) opts[opt.key] = opt.default;
    return opts;
  }

  function formatBytes(bytes: number) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function clearAll() {
    if (processing) return;
    files = [];
    result = null;
    resultSaved = null;
    resultMeta = null;
    error = null;
  }
</script>

<div class="batch-shell">
  <section class="dropzone" ondragenter={(e) => e.preventDefault()} ondragover={(e) => e.preventDefault()} ondrop={handleDrop}>
    <input type="file" id="file-input" multiple={meta.config.maxFiles > 1} accept={meta.config.accept.join(',')} onchange={handleFileSelect} class="visually-hidden" />
    <label for="file-input" class="dropzone-label">
      <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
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
        <h3>{files.length} file{files.length !== 1 ? 's' : ''} ready{meta.config.allowReorder ? ' — use ↑/↓ to reorder' : ''}</h3>
      </header>
      <ol class="files">
        {#each files as file, i}
          <li class="file-item" data-filename={file.name}>
            {#if meta.config.allowReorder}
              <span class="reorder">
                <button onclick={() => moveFile(i, -1)} disabled={i === 0 || processing} aria-label="Move {file.name} up" class="icon-btn">↑</button>
                <button onclick={() => moveFile(i, 1)} disabled={i === files.length - 1 || processing} aria-label="Move {file.name} down" class="icon-btn">↓</button>
              </span>
            {:else}
              <span class="order-index">{i + 1}</span>
            {/if}
            <div class="file-info">
              <strong>{file.name}</strong>
              <span>{formatBytes(file.size)}</span>
            </div>
            <button onclick={() => removeFile(i)} disabled={processing} aria-label="Remove {file.name}" class="icon-btn">✕</button>
          </li>
        {/each}
      </ol>

      <div class="batch-actions">
        {#if processing}
          <button onclick={cancelProcessing} class="secondary">Cancel</button>
          <span class="progress-label" aria-live="polite">
            {progressStage || 'Processing'}{currentFile ? ` — file ${currentFile}/${totalFiles}` : ''} {Math.round(progress * 100)}%
          </span>
        {:else}
          <button onclick={processBatch} disabled={files.length === 0 || !processFn}>Process</button>
          <button onclick={clearAll} class="secondary" disabled={files.length === 0}>Clear</button>
        {/if}
      </div>
      {#if processing}
        <progress value={progress} max="1" class="overall-progress" aria-label="Overall progress"></progress>
      {/if}
      {#if error}
        <p class="error" role="alert">Error: {error}</p>
      {/if}
      {#if result && resultSaved && !processing}
        <button onclick={() => resultSaved && downloadSavedOutput(resultSaved, 'application/pdf')} class="download-btn">
          Download merged file
        </button>
        {#if resultSaved.opfs}
          <p class="hint">Large output saved to browser storage — it will stream back on download.</p>
        {/if}
      {/if}
      {#if fileErrors.length > 0 && !processing}
        <div class="file-errors" role="status">
          <h4>Skipped files</h4>
          <ul>
            {#each fileErrors as fe}
              <li><strong>{fe.name}</strong> — {fe.reason}</li>
            {/each}
          </ul>
        </div>
      {/if}
      {#if mergedFiles.length > 0 && !processing}
        <p class="hint merge-summary">
          Merged {mergedFiles.length} file{mergedFiles.length !== 1 ? 's' : ''}{resultMeta?.pageCount ? ` — ${resultMeta.pageCount} page${resultMeta.pageCount !== 1 ? 's' : ''}` : ''}.
        </p>
      {/if}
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
  .file-item { display: grid; grid-template-columns: auto 1fr auto; gap: 0.75rem; align-items: center; padding: 0.5rem 0.75rem; border: 1px solid var(--color-border, #ddd); border-radius: 6px; background: var(--color-bg, white); }
  .reorder { display: flex; flex-direction: column; gap: 0.125rem; }
  .order-index { color: var(--color-muted, #999); font-size: 0.75rem; width: 2.5rem; text-align: center; }
  .file-info { display: flex; flex-direction: column; gap: 0.125rem; min-width: 0; }
  .file-info strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-size: 0.875rem; }
  .file-info span { font-size: 0.75rem; color: var(--color-muted, #666); }
  .icon-btn { background: none; border: none; padding: 0.2rem 0.4rem; cursor: pointer; color: var(--color-muted, #666); font-size: 0.85rem; line-height: 1; border-radius: 4px; }
  .icon-btn:hover:not(:disabled) { color: var(--color-text, #111); background: var(--color-bg-hover, #f0f0f0); }
  .icon-btn:disabled { opacity: 0.35; cursor: not-allowed; }
  .batch-actions { display: flex; gap: 0.5rem; justify-content: flex-end; align-items: center; margin-top: 1rem; padding-top: 1rem; border-top: 1px solid var(--color-border, #ddd); flex-wrap: wrap; }
  .progress-label { font-size: 0.85rem; color: var(--color-muted, #666); }
  .overall-progress { width: 100%; height: 6px; margin-top: 0.5rem; }
  .download-btn { width: 100%; padding: 0.75rem; font-size: 1rem; font-weight: 600; background: var(--color-primary, #0066cc); color: white; border: none; border-radius: 4px; cursor: pointer; margin-top: 0.5rem; }
  .download-btn:hover { opacity: 0.9; }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; margin: 0.5rem 0 0; }
  .file-errors { border: 1px solid #fecaca; background: #fef2f2; border-radius: 6px; padding: 0.75rem 1rem; margin-top: 0.75rem; }
  .file-errors h4 { margin: 0 0 0.5rem; font-size: 0.875rem; color: #b91c1c; }
  .file-errors ul { margin: 0; padding-left: 1.25rem; }
  .file-errors li { font-size: 0.8rem; color: #7f1d1d; margin: 0.2rem 0; }
  .merge-summary { margin-top: 0.5rem; }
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