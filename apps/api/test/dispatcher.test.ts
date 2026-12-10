import { planDispatch } from "@server/modules/internal/dispatcher";
import { describe, expect, it } from "vitest";

const MINUTE = 60_000;
const now = new Date("2026-12-09T12:00:00Z").getTime();
const queued = (id: string, orgId: string, minutesAgo: number) => ({
  id,
  orgId,
  createdAt: new Date(now - minutesAgo * MINUTE),
});
const ids = (plan: readonly { id: string }[]) => plan.map((video) => video.id);

describe("planDispatch", () => {
  it("gives one organization with five queued videos exactly the limit, oldest first", () => {
    const videos = [
      queued("a3", "a", 30),
      queued("a1", "a", 50),
      queued("a5", "a", 10),
      queued("a2", "a", 40),
      queued("a4", "a", 20),
    ];

    expect(ids(planDispatch(videos, new Map(), 2))).toEqual(["a1", "a2"]);
  });

  it("shares the turns fairly between organizations, oldest video first within each turn", () => {
    // Turn 1: a1 (50 min old) and b1 (45). Turn 2: a2 (40) and b2 (35). a3 and b3 exceed the limit of 2.
    const videos = [
      queued("a1", "a", 50),
      queued("b1", "b", 45),
      queued("a2", "a", 40),
      queued("b2", "b", 35),
      queued("a3", "a", 30),
      queued("b3", "b", 25),
    ];

    expect(ids(planDispatch(videos, new Map(), 2))).toEqual(["a1", "b1", "a2", "b2"]);
  });

  it("does not let an organization with a long line starve one with a single video", () => {
    // `a` queued ten minutes before `b`, yet `b` still gets its turn before a's second video.
    const videos = [queued("a1", "a", 60), queued("a2", "a", 59), queued("a3", "a", 58), queued("b1", "b", 50)];

    expect(ids(planDispatch(videos, new Map(), 3))).toEqual(["a1", "b1", "a2", "a3"]);
  });

  it("counts videos already running toward the limit", () => {
    // a runs 1 of its 2 slots, so only one more of its videos goes; b runs none, so both of its go.
    const videos = [
      queued("a1", "a", 50),
      queued("a2", "a", 40),
      queued("b1", "b", 30),
      queued("b2", "b", 20),
      queued("b3", "b", 10),
    ];

    expect(ids(planDispatch(videos, new Map([["a", 1]]), 2))).toEqual(["a1", "b1", "b2"]);
  });

  it("holds an organization that is already at the limit, without blocking the others", () => {
    const videos = [queued("a1", "a", 50), queued("b1", "b", 40)];

    expect(ids(planDispatch(videos, new Map([["a", 2]]), 2))).toEqual(["b1"]);
  });

  it("returns nothing when every organization is at or over the limit", () => {
    const videos = [queued("a1", "a", 50), queued("b1", "b", 40)];

    expect(
      planDispatch(
        videos,
        new Map([
          ["a", 3],
          ["b", 2],
        ]),
        2,
      ),
    ).toEqual([]);
  });

  it("returns nothing when nothing is queued", () => {
    expect(planDispatch([], new Map(), 2)).toEqual([]);
  });

  it("with a limit of one, picks the oldest queued video of each organization", () => {
    const videos = [queued("a2", "a", 10), queued("a1", "a", 30), queued("b1", "b", 20)];

    expect(ids(planDispatch(videos, new Map(), 1))).toEqual(["a1", "b1"]);
  });
});
