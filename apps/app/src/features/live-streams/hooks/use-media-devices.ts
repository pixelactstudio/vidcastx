import { useEffect, useState } from "react";

/** The cameras and microphones to choose from. Browsers name them only once one was allowed. */
export function useMediaDevices(media: MediaStream | null) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    if (media === null) return;
    let current = true;
    navigator.mediaDevices
      .enumerateDevices()
      .then((found) => {
        if (current) setDevices(found.filter((device) => device.deviceId !== ""));
      })
      .catch((error: unknown) => {
        console.error("[broadcast] Could not list the cameras and microphones", error);
      });
    return () => {
      current = false;
    };
  }, [media]);

  return {
    cameras: devices.filter((device) => device.kind === "videoinput"),
    microphones: devices.filter((device) => device.kind === "audioinput"),
  };
}
