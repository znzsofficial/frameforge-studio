<script lang="ts">
  import type { EditorAsset, TimelineClip, TimelineTrack, TrackKind } from './projectTypes';

  type Props = {
    tracks: TimelineTrack[];
    selectedClipId: string;
    playhead: number;
    duration: number;
    pxPerSecond: number;
    rulerInterval: number;
    timelineZoom: number;
    timelineContentWidth: number;
    trackHeaderWidth: number;
    timelineMarks: number[];
    snapGuide: number | null;
    minClipDuration: number;
    hasClipboard: boolean;
    draggingClip: boolean;
    historyItems: { id: string; label: string; position: number }[];
    historyPosition: number;
    formatTime: (value: number) => string;
    trackClips: (trackId: string) => TimelineClip[];
    assetForClip: (clip: TimelineClip) => EditorAsset | null;
    canDeleteTrack: (trackId: string) => boolean;
    canPasteToTrack: (trackId: string) => boolean;
    changeTimelineZoom: (delta: number) => void;
    setTimelineZoom: (value: number) => void;
    seekTimeline: (event: PointerEvent, hasTrackHeader?: boolean) => void;
    setPlayheadTime: (value: number) => void;
    selectClip: (clipId: string) => void;
    moveClipDrag: (event: PointerEvent) => void;
    endClipDrag: () => void;
    startClipDrag: (event: PointerEvent, clip: TimelineClip, mode: 'move' | 'trim-start' | 'trim-end') => void;
    startTrackDrag: (event: PointerEvent, trackId: string) => void;
    moveTrackDrag: (event: PointerEvent) => void;
    endTrackDrag: () => void;
    startTrackResize: (event: PointerEvent, trackId: string) => void;
    moveTrackResize: (event: PointerEvent) => void;
    endTrackResize: () => void;
    restoreHistoryPosition: (position: number) => void;
    toggleTrack: (trackId: string, key: 'hidden' | 'muted' | 'locked') => void;
    createTrack: (kind: TrackKind) => void;
    updateTrackName: (trackId: string, name: string) => void;
    removeEmptyTrack: (trackId: string) => void;
    splitSelectedClip: () => void;
    copySelectedClip: () => void;
    pasteClip: (trackId?: string) => void;
    removeSelected: () => void;
    unlinkClipPair: (clipId: string) => void;
  };

  type ContextMenu = {
    x: number;
    y: number;
    kind: 'clip' | 'track' | 'empty';
    track: TimelineTrack;
    clip?: TimelineClip;
  };

  const trackKindOptions: { kind: TrackKind; label: string }[] = [
    { kind: 'video', label: '+ 视频' },
    { kind: 'audio', label: '+ 音频' },
    { kind: 'subtitle', label: '+ 字幕' }
  ];

  let editingTrackId = $state('');
  let editingTrackName = $state('');
  let contextMenu = $state<ContextMenu | null>(null);

  let {
    tracks,
    selectedClipId,
    playhead,
    duration,
    pxPerSecond,
    rulerInterval,
    timelineZoom,
    timelineContentWidth,
    trackHeaderWidth,
    timelineMarks,
    snapGuide,
    minClipDuration,
    hasClipboard,
    draggingClip,
    historyItems,
    historyPosition,
    formatTime,
    trackClips,
    assetForClip,
    canDeleteTrack,
    canPasteToTrack,
    changeTimelineZoom,
    setTimelineZoom,
    seekTimeline,
    setPlayheadTime,
    selectClip,
    moveClipDrag,
    endClipDrag,
    startClipDrag,
    startTrackDrag,
    moveTrackDrag,
    endTrackDrag,
    startTrackResize,
    moveTrackResize,
    endTrackResize,
    restoreHistoryPosition,
    toggleTrack,
    createTrack,
    updateTrackName,
    removeEmptyTrack,
    splitSelectedClip,
    copySelectedClip,
    pasteClip,
    removeSelected,
    unlinkClipPair
  }: Props = $props();

  function clipClass(track: TimelineTrack, asset: EditorAsset | null, clip: TimelineClip): string {
    if (track.kind === 'audio' && clip.linkedRole === 'audio') return 'audio';
    return asset?.kind || track.kind;
  }

  function trackHeight(track: TimelineTrack): number {
    return Math.max(46, Math.min(180, track.height || 62));
  }

  function waveformStyle(value: number): string {
    const height = Math.max(6, Math.round(value * 100));
    return `height: ${height}%`;
  }

  function clipWaveform(asset: EditorAsset | null, clip: TimelineClip): number[][] {
    if (!asset?.waveform?.length || asset.duration <= 0) return [];
    const clipWidth = Math.max(28, clip.duration * pxPerSecond);
    const outputBars = Math.max(48, Math.min(2400, Math.floor(clipWidth / 1.25)));
    const startRatio = Math.max(0, Math.min(1, clip.sourceStart / asset.duration));
    const endRatio = Math.max(startRatio, Math.min(1, (clip.sourceStart + clip.duration) / asset.duration));
    return asset.waveform.slice(0, 2).map(channel => {
      const start = Math.floor(startRatio * channel.length);
      const end = Math.max(start + 1, Math.ceil(endRatio * channel.length));
      const segment = channel.slice(start, end);
      if (segment.length <= outputBars) return segment;
      return Array.from({ length: outputBars }, (_, index) => {
        const from = Math.floor(index * segment.length / outputBars);
        const to = Math.max(from + 1, Math.ceil((index + 1) * segment.length / outputBars));
        return segment.slice(from, to).reduce((peak, value) => Math.max(peak, value), 0);
      });
    });
  }

  function startRename(track: TimelineTrack): void {
    editingTrackId = track.id;
    editingTrackName = track.name;
  }

  function finishRename(): void {
    if (!editingTrackId) return;
    updateTrackName(editingTrackId, editingTrackName);
    editingTrackId = '';
    editingTrackName = '';
  }

  function cancelRename(): void {
    editingTrackId = '';
    editingTrackName = '';
  }

  function handleRenameKey(event: KeyboardEvent): void {
    if (event.key === 'Enter') finishRename();
    if (event.key === 'Escape') cancelRename();
  }

  function menuPosition(event: MouseEvent): { x: number; y: number } {
    return { x: Math.min(event.clientX, window.innerWidth - 190), y: Math.min(event.clientY, window.innerHeight - 250) };
  }

  function openClipMenu(event: MouseEvent, track: TimelineTrack, clip: TimelineClip): void {
    event.preventDefault();
    event.stopPropagation();
    const rect = event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null;
    const time = rect ? clip.timelineStart + Math.max(0, event.clientX - rect.left) / pxPerSecond : clip.timelineStart;
    selectClip(clip.id);
    setPlayheadTime(time);
    contextMenu = { ...menuPosition(event), kind: 'clip', track, clip };
  }

  function openTrackMenu(event: MouseEvent, track: TimelineTrack): void {
    event.preventDefault();
    event.stopPropagation();
    contextMenu = { ...menuPosition(event), kind: 'track', track };
  }

  function openEmptyMenu(event: MouseEvent, track: TimelineTrack): void {
    event.preventDefault();
    const rect = event.currentTarget instanceof HTMLElement ? event.currentTarget.getBoundingClientRect() : null;
    if (rect) setPlayheadTime(Math.max(0, (event.clientX - rect.left) / pxPerSecond));
    contextMenu = { ...menuPosition(event), kind: 'empty', track };
  }

  function closeContextMenu(): void {
    contextMenu = null;
  }

  function runMenuAction(action: () => void): void {
    action();
    closeContextMenu();
  }

  function canSplitContextClip(menu: ContextMenu): boolean {
    const clip = menu.clip;
    return !!clip && playhead - clip.timelineStart > minClipDuration && clip.timelineStart + clip.duration - playhead > minClipDuration;
  }
</script>

<svelte:window onclick={closeContextMenu} onkeydown={(event) => { if (event.key === 'Escape') closeContextMenu(); }} />

<section class="timeline-panel" style={`--track-header-width: ${trackHeaderWidth}px`}>
  <div class="timeline-toolbar">
    <strong>{formatTime(playhead)}</strong>
    <button type="button" aria-label="缩小时间轴" onclick={() => changeTimelineZoom(-12)}>−</button>
    <input type="range" min="0" max="100" step="1" value={timelineZoom} oninput={(event) => setTimelineZoom(Number((event.currentTarget as HTMLInputElement).value))} aria-label="时间轴缩放">
    <button type="button" aria-label="放大时间轴" onclick={() => changeTimelineZoom(12)}>+</button>
    <span>{pxPerSecond}px/s</span>
    <div class="track-add-actions">
      {#each trackKindOptions as option}
        <button type="button" onclick={() => createTrack(option.kind)}>{option.label}</button>
      {/each}
    </div>
  </div>
  <div class="timeline-scroll">
    <div class="timeline-ruler" role="slider" aria-label="时间轴标尺" aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(playhead)} tabindex="0" style={`width: ${timelineContentWidth + trackHeaderWidth}px`} onpointerdown={(event) => seekTimeline(event, true)}>
      <span class="ruler-corner">轨道</span>
      <div class="ruler-lane" style={`left: ${trackHeaderWidth}px; width: ${timelineContentWidth}px; --timeline-grid: ${rulerInterval * pxPerSecond}px`}>
        {#each timelineMarks as mark}<span style={`left: ${mark * pxPerSecond}px`}>{formatTime(mark)}</span>{/each}
      </div>
      {#if snapGuide !== null}<i class="snap-guide" style={`left: ${trackHeaderWidth + snapGuide * pxPerSecond}px`}></i>{/if}
      <i class="playhead" style={`left: ${trackHeaderWidth + playhead * pxPerSecond}px`}></i>
    </div>
    <div class:dragging-clip={draggingClip} class="tracks" role="application" aria-label="多轨时间轴" style={`width: ${timelineContentWidth + trackHeaderWidth}px`} onpointermove={(event) => { moveClipDrag(event); moveTrackDrag(event); moveTrackResize(event); }} onpointerup={() => { endClipDrag(); endTrackDrag(); endTrackResize(); }} onpointercancel={() => { endClipDrag(); endTrackDrag(); endTrackResize(); }}>
      {#each tracks as track (track.id)}
        <div class="track-row" data-track-id={track.id} style={`height: ${trackHeight(track)}px`}>
          <div class="track-name" role="group" oncontextmenu={(event) => openTrackMenu(event, track)}>
            <button class="track-drag-handle" type="button" aria-label={`拖动排序 ${track.name}`} title="拖动排序" onpointerdown={(event) => startTrackDrag(event, track.id)}>⋮⋮</button>
            {#if editingTrackId === track.id}
              <input class="track-name-input" bind:value={editingTrackName} onblur={finishRename} onkeydown={handleRenameKey} aria-label="轨道名称">
            {:else}
              <button class="track-title" type="button" ondblclick={() => startRename(track)} title="双击重命名">{track.name}</button>
            {/if}
            <div class="track-actions">
              {#if track.kind !== 'audio'}<button class:active={!!track.hidden} type="button" aria-label={`${track.hidden ? '显示' : '隐藏'} ${track.name}`} onclick={() => toggleTrack(track.id, 'hidden')}>{track.hidden ? '显' : '隐'}</button>{/if}
              {#if track.kind === 'audio'}<button class:active={!!track.muted} type="button" aria-label={`${track.muted ? '取消静音' : '静音'} ${track.name}`} onclick={() => toggleTrack(track.id, 'muted')}>{track.muted ? '开' : '静'}</button>{/if}
              <button class:active={!!track.locked} type="button" aria-label={`${track.locked ? '解锁' : '锁定'} ${track.name}`} onclick={() => toggleTrack(track.id, 'locked')}>{track.locked ? '解' : '锁'}</button>
              <button type="button" aria-label={`删除空轨道 ${track.name}`} disabled={!canDeleteTrack(track.id)} onclick={() => removeEmptyTrack(track.id)}>删</button>
            </div>
          </div>
          <div class="track-lane" role="slider" aria-label={`${track.name} 时间定位`} aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(playhead)} tabindex="0" style={`width: ${timelineContentWidth}px; --timeline-grid: ${rulerInterval * pxPerSecond}px`} onpointerdown={(event) => seekTimeline(event)} oncontextmenu={(event) => openEmptyMenu(event, track)}>
            {#each trackClips(track.id) as clip (clip.id)}
              {@const asset = assetForClip(clip)}
              {@const waveform = clipWaveform(asset, clip)}
              <button class:selected={clip.id === selectedClipId} class:locked={!!track.locked} class:hidden-track={!!track.hidden || !!track.muted} class:linked={!!clip.linkedClipId} class={`clip ${clipClass(track, asset, clip)}`} type="button" style={`left: ${clip.timelineStart * pxPerSecond}px; width: ${Math.max(28, clip.duration * pxPerSecond)}px`} onpointerdown={(event) => startClipDrag(event, clip, 'move')} oncontextmenu={(event) => openClipMenu(event, track, clip)}>
                <span class="trim left" role="slider" aria-label="裁切片段开头" aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(clip.timelineStart)} tabindex="0" onpointerdown={(event) => startClipDrag(event, clip, 'trim-start')}></span>
                {#if track.kind === 'audio' && waveform.length}
                  <span class="clip-waveform" aria-hidden="true">
                    {#each waveform as channel}
                      <span class="wave-channel">
                        {#each channel as peak}
                          <i style={waveformStyle(peak)}></i>
                        {/each}
                      </span>
                    {/each}
                  </span>
                {/if}
                <span class="clip-label"><strong>{asset?.kind === 'subtitle' ? clip.text || '字幕' : asset?.name || '片段'}</strong><small>{formatTime(clip.duration)}</small></span>
                <span class="trim right" role="slider" aria-label="裁切片段结尾" aria-valuemin="0" aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(clip.timelineStart + clip.duration)} tabindex="0" onpointerdown={(event) => startClipDrag(event, clip, 'trim-end')}></span>
              </button>
            {/each}
            <button class="track-resize-handle" type="button" aria-label={`调整 ${track.name} 高度`} title="拖动调整轨道高度" onpointerdown={(event) => startTrackResize(event, track.id)}></button>
          </div>
        </div>
      {/each}
    </div>
  </div>

  <div class="timeline-history" aria-label="时间线历史记录">
    <strong>历史</strong>
    <div class="history-strip">
      {#each historyItems as item (item.id)}
        <button class:current={item.position === historyPosition} type="button" onclick={() => restoreHistoryPosition(item.position)}>
          <span>{item.position + 1}</span>{item.label}
        </button>
      {/each}
    </div>
  </div>

  {#if contextMenu}
    {@const menu = contextMenu}
    <div class="context-menu" style={`left: ${menu.x}px; top: ${menu.y}px`} role="menu" tabindex="0" onclick={(event) => event.stopPropagation()} onkeydown={(event) => event.stopPropagation()}>
      {#if menu.kind === 'clip'}
        <strong>{menu.clip ? '片段' : '时间轴'}</strong>
        <button type="button" disabled={!canSplitContextClip(menu) || menu.track.locked} onclick={() => runMenuAction(splitSelectedClip)}>在此拆分</button>
        <button type="button" onclick={() => runMenuAction(copySelectedClip)}>复制片段</button>
        <button type="button" disabled={!hasClipboard || !canPasteToTrack(menu.track.id)} onclick={() => runMenuAction(() => pasteClip(menu.track.id))}>粘贴到此处</button>
        {#if menu.clip?.linkedClipId}<button type="button" onclick={() => runMenuAction(() => menu.clip && unlinkClipPair(menu.clip.id))}>解绑音频</button>{/if}
        <button type="button" class="danger-item" disabled={menu.track.locked} onclick={() => runMenuAction(removeSelected)}>删除片段</button>
      {:else if menu.kind === 'track'}
        <strong>{menu.track.name}</strong>
        <button type="button" onclick={() => runMenuAction(() => startRename(menu.track))}>重命名轨道</button>
        {#if menu.track.kind !== 'audio'}<button type="button" onclick={() => runMenuAction(() => toggleTrack(menu.track.id, 'hidden'))}>{menu.track.hidden ? '显示轨道' : '隐藏轨道'}</button>{/if}
        {#if menu.track.kind === 'audio'}<button type="button" onclick={() => runMenuAction(() => toggleTrack(menu.track.id, 'muted'))}>{menu.track.muted ? '取消静音' : '静音轨道'}</button>{/if}
        <button type="button" onclick={() => runMenuAction(() => toggleTrack(menu.track.id, 'locked'))}>{menu.track.locked ? '解锁轨道' : '锁定轨道'}</button>
        <button type="button" disabled={!canDeleteTrack(menu.track.id)} class="danger-item" onclick={() => runMenuAction(() => removeEmptyTrack(menu.track.id))}>删除空轨道</button>
      {:else}
        <strong>{formatTime(playhead)}</strong>
        <button type="button" disabled={!hasClipboard || !canPasteToTrack(menu.track.id)} onclick={() => runMenuAction(() => pasteClip(menu.track.id))}>粘贴到此处</button>
        <button type="button" onclick={() => runMenuAction(() => createTrack('video'))}>新增视频轨</button>
        <button type="button" onclick={() => runMenuAction(() => createTrack('audio'))}>新增音频轨</button>
        <button type="button" onclick={() => runMenuAction(() => createTrack('subtitle'))}>新增字幕轨</button>
      {/if}
    </div>
  {/if}
</section>
