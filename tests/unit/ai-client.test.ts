import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Both AI services are replaced by stand-ins: these tests check what we send and how each kind
// of answer (or failure) is turned into something a person can act on.
const sdk = vi.hoisted(() => ({ parse: vi.fn(), generate: vi.fn(), options: [] as unknown[], googleOptions: [] as unknown[] }));
vi.mock("@anthropic-ai/sdk", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@anthropic-ai/sdk")>();
  class FakeAnthropic {
    static APIError = actual.default.APIError;
    static RateLimitError = actual.default.RateLimitError;
    static BadRequestError = actual.default.BadRequestError;
    static AuthenticationError = actual.default.AuthenticationError;
    static PermissionDeniedError = actual.default.PermissionDeniedError;
    beta = { messages: { parse: sdk.parse } };
    constructor(options: unknown) {
      sdk.options.push(options);
    }
  }
  return { default: FakeAnthropic };
});
vi.mock("@google/genai", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@google/genai")>();
  class FakeGoogleGenAI {
    models = { generateContent: sdk.generate };
    constructor(options: unknown) {
      sdk.googleOptions.push(options);
    }
  }
  return { ...actual, GoogleGenAI: FakeGoogleGenAI };
});

import Anthropic from "@anthropic-ai/sdk";
import { ApiError } from "@google/genai";
import { AI_MODEL, AiError, aiConfigured, aiKeyName, aiProvider, askAi, GEMINI_MODELS, jsonSchemaFor } from "@/server/ai/client";

const schema = z.object({ answer: z.string() });
const pdf = { base64: "JVBERi0=", title: "Chapter 3" };
const ask = () => askAi({ schema, system: "Be brief.", pdf, request: "Summarise.", maxTokens: 1000 });
const headers = new Headers();
const geminiAnswer = (text: string | undefined, finishReason = "STOP") => ({
  candidates: [{ finishReason }],
  text,
});

beforeEach(() => {
  vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
  vi.stubEnv("AI_PROVIDER", "");
  vi.stubEnv("GEMINI_API_KEY", "");
  vi.stubEnv("GEMINI_MODEL", "");
  sdk.parse.mockReset();
  sdk.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: { answer: "ok" } });
  sdk.generate.mockReset();
  sdk.generate.mockResolvedValue(geminiAnswer('{"answer":"ok"}'));
});
afterEach(() => vi.unstubAllEnvs());

describe("which AI is used", () => {
  it("Claude by default; Gemini only when AI_PROVIDER says so", () => {
    expect(aiProvider()).toBe("claude");
    vi.stubEnv("AI_PROVIDER", " Gemini ");
    expect(aiProvider()).toBe("gemini");
    vi.stubEnv("AI_PROVIDER", "something-else");
    expect(aiProvider()).toBe("claude");
  });

  it("is set up only when the chosen provider has its key", () => {
    expect(aiConfigured()).toBe(true);
    expect(aiKeyName()).toBe("ANTHROPIC_API_KEY");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    expect(aiConfigured()).toBe(false);

    // Gemini chosen: the Anthropic key doesn't count, only Google's.
    vi.stubEnv("ANTHROPIC_API_KEY", "test-key");
    vi.stubEnv("AI_PROVIDER", "gemini");
    expect(aiKeyName()).toBe("GEMINI_API_KEY");
    expect(aiConfigured()).toBe(false);
    vi.stubEnv("GEMINI_API_KEY", "google-key");
    expect(aiConfigured()).toBe(true);
  });
});

describe("askAi with Claude", () => {
  it("sends the PDF first, then the request, with structured output, medium effort and the refusal fallback", async () => {
    await expect(ask()).resolves.toEqual({ answer: "ok" });
    expect(sdk.generate).not.toHaveBeenCalled();
    const request = sdk.parse.mock.calls[0][0];
    expect(request).toMatchObject({
      model: AI_MODEL,
      max_tokens: 1000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: "Be brief.",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "document",
              source: { type: "base64", media_type: "application/pdf", data: "JVBERi0=" },
              title: "Chapter 3",
              // Anthropic keeps the PDF for a few minutes, so a second quiz costs less.
              cache_control: { type: "ephemeral" },
            },
            { type: "text", text: "Summarise." },
          ],
        },
      ],
      output_config: { effort: "medium", format: { type: "json_schema" } },
    });
    // Sonnet 5.5 refuses "thinking: disabled"; it is left out.
    expect(request).not.toHaveProperty("thinking");
    expect(AI_MODEL).toBe("claude-sonnet-5-5");
  });

  it("a refusal becomes a clear message, never half an answer", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "refusal", parsed_output: null });
    await expect(ask()).rejects.toThrow(new AiError("The AI declined to work on this PDF. Ask your tutor to check the file."));
  });

  it("an answer cut off by the token limit, or with nothing parsed, is refused", async () => {
    sdk.parse.mockResolvedValue({ stop_reason: "max_tokens", parsed_output: { answer: "o" } });
    await expect(ask()).rejects.toThrow("The AI's answer was incomplete. Try again.");
    sdk.parse.mockResolvedValue({ stop_reason: "end_turn", parsed_output: null });
    await expect(ask()).rejects.toThrow("The AI's answer was incomplete. Try again.");
  });

  it("turns the API's errors into messages a person can act on", async () => {
    sdk.parse.mockRejectedValueOnce(new Anthropic.RateLimitError(429, undefined, "slow down", headers));
    await expect(ask()).rejects.toThrow("The AI is busy right now. Try again in a minute.");

    vi.spyOn(console, "error").mockImplementation(() => {});
    sdk.parse.mockRejectedValueOnce(new Anthropic.BadRequestError(400, undefined, "bad pdf", headers));
    await expect(ask()).rejects.toThrow("The AI couldn't read this PDF. Check that it opens and isn't password-protected.");

    sdk.parse.mockRejectedValueOnce(new Anthropic.APIError(529, undefined, "overloaded", headers));
    await expect(ask()).rejects.toThrow("The AI couldn't be reached. Try again in a minute.");

    sdk.parse.mockRejectedValueOnce(new Anthropic.AuthenticationError(401, undefined, "invalid x-api-key", headers));
    await expect(ask()).rejects.toThrow("The AI study tools aren't set up correctly on this server. Tell an admin.");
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

describe("askAi with Gemini", () => {
  beforeEach(() => {
    vi.stubEnv("AI_PROVIDER", "gemini");
    vi.stubEnv("GEMINI_API_KEY", "google-key");
  });

  it("sends the PDF inline, then the request, and asks for JSON in the schema's shape", async () => {
    await expect(ask()).resolves.toEqual({ answer: "ok" });
    expect(sdk.parse).not.toHaveBeenCalled();
    const request = sdk.generate.mock.calls[0][0];
    expect(request).toEqual({
      model: GEMINI_MODELS[0],
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: "application/pdf", data: "JVBERi0=" } }, { text: "Summarise." }],
        },
      ],
      config: {
        systemInstruction: "Be brief.",
        maxOutputTokens: 1000,
        responseMimeType: "application/json",
        responseJsonSchema: {
          type: "object",
          properties: { answer: { type: "string" } },
          required: ["answer"],
          additionalProperties: false,
        },
      },
    });
  });

  const asked = () => sdk.generate.mock.calls.map((call) => call[0].model);
  const fails = (status: number) => new ApiError({ message: "no", status });

  it("GEMINI_MODEL may name a model to try first; the others still follow, each once", async () => {
    vi.stubEnv("GEMINI_MODEL", "gemini-3.8-flash");
    await ask();
    expect(asked()).toEqual(["gemini-3.8-flash"]);

    vi.spyOn(console, "error").mockImplementation(() => {});
    sdk.generate.mockReset();
    sdk.generate.mockRejectedValue(fails(503));
    vi.stubEnv("GEMINI_MODEL", GEMINI_MODELS[1]);
    await expect(ask()).rejects.toThrow(AiError);
    expect(asked()).toEqual([GEMINI_MODELS[1], GEMINI_MODELS[0], GEMINI_MODELS[2]]);
  });

  it("when a model is busy, too slow or gone, the next one is asked the same thing", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const timeout = Object.assign(new Error("timed out"), { name: "AbortError" });
    for (const problem of [fails(503), fails(429), fails(404), fails(504), timeout]) {
      sdk.generate.mockClear();
      sdk.generate.mockRejectedValueOnce(problem);
      await expect(ask()).resolves.toEqual({ answer: "ok" });
      expect(asked()).toEqual(GEMINI_MODELS.slice(0, 2));
      const [first, second] = sdk.generate.mock.calls.map((call) => call[0]);
      expect(second).toEqual({ ...first, model: GEMINI_MODELS[1] });
    }
  });

  it("a refused key, a bad PDF or a refusal to answer is not tried on the other models", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const status of [400, 401, 403]) {
      sdk.generate.mockClear();
      sdk.generate.mockRejectedValueOnce(fails(status));
      await expect(ask()).rejects.toThrow(AiError);
      expect(asked()).toHaveLength(1);
    }
    sdk.generate.mockClear();
    sdk.generate.mockResolvedValueOnce(geminiAnswer('{"answer":"ok"}', "SAFETY"));
    await expect(ask()).rejects.toThrow("The AI declined to work on this PDF.");
    expect(asked()).toHaveLength(1);
  });

  it("the answer is still checked with Zod: a wrong shape or broken JSON is refused", async () => {
    sdk.generate.mockResolvedValueOnce(geminiAnswer('{"answer": 42}'));
    await expect(ask()).rejects.toThrow("The AI's answer was incomplete. Try again.");
    sdk.generate.mockResolvedValueOnce(geminiAnswer('{"answer": "o'));
    await expect(ask()).rejects.toThrow("The AI's answer was incomplete. Try again.");
    sdk.generate.mockResolvedValueOnce(geminiAnswer(undefined));
    await expect(ask()).rejects.toThrow("The AI's answer was incomplete. Try again.");
  });

  it("an answer cut off by the token limit is refused, even if it looks like JSON", async () => {
    sdk.generate.mockResolvedValueOnce(geminiAnswer('{"answer":"o"}', "MAX_TOKENS"));
    await expect(ask()).rejects.toThrow("The AI's answer was incomplete. Try again.");
  });

  it("a safety block, on the PDF or on the answer, becomes a clear message", async () => {
    sdk.generate.mockResolvedValueOnce({ promptFeedback: { blockReason: "SAFETY" }, candidates: [] });
    await expect(ask()).rejects.toThrow("The AI declined to work on this PDF. Ask your tutor to check the file.");
    sdk.generate.mockResolvedValueOnce(geminiAnswer('{"answer":"ok"}', "RECITATION"));
    await expect(ask()).rejects.toThrow("The AI declined to work on this PDF. Ask your tutor to check the file.");
  });

  it("turns the API's errors into the same messages as Claude's", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    // Every model fails: "busy" if any of them was, otherwise "couldn't be reached".
    sdk.generate.mockRejectedValueOnce(fails(429)).mockRejectedValueOnce(fails(500)).mockRejectedValueOnce(fails(504));
    await expect(ask()).rejects.toThrow("The AI is busy right now. Try again in a minute.");
    sdk.generate.mockRejectedValueOnce(fails(504)).mockRejectedValueOnce(fails(404)).mockRejectedValueOnce(fails(503));
    await expect(ask()).rejects.toThrow("The AI is busy right now. Try again in a minute.");

    sdk.generate.mockRejectedValueOnce(new ApiError({ message: "bad pdf", status: 400 }));
    await expect(ask()).rejects.toThrow("The AI couldn't read this PDF. Check that it opens and isn't password-protected.");

    // A wrong key: Google says 400 with the reason API_KEY_INVALID (seen on the real API).
    sdk.generate.mockRejectedValueOnce(
      new ApiError({ message: '{"error":{"code":400,"message":"API key not valid.","details":[{"reason":"API_KEY_INVALID"}]}}', status: 400 }),
    );
    await expect(ask()).rejects.toThrow("The AI study tools aren't set up correctly on this server. Tell an admin.");

    const timeout = new Error("timed out");
    timeout.name = "AbortError";
    sdk.generate.mockRejectedValueOnce(timeout).mockRejectedValueOnce(fails(500)).mockRejectedValueOnce(fails(404));
    await expect(ask()).rejects.toThrow("The AI couldn't be reached. Try again in a minute.");
  });

  it("a bug of ours is not hidden behind a friendly message", async () => {
    sdk.generate.mockRejectedValueOnce(new TypeError("oops"));
    await expect(ask()).rejects.toThrow(TypeError);
  });

  it("uses v1beta, where the model names exist, with one try of a minute per model", async () => {
    await ask();
    expect(sdk.googleOptions.at(-1)).toMatchObject({
      apiKey: "google-key",
      httpOptions: { apiVersion: "v1beta", timeout: 60_000, retryOptions: { attempts: 1 } },
    });
  });
});

describe("jsonSchemaFor", () => {
  it("writes the Zod schema as JSON Schema, with descriptions, and without the version line", () => {
    const quiz = z.object({ n: z.number().int().describe("Which option: 0 to 3.") });
    const json = jsonSchemaFor(quiz);
    expect(json).not.toHaveProperty("$schema");
    expect(json).toMatchObject({ type: "object", properties: { n: { type: "integer", description: "Which option: 0 to 3." } } });
  });
});
