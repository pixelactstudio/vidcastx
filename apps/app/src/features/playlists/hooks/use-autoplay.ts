import { useEffect, useState } from "react";

import { browserStorage } from "#app/features/watch";

const AUTOPLAY_KEY = "vidcastx:playlist:autoplay";

/** Whether the next video starts on its own, as this browser last chose. On until turned off. */
export function useAutoplay(): [boolean, (next: boolean) => void] {
  const [autoplay, setAutoplay] = useState(true);
  useEffect(() => {
    try {
      setAutoplay(browserStorage()?.getItem(AUTOPLAY_KEY) !== "0");
    } catch (error) {
      console.warn("could not read the autoplay choice", error);
    }
  }, []);
  const choose = (next: boolean) => {
    setAutoplay(next);
    try {
      browserStorage()?.setItem(AUTOPLAY_KEY, next ? "1" : "0");
    } catch (error) {
      console.warn("could not remember the autoplay choice", error);
    }
  };
  return [autoplay, choose];
}
