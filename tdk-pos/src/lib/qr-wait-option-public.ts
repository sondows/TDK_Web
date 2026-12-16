/** Strip server-only snapshots, including kitchen instructions, from customer responses. */
export function publicQrWaitOptions(options: Array<{ modifierOptionId: number; qty: number; optionName?: string; unitPrice?: string }>) {
  return options.map(option => ({ modifierOptionId: option.modifierOptionId, qty: option.qty, optionName: option.optionName, unitPrice: option.unitPrice }));
}
