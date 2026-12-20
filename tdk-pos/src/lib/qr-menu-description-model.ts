export const QR_MENU_DESCRIPTION_LOCALE = "ko" as const;
export const QR_MENU_SHORT_DESCRIPTION_LIMIT = 1000;
export const QR_MENU_DETAIL_DESCRIPTION_LIMIT = 10000;
export const QR_MENU_ORIGIN_DESCRIPTION_LIMIT = 10000;
const QR_ORIGIN_DOCUMENT_STORAGE_LIMIT = 60000;
const QR_ORIGIN_DOCUMENT_PREFIX = "\u001eTDKON_ORIGIN_RICH_V1:";

export type QrOriginBoldRange = [start: number, end: number];
export type QrOriginDocument = { text: string; boldRanges: QrOriginBoldRange[] };

type QrOriginPasteToken = { start: number; end: number; kind: "markdown" } | { start: number; end: number; kind: "tag"; name: "b" | "strong"; closing: boolean };

/** Convert paired Markdown and literal <b>/<strong> tags to safe text plus UTF-16 bold ranges. */
export function parseQrOriginPastedText(value: string): QrOriginDocument {
  const tokens: QrOriginPasteToken[] = [];
  const tokenPattern = /<\s*(\/?)\s*(strong|b)\b[^<>]*>|\*\*/gi;
  for (const match of value.matchAll(tokenPattern)) {
    const start = match.index ?? 0;
    if (match[0] === "**") {
      if (value[start - 1] !== "*" && value[start + 2] !== "*") tokens.push({ start, end: start + 2, kind: "markdown" });
      continue;
    }
    tokens.push({ start, end: start + match[0].length, kind: "tag", name: match[2].toLowerCase() as "b" | "strong", closing: Boolean(match[1]) });
  }

  const valid = new Map<number, number>();
  const tagStack: Array<{ index: number; name: "b" | "strong" }> = [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    if (token.kind !== "tag") continue;
    if (!token.closing) tagStack.push({ index, name: token.name });
    else if (tagStack.at(-1)?.name === token.name) {
      const opening = tagStack.pop()!;
      valid.set(opening.index, index);
      valid.set(index, opening.index);
    }
  }

  const markdownIndexes = tokens.flatMap((token, index) => token.kind === "markdown" ? [index] : []);
  for (let position = 0; position < markdownIndexes.length; position += 1) {
    const openingIndex = markdownIndexes[position];
    if (valid.has(openingIndex)) continue;
    const opening = tokens[openingIndex];
    const closingIndex = markdownIndexes.slice(position + 1).find(index => !valid.has(index) && tokens[index].start > opening.end);
    if (closingIndex === undefined || tokens[closingIndex].start === opening.end) continue;
    valid.set(openingIndex, closingIndex);
    valid.set(closingIndex, openingIndex);
  }

  let text = "";
  let boldStart: number | null = null;
  const boldRanges: QrOriginBoldRange[] = [];
  let activeTagCount = 0;
  let activeMarkdownCount = 0;
  let sourceOffset = 0;
  const append = (chunk: string) => {
    if (!chunk) return;
    const start = text.length;
    const bold = activeTagCount > 0 || activeMarkdownCount > 0;
    if (bold && boldStart === null) boldStart = text.length;
    text += chunk;
    if (!bold && boldStart !== null) {
      if (boldStart < start) boldRanges.push([boldStart, start]);
      boldStart = null;
    }
  };
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index];
    append(value.slice(sourceOffset, token.start));
    const pairedIndex = valid.get(index);
    if (pairedIndex === undefined) append(value.slice(token.start, token.end));
    else if (token.kind === "markdown") activeMarkdownCount += pairedIndex > index ? 1 : -1;
    else activeTagCount += token.closing ? -1 : 1;
    sourceOffset = token.end;
  }
  append(value.slice(sourceOffset));
  if (boldStart !== null) boldRanges.push([boldStart, text.length]);
  return { text, boldRanges: normalizeBoldRanges(text, boldRanges) };
}

/** Backwards-compatible name retained for the existing Markdown callers. */
export function parseQrOriginMarkdown(value: string): QrOriginDocument {
  return parseQrOriginPastedText(value);
}

/** Split a rich four-language paste with the same blank-line boundaries as the import textarea. */
export function splitQrOriginTranslationDocument(document: QrOriginDocument): [QrOriginDocument, QrOriginDocument, QrOriginDocument, QrOriginDocument] | null {
  let normalizedText = "";
  const indexMap = new Array<number>(document.text.length + 1);
  for (let index = 0; index < document.text.length; index += 1) {
    indexMap[index] = normalizedText.length;
    if (document.text[index] === "\r") {
      normalizedText += "\n";
      if (document.text[index + 1] === "\n") {
        indexMap[index + 1] = normalizedText.length - 1;
        index += 1;
      }
    } else normalizedText += document.text[index];
  }
  indexMap[document.text.length] = normalizedText.length;
  const normalizedRanges = normalizeBoldRanges(normalizedText, document.boldRanges.map(([start, end]) => [indexMap[start], indexMap[end]]));
  const blocks: QrOriginDocument[] = [];
  const separatorPattern = /\n(?:[^\S\n]*\n)+/g;
  let blockStart = 0;
  const addBlock = (rawEnd: number) => {
    const raw = normalizedText.slice(blockStart, rawEnd);
    const leading = raw.length - raw.trimStart().length;
    const trailing = raw.length - raw.trimEnd().length;
    const start = blockStart + leading;
    const end = rawEnd - trailing;
    if (start >= end) return;
    blocks.push({
      text: normalizedText.slice(start, end),
      boldRanges: normalizedRanges.flatMap(([rangeStart, rangeEnd]) => {
        const clippedStart = Math.max(start, rangeStart);
        const clippedEnd = Math.min(end, rangeEnd);
        return clippedStart < clippedEnd ? [[clippedStart - start, clippedEnd - start] as QrOriginBoldRange] : [];
      }),
    });
  };
  for (const match of normalizedText.matchAll(separatorPattern)) {
    const separatorStart = match.index ?? 0;
    addBlock(separatorStart);
    blockStart = separatorStart + match[0].length;
  }
  addBlock(normalizedText.length);
  return blocks.length === 4 ? blocks as [QrOriginDocument, QrOriginDocument, QrOriginDocument, QrOriginDocument] : null;
}

function normalizeBoldRanges(text: string, ranges: unknown): QrOriginBoldRange[] {
  if (!Array.isArray(ranges)) return [];
  const valid = ranges.flatMap(range => {
    if (!Array.isArray(range) || range.length !== 2) return [];
    const [start, end] = range;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end > text.length || start >= end) return [];
    return [[start, end] as QrOriginBoldRange];
  }).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: QrOriginBoldRange[] = [];
  for (const [start, end] of valid) {
    const previous = merged.at(-1);
    if (previous && start <= previous[1]) previous[1] = Math.max(previous[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

/** Normalize line endings and range offsets without changing other origin text. */
export function normalizeQrOriginDocument(document: QrOriginDocument): QrOriginDocument {
  let text = "";
  const indexMap = new Array<number>(document.text.length + 1);
  for (let index = 0; index < document.text.length; index += 1) {
    indexMap[index] = text.length;
    if (document.text[index] === "\r") {
      text += "\n";
      if (document.text[index + 1] === "\n") {
        indexMap[index + 1] = text.length - 1;
        index += 1;
      }
    } else text += document.text[index];
  }
  indexMap[document.text.length] = text.length;
  return { text, boldRanges: normalizeBoldRanges(text, document.boldRanges.map(([start, end]) => [indexMap[start], indexMap[end]])) };
}

export function decodeQrOriginDocument(value: string): QrOriginDocument {
  if (!value.startsWith(QR_ORIGIN_DOCUMENT_PREFIX)) return { text: value, boldRanges: [] };
  try {
    const parsed: unknown = JSON.parse(value.slice(QR_ORIGIN_DOCUMENT_PREFIX.length));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return { text: value, boldRanges: [] };
    const document = parsed as Record<string, unknown>;
    if (document.version !== 1 || typeof document.text !== "string") return { text: value, boldRanges: [] };
    return { text: document.text, boldRanges: normalizeBoldRanges(document.text, document.boldRanges) };
  } catch {
    return { text: value, boldRanges: [] };
  }
}

export function encodeQrOriginDocument(document: QrOriginDocument): string {
  const boldRanges = normalizeBoldRanges(document.text, document.boldRanges);
  return `${QR_ORIGIN_DOCUMENT_PREFIX}${JSON.stringify({ version: 1, text: document.text, boldRanges })}`;
}

/** Convert Markdown bold in a pasted origin translation to the existing rich storage format. */
export function parseQrOriginImport(value: string): string {
  const decoded = decodeQrOriginDocument(value);
  if (decoded.text !== value) return value;
  const parsed = parseQrOriginPastedText(value);
  return parsed.boldRanges.length ? encodeQrOriginDocument(parsed) : value;
}

export function qrOriginTextRuns(value: string): Array<{ text: string; bold: boolean }> {
  const document = decodeQrOriginDocument(value);
  const runs: Array<{ text: string; bold: boolean }> = [];
  let rangeIndex = 0;
  let index = 0;
  while (index < document.text.length) {
    while (rangeIndex < document.boldRanges.length && document.boldRanges[rangeIndex][1] <= index) rangeIndex += 1;
    const range = document.boldRanges[rangeIndex];
    const bold = Boolean(range && range[0] <= index && index < range[1]);
    const nextIndex = range ? (bold ? range[1] : range[0]) : document.text.length;
    const end = Math.max(index + 1, nextIndex);
    const text = document.text.slice(index, end);
    const previous = runs.at(-1);
    if (previous?.bold === bold) previous.text += text;
    else runs.push({ text, bold });
    index = end;
  }
  return runs;
}

export function qrOriginHasDisplayText(value: string | null | undefined): boolean {
  if (!value) return false;
  const text = decodeQrOriginDocument(value).text
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;|&#0*160;|&#x0*a0;/gi, " ")
    .replace(/[\u200B-\u200D\uFEFF]/g, "");
  return text.trim().length > 0;
}

export type QrMenuDescriptionDraft = {
  shortDescription: string;
  detailDescription: string;
  originDescription: string;
};

export type QrMenuDescriptionInput = QrMenuDescriptionDraft;

export function parseQrMenuDescriptionInput(value: unknown): QrMenuDescriptionInput | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const body = value as Record<string, unknown>;
  if (typeof body.shortDescription !== "string" || typeof body.detailDescription !== "string" || typeof body.originDescription !== "string") return null;

  const shortDescription = body.shortDescription;
  const detailDescription = body.detailDescription.trim();
  const originDescription = body.originDescription;
  if (originDescription.length > QR_ORIGIN_DOCUMENT_STORAGE_LIMIT) return null;
  if (new TextEncoder().encode(originDescription).byteLength > QR_ORIGIN_DOCUMENT_STORAGE_LIMIT) return null;
  const originDocument = decodeQrOriginDocument(originDescription);
  if (shortDescription.length > QR_MENU_SHORT_DESCRIPTION_LIMIT
    || detailDescription.length > QR_MENU_DETAIL_DESCRIPTION_LIMIT
    || originDocument.text.length > QR_MENU_ORIGIN_DESCRIPTION_LIMIT) return null;

  return { shortDescription, detailDescription, originDescription };
}

export function qrMenuDescriptionStatus(record: QrMenuDescriptionDraft) {
  const completed = [
    Boolean(record.shortDescription.trim()),
    Boolean(record.detailDescription.trim()),
    Boolean(decodeQrOriginDocument(record.originDescription).text.trim()),
  ].filter(Boolean).length;
  return completed === 0 ? "미작성" : completed === 3 ? "작성 완료" : "일부 작성";
}
