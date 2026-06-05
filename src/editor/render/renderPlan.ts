import type { EditorAsset, EditorProject, RenderSettings, TimelineClip } from '../projectTypes';
import { clipsInRange, renderableVideoTracks, resolveExportRange } from './exportSelection';

export type RenderPlan = {
  inputAssets: EditorAsset[];
  inputNames: string[];
  assetIndexes: Map<string, number>;
  videoClips: TimelineClip[];
  audioClips: TimelineClip[];
  subtitleClips: TimelineClip[];
  assPath: string;
  output: string;
  mimeType: string;
  args: string[];
  duration: number;
  usesSubtitles: boolean;
  exportsSubtitleSidecar: boolean;
};

function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '_').trim() || 'project';
}

function safeColor(value: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? `0x${value.slice(1)}` : '0x000000';
}

function safeBitrate(value: string, fallback: string): string {
  return /^\d+(k|m)$/i.test(value.trim()) ? value.trim().toLowerCase() : fallback;
}

function safeSampleRate(value: string): string | null {
  if (value === 'source') return null;
  return /^\d{4,6}$/.test(value) ? String(Math.max(8000, Math.min(192000, Number(value)))) : '48000';
}

function safeFps(value: string): string | null {
  if (value === 'source') return null;
  const fps = Number(value);
  if (!Number.isFinite(fps) || fps <= 0) return '30';
  return String(Math.max(1, Math.min(120, Math.round(fps * 1000) / 1000)));
}

function outputMime(format: RenderSettings['format']): string {
  if (format === 'webm') return 'video/webm';
  if (format === 'mkv') return 'video/x-matroska';
  return 'video/mp4';
}

function canvasSize(settings: RenderSettings): { width: number; height: number } {
  if (settings.width === 'source') return { width: 1280, height: 720 };
  const match = String(settings.width).match(/^(\d+)x(\d+)$/i);
  if (match) return { width: Math.round(Number(match[1]) / 2) * 2, height: Math.round(Number(match[2]) / 2) * 2 };
  const legacyHeight = Number(settings.width) || 720;
  return { width: Math.round(legacyHeight * 16 / 9 / 2) * 2, height: Math.round(legacyHeight / 2) * 2 };
}

function assetInputName(index: number, asset: EditorAsset): string {
  const ext = asset.name.includes('.') ? asset.name.slice(asset.name.lastIndexOf('.')) : asset.kind === 'audio' ? '.audio' : '.media';
  return `asset_${index}${ext}`;
}

function clipInputArgs(inputNames: string[]): string[] {
  return inputNames.flatMap(name => ['-i', name]);
}

function buildVideoFilter(videoClips: TimelineClip[], assetIndexes: Map<string, number>, duration: number, settings: RenderSettings): string {
  const { width: canvasWidth, height: canvasHeight } = canvasSize(settings);
  const fps = safeFps(settings.fps);
  const filters = [`color=c=${safeColor(settings.backgroundColor)}:s=${canvasWidth}x${canvasHeight}:d=${duration.toFixed(3)}[vbase0]`];
  videoClips.forEach((clip, index) => {
    const inputIndex = assetIndexes.get(clip.assetId);
    if (inputIndex === undefined) return;
    const clipLabel = `vclip${index}`;
    const baseLabel = `vbase${index}`;
    const outLabel = index === videoClips.length - 1 ? 'vraw' : `vbase${index + 1}`;
    const scale = Math.max(0.1, Math.min(2, clip.scale ?? 1));
    const targetWidth = Math.max(2, Math.round(canvasWidth * scale / 2) * 2);
    const targetHeight = Math.max(2, Math.round(canvasHeight * scale / 2) * 2);
    const x = Math.max(0, Math.min(100, clip.x ?? 50)) / 100;
    const y = Math.max(0, Math.min(100, clip.y ?? 50)) / 100;
    const opacity = Math.max(0, Math.min(1, clip.opacity ?? 1));
    const transform = [
      `[${inputIndex}:v]trim=start=${clip.sourceStart.toFixed(3)}:duration=${clip.duration.toFixed(3)}`,
      `setpts=PTS-STARTPTS+${clip.timelineStart.toFixed(3)}/TB`
    ];
    transform.push(`scale=${targetWidth}:${targetHeight}:force_original_aspect_ratio=decrease`);
    if (opacity < 1) transform.push(`format=rgba`, `colorchannelmixer=aa=${opacity.toFixed(3)}`);
    filters.push(`${transform.join(',')}[${clipLabel}]`);
    filters.push(`[${baseLabel}][${clipLabel}]overlay=x='(W-w)*${x.toFixed(3)}':y='(H-h)*${y.toFixed(3)}':shortest=0:eof_action=pass[${outLabel}]`);
  });
  filters.push(fps ? `[vraw]fps=${fps},format=yuv420p[vout]` : '[vraw]format=yuv420p[vout]');
  return filters.join(';');
}

function buildAudioFilters(audioClips: TimelineClip[], assetIndexes: Map<string, number>): { filters: string[]; hasAudio: boolean } {
  const filters: string[] = [];
  const labels: string[] = [];
  audioClips.forEach((clip, index) => {
    const inputIndex = assetIndexes.get(clip.assetId);
    if (inputIndex === undefined) return;
    const label = `a${index}`;
    const delay = Math.round(clip.timelineStart * 1000);
    const volume = Number.isFinite(clip.volume) ? Math.max(0, clip.volume || 0) : 1;
    filters.push(`[${inputIndex}:a]atrim=start=${clip.sourceStart.toFixed(3)}:duration=${clip.duration.toFixed(3)},asetpts=PTS-STARTPTS,volume=${volume.toFixed(2)},adelay=${delay}:all=1[${label}]`);
    labels.push(`[${label}]`);
  });
  if (labels.length === 0) return { filters, hasAudio: false };
  if (labels.length === 1) filters.push(`${labels[0]}anull[aout]`);
  else filters.push(`${labels.join('')}amix=inputs=${labels.length}:normalize=0[aout]`);
  return { filters, hasAudio: true };
}

export function buildRenderPlan(project: EditorProject, settings: RenderSettings): RenderPlan {
  const range = resolveExportRange(project, settings);
  const videoTracks = renderableVideoTracks(project, range);
  const videoClips = videoTracks
    .slice()
    .reverse()
    .flatMap(track => clipsInRange(project.clips.filter(clip => clip.trackId === track.id), range).sort((a, b) => a.timelineStart - b.timelineStart));
  if (videoClips.length === 0) throw new Error('需要至少一个视频片段');

  const assetMap = new Map(project.assets.map(asset => [asset.id, asset]));
  const usedAssetIds = new Set<string>(videoClips.map(clip => clip.assetId));
  const audioTrackIds = new Set(project.tracks.filter(track => track.kind === 'audio' && !track.muted).map(track => track.id));
  const audioClips = settings.audioMode === 'mute' ? [] : clipsInRange(project.clips.filter(clip => {
    const asset = assetMap.get(clip.assetId);
    return audioTrackIds.has(clip.trackId) && (asset?.kind === 'audio' || (clip.linkedRole === 'audio' && asset?.hasAudio !== false));
  }), range);
  for (const clip of audioClips) usedAssetIds.add(clip.assetId);

  const inputAssets = [...usedAssetIds].map(assetId => assetMap.get(assetId)).filter(Boolean) as EditorAsset[];
  const missing = inputAssets.filter(asset => asset.missing || !asset.file);
  if (missing.length > 0) throw new Error(`缺失素材：${missing.slice(0, 3).map(asset => asset.name).join('、')}`);
  const inputNames = inputAssets.map((asset, index) => assetInputName(index, asset));
  const assetIndexes = new Map(inputAssets.map((asset, index) => [asset.id, index]));
  if (videoClips.some(clip => !assetIndexes.has(clip.assetId))) throw new Error('视频素材丢失');

  const duration = Math.max(0.1, range.duration);
  const subtitleTrackIds = new Set(project.tracks.filter(track => track.kind === 'subtitle' && !track.hidden).map(track => track.id));
  const subtitleClips = clipsInRange(project.clips.filter(clip => subtitleTrackIds.has(clip.trackId) && clip.text?.trim()), range);
  const assPath = 'editor_subtitles.ass';
  const output = `${safeName(settings.outputName || 'edited-video')}.${settings.format}`;
  const videoBitrate = safeBitrate(settings.videoBitrate, '2500k');
  const audioBitrate = safeBitrate(settings.audioBitrate, '160k');
  const audioSampleRate = safeSampleRate(settings.audioSampleRate);
  const videoFilter = buildVideoFilter(videoClips, assetIndexes, duration, settings);
  const { filters: audioFilters, hasAudio } = buildAudioFilters(audioClips, assetIndexes);
  let filterComplex = [videoFilter, ...audioFilters].join(';');
  const burnSubtitles = settings.subtitleMode === 'burn' && subtitleClips.length > 0;
  const exportSubtitleSidecar = settings.subtitleMode === 'sidecar' && subtitleClips.length > 0;
  if (burnSubtitles) filterComplex += `;[vout]subtitles=${assPath}[vsub]`;

  const args = [
    ...clipInputArgs(inputNames),
    '-filter_complex', filterComplex,
    '-map', burnSubtitles ? '[vsub]' : '[vout]',
    ...(hasAudio ? ['-map', '[aout]'] : ['-an']),
    '-t', duration.toFixed(3),
    '-c:v', settings.videoCodec === 'vp9' ? 'libvpx-vp9' : 'libx264',
    ...(settings.videoCodec === 'h264' ? ['-preset', settings.preset] : []),
    ...(settings.videoRateMode === 'bitrate'
      ? ['-b:v', videoBitrate, '-maxrate', videoBitrate, '-bufsize', `${parseInt(videoBitrate, 10) * 2 || 5000}k`]
      : ['-crf', String(Math.max(0, Math.min(35, Math.round(settings.crf))))]),
    ...(settings.videoCodec === 'vp9' && settings.videoRateMode === 'crf' ? ['-b:v', '0'] : []),
    ...(hasAudio ? ['-c:a', settings.audioCodec === 'opus' ? 'libopus' : 'aac', '-b:a', audioBitrate, ...(audioSampleRate ? ['-ar', audioSampleRate] : [])] : []),
    ...(settings.format === 'mp4' ? ['-movflags', '+faststart'] : []),
    output
  ];

  return { inputAssets, inputNames, assetIndexes, videoClips, audioClips, subtitleClips, assPath, output, mimeType: outputMime(settings.format), args, duration, usesSubtitles: burnSubtitles, exportsSubtitleSidecar: exportSubtitleSidecar };
}
