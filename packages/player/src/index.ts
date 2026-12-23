import { VidcastxDvrBarElement } from "./element/dvr-bar";
import { VidcastxMenuElement } from "./element/menu";
import { VidcastxSkinElement } from "./element/skin";
import { VidcastxPlayerElement } from "./element/vidcastx-player";

/**
 * Registers `<vidcastx-player>` (and the skin, menu and DVR bar it renders). Safe to call more than
 * once, and when another copy of the package already did.
 */
export function definePlayer(registry: CustomElementRegistry = customElements): void {
  // The player comes last: upgrading one builds the others.
  const elements = [VidcastxMenuElement, VidcastxSkinElement, VidcastxDvrBarElement, VidcastxPlayerElement];
  for (const element of elements) {
    if (!registry.get(element.tagName)) registry.define(element.tagName, element);
  }
}

definePlayer();

export { VidcastxPlayerElement } from "./element/vidcastx-player";
export {
  VidcastxCallToActionEvent,
  VidcastxChapterChangeEvent,
  VidcastxErrorEvent,
  VidcastxLiveStateEvent,
  VidcastxMenuActionEvent,
  VidcastxNextEvent,
  VidcastxProgressEvent,
  VidcastxQualityChangeEvent,
  VidcastxResumeChoiceEvent,
  VidcastxTimeUpdateEvent,
} from "./element/events";
export type { PlayerChapter, PlayerErrorCode, PlayerLiveState } from "./element/events";
export type { PlaybackCaption, PlaybackChapter, PlaybackFailure, PlaybackMetadata } from "./core/metadata";
export type { CallToAction } from "./core/calls-to-action";
export type { LiveStatus } from "./core/live";
