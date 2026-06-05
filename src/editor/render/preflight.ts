import type { EditorAsset, EditorProject, RenderSettings, TimelineClip } from '../projectTypes';
import { clipOverlapsRange, renderableVideoTracks, resolveExportRange } from './exportSelection';

export type PreflightLevel = 'error' | 'warning';

export type PreflightIssue = {
  level: PreflightLevel;
  message: string;
};

export type PreflightSummary = {
  duration: number;
  visibleVideoClips: number;
  audibleAudioClips: number;
  subtitleClips: number;
  format: string;
};

export type PreflightResult = {
  issues: PreflightIssue[];
  summary: PreflightSummary;
  canExport: boolean;
};

function assetForClip(assets: EditorAsset[], clip: TimelineClip): EditorAsset | null {
  return assets.find(asset => asset.id === clip.assetId) || null;
}

function assetsForClips(assets: EditorAsset[], clips: TimelineClip[]): EditorAsset[] {
  const ids = new Set(clips.map(clip => clip.assetId));
  return assets.filter(asset => ids.has(asset.id));
}

function extension(name: string): string {
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index).toLowerCase() : '';
}

function hasDefaultVisualTransform(clip: TimelineClip): boolean {
  return (clip.x ?? 50) === 50 && (clip.y ?? 50) === 50 && (clip.scale ?? 1) === 1 && (clip.opacity ?? 1) === 1;
}

function isLikelySimpleMediabunnyConversion(visibleVideoClips: TimelineClip[], audibleAudioClips: TimelineClip[], subtitleClips: TimelineClip[], usedAssets: EditorAsset[], settings: RenderSettings): boolean {
  if (settings.engine === 'ffmpeg' || settings.format === 'mkv' || settings.subtitleMode === 'burn' || subtitleClips.length > 0) return false;
  if (visibleVideoClips.length !== 1 || usedAssets.length !== 1) return false;
  const videoClip = visibleVideoClips[0];
  if (!videoClip || videoClip.timelineStart > 0.02 || !hasDefaultVisualTransform(videoClip)) return false;
  if (audibleAudioClips.length === 0 || settings.audioMode === 'mute') return true;
  if (audibleAudioClips.length !== 1) return false;
  const audioClip = audibleAudioClips[0];
  return audioClip.assetId === videoClip.assetId
    && Math.abs(audioClip.timelineStart - videoClip.timelineStart) <= 0.02
    && Math.abs(audioClip.sourceStart - videoClip.sourceStart) <= 0.02
    && Math.abs(audioClip.duration - videoClip.duration) <= 0.02
    && Math.abs((audioClip.volume ?? 1) - 1) <= 0.02;
}

function isUncommonForDirectFfmpeg(asset: EditorAsset): boolean {
  return new Set(['.flac', '.oga', '.weba', '.aif', '.aiff', '.aifc', '.alac', '.caf', '.wma', '.amr', '.ac3', '.avi', '.flv', '.ogv', '.3gp', '.3g2', '.ts', '.mts', '.m2ts']).has(extension(asset.name));
}

export function preflightEditorProject(project: EditorProject, settings: RenderSettings): PreflightResult {
  const issues: PreflightIssue[] = [];
  const range = resolveExportRange(project, settings);
  const videoTracks = renderableVideoTracks(project, range);
  const visibleVideoTrackIds = new Set(videoTracks.map(track => track.id));
  const audibleAudioTrackIds = new Set(project.tracks.filter(track => track.kind === 'audio' && !track.muted).map(track => track.id));
  const visibleSubtitleTrackIds = new Set(project.tracks.filter(track => track.kind === 'subtitle' && !track.hidden).map(track => track.id));
  const visibleVideoClips = project.clips.filter(clip => visibleVideoTrackIds.has(clip.trackId) && assetForClip(project.assets, clip)?.kind === 'video' && clipOverlapsRange(clip, range));
  const audibleAudioClips = settings.audioMode === 'mute' ? [] : project.clips.filter(clip => {
    const asset = assetForClip(project.assets, clip);
    return audibleAudioTrackIds.has(clip.trackId) && (asset?.kind === 'audio' || (clip.linkedRole === 'audio' && asset?.hasAudio !== false)) && clipOverlapsRange(clip, range);
  });
  const subtitleClips = project.clips.filter(clip => visibleSubtitleTrackIds.has(clip.trackId) && clip.text?.trim() && clipOverlapsRange(clip, range));
  const usedAssets = assetsForClips(project.assets, [...visibleVideoClips, ...audibleAudioClips]);
  const missingAssets = usedAssets.filter(asset => asset.missing || !asset.file);

  if (project.clips.length === 0) issues.push({ level: 'error', message: '时间轴为空，请先添加片段' });
  if (settings.rangeMode === 'custom' && range.duration <= 0.05) issues.push({ level: 'error', message: '导出范围无效，请设置结束时间大于开始时间' });
  if (visibleVideoClips.length === 0) issues.push({ level: 'error', message: '没有可导出的视频片段，请添加视频或显示视频轨' });
  if (missingAssets.length > 0) issues.push({ level: 'error', message: `缺失素材：${missingAssets.slice(0, 3).map(asset => asset.name).join('、')}` });
  if (settings.format === 'mp4' && (settings.videoCodec !== 'h264' || settings.audioCodec !== 'aac')) issues.push({ level: 'error', message: 'MP4 导出需使用 H.264 视频和 AAC 音频' });
  if (settings.format === 'webm' && (settings.videoCodec !== 'vp9' || settings.audioCodec !== 'opus')) issues.push({ level: 'error', message: 'WebM 导出需使用 VP9 视频和 Opus 音频' });

  const exportedClips = [...visibleVideoClips, ...audibleAudioClips];
  const simpleMediabunnyConversion = isLikelySimpleMediabunnyConversion(visibleVideoClips, audibleAudioClips, subtitleClips, usedAssets, settings);
  const invalidClips = exportedClips.filter(clip => {
    const asset = assetForClip(project.assets, clip);
    return asset && !asset.missing && clip.sourceStart + clip.duration > asset.duration + 0.05;
  });
  if (invalidClips.length > 0) issues.push({ level: 'error', message: '存在超出素材长度的片段，请缩短片段或重新导入素材' });

  if (settings.audioMode === 'mute') issues.push({ level: 'warning', message: '音频策略为静音，输出不会包含声音' });
  else if (audibleAudioClips.length === 0) issues.push({ level: 'warning', message: '没有可导出的音频片段，输出将为静音视频' });
  if (project.clips.some(clip => {
    const track = project.tracks.find(track => track.id === clip.trackId);
    return (track?.kind === 'video' || track?.kind === 'subtitle') && track.hidden;
  })) issues.push({ level: 'warning', message: '部分隐藏轨道不会进入导出' });
  if (project.clips.some(clip => {
    const track = project.tracks.find(track => track.id === clip.trackId);
    return track?.kind === 'audio' && track.muted;
  })) issues.push({ level: 'warning', message: '静音音频轨不会进入导出' });
  if (settings.subtitleMode === 'sidecar' && subtitleClips.length === 0) issues.push({ level: 'warning', message: '选择了单独字幕文件，但导出范围内没有字幕' });
  const warningAssets = usedAssets.filter(asset => asset.warnings?.length);
  if (warningAssets.length > 0) issues.push({ level: 'warning', message: `部分素材存在浏览器解析警告：${warningAssets.slice(0, 3).map(asset => asset.name).join('、')}` });
  if (warningAssets.length > 0 && settings.engine !== 'ffmpeg' && !simpleMediabunnyConversion) issues.push({ level: 'warning', message: '这些素材可能仅适合 Mediabunny 简单转换；多轨合成需要浏览器解码，失败后会回退 FFmpeg' });
  if (settings.engine === 'ffmpeg' && usedAssets.some(isUncommonForDirectFfmpeg)) issues.push({ level: 'warning', message: '当前为直接 FFmpeg，偏门格式如果 wasm 解码器不完整可能失败；可改用优先 Mediabunny' });
  if (range.duration >= 60 * 20) issues.push({ level: 'warning', message: '导出范围超过 20 分钟，浏览器导出可能耗时较长' });
  if ((settings.width === '1920x1080' || settings.width === '1080x1920' || settings.width === '1080x1080' || settings.width === '1440x1080') && range.duration >= 60 * 10) issues.push({ level: 'warning', message: '长视频导出 1080 级分辨率对内存压力较高' });

  return {
    issues,
    summary: {
      duration: range.duration,
      visibleVideoClips: visibleVideoClips.length,
      audibleAudioClips: audibleAudioClips.length,
      subtitleClips: subtitleClips.length,
      format: `${settings.format.toUpperCase()} · ${settings.videoCodec.toUpperCase()} · ${settings.width === 'source' ? '跟随项目' : settings.width} · ${settings.fps === 'source' ? '原始帧率' : `${settings.fps} fps`} · ${settings.videoRateMode === 'bitrate' ? settings.videoBitrate : `CRF ${settings.crf}`}`
    },
    canExport: !issues.some(issue => issue.level === 'error')
  };
}
