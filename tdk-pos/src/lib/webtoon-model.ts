import { createHash } from "node:crypto";

export const WEBTOON_FOREIGN_LOCALES = ["en", "ja", "zh-CN", "zh-TW"] as const;
export const WEBTOON_LOCALES = ["ko", ...WEBTOON_FOREIGN_LOCALES] as const;
export type WebtoonLocale = typeof WEBTOON_LOCALES[number];
export type WebtoonForeignLocale = typeof WEBTOON_FOREIGN_LOCALES[number];
export type WebtoonOverlay = {
  id: string;
  kind: "CAPTION" | "BUBBLE";
  textKo: string;
  x: number;
  y: number;
  width: number;
  fontSize: number;
  align: "left" | "center" | "right";
  color: string;
  bubbleEnabled: boolean;
  bubbleColor: string;
};
export type CaptionPoint = { x: number; y: number };
export type WebtoonCaptionBox = { x: number; y: number; width: number; height: number; fontSize: number; bold: boolean; color: string; points?: CaptionPoint[] };
export type WebtoonPanel = { id: string; assetId: string; overlays: WebtoonOverlay[]; captionKo?: string; captionBox?: WebtoonCaptionBox };
export type WebtoonTextTranslation = { text: string; sourceHash: string | null };
export type WebtoonTranslations = {
  title?: Partial<Record<WebtoonForeignLocale, WebtoonTextTranslation>>;
  overlays?: Record<string, Partial<Record<WebtoonForeignLocale, WebtoonTextTranslation>>>;
  captions?: Record<string, Partial<Record<WebtoonForeignLocale, WebtoonTextTranslation>>>;
};
export type WebtoonDisplayTranslations = Partial<Record<WebtoonForeignLocale, WebtoonTextTranslation>>;
export type TranslationState = "UNTRANSLATED" | "CURRENT" | "STALE" | "INVALID";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;
const HEX_COLOR = /^#[0-9a-f]{6}$/i;
const CONTROL_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isText(value: unknown, maxBytes: number): value is string {
  return typeof value === "string" && new TextEncoder().encode(value).length <= maxBytes && !CONTROL_CHARS.test(value);
}

function finiteRange(value: unknown, min: number, max: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
}

function validCaptionPoints(value: unknown): value is CaptionPoint[] {
  if (!Array.isArray(value) || value.length !== 8 || value.some(point => !isRecord(point) || !finiteRange(point.x, 0, 100) || !finiteRange(point.y, 0, 100))) return false;
  let area2 = 0;
  for (let i = 0; i < 8; i++) {
    const current = value[i] as CaptionPoint, next = value[(i + 1) % 8] as CaptionPoint, following = value[(i + 2) % 8] as CaptionPoint;
    if (Math.hypot(next.x - current.x, next.y - current.y) < 0.35) return false;
    area2 += current.x * next.y - next.x * current.y;
    if ((next.x - current.x) * (following.y - next.y) - (next.y - current.y) * (following.x - next.x) < -0.05) return false;
  }
  const turn = (p: CaptionPoint, q: CaptionPoint, r: CaptionPoint) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  for (let i = 0; i < 8; i++) for (let j = i + 2; j < 8; j++) {
    if (i === 0 && j === 7) continue;
    const a = value[i] as CaptionPoint, b = value[(i + 1) % 8] as CaptionPoint, c = value[j] as CaptionPoint, d = value[(j + 1) % 8] as CaptionPoint;
    if (turn(a, b, c) * turn(a, b, d) < -0.0001 && turn(c, d, a) * turn(c, d, b) < -0.0001) return false;
  }
  return area2 / 2 >= 10;
}

export function isWebtoonSlug(value: unknown): value is string {
  return typeof value === "string" && value.length <= 80 && SLUG.test(value);
}

export function isWebtoonAssetId(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

export function webtoonSourceHash(source: string): string {
  return createHash("sha256").update(source.replace(/\r\n?/g, "\n").trim(), "utf8").digest("hex");
}

export function webtoonTranslationState(source: string, value: unknown, sourceHash: unknown): TranslationState {
  if (value == null || value === "") return "UNTRANSLATED";
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/.test(String(sourceHash ?? ""))) return "INVALID";
  return sourceHash === webtoonSourceHash(source) ? "CURRENT" : "STALE";
}

export function resolveWebtoonText(source: string, translation: WebtoonTextTranslation | undefined): string {
  return translation && webtoonTranslationState(source, translation.text, translation.sourceHash) === "CURRENT" ? translation.text : source;
}

export function parseWebtoonContent(value: unknown): WebtoonPanel[] | null {
  let parsed = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value) as unknown; } catch { return null; }
  }
  if (!Array.isArray(parsed)) return null;
  const panelIds = new Set<string>();
  const overlayIds = new Set<string>();
  const panels: WebtoonPanel[] = [];
  for (const item of parsed) {
    if (!isRecord(item) || !isWebtoonAssetId(item.id) || !isWebtoonAssetId(item.assetId) || !Array.isArray(item.overlays) || panelIds.has(item.id)) return null;
    if (item.captionKo !== undefined && !isText(item.captionKo, 6000)) return null;
    let captionBox: WebtoonCaptionBox | undefined;
    if (item.captionBox !== undefined) {
      const box = item.captionBox;
      if (!isRecord(box) || !finiteRange(box.x, 0, 100) || !finiteRange(box.y, 0, 100)
        || !finiteRange(box.width, 5, 100) || !finiteRange(box.height, 2, 100)
        || box.x + box.width > 100 || box.y + box.height > 100 || !finiteRange(box.fontSize, 1, 16)
        || typeof box.bold !== "boolean" || typeof box.color !== "string" || !HEX_COLOR.test(box.color)) return null;
      let points: CaptionPoint[] | undefined;
      if (box.points !== undefined) {
        if (!validCaptionPoints(box.points)) return null;
        const xs = box.points.map(point => point.x), ys = box.points.map(point => point.y);
        const x = Math.min(...xs), y = Math.min(...ys), width = Math.max(...xs) - x, height = Math.max(...ys) - y;
        const bounds = { x, y, width, height };
        if (Math.abs(bounds.x - box.x) > 0.01 || Math.abs(bounds.y - box.y) > 0.01
          || Math.abs(bounds.width - box.width) > 0.01 || Math.abs(bounds.height - box.height) > 0.01) return null;
        points = box.points.map(point => ({ x: point.x, y: point.y }));
      }
      captionBox = { x: box.x, y: box.y, width: box.width, height: box.height, fontSize: box.fontSize, bold: box.bold, color: box.color, ...(points ? { points } : {}) };
    }
    panelIds.add(item.id);
    const overlays: WebtoonOverlay[] = [];
    for (const raw of item.overlays) {
      if (!isRecord(raw) || !isWebtoonAssetId(raw.id) || overlayIds.has(raw.id)
        || (raw.kind !== "CAPTION" && raw.kind !== "BUBBLE") || !isText(raw.textKo, 6000)
        || !finiteRange(raw.x, 0, 100) || !finiteRange(raw.y, 0, 100) || !finiteRange(raw.width, 5, 100)
        || raw.x + raw.width > 100 || !finiteRange(raw.fontSize, 1, 16)
        || (raw.align !== "left" && raw.align !== "center" && raw.align !== "right")
        || typeof raw.bubbleEnabled !== "boolean" || typeof raw.color !== "string" || !HEX_COLOR.test(raw.color)
        || typeof raw.bubbleColor !== "string" || !/^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/i.test(raw.bubbleColor)) return null;
      overlayIds.add(raw.id);
      overlays.push({ id: raw.id, kind: raw.kind, textKo: raw.textKo, x: raw.x, y: raw.y, width: raw.width,
        fontSize: raw.fontSize, align: raw.align, color: raw.color, bubbleEnabled: raw.bubbleEnabled, bubbleColor: raw.bubbleColor });
    }
    panels.push({ id: item.id, assetId: item.assetId, overlays, ...(typeof item.captionKo === "string" ? { captionKo: item.captionKo } : {}), ...(captionBox ? { captionBox } : {}) });
  }
  return panels;
}

function parseTranslation(value: unknown): WebtoonTextTranslation | null {
  if (!isRecord(value) || !isText(value.text, 12000)) return null;
  const sourceHash = value.sourceHash;
  if (sourceHash !== null && (typeof sourceHash !== "string" || !/^[a-f0-9]{64}$/.test(sourceHash))) return null;
  return { text: value.text, sourceHash };
}

export function parseWebtoonTranslations(value: unknown): WebtoonTranslations | null {
  let parsed = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value) as unknown; } catch { return null; }
  }
  if (!isRecord(parsed) || Object.keys(parsed).some(key => key !== "title" && key !== "overlays" && key !== "captions")) return null;
  const result: WebtoonTranslations = { title: {}, overlays: {}, captions: {} };
  const title = parsed.title;
  if (title !== undefined) {
    if (!isRecord(title) || Object.keys(title).some(key => !(WEBTOON_FOREIGN_LOCALES as readonly string[]).includes(key))) return null;
    for (const locale of WEBTOON_FOREIGN_LOCALES) {
      if (title[locale] === undefined) continue;
      const translation = parseTranslation(title[locale]);
      if (!translation) return null;
      result.title![locale] = translation;
    }
  }
  for (const field of ["overlays", "captions"] as const) {
    const entries = parsed[field];
    if (entries === undefined) continue;
    if (!isRecord(entries)) return null;
    for (const [overlayId, rawLocales] of Object.entries(entries)) {
      if (!isWebtoonAssetId(overlayId) || !isRecord(rawLocales)
        || Object.keys(rawLocales).some(key => !(WEBTOON_FOREIGN_LOCALES as readonly string[]).includes(key))) return null;
      const localeTranslations: Partial<Record<WebtoonForeignLocale, WebtoonTextTranslation>> = {};
      for (const locale of WEBTOON_FOREIGN_LOCALES) {
        if (rawLocales[locale] === undefined) continue;
        const translation = parseTranslation(rawLocales[locale]);
        if (!translation) return null;
        localeTranslations[locale] = translation;
      }
      result[field]![overlayId] = localeTranslations;
    }
  }
  return result;
}

export function parseWebtoonDisplayTranslations(value: unknown): WebtoonDisplayTranslations | null {
  let parsed = value;
  if (typeof value === "string") {
    try { parsed = JSON.parse(value) as unknown; } catch { return null; }
  }
  if (!isRecord(parsed) || Object.keys(parsed).some(key => !(WEBTOON_FOREIGN_LOCALES as readonly string[]).includes(key))) return null;
  const result: WebtoonDisplayTranslations = {};
  for (const locale of WEBTOON_FOREIGN_LOCALES) {
    if (parsed[locale] === undefined) continue;
    const translation = parseTranslation(parsed[locale]);
    if (!translation) return null;
    result[locale] = translation;
  }
  return result;
}

export function moveWebtoonItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex) || fromIndex < 0 || toIndex < 0 || fromIndex >= items.length || toIndex >= items.length) return [...items];
  const result = [...items];
  const [item] = result.splice(fromIndex, 1);
  result.splice(toIndex, 0, item);
  return result;
}

export function isWebtoonDisplayColumns(value: unknown): value is 1 | 2 {
  return value === 1 || value === 2;
}

export function isWebtoonLocale(value: unknown): value is WebtoonLocale {
  return typeof value === "string" && (WEBTOON_LOCALES as readonly string[]).includes(value);
}

export function canAccessWebtoonImage(input: { publicEnabled: boolean; qrEnabled: boolean; hasQrSession: boolean; isAdmin: boolean }): boolean {
  return input.publicEnabled || (input.qrEnabled && input.hasQrSession) || input.isAdmin;
}
