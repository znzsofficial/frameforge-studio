import { defaultRenderSettings, defaultSubtitleStyle, type AssetKind, type EditorAsset, type RenderSettings, type SavedAssetMeta, type SavedEditorProject, type SubtitleStyle, type TimelineClip, type TimelineTrack } from '../projectTypes';

export function assetMeta(asset: EditorAsset): SavedAssetMeta {
  return {
    id: asset.id,
    name: asset.name,
    kind: asset.kind,
    duration: asset.duration,
    size: asset.size,
    lastModified: asset.lastModified,
    hasAudio: asset.hasAudio,
    width: asset.width,
    height: asset.height,
    warnings: asset.warnings
  };
}

export function serializeProject(assets: EditorAsset[], tracks: TimelineTrack[], clips: TimelineClip[], settings: RenderSettings, subtitleStyle: SubtitleStyle): string {
  const project: SavedEditorProject = {
    version: 1,
    assets: assets.map(assetMeta),
    tracks,
    clips,
    settings,
    subtitleStyle
  };
  return `${JSON.stringify(project, null, 2)}\n`;
}

export function parseSavedProject(text: string): SavedEditorProject {
  const data = JSON.parse(text) as Partial<SavedEditorProject>;
  if (data.version !== 1 || !Array.isArray(data.assets) || !Array.isArray(data.tracks) || !Array.isArray(data.clips) || !data.settings) {
    throw new Error('项目文件格式不支持');
  }
  const settings = { ...defaultRenderSettings, ...data.settings } as Omit<RenderSettings, 'width'> & { width: string };
  if (settings.width === '1080') settings.width = '1920x1080';
  else if (settings.width === '720') settings.width = '1280x720';
  else if (settings.width === '480') settings.width = '854x480';
  return { ...data, settings, subtitleStyle: { ...defaultSubtitleStyle, ...data.subtitleStyle } } as SavedEditorProject;
}

export function restoreMissingAssets(project: SavedEditorProject): EditorAsset[] {
  return project.assets.map(asset => ({ ...asset, file: null, url: '', missing: true }));
}

export function matchAsset(asset: EditorAsset, file: File): boolean {
  return asset.name === file.name && asset.size === file.size && asset.lastModified === file.lastModified;
}

function extension(name: string): string {
  const index = name.lastIndexOf('.');
  return index >= 0 ? name.slice(index).toLowerCase() : '';
}

function assetMatchScore(asset: EditorAsset, file: File, kind: AssetKind, duration: number): number {
  if (asset.kind !== kind) return -1;
  let score = 0;
  if (asset.name === file.name) score += 42;
  else if (asset.name.toLowerCase() === file.name.toLowerCase()) score += 30;
  if (asset.size === file.size) score += 34;
  else if (asset.size > 0 && Math.abs(asset.size - file.size) / asset.size <= 0.01) score += 12;
  if (asset.lastModified === file.lastModified) score += 18;
  if (Math.abs(asset.duration - duration) <= 0.5) score += 16;
  else if (Math.abs(asset.duration - duration) <= 2) score += 8;
  if (extension(asset.name) && extension(asset.name) === extension(file.name)) score += 6;
  return score;
}

export function findAssetMatch(assets: EditorAsset[], file: File, kind: AssetKind, duration: number): EditorAsset | null {
  const candidates = assets
    .filter(asset => asset.missing)
    .map(asset => ({ asset, score: assetMatchScore(asset, file, kind, duration) }))
    .filter(item => item.score >= 55)
    .sort((a, b) => b.score - a.score);
  if (candidates.length === 0) return null;
  if (candidates.length > 1 && candidates[0].score - candidates[1].score < 8) return null;
  return candidates[0].asset;
}
