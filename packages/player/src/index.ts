import { VidcastxChaptersElement } from "./element/chapters-menu";
import { VidcastxPlayerElement } from "./element/vidcastx-player";

/**
 * Registers `<vidcastx-player>` (and the chapters menu it renders). Safe to
 * call more than once, and when another copy of the package already did.
 */
export function definePlayer(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(VidcastxChaptersElement.tagName)) {
    registry.define(VidcastxChaptersElement.tagName, VidcastxChaptersElement);
  }
  if (!registry.get(VidcastxPlayerElement.tagName)) {
    registry.define(VidcastxPlayerElement.tagName, VidcastxPlayerElement);
  }
}

definePlayer();

export { VidcastxPlayerElement } from "./element/vidcastx-player";
export {
  VidcastxChapterChangeEvent,
  VidcastxErrorEvent,
  VidcastxLiveStateEvent,
  VidcastxTimeUpdateEvent,
} from "./element/events";
export type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
export type { PlaybackCaption, PlaybackChapter, PlaybackFailure, PlaybackMetadata } from "./core/metadata";
export type { LiveStatus } from "./core/live";
