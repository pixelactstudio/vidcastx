import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it } from "vitest";

const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const reference = path.join(repository, "apps/docs/content/docs/self-hosting/configuration.mdx");

/** Every `env.ts` a deployed service reads. A new one belongs here, and its variables on the reference page. */
const ENV_FILES = [
  "apps/api/src/env.ts",
  "apps/app/src/env.ts",
  "workers/transcoder/src/env.ts",
  "workers/live/src/env.ts",
  "packages/auth/src/env.ts",
  "packages/database/src/env.ts",
  "packages/redis/src/env.ts",
  "packages/storage/src/env.ts",
];

/** The variables an `env.ts` declares: the upper-case keys of its `server`, `client` and `shared` blocks. */
function declaredVariables(source: string): string[] {
  return [...source.matchAll(/^\s+([A-Z][A-Z0-9_]+)\s*:/gm)].map((match) => match[1] ?? "");
}

describe("the environment variable reference", () => {
  it("documents every variable the services read", async () => {
    const page = await readFile(reference, "utf8");
    const missing: string[] = [];
    for (const file of ENV_FILES) {
      const variables = declaredVariables(await readFile(path.join(repository, file), "utf8"));
      assert.ok(variables.length > 0, `${file} declares no variables`);
      for (const variable of variables) {
        if (!page.includes(`\`${variable}\``)) missing.push(`${variable} (${file})`);
      }
    }
    assert.deepEqual(missing, [], "self-hosting/configuration.mdx is missing these variables");
  });
});
