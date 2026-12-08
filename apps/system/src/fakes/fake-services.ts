/**
 * Test doubles the system stack talks to, in one container on its network
 * (`compose/system.yml` runs this folder with plain Node, so it imports
 * nothing but Node built-ins and its neighbour):
 *
 * - a webhook receiver: `POST /hook` records each delivery with its
 *   `VidcastX-Signature` header; `GET /received` lists them.
 * - fake AI providers: OpenAI-compatible `/v1/audio/transcriptions` and
 *   `/v1/embeddings`, Anthropic `/v1/messages`. The transcript and the
 *   chapters are fixed (`ai-script.ts`), so tests
 *   know what the AI run of any clip produces.
 */
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";

import { FAKE_CHAPTERS, FAKE_TRANSCRIPT } from "./ai-script.ts";

const PORT = 8080;
const EMBEDDING_DIMENSIONS = 1536;

interface Delivery {
  body: string;
  signature: string | null;
}

const received: Delivery[] = [];

async function readBody(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(response: ServerResponse, value: unknown, status = 200): void {
  response.writeHead(status, { "content-type": "application/json" });
  response.end(JSON.stringify(value));
}

/** Deterministic bag-of-words vector: texts sharing words point the same way. */
function embed(text: string): number[] {
  const vector = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    let hash = 0;
    for (const char of word) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % EMBEDDING_DIMENSIONS;
    vector[hash] = (vector[hash] ?? 0) + 1;
  }
  const norm = Math.hypot(...vector) || 1;
  return vector.map((value) => value / norm);
}

function embeddingInputs(body: string): string[] {
  const parsed: unknown = JSON.parse(body);
  if (typeof parsed !== "object" || parsed === null || !("input" in parsed)) return [];
  const { input } = parsed;
  if (Array.isArray(input)) return input.map(String);
  return [String(input)];
}

function transcription(): unknown {
  return {
    task: "transcribe",
    language: "english",
    duration: FAKE_TRANSCRIPT.at(-1)?.end ?? 0,
    text: FAKE_TRANSCRIPT.map((segment) => segment.text).join(" "),
    segments: FAKE_TRANSCRIPT.map((segment, id) => ({ id, ...segment })),
  };
}

function insightsMessage(): unknown {
  const insights = {
    short_summary: "A short test clip about orange penguins.",
    summary: "The clip welcomes the viewer, looks at orange penguins on the ice and says goodbye.",
    key_points: ["Orange penguins live on the ice"],
    topics: ["penguins"],
    chapters: FAKE_CHAPTERS,
  };
  return {
    id: "msg_fake",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5-5",
    content: [{ type: "text", text: JSON.stringify(insights) }],
    stop_reason: "end_turn",
    stop_details: null,
    usage: { input_tokens: 100, output_tokens: 50 },
  };
}

async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const path = new URL(request.url ?? "/", "http://fakes").pathname;
  const body = await readBody(request);
  const route = `${request.method ?? "GET"} ${path}`;
  switch (route) {
    case "GET /health": {
      sendJson(response, { ok: true });
      return;
    }
    case "POST /hook": {
      const signature = request.headers["vidcastx-signature"];
      received.push({ body, signature: typeof signature === "string" ? signature : null });
      sendJson(response, { ok: true });
      return;
    }
    case "GET /received": {
      sendJson(response, received);
      return;
    }
    case "POST /v1/audio/transcriptions": {
      sendJson(response, transcription());
      return;
    }
    case "POST /v1/embeddings": {
      const inputs = embeddingInputs(body);
      sendJson(response, {
        object: "list",
        model: "text-embedding-3-small",
        data: inputs.map((text, index) => ({ object: "embedding", index, embedding: embed(text) })),
        usage: { prompt_tokens: inputs.length, total_tokens: inputs.length },
      });
      return;
    }
    case "POST /v1/messages": {
      sendJson(response, insightsMessage());
      return;
    }
    default: {
      sendJson(response, { error: `no fake for ${route}` }, 404);
    }
  }
}

createServer((request, response) => {
  handle(request, response).catch((error: unknown) => {
    console.error("[fakes] request failed", error);
    sendJson(response, { error: "fake failed" }, 500);
  });
}).listen(PORT, () => {
  console.warn(`[fakes] listening on ${String(PORT)}`);
});
