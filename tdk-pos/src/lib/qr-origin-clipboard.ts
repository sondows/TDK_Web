import { normalizeQrOriginDocument, parseQrOriginPastedText, type QrOriginDocument, type QrOriginBoldRange } from "@/lib/qr-menu-description-model";

const ignoredElements = new Set(["SCRIPT", "STYLE", "TEMPLATE", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH"]);
const blockElements = new Set(["ADDRESS", "ARTICLE", "BLOCKQUOTE", "DIV", "FIGCAPTION", "FIGURE", "H1", "H2", "H3", "H4", "H5", "H6", "LI", "P", "PRE", "SECTION"]);

function isBoldWeight(value: string) {
  const weight = value.trim().toLowerCase();
  if (weight === "bold" || weight === "bolder") return true;
  const numeric = Number(weight);
  return Number.isFinite(numeric) && numeric >= 600;
}

export function isQrOriginElementBold(element: HTMLElement | null) {
  for (let current = element; current; current = current.parentElement) {
    if (current.tagName === "B" || current.tagName === "STRONG" || isBoldWeight(current.style.fontWeight)) return true;
  }
  return false;
}

function appendWithRanges(target: { text: string; boldRanges: QrOriginBoldRange[] }, value: string, bold: boolean) {
  if (!value) return;
  const start = target.text.length;
  target.text += value;
  if (bold) target.boldRanges.push([start, target.text.length]);
}

/** Parse inert clipboard markup into plain text and bold ranges; no clipboard HTML is inserted into the live DOM. */
export function parseQrOriginHtmlClipboard(html: string): QrOriginDocument {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const result: QrOriginDocument = { text: "", boldRanges: [] };
  const visit = (node: Node, inheritedBold = false) => {
    if (node.nodeType === Node.TEXT_NODE) {
      appendWithRanges(result, node.nodeValue ?? "", inheritedBold);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    if (ignoredElements.has(element.tagName)) return;
    if (element.tagName === "BR") {
      appendWithRanges(result, "\n", inheritedBold);
      return;
    }
    const block = blockElements.has(element.tagName);
    if (block && result.text && !result.text.endsWith("\n")) appendWithRanges(result, "\n", false);
    const inlineBold = isQrOriginElementBold(element);
    for (const child of [...element.childNodes]) visit(child, inheritedBold || inlineBold);
    if (block && element.nextSibling && !result.text.endsWith("\n")) appendWithRanges(result, "\n", false);
  };
  for (const child of [...parsed.body.childNodes]) visit(child);
  return normalizeQrOriginDocument(result);
}

/** Prefer real HTML bold formatting; preserve the clipboard plain text's exact line breaks when ranges can be aligned. */
export function parseQrOriginClipboard(html: string, plain: string): QrOriginDocument {
  const parsedPlain = normalizeQrOriginDocument(parseQrOriginPastedText(plain));
  if (html.trim()) {
    const formatted = parseQrOriginHtmlClipboard(html);
    if (formatted.boldRanges.length) {
      let cursor = 0;
      const aligned = formatted.boldRanges.map(([start, end]) => {
        const boldText = formatted.text.slice(start, end);
        const found = parsedPlain.text.indexOf(boldText, cursor);
        if (found < 0) return null;
        cursor = found + boldText.length;
        return [found, cursor] as QrOriginBoldRange;
      });
      if (aligned.every((range): range is QrOriginBoldRange => range !== null)) {
        return { text: parsedPlain.text, boldRanges: normalizeQrOriginDocument({
          text: parsedPlain.text,
          boldRanges: [...parsedPlain.boldRanges, ...aligned],
        }).boldRanges };
      }
      return formatted;
    }
  }
  return parsedPlain;
}
