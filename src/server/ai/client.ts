import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type * as z from "zod/v4";

// The one place that talks to Claude (Anthropic's API), on the server only. The key is a
// server secret (ANTHROPIC_API_KEY), never sent to the browser.
//
// Claude Sonnet 5.5: half the price of Claude Opus 5.5 and strong enough for summaries and
// quizzes. Change the model here, and only here.
export const AI_MODEL = "claude-sonnet-5-5";

export function aiConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

let client: Anthropic | null = null;
function anthropic(): Anthropic {
  // One retry, two minutes each: with the PDF download that stays inside the page's 300-second limit.
  client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, maxRetries: 1, timeout: 120_000 });
  return client;
}

// Why a request didn't give an answer, in words a person can act on.
export class AiError extends Error {}

export type DocumentBlock = Anthropic.Beta.BetaRequestDocumentBlock;

// Asks Claude for an answer in a fixed shape (structured output): the answer is checked against
// the Zod schema before it is returned, so the rest of the app never handles free text.
// - effort "medium": thorough enough, and quick enough for a person waiting on the page;
// - fallbacks "default": if a safety check declines, Anthropic retries on its recommended model;
// - a refusal or a cut-off answer becomes a clear AiError, never half an answer.
export async function askClaude<T>(options: {
  schema: z.ZodType<T>;
  system: string;
  document: DocumentBlock;
  request: string;
  maxTokens: number;
}): Promise<T> {
  let response;
  try {
    response = await anthropic().beta.messages.parse({
      model: AI_MODEL,
      max_tokens: options.maxTokens,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: options.system,
      messages: [{ role: "user", content: [options.document, { type: "text", text: options.request }] }],
      output_config: { effort: "medium", format: betaZodOutputFormat(options.schema) },
    });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) {
      throw new AiError("The AI is busy right now. Try again in a minute.");
    }
    if (error instanceof Anthropic.BadRequestError) {
      console.error("Claude refused the request", error.status, error.message);
      throw new AiError("Claude couldn't read this PDF. Check that it opens and isn't password-protected.");
    }
    if (error instanceof Anthropic.APIError) {
      console.error("Claude request failed", error.status);
      throw new AiError("Claude couldn't be reached. Try again in a minute.");
    }
    throw error;
  }
  if (response.stop_reason === "refusal") {
    throw new AiError("Claude declined to work on this PDF. Ask your tutor to check the file.");
  }
  if (response.stop_reason === "max_tokens" || !response.parsed_output) {
    throw new AiError("Claude's answer was incomplete. Try again.");
  }
  return response.parsed_output;
}
