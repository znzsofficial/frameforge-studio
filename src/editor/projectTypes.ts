import type { FfmpegProgress, ProcessedFile } from '../video/ffmpegTools';

export type AssetKind = 'video' | 'audio' | 'subtitle';
export type TrackKind = 'video' | 'audio' | 'subtitle';

export type EditorAsset = {
  id: string;
  file: File | null;
  url: string;
  name: string;
  kind: AssetKind;
  duration: number;
  size: number;
  lastModified: number;
  missing?: boolean;
  hasAudio?: boolean;
  width?: number;
  height?: number;
  waveform?: number[][];
  warnings?: string[];
};

export type TimelineTrack = {
  id: string;
  kind: TrackKind;
  name: string;
  muted?: boolean;
  hidden?: boolean;
  locked?: boolean;
  height?: number;
  order: number;
};

export type TimelineClip = {
  id: string;
  assetId: string;
  trackId: string;
  timelineStart: number;
  sourceStart: number;
  duration: number;
  text?: string;
  volume?: number;
  x?: number;
  y?: number;
  scale?: number;
  opacity?: number;
  linkedClipId?: string;
  linkedRole?: 'video' | 'audio';
};

export type EditorProject = {
  assets: EditorAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  duration: number;
};

export type RenderSettings = {
  engine: 'prefer-mediabunny' | 'ffmpeg';
  outputName: string;
  format: 'mp4' | 'webm' | 'mkv';
  width: string;
  backgroundColor: string;
  fps: string;
  videoCodec: 'h264' | 'vp9';
  videoRateMode: 'crf' | 'bitrate';
  videoBitrate: string;
  crf: number;
  preset: 'ultrafast' | 'superfast' | 'veryfast' | 'faster' | 'fast' | 'medium';
  audioMode: 'mix' | 'mute';
  audioCodec: 'aac' | 'opus';
  audioBitrate: string;
  audioSampleRate: string;
  rangeMode: 'timeline' | 'custom';
  rangeStart: number;
  rangeEnd: number;
  subtitleMode: 'burn' | 'sidecar' | 'none';
};

export type SubtitleStyle = {
  fontSize: number;
  color: string;
  outlineColor: string;
  outlineWidth: number;
  bottom: number;
  align: 'left' | 'center' | 'right';
  background: boolean;
};

export const defaultSubtitleStyle: SubtitleStyle = {
  fontSize: 54,
  color: '#ffffff',
  outlineColor: '#000000',
  outlineWidth: 3,
  bottom: 64,
  align: 'center',
  background: false
};

export const defaultRenderSettings: RenderSettings = {
  engine: 'prefer-mediabunny',
  outputName: 'edited-video',
  format: 'mp4',
  width: '1280x720',
  backgroundColor: '#000000',
  fps: '30',
  videoCodec: 'h264',
  videoRateMode: 'crf',
  videoBitrate: '2500k',
  crf: 22,
  preset: 'veryfast',
  audioMode: 'mix',
  audioCodec: 'aac',
  audioBitrate: '160k',
  audioSampleRate: '48000',
  rangeMode: 'timeline',
  rangeStart: 0,
  rangeEnd: 0,
  subtitleMode: 'burn'
};

export type EditorRenderOptions = {
  project: EditorProject;
  settings: RenderSettings;
  subtitleStyle: SubtitleStyle;
  onProgress: (progress: FfmpegProgress) => void;
  signal?: AbortSignal;
};

export type EditorRenderResult = ProcessedFile;

export type SavedAssetMeta = {
  id: string;
  name: string;
  kind: AssetKind;
  duration: number;
  size: number;
  lastModified: number;
  hasAudio?: boolean;
  width?: number;
  height?: number;
  warnings?: string[];
};

export type SavedEditorProject = {
  version: 1;
  assets: SavedAssetMeta[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  settings: RenderSettings;
  subtitleStyle?: SubtitleStyle;
};
