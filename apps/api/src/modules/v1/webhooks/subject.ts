import { z } from "zod";

type SubjectType = "video" | "upload" | "live_stream" | "simulcast_target";

/** What a delivery's event is about, named as it was when the event was sent. */
interface DeliverySubject {
  type: SubjectType;
  id: string;
  title: string | null;
}

const Item = z.object({ id: z.string(), title: z.string().nullish(), name: z.string().nullish() });
/** The data of an event: the item itself, or an object holding it (`video`, `liveStream`). */
const Envelope = z.object({ data: z.looseObject({ video: Item.optional(), liveStream: Item.optional() }) });

const TYPE_BY_PREFIX: Record<string, SubjectType> = {
  video: "video",
  abuse_report: "video",
  upload: "upload",
  live_stream: "live_stream",
  live_session: "live_stream",
  simulcast_target: "simulcast_target",
};

/** Read from the stored envelope, so it also names items deleted since. Null for a test event. */
export function deliverySubject(eventType: string, payload: unknown): DeliverySubject | null {
  const type = TYPE_BY_PREFIX[eventType.split(".")[0] ?? ""];
  const envelope = Envelope.safeParse(payload);
  if (!type || !envelope.success) return null;
  const { data } = envelope.data;
  const item = data.video ?? data.liveStream ?? Item.safeParse(data).data;
  return item ? { type, id: item.id, title: item.title ?? item.name ?? null } : null;
}
