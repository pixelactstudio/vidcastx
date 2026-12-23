/** One preview frame of a storyboard: a rectangle of a sprite sheet. */
export interface StoryboardFrame {
  start: number;
  url: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function secondsOf(clock: string): number {
  return clock.split(":").reduce((total, part) => total * 60 + Number(part), 0);
}

/** The frames of a storyboard WebVTT file (`sheet.jpg#xywh=0,0,160,90` cues), in order. */
export function parseStoryboard(vtt: string): StoryboardFrame[] {
  const lines = vtt.split(/\r?\n/);
  return lines.flatMap((line, index) => {
    const timing = /^([\d:.]+)\s+-->/.exec(line);
    const match = /^(.+)#xywh=(\d+),(\d+),(\d+),(\d+)$/.exec(lines[index + 1]?.trim() ?? "");
    if (!timing || !match) return [];
    const [, url = "", x, y, width, height] = match;
    return [
      {
        start: secondsOf(timing[1] ?? "0"),
        url,
        x: Number(x),
        y: Number(y),
        width: Number(width),
        height: Number(height),
      },
    ];
  });
}
