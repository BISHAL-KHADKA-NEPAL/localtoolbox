<!--
  PageShell — page-thumbnail grid with drag-and-drop reordering (5th shell).
  pdf.js renders thumbnails lazily (IntersectionObserver, capped); pages beyond
  the cap show numbered placeholders (still reorderable). Pointer-based
  dragging (setPointerCapture), ↑/↓ buttons as fallback. Apply rebuilds the
  PDF via pdf-lib in the worker.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { PagesToolMeta, FileProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';

  interface Props {
    meta: PagesToolMeta;
  }

  let { meta }: Props = $props();

  interface Tile {
    /** original 1-based page number (stable id) */
    page: number;
    /** rendered thumbnail data URL; null until lazily rendered */
    thumb: string | null;
  }

  const THUMB_CAP = meta.config.thumbCap ?? 100;
  const THUMB_WIDTH = meta.config.thumbnailWidth ?? 120;

  let file: File | null = $state(null);
  let tiles = $state<Tile[]>([]);
  let error = $state<string | null>(null);
  let loadingThumbs = $state(false);
  let processing = $state(false);
  let resultName = $state<string | null>(null);
  let savedUrl = $state<string | null>(null);
  let processFn: FileProcessFn | null = null;

  // drag state
  let dragFrom = $state<number | null>(null);   // index being dragged
  let dragOver = $state<number | null>(null);   // index currently hovered

  let pdfjsDoc: import('pdfjs-dist').PDFDocumentProxy | null = null;
  let renderedCount = 0;
  let observer: IntersectionObserver | null = null;

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as FileProcessFn | undefined ?? null;
  });

  function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }

  function mimeAllowed(type: string, name: string): boolean {
    return meta.config.accept.some((pattern) => {
      // Extension patterns (".pdf") match on the file name.
      if (pattern.startsWith('.')) return name.toLowerCase().endsWith(pattern.toLowerCase());
      if (pattern.endsWith('/*')) return type.startsWith(pattern.slice(0, -1));
      return type === pattern;
    });
  }

  function handleDrop(event: DragEvent): void {
    event.preventDefault();
    const dropped = event.dataTransfer?.files?.[0];
    if (dropped) addFile(dropped);
  }

  function handleFileSelect(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.[0]) addFile(input.files[0]);
    input.value = '';
  }

  async function addFile(f: File): Promise<void> {
    error = null;
    resultName = null;
    savedUrl = null;
    tiles = [];

    if (!mimeAllowed(f.type, f.name)) {
      error = `File type not allowed: ${f.type || 'unknown'} (accepted: ${meta.config.accept.join(', ')})`;
      return;
    }
    if (f.size > meta.config.maxFileSize) {
      error = `File too large: ${formatBytes(f.size)} (max ${formatBytes(meta.config.maxFileSize)})`;
      return;
    }

    file = f;

    try {
      // pdf.js is a lazy page chunk; worker + fonts + cmaps are local (/pdfjs/)
      const pdfjs = await import('pdfjs-dist');
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
      const data = new Uint8Array(await f.arrayBuffer());
      pdfjsDoc = await pdfjs.getDocument({
        data,
        // Condition from CVE-2024-4367: font compilers must not build eval paths
        isEvalSupported: false,
      }).promise;

      tiles = Array.from({ length: pdfjsDoc.numPages }, (_, i) => ({ page: i + 1, thumb: null }));
      setupLazyRendering();
    } catch (e) {
      error = e instanceof Error ? e.message : 'Could not open the PDF';
    }
  }

  function setupLazyRendering(): void {
    observer?.disconnect();
    observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const idx = Number((entry.target as HTMLElement).dataset.tileIndex);
          if (!Number.isNaN(idx)) void renderThumb(idx);
          observer?.unobserve(entry.target);
        }
      }
    }, { rootMargin: '200px' });

    requestAnimationFrame(() => {
      document.querySelectorAll<HTMLElement>('[data-tile-index]').forEach((el) => observer!.observe(el));
    });
  }

  let renderQueue: Promise<void> = Promise.resolve();

  async function renderThumb(index: number): Promise<void> {
    const tile = tiles[index];
    if (!tile || tile.thumb || !pdfjsDoc) return;
    if (renderedCount >= THUMB_CAP) return; // cap: placeholder stays
    renderedCount++;

    // serialize renders to avoid pdf.js worker overload
    renderQueue = renderQueue.then(async () => {
      if (!pdfjsDoc || signal_tile_gone(index)) return;
      try {
        const page = await pdfjsDoc.getPage(tile.page);
        const base = page.getViewport({ scale: 1 });
        const scale = THUMB_WIDTH / base.width;
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const ctx = canvas.getContext('2d')!;
        await page.render({ canvasContext: ctx, viewport, isEvalSupported: false } as Parameters<typeof page.render>[0]).promise;
        const url = canvas.toDataURL('image/png');
        tiles = tiles.map((t, i) => (i === index && !t.thumb ? { ...t, thumb: url } : t));
        page.cleanup();
      } catch {
        // thumbnail failure is non-fatal — placeholder remains
      }
    });
    await renderQueue;
  }

  // tiles is reassigned on reorder; index-based lookup stays valid because
  // order changes rewrite the whole array in one assignment
  function signal_tile_gone(index: number): boolean {
    return index < 0 || index >= tiles.length;
  }

  function moveTile(from: number, to: number): void {
    if (from === to || from < 0 || to < 0 || from >= tiles.length || to >= tiles.length) return;
    const next = [...tiles];
    const [moved] = next.splice(from, 1);
    next.splice(to, 0, moved);
    tiles = next;
  }

  function moveButton(index: number, direction: number): void {
    moveTile(index, index + direction);
  }

  /* Pointer-based dragging (not HTML5 DnD) — condition from the shell proposal */
  function onHandlePointerDown(event: PointerEvent, index: number): void {
    event.preventDefault();
    dragFrom = index;
    dragOver = index;
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function onHandlePointerMove(event: PointerEvent): void {
    if (dragFrom === null) return;
    const el = document.elementFromPoint(event.clientX, event.clientY)?.closest('[data-tile-index]') as HTMLElement | null;
    if (el) dragOver = Number(el.dataset.tileIndex);
  }

  function onHandlePointerUp(): void {
    if (dragFrom !== null && dragOver !== null && dragFrom !== dragOver) {
      moveTile(dragFrom, dragOver);
    }
    dragFrom = null;
    dragOver = null;
  }

  async function applyOrder(): Promise<void> {
    if (!processFn || !file || processing) return;
    processing = true;
    error = null;
    savedUrl = null;
    try {
      const order = tiles.map((t) => t.page);
      const controller = new AbortController();
      const res = await processFn({
        file,
        options: { order },
        signal: controller.signal,
        onProgress: () => {},
      });
      resultName = typeof res.meta?.outputName === 'string' ? res.meta.outputName : `${file.name.replace(/\.[^.]+$/, '')}-reordered.pdf`;
      savedUrl = URL.createObjectURL(res.blob);
    } catch (e) {
      error = e instanceof Error ? e.message : 'Reorder failed';
    } finally {
      processing = false;
    }
  }

  function downloadResult(): void {
    if (!savedUrl || !resultName) return;
    const a = document.createElement('a');
    a.href = savedUrl;
    a.download = resultName;
    a.click();
  }

  function clearAll(): void {
    if (processing) return;
    file = null;
    tiles = [];
    pdfjsDoc?.destroy();
    pdfjsDoc = null;
    renderedCount = 0;
    savedUrl = null;
    resultName = null;
    error = null;
    observer?.disconnect();
    observer = null;
  }
</script>

<div class="page-shell">
  {#if !file}
    <section class="dropzone" ondragenter={(e) => e.preventDefault()} ondragover={(e) => e.preventDefault()} ondrop={handleDrop}>
      <input type="file" id="file-input" accept={meta.config.accept.join(',')} onchange={handleFileSelect} class="visually-hidden" />
      <label for="file-input" class="dropzone-label">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
          <polyline points="17 8 12 3 7 8" />
          <line x1="12" y1="3" x2="12" y2="15" />
        </svg>
        <p>Drag &amp; drop a PDF here, or <span class="btn-link">browse</span></p>
        <p class="hint">Max: {formatBytes(meta.config.maxFileSize)} • thumbnails render lazily (first {THUMB_CAP} pages)</p>
      </label>
    </section>
  {:else}
    <section class="grid-section">
      <header class="grid-header">
        <h3>{tiles.length} page{tiles.length !== 1 ? 's' : ''} — drag the ⠿ handle, or use ↑/↓</h3>
      </header>
      <ol class="page-grid" role="list">
        {#each tiles as tile, i (tile.page)}
          <li
            class="page-tile"
            class:dragging={dragFrom === i}
            class:drop-target={dragFrom !== null && dragOver === i && dragFrom !== i}
            data-tile-index={i}
          >
            <span
              class="drag-handle"
              role="button"
              tabindex="0"
              aria-label="Drag handle for page {tile.page}"
              onpointerdown={(e) => onHandlePointerDown(e, i)}
              onpointermove={onHandlePointerMove}
              onpointerup={onHandlePointerUp}
              onpointercancel={onHandlePointerUp}
            >⠿</span>
            <div class="thumb">
              {#if tile.thumb}
                <img src={tile.thumb} alt="Page {tile.page} thumbnail" />
              {:else}
                <div class="thumb-placeholder" aria-label="Page {tile.page}">
                  <span class="page-number">{tile.page}</span>
                  {#if renderedCount >= THUMB_CAP}
                    <span class="cap-note">preview cap</span>
                  {/if}
                </div>
              {/if}
            </div>
            <div class="tile-actions">
              <span class="tile-label">Page {tile.page}</span>
              <span class="reorder-btns">
                <button onclick={() => moveButton(i, -1)} disabled={i === 0 || processing} aria-label="Move page {tile.page} up" data-move="{tile.page}-up">↑</button>
                <button onclick={() => moveButton(i, 1)} disabled={i === tiles.length - 1 || processing} aria-label="Move page {tile.page} down" data-move="{tile.page}-down">↓</button>
              </span>
            </div>
          </li>
        {/each}
      </ol>

      <div class="apply-actions">
        {#if processing}
          <span class="hint" aria-live="polite">Reordering…</span>
        {:else}
          <button onclick={applyOrder} class="primary" disabled={tiles.length === 0}>Apply order</button>
          <button onclick={clearAll} class="secondary">Clear</button>
        {/if}
      </div>
      {#if savedUrl && !processing}
        <button onclick={downloadResult} class="download-btn">Download {resultName}</button>
      {/if}
      {#if error}
        <p class="error" role="alert">Error: {error}</p>
      {/if}
    </section>
  {/if}
</div>

<style>
  .page-shell { display: flex; flex-direction: column; gap: 1rem; }
  .dropzone { border: 2px dashed var(--color-border, #ccc); border-radius: 8px; padding: 3rem 1.5rem; text-align: center; background: var(--color-bg, white); }
  .dropzone:hover, .dropzone:focus-within { border-color: var(--color-primary, #0066cc); background: var(--color-bg-hover, #f0f7ff); }
  .dropzone-label { display: flex; flex-direction: column; gap: 0.5rem; cursor: pointer; color: var(--color-text, #333); }
  .dropzone svg { color: var(--color-muted, #999); margin: 0 auto; }
  .btn-link { color: var(--color-primary, #0066cc); text-decoration: underline; cursor: pointer; }
  .hint { font-size: 0.8rem; color: var(--color-muted, #999); margin: 0; }
  .grid-header h3 { margin: 0 0 0.5rem; font-size: 1rem; color: var(--color-muted, #666); }
  /* Phone: three thumbnails per row so a page strip stays inside one
     screen-height — two wide columns pushed the third page below the
     fold, which made the grid unusable for dragging on a phone. */
  .page-grid { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.5rem; }
  @media (min-width: 600px) { .page-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 0.75rem; } }
  .page-tile { border: 1px solid var(--color-border, #ddd); border-radius: 8px; padding: 0.5rem; background: var(--color-bg, white); display: flex; flex-direction: column; gap: 0.375rem; transition: border-color 0.15s, box-shadow 0.15s; }
  .page-tile.dragging { opacity: 0.4; border-style: dashed; }
  .page-tile.drop-target { border-color: var(--color-primary, #0066cc); box-shadow: 0 0 0 2px var(--color-primary, #0066cc); }
  .drag-handle { cursor: grab; user-select: none; text-align: center; color: var(--color-muted, #999); font-size: 1.1rem; touch-action: none; border-radius: 4px; padding: 0.1rem 0; }
  .drag-handle:active { cursor: grabbing; }
  .thumb { aspect-ratio: 3 / 4; background: var(--color-bg-code, #fafafa); border-radius: 4px; overflow: hidden; display: flex; align-items: center; justify-content: center; }
  .thumb img { width: 100%; height: 100%; object-fit: contain; }
  .thumb-placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; color: var(--color-muted, #999); height: 100%; }
  .thumb-placeholder .page-number { font-size: 1.5rem; font-weight: 600; }
  .cap-note { font-size: 0.65rem; }
  .tile-actions { display: flex; align-items: center; justify-content: space-between; }
  .tile-label { font-size: 0.75rem; color: var(--color-muted, #666); }
  .reorder-btns { display: flex; gap: 0.25rem; }
  .reorder-btns button { padding: 0.125rem 0.5rem; font-size: 0.8rem; }

  /* Narrow tiles: stack the label over a full-width move-button pair. */
  @media (max-width: 599px) {
    .page-tile { padding: 0.375rem; gap: 0.25rem; }
    .drag-handle { font-size: 0.95rem; }
    .tile-actions { flex-direction: column; align-items: stretch; gap: 0.25rem; }
    .tile-label { font-size: 0.6875rem; text-align: center; }
    .reorder-btns { display: grid; grid-template-columns: 1fr 1fr; gap: 0.25rem; }
    .reorder-btns button { padding: 0.25rem 0; font-size: 0.75rem; }
  }
  .apply-actions { display: flex; gap: 0.5rem; align-items: center; margin-top: 0.5rem; }
  button { padding: 0.5rem 1rem; border: 1px solid var(--color-border, #ddd); border-radius: 4px; background: var(--color-bg, white); color: var(--color-text, #111); cursor: pointer; font-size: 0.875rem; }
  button:hover:not(:disabled) { background: var(--color-bg-hover, #f5f5f5); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.primary { background: var(--color-primary, #0066cc); color: white; border-color: var(--color-primary, #0066cc); }
  button.secondary { background: transparent; }
  .download-btn { align-self: flex-start; padding: 0.75rem 1.5rem; font-weight: 600; background: var(--color-primary, #0066cc); color: white; border: none; border-radius: 4px; cursor: pointer; }
  .download-btn:hover { opacity: 0.9; }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; margin: 0; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
</style>