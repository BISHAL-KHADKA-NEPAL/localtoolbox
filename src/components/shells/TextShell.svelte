<!--
  TextShell — Text in → Text out
  Used for: formatters, converters, encoders, generators that output text.
  Example: Format JSON, Base64, Hash, Regex, Diff
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { TextToolMeta, TextProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';
  import { highlightJson } from '@/lib/core/json-highlight';

  interface Props {
    meta: TextToolMeta;
  }

  let { meta }: Props = $props();

  let inputText = $state('');
  let outputText = $state('');
  let isProcessing = $state(false);
  let error = $state<string | null>(null);

  // Reactive state for options - initialized from defaults
  let optionValues = $state<Record<string, unknown>>({});

  // Size threshold: disable live preview for large inputs (> 1 MB)
  const LIVE_PREVIEW_THRESHOLD = 1024 * 1024; // 1 MB
  let livePreviewDisabled = $derived(inputText.length > LIVE_PREVIEW_THRESHOLD);

  // Tools whose config says `language: 'json'` get token-coloured output;
  // everything else renders plain text (highlightJson returns null > 512 KB).
  let highlightedOutput = $derived(
    meta.config.language === 'json' && outputText ? highlightJson(outputText) : null,
  );

  // Lazy-loaded process function
  let processFn: TextProcessFn | null = null;

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as TextProcessFn | undefined ?? null;
    if (!processFn) {
      console.error(`No process function found for ${meta.category}/${meta.slug}`);
    }
    // Initialize option values from defaults
    for (const opt of meta.config.options) {
      optionValues[opt.key] = opt.default;
    }
  });

  async function handleProcess() {
    if (!processFn || isProcessing) return;
    isProcessing = true;
    error = null;
    try {
      const controller = new AbortController();
      const result = await processFn({
        text: inputText,
        options: { ...optionValues },
        signal: controller.signal,
        onProgress: () => {},
      });
      outputText = result.text;
    } catch (e) {
      error = e instanceof Error ? e.message : 'Processing failed';
    } finally {
      isProcessing = false;
    }
  }

  function copyOutput() {
    // Safari fallback: try clipboard API, fallback to selection
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(outputText).catch(() => {
        // Clipboard API failed (e.g., permission denied), fallback to selection
        selectOutputForManualCopy();
      });
    } else {
      // Clipboard API not available, fallback to selection
      selectOutputForManualCopy();
    }
  }

  function selectOutputForManualCopy() {
    const codeOutput = document.querySelector('.code-output code');
    if (codeOutput) {
      const range = document.createRange();
      range.selectNodeContents(codeOutput);
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      // Show hint for Safari users
      const hint = document.createElement('div');
      hint.className = 'copy-hint';
      hint.textContent = 'Press Ctrl+C (or Cmd+C on Mac) to copy the selected text';
      codeOutput.parentElement?.appendChild(hint);
      setTimeout(() => hint.remove(), 5000);
    }
  }

  function downloadOutput() {
    const blob = new Blob([outputText], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${meta.slug}-output.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Debounced live preview (disabled for large inputs)
  let debounceTimer: ReturnType<typeof setTimeout>;
  $effect(() => {
    if (inputText && processFn && !isProcessing && !livePreviewDisabled) {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(handleProcess, 300);
    }
  });

  // Re-run on option changes (also respect size threshold)
  $effect(() => {
    // This effect runs when optionValues changes
    // We just need to reference it to trigger re-run
    Object.values(optionValues);
    if (inputText && processFn && !isProcessing && !livePreviewDisabled) {
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(handleProcess, 300);
    }
  });
</script>

<div class="text-shell">
  <div class="panes">
    <section class="pane input-pane">
      <label for="input" class="visually-hidden">Input text</label>
      <textarea
        id="input"
        bind:value={inputText}
        placeholder={meta.config.placeholder || 'Enter text...'}
        class="code-input"
        spellcheck="false"
        aria-label="Input text"
      ></textarea>
      <div class="pane-actions">
        <button onclick={handleProcess} disabled={isProcessing || !inputText}>
          {isProcessing ? 'Processing…' : 'Process'}
        </button>
        {#if error}
          <span class="error" role="alert">{error}</span>
        {/if}
      </div>
    </section>

    <section class="pane output-pane">
      <div class="output-header">
        <label for="output" class="visually-hidden">Output text</label>
        <div class="output-actions">
          <button onclick={copyOutput} disabled={!outputText}>Copy</button>
          <button onclick={downloadOutput} disabled={!outputText}>Download</button>
        </div>
      </div>
      <pre class="code-output" aria-label="Output"><code>{#if highlightedOutput !== null}{@html highlightedOutput}{:else}{outputText || 'Output appears here…'}{/if}</code></pre>
      {#if livePreviewDisabled && !outputText}
        <div class="live-preview-hint">Live preview disabled for large input (&gt;1 MB). Click Process to format.</div>
      {/if}
    </section>
  </div>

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
  .text-shell { display: grid; grid-template-columns: 1fr; gap: 1.5rem; }
  /* main column + fixed options rail, like FileShell — a 3-column track here
     leaves the last column empty because .text-shell only has two children */
  @media (min-width: 768px) { .text-shell { grid-template-columns: 1fr 280px; } }
  .panes { display: grid; grid-template-columns: 1fr; gap: 1rem; }
  @media (min-width: 768px) { .panes { grid-template-columns: 1fr 1fr; } }
  .pane { display: flex; flex-direction: column; min-height: 400px; }
  .code-input, .code-output {
    flex: 1;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.875rem;
    line-height: 1.6;
    padding: 1rem;
    border: 1px solid var(--color-border, #ddd);
    border-radius: 6px;
    background: var(--color-bg-code, #fafafa);
    color: var(--color-text, #111);
    resize: vertical;
    min-height: 300px;
  }
  .code-input { width: 100%; box-sizing: border-box; }
  .code-output { margin: 0; white-space: pre-wrap; word-break: break-word; }
  /* JSON token colours — spans are built by lib/core/json-highlight.ts, so
     they never get Svelte's scope class and need :global. Colours are
     theme tokens (tokens.css), defined for light and dark. */
  .code-output :global(.tok-key) { color: var(--syntax-key); }
  .code-output :global(.tok-str) { color: var(--syntax-string); }
  .code-output :global(.tok-num) { color: var(--syntax-number); }
  .code-output :global(.tok-lit) { color: var(--syntax-literal); }
  .pane-actions { display: flex; gap: 0.5rem; margin-top: 0.5rem; flex-wrap: wrap; }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; }
  .output-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 0.5rem; }
  .output-actions { display: flex; gap: 0.5rem; }
  button {
    padding: 0.5rem 1rem;
    border: 1px solid var(--color-border, #ddd);
    border-radius: 4px;
    background: var(--color-bg, white);
    color: var(--color-text, #111);
    cursor: pointer;
    font-size: 0.875rem;
  }
  button:hover:not(:disabled) { background: var(--color-bg-hover, #f5f5f5); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  .options-panel {
    border: 1px solid var(--color-border, #ddd);
    border-radius: 6px;
    padding: 1rem;
    background: var(--color-bg, white);
    height: fit-content;
    max-height: 600px;
    overflow-y: auto;
  }
  .options-panel h3 { margin: 0 0 1rem; font-size: 1rem; }
  .option { margin-bottom: 1rem; display: flex; flex-direction: column; gap: 0.25rem; }
  .option label { font-weight: 500; font-size: 0.875rem; }
  .option input[type="range"] { width: 100%; }
  .option output { font-size: 0.75rem; color: var(--color-muted, #666); }
  .option .help { font-size: 0.75rem; color: var(--color-muted, #666); }
  .checkbox { display: flex; align-items: center; gap: 0.5rem; font-weight: normal; cursor: pointer; }
  .visually-hidden { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
  .copy-hint { position: absolute; bottom: 0.5rem; right: 0.5rem; background: var(--color-primary, #0066cc); color: white; padding: 0.5rem 1rem; border-radius: 4px; font-size: 0.875rem; box-shadow: 0 2px 8px rgba(0,0,0,0.15); z-index: 10; }
  .output-pane { position: relative; }
  .live-preview-hint { font-size: 0.75rem; color: var(--color-muted, #666); margin-top: 0.5rem; font-style: italic; }
</style>