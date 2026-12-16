import type { WebtoonCaptionBox } from "./webtoon-model";

export type CaptionDragMode = "move" | "nw" | "ne" | "sw" | "se";
export function moveCaptionBox(base: WebtoonCaptionBox, mode: CaptionDragMode, dx: number, dy: number): WebtoonCaptionBox {
  if (mode === "move") return { ...base, x: Math.min(100 - base.width, Math.max(0, base.x + dx)), y: Math.min(100 - base.height, Math.max(0, base.y + dy)) };
  const right = base.x + base.width, bottom = base.y + base.height;
  const left = mode.includes("w") ? Math.max(0, Math.min(right - 5, base.x + dx)) : base.x;
  const top = mode.includes("n") ? Math.max(0, Math.min(bottom - 2, base.y + dy)) : base.y;
  const nextRight = mode.includes("e") ? Math.min(100, Math.max(left + 5, right + dx)) : right;
  const nextBottom = mode.includes("s") ? Math.min(100, Math.max(top + 2, bottom + dy)) : bottom;
  return { ...base, x: left, y: top, width: nextRight - left, height: nextBottom - top };
}
