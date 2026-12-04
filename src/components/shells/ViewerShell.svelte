<!--
  ViewerShell — open a PDF and read it (7th shell).
  pdf.js renders the current page to a canvas (devicePixelRatio-aware);
  search indexes every page's text items and highlights matches as overlay
  divs; zoom re-renders at a new scale. No server, no worker needed — pdf.js
  runs its own worker from /pdfjs/ (already bundled for PageShell).
-->
<script lang="ts">
  import { onMount, tick } from 'svelte';
  import * as pdfjs from 'pdfjs-dist';
  import type { ViewerToolMeta } from '@/lib/registry';
  import {
    buildPageIndex,
    findMatches,
    itemRect,
    type PageSearchIndex,
    type PdfTextItemBox,
    type Rect,
  } from '@/tools/pdfs/viewer/core';

  interface Props {
    meta: ViewerToolMeta;
  }

  let { meta }: Props = $props();

  interface Match {
    page: number;
    /** distinct item indices touched by this match */
    items: number[];
  }

  let file: File | null = $state(null);
  let error = $state<string | null>(null);
  let loading = $state(false);
  let pageCount = $state(0);
  let currentPage = $state(1);
  let scale = $state(1);
  let rendering = $state(false);

  let searchQuery = $state('');
  let searching = $state(false);
  let matches: Match[] = $state([]);
  let currentMatch = $state(0); // 1-based; 0 = none
  let pageIndexes = new Map<number, PageSearchIndex>();

  let canvas: HTMLCanvasElement | null = $state(null);
  let canvasHost: HTMLDivElement | null = $state(null);
  let pdfDoc: import('pdfjs-dist').PDFDocumentProxy | null = null;
  let renderTask: import('pdfjs-dist').RenderTask | null = null;
  let renderGeneration = 0;
  let searchToken = 0;

  const MIN_SCALE = 0.5;
  const MAX_SCALE = 4;

  onMount(() => {
    return () => {
      try {
        renderTask?.cancel();
        pdfDoc?.destroy?.()?.catch?.(() => {});
      } catch {
        /* best-effort teardown */
      }
    };
  });

  function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i]!;
  }

  function mimeAllowed(type: string, name: string): boolean {
    return meta.config.accept.some((pattern) => {
      if (pattern.startsWith('.')) return name.toLowerCase().endsWith(pattern.toLowerCase());
      if (pattern.endsWith('/*')) return type.startsWith(pattern.slice(0, -1));
      return type === pattern;
    });
  }

  async function addFile(f: File): Promise<void> {
    if (!mimeAllowed(f.type, f.name)) {
      error = `File type not allowed: ${f.name} — this tool opens PDF files`;
      return;
    }
    if (f.size > meta.config.maxFileSize) {
      error = `File too large: ${formatBytes(f.size)} (max ${formatBytes(meta.config.maxFileSize)})`;
      return;
    }
    error = null;
    loading = true;
    file = f;
    try {
      pdfjs.GlobalWorkerOptions.workerSrc = '/pdfjs/pdf.worker.min.mjs';
      const data = new Uint8Array(await f.arrayBuffer());
      pdfDoc = await pdfjs.getDocument({
        data,
        // Condition from CVE-2024-4367: font compilers must not build eval paths
        isEvalSupported: false,
      }).promise;
      pageCount = pdfDoc.numPages;
      matches = [];
      currentMatch = 0;
      pageIndexes.clear();
      scale = 1;
      currentPage = 1;
      await renderCurrent();
    } catch (err) {
      error = err instanceof Error ? err.message : 'Could not open this PDF';
      file = null;
    } finally {
      loading = false;
    }
  }

  function clear(): void {
    try {
      renderTask?.cancel();
      // pdf.js can throw while tearing down (worker already gone etc.) — the
      // UI state must reset regardless, so nothing after this may rely on it.
      pdfDoc?.destroy?.()?.catch?.(() => {});
    } catch {
      /* teardown is best-effort */
    }
    renderTask = null;
    pdfDoc = null;
    file = null;
    pageCount = 0;
    matches = [];
    currentMatch = 0;
    searchQuery = '';
    pageIndexes.clear();
    error = null;
  }

  function goTo(page: number): void {
    const target = Math.min(Math.max(1, Math.round(page)), Math.max(1, pageCount));
    if (target !== currentPage) currentPage = target;
  }

  function zoomBy(factor: number): void {
    scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, Math.round(scale * factor * 100) / 100));
  }

  function fitWidth(): void {
    if (!canvasHost || !pdfDoc) return;
    pdfDoc
      .getPage(currentPage)
      .then((page) => {
        const base = page.getViewport({ scale: 1 });
        const available = canvasHost!.clientWidth - 24;
        scale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, available / base.width));
      })
      .catch((err) => {
        error = err instanceof Error ? err.message : 'Could not measure the page';
      });
  }

  /** Re-render whenever page or zoom changes. */
  $effect(() => {
    void currentPage;
    void scale;
    if (pdfDoc) void renderCurrent();
  });

  async function renderCurrent(): Promise<void> {
    if (!pdfDoc || !canvas) return;
    const generation = ++renderGeneration;
    renderTask?.cancel();
    rendering = true;
    try {
      const page = await pdfDoc.getPage(currentPage);
      if (generation !== renderGeneration) return;
      const cssViewport = page.getViewport({ scale });
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.floor(cssViewport.width * dpr);
      canvas.height = Math.floor(cssViewport.height * dpr);
      canvas.style.width = `${Math.floor(cssViewport.width)}px`;
      canvas.style.height = `${Math.floor(cssViewport.height)}px`;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const task = page.render({
        canvasContext: ctx,
        viewport: cssViewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      renderTask = task;
      await task.promise;
      if (generation !== renderGeneration) return;
      paintHighlights(cssViewport);
    } catch (err) {
      // Cancelled renders are normal during fast paging/zooming.
      if (err instanceof Error && err.name === 'RenderingCancelledException') return;
      error = err instanceof Error ? err.message : 'Rendering failed';
    } finally {
      if (generation === renderGeneration) rendering = false;
    }
  }

  function paintHighlights(cssViewport: import('pdfjs-dist').PageViewport): void {
    const index = pageIndexes.get(currentPage);
    if (!index || matches.length === 0) {
      rects = [];
      return;
    }
    const onThisPage = matches
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m.page === currentPage);
    const out: Rect[] = [];
    for (const { m, i } of onThisPage) {
      for (const itemIndex of m.items) {
        const item = index.items[itemIndex];
        if (!item) continue;
        out.push({ ...itemRect(item, cssViewport.transform, cssViewport.scale), current: i === currentMatch - 1 });
      }
    }
    rects = out;
  }

  let rects: Array<Rect & { current: boolean }> = $state([]); // highlight boxes for the current page (CSS px)

  async function pageItems(pageNumber: number): Promise<PageSearchIndex> {
    const cached = pageIndexes.get(pageNumber);
    if (cached) return cached;
    const page = await pdfDoc!.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items.filter((it): it is PdfTextItemBox => 'str' in it);
    const index = buildPageIndex(pageNumber, items);
    pageIndexes.set(pageNumber, index);
    return index;
  }

  let searchDebounce: ReturnType<typeof setTimeout> | undefined;
  function onSearchInput(): void {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => void runSearch(), 300);
  }

  async function runSearch(): Promise<void> {
    if (!pdfDoc) return;
    const token = ++searchToken;
    const query = searchQuery.trim();
    if (query.length === 0) {
      matches = [];
      currentMatch = 0;
      rects = [];
      return;
    }
    searching = true;
    try {
      const found: Match[] = [];
      for (let p = 1; p <= pageCount; p++) {
        if (token !== searchToken) return; // superseded
        let index: PageSearchIndex;
        try {
          index = await pageItems(p);
        } catch (err) {
          // pdf.js worker hiccup — surface it rather than reporting a silent
          // "no matches", which would be a lie about the document.
          if (token !== searchToken) return;
          error = err instanceof Error ? err.message : 'Search failed';
          searching = false;
          return;
        }
        for (const items of findMatches(index, query)) {
          found.push({ page: p, items });
        }
      }
      if (token !== searchToken) return;
      matches = found;
      if (found.length > 0) {
        currentMatch = 1;
        goTo(found[0]!.page);
        await tick();
        if (token === searchToken) void renderCurrent();
      } else {
        currentMatch = 0;
        rects = [];
      }
    } finally {
      if (token === searchToken) searching = false;
    }
  }

  function stepMatch(direction: 1 | -1): void {
    if (matches.length === 0) return;
    currentMatch = ((currentMatch - 1 + direction + matches.length) % matches.length) + 1;
    const match = matches[currentMatch - 1]!;
    if (match.page !== currentPage) {
      currentPage = match.page;
    } else {
      void renderCurrent();
    }
  }

  function onKeydown(event: KeyboardEvent): void {
    if ((event.target as HTMLElement)?.tagName === 'INPUT') return;
    switch (event.key) {
      case 'ArrowLeft':
      case 'PageUp':
        event.preventDefault();
        goTo(currentPage - 1);
        break;
      case 'ArrowRight':
      case 'PageDown':
      case ' ':
        event.preventDefault();
        goTo(currentPage + 1);
        break;
      case '+':
      case '=':
        event.preventDefault();
        zoomBy(1.25);
        break;
      case '-':
        event.preventDefault();
        zoomBy(0.8);
        break;
      case 'Enter':
        if (matches.length > 0) {
          event.preventDefault();
          stepMatch(1);
        }
        break;
    }
  }

  function onPageInput(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    if (Number.isFinite(value)) goTo(value);
  }
</script>

<div class="viewer-shell" role="application" tabindex="0" onkeydown={onKeydown}>
  {#if !file}
    <label class="dropzone" for="viewer-input" ondragover={(e) => e.preventDefault()} ondrop={(e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (f) void addFile(f); }}>
      <input
        id="viewer-input"
        type="file"
        accept={meta.config.accept.join(',')}
        onchange={(e) => { const f = (e.target as HTMLInputElement).files?.[0]; if (f) void addFile(f); }}
      />
      <p class="dropzone-title">Drag &amp; drop a PDF here, or <span class="browse">browse</span></p>
      <p class="dropzone-hint">Opens on your device • Max: {formatBytes(meta.config.maxFileSize)}</p>
    </label>
    {#if error}<p class="error" role="alert">{error}</p>{/if}
  {:else if loading}
    <!-- Document still opening: no toolbar yet. Letting users interact here
         would let addFile's tail (scale = 1, page = 1) wipe their input. -->
    <div class="opening" role="status">
      <p>Opening {file.name}…</p>
      <p class="dropzone-hint">Rendered locally with pdf.js — nothing is uploaded</p>
    </div>
  {:else}
    <div class="toolbar">
      <div class="group" aria-label="Page navigation">
        <button type="button" onclick={() => goTo(currentPage - 1)} disabled={currentPage <= 1} aria-label="Previous page">◀</button>
        <input
          class="page-input"
          type="number"
          min="1"
          max={pageCount}
          value={currentPage}
          onchange={onPageInput}
          aria-label="Page number"
        />
        <span class="page-count">/ {pageCount}</span>
        <button type="button" onclick={() => goTo(currentPage + 1)} disabled={currentPage >= pageCount} aria-label="Next page">▶</button>
      </div>

      <div class="group" aria-label="Zoom">
        <button type="button" onclick={() => zoomBy(0.8)} aria-label="Zoom out" disabled={scale <= MIN_SCALE}>−</button>
        <span class="zoom-value">{Math.round(scale * 100)}%</span>
        <button type="button" onclick={() => zoomBy(1.25)} aria-label="Zoom in" disabled={scale >= MAX_SCALE}>+</button>
        <button type="button" class="ghost" onclick={fitWidth}>Fit width</button>
        <button type="button" class="ghost" onclick={() => (scale = 1)}>100%</button>
      </div>

      <div class="group search" aria-label="Search document">
        <input
          type="search"
          placeholder="Search in document…"
          bind:value={searchQuery}
          oninput={onSearchInput}
          onkeydown={(e) => { if (e.key === 'Enter') { e.preventDefault(); stepMatch(1); } }}
          aria-label="Search in document"
        />
        {#if searching}
          <span class="search-status">Searching…</span>
        {:else if searchQuery.trim()}
          <span class="search-status">
            {matches.length === 0 ? 'No matches' : `${currentMatch} of ${matches.length}`}
          </span>
          <button type="button" onclick={() => stepMatch(-1)} disabled={matches.length === 0} aria-label="Previous match">↑</button>
          <button type="button" onclick={() => stepMatch(1)} disabled={matches.length === 0} aria-label="Next match">↓</button>
        {/if}
      </div>

      <button type="button" class="ghost close" onclick={clear}>Close</button>
    </div>

    {#if error}<p class="error" role="alert">{error}</p>{/if}

    <div class="canvas-host" bind:this={canvasHost}>
      <div class="canvas-stack">
        <canvas bind:this={canvas} aria-label={`Page ${currentPage} of ${pageCount}`} role="img"></canvas>
        {#each rects as rect}
          <div
            class="highlight"
            class:current={rect.current}
            style="left:{rect.x}px; top:{rect.y}px; width:{rect.width}px; height:{rect.height}px;"
          ></div>
        {/each}
        {#if rendering}<div class="rendering">Rendering…</div>{/if}
      </div>
    </div>
  {/if}
</div>

<style>
  .viewer-shell { outline: none; }
  .dropzone {
    display: block; padding: var(--space-16) var(--space-6); text-align: center;
    border: 2px dashed var(--line-strong); border-radius: var(--radius-lg);
    cursor: pointer; background: var(--surface);
  }
  .dropzone:hover, .dropzone:focus-within { border-color: var(--accent); }
  .dropzone input { position: absolute; width: 1px; height: 1px; opacity: 0; }
  .dropzone-title { font-size: var(--text-lg); margin-bottom: var(--space-2); }
  .browse { color: var(--accent-ink); text-decoration: underline; }
  .dropzone-hint { font-size: var(--text-sm); color: var(--ink-muted); }

  .toolbar {
    display: flex; flex-wrap: wrap; gap: var(--space-3); align-items: center;
    padding: var(--space-3); margin-bottom: var(--space-4);
    border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface);
  }
  .group { display: flex; align-items: center; gap: var(--space-2); }
  .toolbar button {
    min-width: 2.25rem; padding: 0.35rem 0.6rem;
    border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--surface-2); color: var(--ink); cursor: pointer; font-size: var(--text-sm);
  }
  .toolbar button:hover:not(:disabled) { border-color: var(--accent); }
  .toolbar button:disabled { opacity: 0.45; cursor: not-allowed; }
  .toolbar button.ghost { background: transparent; }
  .page-input {
    width: 4rem; text-align: center; padding: 0.35rem;
    border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--surface); color: var(--ink);
  }
  .page-count, .zoom-value, .search-status {
    font-size: var(--text-sm); color: var(--ink-muted); white-space: nowrap;
  }
  .search { flex: 1; min-width: 240px; }
  .search input {
    flex: 1; min-width: 140px; padding: 0.35rem 0.6rem;
    border: 1px solid var(--line); border-radius: var(--radius);
    background: var(--surface); color: var(--ink);
  }
  .close { margin-left: auto; }

  .canvas-host {
    overflow: auto; border: 1px solid var(--line); border-radius: var(--radius-lg);
    background: var(--surface-3); padding: var(--space-3); text-align: center;
    max-height: 80vh;
  }
  .canvas-stack { position: relative; display: inline-block; }
  canvas { display: block; box-shadow: 0 2px 12px rgba(0, 0, 0, 0.25); }
  .highlight {
    position: absolute; background: rgba(255, 213, 79, 0.45);
    border-radius: 2px; pointer-events: none;
  }
  .highlight.current { background: rgba(255, 152, 0, 0.6); outline: 2px solid rgba(255, 152, 0, 0.9); }
  .rendering {
    position: absolute; inset: 0; display: grid; place-items: center;
    color: var(--ink-muted); font-size: var(--text-sm);
  }
  .opening {
    padding: var(--space-16) var(--space-6); text-align: center;
    border: 1px solid var(--line); border-radius: var(--radius-lg); background: var(--surface);
  }
  .error { color: var(--danger); font-size: var(--text-sm); margin-top: var(--space-2); }
</style>
