import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { z } from "zod";

const FOLDER = fileURLToPath(new URL("../drizzle", import.meta.url));

const JournalSchema = z.object({
  entries: z.array(z.object({ idx: z.number(), tag: z.string(), when: z.number() })),
});

const journal = JournalSchema.parse(JSON.parse(readFileSync(path.join(FOLDER, "meta", "_journal.json"), "utf8")));
const sqlFiles = readdirSync(FOLDER)
  .filter((name) => name.endsWith(".sql"))
  .toSorted();

describe("the migration journal", () => {
  it("lists every migration file, and only those", () => {
    expect(journal.entries.map((entry) => `${entry.tag}.sql`)).toEqual(sqlFiles);
  });

  it("numbers the migrations 0000, 0001, … in order, with no gaps", () => {
    journal.entries.forEach((entry, position) => {
      expect(entry.idx).toBe(position);
      expect(entry.tag).toMatch(new RegExp(`^${String(position).padStart(4, "0")}_[a-z0-9_]+$`));
    });
  });

  it("dates each migration after the one before it, because the migrator applies by date", () => {
    const dates = journal.entries.map((entry) => entry.when);
    expect(dates).toEqual(dates.toSorted((a, b) => a - b));
    expect(new Set(dates).size).toBe(dates.length);
  });

  it("has a snapshot for every migration", () => {
    const snapshots = readdirSync(path.join(FOLDER, "meta"))
      .filter((name) => name.endsWith("_snapshot.json"))
      .toSorted();
    expect(snapshots).toEqual(journal.entries.map((entry) => `${entry.tag.slice(0, 4)}_snapshot.json`));
  });
});
