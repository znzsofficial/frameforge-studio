import type { EditorAsset, TimelineClip, TimelineTrack } from '../projectTypes';

export type AddClipResult = {
  clips: TimelineClip[];
  selectedClipId: string;
};

export function trackEnd(clips: TimelineClip[], trackId: string): number {
  const trackClips = clips.filter(clip => clip.trackId === trackId);
  return trackClips.length ? Math.max(...trackClips.map(clip => clip.timelineStart + clip.duration)) : 0;
}

export function bestTrackForAsset(asset: EditorAsset, tracks: TimelineTrack[], clips: TimelineClip[]): TimelineTrack | null {
  const candidates = tracks.filter(track => track.kind === asset.kind && !track.locked);
  if (candidates.length === 0) return tracks.find(track => track.kind === asset.kind) || null;
  if (asset.kind !== 'audio') return candidates[0];
  return [...candidates].sort((a, b) => trackEnd(clips, a.id) - trackEnd(clips, b.id))[0] || null;
}

export function bestTrackForKind(kind: TimelineTrack['kind'], tracks: TimelineTrack[], clips: TimelineClip[]): TimelineTrack | null {
  const candidates = tracks.filter(track => track.kind === kind && !track.locked);
  if (candidates.length === 0) return tracks.find(track => track.kind === kind) || null;
  if (kind !== 'audio') return candidates[0];
  return [...candidates].sort((a, b) => trackEnd(clips, a.id) - trackEnd(clips, b.id))[0] || null;
}

export function createClipForAsset(asset: EditorAsset, track: TimelineTrack, clips: TimelineClip[], id: () => string): TimelineClip {
  const start = trackEnd(clips, track.id);
  return {
    id: id(),
    assetId: asset.id,
    trackId: track.id,
    timelineStart: start,
    sourceStart: 0,
    duration: asset.kind === 'subtitle' ? 3 : Math.max(0.5, asset.duration || 5),
    volume: asset.kind === 'audio' ? 1 : undefined,
    text: asset.kind === 'subtitle' ? asset.name.replace(/\.[^.]+$/, '') : undefined
  };
}

export function addClipForAsset(asset: EditorAsset, tracks: TimelineTrack[], clips: TimelineClip[], id: () => string): AddClipResult | null {
  if (asset.missing) return null;
  const track = bestTrackForAsset(asset, tracks, clips) || tracks[0];
  if (!track) return null;
  const clip = createClipForAsset(asset, track, clips, id);
  if (asset.kind === 'video' && asset.hasAudio !== false) {
    const audioTrack = bestTrackForKind('audio', tracks, clips);
    if (!audioTrack) return { clips: [...clips, { ...clip, linkedRole: 'video' }], selectedClipId: clip.id };
    const audioClip: TimelineClip = {
      ...clip,
      id: id(),
      trackId: audioTrack.id,
      volume: 1,
      linkedRole: 'audio',
      linkedClipId: clip.id
    };
    return { clips: [...clips, { ...clip, linkedRole: 'video', linkedClipId: audioClip.id }, audioClip], selectedClipId: clip.id };
  }
  return { clips: [...clips, clip], selectedClipId: clip.id };
}

export function splitClip(clips: TimelineClip[], selectedClip: TimelineClip, playhead: number, minClipDuration: number, id: () => string): AddClipResult | null {
  const offset = playhead - selectedClip.timelineStart;
  if (offset <= minClipDuration || selectedClip.duration - offset <= minClipDuration) return null;
  const rightClip: TimelineClip = {
    ...selectedClip,
    id: id(),
    timelineStart: playhead,
    sourceStart: selectedClip.sourceStart + offset,
    duration: selectedClip.duration - offset
  };
  return {
    clips: clips.map(clip => clip.id === selectedClip.id ? { ...clip, duration: offset } : clip).concat(rightClip),
    selectedClipId: rightClip.id
  };
}

export function pasteCopiedClip(clips: TimelineClip[], copied: TimelineClip, playhead: number, id: () => string, trackId = copied.trackId): AddClipResult {
  const clip: TimelineClip = { ...copied, id: id(), trackId, timelineStart: Math.max(0, playhead), linkedClipId: undefined, linkedRole: undefined };
  return { clips: [...clips, clip], selectedClipId: clip.id };
}

export function updateClip<K extends keyof TimelineClip>(clips: TimelineClip[], clipId: string, key: K, value: TimelineClip[K]): TimelineClip[] {
  return clips.map(clip => clip.id === clipId ? { ...clip, [key]: value } : clip);
}

export function removeClip(clips: TimelineClip[], clipId: string): TimelineClip[] {
  return clips.filter(clip => clip.id !== clipId);
}

export function toggleTrackState(tracks: TimelineTrack[], trackId: string, key: 'hidden' | 'muted' | 'locked'): TimelineTrack[] {
  return tracks.map(track => track.id === trackId ? { ...track, [key]: !track[key] } : track);
}
