import type { TimelineClip, TimelineTrack, TrackKind } from '../projectTypes';

const kindNames: Record<TrackKind, string> = {
  video: '视频轨',
  audio: '音频轨',
  subtitle: '字幕轨'
};

export function sortedTracks(tracks: TimelineTrack[]): TimelineTrack[] {
  return [...tracks].sort((a, b) => a.order - b.order);
}

export function nextTrackName(tracks: TimelineTrack[], kind: TrackKind): string {
  return `${kindNames[kind]} ${tracks.filter(track => track.kind === kind).length + 1}`;
}

export function addTrack(tracks: TimelineTrack[], kind: TrackKind, id: () => string): TimelineTrack[] {
  const order = tracks.length ? Math.max(...tracks.map(track => track.order)) + 1 : 0;
  return sortedTracks([...tracks, { id: id(), kind, name: nextTrackName(tracks, kind), order }]);
}

export function renameTrack(tracks: TimelineTrack[], trackId: string, name: string): TimelineTrack[] {
  const nextName = name.trim();
  if (!nextName) return tracks;
  return tracks.map(track => track.id === trackId ? { ...track, name: nextName } : track);
}

export function canDeleteEmptyTrack(tracks: TimelineTrack[], clips: TimelineClip[], trackId: string): boolean {
  const track = tracks.find(item => item.id === trackId);
  if (!track) return false;
  if (clips.some(clip => clip.trackId === trackId)) return false;
  return tracks.filter(item => item.kind === track.kind).length > 1;
}

export function deleteEmptyTrack(tracks: TimelineTrack[], clips: TimelineClip[], trackId: string): TimelineTrack[] {
  if (!canDeleteEmptyTrack(tracks, clips, trackId)) return tracks;
  return sortedTracks(tracks.filter(track => track.id !== trackId).map((track, order) => ({ ...track, order })));
}

export function reorderTrack(tracks: TimelineTrack[], sourceTrackId: string, targetTrackId: string): TimelineTrack[] {
  if (sourceTrackId === targetTrackId) return tracks;
  const ordered = sortedTracks(tracks);
  const sourceIndex = ordered.findIndex(track => track.id === sourceTrackId);
  const targetIndex = ordered.findIndex(track => track.id === targetTrackId);
  if (sourceIndex < 0 || targetIndex < 0) return tracks;
  const [source] = ordered.splice(sourceIndex, 1);
  ordered.splice(targetIndex, 0, source);
  return ordered.map((track, order) => ({ ...track, order }));
}
