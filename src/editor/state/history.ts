import type { EditorAsset, RenderSettings, SubtitleStyle, TimelineClip, TimelineTrack } from '../projectTypes';

export type EditorHistorySnapshot = {
  assets: EditorAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  settings: RenderSettings;
  subtitleStyle: SubtitleStyle;
  selectedClipId: string;
  playhead: number;
};

function cloneAsset(asset: EditorAsset): EditorAsset {
  return { ...asset };
}

function cloneClip(clip: TimelineClip): TimelineClip {
  return { ...clip };
}

function cloneTrack(track: TimelineTrack): TimelineTrack {
  return { ...track };
}

export function createSnapshot(assets: EditorAsset[], tracks: TimelineTrack[], clips: TimelineClip[], settings: RenderSettings, subtitleStyle: SubtitleStyle, selectedClipId: string, playhead: number): EditorHistorySnapshot {
  return {
    assets: assets.map(cloneAsset),
    tracks: tracks.map(cloneTrack),
    clips: clips.map(cloneClip),
    settings: { ...settings },
    subtitleStyle: { ...subtitleStyle },
    selectedClipId,
    playhead
  };
}

export function snapshotsEqual(a: EditorHistorySnapshot, b: EditorHistorySnapshot): boolean {
  return snapshotSignature(a) === snapshotSignature(b);
}

function snapshotSignature(snapshot: EditorHistorySnapshot): string {
  const assets = snapshot.assets.map(asset => `${asset.id}:${asset.name}:${asset.missing ? 1 : 0}:${asset.size}:${asset.lastModified}`).join('|');
  const tracks = snapshot.tracks.map(track => `${track.id}:${track.name}:${track.kind}:${track.order}:${track.hidden ? 1 : 0}:${track.muted ? 1 : 0}:${track.locked ? 1 : 0}:${track.height ?? ''}`).join('|');
  const clips = snapshot.clips.map(clip => `${clip.id}:${clip.assetId}:${clip.trackId}:${clip.timelineStart}:${clip.sourceStart}:${clip.duration}:${clip.volume ?? ''}:${clip.text ?? ''}`).join('|');
  const settings = `${snapshot.settings.engine}:${snapshot.settings.width}:${snapshot.settings.fps}:${snapshot.settings.crf}:${snapshot.settings.preset}:${snapshot.settings.audioBitrate}`;
  const subtitleStyle = `${snapshot.subtitleStyle.fontSize}:${snapshot.subtitleStyle.color}:${snapshot.subtitleStyle.outlineColor}:${snapshot.subtitleStyle.outlineWidth}:${snapshot.subtitleStyle.bottom}:${snapshot.subtitleStyle.align}:${snapshot.subtitleStyle.background ? 1 : 0}`;
  return `${assets}\n${tracks}\n${clips}\n${settings}\n${subtitleStyle}\n${snapshot.selectedClipId}\n${snapshot.playhead}`;
}
