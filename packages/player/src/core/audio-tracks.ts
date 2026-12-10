/** An audio rendition as hls.js lists it (`hls.audioTracks`): the `NAME` and `LANGUAGE` of its `EXT-X-MEDIA` tag. */
export interface AudioRendition {
  name: string;
  lang?: string | undefined;
}

/** What hls.js offers to pick an audio rendition: the renditions and the index playing now. */
export interface AudioEngine {
  readonly audioTracks: readonly AudioRendition[];
  audioTrack: number;
}

function languageOf(rendition: AudioRendition): string {
  return rendition.lang?.trim() ?? "";
}

/**
 * The labels of the audio menu, one per rendition in hls.js's order: the
 * rendition's name, else its language, else its position. A label two
 * renditions share gets the language added, so the viewer can tell them
 * apart. An empty list when there is nothing to choose (fewer than two).
 */
export function audioMenuLabels(renditions: readonly AudioRendition[]): string[] {
  if (renditions.length < 2) return [];
  const base = renditions.map((rendition, index) => {
    const name = rendition.name.trim();
    if (name !== "") return name;
    const lang = languageOf(rendition);
    return lang === "" ? `Track ${String(index + 1)}` : lang;
  });
  return base.map((label, index) => {
    const shared = base.filter((other) => other === label).length > 1;
    const rendition = renditions[index];
    const lang = rendition ? languageOf(rendition) : "";
    return shared && lang !== "" && lang !== label ? `${label} (${lang})` : label;
  });
}
