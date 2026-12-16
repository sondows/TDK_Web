import type { CaptionPoint } from "@/lib/webtoon-model";

export type CaptionLine = { text: string; left: number; top: number; width: number; height: number };
export type CaptionTextLayout = { fontSize: number; lines: CaptionLine[]; fits: boolean };
type LayoutInput = { text: string; points: readonly CaptionPoint[]; width: number; height: number; maxFontSize: number; locale: string; measure: (text: string, size: number) => number };

function splitWords(text: string, locale: string) {
  const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(locale, { granularity: "word" }) : null;
  return text.split(/(\n)/u).flatMap(part => part === "\n" ? [part] : segmenter ? [...segmenter.segment(part)].map(item => item.segment) : part.split(/(\s+)/u));
}

function graphemes(text: string, locale: string) {
  return typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter(locale, { granularity: "grapheme" }).segment(text)].map(item => item.segment) : Array.from(text);
}

function intervalAt(points: readonly CaptionPoint[], y: number) {
  const xs: number[] = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    if ((a.y <= y && b.y > y) || (b.y <= y && a.y > y)) xs.push(a.x + (y - a.y) * (b.x - a.x) / (b.y - a.y));
    else if (Math.abs(a.y - y) < 0.0001) xs.push(a.x);
  }
  if (xs.length < 2) return null;
  return { left: Math.min(...xs), right: Math.max(...xs) };
}

function safeLineSpan(points: readonly CaptionPoint[], top: number, height: number, inset: number) {
  const samples = [top + inset, top + height / 2, top + height - inset];
  const intervals = samples.map(y => intervalAt(points, Math.max(0.001, Math.min(99.999, y))));
  if (intervals.some(interval => !interval)) return null;
  const left = Math.max(...intervals.map(interval => interval!.left));
  const right = Math.min(...intervals.map(interval => interval!.right));
  return right - left > 0 ? { left, width: right - left } : null;
}

function wrapForLineCount(input: LayoutInput, fontSize: number, lineCount: number, tokenSource: string[]): CaptionLine[] | null {
  const { points, width, height, locale, measure } = input;
  const lineHeight = fontSize * 1.25;
  const top = (height - lineHeight * lineCount) / 2;
  const inset = Math.min(lineHeight * 0.14, height * 0.025);
  // Polygon points use normalized image coordinates (0–100), while line metrics
  // are in CSS pixels. Convert the line band before sampling the polygon.
  const spans = Array.from({ length: lineCount }, (_, index) => safeLineSpan(
    points,
    (top + index * lineHeight) / height * 100,
    lineHeight / height * 100,
    inset / height * 100,
  ));
  if (spans.some(span => !span || span.width <= fontSize * 0.45)) return null;
  const tokens = [...tokenSource], lines: CaptionLine[] = [];
  let tokenIndex = 0;
  for (let row = 0; row < lineCount && tokenIndex < tokens.length; row++) {
    const span = spans[row]!;
    const available = Math.max(0, span.width * width / 100 - width * 0.035);
    let line = "";
    while (tokenIndex < tokens.length) {
      const token = tokens[tokenIndex];
      if (token === "\n") { tokenIndex++; break; }
      if (!line && /^\s+$/u.test(token)) { tokenIndex++; continue; }
      const candidate = line + token;
      if (measure(candidate, fontSize) <= available + 0.01) { line = candidate; tokenIndex++; continue; }
      if (line.trim()) break;
      const units = graphemes(token, locale);
      let fragment = "", consumed = 0;
      while (consumed < units.length && measure(fragment + units[consumed], fontSize) <= available + 0.01) fragment += units[consumed++];
      if (!fragment) return null;
      line = fragment;
      if (consumed === units.length) tokenIndex++;
      else tokens[tokenIndex] = units.slice(consumed).join("");
      break;
    }
    line = line.trimEnd();
    if (line) lines.push({ text: line, left: span.left + (span.width - available / width * 100) / 2, top: top + row * lineHeight, width: available / width * 100, height: lineHeight });
  }
  return tokenIndex >= tokens.length ? lines : null;
}

export function fitCaptionText(input: LayoutInput): CaptionTextLayout {
  const maxFontSize = Math.max(0.5, Math.min(input.maxFontSize, input.width * 0.45, input.height * 0.45));
  const minFontSize = Math.max(0.2, maxFontSize * 0.035);
  const maxLines = Math.max(1, Math.min(120, Math.floor(input.height * 0.88 / Math.max(minFontSize * 1.25, 0.2))));
  const tokens = splitWords(input.text, input.locale);
  const trySize = (fontSize: number) => {
    const possibleLines = Math.max(1, Math.min(maxLines, Math.floor(input.height * 0.88 / (fontSize * 1.25))));
    for (let lines = 1; lines <= possibleLines; lines++) {
      const result = wrapForLineCount(input, fontSize, lines, tokens);
      if (result) return result;
    }
    return null;
  };
  let low = minFontSize, high = maxFontSize, best = trySize(low), bestSize = low;
  for (let attempt = 0; attempt < 14; attempt++) {
    const middle = (low + high) / 2, result = trySize(middle);
    if (result) { best = result; bestSize = middle; low = middle; } else high = middle;
  }
  return { fontSize: bestSize, lines: best ?? [], fits: best !== null };
}
