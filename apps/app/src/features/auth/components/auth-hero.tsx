import { cn } from "@vidcastx/ui/lib/utils";

const FEATURES = ["HLS", "Signed playback", "AI captions", "Webhooks", "Self-hosted"];

/** One drawn "video" of the collage: its backdrop, and how far the progress bar under it has run. */
const TILES = [
  { backdrop: "from-[#4b585b] to-[#161b1d]", progress: "w-1/3" },
  { backdrop: "from-[#8c2905] to-[#3f1202]", progress: "w-2/3" },
  { backdrop: "from-[#394447] to-[#22292b]", progress: "w-1/2" },
  { backdrop: "from-[#67787c] to-[#22292b]", progress: "w-1/4" },
  { backdrop: "from-[#22292b] to-[#090b0c]", progress: "w-3/4" },
];
const TILE_COUNT = 20;

/** The dark panel beside the signed-out screens: a tilted wall of videos and what the product is. Decorative. */
export function AuthHero() {
  return (
    <aside className="dark bg-primary-solid relative isolate hidden overflow-hidden rounded-2xl bg-[#090b0c] lg:flex lg:flex-col lg:justify-end">
      <div aria-hidden className="absolute -inset-x-1/4 -top-1/6 -z-20 grid rotate-12 grid-cols-4 gap-4 opacity-60">
        {Array.from({ length: TILE_COUNT }, (_, index) => {
          const tile = TILES[(index * 3 + Math.floor(index / 4)) % TILES.length] ?? TILES[0];
          return (
            <div
              key={index}
              className={cn(
                "relative aspect-video overflow-hidden rounded-xl bg-linear-to-br",
                tile?.backdrop,
                index % 8 >= 4 && "-translate-x-1/4",
              )}
            >
              <span className="absolute inset-x-3 bottom-3 h-1 rounded-full bg-white/20">
                <span className={cn("bg-brand block h-full rounded-full", tile?.progress)} />
              </span>
            </div>
          );
        })}
      </div>
      <div
        aria-hidden
        className="absolute inset-0 -z-10 bg-linear-to-t from-[#090b0c] via-[#090b0c]/70 to-[#090b0c]/30"
      />
      <div className="flex max-w-xl flex-col gap-4 p-12">
        <p className="text-4xl font-semibold tracking-[-0.02em] text-white">Video infrastructure you own.</p>
        <p className="text-lg text-white/75">
          Resumable uploads, adaptive HLS, signed playback, captions and search — on your own servers, under the MIT
          licence.
        </p>
        <ul className="flex flex-wrap gap-2">
          {FEATURES.map((feature) => (
            <li
              key={feature}
              className="rounded-full border border-white/20 bg-black/40 px-2.5 py-1 text-xs font-medium text-white"
            >
              {feature}
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
