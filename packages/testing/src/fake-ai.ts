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

/** The LLM entry, shaped like the API's `LlmConfig`. */
export interface FakeLlmConfig extends FakeProviderConfig {
  provider: "anthropic" | "openai-compatible";
}

export interface FakeAiConfig {
  stt: FakeProviderConfig | null;
  llm: FakeLlmConfig | null;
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

/** One cue of a caption translation request. */
export interface FakeTranslationCue {
  id: number;
  text: string;
}

/** What the API asked to translate in one request (one batch). */
export interface FakeTranslationRequest {
  sourceLanguage: string;
  targetLanguage: string;
  cues: FakeTranslationCue[];
}

/** The fake's default translation: every cue's text prefixed with the target language, `[es] Hello`. */
export function fakeTranslation(request: FakeTranslationRequest): { cues: FakeTranslationCue[] } {
  return { cues: request.cues.map((cue) => ({ id: cue.id, text: `[${request.targetLanguage}] ${cue.text}` })) };
}

const TranslationPrompt = z.object({
  source_language: z.string(),
  target_language: z.string(),
  cues: z.array(z.object({ id: z.number(), text: z.string() })),
});

const ChatBody = z.object({
  messages: z.array(z.object({ role: z.string(), content: z.string() })),
});

/** The translation a recorded LLM request asks for, or null when it asks for something else (insights). */
export function translationRequestOf(request: RecordedRequest): FakeTranslationRequest | null {
  const body = ChatBody.safeParse(request.body);
  const prompt = body.success ? body.data.messages.findLast((m) => m.role === "user")?.content : undefined;
  if (prompt === undefined) return null;
  let json: unknown;
  try {
    json = JSON.parse(prompt);
  } catch (error) {
    if (error instanceof SyntaxError) return null;
    throw error;
  }
  const parsed = TranslationPrompt.safeParse(json);
  if (!parsed.success) return null;
  return {
    sourceLanguage: parsed.data.source_language,
    targetLanguage: parsed.data.target_language,
    cues: parsed.data.cues,
  };
}

const SystemMessages = z.object({
  system: z.string().optional(),
  messages: z.array(z.object({ role: z.string(), content: z.string() })).optional(),
});

/** The structured call a recorded LLM request makes (tags or an extraction), or null for anything else. */
export function structuredKindOf(request: RecordedRequest): "tags" | "extraction" | null {
  const body = SystemMessages.safeParse(request.body);
  if (!body.success) return null;
  const system = body.data.system ?? body.data.messages?.find((m) => m.role === "system")?.content ?? "";
  if (system.startsWith("You choose tags for a video")) return "tags";
  if (system.startsWith("You extract structured data")) return "extraction";
  return null;
}

/** A scripted answer for one provider route; `null` answers with the default. */
type Override = ((request: RecordedRequest) => Response | null) | null;

type OverrideRoute = "transcriptions" | "embeddings" | "messages" | "chatCompletions";

function noOverrides(): Record<OverrideRoute, Override> {
  return { transcriptions: null, embeddings: null, messages: null, chatCompletions: null };
}

/**
 * One local server that speaks the provider APIs the pipeline uses:
 * OpenAI-compatible `/v1/audio/transcriptions`, `/v1/embeddings` and
 * `/v1/chat/completions`, and Anthropic `/v1/messages`. Tests script the
 * transcript and insights reply and inspect `requests`.
 */
export class FakeAiProviders {
  requests: RecordedRequest[] = [];
  segments: FakeSegment[] = [];
  language = "english";
  insightsReply: Record<string, unknown> = {};
  /**
   * Raw message contents `/v1/chat/completions` answers with, one per call;
   * once they run out it answers with `insightsReply` as JSON.
   */
  chatReplies: string[] = [];
  /**
   * Scripted translation replies, one per translation request (Claude or
   * OpenAI-compatible), serialized as JSON; once they run out each request
   * gets `fakeTranslation`.
   */
  translationReplies: ((request: FakeTranslationRequest) => unknown)[] = [];
  /** What a tags request (`generate_tags`) gets, serialized as JSON. */
  tagsReply: unknown = { tags: ["fake tag"] };
  /** What an extraction request (`extract`) gets, serialized as JSON. */
  extractionReply: unknown = { answer: "fake answer" };
  overrides: Record<OverrideRoute, Override> = noOverrides();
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
    this.chatReplies = [];
    this.translationReplies = [];
    this.tagsReply = { tags: ["fake tag"] };
    this.extractionReply = { answer: "fake answer" };
    this.overrides = noOverrides();
  }

  get baseUrl(): string {
    if (!this.server) throw new Error("FakeAiProviders not started");
    return this.server.url;
  }

  /** Config pointing every provider at this server. `llm` picks the LLM API (default Anthropic). */
  config(parts: { stt?: boolean; llm?: boolean | FakeLlmConfig["provider"]; embeddings?: boolean } = {}): FakeAiConfig {
    const { stt = true, llm = true, embeddings = true } = parts;
    return {
      stt: stt ? { baseUrl: `${this.baseUrl}/v1`, apiKey: "sk-stt", model: "whisper-1" } : null,
      llm: this.llmConfig(llm),
      embeddings: embeddings
        ? { baseUrl: `${this.baseUrl}/v1`, apiKey: "sk-emb", model: "text-embedding-3-small" }
        : null,
    };
  }

  private llmConfig(llm: boolean | FakeLlmConfig["provider"]): FakeLlmConfig | null {
    if (llm === false) return null;
    if (llm === "openai-compatible") {
      return { provider: "openai-compatible", baseUrl: `${this.baseUrl}/v1`, apiKey: "sk-llm", model: "llama3.1" };
    }
    return { provider: "anthropic", baseUrl: this.baseUrl, apiKey: "sk-ant", model: "claude-sonnet-5-5" };
  }

  requestsTo(path: string): RecordedRequest[] {
    return this.requests.filter((r) => r.path === path);
  }

  /** Every caption translation the API asked for, in order. */
  translationRequests(): FakeTranslationRequest[] {
    return this.requests.flatMap((r) => {
      const translation = translationRequestOf(r);
      return translation ? [translation] : [];
    });
  }

  /** Every structured request of one kind (tags or extraction), in order. */
  structuredRequests(kind: "tags" | "extraction"): RecordedRequest[] {
    return this.requests.filter((r) => structuredKindOf(r) === kind);
  }

  /** The JSON reply to a tags or extraction request, or null when it is neither. */
  private structuredReply(recorded: RecordedRequest): string | null {
    const kind = structuredKindOf(recorded);
    if (kind === "tags") return JSON.stringify(this.tagsReply);
    if (kind === "extraction") return JSON.stringify(this.extractionReply);
    return null;
  }

  /** The JSON reply to a translation request: the next scripted one, else `fakeTranslation`. */
  private translationReply(request: FakeTranslationRequest): string {
    const script = this.translationReplies.shift();
    return JSON.stringify(script ? script(request) : fakeTranslation(request));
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
        return this.overrides.messages?.(recorded) ?? this.message(recorded);
      }
      case "/v1/chat/completions": {
        return this.overrides.chatCompletions?.(recorded) ?? this.chatCompletion(recorded);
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

  private message(recorded: RecordedRequest): Response {
    const translation = translationRequestOf(recorded);
    const text = translation
      ? this.translationReply(translation)
      : (this.structuredReply(recorded) ?? JSON.stringify(this.insightsReply));
    return Response.json({
      id: "msg_fake",
      type: "message",
      role: "assistant",
      model: "claude-sonnet-5-5",
      content: [
        { type: "thinking", thinking: "", signature: "sig" },
        { type: "text", text },
      ],
      stop_reason: "end_turn",
      stop_details: null,
      usage: { input_tokens: 1200, output_tokens: 300 },
    });
  }

  private chatCompletion(recorded: RecordedRequest): Response {
    const translation = translationRequestOf(recorded);
    const content = translation
      ? this.translationReply(translation)
      : (this.structuredReply(recorded) ?? this.chatReplies.shift() ?? JSON.stringify(this.insightsReply));
    return Response.json({
      id: "chatcmpl-fake",
      object: "chat.completion",
      model: "llama3.1",
      choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
      usage: { prompt_tokens: 1000, completion_tokens: 200, total_tokens: 1200 },
    });
  }
}
