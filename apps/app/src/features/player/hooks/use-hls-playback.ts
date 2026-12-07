import type Hls from "hls.js";
import type { RefObject } from "react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { PlayerEngine } from "#app/features/player/utils/playback-source";
import { fatalErrorAction, HLS_MIME_TYPE, selectPlayerEngine } from "#app/features/player/utils/playback-source";

export interface CaptionTrack {
  /** Index to select in hls.js. */
  index: number;
  label: string;
  language: string;
}

export interface HlsPlayback {
  engine: PlayerEngine | "loading";
  error: string | null;
  captions: CaptionTrack[];
  /** Selected caption index, or -1 when captions are off. */
  activeCaption: number;
  selectCaption: (index: number) => void;
}

const OFF = -1;

/**
 * Attaches an HLS stream to a `<video>`: natively where the browser can
 * (Safari), with hls.js otherwise. Also surfaces the stream's subtitle
 * rendition as selectable captions.
 */
export function useHlsPlayback(videoRef: RefObject<HTMLVideoElement | null>, src: string): HlsPlayback {
  const [engine, setEngine] = useState<HlsPlayback["engine"]>("loading");
  const [error, setError] = useState<string | null>(null);
  const [captions, setCaptions] = useState<CaptionTrack[]>([]);
  const [activeCaption, setActiveCaption] = useState(OFF);
  const hlsRef = useRef<Hls | null>(null);

  const selectCaption = useCallback((index: number) => {
    const hls = hlsRef.current;
    if (!hls) return;
    hls.subtitleTrack = index;
    setActiveCaption(index);
  }, []);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let cancelled = false;
    let teardown: (() => void) | null = null;
    setEngine("loading");
    setError(null);
    setCaptions([]);
    setActiveCaption(OFF);

    async function start(element: HTMLVideoElement) {
      const nativeHls = element.canPlayType(HLS_MIME_TYPE) !== "";
      if (selectPlayerEngine({ nativeHls, hlsJsSupported: true }) === "native") {
        const onError = () => {
          setError("The video could not be played");
        };
        element.addEventListener("error", onError);
        element.src = src;
        teardown = () => {
          element.removeEventListener("error", onError);
          element.removeAttribute("src");
          element.load();
        };
        setEngine("native");
        return;
      }

      const { default: Hls } = await import("hls.js");
      if (cancelled) return;
      const chosen = selectPlayerEngine({ nativeHls, hlsJsSupported: Hls.isSupported() });
      if (chosen === "unsupported") {
        setEngine("unsupported");
        setError("This browser cannot play HLS video");
        return;
      }

      const hls = new Hls();
      const attempts = { network: 0, media: 0 };

      hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
        setCaptions(
          hls.subtitleTracks.map((track, index) => ({
            index,
            label: track.name,
            language: track.lang ?? "",
          })),
        );
      });
      hls.on(Hls.Events.ERROR, (_event, data) => {
        if (!data.fatal) return;
        const action = fatalErrorAction(data.type, attempts);
        if (action === "retry-load") {
          attempts.network += 1;
          hls.startLoad();
        } else if (action === "recover-media") {
          attempts.media += 1;
          hls.recoverMediaError();
        } else {
          console.error("hls.js fatal error", data.type, data.details, data.error);
          setError("The video could not be played");
          hls.destroy();
        }
      });

      hls.loadSource(src);
      hls.attachMedia(element);
      hls.subtitleDisplay = true;
      hlsRef.current = hls;
      teardown = () => {
        hlsRef.current = null;
        hls.destroy();
      };
      setEngine("hlsjs");
    }

    start(video).catch((error_: unknown) => {
      if (cancelled) return;
      console.error("could not start playback", error_);
      setError("The video could not be played");
    });

    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [videoRef, src]);

  return { engine, error, captions, activeCaption, selectCaption };
}
