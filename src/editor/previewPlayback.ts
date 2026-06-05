import type { EditorAsset, TimelineClip } from './projectTypes';

type PreviewAudio = { audio: HTMLAudioElement; gain: GainNode | null; source: MediaElementAudioSourceNode | null };

type PlaybackOptions = {
  tick: () => Promise<void>;
  getPlaying: () => boolean;
  setPlaying: (value: boolean) => void;
  getPlayhead: () => number;
  setPlayhead: (value: number) => void;
  getDuration: () => number;
    getPreviewVideo: (clipId: string) => HTMLVideoElement | null;
    getActiveVideoClips: () => TimelineClip[];
    getActiveAudioClips: () => TimelineClip[];
  assetForClip: (clip: TimelineClip) => EditorAsset | null;
};

export type PreviewPlaybackController = {
  sync: () => Promise<void>;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  resetClock: () => void;
  destroy: () => void;
};

export function createPreviewPlayback(options: PlaybackOptions): PreviewPlaybackController {
  const previewAudioMap = new Map<string, PreviewAudio>();
  const knownVideoIds = new Set<string>();
  let audioContext: AudioContext | null = null;
  let playbackFrame = 0;
  let playbackStartedAt = 0;
  let playbackStartPlayhead = 0;
  let mediaSyncInFlight = false;
  let lastMediaSyncAt = 0;

  async function sync(force = true): Promise<void> {
    const now = performance.now();
    if (!force && now - lastMediaSyncAt < 180) return;
    if (mediaSyncInFlight) return;
    mediaSyncInFlight = true;
    lastMediaSyncAt = now;
    await options.tick();
    try {
      const playhead = options.getPlayhead();
      const playing = options.getPlaying();
      const activeVideoClips = options.getActiveVideoClips();
      const activeVideoIds = new Set(activeVideoClips.map(clip => clip.id));
      for (const clipId of knownVideoIds) {
        if (activeVideoIds.has(clipId)) continue;
        const video = options.getPreviewVideo(clipId);
        video?.pause();
        if (video) video.playbackRate = 1;
      }
      for (const videoClip of activeVideoClips) {
        const previewVideo = options.getPreviewVideo(videoClip.id);
        const videoAsset = options.assetForClip(videoClip);
        if (!previewVideo || !videoAsset?.url) continue;
        knownVideoIds.add(videoClip.id);
        const sourceTime = videoClip.sourceStart + Math.max(0, playhead - videoClip.timelineStart);
        if (previewVideo.src !== videoAsset.url) previewVideo.src = videoAsset.url;
        const drift = previewVideo.currentTime - sourceTime;
        if (Math.abs(drift) > (playing ? 0.16 : 0.03)) previewVideo.currentTime = sourceTime;
        previewVideo.playbackRate = playing && Math.abs(drift) > 0.06 && Math.abs(drift) <= 0.16 ? (drift > 0 ? 0.96 : 1.04) : 1;
        if (playing) void previewVideo.play(); else previewVideo.pause();
      }

      const activeAudioClips = options.getActiveAudioClips();
      const activeAudioIds = new Set(activeAudioClips.map(clip => clip.id));
      for (const [clipId, preview] of previewAudioMap) {
        if (!activeAudioIds.has(clipId)) preview.audio.pause();
      }
      for (const clip of activeAudioClips) {
        const asset = options.assetForClip(clip);
        if (!asset?.url) continue;
        let preview = previewAudioMap.get(clip.id);
        if (!preview) preview = createPreviewAudio(clip.id, asset.url);
        const audio = preview.audio;
        if (audio.src !== asset.url) audio.src = asset.url;
        const sourceTime = clip.sourceStart + Math.max(0, playhead - clip.timelineStart);
        const drift = audio.currentTime - sourceTime;
        if (Math.abs(drift) > (playing ? 0.1 : 0.03)) audio.currentTime = sourceTime;
        audio.playbackRate = playing && Math.abs(drift) > 0.05 && Math.abs(drift) <= 0.1 ? (drift > 0 ? 0.97 : 1.03) : 1;
        if (preview.gain) {
          audio.volume = 1;
          preview.gain.gain.value = Math.max(0, clip.volume ?? 1);
        } else {
          audio.volume = Math.max(0, Math.min(1, clip.volume ?? 1));
        }
        if (playing) void audio.play(); else audio.pause();
      }
    } finally {
      mediaSyncInFlight = false;
    }
  }

  function createPreviewAudio(clipId: string, url: string): PreviewAudio {
    const audio = new Audio(url);
    audio.preload = 'auto';
    const preview: PreviewAudio = { audio, gain: null, source: null };
    try {
      audioContext ||= new AudioContext();
      preview.source = audioContext.createMediaElementSource(audio);
      preview.gain = audioContext.createGain();
      preview.source.connect(preview.gain).connect(audioContext.destination);
    } catch {
      preview.gain = null;
      preview.source = null;
    }
    previewAudioMap.set(clipId, preview);
    return preview;
  }

  function stopClock(): void {
    if (playbackFrame) cancelAnimationFrame(playbackFrame);
    playbackFrame = 0;
  }

  function startClock(): void {
    stopClock();
    void audioContext?.resume();
    playbackStartedAt = performance.now();
    playbackStartPlayhead = options.getPlayhead();
    const frame = () => {
      if (!options.getPlaying()) {
        stopClock();
        return;
      }
      const duration = options.getDuration();
      const nextPlayhead = Math.min(duration, playbackStartPlayhead + (performance.now() - playbackStartedAt) / 1000);
      options.setPlayhead(nextPlayhead);
      void sync(false);
      if (nextPlayhead >= duration) {
        options.setPlaying(false);
        void sync(true);
        stopClock();
        return;
      }
      playbackFrame = requestAnimationFrame(frame);
    };
    playbackFrame = requestAnimationFrame(frame);
  }

  function play(): void {
    options.setPlaying(true);
    startClock();
    void sync(true);
  }

  function pause(): void {
    options.setPlaying(false);
    stopClock();
    void sync(true);
  }

  function handleVisibilityChange(): void {
    if (document.hidden && options.getPlaying()) pause();
    else if (!document.hidden) void sync(true);
  }

  document.addEventListener('visibilitychange', handleVisibilityChange);

  function destroy(): void {
    stopClock();
    for (const preview of previewAudioMap.values()) preview.audio.pause();
    previewAudioMap.clear();
    knownVideoIds.clear();
    document.removeEventListener('visibilitychange', handleVisibilityChange);
    void audioContext?.close();
  }

  return {
    sync,
    play,
    pause,
    toggle: () => options.getPlaying() ? pause() : play(),
    resetClock: () => { if (options.getPlaying()) startClock(); },
    destroy
  };
}
