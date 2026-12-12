import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Claude itself is replaced by a stand-in: these tests check what we send and how each kind of
// answer (or failure) is turned into something a person can act on.
const sdk = vi.hoisted(() => ({ parse: vi.fn(), options: [] as unknown[] }));
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic {
    static APIError = actual.default.APIError;
    static RateLimitError = actual.default.RateLimitError;
    static BadRequestError = actual.default.BadRequestError;
    beta = { messages: { parse: sdk.parse } };
    constructor(options: unknown) {
      sdk.options.push(options);
    }
  }
  return { default: FakeAnthropic };
});

import Anthropic from "@anthropic-ai/sdk";
import { AI_MODEL, AiError, aiConfigured, askClaude } from "@/server/ai/client";

const schema = z.object({ answer: z.string() });
const document = {
  type: "document" as const,
  source: { type: "base64" as const, media_type: "application/pdf" as const, data: "JVBERi0=" },
  title: "Chapter 3",
};
const ask = () => askClaude({ schema, system: "Be brief.", document, request: "Summarise.", maxTokens: 1000 });
const headers = new Headers();

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  sdk.parse.mockReset();
  sdk.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: { answer: "ok" } });
});
afterEach(() => vi.unstubAllEnvs());

describe("aiConfigured", () => {
  it("is true only when the server has an API key", () => {
    expect(aiConfigured()).toBe(true);
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(aiConfigured()).toBe(false);
  });
});

describe("askClaude", () => {
  it("sends the PDF first, then the request, with structured output, medium effort and the refusal fallback", async () => {
    await expect(ask()).resolves.toEqual({ answer: "ok" });
    const request = sdk.parse.mock.calls[0][0];
    expect(request).toMatchObject({
      model: AI_MODEL,
      max_tokens: 1000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: "Be brief.",
      messages: [{ role: "user", content: [document, { type: "text", text: "Summarise." }] }],
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    // Sonnet 5.5 refuses "thinking: disabled"; it is left out.
    expect(request).not.toHaveProperty("thinking");
    expect(AI_MODEL).toBe("claude-sonnet-5-5");
  });

  it("a refusal becomes a clear message, never half an answer", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "refusal", parsed_output: null });
    await expect(ask()).rejects.toThrow(new AiError("Claude declined to work on this PDF. Ask your tutor to check the file."));
  });

  it("an answer cut off by the token limit, or with nothing parsed, is refused", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "max_tokens", parsed_output: { answer: "o" } });
    await expect(ask()).rejects.toThrow("Claude's answer was incomplete. Try again.");
    sdk.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: null });
    await expect(ask()).rejects.toThrow("Claude's answer was incomplete. Try again.");
  });

  it("turns the API's errors into messages a person can act on", async () => {
    sdk.parse.mockRejectedValueOnce(new Anthropic.RateLimitError(429, undefined, "slow down", headers));
    await expect(ask()).rejects.toThrow("The AI is busy right now. Try again in a minute.");

    vi.spyOn(console, "error").mockImplementation(() => {});
    sdk.parse.mockRejectedValueOnce(new Anthropic.BadRequestError(400, undefined, "bad pdf", headers));
    await expect(ask()).rejects.toThrow("Claude couldn't read this PDF. Check that it opens and isn't password-protected.");

    sdk.parse.mockRejectedValueOnce(new Anthropic.APIError(529, undefined, "overloaded", headers));
    await expect(ask()).rejects.toThrow("Claude couldn't be reached. Try again in a minute.");
  });

  it("a bug of ours is not hidden behind a friendly message", async () => {
    sdk.parse.mockRejectedValueOnce(new TypeError("oops"));
    await expect(ask()).rejects.toThrow(TypeError);
  });

  it("the client has one retry and a two-minute timeout, inside the page's 300-second limit", async () => {
    await ask();
    expect(sdk.options.at(-1)).toMatchObject({ apiKey: "test-key", maxRetries: 1, timeout: 120_000 });
  });
});
