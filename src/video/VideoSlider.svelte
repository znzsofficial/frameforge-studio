<script lang="ts">
  type SliderTone = 'time' | 'quality';

  type Props = {
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number | string;
    valueText?: string;
    leftText?: string;
    rightText?: string;
    tone?: SliderTone;
    disabled?: boolean;
    onInput?: (value: number) => void;
  };

  let {
    label,
    value,
    min,
    max,
    step = 1,
    valueText = String(value),
    leftText = '',
    rightText = '',
    tone = 'time',
    disabled = false,
    onInput
  }: Props = $props();

  const progress = $derived(max > min ? Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100)) : 0);
  const sliderStyle = $derived(`--video-slider-progress: ${progress}%;`);

  function handleInput(event: Event): void {
    onInput?.(Number((event.currentTarget as HTMLInputElement).value));
  }
</script>

<label class="video-slider" class:disabled class:quality={tone === 'quality'} style={sliderStyle}>
  <span class="slider-head">
    <span class="slider-label">{label}</span>
    <strong>{valueText}</strong>
  </span>
  <span class="slider-bed" aria-hidden="true">
    <span class="slider-fill"></span>
    <span class="slider-ticks"></span>
  </span>
  <input type="range" min={min} max={max} step={step} {value} {disabled} oninput={handleInput} aria-label={label}>
  {#if leftText || rightText}
    <span class="slider-foot">
      <span>{leftText}</span>
      <span>{rightText}</span>
    </span>
  {/if}
</label>

<style>
  .video-slider {
    --video-slider-accent: color-mix(in srgb, var(--foreground) 88%, var(--background));
    --video-slider-track: color-mix(in srgb, var(--foreground) 10%, var(--background));
    position: relative;
    min-width: 0;
    display: grid;
    gap: 7px;
    padding: 9px 10px 8px;
    border: 1px solid var(--border);
    border-radius: calc(var(--radius) - 3px);
    background:
      linear-gradient(180deg, color-mix(in srgb, var(--card) 86%, transparent), color-mix(in srgb, var(--muted) 88%, transparent)),
      var(--card);
    color: var(--foreground);
  }

  .video-slider.quality {
    --video-slider-accent: color-mix(in srgb, var(--foreground) 76%, oklch(0.66 0.12 165));
  }

  .slider-head,
  .slider-foot {
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .slider-label {
    min-width: 0;
    color: var(--muted-foreground);
    font-size: 0.75rem;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .slider-head strong {
    flex-shrink: 0;
    min-width: 64px;
    padding: 2px 7px;
    border: 1px solid color-mix(in srgb, var(--border) 70%, var(--foreground));
    border-radius: 5px;
    background-color: var(--background);
    font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace;
    font-size: 0.75rem;
    font-weight: 600;
    line-height: 1.35;
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .slider-bed {
    position: relative;
    height: 18px;
    border: 1px solid color-mix(in srgb, var(--border) 70%, transparent);
    border-radius: 4px;
    background:
      repeating-linear-gradient(90deg, transparent 0 13px, color-mix(in srgb, var(--foreground) 12%, transparent) 13px 14px),
      linear-gradient(180deg, color-mix(in srgb, var(--foreground) 8%, transparent), transparent),
      var(--video-slider-track);
    overflow: hidden;
    pointer-events: none;
  }

  .slider-fill {
    position: absolute;
    inset: 0 auto 0 0;
    width: var(--video-slider-progress);
    background:
      repeating-linear-gradient(90deg, color-mix(in srgb, var(--primary-foreground) 16%, transparent) 0 1px, transparent 1px 7px),
      var(--video-slider-accent);
  }

  .slider-ticks {
    position: absolute;
    inset: 0;
    background: linear-gradient(90deg, transparent calc(var(--video-slider-progress) - 1px), var(--foreground) calc(var(--video-slider-progress) - 1px) calc(var(--video-slider-progress) + 1px), transparent calc(var(--video-slider-progress) + 1px));
    opacity: 0.65;
  }

  input[type="range"] {
    position: absolute;
    left: 10px;
    right: 10px;
    top: 33px;
    height: 18px;
    margin: 0;
    opacity: 0;
    cursor: ew-resize;
  }

  .slider-foot {
    color: var(--muted-foreground);
    font-family: ui-monospace, SFMono-Regular, Consolas, "Liberation Mono", monospace;
    font-size: 0.6875rem;
    font-variant-numeric: tabular-nums;
  }

  .disabled {
    opacity: 0.55;
  }

  .disabled input[type="range"] {
    cursor: not-allowed;
  }

  .video-slider:focus-within {
    border-color: var(--ring);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--ring) 15%, transparent);
  }
</style>
