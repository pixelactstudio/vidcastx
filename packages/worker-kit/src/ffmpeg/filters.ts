import type { HdrTransfer } from "./probe-output";

/** What about a source's picture changes how every output is filtered. */
export interface SourcePicture {
  /** Stored as fields (1080i, 576i): deinterlace first. */
  interlaced: boolean;
  /** Tagged HDR: tone-map to SDR BT.709 so it does not look grey and flat in browsers. */
  hdr: HdrTransfer | null;
}

/**
 * How HDR is brought to SDR: `zscale` (zimg's tone mapping, the right
 * result) or `none` when this FFmpeg has no zimg, which only converts to
 * 8 bits and tags the output BT.709, so at least every rendition matches.
 */
export type ToneMapping = "zscale" | "none";

/** Deinterlace with bwdif, one frame per frame, only frames flagged interlaced. */
export const DEINTERLACE_FILTER = "bwdif=mode=send_frame:parity=auto:deint=interlaced";

/**
 * PQ or HLG to SDR BT.709: to linear light, Hable tone mapping in float, back
 * to BT.709 limited range, 8-bit 4:2:0.
 */
export const TONE_MAP_FILTERS: readonly string[] = [
  "zscale=t=linear:npl=100",
  "format=gbrpf32le",
  "zscale=p=bt709",
  "tonemap=tonemap=hable:desat=0",
  "zscale=t=bt709:m=bt709:r=tv",
  "format=yuv420p",
];

/** The filters FFmpeg must have for `zscale` tone mapping. */
export const TONE_MAP_FILTER_NAMES = ["zscale", "tonemap"] as const;

/** A picture that needs no special treatment. */
export const PLAIN_PICTURE: SourcePicture = { interlaced: false, hdr: null };

/**
 * One video filter chain: deinterlace, then `resize` (the scaling filters,
 * done before tone mapping, which is costly per pixel), then tone mapping.
 */
export function pictureFilterChain(
  picture: SourcePicture,
  resize: readonly string[],
  toneMapping: ToneMapping = "zscale",
): string {
  const filters = [
    ...(picture.interlaced ? [DEINTERLACE_FILTER] : []),
    ...resize,
    ...(picture.hdr !== null && toneMapping === "zscale" ? TONE_MAP_FILTERS : []),
  ];
  return filters.join(",");
}

/** Output options that tag a tone-mapped picture BT.709 (`spec` is a stream specifier such as `:v:0`, or empty). */
export function bt709TagArgs(picture: SourcePicture, spec = ""): string[] {
  if (picture.hdr === null) return [];
  return [`-colorspace${spec}`, "bt709", `-color_primaries${spec}`, "bt709", `-color_trc${spec}`, "bt709"];
}

/**
 * Scale to fit within `maxSize` × `maxSize` without upscaling, keeping the
 * aspect ratio and even dimensions: posters and previews of portrait
 * sources stay portrait instead of growing to 1280 × 2276.
 */
export function fitWithin(maxSize: number): string {
  const size = String(maxSize);
  return `scale=w='min(iw,${size})':h='min(ih,${size})':force_original_aspect_ratio=decrease:force_divisible_by=2`;
}
