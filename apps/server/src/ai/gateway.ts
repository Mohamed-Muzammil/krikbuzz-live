// The one place that talks to AI. It tries each service in turn, and gives a service
// a rest when it is busy or broken. AI is always optional: null means "no answer in time".
import { AiError, type Problem, type Provider, type Question } from "./providers.js";

const MINUTE = 60_000;

interface Limits {
  eachMs: number; // for one service
  totalMs: number; // for all of them together
}

export interface Answer<T> {
  value: T;
  by: string; // which service answered
}

export class AiGateway {
  private readonly restUntil = new Map<string, number>();
  private readonly failuresInARow = new Map<string, number>();

  constructor(
    private readonly providers: Provider[], // tried in this order
    private readonly label = "AI", // for the logs
  ) {}

  /** `read` turns the reply into what we need, or null if the reply makes no sense. */
  async ask<T>(question: Question, limits: Limits, read: (text: string) => T | null): Promise<Answer<T> | null> {
    const endsAt = Date.now() + limits.totalMs;
    for (const provider of this.providers) {
      if (Date.now() < (this.restUntil.get(provider.name) ?? 0)) continue;
      const timeLeft = endsAt - Date.now();
      if (timeLeft < 100) break;
      try {
        const text = await provider.ask(question, AbortSignal.timeout(Math.min(limits.eachMs, timeLeft)));
        const value = read(text);
        this.failuresInARow.delete(provider.name); // it did answer, so it isn't broken
        if (value === null) {
          console.warn(`${this.label}: ${provider.name} gave an answer we can't use`);
          continue;
        }
        return { value, by: provider.name };
      } catch (error) {
        if (error instanceof AiError && error.problem === "refused") throw error; // it did answer: "I won't read this"
        this.failed(provider.name, error);
      }
    }
    return null;
  }

  /** Try every service once and log the result, so a wrong key shows up right after a deploy. */
  async check(): Promise<void> {
    if (this.providers.length === 0) console.log("AI: no keys set, so chat uses the word list only");
    await Promise.all(
      this.providers.map(async (provider) => {
        const started = Date.now();
        try {
          await provider.ask({ system: "Reply with one word: OK", user: "Are you there?", maxTokens: 5 }, AbortSignal.timeout(10_000));
          console.log(`AI: ${provider.name} works (${Date.now() - started} ms)`);
        } catch (error) {
          console.error(`AI: ${provider.name} does not work: ${reason(error)}`);
        }
      }),
    );
  }

  private failed(name: string, error: unknown): void {
    const problem: Problem = error instanceof AiError ? error.problem : "failed";
    const failures = (this.failuresInARow.get(name) ?? 0) + 1;
    this.failuresInARow.set(name, failures);
    const rest = { busy: 1.5 * MINUTE, daily_limit: 60 * MINUTE, wrong_key: 60 * MINUTE, refused: 0, failed: failures >= 3 ? 5 * MINUTE : 0 }[problem];
    if (rest > 0) this.restUntil.set(name, Date.now() + rest);
    console.warn(`${this.label}: ${name} failed (${problem}: ${reason(error)})${rest > 0 ? `, resting for ${rest / MINUTE} min` : ""}`);
  }
}

const reason = (error: unknown) => (error instanceof Error ? `${error.name === "TimeoutError" ? "too slow" : error.message}` : "unknown");
