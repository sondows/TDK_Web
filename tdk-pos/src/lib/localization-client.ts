export type LocalizationLocale = "en" | "ja" | "zh-CN" | "zh-TW";
export type LocalizationTarget = { kind: "MENU" | "CATEGORY" | "GROUP" | "OPTION" | "ORIGIN" | "KNOWLEDGE"; id: number; field: string };
export type LocalizationRow = { translatedText: string | null; sourceHash: string | null; state: string; revision?: number };
export type LocalizationDetail = { target: LocalizationTarget; korean: string | null; foreign: string | null; translations: LocalizationRow[] };

export async function loadLocalization(section: string, target: LocalizationTarget, signal?: AbortSignal): Promise<LocalizationDetail> {
  const params = new URLSearchParams({ section, kind: target.kind, id: String(target.id), field: target.field });
  const response = await fetch(`/api/admin/localization?${params}`, { cache: "no-store", signal });
  const detail = await response.json();
  if (!response.ok || !detail?.success || !Array.isArray(detail.translations)) throw new Error(detail?.message || "번역을 불러오지 못했습니다.");
  return detail;
}

type TranslationWrite = { locale: LocalizationLocale; text: string; baseline: LocalizationRow };

export async function postLocalization(target: LocalizationTarget, { locale, text, baseline }: TranslationWrite): Promise<void> {
  const response = await fetch("/api/admin/localization", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "translation", target, locale, text, sourceHash: baseline.sourceHash,
      revision: baseline.revision ?? 0, expectedText: baseline.translatedText ?? null }),
  });
  const result = await response.json();
  if (!response.ok || !result?.success) throw new Error(result?.message || "번역을 저장하지 못했습니다.");
}

export type MenuTranslationEdit = TranslationWrite & { index: number; validationError?: string };
export type MenuTranslationSaveResult = { index: number; row: LocalizationRow } | { index: number; error: string };
const message = (error: unknown) => error instanceof Error ? error.message : "번역을 저장하지 못했습니다.";

function matchesSaved(edit: MenuTranslationEdit, row: LocalizationRow): boolean {
  return row.state === "CURRENT" && row.sourceHash === edit.baseline.sourceHash && row.translatedText === edit.text;
}

export async function postMenuTranslationImport(target: LocalizationTarget, edits: MenuTranslationEdit[]): Promise<void> {
  const response = await fetch("/api/admin/localization", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "menu-translation-import", target, translations: edits.map(({ locale, text, baseline }) => ({
      locale, text, sourceHash: baseline.sourceHash, expectedText: baseline.translatedText ?? null,
    })) }),
  });
  const result = await response.json();
  if (!response.ok || !result?.success) throw new Error(result?.message || "번역을 저장하지 못했습니다.");
}

export class MenuTranslationImportError extends Error {
  readonly latest?: LocalizationDetail;
  constructor(message: string, latest?: LocalizationDetail) {
    super(message);
    this.latest = latest;
  }
}

/** The batch endpoint commits all four languages together. Confirm the entire saved field with a fresh read. */
export async function saveMenuTranslationImport(
  edits: MenuTranslationEdit[],
  load: () => Promise<LocalizationDetail>,
  write: (edits: MenuTranslationEdit[]) => Promise<void>,
): Promise<{ detail: LocalizationDetail; saved: boolean }> {
  const validationError = edits.find(edit => edit.validationError)?.validationError;
  if (validationError) throw new MenuTranslationImportError(validationError);
  const before = await load();
  const allSaved = (detail: LocalizationDetail) => edits.every(edit => {
    const row = detail.translations[edit.index];
    return row && matchesSaved(edit, row);
  });
  if (allSaved(before)) return { detail: before, saved: false };
  if (edits.some(edit => {
    const row = before.translations[edit.index];
    return !row || (!matchesSaved(edit, row) && (row.sourceHash !== edit.baseline.sourceHash || row.translatedText !== edit.baseline.translatedText));
  })) throw new MenuTranslationImportError("원문 또는 번역이 변경되었습니다. 입력 내용을 보관하고 다시 불러오세요.", before);

  let writeError: string | undefined;
  try { await write(edits); } catch (error) { writeError = message(error); }
  let after: LocalizationDetail;
  try { after = await load(); }
  catch (error) { throw new MenuTranslationImportError(`${writeError || message(error)} · 저장 여부 재확인 실패`); }
  if (!allSaved(after)) throw new MenuTranslationImportError(writeError || "재조회 결과가 입력값과 일치하지 않습니다.", after);
  return { detail: after, saved: true };
}

/** A POST can commit even if its response is lost. Only a fresh read confirms a write. */
export async function saveMenuTranslations(
  edits: MenuTranslationEdit[],
  load: () => Promise<LocalizationDetail>,
  write: (edit: MenuTranslationEdit) => Promise<void>,
): Promise<MenuTranslationSaveResult[]> {
  const results: MenuTranslationSaveResult[] = [];
  const candidates = edits.filter(edit => {
    if (!edit.validationError) return true;
    results.push({ index: edit.index, error: edit.validationError });
    return false;
  });
  if (!candidates.length) return results;

  let before: LocalizationDetail;
  try {
    before = await load();
  } catch (error) {
    return [...results, ...candidates.map(({ index }) => ({ index, error: `저장 전 확인 실패 (${message(error)})` }))];
  }

  const attempted: { edit: MenuTranslationEdit; error?: string }[] = [];
  for (const edit of candidates) {
    const row = before.translations[edit.index];
    if (row && matchesSaved(edit, row)) {
      results.push({ index: edit.index, row });
    } else if (!row || row.sourceHash !== edit.baseline.sourceHash || row.translatedText !== edit.baseline.translatedText) {
      results.push({ index: edit.index, error: "원문 또는 번역이 변경되었습니다. 입력 내용을 보관하고 다시 불러오세요." });
    } else {
      try {
        await write(edit);
        attempted.push({ edit });
      } catch (error) {
        attempted.push({ edit, error: message(error) });
      }
    }
  }
  if (!attempted.length) return results;

  let after: LocalizationDetail;
  try {
    after = await load();
  } catch (error) {
    return [...results, ...attempted.map(({ edit, error: reason }) => ({
      index: edit.index, error: reason ? `${reason} · 저장 여부 재확인 실패` : `저장 후 재조회 실패 (${message(error)})`,
    }))];
  }
  for (const { edit, error } of attempted) {
    const row = after.translations[edit.index];
    results.push(row && matchesSaved(edit, row)
      ? { index: edit.index, row }
      : { index: edit.index, error: error || "재조회 결과가 입력값과 일치하지 않습니다." });
  }
  return results;
}
