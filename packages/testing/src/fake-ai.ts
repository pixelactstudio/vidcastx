import { z } from "zod";

import type { FetchServer } from "./http-server";
import { startFetchServer } from "./http-server";

export const EMBEDDING_DIMENSIONS = 1536;

/**
 * Deterministic bag-of-words embedding: each word sets one dimension, then
 * the vector is normalized. Texts sharing words have a high cosine
 * similarity, so semantic search is predictable in tests.
 */
export function fakeEmbedding(text: string): number[] {
  const vector = Array.from({ length: EMBEDDING_DIMENSIONS }, () => 0);
  for (const word of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    let hash = 0;
    for (const char of word) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % EMBEDDING_DIMENSIONS;
    vector[hash] = (vector[hash] ?? 0) + 1;
  }
  const norm = Math.hypot(...vector) || 1;
  return vector.map((v) => v / norm);
}

/** A provider endpoint, shaped like the API's `AiConfig` entries (`apps/api/src/ai/config.ts`). */
export interface FakeProviderConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
}

export interface FakeAiConfig {
  stt: FakeProviderConfig | null;
  llm: FakeProviderConfig | null;
  embeddings: FakeProviderConfig | null;
}

export interface RecordedRequest {
  path: string;
  headers: Headers;
  /** Parsed JSON body, or the multipart form fields (file → its name and size). */
  body: Record<string, unknown>;
}

export interface FakeSegment {
  start: number;
  end: number;
  text: string;
}

/** A scripted answer for one provider route; `null` answers with the default. */
type Override = ((request: RecordedRequest) => Response | null) | null;

/**
 * One local server that speaks the three provider APIs the pipeline uses:
 * OpenAI-compatible `/v1/audio/transcriptions` and `/v1/embeddings`, and
 * Anthropic `/v1/messages`. Tests script the transcript and insights reply
 * and inspect `requests`.
 */
export class FakeAiProviders {
  requests: RecordedRequest[] = [];
  segments: FakeSegment[] = [];
  language = "english";
  insightsReply: Record<string, unknown> = {};
  overrides: Record<"transcriptions" | "embeddings" | "messages", Override> = {
    transcriptions: null,
    embeddings: null,
    messages: null,
  };
  private server: FetchServer | null = null;

  async start(): Promise<void> {
    this.server = await startFetchServer(async (request) => this.handle(request));
  }

  async stop(): Promise<void> {
    await this.server?.close();
    this.server = null;
  }

  reset(): void {
    this.requests = [];
    this.segments = [];
    this.language = "english";
    this.insightsReply = {};
    this.overrides = { transcriptions: null, embeddings: null, messages: null };
  }

  get baseUrl(): string {
    if (!this.server) throw new Error("FakeAiProviders not started");
    return this.server.url;
  }

  /** Config pointing every provider at this server. */
  config(parts: { stt?: boolean; llm?: boolean; embeddings?: boolean } = {}): FakeAiConfig {
    const { stt = true, llm = true, embeddings = true } = parts;
    return {
      stt: stt ? { baseUrl: `${this.baseUrl}/v1`, apiKey: "sk-stt", model: "whisper-1" } : null,
      llm: llm ? { baseUrl: this.baseUrl, apiKey: "sk-ant", model: "claude-sonnet-5-5" } : null,
      embeddings: embeddings
        ? { baseUrl: `${this.baseUrl}/v1`, apiKey: "sk-emb", model: "text-embedding-3-small" }
        : null,
    };
  }

  requestsTo(path: string): RecordedRequest[] {
    return this.requests.filter((r) => r.path === path);
  }

  private async record(request: Request): Promise<RecordedRequest> {
    const path = new URL(request.url).pathname;
    let body: Record<string, unknown> = {};
    if (request.headers.get("content-type")?.includes("multipart/form-data")) {
      // oxlint-disable-next-line typescript/no-deprecated -- test server: the fake reads the multipart upload the provider client sends
      const form = await request.formData();
      for (const [key, value] of form.entries()) {
        body[key] = typeof value === "string" ? value : { name: value.name, size: value.size };
      }
    } else {
      body = z.record(z.string(), z.unknown()).parse(await request.json());
    }
    const recorded = { path, headers: request.headers, body };
    this.requests.push(recorded);
    return recorded;
  }

  private async handle(request: Request): Promise<Response> {
    const recorded = await this.record(request);
    switch (recorded.path) {
      case "/v1/audio/transcriptions": {
        return this.overrides.transcriptions?.(recorded) ?? this.transcription();
      }
      case "/v1/embeddings": {
        return this.overrides.embeddings?.(recorded) ?? this.embeddings(recorded);
      }
      case "/v1/messages": {
        return this.overrides.messages?.(recorded) ?? this.message();
      }
      default: {
        return new Response("not found", { status: 404 });
      }
    }
  }

  private transcription(): Response {
    return Response.json({
      task: "transcribe",
      language: this.language,
      duration: this.segments.at(-1)?.end ?? 0,
      text: this.segments.map((s) => s.text.trim()).join(" "),
      segments: this.segments.map((s, id) => ({ id, ...s })),
    });
  }

  private embeddings(recorded: RecordedRequest): Response {
    const input = recorded.body.input;
    const texts = Array.isArray(input) ? input.map(String) : [String(input)];
    return Response.json({
      object: "list",
      model: "text-embedding-3-small",
      data: texts.map((text, index) => ({ object: "embedding", index, embedding: fakeEmbedding(text) })),
      usage: { prompt_tokens: texts.length * 10, total_tokens: texts.length * 10 },
    });
  }

  private message(): Response {
    return Response.json({
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-5-5",
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "text", text: JSON.stringify(this.insightsReply) },
      ],
      stop_reason: "end_turn",
      stop_details: null,
      usage: { input_tokens: 1200, output_tokens: 300 },
    });
  }
}
