import type { Step } from "#app/components/steps";
import type { BroadcastPhase } from "#app/features/live-streams/hooks/use-whip-broadcast";

function chooseStep(phase: BroadcastPhase, captured: boolean): Step {
  const names = { title: "Choose a camera or a screen", phoneTitle: "Choose a camera" };
  if (captured) return { ...names, state: "done" };
  if (phase === "failed") return { ...names, state: "failed", text: "The browser said no." };
  return { ...names, state: "current", text: "The browser asks if this page may use it." };
}

function lookStep(phase: BroadcastPhase, captured: boolean): Step {
  const title = "Look at your picture";
  if (!captured) return { title, state: "waiting" };
  if (phase === "ready") return { title, state: "current", text: "Nothing is sent until you go live." };
  return { title, state: "done" };
}

function sendStep(phase: BroadcastPhase, captured: boolean): Step {
  const title = "Go live";
  if (phase === "connecting") return { title, state: "current", text: "Connecting to the live server…" };
  if (phase === "failed" && captured) return { title, state: "failed", text: "Not broadcasting." };
  return { title, state: "waiting" };
}

/** Where a browser broadcast stands, as three steps. */
export function broadcastSteps(phase: BroadcastPhase, captured: boolean): Step[] {
  return [chooseStep(phase, captured), lookStep(phase, captured), sendStep(phase, captured)];
}
