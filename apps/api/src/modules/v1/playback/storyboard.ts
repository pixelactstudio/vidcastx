/**
 * Pure helpers for storyboard VTT files. The transcoder stores the VTT with
 * cue payloads relative to it (`sheet-0.jpg#xywh=0,0,160,90`); the playback
 * route swaps each sheet for a presigned URL and keeps the media fragment.
 */

/** Returns the replacement for a sheet URI, or `null` to keep it as is. */
export type SheetRewriter = (uri: string) => string | null;

const TIMING_LINE = /-->/;

interface CuePayload {
  /** The sheet, without the fragment. */
  uri: string;
  /** `#xywh=…`, or an empty string. */
  fragment: string;
}

function splitPayload(line: string): CuePayload {
  const hash = line.indexOf("#");
  return hash === -1 ? { uri: line, fragment: "" } : { uri: line.slice(0, hash), fragment: line.slice(hash) };
}

/** Visit the payload line of every cue (the line right after its timing line). */
function mapPayloads(vtt: string, visit: (line: string) => string): string {
  const lines = vtt.split("\n");
  return lines
    .map((raw, index) => {
      const previous = lines[index - 1];
      if (previous === undefined || !TIMING_LINE.test(previous)) return raw;
      const crlf = raw.endsWith("\r");
      const line = (crlf ? raw.slice(0, -1) : raw).trim();
      if (line === "") return raw;
      return visit(line) + (crlf ? "\r" : "");
    })
    .join("\n");
}

/** Every distinct sheet the cues point at, in order of first use. */
export function storyboardSheetUris(vtt: string): string[] {
  const uris = new Set<string>();
  mapPayloads(vtt, (line) => {
    uris.add(splitPayload(line).uri);
    return line;
  });
  return [...uris];
}

/** Rewrite the sheet of every cue, keeping its `#xywh=` fragment, timings and everything else. */
export function rewriteStoryboardSheets(vtt: string, rewrite: SheetRewriter): string {
  return mapPayloads(vtt, (line) => {
    const { uri, fragment } = splitPayload(line);
    const next = rewrite(uri);
    return next === null ? line : `${next}${fragment}`;
  });
}
