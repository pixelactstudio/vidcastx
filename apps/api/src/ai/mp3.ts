/**
 * Split an MP3 file into pieces at frame boundaries, without decoding. The
 * transcoder writes the speech track as MP3 (16 kHz mono); speech-to-text
 * APIs cap the upload size (25 MB on OpenAI) and long requests time out, so
 * a long track is sent in pieces. Each piece is a playable MP3 stream, and
 * its start time is exact: every MPEG audio frame holds a fixed number of
 * samples.
 */

/** One piece of the track: its bytes and where it starts and how long it lasts, in seconds. */
export interface Mp3Chunk {
  bytes: Uint8Array;
  startSeconds: number;
  durationSeconds: number;
}

interface Frame {
  offset: number;
  length: number;
  seconds: number;
}

// Bitrates in kb/s by [MPEG-1 | MPEG-2/2.5][index], Layer III.
const BITRATES_V1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const BITRATES_V2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
// Sample rates by version: MPEG-1, MPEG-2, MPEG-2.5.
const SAMPLE_RATES: Readonly<Record<number, readonly number[]>> = {
  3: [44_100, 48_000, 32_000],
  2: [22_050, 24_000, 16_000],
  0: [11_025, 12_000, 8000],
};

/** Length of an ID3v2 tag at the start of the file (header included), or 0. */
function id3Length(bytes: Uint8Array): number {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return 0;
  const size = ((bytes[6] ?? 0) << 21) | ((bytes[7] ?? 0) << 14) | ((bytes[8] ?? 0) << 7) | (bytes[9] ?? 0);
  const footer = ((bytes[5] ?? 0) & 0x10) === 0 ? 0 : 10;
  return 10 + size + footer;
}

/** The Layer III frame whose header starts at `offset`, or null when no valid header is there. */
export function readFrame(bytes: Uint8Array, offset: number): Frame | null {
  const b1 = bytes[offset + 1] ?? 0;
  const b2 = bytes[offset + 2] ?? 0;
  if (bytes[offset] !== 0xff || (b1 & 0xe0) !== 0xe0 || offset + 4 > bytes.length) return null;
  const version = (b1 >> 3) & 0x03; // 3 MPEG-1, 2 MPEG-2, 0 MPEG-2.5, 1 reserved
  const layer = (b1 >> 1) & 0x03; // 1 is Layer III
  if (version === 1 || layer !== 1) return null;
  const bitrateIndex = b2 >> 4;
  const rateIndex = (b2 >> 2) & 0x03;
  const padding = (b2 >> 1) & 0x01;
  const kbps = (version === 3 ? BITRATES_V1 : BITRATES_V2)[bitrateIndex];
  const sampleRate = SAMPLE_RATES[version]?.[rateIndex];
  if (!kbps || !sampleRate) return null;
  const samples = version === 3 ? 1152 : 576;
  const length = Math.floor(((samples / 8) * kbps * 1000) / sampleRate) + padding;
  return { offset, length, seconds: samples / sampleRate };
}

/** Every frame of the file, in order. Bytes that are not a frame (a trailing tag) are skipped. */
function frames(bytes: Uint8Array): Frame[] {
  const found: Frame[] = [];
  let offset = id3Length(bytes);
  while (offset < bytes.length) {
    const frame = readFrame(bytes, offset);
    if (frame) {
      found.push(frame);
      offset += frame.length;
    } else {
      offset += 1;
    }
  }
  return found;
}

/** Total duration of an MP3 file in seconds, from its frames. */
export function mp3Duration(bytes: Uint8Array): number {
  return frames(bytes).reduce((total, frame) => total + frame.seconds, 0);
}

/**
 * Pieces of at most `maxSeconds` each (one piece for a short file). A file
 * with no readable frame is returned whole, as one piece starting at 0, so
 * the provider still gets a chance to read it.
 */
export function splitMp3(bytes: Uint8Array, maxSeconds: number): Mp3Chunk[] {
  const all = frames(bytes);
  const total = all.reduce((sum, frame) => sum + frame.seconds, 0);
  if (all.length === 0 || total <= maxSeconds) return [{ bytes, startSeconds: 0, durationSeconds: total }];

  const chunks: Mp3Chunk[] = [];
  let first = 0;
  let start = 0;
  let seconds = 0;
  for (const [index, frame] of all.entries()) {
    if (seconds + frame.seconds > maxSeconds && index > first) {
      chunks.push(piece(bytes, all, first, index, start, seconds));
      first = index;
      start += seconds;
      seconds = 0;
    }
    seconds += frame.seconds;
  }
  chunks.push(piece(bytes, all, first, all.length, start, seconds));
  return chunks;
}

function piece(bytes: Uint8Array, all: Frame[], from: number, to: number, start: number, seconds: number): Mp3Chunk {
  const begin = all[from]?.offset ?? 0;
  const last = all[to - 1];
  const end = last ? last.offset + last.length : bytes.length;
  return { bytes: bytes.subarray(begin, Math.min(end, bytes.length)), startSeconds: start, durationSeconds: seconds };
}
