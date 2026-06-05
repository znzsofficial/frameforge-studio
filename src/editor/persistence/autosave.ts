import { defaultSubtitleStyle, type EditorAsset, type RenderSettings, type SubtitleStyle, type TimelineClip, type TimelineTrack } from '../projectTypes';
import { parseSavedProject, restoreMissingAssets, serializeProject } from './projectFile';

const autosaveKey = 'cvy-video-editor-autosave-v1';

export type AutosaveDraft = {
  savedAt: number;
  assets: EditorAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  settings: RenderSettings;
  subtitleStyle: SubtitleStyle;
};

type StoredAutosave = {
  savedAt: number;
  project: string;
};

export function readAutosaveDraft(): AutosaveDraft | null {
  try {
    const stored = localStorage.getItem(autosaveKey);
    if (!stored) return null;
    const data = JSON.parse(stored) as StoredAutosave;
    if (!data.savedAt || !data.project) return null;
    const project = parseSavedProject(data.project);
    return {
      savedAt: data.savedAt,
      assets: restoreMissingAssets(project),
      tracks: project.tracks,
      clips: project.clips,
      settings: project.settings,
      subtitleStyle: { ...defaultSubtitleStyle, ...project.subtitleStyle }
    };
  } catch {
    return null;
  }
}

export function writeAutosaveDraft(assets: EditorAsset[], tracks: TimelineTrack[], clips: TimelineClip[], settings: RenderSettings, subtitleStyle: SubtitleStyle): void {
  if (assets.length === 0 && clips.length === 0) return;
  try {
    const data: StoredAutosave = {
      savedAt: Date.now(),
      project: serializeProject(assets, tracks, clips, settings, subtitleStyle)
    };
    localStorage.setItem(autosaveKey, JSON.stringify(data));
  } catch {
    // Autosave is best-effort; storage can be unavailable or full.
  }
}

export function clearAutosaveDraft(): void {
  try {
    localStorage.removeItem(autosaveKey);
  } catch {
    // Ignore unavailable storage.
  }
}
