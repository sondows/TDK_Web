/**
 * The server alone determines whether a cancellation leaves no effective
 * order quantity in the current table session. POS full-order cancellation
 * requires a PIN confirmation; authenticated HOS cancellation does not.
 */
export function shouldRequireCancellationPin(fullOrderCancellation: boolean, program: "POS" | "HOS" = "POS") {
  return program === "POS" && fullOrderCancellation;
}

/** HOS identity must come from the verified HOS session even in POS shared mode. */
export function resolveCancellationActor(input: { hosRequest: boolean; hosStaffId?: number; currentStaffId?: number; sharedMode: boolean; sharedStaffId?: number }) {
  if (input.hosRequest) return input.hosStaffId;
  return input.sharedMode ? input.sharedStaffId : input.currentStaffId;
}
