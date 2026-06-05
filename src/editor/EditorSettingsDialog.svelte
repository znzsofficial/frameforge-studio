<script lang="ts">
  import CustomSelect from '../CustomSelect.svelte';
  import type { PreflightResult } from './render/preflight';
  import type { RenderSettings, SubtitleStyle } from './projectTypes';

  type Option = { code: string; name: string };
  type Mode = 'project' | 'export';

  let {
    mode,
    settings,
    subtitleStyle,
    openSelect,
    preflight,
    formatOptions,
    widthOptions,
    fpsOptions,
    videoCodecOptions,
    presetOptions,
    videoRateModeOptions,
    audioModeOptions,
    audioCodecOptions,
    exportEngineOptions,
    audioBitrateOptions,
    audioSampleRateOptions,
    rangeModeOptions,
    subtitleModeOptions,
    exportBusy,
    canExport,
    formatTime,
    close,
    toggleSelect,
    selectValue,
    updateSetting,
    updateSubtitleStyle,
    exportProject
  }: {
    mode: Mode;
    settings: RenderSettings;
    subtitleStyle: SubtitleStyle;
    openSelect: string;
    preflight: PreflightResult;
    formatOptions: Option[];
    widthOptions: Option[];
    fpsOptions: Option[];
    videoCodecOptions: Option[];
    presetOptions: Option[];
    videoRateModeOptions: Option[];
    audioModeOptions: Option[];
    audioCodecOptions: Option[];
    exportEngineOptions: Option[];
    audioBitrateOptions: Option[];
    audioSampleRateOptions: Option[];
    rangeModeOptions: Option[];
    subtitleModeOptions: Option[];
    exportBusy: boolean;
    canExport: boolean;
    formatTime: (value: number) => string;
    close: () => void;
    toggleSelect: (id: string) => void;
    selectValue: <T extends string>(setValue: (value: T) => void) => (value: string) => void;
    updateSetting: <K extends keyof RenderSettings>(key: K, value: RenderSettings[K]) => void;
    updateSubtitleStyle: <K extends keyof SubtitleStyle>(key: K, value: SubtitleStyle[K]) => void;
    exportProject: () => void | Promise<void>;
  } = $props();

  function optionName(options: Option[], value: string): string {
    return options.find(option => option.code === value)?.name || value;
  }

  function dimensionPart(index: number): number {
    const [width, height] = settings.width.split('x').map(value => Number(value));
    return Math.max(2, Math.round((index === 0 ? width : height) || (index === 0 ? 1280 : 720)));
  }

  function updateDimension(index: number, value: number): void {
    const width = index === 0 ? value : dimensionPart(0);
    const height = index === 1 ? value : dimensionPart(1);
    updateSetting('width', `${Math.max(2, Math.round(width))}x${Math.max(2, Math.round(height))}`);
  }

  function normalizeFps(value: string): string {
    const trimmed = value.trim().toLowerCase();
    if (trimmed === 'source') return 'source';
    const fps = Math.max(1, Math.min(120, Number(trimmed) || 30));
    return String(Math.round(fps * 1000) / 1000);
  }

  function crfLabel(value: number): string {
    if (value <= 17) return '高画质 / 文件较大';
    if (value <= 23) return '均衡';
    if (value <= 28) return '体积优先';
    return '低码率预览';
  }

  function issueCount(level: 'error' | 'warning'): number {
    return preflight.issues.filter(issue => issue.level === level).length;
  }
</script>

<div class="settings-dialog" role="dialog" aria-modal="true" aria-label={mode === 'project' ? '项目设置' : '导出设置'}>
  <button class="settings-backdrop" type="button" aria-label="关闭设置" onclick={close}></button>
  <section class="settings-panel">
    <div class="settings-head">
      <div><h2>{mode === 'project' ? '项目设置' : '导出设置'}</h2><p>{mode === 'project' ? '预览画布和字幕样式' : `${settings.format.toUpperCase()} · ${optionName(videoCodecOptions, settings.videoCodec)}`}</p></div>
      <button type="button" aria-label="关闭" onclick={close}>×</button>
    </div>

    {#if mode === 'project'}
      <div class="settings-group">
        <div class="settings-group-head"><strong>预览画布</strong><span>{settings.width}</span></div>
        <div class="preset-row">
          {#each widthOptions.filter(option => option.code !== 'source') as option}
            <button type="button" class:active={settings.width === option.code} onclick={() => updateSetting('width', option.code)}>{option.name}</button>
          {/each}
        </div>
        <div class="field-grid two-col">
          <label><span>宽度</span><input type="number" min="2" step="2" value={dimensionPart(0)} onchange={(event) => updateDimension(0, Number((event.currentTarget as HTMLInputElement).value))}></label>
          <label><span>高度</span><input type="number" min="2" step="2" value={dimensionPart(1)} onchange={(event) => updateDimension(1, Number((event.currentTarget as HTMLInputElement).value))}></label>
          <label><span>背景色</span><input type="color" value={settings.backgroundColor} onchange={(event) => updateSetting('backgroundColor', (event.currentTarget as HTMLInputElement).value)}></label>
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-group-head"><strong>字幕外观</strong><span>Burn-in</span></div>
        <div class="subtitle-style-grid">
          <label><span>字号 {subtitleStyle.fontSize}</span><input type="range" min="24" max="96" step="1" value={subtitleStyle.fontSize} onchange={(event) => updateSubtitleStyle('fontSize', Number((event.currentTarget as HTMLInputElement).value))}></label>
          <label><span>底部 {subtitleStyle.bottom}</span><input type="range" min="24" max="180" step="1" value={subtitleStyle.bottom} onchange={(event) => updateSubtitleStyle('bottom', Number((event.currentTarget as HTMLInputElement).value))}></label>
          <label><span>文字颜色</span><input type="color" value={subtitleStyle.color} onchange={(event) => updateSubtitleStyle('color', (event.currentTarget as HTMLInputElement).value)}></label>
          <label><span>描边颜色</span><input type="color" value={subtitleStyle.outlineColor} onchange={(event) => updateSubtitleStyle('outlineColor', (event.currentTarget as HTMLInputElement).value)}></label>
          <label><span>描边 {subtitleStyle.outlineWidth}</span><input type="range" min="0" max="8" step="1" value={subtitleStyle.outlineWidth} onchange={(event) => updateSubtitleStyle('outlineWidth', Number((event.currentTarget as HTMLInputElement).value))}></label>
          <label><span>对齐</span><CustomSelect value={subtitleStyle.align} options={[{ code: 'left', name: '左' }, { code: 'center', name: '居中' }, { code: 'right', name: '右' }]} open={openSelect === 'subtitle-align'} onToggle={() => toggleSelect('subtitle-align')} onSelect={selectValue<SubtitleStyle['align']>(value => updateSubtitleStyle('align', value))} /></label>
          <label class="checkbox-container style-check"><span>背景条</span><input type="checkbox" checked={subtitleStyle.background} onchange={(event) => updateSubtitleStyle('background', (event.currentTarget as HTMLInputElement).checked)}><i class="checkmark"></i></label>
        </div>
      </div>
    {:else}
      <div class="settings-group">
        <div class="settings-group-head"><strong>文件</strong><span>{settings.width}</span></div>
        <label><span>文件名</span><input type="text" value={settings.outputName} placeholder="edited-video" onchange={(event) => updateSetting('outputName', (event.currentTarget as HTMLInputElement).value)}></label>
        <div class="field-grid two-col">
          <label><span>容器格式</span><CustomSelect value={settings.format} options={formatOptions} open={openSelect === 'format'} onToggle={() => toggleSelect('format')} onSelect={selectValue<RenderSettings['format']>(value => updateSetting('format', value))} /></label>
          <label><span>导出引擎</span><CustomSelect value={settings.engine} options={exportEngineOptions} open={openSelect === 'export-engine'} onToggle={() => toggleSelect('export-engine')} onSelect={selectValue<RenderSettings['engine']>(value => updateSetting('engine', value))} /></label>
          <label><span>帧率</span><input type="text" value={settings.fps} placeholder="source / 30 / 29.97" onchange={(event) => updateSetting('fps', normalizeFps((event.currentTarget as HTMLInputElement).value))}></label>
          <label><span>视频编码</span><CustomSelect value={settings.videoCodec} options={videoCodecOptions} open={openSelect === 'video-codec'} onToggle={() => toggleSelect('video-codec')} onSelect={selectValue<RenderSettings['videoCodec']>(value => updateSetting('videoCodec', value))} /></label>
          <label><span>音频策略</span><CustomSelect value={settings.audioMode} options={audioModeOptions} open={openSelect === 'audio-mode'} onToggle={() => toggleSelect('audio-mode')} onSelect={selectValue<RenderSettings['audioMode']>(value => updateSetting('audioMode', value))} /></label>
        </div>
        <div class="preset-row">
          {#each fpsOptions as option}
            <button type="button" class:active={settings.fps === option.code} onclick={() => updateSetting('fps', option.code)}>{option.name}</button>
          {/each}
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-group-head"><strong>编码</strong><span>{settings.videoRateMode === 'crf' ? crfLabel(settings.crf) : settings.videoBitrate}</span></div>
        <div class="field-grid two-col">
          <label><span>预设</span><CustomSelect value={settings.preset} options={presetOptions} open={openSelect === 'preset'} onToggle={() => toggleSelect('preset')} onSelect={selectValue<RenderSettings['preset']>(value => updateSetting('preset', value))} /></label>
          <label><span>码率模式</span><CustomSelect value={settings.videoRateMode} options={videoRateModeOptions} open={openSelect === 'rate-mode'} onToggle={() => toggleSelect('rate-mode')} onSelect={selectValue<RenderSettings['videoRateMode']>(value => updateSetting('videoRateMode', value))} /></label>
        </div>
        {#if settings.videoRateMode === 'crf'}
          <label class="quality-field"><span>CRF {settings.crf} · {crfLabel(settings.crf)}</span><input type="range" min="10" max="32" step="1" value={settings.crf} onchange={(event) => updateSetting('crf', Number((event.currentTarget as HTMLInputElement).value))}></label>
        {:else}
          <label><span>视频码率</span><input type="text" value={settings.videoBitrate} placeholder="2500k / 4M" onchange={(event) => updateSetting('videoBitrate', (event.currentTarget as HTMLInputElement).value)}></label>
        {/if}
        <div class="field-grid two-col">
          <label><span>音频编码</span><CustomSelect value={settings.audioCodec} options={audioCodecOptions} disabled={settings.audioMode === 'mute'} open={openSelect === 'audio-codec'} onToggle={() => toggleSelect('audio-codec')} onSelect={selectValue<RenderSettings['audioCodec']>(value => updateSetting('audioCodec', value))} /></label>
          <label><span>音频码率预设</span><CustomSelect value={settings.audioBitrate} options={audioBitrateOptions} disabled={settings.audioMode === 'mute'} open={openSelect === 'audio-bitrate'} onToggle={() => toggleSelect('audio-bitrate')} onSelect={selectValue<string>(value => updateSetting('audioBitrate', value))} /></label>
          <label><span>采样率预设</span><CustomSelect value={settings.audioSampleRate} options={audioSampleRateOptions} disabled={settings.audioMode === 'mute'} open={openSelect === 'audio-sample-rate'} onToggle={() => toggleSelect('audio-sample-rate')} onSelect={selectValue<string>(value => updateSetting('audioSampleRate', value))} /></label>
          <label><span>音频码率自定义</span><input type="text" value={settings.audioBitrate} placeholder="160k / 256k" disabled={settings.audioMode === 'mute'} onchange={(event) => updateSetting('audioBitrate', (event.currentTarget as HTMLInputElement).value)}></label>
          <label><span>采样率自定义</span><input type="text" value={settings.audioSampleRate} placeholder="48000 / source" disabled={settings.audioMode === 'mute'} onchange={(event) => updateSetting('audioSampleRate', (event.currentTarget as HTMLInputElement).value)}></label>
        </div>
      </div>
      <div class="settings-group">
        <div class="settings-group-head"><strong>范围与字幕</strong><span>{formatTime(preflight.summary.duration)}</span></div>
        <div class="field-grid two-col">
          <label><span>导出范围</span><CustomSelect value={settings.rangeMode} options={rangeModeOptions} open={openSelect === 'range'} onToggle={() => toggleSelect('range')} onSelect={selectValue<RenderSettings['rangeMode']>(value => updateSetting('rangeMode', value))} /></label>
          <label><span>字幕</span><CustomSelect value={settings.subtitleMode} options={subtitleModeOptions} open={openSelect === 'subtitle-mode'} onToggle={() => toggleSelect('subtitle-mode')} onSelect={selectValue<RenderSettings['subtitleMode']>(value => updateSetting('subtitleMode', value))} /></label>
        </div>
        {#if settings.rangeMode === 'custom'}
          <div class="field-grid two-col">
            <label><span>开始 {formatTime(settings.rangeStart)}</span><input type="number" min="0" step="0.1" value={settings.rangeStart} onchange={(event) => updateSetting('rangeStart', Math.max(0, Number((event.currentTarget as HTMLInputElement).value)))}></label>
            <label><span>结束 {formatTime(settings.rangeEnd)}</span><input type="number" min="0" step="0.1" value={settings.rangeEnd} onchange={(event) => updateSetting('rangeEnd', Math.max(0, Number((event.currentTarget as HTMLInputElement).value)))}></label>
          </div>
        {/if}
      </div>
      <div class="preflight-panel" class:blocked={!preflight.canExport}>
        <div class="preflight-head"><span>导出预检</span><strong>{preflight.canExport ? '可导出' : `${issueCount('error')} 个问题`}</strong></div>
        <div class="preflight-summary"><span>{formatTime(preflight.summary.duration)}</span><span>{preflight.summary.visibleVideoClips} 视频</span><span>{preflight.summary.audibleAudioClips} 音频</span><span>{preflight.summary.subtitleClips} 字幕</span></div>
        <p>{preflight.summary.format}</p>
        {#if preflight.issues.length > 0}<ul>{#each preflight.issues as issue}<li class:error={issue.level === 'error'}>{issue.level === 'error' ? '问题' : '提醒'}：{issue.message}</li>{/each}</ul>{/if}
      </div>
      <div class="settings-actions"><button class="export-btn" type="button" disabled={exportBusy || !canExport} onclick={exportProject}>开始导出</button></div>
    {/if}
  </section>
</div>
