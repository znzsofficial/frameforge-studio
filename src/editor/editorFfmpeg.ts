import { cleanupPreparedInput, getFfmpeg, prepareInputBlobs, progressFromFfmpegLog, type PreparedInput, type ProcessedFile } from '../video/ffmpegTools';
import type { EditorRenderOptions } from './projectTypes';
import { buildRenderPlan } from './render/renderPlan';
import { buildSrt, buildStyledAss } from './render/subtitles';

function makeFile(name: string, data: Uint8Array | string | Blob, type = 'video/mp4'): ProcessedFile {
  const blobPart = typeof data === 'string' ? data : (() => {
    if (data instanceof Blob) return data;
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    return copy.buffer;
  })();
  const blob = blobPart instanceof Blob ? blobPart : new Blob([blobPart], { type });
  return { name, blob, url: URL.createObjectURL(blob) };
}

async function makeSubtitlePackage(videoName: string, videoData: Uint8Array | string, subtitleText: string): Promise<ProcessedFile> {
  const { default: JSZip } = await import('jszip');
  const zip = new JSZip();
  zip.file(videoName, videoData);
  zip.file(videoName.replace(/\.[^.]+$/i, '.srt'), subtitleText);
  return makeFile(videoName.replace(/\.[^.]+$/i, '-with-subtitles.zip'), await zip.generateAsync({ type: 'blob' }), 'application/zip');
}

async function removeIfExists(instance: Awaited<ReturnType<typeof getFfmpeg>>, path: string): Promise<void> {
  try {
    await instance.deleteFile(path);
  } catch {
    // Ignore stale virtual files.
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error || '未知错误');
}

function quoteArg(value: string): string {
  return /\s|"/.test(value) ? `"${value.replace(/"/g, '\\"')}"` : value;
}

function tailLog(lines: string[]): string {
  const text = lines.slice(-60).join('\n').trim();
  return text.length > 6000 ? `...\n${text.slice(-6000)}` : text;
}

function exportError(summary: string, args: string[], logs: string[]): Error {
  const detail = tailLog(logs);
  return new Error([
    summary || '导出失败',
    `命令：ffmpeg ${args.map(quoteArg).join(' ')}`,
    detail ? `FFmpeg 日志：\n${detail}` : 'FFmpeg 日志：无输出'
  ].join('\n\n'));
}

function remapInputArgs(args: string[], inputNames: string[], inputPaths: string[]): string[] {
  const paths = new Map(inputNames.map((name, index) => [name, inputPaths[index] || name]));
  return args.map(arg => paths.get(arg) || arg);
}

export async function renderEditorProject({ project, settings, subtitleStyle, onProgress, signal }: EditorRenderOptions): Promise<ProcessedFile> {
  const plan = buildRenderPlan(project, settings);

  const instance = await getFfmpeg(onProgress);
  const logs: string[] = [];
  let prepared: PreparedInput | null = null;
  let args = plan.args;
  const logHandler = ({ message }: { message: string }) => {
    if (!message) return;
    logs.push(message);
    if (logs.length > 120) logs.splice(0, logs.length - 120);
    const parsed = progressFromFfmpegLog(message, plan.duration, 0.1, 0.9);
    if (parsed) onProgress(parsed);
  };
  instance.on('log', logHandler);
  try {
    for (const name of [...plan.inputNames, plan.assPath, plan.output]) await removeIfExists(instance, name);
    onProgress({ progress: 0, message: '写入素材' });
    prepared = await prepareInputBlobs(instance, '/editor-input', plan.inputAssets.map((asset, index) => {
      if (!asset.file) throw new Error(`缺失素材：${asset.name}`);
      return { name: plan.inputNames[index], data: asset.file };
    }), signal);
    args = remapInputArgs(plan.args, plan.inputNames, prepared.paths);
    if (plan.usesSubtitles) await instance.writeFile(plan.assPath, buildStyledAss(plan.subtitleClips, subtitleStyle), { signal });

    onProgress({ progress: 0.1, message: '渲染时间轴' });
    const code = await instance.exec(args, undefined, { signal });
    if (code !== 0) throw exportError(`导出失败：FFmpeg 返回状态码 ${code}`, args, logs);
    onProgress({ progress: 0.92, message: '读取输出' });
    let data: Awaited<ReturnType<typeof instance.readFile>>;
    try {
      data = await instance.readFile(plan.output, undefined, { signal });
    } catch (error) {
      throw exportError(`导出失败：无法读取输出文件 ${plan.output}，${errorMessage(error)}`, args, logs);
    }
    if (plan.exportsSubtitleSidecar) return makeSubtitlePackage(plan.output, data as Uint8Array | string, buildSrt(plan.subtitleClips));
    return makeFile(plan.output, data as Uint8Array | string, plan.mimeType);
  } catch (error) {
    if (error instanceof Error && error.message.includes('FFmpeg 日志：')) throw error;
    throw exportError(errorMessage(error), args, logs);
  } finally {
    instance.off('log', logHandler);
    await cleanupPreparedInput(instance, prepared);
    for (const name of [...plan.inputNames, plan.assPath, plan.output]) await removeIfExists(instance, name);
  }
}
