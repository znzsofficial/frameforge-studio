export type ParsedSubtitleCue = {
  start: number;
  end: number;
  text: string;
};

function parseTimestamp(value: string): number | null {
  const match = value.trim().match(/^(?:(\d+):)?(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!match) return null;
  const hours = Number(match[1] || 0);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const millis = Number(match[4].padEnd(3, '0'));
  return hours * 3600 + minutes * 60 + seconds + millis / 1000;
}

export function parseSubtitleCues(text: string): ParsedSubtitleCue[] {
  const normalized = text.replace(/^WEBVTT[^\n]*(\n|$)/i, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const blocks = normalized.split(/\n{2,}/);
  const cues: ParsedSubtitleCue[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map(line => line.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    const timingIndex = lines.findIndex(line => line.includes('-->'));
    if (timingIndex < 0) continue;
    const [startText, endPart] = lines[timingIndex].split('-->');
    const endText = endPart?.trim().split(/\s+/)[0] || '';
    const start = parseTimestamp(startText);
    const end = parseTimestamp(endText);
    const cueText = lines.slice(timingIndex + 1).join('\n').trim();
    if (start === null || end === null || end <= start || !cueText) continue;
    cues.push({ start, end, text: cueText });
  }

  return cues.sort((a, b) => a.start - b.start);
}
