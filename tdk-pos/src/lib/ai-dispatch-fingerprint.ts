import { createHash } from "node:crypto";
import type { AiCallPurpose } from "@/lib/ai-call-purpose";

const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value), "utf8").digest("hex");
export const isDispatchDigest = (value: unknown): value is string => typeof value === "string" && /^[a-f0-9]{64}$/.test(value);

/** Canonicalize a server-built provider payload, never an API key or credential envelope. */
export function canonicalRequestDigest(value: unknown): string {
  const seen = new Set<object>();
  const canonical = (item: unknown, depth: number): unknown => {
    if (depth > 32) throw new Error("INVALID_REQUEST_PAYLOAD");
    if (item === null || typeof item === "string" || typeof item === "boolean") return item;
    if (typeof item === "number" && Number.isFinite(item) && !Object.is(item, -0)) return item;
    if (typeof item !== "object" || seen.has(item)) throw new Error("INVALID_REQUEST_PAYLOAD");
    seen.add(item);
    try {
      if (Array.isArray(item)) return item.map(entry => canonical(entry, depth + 1));
      if (Object.getPrototypeOf(item) !== Object.prototype) throw new Error("INVALID_REQUEST_PAYLOAD");
      const obj = item as Record<string, unknown>;
      const result: Record<string, unknown> = Object.create(null);
      for (const key of Object.keys(obj).sort()) {
        if (/^(api[_-]?key|authorization|password|pin|session[_-]?token)$/i.test(key)) throw new Error("INVALID_REQUEST_PAYLOAD");
        result[key] = canonical(obj[key], depth + 1);
      }
      return result;
    } finally { seen.delete(item); }
  };
  const result = canonical(value, 0);
  const serialized = JSON.stringify(result);
  if (Buffer.byteLength(serialized, "utf8") > 1_000_000) throw new Error("INVALID_REQUEST_PAYLOAD");
  return createHash("sha256").update(serialized, "utf8").digest("hex");
}

export function scopedIdempotencyHash(subjectHash: string, idempotencyHash: string): string {
  if (!isDispatchDigest(subjectHash) || !isDispatchDigest(idempotencyHash)) throw new Error("INVALID_DISPATCH_BINDING");
  return hash(["idempotency-v1", subjectHash, idempotencyHash]);
}

/** Byte-limited requests do not claim a token estimate. */
export function dispatchByteBinding(input: { subjectHash: string; idempotencyHash: string; requestDigest: string; purpose: AiCallPurpose; modelId: string; priceVersion: number | null; inputBytes: number; outputTokenBound: number }) {
  if (!isDispatchDigest(input.subjectHash) || !isDispatchDigest(input.idempotencyHash) || !isDispatchDigest(input.requestDigest) ||
      typeof input.modelId !== "string" || !input.modelId || !(input.priceVersion === null || Number.isSafeInteger(input.priceVersion) && input.priceVersion > 0) ||
      !Number.isSafeInteger(input.inputBytes) || input.inputBytes <= 0 || input.inputBytes > 1000000 || !Number.isSafeInteger(input.outputTokenBound) || input.outputTokenBound <= 0) throw new Error("INVALID_DISPATCH_BINDING");
  return { idempotencyHash: scopedIdempotencyHash(input.subjectHash, input.idempotencyHash), subjectHash: input.subjectHash,
    fingerprint: hash(["dispatch-bytes-v1", input.subjectHash, input.requestDigest, input.purpose, input.modelId, input.priceVersion, input.inputBytes, input.outputTokenBound]) };
}

/** All inputs are server-derived. requestDigest must cover the complete canonical provider payload. */
export function dispatchBinding(input: { subjectHash: string; idempotencyHash: string; requestDigest: string; purpose: AiCallPurpose; modelId: string; priceVersion: number; outputTokenBound: number; inputTokenBound: number }) {
  if (!isDispatchDigest(input.subjectHash) || !isDispatchDigest(input.idempotencyHash) || !isDispatchDigest(input.requestDigest) ||
      typeof input.modelId !== "string" || !input.modelId || !Number.isSafeInteger(input.priceVersion) || input.priceVersion <= 0 ||
      !Number.isSafeInteger(input.inputTokenBound) || input.inputTokenBound <= 0 || !Number.isSafeInteger(input.outputTokenBound) || input.outputTokenBound <= 0) throw new Error("INVALID_DISPATCH_BINDING");
  return { idempotencyHash: scopedIdempotencyHash(input.subjectHash, input.idempotencyHash), subjectHash: input.subjectHash,
    fingerprint: hash(["dispatch-v1", input.subjectHash, input.requestDigest, input.purpose, input.modelId, input.priceVersion, input.inputTokenBound, input.outputTokenBound]) };
}
