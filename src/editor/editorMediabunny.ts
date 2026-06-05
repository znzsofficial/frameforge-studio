import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  CanvasSource,
  Conversion,
  Input,
  AudioBufferSource,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type VideoCodec
} from 'mediabunny';
import type { EditorRenderOptions, RenderSettings, SubtitleStyle, TimelineClip } from './projectTypes';
import { buildRenderPlan } from './render/renderPlan';

type FastPathResult = {
  name: string;
  blob: Blob;
  url: string;
};

type CanvasSize = { width: number; height: number };
type MediabunnyOutputFormat = Mp4OutputFormat | WebMOutputFormat;

function parseCanvasSize(settings: RenderSettings): CanvasSize {
  const match = settings.width.match(/^(\d+)x(\d+)$/i);
  if (!match) return { width: 1280, height: 720 };
  return {
    width: Math.max(2, Math.round(Number(match[1]) / 2) * 2),
    height: Math.max(2, Math.round(Number(match[2]) / 2) * 2)
  };
}

function safeFps(value: string): number {
  if (value === 'source') return 30;
  const fps = Number(value);
  return Number.isFinite(fps) && fps > 0 ? Math.max(1, Math.min(120, fps)) : 30;
}

function bitrateBits(value: string, fallback: number): number {
  const match = value.trim().toLowerCase().match(/^(\d+)(k|m)$/);
  if (!match) return fallback;
  const amount = Number(match[1]);
  return match[2] === 'm' ? amount * 1000 * 1000 : amount * 1000;
}

function mediabunnyVideoCodec(settings: RenderSettings): VideoCodec {
  return settings.videoCodec === 'vp9' ? 'vp9' : 'avc';
}

function mediabunnyAudioCodec(settings: RenderSettings): AudioCodec {
  return settings.audioCodec === 'opus' ? 'opus' : 'aac';
}

function sampleRateValue(value: string, fallback = 48000): number {
  if (value === 'source') return fallback;
  const sampleRate = Number(value);
  return Number.isFinite(sampleRate) ? Math.max(8000, Math.min(192000, Math.round(sampleRate))) : fallback;
}

function isDefaultVisualTransform(clip: TimelineClip): boolean {
  return (clip.x ?? 50) === 50 && (clip.y ?? 50) === 50 && (clip.scale ?? 1) === 1 && (clip.opacity ?? 1) === 1;
}

function closeEnough(left: number, right: number, tolerance = 0.02): boolean {
  return Math.abs(left - right) <= tolerance;
}

function outputFormatFor(settings: RenderSettings): MediabunnyOutputFormat | null {
  if (settings.format === 'webm') return new WebMOutputFormat();
  if (settings.format === 'mp4') return new Mp4OutputFormat({ fastStart: 'in-memory' });
  return null;
}

async function renderSimpleConversionFastPath(plan: ReturnType<typeof buildRenderPlan>, settings: RenderSettings, outputFormat: MediabunnyOutputFormat, onProgress: EditorRenderOptions['onProgress'], signal?: AbortSignal): Promise<FastPathResult | null> {
  if (plan.videoClips.length !== 1 || plan.subtitleClips.length > 0 || plan.inputAssets.length !== 1) return null;
  if (settings.subtitleMode === 'burn' || settings.backgroundColor.toLowerCase() !== '#000000') return null;
  const videoClip = plan.videoClips[0];
  if (!videoClip || !isDefaultVisualTransform(videoClip) || !closeEnough(videoClip.timelineStart, 0) || videoClip.duration <= 0.01) return null;
  const sourceAsset = plan.inputAssets[0];
  if (!sourceAsset?.file || sourceAsset.kind !== 'video' || sourceAsset.id !== videoClip.assetId) return null;

  const audioEnabled = settings.audioMode !== 'mute' && plan.audioClips.length > 0;
  if (audioEnabled) {
    if (plan.audioClips.length !== 1) return null;
    const audioClip = plan.audioClips[0];
    if (!audioClip || audioClip.assetId !== videoClip.assetId || !closeEnough(audioClip.timelineStart, 0) || !closeEnough(audioClip.sourceStart, videoClip.sourceStart) || !closeEnough(audioClip.duration, videoClip.duration) || !closeEnough(audioClip.volume ?? 1, 1)) return null;
  }

  const target = new BufferTarget();
  const output = new Output({ format: outputFormat, target });
  const input = new Input({ source: new BlobSource(sourceAsset.file), formats: ALL_FORMATS });
  const size = settings.width === 'source' ? null : parseCanvasSize(settings);
  const videoBitrate = bitrateBits(settings.videoBitrate, 2500000);
  const audioBitrate = bitrateBits(settings.audioBitrate, 160000);
  const audioSampleRate = sampleRateValue(settings.audioSampleRate);
  const conversion = await Conversion.init({
    input,
    output,
    tracks: 'primary',
    trim: { start: videoClip.sourceStart, end: videoClip.sourceStart + videoClip.duration },
    video: {
      ...(size ? { width: size.width, height: size.height, fit: 'contain' as const } : {}),
      ...(settings.fps === 'source' ? {} : { frameRate: safeFps(settings.fps) }),
      codec: mediabunnyVideoCodec(settings),
      bitrate: settings.videoRateMode === 'bitrate' ? videoBitrate : undefined,
      alpha: 'discard',
      forceTranscode: false
    },
    audio: audioEnabled ? {
      codec: mediabunnyAudioCodec(settings),
      bitrate: audioBitrate,
      numberOfChannels: 2,
      ...(settings.audioSampleRate === 'source' ? {} : { sampleRate: audioSampleRate }),
      forceTranscode: false
    } : { discard: true },
    showWarnings: false
  });
  if (!conversion.isValid) return null;

  const abort = () => { void conversion.cancel(); };
  signal?.addEventListener('abort', abort, { once: true });
  try {
    conversion.onProgress = progress => onProgress({ progress: Math.max(0, Math.min(0.92, progress * 0.92)), message: 'Mediabunny 快速转换' });
    await conversion.execute();
  } finally {
    signal?.removeEventListener('abort', abort);
  }
  if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
  const buffer = target.buffer;
  if (!buffer) throw new Error('Mediabunny 没有生成输出');
  const blob = new Blob([buffer], { type: outputFormat.mimeType });
  return { name: plan.output, blob, url: URL.createObjectURL(blob) };
}

function loadVideoElement(file: File): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.onloadedmetadata = () => resolve(video);
    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Mediabunny 无法读取视频素材'));
    };
    video.src = url;
  });
}

async function seekVideo(video: HTMLVideoElement, time: number): Promise<void> {
  if (Math.abs(video.currentTime - time) < 0.004) return;
  await new Promise<void>((resolve, reject) => {
    const cleanup = () => {
      video.onseeked = null;
      video.onerror = null;
    };
    video.onseeked = () => { cleanup(); resolve(); };
    video.onerror = () => { cleanup(); reject(new Error('Mediabunny 视频定位失败')); };
    video.currentTime = Math.max(0, time);
  });
}

function drawSubtitle(context: CanvasRenderingContext2D, text: string, size: CanvasSize, style: SubtitleStyle): void {
  const fontSize = Math.max(12, Math.min(160, style.fontSize));
  const x = style.align === 'left' ? size.width * 0.08 : style.align === 'right' ? size.width * 0.92 : size.width / 2;
  const y = Math.max(fontSize, size.height - style.bottom);
  context.save();
  context.font = `700 ${fontSize}px system-ui, sans-serif`;
  context.textAlign = style.align;
  context.textBaseline = 'bottom';
  context.lineJoin = 'round';
  if (style.background) {
    const metrics = context.measureText(text);
    const pad = fontSize * 0.28;
    const left = style.align === 'center' ? x - metrics.width / 2 : style.align === 'right' ? x - metrics.width : x;
    context.fillStyle = 'rgb(0 0 0 / 0.58)';
    context.fillRect(left - pad, y - fontSize - pad * 0.25, metrics.width + pad * 2, fontSize + pad * 0.75);
  }
  context.lineWidth = Math.max(0, style.outlineWidth) * 2;
  context.strokeStyle = style.outlineColor;
  context.fillStyle = style.color;
  if (context.lineWidth > 0) context.strokeText(text, x, y);
  context.fillText(text, x, y);
  context.restore();
}

function activeClipsAt(clips: TimelineClip[], time: number): TimelineClip[] {
  return clips.filter(clip => time >= clip.timelineStart && time < clip.timelineStart + clip.duration);
}

async function mixAudioBuffer(plan: ReturnType<typeof buildRenderPlan>, settings: RenderSettings, sampleRate: number): Promise<AudioBuffer | null> {
  if (settings.audioMode === 'mute' || plan.audioClips.length === 0) return null;
  const audioContext = new OfflineAudioContext(2, Math.max(1, Math.ceil(plan.duration * sampleRate)), sampleRate);
  const decoded = new Map<string, AudioBuffer>();
  for (const asset of plan.inputAssets) {
    if (!asset.file || (asset.kind !== 'audio' && asset.kind !== 'video')) continue;
    try {
      decoded.set(asset.id, await audioContext.decodeAudioData(await asset.file.arrayBuffer()));
    } catch {
      // Decoding failures make this fast path unavailable; FFmpeg will handle the file.
      return null;
    }
  }
  for (const clip of plan.audioClips) {
    const buffer = decoded.get(clip.assetId);
    if (!buffer) return null;
    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain();
    gain.gain.value = Number.isFinite(clip.volume) ? Math.max(0, clip.volume || 0) : 1;
    source.buffer = buffer;
    source.connect(gain).connect(audioContext.destination);
    source.start(Math.max(0, clip.timelineStart), Math.max(0, clip.sourceStart), Math.max(0.01, clip.duration));
  }
  return audioContext.startRendering();
}

export async function renderEditorProjectWithMediabunny({ project, settings, subtitleStyle, onProgress, signal }: EditorRenderOptions): Promise<FastPathResult | null> {
  if (settings.format === 'mkv' || settings.subtitleMode === 'sidecar') return null;
  const plan = buildRenderPlan(project, settings);
  if (plan.exportsSubtitleSidecar) return null;
  const outputFormat = outputFormatFor(settings);
  if (!outputFormat) return null;
  const conversionResult = await renderSimpleConversionFastPath(plan, settings, outputFormat, onProgress, signal);
  if (conversionResult) return conversionResult;

  if (typeof VideoEncoder === 'undefined' || (settings.audioMode !== 'mute' && typeof AudioEncoder === 'undefined')) return null;
  const size = parseCanvasSize(settings);
  const fps = safeFps(settings.fps);
  const frameDuration = 1 / fps;
  const codec = mediabunnyVideoCodec(settings);
  const containableCodecs = outputFormat.getSupportedVideoCodecs().filter(item => item === codec);
  const encodableCodec = await getFirstEncodableVideoCodec(containableCodecs, { width: size.width, height: size.height, bitrate: bitrateBits(settings.videoBitrate, 2500000) });
  if (!encodableCodec) return null;
  const audioSampleRate = sampleRateValue(settings.audioSampleRate);
  const audioBitrate = bitrateBits(settings.audioBitrate, 160000);
  const audioCodec = mediabunnyAudioCodec(settings);
  const encodableAudioCodec = settings.audioMode === 'mute' || plan.audioClips.length === 0 ? null : await getFirstEncodableAudioCodec(
    outputFormat.getSupportedAudioCodecs().filter(item => item === audioCodec),
    { numberOfChannels: 2, sampleRate: audioSampleRate, bitrate: audioBitrate }
  );
  if (settings.audioMode !== 'mute' && plan.audioClips.length > 0 && !encodableAudioCodec) return null;

  const canvas = document.createElement('canvas');
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const target = new BufferTarget();
  const output = new Output({ format: outputFormat, target });
  const source = new CanvasSource(canvas, {
    codec: encodableCodec,
    bitrate: settings.videoRateMode === 'bitrate' ? bitrateBits(settings.videoBitrate, 2500000) : 2500000,
    bitrateMode: settings.videoRateMode === 'bitrate' ? 'constant' : 'variable',
    keyFrameInterval: 2,
    alpha: 'discard'
  });
  output.addVideoTrack(source, { frameRate: fps, maximumPacketCount: Math.ceil(plan.duration * fps) + 2 });
  const audioSource = encodableAudioCodec ? new AudioBufferSource({ codec: encodableAudioCodec, bitrate: audioBitrate, transform: { numberOfChannels: 2, sampleRate: audioSampleRate } }) : null;
  if (audioSource) output.addAudioTrack(audioSource, { maximumPacketCount: Math.ceil(plan.duration * 100) + 20 });

  const videos = new Map<string, HTMLVideoElement>();
  const urls: string[] = [];
  try {
    const mixedAudio = audioSource ? await mixAudioBuffer(plan, settings, audioSampleRate) : null;
    if (audioSource && !mixedAudio) return null;
    for (const asset of plan.inputAssets) {
      if (asset.kind !== 'video' || !asset.file) continue;
      const video = await loadVideoElement(asset.file);
      videos.set(asset.id, video);
      urls.push(video.src);
    }
    await output.start();
    if (audioSource && mixedAudio) {
      onProgress({ progress: 0.06, message: 'Mediabunny 编码音频' });
      await audioSource.add(mixedAudio);
      audioSource.close();
    }
    const totalFrames = Math.max(1, Math.ceil(plan.duration * fps));
    for (let frame = 0; frame < totalFrames; frame += 1) {
      if (signal?.aborted) throw new DOMException('已取消', 'AbortError');
      const time = Math.min(plan.duration, frame * frameDuration);
      context.fillStyle = settings.backgroundColor;
      context.fillRect(0, 0, size.width, size.height);
      for (const clip of activeClipsAt(plan.videoClips, time)) {
        const video = videos.get(clip.assetId);
        if (!video) continue;
        await seekVideo(video, clip.sourceStart + time - clip.timelineStart);
        const scale = Math.max(0.1, Math.min(2, clip.scale ?? 1));
        const boxWidth = size.width * scale;
        const boxHeight = size.height * scale;
        const ratio = Math.min(boxWidth / Math.max(1, video.videoWidth), boxHeight / Math.max(1, video.videoHeight));
        const drawWidth = Math.max(1, video.videoWidth * ratio);
        const drawHeight = Math.max(1, video.videoHeight * ratio);
        const x = (size.width - drawWidth) * (Math.max(0, Math.min(100, clip.x ?? 50)) / 100);
        const y = (size.height - drawHeight) * (Math.max(0, Math.min(100, clip.y ?? 50)) / 100);
        context.save();
        context.globalAlpha = Math.max(0, Math.min(1, clip.opacity ?? 1));
        context.drawImage(video, x, y, drawWidth, drawHeight);
        context.restore();
      }
      if (settings.subtitleMode === 'burn') {
        const subtitle = activeClipsAt(plan.subtitleClips, time).at(-1)?.text?.trim();
        if (subtitle) drawSubtitle(context, subtitle, size, subtitleStyle);
      }
      await source.add(time, frameDuration);
      if (frame % 10 === 0) onProgress({ progress: 0.1 + frame / totalFrames * 0.78, message: 'Mediabunny 渲染时间轴' });
    }
    source.close();
    audioSource?.close();
    await output.finalize();
    const buffer = target.buffer;
    if (!buffer) throw new Error('Mediabunny 没有生成输出');
    const blob = new Blob([buffer], { type: outputFormat.mimeType });
    return { name: plan.output, blob, url: URL.createObjectURL(blob) };
  } finally {
    source.close();
    audioSource?.close();
    urls.forEach(url => URL.revokeObjectURL(url));
  }
}
