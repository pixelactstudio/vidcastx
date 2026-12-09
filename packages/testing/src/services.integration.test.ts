import { readFile, stat } from "node:fs/promises";
import { HeadBucketCommand } from "@aws-sdk/client-s3";
import { Redis } from "ioredis";
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import { z } from "zod";

import { truncateAllTables } from "./database";
import { FakeAiProviders } from "./fake-ai";
import { createMediaFixture } from "./media";
import { listTestObjectKeys, putTestObject, readTestObject, testS3Client } from "./object-storage";
import { TEMPLATE_DATABASE_URL_VARIABLE } from "./postgres";

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set; the file setup did not run`);
  return value;
}

const pool = new Pool({ connectionString: requiredEnv("DATABASE_URL"), max: 2 });

afterAll(async () => {
  await pool.end();
});

describe("the file's database", () => {
  it("is a migrated clone of the template, named for tests", async () => {
    const current = await pool.query<{ name: string }>("SELECT current_database() AS name");
    const name = current.rows[0]?.name ?? "";
    const tables = await pool.query("SELECT 1 FROM pg_tables WHERE schemaname = 'public' AND tablename = 'video'");
    const vector = await pool.query("SELECT 1 FROM pg_extension WHERE extname = 'vector'");

    expect(name).toMatch(/_test$/);
    expect(requiredEnv(TEMPLATE_DATABASE_URL_VARIABLE)).not.toContain(name);
    expect(tables.rowCount).toBe(1);
    expect(vector.rowCount).toBe(1);
  });

  it("can be truncated", async () => {
    await pool.query("INSERT INTO organization (id, name, slug, created_at) VALUES ('org_1', 'Org', 'org-1', now())");

    await truncateAllTables(pool);

    const rows = await pool.query("SELECT 1 FROM organization");
    expect(rows.rowCount).toBe(0);
  });
});

describe("the file's Redis database", () => {
  it("is a logical database of its own, not database 0", async () => {
    const database = Number(requiredEnv("REDIS_DB"));
    const client = new Redis({
      host: requiredEnv("REDIS_HOST"),
      port: Number(requiredEnv("REDIS_PORT")),
      db: database,
    });
    try {
      await client.set("probe", "1");

      expect(database).toBeGreaterThan(0);
      expect(await client.dbsize()).toBe(1);
    } finally {
      await client.quit();
    }
  });
});

describe("the file's bucket", () => {
  it("exists on the MinIO server", async () => {
    const client = testS3Client();
    try {
      const head = await client.send(new HeadBucketCommand({ Bucket: requiredEnv("S3_BUCKET_NAME") }));

      expect(head.$metadata.httpStatusCode).toBe(200);
      expect(requiredEnv("S3_ENDPOINT")).toMatch(/^http:\/\//);
    } finally {
      client.destroy();
    }
  });
});

describe("bucket helpers", () => {
  it("lists, in order, what was stored under a prefix and reads it back", async () => {
    const bucket = requiredEnv("S3_BUCKET_NAME");
    await putTestObject(bucket, "helpers/b.txt", new TextEncoder().encode("second"));
    await putTestObject(bucket, "helpers/a.txt", new TextEncoder().encode("first"));
    await putTestObject(bucket, "elsewhere/c.txt", new TextEncoder().encode("third"));

    expect(await listTestObjectKeys(bucket, "helpers/")).toEqual(["helpers/a.txt", "helpers/b.txt"]);
    const stored = await readTestObject(bucket, "helpers/a.txt");
    expect(new TextDecoder().decode(stored?.body)).toBe("first");
  });

  it("reads a missing key as null", async () => {
    expect(await readTestObject(requiredEnv("S3_BUCKET_NAME"), "helpers/missing.txt")).toBeNull();
  });
});

describe("FakeAiProviders", () => {
  it("answers embeddings requests over HTTP and records them", async () => {
    const providers = new FakeAiProviders();
    await providers.start();
    try {
      const response = await fetch(`${providers.baseUrl}/v1/embeddings`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: ["hello world"] }),
      });

      expect(response.status).toBe(200);
      expect(providers.requestsTo("/v1/embeddings")).toHaveLength(1);
    } finally {
      await providers.stop();
    }
  });

  it("translates captions over both LLM APIs, scripted replies first", async () => {
    const providers = new FakeAiProviders();
    await providers.start();
    try {
      const prompt = JSON.stringify({ source_language: "en", target_language: "fr", cues: [{ id: 1, text: "Hi" }] });
      const post = async (path: string) => {
        const response = await fetch(`${providers.baseUrl}${path}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ messages: [{ role: "user", content: prompt }] }),
        });
        return z.record(z.string(), z.unknown()).parse(await response.json());
      };
      providers.translationReplies.push(() => ({ cues: [] }));

      const claude = JSON.stringify(await post("/v1/messages"));
      const openAi = JSON.stringify(await post("/v1/chat/completions"));

      expect(claude).toContain(JSON.stringify(JSON.stringify({ cues: [] })));
      expect(openAi).toContain(JSON.stringify(JSON.stringify({ cues: [{ id: 1, text: "[fr] Hi" }] })));
      expect(providers.translationRequests().map((r) => r.targetLanguage)).toEqual(["fr", "fr"]);

      providers.reset();
      expect(providers.translationReplies).toEqual([]);
      expect(providers.requests).toEqual([]);
    } finally {
      await providers.stop();
    }
  });
});

describe("createMediaFixture", () => {
  it("renders an MP4 from lavfi test sources", async () => {
    const file = await createMediaFixture({ durationSeconds: 1 });

    const header = (await readFile(file)).subarray(4, 8).toString("latin1");
    expect((await stat(file)).size).toBeGreaterThan(1000);
    expect(header).toBe("ftyp");
  }, 120_000);
});
