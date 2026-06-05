<script lang="ts">
  import type { EditorAsset, TimelineClip, TimelineTrack } from './projectTypes';
  import type { ProcessedFile } from '../video/ffmpegTools';

  type TaskStatus = 'idle' | 'loading' | 'done' | 'error';

  type Props = {
    selectedClip: TimelineClip | null;
    selectedAsset: EditorAsset | null;
    selectedTrack: TimelineTrack | null;
    canSplitSelected: boolean;
    clipboardClip: TimelineClip | null;
    minClipDuration: number;
    status: TaskStatus;
    message: string;
    progress: number;
    output: ProcessedFile | null;
    formatTime: (value: number) => string;
    updateSelected: <K extends keyof TimelineClip>(key: K, value: TimelineClip[K]) => void;
    splitSelectedClip: () => void;
    copySelectedClip: () => void;
    pasteClip: () => void;
    removeSelected: () => void;
    cancelExport: () => void;
  };

  let props: Props = $props();
</script>

<aside class="inspector">
  <section class="inspector-section primary-section">
    <div class="section-title"><h2>片段属性</h2>{#if props.selectedTrack}<span>{props.selectedTrack.name}</span>{/if}</div>
    {#if props.selectedClip && props.selectedAsset}
      <div class="clip-meta">
        <strong>{props.selectedAsset.name}</strong>
        <span>{props.selectedAsset.kind} · {props.formatTime(props.selectedClip.timelineStart)} - {props.formatTime(props.selectedClip.timelineStart + props.selectedClip.duration)}</span>
      </div>
      {#if props.selectedAsset.warnings?.length}
        <div class="asset-warning"><strong>素材警告</strong>{#each props.selectedAsset.warnings as warning}<span>{warning}</span>{/each}</div>
      {/if}
      {#if props.selectedTrack?.locked}<p class="locked-note">轨道已锁定，先解锁再编辑片段。</p>{/if}
      <div class="field-grid two-col">
        <label><span>开始</span><input type="number" min="0" step="0.1" value={props.selectedClip.timelineStart} disabled={props.selectedTrack?.locked} onchange={(event) => props.updateSelected('timelineStart', Math.max(0, Number((event.currentTarget as HTMLInputElement).value)))}></label>
        <label><span>时长</span><input type="number" min={props.minClipDuration} step="0.1" value={props.selectedClip.duration} disabled={props.selectedTrack?.locked} onchange={(event) => props.updateSelected('duration', Math.max(props.minClipDuration, Number((event.currentTarget as HTMLInputElement).value)))}></label>
      </div>
      {#if props.selectedAsset.kind === 'video' && props.selectedTrack?.kind === 'video'}
        <div class="overlay-controls">
          <span>画面叠加</span>
          <div class="field-grid two-col">
            <label><span>X {Math.round(props.selectedClip.x ?? 50)}%</span><input type="range" min="0" max="100" step="1" value={props.selectedClip.x ?? 50} disabled={props.selectedTrack?.locked} oninput={(event) => props.updateSelected('x', Number((event.currentTarget as HTMLInputElement).value))}></label>
            <label><span>Y {Math.round(props.selectedClip.y ?? 50)}%</span><input type="range" min="0" max="100" step="1" value={props.selectedClip.y ?? 50} disabled={props.selectedTrack?.locked} oninput={(event) => props.updateSelected('y', Number((event.currentTarget as HTMLInputElement).value))}></label>
            <label><span>缩放 {Math.round((props.selectedClip.scale ?? 1) * 100)}%</span><input type="range" min="0.1" max="2" step="0.01" value={props.selectedClip.scale ?? 1} disabled={props.selectedTrack?.locked} oninput={(event) => props.updateSelected('scale', Number((event.currentTarget as HTMLInputElement).value))}></label>
            <label><span>透明度 {Math.round((props.selectedClip.opacity ?? 1) * 100)}%</span><input type="range" min="0" max="1" step="0.01" value={props.selectedClip.opacity ?? 1} disabled={props.selectedTrack?.locked} oninput={(event) => props.updateSelected('opacity', Number((event.currentTarget as HTMLInputElement).value))}></label>
          </div>
        </div>
      {/if}
      {#if props.selectedTrack?.kind === 'audio' && (props.selectedAsset.kind === 'audio' || props.selectedClip.linkedRole === 'audio')}<label><span>音量 {Math.round((props.selectedClip.volume || 1) * 100)}%</span><input type="range" min="0" max="2" step="0.05" value={props.selectedClip.volume || 1} disabled={props.selectedTrack?.locked} oninput={(event) => props.updateSelected('volume', Number((event.currentTarget as HTMLInputElement).value))}></label>{/if}
      {#if props.selectedAsset.kind === 'subtitle'}<label><span>字幕文本</span><textarea value={props.selectedClip.text || ''} disabled={props.selectedTrack?.locked} onchange={(event) => props.updateSelected('text', (event.currentTarget as HTMLTextAreaElement).value)}></textarea></label>{/if}
      <div class="edit-actions">
        <button type="button" onclick={props.splitSelectedClip} disabled={!props.canSplitSelected}>拆分</button>
        <button type="button" onclick={props.copySelectedClip}>复制</button>
        <button type="button" onclick={props.pasteClip} disabled={!props.clipboardClip}>粘贴</button>
      </div>
      <button class="danger-btn" type="button" onclick={props.removeSelected} disabled={props.selectedTrack?.locked}>删除片段</button>
    {:else}
      <div class="empty-inspector"><strong>未选择片段</strong><span>在时间轴点击片段后编辑开始时间、时长、音量或字幕文本。</span></div>
    {/if}
  </section>

  {#if props.status !== 'idle'}
    <section class="inspector-section render-section">
      <div class:done={props.status === 'done'} class:error={props.status === 'error'} class="render-status">
        <pre class="render-message">{props.message}</pre>
        {#if props.status === 'loading'}<div class="render-progress"><progress max="100" value={props.progress}></progress><strong>{props.progress}%</strong></div><button type="button" onclick={props.cancelExport}>取消导出</button>{/if}
        {#if props.output}<a href={props.output.url} download={props.output.name}>下载 {props.output.name} · {(props.output.blob.size / 1024 / 1024).toFixed(1)} MB</a>{/if}
      </div>
    </section>
  {/if}
</aside>
