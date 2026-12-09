export function nextPosCancelQuantity(current: number, max: number, action: "decrease" | "increase" | "remove") {
  if (action === "remove") return 0;
  return Math.max(0, Math.min(max, current + (action === "increase" ? 1 : -1)));
}
