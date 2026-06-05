import { defaultSubtitleStyle, type SubtitleStyle, type TimelineClip } from '../projectTypes';

function assTime(seconds: number): string {
  const safe = Math.max(0, seconds || 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const centis = Math.floor((safe % 1) * 100);
  return `${hours}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}`;
}

function srtTime(seconds: number): string {
  const safe = Math.max(0, seconds || 0);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = Math.floor(safe % 60);
  const millis = Math.floor((safe % 1) * 1000);
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')},${String(millis).padStart(3, '0')}`;
}

function escapeAss(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\r?\n/g, '\\N');
}

export function buildAss(clips: TimelineClip[]): string {
  return buildStyledAss(clips, defaultSubtitleStyle);
}

function assColor(hex: string, alpha = '00'): string {
  const raw = hex.replace('#', '').trim();
  const clean = /^[0-9a-f]{6}$/i.test(raw) ? raw : 'ffffff';
  const red = clean.slice(0, 2);
  const green = clean.slice(2, 4);
  const blue = clean.slice(4, 6);
  return `&H${alpha}${blue}${green}${red}`;
}

function assAlignment(align: SubtitleStyle['align']): number {
  if (align === 'left') return 1;
  if (align === 'right') return 3;
  return 2;
}

export function buildStyledAss(clips: TimelineClip[], style: SubtitleStyle): string {
  const subtitleStyle = { ...defaultSubtitleStyle, ...style };
  const borderStyle = subtitleStyle.background ? 3 : 1;
  const backColor = subtitleStyle.background ? '&H99000000' : '&H66000000';
  const fontSize = Math.max(12, Math.min(160, Math.round(subtitleStyle.fontSize)));
  const outline = Math.max(0, Math.min(12, Math.round(subtitleStyle.outlineWidth)));
  const bottom = Math.max(0, Math.min(300, Math.round(subtitleStyle.bottom)));
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1920',
    'PlayResY: 1080',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Default,Arial,${fontSize},${assColor(subtitleStyle.color)},&H000000FF,${assColor(subtitleStyle.outlineColor, 'AA')},${backColor},0,0,0,0,100,100,0,0,${borderStyle},${outline},0,${assAlignment(subtitleStyle.align)},80,80,${bottom},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ];
  for (const clip of clips) {
    if (!clip.text?.trim()) continue;
    lines.push(`Dialogue: 0,${assTime(clip.timelineStart)},${assTime(clip.timelineStart + clip.duration)},Default,,0,0,0,,${escapeAss(clip.text)}`);
  }
  return `${lines.join('\n')}\n`;
}

export function buildSrt(clips: TimelineClip[]): string {
  const blocks = clips
    .filter(clip => clip.text?.trim())
    .map((clip, index) => [
      String(index + 1),
      `${srtTime(clip.timelineStart)} --> ${srtTime(clip.timelineStart + clip.duration)}`,
      clip.text?.trim() || ''
    ].join('\n'));
  return `${blocks.join('\n\n')}\n`;
}
