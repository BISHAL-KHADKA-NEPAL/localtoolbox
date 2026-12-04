<!--
  GeneratorShell — Options → Generated asset
  Used for: placeholder images, gradients, QR codes, passwords, color palettes
  Features: live canvas/svg preview, form controls, download
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { GeneratorToolMeta, GeneratorProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';

  interface Props {
    meta: GeneratorToolMeta;
  }

  let { meta }: Props = $props();

  let processing = $state(false);
  let result: Blob | null = $state(null);
  let error = $state<string | null>(null);
  let previewData = $state<string | null>(null); // object URL for image previews
  let previewText = $state<string | null>(null); // raw text for text previews
  let copied = $state(false);
  let resultMeta: Record<string, unknown> | null = $state(null);
  let processFn: GeneratorProcessFn | null = null;

  // Form state for options
  let optionValues = $state<Record<string, unknown>>({});

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as GeneratorProcessFn | undefined ?? null;
    // Initialize with defaults
    for (const opt of meta.config.options) {
      optionValues[opt.key] = opt.default;
    }
    // Generate initial preview
    await generate();
  });

  async function generate() {
    if (!processFn || processing) return;
    processing = true;
    error = null;
    copied = false;
    try {
      const controller = new AbortController();
      const res = await processFn({
        options: { ...optionValues },
        signal: controller.signal,
        onProgress: () => {},
      });
      if (res.blob) {
        result = res.blob;
        resultMeta = (res.meta as Record<string, unknown>) ?? null;
        if (res.mime.startsWith('text/') || res.mime === 'application/json') {
          // Text previews show the content itself, not a blob URL
          previewText = await res.blob.text();
          previewData = null;
        } else {
          previewData = URL.createObjectURL(result);
          previewText = null;
        }
      }
    } catch (e) {
      error = e instanceof Error ? e.message : 'Generation failed';
    } finally {
      processing = false;
    }
  }

  function handleOptionChange(key: string, value: unknown) {
    optionValues = { ...optionValues, [key]: value };
    // Debounced live preview
    clearTimeout((window as any).__genDebounce);
    (window as any).__genDebounce = setTimeout(generate, 300);
  }

  async function copyOutput() {
    if (!previewText) return;
    // Safari fallback mirrors TextShell: selection + hint on failure
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(previewText);
        copied = true;
        setTimeout(() => (copied = false), 2000);
        return;
      } catch {
        /* fall through to selection */
      }
    }
    selectForManualCopy();
  }

  function selectForManualCopy() {
    const el = document.querySelector('.preview-text');
    if (el) {
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
    }
  }

  function downloadResult() {
    if (!result) return;
    const metaName = typeof resultMeta?.outputName === 'string' ? resultMeta.outputName : '';
    const name = metaName || `${meta.slug}-${Date.now()}.${getExtension()}`;
    const url = URL.createObjectURL(result);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getExtension() {
    if (previewText !== null) return 'txt';
    if (previewData?.startsWith('data:image/png')) return 'png';
    if (previewData?.startsWith('data:image/jpeg')) return 'jpg';
    if (previewData?.startsWith('data:image/webp')) return 'webp';
    if (previewData?.startsWith('data:image/svg')) return 'svg';
    return 'bin';
  }
</script>

<div class="generator-shell">
  <section class="preview-area" class:preview-area--text={meta.config.preview === 'text' && previewText !== null}>
    {#if meta.config.preview === 'canvas' || meta.config.preview === 'image'}
      {#if previewData}
        <img src={previewData} alt="Live preview" class="preview-image" />
      {:else}
        <div class="preview-placeholder">Generating preview…</div>
      {/if}
    {:else if meta.config.preview === 'svg'}
      {#if previewData}
        <div class="preview-svg" innerHTML={previewData.replace('data:image/svg+xml,', '')} />
      {:else}
        <div class="preview-placeholder">Generating preview…</div>
      {/if}
    {:else if meta.config.preview === 'text'}
      {#if previewText !== null}
        <pre class="preview-text" data-testid="preview-text">{previewText}</pre>
        <button type="button" class="copy-btn" onclick={copyOutput}>
          {copied ? 'Copied ✓' : 'Copy'}
        </button>
      {:else}
        <div class="preview-placeholder">Generating preview…</div>
      {/if}
    {:else}
      <div class="preview-placeholder">No preview available</div>
    {/if}
  </section>

  <section class="controls">
    <form class="options-form" onsubmit={(e) => { e.preventDefault(); generate(); }}>
      {#each meta.config.options as opt}
        <div class="option">
          <!-- booleans carry their own checkbox label; a second label here would duplicate the text -->
          {#if opt.type !== 'boolean'}<label for={opt.key}>{opt.label}</label>{/if}
          {#if opt.type === 'range'}
            <div class="range-wrapper">
              <input type="range" id={opt.key} min={opt.min} max={opt.max} step={opt.step || 1} value={optionValues[opt.key] as number} oninput={(e) => handleOptionChange(opt.key, Number((e.currentTarget as HTMLInputElement).value))} />
              <output>{optionValues[opt.key]}</output>
            </div>
          {:else if opt.type === 'select'}
            <select id={opt.key} value={optionValues[opt.key] as string} onchange={(e) => handleOptionChange(opt.key, (e.currentTarget as HTMLSelectElement).value)}>
              {#each opt.options as o}
                <option value={o.value}>{o.label}</option>
              {/each}
            </select>
          {:else if opt.type === 'boolean'}
            <label class="checkbox">
              <input type="checkbox" id={opt.key} checked={optionValues[opt.key] as boolean} onchange={(e) => handleOptionChange(opt.key, (e.currentTarget as HTMLInputElement).checked)} />
              {opt.label}
            </label>
          {:else if opt.type === 'text'}
            <input type="text" id={opt.key} placeholder={opt.placeholder} value={optionValues[opt.key] as string} oninput={(e) => handleOptionChange(opt.key, (e.currentTarget as HTMLInputElement).value)} />
          {:else if opt.type === 'color'}
            <div class="color-wrapper">
              <input type="color" id={opt.key} value={optionValues[opt.key] as string} oninput={(e) => handleOptionChange(opt.key, (e.currentTarget as HTMLInputElement).value)} />
              <span>{optionValues[opt.key]}</span>
            </div>
          {:else if opt.type === 'file'}
            <input type="file" id={opt.key} accept={opt.accept?.join(',')} onchange={(e) => handleOptionChange(opt.key, (e.currentTarget as HTMLInputElement).files?.[0])} />
          {/if}
          {#if opt.help}<span class="help">{opt.help}</span>{/if}
        </div>
      {/each}

      <div class="form-actions">
        <button type="submit" disabled={processing} class="primary">
          {processing ? 'Generating…' : 'Generate'}
        </button>
        {#if result && !processing}
          <button type="button" onclick={downloadResult} class="download">Download</button>
        {/if}
      </div>
      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
    </form>
  </section>
</div>

<style>
  .generator-shell { display: grid; grid-template-columns: 1fr; gap: 1.5rem; }
  @media (min-width: 768px) { .generator-shell { grid-template-columns: 1fr 360px; } }
  .preview-area { position: relative; min-height: 300px; background: var(--color-bg, white); border: 1px solid var(--color-border, #ddd); border-radius: 8px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
  .preview-image { max-width: 100%; max-height: 500px; height: auto; }
  .preview-svg { width: 100%; height: auto; max-height: 500px; }
  .preview-text { margin: 0; padding: 1rem; font-family: ui-monospace, monospace; font-size: 0.875rem; white-space: pre-wrap; word-break: break-word; max-height: 500px; overflow: auto; width: 100%; box-sizing: border-box; }
  .copy-btn { position: absolute; top: 0.75rem; right: 0.75rem; padding: 0.375rem 0.875rem; border: 1px solid var(--color-border, #ddd); border-radius: 4px; background: var(--color-bg, white); color: var(--color-text, #111); cursor: pointer; font-size: 0.8rem; }
  .copy-btn:hover { background: var(--color-bg-hover, #f5f5f5); }
  .preview-placeholder { color: var(--color-muted, #999); font-size: 1rem; text-align: center; padding: 2rem; }
  /* Text previews (e.g. passwords) top-align and hug their content instead of
     stretching to the controls column's height — no tall empty pane. Long
     output still scrolls inside a bounded card. */
  .preview-area--text { align-items: flex-start; justify-content: flex-start; align-self: start; }
  .preview-area--text .preview-text { max-height: 60vh; padding-top: 2.75rem; /* clears the floating Copy button */ }
  .controls { background: var(--color-bg, white); border: 1px solid var(--color-border, #ddd); border-radius: 8px; padding: 1.5rem; height: fit-content; /* the page scrolls — an inner scrollbar here used to cut off the last options */ }
  .options-form { display: flex; flex-direction: column; gap: 1rem; }
  .option { display: flex; flex-direction: column; gap: 0.375rem; }
  .option label { font-weight: 500; font-size: 0.875rem; }
  .range-wrapper { display: flex; align-items: center; gap: 0.75rem; }
  .range-wrapper input[type="range"] { flex: 1; }
  .range-wrapper output { font-size: 0.875rem; color: var(--color-muted, #666); min-width: 2.5rem; text-align: right; }
  .color-wrapper { display: flex; align-items: center; gap: 0.75rem; }
  .color-wrapper input[type="color"] { width: 40px; height: 40px; border: none; border-radius: 4px; cursor: pointer; padding: 0; }
  .color-wrapper span { font-family: ui-monospace, monospace; font-size: 0.875rem; color: var(--color-muted, #666); }
  .checkbox { display: flex; align-items: center; gap: 0.5rem; font-weight: normal; cursor: pointer; }
  .checkbox input { width: 1rem; height: 1rem; }
  .help { font-size: 0.75rem; color: var(--color-muted, #666); }
  .form-actions { display: flex; gap: 0.5rem; margin-top: 0.5rem; flex-wrap: wrap; }
  button { padding: 0.625rem 1.25rem; border: 1px solid var(--color-border, #ddd); border-radius: 6px; background: var(--color-bg, white); color: var(--color-text, #111); cursor: pointer; font-size: 0.875rem; font-weight: 500; transition: background 0.15s, border-color 0.15s; }
  button:hover:not(:disabled) { background: var(--color-bg-hover, #f5f5f5); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  button.primary { background: var(--color-primary, #0066cc); color: white; border-color: var(--color-primary, #0066cc); }
  button.primary:hover:not(:disabled) { opacity: 0.9; }
  button.download { background: transparent; color: var(--color-primary, #0066cc); }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; margin: 0; }
</style>