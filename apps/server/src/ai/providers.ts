// The free AI services we can use. Each one takes the same question and gives back plain text.

export interface Question {
  system: string; // our instructions
  user: string; // the text to look at. Never trusted.
  maxTokens: number;
  temperature?: number; // 0: always the same answer. Higher: more variety.
}

export interface Provider {
  name: string;
  ask(question: Question, signal: AbortSignal): Promise<string>;
}

/** Why a call failed, so the gateway knows what to do next. */
export type Problem = "busy" | "daily_limit" | "wrong_key" | "refused" | "failed";

export class AiError extends Error {
  constructor(
    readonly problem: Problem,
    message: string,
  ) {
    super(message);
  }
}

async function post(url: string, headers: Record<string, string>, body: object, signal: AbortSignal): Promise<any> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
    signal,
  });
  const text = await response.text();
  if (response.ok) return JSON.parse(text);
  // 3036 is Cloudflare's code for "free amount for today is used up". Google names the limit "...PerDay...".
  if (response.status === 429) throw new AiError(/\b3036\b|PerDay/.test(text) ? "daily_limit" : "busy", "status 429");
  if (response.status === 401 || response.status === 403 || /API_KEY_INVALID/.test(text)) throw new AiError("wrong_key", `status ${response.status}`);
  throw new AiError("failed", `status ${response.status}`);
}

export function cloudflare(accountId: string, token: string, model = "@cf/google/gemma-4-26b-a4b-it"): Provider {
  return {
    name: "cloudflare",
    async ask({ system, user, maxTokens, temperature = 0 }, signal) {
      const reply = await post(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`,
        { Authorization: `Bearer ${token}` },
        {
          messages: [
            { role: "system", content: system },
            { role: "user", content: user },
          ],
          max_completion_tokens: maxTokens,
          temperature,
          chat_template_kwargs: { enable_thinking: false }, // short answers, so no long thinking first
        },
        signal,
      );
      const result = reply.result ?? reply;
      return textOrFail(result.choices?.[0]?.message?.content ?? result.response);
    },
  };
}

export function gemini(key: string, model = "gemini-3.5-flash-lite"): Provider {
  return {
    name: "gemini",
    async ask({ system, user, maxTokens, temperature = 0 }, signal) {
      const reply = await post(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        { "x-goog-api-key": key }, // in a header, so the key never ends up in a logged address
        {
          systemInstruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: user }] }],
          generationConfig: {
            temperature,
            maxOutputTokens: maxTokens + 200, // room for the little thinking it does
            thinkingConfig: { thinkingLevel: "minimal" },
          },
        },
        signal,
      );
      const candidate = reply.candidates?.[0];
      if (reply.promptFeedback?.blockReason || candidate?.finishReason === "SAFETY") throw new AiError("refused", "refused to read this text");
      const parts: any[] = candidate?.content?.parts ?? [];
      return textOrFail(parts.filter((part) => !part.thought).map((part) => part.text ?? "").join(""));
    },
  };
}

function textOrFail(text: unknown): string {
  if (typeof text !== "string" || !text.trim()) throw new AiError("failed", "empty answer");
  return text.trim();
}
