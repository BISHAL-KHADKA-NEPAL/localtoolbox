<!--
  TwoPaneShell — two text inputs → one text output.
  Used for: Text Diff (and future compare/converter tools).
  Layout: original | modified | options, output pane below.
-->
<script lang="ts">
  import { onMount } from 'svelte';
  import type { TwoPaneToolMeta, TwoPaneProcessFn } from '@/lib/registry';
  import { loadProcessFn } from '@/lib/client-processes';

  interface Props {
    meta: TwoPaneToolMeta;
  }

  let { meta }: Props = $props();

  let left = $state('');
  let right = $state('');
  let output = $state('');
  let identical = $state(false);
  let isProcessing = $state(false);
  let error = $state<string | null>(null);
  let copied = $state(false);

  let optionValues = $state<Record<string, unknown>>({});
  let processFn: TwoPaneProcessFn | null = null;

  onMount(async () => {
    processFn = (await loadProcessFn(meta.category, meta.slug)) as TwoPaneProcessFn | undefined ?? null;
    if (!processFn) console.error(`No process function found for ${meta.category}/${meta.slug}`);
    for (const opt of meta.config.options) optionValues[opt.key] = opt.default;
  });

  async function run() {
    if (!processFn || isProcessing) return;
    isProcessing = true;
    error = null;
    copied = false;
    try {
      const controller = new AbortController();
      const res = await processFn({
        left,
        right,
        options: { ...optionValues },
        signal: controller.signal,
        onProgress: () => {},
      });
      output = res.output;
      identical = res.meta?.identical === true;
    } catch (e) {
      error = e instanceof Error ? e.message : 'Processing failed';
    } finally {
      isProcessing = false;
    }
  }

  function getOptions(): Record<string, unknown> {
    const opts: Record<string, unknown> = {};
    for (const opt of meta.config.options) opts[opt.key] = optionValues[opt.key];
    return opts;
  }

  async function copyOutput() {
    if (!output) return;
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(output);
        copied = true;
        setTimeout(() => (copied = false), 2000);
        return;
      } catch { /* fall through */ }
    }
    const el = document.querySelector('.twopane-output code');
    if (el) {
      const range = document.createRange();
      range.selectNodeContents(el);
      window.getSelection()?.removeAllRanges();
      window.getSelection()?.addRange(range);
    }
  }

  function downloadOutput() {
    if (!output) return;
    const blob = new Blob([output], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = typeof meta.config.mode === 'string' ? 'diff.patch' : 'output.txt';
    a.click();
    URL.revokeObjectURL(url);
  }

  // Debounced auto-run (mirrors TextShell behaviour)
  let debounceTimer: ReturnType<typeof setTimeout>;
  $effect(() => {
    void left; void right; void JSON.stringify(optionValues);
    if (left !== '' || right !== '') {
      if (processFn && !isProcessing) {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(run, 300);
      }
    }
  });
</script>

<div class="twopane-shell">
  <div class="input-panes">
    <section class="pane">
      <label for="left-input">{meta.config.left.label}</label>
      <textarea
        id="left-input"
        bind:value={left}
        placeholder={meta.config.left.placeholder || meta.config.left.label}
        class="code-input"
        spellcheck="false"
      ></textarea>
    </section>
    <section class="pane">
      <label for="right-input">{meta.config.right.label}</label>
      <textarea
        id="right-input"
        bind:value={right}
        placeholder={meta.config.right.placeholder || meta.config.right.label}
        class="code-input"
        spellcheck="false"
      ></textarea>
    </section>
    {#if meta.config.options.length > 0}
      <aside class="options-panel">
        <h3>Options</h3>
        {#each meta.config.options as opt}
          <div class="option">
            <!-- booleans carry their own checkbox label; a second label here would duplicate the text -->
            {#if opt.type !== 'boolean'}<label for={opt.key}>{opt.label}</label>{/if}
            {#if opt.type === 'range'}
              <div class="range-wrapper">
                <input type="range" id={opt.key} min={opt.min} max={opt.max} step={opt.step || 1} bind:value={optionValues[opt.key]} />
                <output>{optionValues[opt.key]}</output>
              </div>
            {:else if opt.type === 'select'}
              <select id={opt.key} bind:value={optionValues[opt.key]}>
                {#each opt.options as o}<option value={o.value}>{o.label}</option>{/each}
              </select>
            {:else if opt.type === 'boolean'}
              <label class="checkbox"><input type="checkbox" id={opt.key} bind:checked={optionValues[opt.key]} /> {opt.label}</label>
            {/if}
            {#if opt.help}<span class="help">{opt.help}</span>{/if}
          </div>
        {/each}
      </aside>
    {/if}
  </div>

  <div class="run-actions">
    <button onclick={run} disabled={isProcessing || (left === '' && right === '')}>
      {isProcessing ? 'Processing…' : 'Compare'}
    </button>
    {#if error}<span class="error" role="alert">{error}</span>{/if}
  </div>

  <section class="output-pane">
    <div class="output-header">
      <span class="output-title">Result</span>
      <div class="output-actions">
        <button onclick={copyOutput} disabled={!output}>{copied ? 'Copied ✓' : 'Copy'}</button>
        <button onclick={downloadOutput} disabled={!output}>Download .patch</button>
      </div>
    </div>
    {#if output}
      <pre class="code-output" data-testid="diff-output"><code>{output}</code></pre>
    {:else if identical}
      <p class="no-diff">The two texts are identical.</p>
    {:else}
      <p class="no-diff">Paste text on both sides — the unified diff appears here.</p>
    {/if}
  </section>
</div>

<style>
  .twopane-shell { display: flex; flex-direction: column; gap: 1rem; }
  .input-panes { display: grid; grid-template-columns: 1fr; gap: 1rem; }
  @media (min-width: 768px) { .input-panes { grid-template-columns: 1fr 1fr 260px; } }
  .pane { display: flex; flex-direction: column; gap: 0.375rem; min-width: 0; }
  .pane label { font-weight: 500; font-size: 0.875rem; }
  .code-input {
    width: 100%; box-sizing: border-box; min-height: 260px; resize: vertical;
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    font-size: 0.875rem; line-height: 1.55; padding: 0.75rem;
    border: 1px solid var(--color-border, #ddd); border-radius: 6px;
    background: var(--color-bg-code, #fafafa); color: var(--color-text, #111);
  }
  .options-panel { border: 1px solid var(--color-border, #ddd); border-radius: 6px; padding: 1rem; background: var(--color-bg, white); height: fit-content; }
  .options-panel h3 { margin: 0 0 0.75rem; font-size: 1rem; }
  .option { margin-bottom: 0.875rem; display: flex; flex-direction: column; gap: 0.25rem; }
  .option label { font-weight: 500; font-size: 0.875rem; }
  .range-wrapper { display: flex; align-items: center; gap: 0.75rem; }
  .range-wrapper input[type='range'] { flex: 1; }
  .range-wrapper output { font-size: 0.8rem; color: var(--color-muted, #666); min-width: 1.5rem; }
  .help { font-size: 0.75rem; color: var(--color-muted, #666); }
  .checkbox { display: flex; align-items: center; gap: 0.5rem; font-weight: normal; cursor: pointer; font-size: 0.875rem; }
  .run-actions { display: flex; align-items: center; gap: 0.75rem; }
  .error { color: var(--color-error, #dc2626); font-size: 0.875rem; }
  button { padding: 0.5rem 1rem; border: 1px solid var(--color-border, #ddd); border-radius: 4px; background: var(--color-bg, white); color: var(--color-text, #111); cursor: pointer; font-size: 0.875rem; }
  button:hover:not(:disabled) { background: var(--color-bg-hover, #f5f5f5); }
  button:disabled { opacity: 0.5; cursor: not-allowed; }
  .output-pane { border: 1px solid var(--color-border, #ddd); border-radius: 6px; background: var(--color-bg, white); position: relative; }
  .output-header { display: flex; justify-content: space-between; align-items: center; padding: 0.5rem 0.75rem; border-bottom: 1px solid var(--color-border, #eee); }
  .output-title { font-size: 0.8rem; font-weight: 600; color: var(--color-muted, #666); }
  .output-actions { display: flex; gap: 0.5rem; }
  .code-output { margin: 0; padding: 1rem; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 0.8125rem; line-height: 1.55; white-space: pre-wrap; word-break: break-word; max-height: 480px; overflow: auto; }
  .no-diff { padding: 1.5rem; color: var(--color-muted, #999); text-align: center; }
</style>