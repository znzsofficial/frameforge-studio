<script lang="ts">
  import type { EditorAsset } from './projectTypes';

  let {
    assets,
    selectedAsset,
    dragOver,
    fileAccessSupported,
    formatTime,
    formatFileSize,
    chooseFiles,
    chooseFilesWithAccess,
    addClip
  }: {
    assets: EditorAsset[];
    selectedAsset: EditorAsset | null;
    dragOver: boolean;
    fileAccessSupported: boolean;
    formatTime: (value: number) => string;
    formatFileSize: (value: number) => string;
    chooseFiles: (event: Event) => void;
    chooseFilesWithAccess: () => void | Promise<void>;
    addClip: (asset: EditorAsset) => void;
  } = $props();
</script>

<aside class="media-bin" class:dragging={dragOver}>
  <label class="import-box">
    <input type="file" multiple accept="video/*,audio/*,.mp4,.m4v,.webm,.mov,.qt,.mkv,.mka,.mks,.m4s,.ts,.mts,.m2ts,.mpeg,.mpg,.mpe,.avi,.flv,.ogv,.3gp,.3g2,.mp3,.wav,.wave,.m4a,.aac,.adts,.ogg,.oga,.opus,.weba,.flac,.aif,.aiff,.aifc,.alac,.caf,.wma,.amr,.ac3,.srt,.vtt,.ass,.txt" onchange={chooseFiles}>
    <strong>导入素材</strong>
    <span>拖入视频、音频、字幕</span>
  </label>
  {#if fileAccessSupported}
    <button class="import-access-btn" type="button" onclick={chooseFilesWithAccess}>文件授权</button>
  {/if}
  <div class="asset-list">
    {#each assets as asset (asset.id)}
      <button class:active={selectedAsset?.id === asset.id} class:missing={!!asset.missing} class:warning={!!asset.warnings?.length} type="button" onclick={() => addClip(asset)}>
        <strong>{asset.name}</strong>
        <span>{asset.missing ? '缺失素材，重新导入原文件或同名同长度文件以匹配' : `${asset.kind} · ${formatTime(asset.duration)} · ${formatFileSize(asset.size)}`}</span>
        {#if asset.warnings?.length}<small>{asset.warnings[0]}</small>{/if}
      </button>
    {/each}
  </div>
</aside>
