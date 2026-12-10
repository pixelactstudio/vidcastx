import type { LiveApi } from "../api";
import type { ForwarderOptions } from "./forwarder";
import { SimulcastForwarder } from "./forwarder";

/** How often the worker asks the API for the session's targets, so added, changed and removed ones apply. */
export const SIMULCAST_REFRESH_MS = 10_000;

export interface SimulcastOptions extends Omit<ForwarderOptions, "api"> {
  api: Pick<LiveApi, "simulcastTargets" | "reportSimulcastTarget">;
  refreshMs?: number;
}

/**
 * The simulcast of one live session: one forwarder per enabled target,
 * kept in line with the API. Every refresh starts forwarders for new
 * targets, restarts those whose server or key changed, and stops those
 * that were disabled or removed. A forwarder that gave up (`failed`) is
 * left alone until its target changes or someone asks to reconnect it
 * (`reconnects` changes). When the API says the session has ended,
 * everything stops.
 */
export class SessionSimulcast {
  private readonly options: SimulcastOptions;
  private readonly forwarders = new Map<string, SimulcastForwarder>();
  private timer: NodeJS.Timeout | undefined;
  private syncing: Promise<void> = Promise.resolve();
  private stopped = false;
  private stopping: Promise<void> | undefined;

  constructor(options: SimulcastOptions) {
    this.options = options;
  }

  /** The targets being forwarded to, by ID (for tests and logs). */
  get targetIds(): string[] {
    return [...this.forwarders.keys()];
  }

  start(): void {
    this.refresh();
    this.timer = setInterval(() => {
      this.refresh();
    }, this.options.refreshMs ?? SIMULCAST_REFRESH_MS);
    this.timer.unref();
  }

  /** Stop every forwarder; each says `idle`. Calling it again waits for the same stop. */
  stop(): Promise<void> {
    this.stopping ??= this.stopEverything();
    return this.stopping;
  }

  private async stopEverything(): Promise<void> {
    this.stopped = true;
    clearInterval(this.timer);
    await this.syncing;
    await this.stopAll();
  }

  /** Sync once more, after the one underway (never two at once). */
  private refresh(): void {
    this.syncing = this.syncing.then(async () => {
      if (this.stopped) return;
      try {
        await this.sync();
      } catch (error) {
        // The API may be restarting: keep forwarding to what we have and try again on the next refresh.
        console.error("%s could not refresh the simulcast targets", this.options.tag, error);
      }
    });
  }

  private async sync(): Promise<void> {
    const { ended, targets } = await this.options.api.simulcastTargets(this.options.sessionId);
    if (this.stopped) return;
    if (ended) {
      await this.stopAll();
      return;
    }
    const wanted = new Map(targets.map((target) => [target.id, target]));
    const outdated = [...this.forwarders.values()].filter((forwarder) => {
      const target = wanted.get(forwarder.target.id);
      return (
        target?.publishUrl !== forwarder.target.publishUrl ||
        (target.reconnects ?? 0) !== (forwarder.target.reconnects ?? 0)
      );
    });
    await Promise.all(
      outdated.map(async (forwarder) => {
        this.forwarders.delete(forwarder.target.id);
        await forwarder.stop();
      }),
    );
    for (const target of targets) {
      if (this.forwarders.has(target.id)) continue;
      const forwarder = new SimulcastForwarder(target, { ...this.options, api: this.options.api });
      this.forwarders.set(target.id, forwarder);
      console.log("%s forwarding", forwarder.tag);
      forwarder.start();
    }
  }

  private async stopAll(): Promise<void> {
    const forwarders = [...this.forwarders.values()];
    this.forwarders.clear();
    await Promise.all(forwarders.map(async (forwarder) => forwarder.stop()));
  }
}
