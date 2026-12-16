export type BubbleCandidate = { x: number; y: number; width: number; height: number; confidence: number; points: Array<{ x: number; y: number }> };

type Raster = { width: number; height: number; data: Uint8ClampedArray };

function validBubblePoints(points: Array<{ x: number; y: number }>) {
  if (points.length !== 8 || points.some(point => point.x < 0 || point.x > 100 || point.y < 0 || point.y > 100)) return false;
  let area2 = 0;
  for (let i = 0; i < 8; i++) {
    const current = points[i], next = points[(i + 1) % 8], following = points[(i + 2) % 8];
    if (Math.hypot(next.x - current.x, next.y - current.y) < 0.35) return false;
    area2 += current.x * next.y - next.x * current.y;
    if ((next.x - current.x) * (following.y - next.y) - (next.y - current.y) * (following.x - next.x) < -0.05) return false;
  }
  return area2 / 2 >= 10;
}

/** Finds a single clearly enclosed, light speech-bubble interior. Ambiguous art is left for manual placement. */
export function detectSpeechBubble(raster: Raster): BubbleCandidate | null {
  const { width, height, data } = raster;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 16 || height < 16 || data.length < width * height * 4) return null;
  const count = width * height;
  const light = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const p = i * 4, r = data[p], g = data[p + 1], b = data[p + 2];
    light[i] = Math.min(r, g, b) >= 218 && Math.max(r, g, b) - Math.min(r, g, b) <= 35 ? 1 : 0;
  }
  const seen = new Uint8Array(count), queue = new Int32Array(count), candidates: BubbleCandidate[] = [];
  for (let start = 0; start < count; start++) {
    if (!light[start] || seen[start]) continue;
    let head = 0, tail = 0, minX = width, minY = height, maxX = -1, maxY = -1, touchesEdge = false;
    queue[tail++] = start; seen[start] = 1;
    while (head < tail) {
      const at = queue[head++], x = at % width, y = Math.floor(at / width);
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y);
      if (x <= 1 || y <= 1 || x >= width - 2 || y >= height - 2) touchesEdge = true;
      for (const next of [x > 0 ? at - 1 : -1, x + 1 < width ? at + 1 : -1, y > 0 ? at - width : -1, y + 1 < height ? at + width : -1]) {
        if (next >= 0 && light[next] && !seen[next]) { seen[next] = 1; queue[tail++] = next; }
      }
    }
    const boxWidth = maxX - minX + 1, boxHeight = maxY - minY + 1, area = tail / count;
    if (touchesEdge || area < 0.004 || area > 0.4 || boxWidth < 10 || boxHeight < 8 || boxWidth / boxHeight < 0.28 || boxWidth / boxHeight > 3.6) continue;
    let darkBoundary = 0, boundary = 0;
    for (const at of queue.subarray(0, tail)) {
      const x = at % width, y = Math.floor(at / width);
      const neighbors = [x > 0 ? at - 1 : -1, x + 1 < width ? at + 1 : -1, y > 0 ? at - width : -1, y + 1 < height ? at + width : -1];
      if (!neighbors.some(next => next < 0 || !light[next])) continue;
      boundary++;
      if (neighbors.some(next => {
        if (next < 0 || light[next]) return false;
        const p = next * 4, r = data[p], g = data[p + 1], b = data[p + 2];
        return Math.max(r, g, b) <= 185 && Math.max(r, g, b) - Math.min(r, g, b) <= 70;
      })) darkBoundary++;
    }
    const confidence = boundary ? darkBoundary / boundary : 0;
    if (confidence < 0.52) continue;
    const padX = boxWidth * 0.06, padY = boxHeight * 0.08;
    const component = queue.slice(0, tail);
    const rowExtents = new Map<number, { left: number; right: number }>();
    for (const at of component) {
      const row = Math.floor(at / width), x = at % width, extent = rowExtents.get(row);
      if (extent) { extent.left = Math.min(extent.left, x); extent.right = Math.max(extent.right, x); }
      else rowExtents.set(row, { left: x, right: x });
    }
    const rowEdges = (targetY: number) => {
      const baseY = Math.max(minY, Math.min(maxY, Math.round(targetY)));
      for (let radius = 0; radius < Math.ceil(boxHeight * 0.08); radius++) {
        for (const row of radius ? [baseY - radius, baseY + radius] : [baseY]) {
          if (row < minY || row > maxY) continue;
          const extent = rowExtents.get(row);
          if (extent) return { ...extent, y: row };
        }
      }
      return null;
    };
    const top = rowEdges(minY + boxHeight * 0.06), upper = rowEdges(minY + boxHeight * 0.22), middle = rowEdges(minY + boxHeight * 0.5);
    const lower = rowEdges(minY + boxHeight * 0.78), bottom = rowEdges(maxY - boxHeight * 0.06);
    if (!top || !upper || !middle || !lower || !bottom) continue;
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2, insetRatio = 0.9;
    const inner = (x: number, y: number) => ({ x: (centerX + (x - centerX) * insetRatio) / width * 100, y: (centerY + (y - centerY) * insetRatio) / height * 100 });
    const leftUpper = inner(upper.left + padX * 0.4, upper.y), topMiddle = inner(centerX, top.y + padY * 0.25), rightUpper = inner(upper.right - padX * 0.4, upper.y);
    const rightMiddle = inner(middle.right - padX * 0.4, middle.y), rightLower = inner(lower.right - padX * 0.4, lower.y);
    const bottomMiddle = inner(centerX, bottom.y - padY * 0.25), leftLower = inner(lower.left + padX * 0.4, lower.y), leftMiddle = inner(middle.left + padX * 0.4, middle.y);
    const points = [leftUpper, topMiddle, rightUpper, rightMiddle, rightLower, bottomMiddle, leftLower, leftMiddle];
    if (!validBubblePoints(points)) continue;
    const xs = points.map(point => point.x), ys = points.map(point => point.y), x = Math.min(...xs), y = Math.min(...ys);
    const polygonWidth = Math.max(...xs) - x, polygonHeight = Math.max(...ys) - y;
    if (polygonWidth < 5 || polygonHeight < 2) continue;
    candidates.push({ x, y, width: polygonWidth, height: polygonHeight, confidence, points });
  }
  candidates.sort((a, b) => b.confidence - a.confidence);
  if (!candidates.length || (candidates.length > 1 && candidates[0].confidence - candidates[1].confidence < 0.12)) return null;
  return candidates[0];
}

export async function detectSpeechBubbleInFile(file: Blob): Promise<BubbleCandidate | null> {
  if (typeof createImageBitmap !== "function" || typeof document === "undefined") return null;
  let bitmap: ImageBitmap | undefined;
  try {
    bitmap = await createImageBitmap(file);
    const scale = Math.min(1, 640 / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(16, Math.round(bitmap.width * scale)), height = Math.max(16, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas"); canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(bitmap, 0, 0, width, height);
    return detectSpeechBubble(context.getImageData(0, 0, width, height));
  } catch { return null; }
  finally { bitmap?.close(); }
}
