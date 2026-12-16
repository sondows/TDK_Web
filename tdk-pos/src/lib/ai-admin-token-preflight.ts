import "server-only";
import { ADMIN_AI_INPUT_TOKEN_LIMIT, ADMIN_AI_OUTPUT_TOKEN_LIMIT } from "@/lib/admin-ai-settings-model";
import { canonicalRequestDigest } from "@/lib/ai-dispatch-fingerprint";

const supportedModels = new Set(["gpt-6-luna", "gpt-5.6-luna"]);
export type CountRequest = Readonly<{ model: string; instructions: string; input: string }>;

/** Mock-only: the caller-supplied counter can never authorize a production request. */
export async function prepareCountedAdminMock(input: CountRequest, count: (request: CountRequest) => Promise<unknown>) {
  if (process.env.NODE_ENV !== "test") throw new Error("MOCK_EXECUTION_DISABLED");
  if (!input || !supportedModels.has(input.model) || typeof input.instructions !== "string" || !input.instructions.trim() ||
      typeof input.input !== "string" || !input.input.trim() || Object.keys(input).some(key => !["model", "instructions", "input"].includes(key))) throw new Error("UNSUPPORTED_REQUEST");
  const countRequest: CountRequest = Object.freeze({ model: input.model, instructions: input.instructions, input: input.input });
  // Text-only inputs cannot contain per-block 12-hour overrides.
  const cacheOptions = Object.freeze({ mode: "implicit" as const, ttl: "30m" as const });
  const providerRequest = Object.freeze({ ...countRequest, max_output_tokens: ADMIN_AI_OUTPUT_TOKEN_LIMIT, prompt_cache_options: cacheOptions, store: false, service_tier: "default" as const });
  const requestDigest = canonicalRequestDigest(providerRequest);
  const result = await count(countRequest) as { object?: unknown; input_tokens?: unknown } | null;
  if (!result || result.object !== "response.input_tokens" || !Number.isSafeInteger(result.input_tokens) ||
      Number(result.input_tokens) < 1 || Number(result.input_tokens) > ADMIN_AI_INPUT_TOKEN_LIMIT) throw new Error("INPUT_TOKEN_COUNT_UNVERIFIED_OR_LIMIT");
  return { inputTokenBound: Number(result.input_tokens), outputTokenBound: ADMIN_AI_OUTPUT_TOKEN_LIMIT, requestDigest, providerRequest };
}
