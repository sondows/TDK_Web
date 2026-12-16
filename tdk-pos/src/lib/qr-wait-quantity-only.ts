type Previous = { id: number; menuId: number; quantity: number; optionIdsJson: string; estimatedUnitPrice: string; estimatedLineTotal: string };
type Requested = { menuId?: unknown; qty?: unknown; options?: unknown };
const cents = (value: string) => /^\d{1,12}\.\d{2}$/.test(value) ? BigInt(value.replace(".", "")) : null;
const decimal = (value: bigint) => `${value / BigInt(100)}.${(value % BigInt(100)).toString().padStart(2, "0")}`;

function key(menuId: unknown, input: unknown): string | null {
  if (!Number.isSafeInteger(menuId) || Number(menuId) < 1 || !Array.isArray(input)) return null;
  const options: Array<[number, number]> = [];
  for (const option of input) {
    if (!option || !Number.isSafeInteger(option.modifierOptionId) || option.modifierOptionId < 1 ||
        !Number.isSafeInteger(option.qty) || option.qty < 1 || option.qty > 99 || options.some(row => row[0] === option.modifierOptionId)) return null;
    options.push([option.modifierOptionId, option.qty]);
  }
  return JSON.stringify([menuId, options.sort((a,b) => a[0]-b[0])]);
}

/** Match only an unchanged set of options; retain stored option snapshots and prices. */
export function qrWaitQuantityOnly(previous: Previous[], request: unknown) {
  if (!Array.isArray(request) || !previous.length || request.length !== previous.length) return null;
  const byKey = new Map<string, Previous>();
  for (const row of previous) {
    let options: unknown;
    try { options = JSON.parse(row.optionIdsJson); } catch { return null; }
    const signature = key(row.menuId, options);
    if (!signature || byKey.has(signature)) return null;
    byKey.set(signature, row);
  }
  let total = BigInt(0);
  const updates: Array<{ id: number; quantity: number; lineTotal: string }> = [];
  for (const raw of request as Requested[]) {
    if (!raw || !Number.isSafeInteger(raw.qty) || Number(raw.qty) < 1 || Number(raw.qty) > 99) return null;
    const signature = key(raw.menuId, raw.options);
    const row = signature ? byKey.get(signature) : undefined;
    if (!row) return null;
    byKey.delete(signature!);
    const unit = cents(row.estimatedUnitPrice), oldTotal = cents(row.estimatedLineTotal);
    if (unit === null || oldTotal === null || !Number.isSafeInteger(row.quantity) || row.quantity < 1 || oldTotal < unit * BigInt(row.quantity)) return null;
    const line = oldTotal + unit * BigInt(Number(raw.qty) - row.quantity);
    if (line < BigInt(0) || line > BigInt("99999999999999")) return null;
    total += line;
    if (total > BigInt("99999999999999")) return null;
    updates.push({ id: row.id, quantity: Number(raw.qty), lineTotal: decimal(line) });
  }
  return { updates, total: decimal(total) };
}
