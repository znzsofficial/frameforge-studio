# FrameForge Studio

FrameForge Studio is a browser-based video toolkit extracted into an independent project. It contains a lightweight video utilities workspace and a multi-track timeline editor.

## Features

- Batch clip cutting with fast copy or precise re-encode modes
- Format conversion and compression
- Animated GIF/WebP export
- Current-frame PNG export
- Video/audio track muxing and splitting
- Multi-track timeline editor for video, audio, subtitles, and basic overlays
- Optional Mediabunny-first export path with FFmpeg fallback

## Tech Stack

- Svelte 5
- Vite
- FFmpeg.wasm
- Mediabunny
- JSZip

## Development

```bash
npm install
npm run dev
```

Open `/video/` for the tools workspace and `/video/editor/` for the timeline editor.

## Build

```bash
npm run check
npm run build
```

## Runtime Notes

FFmpeg.wasm is loaded from configurable CDN/core URLs. Cross-origin isolation headers are enabled in the local Vite server because threaded wasm and high-performance media paths may require them.

Environment variables:

```bash
VITE_FFMPEG_CORE_BASE=https://your-cdn.example.com/ffmpeg-core
VITE_FFMPEG_CORE_MT_BASE=https://your-cdn.example.com/ffmpeg-core-mt
VITE_ENABLE_FFMPEG_CORE_MT=false
VITE_ENABLE_EXPERIMENTAL_H265=false
```
