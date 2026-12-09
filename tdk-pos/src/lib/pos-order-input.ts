export type RequestedItem = { menuId: number; qty: number; isComplimentary: boolean; components: Array<{ menuComponentId: number; qty: number }>; options: Array<{ modifierOptionId: number; qty: number }> };
const CENTS_PER_UNIT = BigInt(100);

export function decimalToCents(value: string) {
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(value);
  if (!match) throw new Error("Invalid menu price");
  const cents = BigInt(match[2]) * CENTS_PER_UNIT + BigInt((match[3] ?? "").padEnd(2, "0") || "0");
  return match[1] === "-" ? -cents : cents;
}

export function centsToDecimal(value: bigint) {
  const absolute = value < BigInt(0) ? -value : value;
  return `${value < BigInt(0) ? "-" : ""}${absolute / CENTS_PER_UNIT}.${(absolute % CENTS_PER_UNIT).toString().padStart(2, "0")}`;
}

export function parseRequestedItems(value: unknown): RequestedItem[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 100) return null;
  const quantities = new Map<number, number>();
  const requested: RequestedItem[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") return null;
    const row = item as { menuId?: unknown; qty?: unknown; isComplimentary?: unknown; components?: unknown; options?: unknown };
    const menuId = Number(row.menuId);
    const qty = Number(row.qty);
    if (!Number.isSafeInteger(menuId) || menuId <= 0 || !Number.isInteger(qty) || qty <= 0 || qty > 1000) return null;
    const rawComponents = row.components;
    const components = rawComponents === undefined ? [] : Array.isArray(rawComponents) ? rawComponents.map(value => {
      const component = value as { menuComponentId?: unknown; qty?: unknown };
      return { menuComponentId: Number(component?.menuComponentId), qty: Number(component?.qty) };
    }) : null;
    const options = row.options === undefined ? [] : Array.isArray(row.options) ? row.options.map(value => {
      const option = value as { modifierOptionId?: unknown; qty?: unknown };
      return { modifierOptionId: Number(option?.modifierOptionId), qty: Number(option?.qty) };
    }) : null;
    if ((row.isComplimentary !== undefined && typeof row.isComplimentary !== "boolean") || components === null || components.length > 50 || components.some(component => !Number.isSafeInteger(component.menuComponentId) || component.menuComponentId <= 0 || !Number.isInteger(component.qty) || component.qty < 0 || component.qty > 1_000_000) || new Set(components.map(component => component.menuComponentId)).size !== components.length || options === null || options.length > 30 || options.some(option => !Number.isSafeInteger(option.modifierOptionId) || option.modifierOptionId <= 0 || !Number.isInteger(option.qty) || option.qty <= 0 || option.qty > 100) || new Set(options.map(option => option.modifierOptionId)).size !== options.length) return null;
    const nextQty = (quantities.get(menuId) ?? 0) + qty;
    if (!Number.isSafeInteger(nextQty) || nextQty > 1000) return null;
    quantities.set(menuId, nextQty);
    requested.push({ menuId, qty, isComplimentary: row.isComplimentary === true, components, options });
  }
  return requested;
}
