/** Values verified against the linked official OpenAI model documentation. */
export const AI_REASONING_EFFORTS = ["none", "low", "medium", "high", "xhigh", "max"] as const;
export type AiReasoningEffort = typeof AI_REASONING_EFFORTS[number];

const byModel: Record<string, readonly AiReasoningEffort[]> = {
  "gpt-6-luna": AI_REASONING_EFFORTS,
  "gpt-5.6-luna": AI_REASONING_EFFORTS,
};

export function isAiReasoningEffort(value: unknown): value is AiReasoningEffort {
  return typeof value === "string" && (AI_REASONING_EFFORTS as readonly string[]).includes(value);
}

export function reasoningEffortsForModel(modelId: string | null | undefined): readonly AiReasoningEffort[] {
  return modelId ? byModel[modelId] ?? [] : [];
}

export function modelSupportsReasoningEffort(modelId: string, effort: string): boolean {
  return reasoningEffortsForModel(modelId).includes(effort as AiReasoningEffort);
}
