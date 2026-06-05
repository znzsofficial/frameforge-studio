<script lang="ts">
  import type { EditorAsset, TimelineClip } from './projectTypes';

  let {
    activeVideoClips,
    assetForClip,
    activeVideoClip,
    activeVideoAsset,
    activeAudioCount,
    activeSubtitle,
    subtitlePreviewStyle,
    playing,
    playhead,
    duration,
    previewZoom,
    previewAspectRatio,
    previewBackgroundColor,
    setPreviewZoom,
    registerPreviewVideo,
    formatTime,
    togglePlay,
    scrub
  }: {
    activeVideoClips: TimelineClip[];
    assetForClip: (clip: TimelineClip) => EditorAsset | null;
    activeVideoClip: TimelineClip | null;
    activeVideoAsset: EditorAsset | null;
    activeAudioCount: number;
    activeSubtitle: string;
    subtitlePreviewStyle: string;
    playing: boolean;
    playhead: number;
    duration: number;
    previewZoom: number;
    previewAspectRatio: number;
    previewBackgroundColor: string;
    setPreviewZoom: (value: number) => void;
    registerPreviewVideo: (clipId: string, element: HTMLVideoElement | null) => void;
    formatTime: (value: number) => string;
    togglePlay: () => void;
    scrub: (event: Event) => void;
  } = $props();

  const progressPercent = $derived(duration > 0 ? Math.max(0, Math.min(100, playhead / duration * 100)) : 0);
  const previewState = $derived(
    activeVideoClip && activeVideoAsset ? 'video'
      : activeVideoClip && !activeVideoAsset ? 'missing-video'
      : activeAudioCount > 0 && activeSubtitle ? 'audio-subtitle'
      : activeAudioCount > 0 ? 'audio'
      : activeSubtitle ? 'subtitle'
      : duration > 0 ? 'gap'
      : 'empty'
  );

  function previewVideoNode(node: HTMLVideoElement, clipId: string): { destroy: () => void } {
    registerPreviewVideo(clipId, node);
    return { destroy: () => registerPreviewVideo(clipId, null) };
  }
</script>

<section class="preview-panel">
  <div class="preview-stage" class:has-video={previewState === 'video'}>
    <div class="preview-canvas" style={`--preview-zoom: ${previewZoom}%; --preview-ratio: ${previewAspectRatio}; --preview-bg: ${previewBackgroundColor}`}>
      {#if previewState === 'video' && activeVideoAsset}
        {#each activeVideoClips as clip (clip.id)}
          {@const asset = assetForClip(clip)}
          {#if asset?.url}
            <!-- svelte-ignore a11y_media_has_caption -->
            <video class="preview-video-layer" use:previewVideoNode={clip.id} src={asset.url} playsinline style={`--clip-x: ${clip.x ?? 50}%; --clip-y: ${clip.y ?? 50}%; --clip-scale: ${clip.scale ?? 1}; --clip-opacity: ${clip.opacity ?? 1}`}></video>
          {/if}
        {/each}
      {:else}
        <div class="preview-placeholder" data-state={previewState}>
          <span class="preview-grid"></span>
          {#if previewState === 'missing-video'}
            <strong>视频素材缺失</strong><span>重新导入对应文件后，画面会回到当前位置</span>
          {:else if previewState === 'audio-subtitle'}
            <strong>音频 + 字幕段</strong><span>当前时段使用项目背景承载声音和字幕</span>
          {:else if previewState === 'audio'}
            <strong>纯音频段</strong><span>当前时段没有视频画面，声音仍会跟随时间线播放</span>
          {:else if previewState === 'subtitle'}
            <strong>字幕段</strong><span>当前时段只有字幕内容，画面保持项目背景</span>
          {:else if previewState === 'gap'}
            <strong>空白时段</strong><span>这里暂时没有片段，时间线会继续向后播放</span>
          {:else}
            <strong>等待素材</strong><span>导入视频、音频或字幕后，可以在时间线上组合剪辑</span>
          {/if}
        </div>
      {/if}
      {#if activeSubtitle}<div class="subtitle-preview" style={subtitlePreviewStyle}>{activeSubtitle}</div>{/if}
    </div>
  </div>
  <div class="transport">
    <button type="button" onclick={togglePlay}>{playing ? '暂停' : '播放'}</button>
    <input class="transport-range" type="range" min="0" max={duration} step="0.04" value={playhead} style={`--range-progress: ${progressPercent}%`} oninput={scrub}>
    <span>{formatTime(playhead)} / {formatTime(duration)}</span>
    <label class="preview-zoom"><span>窗口 {previewZoom}%</span><input type="range" min="45" max="100" step="1" value={previewZoom} oninput={(event) => setPreviewZoom(Number((event.currentTarget as HTMLInputElement).value))}></label>
  </div>
</section>
