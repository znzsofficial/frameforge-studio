import type { EditorAsset, TimelineClip, TimelineTrack } from '../projectTypes';
import type { ParsedSubtitleCue } from './subtitleFile';
import { addClipForAsset } from '../state/editorCommands';

export function classifyFile(file: File): 'video' | 'audio' | 'subtitle' | null {
  const name = file.name.toLowerCase();
  if (file.type.startsWith('video/') || /\.(mp4|m4v|webm|mov|qt|mkv|mka|mks|m4s|ts|mts|m2ts|mpeg|mpg|mpe|avi|flv|ogv|3gp|3g2)$/i.test(name)) return 'video';
  if (file.type.startsWith('audio/') || /\.(mp3|wav|wave|m4a|aac|adts|ogg|oga|opus|weba|flac|aif|aiff|aifc|alac|caf|wma|amr|ac3|mka)$/i.test(name)) return 'audio';
  if (/\.(srt|vtt|ass|txt)$/i.test(name)) return 'subtitle';
  return null;
}

export type MediaMetadata = { duration: number; width?: number; height?: number; warnings?: string[] };
export type WaveformResult = { waveform?: number[][]; warning?: string };

function formatWarningPrefix(kind: 'video' | 'audio'): string {
  return kind === 'video' ? '浏览器无法读取视频元数据' : '浏览器无法读取音频元数据';
}

export async function audioWaveform(file: File, bars?: number): Promise<number[][] | undefined> {
  return (await audioWaveformResult(file, bars)).waveform;
}

export async function audioWaveformResult(file: File, bars?: number): Promise<WaveformResult> {
  let context: AudioContext | null = null;
  try {
    context = new AudioContext();
    const buffer = await context.decodeAudioData(await file.arrayBuffer());
    const barCount = bars || Math.max(1200, Math.min(24000, Math.ceil(buffer.duration * 240)));
    const channelCount = Math.min(2, buffer.numberOfChannels);
    const samplesPerBar = Math.max(1, Math.floor(buffer.length / barCount));
    const waveform = Array.from({ length: channelCount }, (_, channelIndex) => {
      const data = buffer.getChannelData(channelIndex);
      return Array.from({ length: barCount }, (_, index) => {
        const start = index * samplesPerBar;
        const end = Math.min(data.length, start + samplesPerBar);
        let peak = 0;
        let sum = 0;
        for (let sample = start; sample < end; sample += 1) {
          const value = Math.abs(data[sample]);
          peak = Math.max(peak, value);
          sum += value * value;
        }
        const rms = Math.sqrt(sum / Math.max(1, end - start));
        if (peak > 0 && peak < 0.02) return 0.02;
        if (rms > 0 && peak < 0.05) return Math.max(0.02, rms * 3);
        return Math.min(1, peak);
      });
    });
    return { waveform };
  } catch {
    return { warning: '浏览器无法解码该音频用于波形预览，仍可尝试导出' };
  } finally {
    if (context) void context.close();
  }
}

export function mediaMetadata(file: File, kind: 'video' | 'audio'): Promise<MediaMetadata> {
  return new Promise(resolve => {
    const el = document.createElement(kind === 'video' ? 'video' : 'audio');
    const url = URL.createObjectURL(file);
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      const duration = Number.isFinite(el.duration) ? el.duration : 5;
      const video = el as HTMLVideoElement;
      URL.revokeObjectURL(url);
      const warnings = Number.isFinite(el.duration) ? [] : [`${formatWarningPrefix(kind)}，已使用 5 秒占位时长`];
      resolve({
        duration: Math.max(0.5, duration),
        width: kind === 'video' && video.videoWidth > 0 ? video.videoWidth : undefined,
        height: kind === 'video' && video.videoHeight > 0 ? video.videoHeight : undefined,
        warnings
      });
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ duration: 5, warnings: [`${formatWarningPrefix(kind)}，已使用 5 秒占位时长`] });
    };
    el.src = url;
  });
}

export function detectVideoAudio(file: File): Promise<boolean | undefined> {
  return new Promise(resolve => {
    const video = document.createElement('video') as HTMLVideoElement & { audioTracks?: { length: number }; mozHasAudio?: boolean; webkitAudioDecodedByteCount?: number };
    const url = URL.createObjectURL(file);
    let settled = false;
    const finish = (value: boolean | undefined) => {
      if (settled) return;
      settled = true;
      URL.revokeObjectURL(url);
      resolve(value);
    };
    video.preload = 'metadata';
    video.onloadedmetadata = () => {
      const tracks = video.audioTracks;
      if (tracks && tracks.length > 0) finish(true);
      else if (video.mozHasAudio === true || (video.webkitAudioDecodedByteCount || 0) > 0) finish(true);
      else if (tracks && tracks.length === 0) finish(false);
      else finish(undefined);
    };
    video.onerror = () => finish(undefined);
    window.setTimeout(() => finish(undefined), 1800);
    video.src = url;
  });
}

export function createSubtitleClips(asset: EditorAsset, cues: ParsedSubtitleCue[], tracks: TimelineTrack[], clips: TimelineClip[], id: () => string): { clips: TimelineClip[]; selectedClipId: string } {
  if (cues.length === 0) return addClipForAsset(asset, tracks, clips, id) || { clips, selectedClipId: '' };
  const track = tracks.find(item => item.kind === 'subtitle') || tracks[tracks.length - 1];
  const newClips: TimelineClip[] = cues.map(cue => ({
    id: id(),
    assetId: asset.id,
    trackId: track.id,
    timelineStart: cue.start,
    sourceStart: 0,
    duration: cue.end - cue.start,
    text: cue.text
  }));
  return { clips: [...clips, ...newClips], selectedClipId: newClips[0]?.id || '' };
}
