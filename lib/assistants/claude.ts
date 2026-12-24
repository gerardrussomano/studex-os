import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { env } from "@/lib/env";

export interface ClaudeConnection {
  client: Anthropic;
  model: string;
  /** Request fields only this way in takes. */
  extra: Pick<Anthropic.Beta.Messages.BetaToolRunnerParams, "betas" | "fallbacks">;
  viaNeon: boolean;
}

const LIMITS = { timeout: 110_000, maxRetries: 1 };

/** How the app reaches Claude: Anthropic's own key, else Neon's AI service, else not at all. */
export function claudeConnection(): ClaudeConnection | null {
  const { ANTHROPIC_API_KEY, NEON_AI_GATEWAY_TOKEN, NEON_AI_GATEWAY_BASE_URL } = env();
  if (ANTHROPIC_API_KEY)
    return {
      client: new Anthropic({ apiKey: ANTHROPIC_API_KEY, ...LIMITS }),
      model: "claude-opus-5-6",
      extra: { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" },
      viaNeon: false,
    };
  if (NEON_AI_GATEWAY_TOKEN && NEON_AI_GATEWAY_BASE_URL)
    return {
      client: new Anthropic({
        apiKey: null,
        authToken: NEON_AI_GATEWAY_TOKEN,
        baseURL: `${NEON_AI_GATEWAY_BASE_URL.replace(/\/+$/, "")}/anthropic`,
        ...LIMITS,
      }),
      // The newest Opus in Neon's list on 24 December 2026.
      model: "claude-opus-5-5",
      extra: {},
      viaNeon: true,
    };
  return null;
}
