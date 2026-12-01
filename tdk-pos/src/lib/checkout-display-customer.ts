type SessionCustomer = {
  customerId: number | null;
  legacyName: string | null;
};

export function checkoutDisplayCustomer(sessions: readonly SessionCustomer[], isPartyBill: boolean, partyCustomerId: number | null = null) {
  if (isPartyBill && partyCustomerId !== null) return { customerId: partyCustomerId };
  const first = sessions[0];
  if (!first) return null;

  if (first.customerId !== null && sessions.every(session => session.customerId === first.customerId)) {
    return { customerId: first.customerId };
  }

  // Legacy names can label a single visit but cannot identify a shared customer.
  const name = !isPartyBill && sessions.length === 1 && first.customerId === null ? first.legacyName?.trim() : null;
  return name ? { name } : null;
}
