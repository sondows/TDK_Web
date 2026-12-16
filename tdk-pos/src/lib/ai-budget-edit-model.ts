/** An unset limit blocks reservation; a numeric limit cannot exclude committed funds. */
export function validateBudgetChange(budget: string | null, spent: string, reserved: string) {
  const valid = (x: string) => /^(0|[1-9]\d{0,29})$/.test(x);
  if (!valid(spent) || !valid(reserved) || budget !== null && !valid(budget)) throw new Error("INVALID_BUDGET");
  if (budget !== null && BigInt(budget) < BigInt(spent) + BigInt(reserved)) throw new Error("BUDGET_BELOW_COMMITTED");
}
