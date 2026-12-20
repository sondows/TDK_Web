import "server-only";

/** Record database error codes without logging SQL, parameters or user content. */
export function logQrContentError(operation: string, error: unknown) {
  const codes: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 3 && current && typeof current === "object"; depth++) {
    const value = current as { code?: unknown; cause?: unknown };
    if (typeof value.code === "string" && /^[A-Z0-9_]{1,64}$/.test(value.code)) codes.push(value.code);
    current = value.cause;
  }
  console.error("QR content operation failed", { operation, codes });
}
