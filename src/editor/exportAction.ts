import { renderEditorProject } from './editorFfmpeg';
import type { EditorProject, RenderSettings, SubtitleStyle } from './projectTypes';
import type { PreflightResult } from './render/preflight';
import type { FfmpegProgress, ProcessedFile } from '../video/ffmpegTools';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || '未知错误');
}

function withEngineContext(error: unknown, mediabunnyDetail: string | null, triedFfmpeg: boolean): Error {
  const sections = ['导出失败'];
  if (mediabunnyDetail) sections.push(`Mediabunny：${mediabunnyDetail}`);
  if (triedFfmpeg) sections.push(`FFmpeg：${errorMessage(error)}`);
  else sections.push(errorMessage(error));
  sections.push('如果素材是偏门格式，可能出现 Mediabunny 能读但当前 FFmpeg wasm 不支持，或浏览器无法解码导致 Mediabunny 合成路径不可用。可尝试使用单素材简单转换、切换导出引擎，或改用常见中间格式。');
  return new Error(sections.join('\n\n'));
}

export async function exportEditorProject(options: {
  project: EditorProject;
  settings: RenderSettings;
  subtitleStyle: SubtitleStyle;
  preflight: PreflightResult;
  signal: AbortSignal;
  onProgress: (progress: FfmpegProgress) => void;
}): Promise<ProcessedFile> {
  if (!options.preflight.canExport) {
    throw new Error(options.preflight.issues.find(issue => issue.level === 'error')?.message || '导出预检未通过');
  }
  const renderOptions = {
    project: options.project,
    settings: options.settings,
    subtitleStyle: options.subtitleStyle,
    onProgress: options.onProgress,
    signal: options.signal
  };
  let mediabunnyDetail: string | null = null;
  if (options.settings.engine !== 'ffmpeg') {
    try {
      options.onProgress({ progress: 0, message: '尝试 Mediabunny 快速导出' });
      const { renderEditorProjectWithMediabunny } = await import('./editorMediabunny');
      const fastResult = await renderEditorProjectWithMediabunny(renderOptions);
      if (fastResult) return fastResult;
      mediabunnyDetail = '当前工程或格式未匹配可用路径，已回退 FFmpeg';
    } catch (error) {
      if (options.signal.aborted) throw error;
      mediabunnyDetail = errorMessage(error);
      options.onProgress({ progress: 0, message: 'Mediabunny 不可用，回退到 FFmpeg' });
    }
  }
  try {
    return await renderEditorProject(renderOptions);
  } catch (error) {
    if (options.signal.aborted) throw error;
    throw withEngineContext(error, mediabunnyDetail, true);
  }
}
