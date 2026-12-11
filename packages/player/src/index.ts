import { VidcastxAudioMenuElement } from "./element/audio-menu";
import { VidcastxChaptersElement } from "./element/chapters-menu";
import { VidcastxDvrBarElement } from "./element/dvr-bar";
import { VidcastxPlayerElement } from "./element/vidcastx-player";

/**
 * Registers `<vidcastx-player>` (and the chapters and audio menus and DVR bar it renders). Safe to
 * call more than once, and when another copy of the package already did.
 */
export function definePlayer(registry: CustomElementRegistry = customElements): void {
  if (!registry.get(VidcastxChaptersElement.tagName)) {
    registry.define(VidcastxChaptersElement.tagName, VidcastxChaptersElement);
  }
  if (!registry.get(VidcastxAudioMenuElement.tagName)) {
    registry.define(VidcastxAudioMenuElement.tagName, VidcastxAudioMenuElement);
  }
  if (!registry.get(VidcastxDvrBarElement.tagName)) {
    registry.define(VidcastxDvrBarElement.tagName, VidcastxDvrBarElement);
  }
  if (!registry.get(VidcastxPlayerElement.tagName)) {
    registry.define(VidcastxPlayerElement.tagName, VidcastxPlayerElement);
  }
}

definePlayer();

export { VidcastxPlayerElement } from "./element/vidcastx-player";
export {
  VidcastxCallToActionEvent,
  VidcastxChapterChangeEvent,
  VidcastxErrorEvent,
  VidcastxLiveStateEvent,
  VidcastxNextEvent,
  VidcastxProgressEvent,
  VidcastxQualityChangeEvent,
  VidcastxTimeUpdateEvent,
} from "./element/events";
export type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
export type { PlaybackCaption, PlaybackChapter, PlaybackFailure, PlaybackMetadata } from "./core/metadata";
export type { CallToAction } from "./core/calls-to-action";
export type { LiveStatus } from "./core/live";
