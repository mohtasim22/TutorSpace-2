import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ApiError, FinishReason, GoogleGenAI } from "@google/genai";
import * as z from "zod/v4";

// The one place that talks to an AI model, on the server only. The rest of the app calls
// `askAi` and never knows which model answered.
//
// Two providers, chosen with the AI_PROVIDER setting:
// - "claude" (the default): Anthropic's Claude Sonnet 5.5, needs ANTHROPIC_API_KEY (paid).
// - "gemini": Google's Gemini, needs GEMINI_API_KEY (has a free tier, used for testing;
//   on the free tier Google may use what is sent to improve its products, so only test PDFs).
// Either way the same rules hold around the call: access, the hourly limit, the PDF checks,
// and the answer checked against a Zod schema before it is used.
//
// Claude Sonnet 5.5: half the price of Claude Opus 5.5 and strong enough for summaries and
// quizzes. Change the model here, and only here.
export const AI_MODEL = "claude-sonnet-5-5";
// Google's fast models, which the free tier covers, best first. The free service is often busy
// ("high demand"), so when one can't answer the next is tried. GEMINI_MODEL may name another
// one to try before these.
export const GEMINI_MODELS = ["gemini-flash-latest", "gemini-flash-lite-latest", "gemini-3-flash-preview"];

export type AiProvider = "claude" | "gemini";

export function aiProvider(): AiProvider {
  return process.env.AI_PROVIDER?.trim().toLowerCase() === "gemini" ? "gemini" : "claude";
}

// The setting the chosen provider needs: shown to an admin when it is missing.
export function aiKeyName(): string {
  return aiProvider() === "gemini" ? "GEMINI_API_KEY" : "ANTHROPIC_API_KEY";
}

export function aiConfigured(): boolean {
  return !!process.env[aiKeyName()];
}

// Why a request didn't give an answer, in words a person can act on.
export class AiError extends Error {}

const BUSY = "The AI is busy right now. Try again in a minute.";
const UNREADABLE = "The AI couldn't read this PDF. Check that it opens and isn't password-protected.";
const UNREACHABLE = "The AI couldn't be reached. Try again in a minute.";
const DECLINED = "The AI declined to work on this PDF. Ask your tutor to check the file.";
const INCOMPLETE = "The AI's answer was incomplete. Try again.";
// The key was refused: an admin has to fix the setting; trying again won't help.
const KEY_REFUSED = "The AI study tools aren't set up correctly on this server. Tell an admin.";

// A PDF that passed our checks (see pdf.ts), as base64 text.
export type PdfFile = { base64: string; title: string };

type Ask<T> = {
  schema: z.ZodType<T>;
  system: string;
  pdf: PdfFile;
  request: string;
  maxTokens: number;
};

// Asks the chosen model for an answer in a fixed shape: the answer is checked against the Zod
// schema before it is returned, so the rest of the app never handles free text. A refusal or a
// cut-off answer becomes a clear AiError, never half an answer.
export function askAi<T>(options: Ask<T>): Promise<T> {
  return aiProvider() === "gemini" ? askGemini(options) : askClaude(options);
}

// ---- Claude (Anthropic) ----

let anthropicClient: Anthropic | null = null;
function anthropic(): Anthropic {
  // One retry, two minutes each: with the PDF download that stays inside the page's 300-second limit.
  anthropicClient ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 120_000 });
  return anthropicClient;
}

// - the PDF goes in as a "document"; cache_control lets Anthropic keep it for a few minutes,
//   so a second quiz from the same PDF costs less;
// - effort "medium": thorough enough, and quick enough for a person waiting on the page;
// - fallbacks "default": if a safety check declines, Anthropic retries on its recommended model.
export async function askClaude<T>(options: Ask<T>): Promise<T> {
  let response;
  try {
    response = await anthropic().beta.messages.parse({
      model: AI_MODEL,
      max_tokens: options.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: options.system,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "document",
              source: { type: "base64", media_type: "application/pdf", data: options.pdf.base64 },
              title: options.pdf.title.slice(0, 200),
              cache_control: { type: "ephemeral" },
            },
            { type: "text", text: options.request },
          ],
        },
      ],
      output_config: { effort: "medium", format: betaZodOutputFormat(options.schema) },
    });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) throw new AiError(BUSY);
    if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
      console.error("Claude refused the API key", error.status);
      throw new AiError(KEY_REFUSED);
    }
    if (error instanceof Anthropic.BadRequestError) {
      console.error("Claude refused the request", error.status, error.message);
      throw new AiError(UNREADABLE);
    }
    if (error instanceof Anthropic.APIError) {
      console.error("Claude request failed", error.status);
      throw new AiError(UNREACHABLE);
    }
    throw error;
  }
  if (response.stop_reason === "refusal") throw new AiError(DECLINED);
  if (response.stop_reason === "max_tokens" || !response.parsed_output) throw new AiError(INCOMPLETE);
  return response.parsed_output;
}

// ---- Gemini (Google) ----

let googleClient: GoogleGenAI | null = null;
function google(): GoogleGenAI {
  // - v1beta: the names above don't exist on the library's own default, v1 (404, seen on the
  //   real API);
  // - one try of a minute per model: three models stay inside the page's 300-second limit.
  googleClient ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { apiVersion: "v1beta", timeout: 60_000, retryOptions: { attempts: 1 } },
  });
  return googleClient;
}

function geminiModels(): string[] {
  const chosen = process.env.GEMINI_MODEL?.trim();
  return chosen ? [...new Set([chosen, ...GEMINI_MODELS])] : GEMINI_MODELS;
}

// What a failed request means: "busy" and "failed" are about that model at that moment (too
// many requests, high demand, no answer in time, a name Google has retired), so another model
// may still answer. A refused key or a bad PDF would fail the same way everywhere: it is
// thrown at once. A bug of ours is never dressed up as an AI problem.
function geminiFailure(error: unknown, model: string): "busy" | "failed" {
  if (error instanceof ApiError) {
    // Google answers a wrong key with 400 (reason API_KEY_INVALID), not 401.
    if (error.status === 401 || error.status === 403 || error.message.includes("API_KEY_INVALID")) {
      console.error("Gemini refused the API key", error.status);
      throw new AiError(KEY_REFUSED);
    }
    if (error.status === 400) {
      console.error("Gemini refused the request", error.status, error.message);
      throw new AiError(UNREADABLE);
    }
    console.error("Gemini request failed", model, error.status);
    return error.status === 429 || error.status === 503 ? "busy" : "failed";
  }
  // No answer in time, or no connection at all.
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError" || error.message === "fetch failed")) {
    console.error("Gemini request failed", model, error.name);
    return "failed";
  }
  throw error;
}

// Why Gemini may stop that means "it won't answer this", not "try again".
const GEMINI_DECLINED = new Set<string>([
  FinishReason.SAFETY,
  FinishReason.RECITATION,
  FinishReason.BLOCKLIST,
  FinishReason.PROHIBITED_CONTENT,
  FinishReason.SPII,
]);

// The Zod schema written out as JSON Schema, which Gemini follows when it writes its answer.
// (The "$schema" line only names the JSON Schema version; Gemini doesn't need it.)
export function jsonSchemaFor(schema: z.ZodType): Record<string, unknown> {
  const { $schema, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  void $schema;
  return rest;
}

// - the PDF goes in as inline data, then the request;
// - the models are asked one after another, until one answers;
// - Gemini is asked for JSON in the schema's shape, and the answer is still checked with Zod
//   here: a model's promise to follow a schema is not trusted on its own.
export async function askGemini<T>(options: Ask<T>): Promise<T> {
  let response;
  let busy = false;
  for (const model of geminiModels()) {
    try {
      response = await google().models.generateContent({
        model,
        contents: [
          {
            role: "user",
            parts: [{ inlineData: { mimeType: "application/pdf", data: options.pdf.base64 } }, { text: options.request }],
          },
        ],
        config: {
          systemInstruction: options.system,
          maxOutputTokens: options.maxTokens,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchemaFor(options.schema),
        },
      });
      break;
    } catch (error) {
      if (geminiFailure(error, model) === "busy") busy = true;
    }
  }
  if (!response) throw new AiError(busy ? BUSY : UNREACHABLE);

  const finish = response.candidates?.[0]?.finishReason;
  if (response.promptFeedback?.blockReason || (finish && GEMINI_DECLINED.has(finish))) throw new AiError(DECLINED);
  if (finish === FinishReason.MAX_TOKENS) throw new AiError(INCOMPLETE);

  const text = response.text;
  if (!text) throw new AiError(INCOMPLETE);
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiError(INCOMPLETE);
  }
  const parsed = options.schema.safeParse(json);
  if (!parsed.success) throw new AiError(INCOMPLETE);
  return parsed.data;
}
