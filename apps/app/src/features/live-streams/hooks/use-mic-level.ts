import { useEffect, useState } from "react";

/** Speech at a normal distance reads around 0.1 to 0.3 (RMS): scaled so it fills the meter. */
const METER_GAIN = 4;
const READ_EVERY_MS = 100;

/** The microphone's level from 0 to 1; null without a microphone, or a browser without Web Audio. */
export function useMicLevel(media: MediaStream | null): number | null {
  const [level, setLevel] = useState<number | null>(null);

  useEffect(() => {
    const track = media?.getAudioTracks()[0];
    if (!track || typeof AudioContext === "undefined") return;
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 512;
    context.createMediaStreamSource(new MediaStream([track])).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const timer = setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
      setLevel(Math.min(1, Math.sqrt(sum / samples.length) * METER_GAIN));
    }, READ_EVERY_MS);
    return () => {
      clearInterval(timer);
      setLevel(null);
      context.close().catch((error: unknown) => {
        console.error("[broadcast] Could not close the audio meter", error);
      });
    };
  }, [media]);

  return level;
}
