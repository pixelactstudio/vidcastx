import type { SimulcastTarget } from "#app/features/live-streams/api/simulcast-queries";
import type { SimulcastTargetFormValues } from "#app/features/live-streams/validator/simulcast-schema";

/** The body `POST /v1/live-streams/:id/simulcast-targets` accepts. */
export interface SimulcastTargetBody {
  name: string;
  url: string;
  streamKey: string;
  enabled: boolean;
}

/** The body `PATCH …/simulcast-targets/:targetId` accepts: the key only when a new one was typed. */
export type SimulcastTargetPatch = Omit<SimulcastTargetBody, "streamKey"> & { streamKey?: string };

export function emptySimulcastForm(): SimulcastTargetFormValues {
  return { name: "", url: "", streamKey: "", enabled: true, keepKey: false };
}

/** The form for an existing target: its key is never sent to the browser, so the field starts empty. */
export function simulcastFormFromTarget(target: SimulcastTarget): SimulcastTargetFormValues {
  return { name: target.name, url: target.url, streamKey: "", enabled: target.enabled, keepKey: true };
}

export function toSimulcastBody(values: SimulcastTargetFormValues): SimulcastTargetBody {
  return {
    name: values.name.trim(),
    url: values.url.trim(),
    streamKey: values.streamKey.trim(),
    enabled: values.enabled,
  };
}

export function toSimulcastPatch(values: SimulcastTargetFormValues): SimulcastTargetPatch {
  const { streamKey, ...rest } = toSimulcastBody(values);
  return streamKey === "" ? rest : { ...rest, streamKey };
}
