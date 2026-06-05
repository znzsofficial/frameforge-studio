import type { TimelineClip, TimelineTrack, TrackKind } from '../projectTypes';

export function timelineDuration(clips: TimelineClip[], minimum = 10): number {
  return Math.max(minimum, ...clips.map(clip => clip.timelineStart + clip.duration));
}

export function clipsForTrack(clips: TimelineClip[], trackId: string): TimelineClip[] {
  return clips.filter(clip => clip.trackId === trackId).sort((a, b) => a.timelineStart - b.timelineStart);
}

export function findClipAt(tracks: TimelineTrack[], clips: TimelineClip[], kind: TrackKind, time: number): TimelineClip | null {
  const trackIds = tracks.filter(track => track.kind === kind && !track.hidden).map(track => track.id);
  return clips.find(clip => trackIds.includes(clip.trackId) && time >= clip.timelineStart && time < clip.timelineStart + clip.duration) || null;
}

export function findTopClipAt(tracks: TimelineTrack[], clips: TimelineClip[], kind: TrackKind, time: number): TimelineClip | null {
  const trackIds = tracks.filter(track => track.kind === kind && !track.hidden).sort((a, b) => a.order - b.order).map(track => track.id);
  for (const trackId of trackIds) {
    const clip = clips.find(clip => clip.trackId === trackId && time >= clip.timelineStart && time < clip.timelineStart + clip.duration);
    if (clip) return clip;
  }
  return null;
}

export function formatTimelineTime(seconds: number): string {
  const safe = Math.max(0, seconds || 0);
  const minutes = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  return `${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function timelineScale(zoom: number): number {
  return Math.round(32 + Math.max(0, Math.min(100, zoom)) * 1.28);
}

export function timelineWidth(duration: number, scale: number, minimum = 720): number {
  return Math.max(minimum, Math.ceil(duration * scale));
}

export function rulerStep(scale: number): number {
  if (scale >= 144) return 1;
  if (scale >= 96) return 2;
  if (scale >= 56) return 5;
  return 10;
}

export function rulerMarks(duration: number, step: number): number[] {
  const count = Math.ceil(duration / step) + 1;
  return Array.from({ length: count }, (_, index) => index * step);
}

export function snapTime(value: number, targets: number[], threshold: number): { value: number; target: number | null } {
  let bestTarget: number | null = null;
  let bestDistance = threshold;
  for (const target of targets) {
    const distance = Math.abs(value - target);
    if (distance <= bestDistance) {
      bestDistance = distance;
      bestTarget = target;
    }
  }
  return { value: bestTarget ?? value, target: bestTarget };
}
