<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import EditorHeader from './EditorHeader.svelte';
  import EditorSettingsDialog from './EditorSettingsDialog.svelte';
  import InspectorPanel from './InspectorPanel.svelte';
  import MediaBin from './MediaBin.svelte';
  import PreviewPanel from './PreviewPanel.svelte';
  import TimelinePanel from './TimelinePanel.svelte';
  import { terminateFfmpeg, type FfmpegProgress, type ProcessedFile } from '../video/ffmpegTools';
  import { formatFileSize, toError } from '../shared/utils';
  import { exportEditorProject } from './exportAction';
  import { clearAutosaveDraft, readAutosaveDraft, writeAutosaveDraft, type AutosaveDraft } from './persistence/autosave';
  import { audioWaveform, audioWaveformResult, classifyFile, createSubtitleClips, detectVideoAudio, mediaMetadata } from './persistence/assetImport';
  import { pickAssetFiles, restoreAssetsFromHandles, saveAssetHandle, supportsFileSystemAccess, type FileSystemFileHandleLike } from './persistence/fileHandles';
  import { findAssetMatch } from './persistence/projectFile';
  import { parseSubtitleCues } from './persistence/subtitleFile';
  import { readEditorProject, saveEditorProject } from './projectActions';
  import { createPreviewPlayback } from './previewPlayback';
  import { defaultRenderSettings, defaultSubtitleStyle, type EditorAsset, type EditorProject, type RenderSettings, type SubtitleStyle, type TimelineClip, type TimelineTrack, type TrackKind } from './projectTypes';
  import { preflightEditorProject } from './render/preflight';
  import { createSnapshot, snapshotsEqual, type EditorHistorySnapshot } from './state/history';
  import { addClipForAsset, pasteCopiedClip, removeClip, splitClip, toggleTrackState, updateClip } from './state/editorCommands';
  import { addTrack, canDeleteEmptyTrack, deleteEmptyTrack, renameTrack, reorderTrack } from './state/trackCommands';
  import { clipsForTrack, findClipAt, findTopClipAt, formatTimelineTime, rulerMarks, rulerStep, snapTime, timelineDuration, timelineScale, timelineWidth } from './state/timelineMath';

  type TaskStatus = 'idle' | 'loading' | 'done' | 'error';
  type DragMode = 'move' | 'trim-start' | 'trim-end';
  type ClipDrag = { id: string; mode: DragMode; pointerX: number; start: number; sourceStart: number; duration: number; trackId: string };
  type TrackResize = { id: string; pointerY: number; height: number };
  type HistoryEntry = { id: string; label: string; snapshot: EditorHistorySnapshot };

  const trackHeaderWidth = 132;
  const defaultTrackHeight = 62;
  const minTrackHeight = 46;
  const maxTrackHeight = 180;
  const minClipDuration = 0.2;
  const defaultTracks: TimelineTrack[] = [
    { id: 'video-1', kind: 'video', name: '视频轨', order: 0 },
    { id: 'audio-1', kind: 'audio', name: '音频轨 1', order: 1 },
    { id: 'audio-2', kind: 'audio', name: '音频轨 2', order: 2 },
    { id: 'subtitle-1', kind: 'subtitle', name: '字幕轨', order: 3 }
  ];
  const widthOptions = [
    { code: 'source', name: '跟随项目 16:9' },
    { code: '1920x1080', name: '1920×1080 横屏' },
    { code: '1280x720', name: '1280×720 横屏' },
    { code: '854x480', name: '854×480 横屏' },
    { code: '1080x1920', name: '1080×1920 竖屏' },
    { code: '720x1280', name: '720×1280 竖屏' },
    { code: '1080x1080', name: '1080×1080 方形' },
    { code: '720x720', name: '720×720 方形' },
    { code: '1440x1080', name: '1440×1080 4:3' },
    { code: '960x720', name: '960×720 4:3' }
  ];
  const fpsOptions = [{ code: 'source', name: '原始' }, { code: '60', name: '60 fps' }, { code: '30', name: '30 fps' }, { code: '24', name: '24 fps' }];
  const presetOptions = ['ultrafast', 'superfast', 'veryfast', 'faster', 'fast', 'medium'].map(code => ({ code, name: code }));
  const videoRateModeOptions = [{ code: 'crf', name: 'CRF 质量' }, { code: 'bitrate', name: '固定码率' }];
  const audioModeOptions = [{ code: 'mix', name: '混合音频' }, { code: 'mute', name: '静音' }];
  const rangeModeOptions = [{ code: 'timeline', name: '全时间轴' }, { code: 'custom', name: '自定义范围' }];
  const subtitleModeOptions = [{ code: 'burn', name: '烧录到画面' }, { code: 'sidecar', name: '单独导出 SRT' }, { code: 'none', name: '不导出字幕' }];
  const formatOptions = [{ code: 'mp4', name: 'MP4' }, { code: 'webm', name: 'WebM' }, { code: 'mkv', name: 'MKV' }];
  const videoCodecOptions = [{ code: 'h264', name: 'H.264' }, { code: 'vp9', name: 'VP9' }];
  const audioCodecOptions = [{ code: 'aac', name: 'AAC' }, { code: 'opus', name: 'Opus' }];
  const exportEngineOptions = [{ code: 'prefer-mediabunny', name: '优先 Mediabunny' }, { code: 'ffmpeg', name: '直接 FFmpeg' }];
  const audioBitrateOptions = [{ code: '96k', name: '96k' }, { code: '128k', name: '128k' }, { code: '160k', name: '160k' }, { code: '192k', name: '192k' }, { code: '256k', name: '256k' }, { code: '320k', name: '320k' }, { code: '384k', name: '384k' }, { code: '512k', name: '512k' }];
  const audioSampleRateOptions = [{ code: 'source', name: '跟随源' }, { code: '44100', name: '44.1 kHz' }, { code: '48000', name: '48 kHz' }, { code: '96000', name: '96 kHz' }];
  const initialAutosaveDraft = readAutosaveDraft();

  let assets: EditorAsset[] = $state([]);
  let tracks: TimelineTrack[] = $state(defaultTracks.map(track => ({ ...track })));
  let clips: TimelineClip[] = $state([]);
  let selectedClipId = $state('');
  let playhead = $state(0);
  let playing = $state(false);
  const previewVideos = new Map<string, HTMLVideoElement>();
  let dragOver = $state(false);
  let clipDrag = $state<ClipDrag | null>(null);
  let trackDrag: { id: string } | null = null;
  let trackResize: TrackResize | null = null;
  let openSelect = $state('');
  let status = $state<TaskStatus>('idle');
  let message = $state('');
  let progress = $state(0);
  let output = $state<ProcessedFile | null>(null);
  let activeRun: AbortController | null = null;
  let settings = $state<RenderSettings>({ ...defaultRenderSettings });
  let subtitleStyle = $state<SubtitleStyle>({ ...defaultSubtitleStyle });
  let undoStack: HistoryEntry[] = $state([]);
  let redoStack: HistoryEntry[] = $state([]);
  let dragSnapshot: EditorHistorySnapshot | null = null;
  let timelineZoom = $state(25);
  let previewZoom = $state(70);
  let snapGuide = $state<number | null>(null);
  let clipboardClip = $state<TimelineClip | null>(null);
  let autosaveDraft = $state<AutosaveDraft | null>(initialAutosaveDraft);
  let autosavePaused = $state(!!initialAutosaveDraft);
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  let settingsDialog = $state<'' | 'project' | 'export'>('');

  const duration = $derived(timelineDuration(clips));
  const pxPerSecond = $derived(timelineScale(timelineZoom));
  const rulerInterval = $derived(rulerStep(pxPerSecond));
  const timelineContentWidth = $derived(timelineWidth(duration, pxPerSecond));
  const timelineMarks = $derived(rulerMarks(duration, rulerInterval));
  const selectedClip = $derived(clips.find(clip => clip.id === selectedClipId) || null);
  const selectedAsset = $derived(selectedClip ? assets.find(asset => asset.id === selectedClip.assetId) || null : null);
  const selectedTrack = $derived(selectedClip ? tracks.find(track => track.id === selectedClip.trackId) || null : null);
  const canSplitSelected = $derived(!!selectedClip && !selectedTrack?.locked && playhead - selectedClip.timelineStart > minClipDuration && selectedClip.timelineStart + selectedClip.duration - playhead > minClipDuration);
  const activeVideoClip = $derived(findTopClipAt(tracks, clips, 'video', playhead));
  const activeVideoAsset = $derived(activeVideoClip ? assetForClip(activeVideoClip) : null);
  const activeVideoClips = $derived(clips.filter(clip => {
    const track = tracks.find(track => track.id === clip.trackId);
    return track?.kind === 'video' && !track.hidden && playhead >= clip.timelineStart && playhead < clip.timelineStart + clip.duration;
  }).sort((a, b) => (tracks.find(track => track.id === b.trackId)?.order ?? 0) - (tracks.find(track => track.id === a.trackId)?.order ?? 0)));
  const activeAudioClips = $derived(clips.filter(clip => {
    const track = tracks.find(track => track.id === clip.trackId);
    const asset = assets.find(asset => asset.id === clip.assetId);
    return track?.kind === 'audio' && !track.muted && (asset?.kind === 'audio' || (clip.linkedRole === 'audio' && asset?.hasAudio !== false)) && playhead >= clip.timelineStart && playhead < clip.timelineStart + clip.duration;
  }));
  const activeSubtitle = $derived(findClipAt(tracks, clips, 'subtitle', playhead)?.text || '');
  const project = $derived<EditorProject>({ assets, tracks, clips, duration });
  const preflight = $derived(preflightEditorProject(project, settings));
  const subtitlePreviewStyle = $derived(`--subtitle-size: ${subtitleStyle.fontSize}px; --subtitle-color: ${subtitleStyle.color}; --subtitle-outline: ${subtitleStyle.outlineColor}; --subtitle-bottom: ${subtitleStyle.bottom}px; --subtitle-align: ${subtitleStyle.align}; --subtitle-bg: ${subtitleStyle.background ? 'rgb(0 0 0 / 0.58)' : 'transparent'};`);
  const previewAspectRatio = $derived(outputAspectRatio(settings.width));
  const timelineHistory = $derived([
    ...undoStack.map((entry, index) => ({ ...entry, position: index })),
    { id: 'current', label: '当前状态', snapshot: snapshot(), position: undoStack.length },
    ...[...redoStack].reverse().map((entry, index) => ({ ...entry, position: undoStack.length + index + 1 }))
  ]);
  const playback = createPreviewPlayback({
    tick,
    getPlaying: () => playing,
    setPlaying: value => playing = value,
    getPlayhead: () => playhead,
    setPlayhead: value => playhead = value,
    getDuration: () => duration,
    getPreviewVideo: clipId => previewVideos.get(clipId) || null,
    getActiveVideoClips: () => activeVideoClips,
    getActiveAudioClips: () => activeAudioClips,
    assetForClip
  });

  function id(prefix: string): string {
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  }

  function snapshot(): EditorHistorySnapshot {
    return createSnapshot(assets, tracks, clips, settings, subtitleStyle, selectedClipId, playhead);
  }

  function restoreSnapshot(next: EditorHistorySnapshot): void {
    assets = next.assets.map(asset => ({ ...asset }));
    tracks = next.tracks.map(track => ({ ...track }));
    clips = next.clips.map(clip => ({ ...clip }));
    settings = { ...next.settings };
    subtitleStyle = { ...next.subtitleStyle };
    selectedClipId = next.selectedClipId;
    playhead = next.playhead;
    void playback.sync();
  }

  function pushHistory(before = snapshot(), label = '编辑时间线'): void {
    const current = snapshot();
    if (snapshotsEqual(before, current)) return;
    undoStack = [...undoStack, { id: id('history'), label, snapshot: before }].slice(-80);
    redoStack = [];
  }

  function undo(): void {
    const previous = undoStack.at(-1);
    if (!previous) return;
    redoStack = [...redoStack, { id: id('history'), label: '重做点', snapshot: snapshot() }].slice(-80);
    undoStack = undoStack.slice(0, -1);
    restoreSnapshot(previous.snapshot);
  }

  function redo(): void {
    const next = redoStack.at(-1);
    if (!next) return;
    undoStack = [...undoStack, { id: id('history'), label: next.label, snapshot: snapshot() }].slice(-80);
    redoStack = redoStack.slice(0, -1);
    restoreSnapshot(next.snapshot);
  }

  function restoreHistoryPosition(position: number): void {
    if (position === undoStack.length) return;
    const redoOrdered = [...redoStack].reverse();
    const current = { id: id('history'), label: '当前状态', snapshot: snapshot() };
    const history = [...undoStack, current, ...redoOrdered];
    const target = history[position];
    if (!target) return;
    undoStack = history.slice(0, position).slice(-80);
    redoStack = history.slice(position + 1).reverse().slice(-80);
    restoreSnapshot(target.snapshot);
  }

  async function hydrateAssetWaveforms(nextAssets: EditorAsset[]): Promise<void> {
    const hydrated = await Promise.all(nextAssets.map(async asset => {
      if (asset.waveform || asset.missing || !asset.file) return asset;
      if (asset.kind !== 'audio' && !(asset.kind === 'video' && asset.hasAudio !== false)) return asset;
      return { ...asset, waveform: await audioWaveform(asset.file) };
    }));
    assets = hydrated;
  }

  function handleKeydown(event: KeyboardEvent): void {
    const target = event.target as HTMLElement | null;
    const editing = target?.matches('input, textarea, [contenteditable="true"]');
    if (editing) return;
    const key = event.key.toLowerCase();
    if (event.ctrlKey && key === 'z' && event.shiftKey) {
      event.preventDefault();
      redo();
    } else if (event.ctrlKey && key === 'z') {
      event.preventDefault();
      undo();
    } else if (event.ctrlKey && key === 'y') {
      event.preventDefault();
      redo();
    } else if (event.ctrlKey && key === 's') {
      event.preventDefault();
      if (assets.length > 0 || clips.length > 0) saveProject();
    } else if (event.ctrlKey && key === 'b') {
      event.preventDefault();
      splitSelectedClip();
    } else if (event.ctrlKey && key === 'c') {
      event.preventDefault();
      copySelectedClip();
    } else if (event.ctrlKey && key === 'v') {
      event.preventDefault();
      pasteClip();
    } else if (event.key === ' ') {
      event.preventDefault();
      togglePlay();
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      removeSelected();
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const step = event.shiftKey ? 1 : 0.1;
      const direction = event.key === 'ArrowRight' ? 1 : -1;
      playhead = Math.max(0, Math.min(duration, playhead + direction * step));
      playback.resetClock();
      void playback.sync();
    }
  }

  async function importFiles(fileList: FileList | File[], handles = new Map<File, FileSystemFileHandleLike>()): Promise<void> {
    const files = Array.from(fileList);
    discardPendingAutosaveForNewWork();
    const before = snapshot();
    let changed = false;
    let hasExistingVideo = assets.some(asset => asset.kind === 'video');
    const importWarnings: string[] = [];
    let skipped = 0;
    for (const file of files) {
      const kind = classifyFile(file);
      if (!kind) {
        skipped += 1;
        continue;
      }
      const subtitleCues = kind === 'subtitle' && /\.(srt|vtt)$/i.test(file.name) ? parseSubtitleCues(await file.text()) : [];
      const metadata = kind === 'subtitle' ? { duration: Math.max(3, subtitleCues.at(-1)?.end || 3) } : await mediaMetadata(file, kind);
      const hasAudio = kind === 'video' ? await detectVideoAudio(file) : kind === 'audio' ? true : undefined;
      const waveformResult = kind === 'audio' || (kind === 'video' && hasAudio !== false) ? await audioWaveformResult(file) : {};
      const warnings = [...metadata.warnings || [], ...(waveformResult.warning ? [waveformResult.warning] : [])];
      if (warnings.length > 0) importWarnings.push(`${file.name}：${warnings.join('；')}`);
      const asset: EditorAsset = {
        id: id('asset'),
        file,
        url: URL.createObjectURL(file),
        name: file.name,
        kind,
        duration: metadata.duration,
        size: file.size,
        lastModified: file.lastModified,
        hasAudio,
        width: metadata.width,
        height: metadata.height,
        waveform: waveformResult.waveform,
        warnings,
        missing: false
      };
      const missing = findAssetMatch(assets, file, kind, asset.duration);
      if (missing) {
        assets = assets.map(item => item.id === missing.id ? { ...item, file, url: asset.url, duration: asset.duration, hasAudio: asset.hasAudio, width: asset.width, height: asset.height, waveform: asset.waveform, warnings: asset.warnings, missing: false } : item);
        const handle = handles.get(file);
        if (handle) void saveAssetHandle(missing.id, handle);
        changed = true;
      } else {
        assets = [...assets, asset];
        const handle = handles.get(file);
        if (handle) void saveAssetHandle(asset.id, handle);
        if (kind === 'video' && !hasExistingVideo && asset.width && asset.height) {
          settings = { ...settings, width: `${asset.width}x${asset.height}` };
          hasExistingVideo = true;
        }
        if (kind === 'subtitle') {
          const result = createSubtitleClips(asset, subtitleCues, tracks, clips, () => id('clip'));
          clips = result.clips;
          selectedClipId = result.selectedClipId;
        }
        else addClip(asset, false);
        changed = true;
      }
    }
    if (changed) {
      pushHistory(before, '导入素材');
      status = importWarnings.length > 0 ? 'error' : 'idle';
      message = [
        `已导入素材${skipped > 0 ? `，跳过 ${skipped} 个不支持的文件` : ''}`,
        ...importWarnings.slice(0, 8)
      ].join('\n');
    } else if (skipped > 0) {
      status = 'error';
      message = `未导入素材：${skipped} 个文件不是支持的媒体或字幕格式`;
    }
  }

  async function chooseFilesWithAccess(): Promise<void> {
    if (!supportsFileSystemAccess()) return;
    try {
      const picked = await pickAssetFiles();
      await importFiles(picked.map(item => item.file), new Map(picked.map(item => [item.file, item.handle])));
    } catch (error) {
      if (toError(error).name === 'AbortError') return;
      status = 'error';
      message = toError(error).message || '授权导入失败';
    }
  }

  function addClip(asset: EditorAsset, recordHistory = true): void {
    const before = recordHistory ? snapshot() : null;
    const result = addClipForAsset(asset, tracks, clips, () => id('clip'));
    if (!result) return;
    clips = result.clips;
    selectedClipId = result.selectedClipId;
    if (before) pushHistory(before, '添加片段');
  }

  function chooseFiles(event: Event): void {
    const input = event.currentTarget as HTMLInputElement;
    if (input.files) void importFiles(input.files);
    input.value = '';
  }

  async function importProject(event: Event): Promise<void> {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    discardPendingAutosaveForNewWork();
    try {
      const before = snapshot();
      const imported = await readEditorProject(file);
      assets = imported.assets;
      tracks = imported.tracks;
      clips = imported.clips;
      settings = imported.settings;
      subtitleStyle = { ...defaultSubtitleStyle, ...imported.subtitleStyle };
      const restored = await restoreAssetsFromHandles(assets);
      assets = restored.assets;
      void hydrateAssetWaveforms(assets);
      selectedClipId = '';
      playhead = 0;
      status = 'idle';
      message = restored.restored > 0 ? `项目已导入，已自动恢复 ${restored.restored} 个素材` : '项目已导入，请重新导入缺失素材';
      pushHistory(before, '打开项目');
    } catch (error) {
      status = 'error';
      message = toError(error).message || '项目导入失败';
    } finally {
      input.value = '';
    }
  }

  function saveProject(): void {
    saveEditorProject(assets, tracks, clips, settings, subtitleStyle);
  }

  function restoreAutosave(): void {
    const draft = autosaveDraft;
    if (!draft) return;
    const before = snapshot();
    assets = draft.assets;
    tracks = draft.tracks;
    clips = draft.clips;
    settings = draft.settings;
    subtitleStyle = { ...defaultSubtitleStyle, ...draft.subtitleStyle };
    void restoreAssetsFromHandles(assets).then(restored => {
      assets = restored.assets;
      void hydrateAssetWaveforms(assets);
      if (restored.restored > 0) message = `已恢复自动保存草稿，并自动恢复 ${restored.restored} 个素材`;
    });
    selectedClipId = '';
    playhead = 0;
    autosaveDraft = null;
    autosavePaused = false;
    status = 'idle';
    message = '已恢复自动保存草稿，请重新导入缺失素材';
    pushHistory(before, '恢复草稿');
  }

  function dismissAutosave(): void {
    clearAutosaveDraft();
    autosaveDraft = null;
    autosavePaused = false;
  }

  function discardPendingAutosaveForNewWork(): void {
    if (!autosaveDraft) return;
    clearAutosaveDraft();
    autosaveDraft = null;
    autosavePaused = false;
  }

  function formatAutosaveTime(value: number): string {
    return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(value);
  }

  function onDrop(event: DragEvent): void {
    event.preventDefault();
    dragOver = false;
    if (event.dataTransfer?.files) void importFiles(event.dataTransfer.files);
  }

  function assetForClip(clip: TimelineClip): EditorAsset | null {
    return assets.find(asset => asset.id === clip.assetId) || null;
  }

  function trackForClip(clip: TimelineClip): TimelineTrack | null {
    return tracks.find(track => track.id === clip.trackId) || null;
  }

  function syncLinkedClipState(nextClips: TimelineClip[], changedClipId: string): TimelineClip[] {
    const changed = nextClips.find(clip => clip.id === changedClipId);
    if (!changed?.linkedClipId) return nextClips;
    return nextClips.map(clip => clip.id === changed.linkedClipId ? { ...clip, timelineStart: changed.timelineStart, sourceStart: changed.sourceStart, duration: changed.duration } : clip);
  }

  function unlinkClipPair(clipId: string): void {
    const clip = clips.find(clip => clip.id === clipId);
    if (!clip?.linkedClipId) return;
    if (linkedPairLocked(clip)) return;
    const before = snapshot();
    clips = clips.map(item => item.id === clip.id || item.id === clip.linkedClipId ? { ...item, linkedClipId: undefined, linkedRole: undefined } : item);
    pushHistory(before, '解绑音频');
  }

  function linkedPairLocked(clip: TimelineClip): boolean {
    if (trackForClip(clip)?.locked) return true;
    const linkedClip = clip.linkedClipId ? clips.find(item => item.id === clip.linkedClipId) : null;
    return !!linkedClip && !!trackForClip(linkedClip)?.locked;
  }

  function trackClips(trackId: string): TimelineClip[] {
    return clipsForTrack(clips, trackId);
  }

  function startClipDrag(event: PointerEvent, clip: TimelineClip, mode: DragMode): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (linkedPairLocked(clip)) return;
    selectedClipId = clip.id;
    dragSnapshot = snapshot();
    clipDrag = { id: clip.id, mode, pointerX: event.clientX, start: clip.timelineStart, sourceStart: clip.sourceStart, duration: clip.duration, trackId: clip.trackId };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moveClipDrag(event: PointerEvent): void {
    if (!clipDrag) return;
    const delta = (event.clientX - clipDrag.pointerX) / pxPerSecond;
    snapGuide = null;
    clips = clips.map(clip => {
      if (clip.id !== clipDrag?.id) return clip;
      const asset = assetForClip(clip);
      if (clipDrag.mode === 'move') {
        let timelineStart = Math.max(0, clipDrag.start + delta);
        const targetTrackId = trackIdFromPoint(event.clientX, event.clientY, clip);
        if (!event.altKey) {
          const snapped = snapTime(timelineStart, snapTargets(clip.id), 10 / pxPerSecond);
          timelineStart = Math.max(0, snapped.value);
          snapGuide = snapped.target;
        }
        return { ...clip, timelineStart, trackId: targetTrackId || clip.trackId };
      }
      if (clipDrag.mode === 'trim-start') {
        const trim = Math.max(-clipDrag.sourceStart, Math.min(delta, clipDrag.duration - minClipDuration));
        let timelineStart = Math.max(0, clipDrag.start + trim);
        let sourceStart = Math.max(0, clipDrag.sourceStart + trim);
        let duration = clipDrag.duration - trim;
        if (!event.altKey) {
          const snapped = snapTime(timelineStart, snapTargets(clip.id), 10 / pxPerSecond);
          if (snapped.target !== null) {
            const adjust = Math.max(-sourceStart, Math.min(snapped.value - timelineStart, duration - minClipDuration));
            timelineStart = Math.max(0, timelineStart + adjust);
            sourceStart = Math.max(0, sourceStart + adjust);
            duration = Math.max(minClipDuration, duration - adjust);
            snapGuide = timelineStart;
          }
        }
        return { ...clip, timelineStart, sourceStart, duration };
      }
      const maxDuration = asset ? Math.max(minClipDuration, asset.duration - clip.sourceStart) : 3600;
      let duration = Math.max(minClipDuration, Math.min(maxDuration, clipDrag.duration + delta));
      if (!event.altKey) {
        const snapped = snapTime(clip.timelineStart + duration, snapTargets(clip.id), 10 / pxPerSecond);
        if (snapped.target !== null) {
          duration = Math.max(minClipDuration, Math.min(maxDuration, snapped.value - clip.timelineStart));
          snapGuide = snapped.target;
        }
      }
      return { ...clip, duration };
    });
    clips = syncLinkedClipState(clips, clipDrag.id);
  }

  function trackIdFromPoint(x: number, y: number, clip: TimelineClip): string | null {
    if (!clipDrag) return null;
    const sourceTrack = tracks.find(track => track.id === clipDrag?.trackId);
    const targetTrack = tracks.find(track => track.id === rowTrackIdFromPoint(x, y));
    if (!sourceTrack || !targetTrack || targetTrack.locked || targetTrack.kind !== sourceTrack.kind) return null;
    return targetTrack.id;
  }

  function rowTrackIdFromPoint(x: number, y: number): string | undefined {
    for (const element of document.elementsFromPoint(x, y)) {
      if (!(element instanceof HTMLElement)) continue;
      const row = element.closest<HTMLElement>('[data-track-id]');
      if (row?.dataset.trackId) return row.dataset.trackId;
    }
  }

  function endClipDrag(): void {
    if (!clipDrag) return;
    if (dragSnapshot) pushHistory(dragSnapshot, clipDrag.mode === 'move' ? '移动片段' : '裁切片段');
    dragSnapshot = null;
    snapGuide = null;
    clipDrag = null;
  }

  function snapTargets(activeClipId: string): number[] {
    const edges = clips.flatMap(clip => clip.id === activeClipId ? [] : [clip.timelineStart, clip.timelineStart + clip.duration]);
    const grid = rulerMarks(duration, rulerInterval);
    return [0, playhead, ...edges, ...grid].filter(value => Number.isFinite(value) && value >= 0);
  }

  const formatTime = formatTimelineTime;

  function togglePlay(): void {
    playback.toggle();
  }

  function scrub(event: Event): void {
    playhead = Number((event.currentTarget as HTMLInputElement).value);
    playback.resetClock();
    void playback.sync();
  }

  function seekTimeline(event: PointerEvent, hasTrackHeader = false): void {
    if (clipDrag) return;
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const x = Math.max(0, event.clientX - rect.left - (hasTrackHeader ? trackHeaderWidth : 0));
    playhead = Math.max(0, Math.min(duration, x / pxPerSecond));
    playback.resetClock();
    void playback.sync();
  }

  function setPlayheadTime(value: number): void {
    playhead = Math.max(0, Math.min(duration, value));
    playback.resetClock();
    void playback.sync();
  }

  function selectClip(clipId: string): void {
    selectedClipId = clipId;
  }

  function registerPreviewVideo(clipId: string, element: HTMLVideoElement | null): void {
    if (element) previewVideos.set(clipId, element);
    else previewVideos.delete(clipId);
  }

  function changeTimelineZoom(delta: number): void {
    timelineZoom = Math.max(0, Math.min(100, timelineZoom + delta));
  }

  function updateSelected<K extends keyof TimelineClip>(key: K, value: TimelineClip[K]): void {
    if (!selectedClip) return;
    if (linkedPairLocked(selectedClip)) return;
    const before = snapshot();
    clips = updateClip(clips, selectedClip.id, key, value);
    if (key === 'timelineStart' || key === 'sourceStart' || key === 'duration') clips = syncLinkedClipState(clips, selectedClip.id);
    pushHistory(before, '编辑片段');
  }

  function removeSelected(): void {
    if (!selectedClipId) return;
    if (selectedClip && linkedPairLocked(selectedClip)) return;
    const before = snapshot();
    const linkedClipId = selectedClip?.linkedClipId;
    clips = removeClip(linkedClipId ? removeClip(clips, linkedClipId) : clips, selectedClipId);
    selectedClipId = '';
    pushHistory(before, '删除片段');
  }

  function splitSelectedClip(): void {
    if (!selectedClip || linkedPairLocked(selectedClip)) return;
    const offset = playhead - selectedClip.timelineStart;
    if (selectedClip.linkedClipId) {
      const linkedClip = clips.find(clip => clip.id === selectedClip.linkedClipId);
      if (!linkedClip || offset <= minClipDuration || selectedClip.duration - offset <= minClipDuration) return;
      const before = snapshot();
      const rightSelectedId = id('clip');
      const rightLinkedId = id('clip');
      const rightSelected: TimelineClip = { ...selectedClip, id: rightSelectedId, timelineStart: playhead, sourceStart: selectedClip.sourceStart + offset, duration: selectedClip.duration - offset, linkedClipId: rightLinkedId };
      const rightLinked: TimelineClip = { ...linkedClip, id: rightLinkedId, timelineStart: playhead, sourceStart: linkedClip.sourceStart + offset, duration: linkedClip.duration - offset, linkedClipId: rightSelectedId };
      clips = clips.map(clip => {
        if (clip.id === selectedClip.id) return { ...clip, duration: offset };
        if (clip.id === linkedClip.id) return { ...clip, duration: offset };
        return clip;
      }).concat(rightSelected, rightLinked);
      selectedClipId = rightSelectedId;
      pushHistory(before, '拆分片段');
      return;
    }
    const before = snapshot();
    const result = splitClip(clips, selectedClip, playhead, minClipDuration, () => id('clip'));
    if (!result) return;
    clips = result.clips;
    selectedClipId = result.selectedClipId;
    pushHistory(before, '拆分片段');
  }

  function copySelectedClip(): void {
    if (!selectedClip) return;
    clipboardClip = { ...selectedClip };
  }

  function pasteClip(trackId?: string): void {
    const copied = clipboardClip;
    if (!copied) return;
    const targetTrack = tracks.find(track => track.id === (trackId || copied.trackId));
    const copiedAsset = assets.find(asset => asset.id === copied.assetId);
    const copiedKind = copied.linkedRole === 'audio' ? 'audio' : copiedAsset?.kind;
    if (!targetTrack || targetTrack.locked || !copiedKind || targetTrack.kind !== copiedKind) return;
    const before = snapshot();
    const result = pasteCopiedClip(clips, copied, playhead, () => id('clip'), targetTrack.id);
    clips = result.clips;
    selectedClipId = result.selectedClipId;
    pushHistory(before, '粘贴片段');
  }

  function canPasteToTrack(trackId: string): boolean {
    if (!clipboardClip) return false;
    const targetTrack = tracks.find(track => track.id === trackId);
    const copiedAsset = assets.find(asset => asset.id === clipboardClip?.assetId);
    const copiedKind = clipboardClip.linkedRole === 'audio' ? 'audio' : copiedAsset?.kind;
    return !!targetTrack && !targetTrack.locked && !!copiedKind && targetTrack.kind === copiedKind;
  }

  function updateSetting<K extends keyof RenderSettings>(key: K, value: RenderSettings[K]): void {
    const before = snapshot();
    settings = normalizeRenderSettings({ ...settings, [key]: value });
    pushHistory(before, '修改导出设置');
  }

  function normalizeRenderSettings(next: RenderSettings): RenderSettings {
    const normalized = { ...next };
    if (normalized.format === 'webm') {
      normalized.videoCodec = 'vp9';
      normalized.audioCodec = 'opus';
    }
    if (normalized.format === 'mp4') {
      normalized.videoCodec = 'h264';
      normalized.audioCodec = 'aac';
    }
    normalized.videoBitrate = normalized.videoBitrate.trim() || '2500k';
    normalized.audioBitrate = normalized.audioBitrate.trim() || '160k';
    normalized.audioSampleRate = normalized.audioSampleRate.trim() || '48000';
    if (normalized.rangeMode === 'custom' && normalized.rangeEnd <= normalized.rangeStart) {
      normalized.rangeEnd = Math.max(normalized.rangeStart + 0.1, duration);
    }
    return normalized;
  }

  function updateSubtitleStyle<K extends keyof SubtitleStyle>(key: K, value: SubtitleStyle[K]): void {
    const before = snapshot();
    subtitleStyle = { ...subtitleStyle, [key]: value };
    pushHistory(before, '修改字幕样式');
  }

  function toggleTrack(trackId: string, key: 'hidden' | 'muted' | 'locked'): void {
    const before = snapshot();
    tracks = toggleTrackState(tracks, trackId, key);
    if (selectedClip?.trackId === trackId && key === 'locked') selectedClipId = '';
    pushHistory(before, '切换轨道状态');
    void playback.sync();
  }

  function createTrack(kind: TrackKind): void {
    const before = snapshot();
    tracks = addTrack(tracks, kind, () => id('track'));
    pushHistory(before, '新增轨道');
  }

  function startTrackDrag(event: PointerEvent, trackId: string): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    dragSnapshot = snapshot();
    trackDrag = { id: trackId };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moveTrackDrag(event: PointerEvent): void {
    if (!trackDrag) return;
    const targetTrackId = rowTrackIdFromPoint(event.clientX, event.clientY);
    if (!targetTrackId || targetTrackId === trackDrag.id) return;
    tracks = reorderTrack(tracks, trackDrag.id, targetTrackId);
  }

  function endTrackDrag(): void {
    if (!trackDrag) return;
    if (dragSnapshot) pushHistory(dragSnapshot, '调整轨道顺序');
    dragSnapshot = null;
    trackDrag = null;
  }

  function startTrackResize(event: PointerEvent, trackId: string): void {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const track = tracks.find(track => track.id === trackId);
    if (!track) return;
    dragSnapshot = snapshot();
    trackResize = { id: trackId, pointerY: event.clientY, height: track.height || defaultTrackHeight };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  function moveTrackResize(event: PointerEvent): void {
    if (!trackResize) return;
    const height = Math.max(minTrackHeight, Math.min(maxTrackHeight, trackResize.height + event.clientY - trackResize.pointerY));
    tracks = tracks.map(track => track.id === trackResize?.id ? { ...track, height } : track);
  }

  function endTrackResize(): void {
    if (!trackResize) return;
    if (dragSnapshot) pushHistory(dragSnapshot, '调整轨道高度');
    dragSnapshot = null;
    trackResize = null;
  }

  function updateTrackName(trackId: string, name: string): void {
    const before = snapshot();
    tracks = renameTrack(tracks, trackId, name);
    pushHistory(before, '重命名轨道');
  }

  function removeEmptyTrack(trackId: string): void {
    if (!canDeleteEmptyTrack(tracks, clips, trackId)) return;
    const before = snapshot();
    tracks = deleteEmptyTrack(tracks, clips, trackId);
    pushHistory(before, '删除轨道');
  }

  function updateProgress(progressValue: FfmpegProgress): void {
    progress = Math.round(Math.max(0, Math.min(1, progressValue.progress)) * 100);
    message = progressValue.message || message;
  }

  async function exportProject(): Promise<void> {
    if (status === 'loading') return;
    status = 'loading';
    progress = 0;
    message = '准备导出';
    if (output) URL.revokeObjectURL(output.url);
    output = null;
    activeRun = new AbortController();
    try {
      output = await exportEditorProject({ project, settings, subtitleStyle, preflight, onProgress: updateProgress, signal: activeRun.signal });
      status = 'done';
      progress = 100;
      message = `导出完成：${output.name}`;
    } catch (error) {
      status = 'error';
      message = activeRun.signal.aborted ? '已取消' : toError(error).message || '导出失败';
    } finally {
      activeRun = null;
    }
  }

  function cancelExport(): void {
    activeRun?.abort();
    terminateFfmpeg();
  }

  function toggleSelect(id: string): void {
    openSelect = openSelect === id ? '' : id;
  }

  function selectValue<T extends string>(setValue: (value: T) => void): (value: string) => void {
    return value => {
      setValue(value as T);
      openSelect = '';
    };
  }

  function outputAspectRatio(value: string): number {
    const match = value.match(/^(\d+)x(\d+)$/i);
    if (!match) return 16 / 9;
    const width = Number(match[1]);
    const height = Number(match[2]);
    return width > 0 && height > 0 ? width / height : 16 / 9;
  }

  $effect(() => {
    const nextAssets = assets;
    const nextTracks = tracks;
    const nextClips = clips;
    const nextSettings = settings;
    const nextSubtitleStyle = subtitleStyle;
    if (autosavePaused) return;
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => writeAutosaveDraft(nextAssets, nextTracks, nextClips, nextSettings, nextSubtitleStyle), 700);
  });

  onDestroy(() => {
    if (autosaveTimer) clearTimeout(autosaveTimer);
    playback.destroy();
    for (const asset of assets) if (asset.url) URL.revokeObjectURL(asset.url);
    if (output) URL.revokeObjectURL(output.url);
    activeRun?.abort();
  });
</script>

<svelte:window onkeydown={handleKeydown} />

<EditorHeader undoCount={undoStack.length} redoCount={redoStack.length} canSave={assets.length > 0 || clips.length > 0} canExport={preflight.canExport} {status} {undo} {redo} openProjectSettings={() => settingsDialog = 'project'} openExportSettings={() => settingsDialog = 'export'} {importProject} {saveProject} {exportProject} />

{#if autosaveDraft}
  <section class="autosave-banner">
    <div><strong>检测到自动保存草稿</strong><span>{formatAutosaveTime(autosaveDraft.savedAt)} · 恢复后素材需重新导入以重绑定</span></div>
    <button type="button" onclick={restoreAutosave}>恢复</button>
    <button type="button" class="ghost" onclick={dismissAutosave}>丢弃</button>
  </section>
{/if}

<main class="editor-shell" ondragover={(event) => { event.preventDefault(); dragOver = true; }} ondragleave={() => dragOver = false} ondrop={onDrop}>
  <MediaBin {assets} {selectedAsset} {dragOver} fileAccessSupported={supportsFileSystemAccess()} formatTime={formatTime} formatFileSize={formatFileSize} {chooseFiles} {chooseFilesWithAccess} {addClip} />

  <PreviewPanel activeVideoClips={activeVideoClips} {assetForClip} {activeVideoClip} {activeVideoAsset} activeAudioCount={activeAudioClips.length} {activeSubtitle} {subtitlePreviewStyle} {playing} {playhead} {duration} {previewZoom} {previewAspectRatio} previewBackgroundColor={settings.backgroundColor} setPreviewZoom={(value) => previewZoom = Math.max(45, Math.min(100, value))} {registerPreviewVideo} formatTime={formatTime} {togglePlay} {scrub} />

  <InspectorPanel {selectedClip} {selectedAsset} {selectedTrack} {canSplitSelected} {clipboardClip} {minClipDuration} {status} {message} {progress} {output} formatTime={formatTime} {updateSelected} {splitSelectedClip} {copySelectedClip} {pasteClip} {removeSelected} {cancelExport} />

  <TimelinePanel {tracks} {selectedClipId} {playhead} {duration} {pxPerSecond} {rulerInterval} {timelineZoom} {timelineContentWidth} {trackHeaderWidth} {timelineMarks} {snapGuide} {minClipDuration} hasClipboard={!!clipboardClip} draggingClip={!!clipDrag} historyItems={timelineHistory} historyPosition={undoStack.length} formatTime={formatTime} {trackClips} {assetForClip} canDeleteTrack={(trackId) => canDeleteEmptyTrack(tracks, clips, trackId)} {canPasteToTrack} {changeTimelineZoom} setTimelineZoom={(value) => timelineZoom = value} {seekTimeline} {setPlayheadTime} {selectClip} {moveClipDrag} {endClipDrag} {startClipDrag} {startTrackDrag} {moveTrackDrag} {endTrackDrag} {startTrackResize} {moveTrackResize} {endTrackResize} {restoreHistoryPosition} {toggleTrack} {createTrack} {updateTrackName} {removeEmptyTrack} {splitSelectedClip} {copySelectedClip} {pasteClip} {removeSelected} {unlinkClipPair} />
</main>

{#if settingsDialog}
  <EditorSettingsDialog mode={settingsDialog} {settings} {subtitleStyle} {openSelect} {preflight} {formatOptions} {widthOptions} {fpsOptions} {videoCodecOptions} {presetOptions} {videoRateModeOptions} {audioModeOptions} {audioCodecOptions} {exportEngineOptions} {audioBitrateOptions} {audioSampleRateOptions} {rangeModeOptions} {subtitleModeOptions} exportBusy={status === 'loading'} canExport={preflight.canExport} formatTime={formatTime} close={() => settingsDialog = ''} {toggleSelect} {selectValue} {updateSetting} {updateSubtitleStyle} {exportProject} />
{/if}
