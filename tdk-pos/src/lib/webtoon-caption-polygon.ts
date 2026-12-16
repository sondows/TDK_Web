export type CaptionPoint = { x: number; y: number };
export type CaptionPolygon = [CaptionPoint, CaptionPoint, CaptionPoint, CaptionPoint, CaptionPoint, CaptionPoint, CaptionPoint, CaptionPoint];

export function rectangleCaptionPolygon(box: { x: number; y: number; width: number; height: number }): CaptionPolygon {
  const { x, y, width, height } = box;
  return [
    { x, y }, { x: x + width / 2, y }, { x: x + width, y },
    { x: x + width, y: y + height / 2 }, { x: x + width, y: y + height },
    { x: x + width / 2, y: y + height }, { x, y: y + height }, { x, y: y + height / 2 },
  ];
}

export function captionPolygonBounds(points: readonly CaptionPoint[]) {
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const x = Math.min(...xs), y = Math.min(...ys), right = Math.max(...xs), bottom = Math.max(...ys);
  return { x, y, width: right - x, height: bottom - y };
}

function segmentsCross(a: CaptionPoint, b: CaptionPoint, c: CaptionPoint, d: CaptionPoint) {
  const turn = (p: CaptionPoint, q: CaptionPoint, r: CaptionPoint) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const abC = turn(a, b, c), abD = turn(a, b, d), cdA = turn(c, d, a), cdB = turn(c, d, b);
  return abC * abD < -0.0001 && cdA * cdB < -0.0001;
}

export function isValidCaptionPolygon(points: readonly CaptionPoint[]): points is CaptionPolygon {
  if (points.length !== 8 || points.some(point => !Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.x > 100 || point.y < 0 || point.y > 100)) return false;
  let area2 = 0;
  for (let i = 0; i < 8; i++) {
    const current = points[i], next = points[(i + 1) % 8], following = points[(i + 2) % 8];
    if (Math.hypot(next.x - current.x, next.y - current.y) < 0.35) return false;
    area2 += current.x * next.y - next.x * current.y;
    const cross = (next.x - current.x) * (following.y - next.y) - (next.y - current.y) * (following.x - next.x);
    if (cross < -0.05) return false;
  }
  for (let i = 0; i < 8; i++) for (let j = i + 2; j < 8; j++) {
    if (i === 0 && j === 7) continue;
    if (segmentsCross(points[i], points[(i + 1) % 8], points[j], points[(j + 1) % 8])) return false;
  }
  return area2 / 2 >= 10;
}

export function captionPolygonForBox(box: { x: number; y: number; width: number; height: number; points?: readonly CaptionPoint[] }): CaptionPolygon {
  return box.points && isValidCaptionPolygon(box.points) ? box.points : rectangleCaptionPolygon(box);
}

export function withCaptionPolygon<T extends { x: number; y: number; width: number; height: number }>(box: T, points: CaptionPolygon) {
  return { ...box, ...captionPolygonBounds(points), points };
}

export function moveCaptionPolygon(points: CaptionPolygon, index: number, dx: number, dy: number): CaptionPolygon {
  if (!Number.isInteger(index) || index < 0 || index > 7 || !Number.isFinite(dx) || !Number.isFinite(dy)) return points;
  const validAt = (fraction: number) => {
    const next = points.map((point, i) => i === index ? { x: point.x + dx * fraction, y: point.y + dy * fraction } : point);
    return isValidCaptionPolygon(next);
  };
  let fraction = 1;
  if (!validAt(1)) {
    let low = 0, high = 1;
    for (let attempt = 0; attempt < 24; attempt++) {
      const middle = (low + high) / 2;
      if (validAt(middle)) low = middle; else high = middle;
    }
    fraction = low;
  }
  return points.map((point, i) => i === index ? { x: Math.max(0, Math.min(100, point.x + dx * fraction)), y: Math.max(0, Math.min(100, point.y + dy * fraction)) } : point) as CaptionPolygon;
}

export function translateCaptionPolygon(points: CaptionPolygon, dx: number, dy: number): CaptionPolygon {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return points;
  const bounds = captionPolygonBounds(points);
  const shiftX = Math.max(-bounds.x, Math.min(100 - bounds.x - bounds.width, dx));
  const shiftY = Math.max(-bounds.y, Math.min(100 - bounds.y - bounds.height, dy));
  return points.map(point => ({ x: point.x + shiftX, y: point.y + shiftY })) as CaptionPolygon;
}
