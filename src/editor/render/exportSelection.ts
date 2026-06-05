import type { EditorProject, RenderSettings, TimelineClip, TimelineTrack } from '../projectTypes';

export type ExportRange = { start: number; end: number; duration: number };

export function resolveExportRange(project: EditorProject, settings: RenderSettings): ExportRange {
  if (settings.rangeMode !== 'custom') return { start: 0, end: Math.max(0.1, project.duration), duration: Math.max(0.1, project.duration) };
  const start = Math.max(0, Math.min(project.duration, settings.rangeStart));
  const end = Math.max(start, Math.min(project.duration, settings.rangeEnd));
  return { start, end, duration: Math.max(0, end - start) };
}

export function clipOverlapsRange(clip: TimelineClip, range: ExportRange): boolean {
  return clip.timelineStart < range.end && clip.timelineStart + clip.duration > range.start;
}

export function clipsInRange(clips: TimelineClip[], range: ExportRange): TimelineClip[] {
  return clips.flatMap(clip => {
    const start = Math.max(clip.timelineStart, range.start);
    const end = Math.min(clip.timelineStart + clip.duration, range.end);
    if (end - start <= 0.01) return [];
    const trimOffset = start - clip.timelineStart;
    return [{ ...clip, timelineStart: start - range.start, sourceStart: clip.sourceStart + trimOffset, duration: end - start }];
  });
}

export function firstRenderableVideoTrack(project: EditorProject, range: ExportRange): TimelineTrack | null {
  return project.tracks.find(track => track.kind === 'video' && !track.hidden && project.clips.some(clip => clip.trackId === track.id && clipOverlapsRange(clip, range))) || null;
}

export function renderableVideoTracks(project: EditorProject, range: ExportRange): TimelineTrack[] {
  return project.tracks
    .filter(track => track.kind === 'video' && !track.hidden && project.clips.some(clip => clip.trackId === track.id && clipOverlapsRange(clip, range)))
    .sort((a, b) => a.order - b.order);
}
