import { defaultSubtitleStyle, type EditorAsset, type RenderSettings, type SubtitleStyle, type TimelineClip, type TimelineTrack } from './projectTypes';
import { parseSavedProject, restoreMissingAssets, serializeProject } from './persistence/projectFile';

export type ImportedProjectState = {
  assets: EditorAsset[];
  tracks: TimelineTrack[];
  clips: TimelineClip[];
  settings: RenderSettings;
  subtitleStyle: SubtitleStyle;
};

export function saveEditorProject(assets: EditorAsset[], tracks: TimelineTrack[], clips: TimelineClip[], settings: RenderSettings, subtitleStyle: SubtitleStyle): void {
  const blob = new Blob([serializeProject(assets, tracks, clips, settings, subtitleStyle)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'video-editor.cvyproj.json';
  link.click();
  URL.revokeObjectURL(url);
}

export async function readEditorProject(file: File): Promise<ImportedProjectState> {
  const saved = parseSavedProject(await file.text());
  return {
    assets: restoreMissingAssets(saved),
    tracks: saved.tracks,
    clips: saved.clips,
    settings: saved.settings,
    subtitleStyle: { ...defaultSubtitleStyle, ...saved.subtitleStyle }
  };
}
