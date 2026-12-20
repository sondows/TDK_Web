"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { languageTabs, TranslationFields } from "@/app/admin/(protected)/localization/TranslationPanel";
import { loadLocalization, MenuTranslationImportError, postLocalization, postMenuTranslationImport, saveMenuTranslationImport, saveMenuTranslations, type LocalizationDetail, type LocalizationRow, type MenuTranslationEdit, type MenuTranslationSaveResult } from "@/lib/localization-client";
import { MENU_TRANSLATION_IMPORT_TEMPLATE, MENU_TRANSLATION_IMPORT_TEMPLATE_ERROR, MENU_TRANSLATION_TEXT_LIMIT, isMenuTranslationLengthAllowed, parseMenuTranslationImport } from "@/lib/menu-translation-text";
import { decodeQrOriginDocument, encodeQrOriginDocument, parseQrOriginImport, splitQrOriginTranslationDocument } from "@/lib/qr-menu-description-model";
import { parseQrOriginClipboard } from "@/lib/qr-origin-clipboard";
import styles from "../admin.module.css";

const importLabels = {
  name: "제목불러오기",
  short: "간단설명불러오기",
  detail: "상세설명불러오기",
  origin: "원산지불러오기",
};
const fieldLabels = { name: "메뉴명", short: "간단설명", detail: "상세설명", origin: "원산지" };
const foreignLanguages = languageTabs.filter(language => language.id !== "ko");
const formatHint = "영어, 일본어, 중국어 간체, 중국어 번체 순서로 빈 줄을 넣어 4개 번역문을 입력해 주세요.";
const importErrors = {
  "invalid-format": formatHint,
  "default-template": MENU_TRANSLATION_IMPORT_TEMPLATE_ERROR,
  "multiline-name": "메뉴명 번역은 언어마다 한 줄로 입력해 주세요.",
  "too-long": `언어별 번역문은 ${MENU_TRANSLATION_TEXT_LIMIT.toLocaleString("ko-KR")}자 이내로 입력해 주세요.`,
};

type Props = { kind: "MENU"; id: number; name: string; field: keyof typeof importLabels; hidden: boolean }
  | { kind: "CATEGORY"; id: number; name: string; onClose: () => void };

export default function MenuTranslationEditor(props: Props) {
  const { kind, id } = props;
  const field = kind === "CATEGORY" ? "name" : props.field;
  const editorDialogRef = useRef<HTMLDialogElement>(null);
  const importDialogRef = useRef<HTMLDialogElement>(null);
  const savingLock = useRef(false);
  const editorTitleId = useId();
  const importTitleId = useId();
  const [detail, setDetail] = useState<LocalizationDetail | null>(null);
  const [drafts, setDrafts] = useState<string[]>([]);
  const [originEditorVersion, setOriginEditorVersion] = useState(0);
  const [loadingError, setLoadingError] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveResults, setSaveResults] = useState<MenuTranslationSaveResult[]>([]);
  const [importMessage, setImportMessage] = useState("");
  const [observedRows, setObservedRows] = useState<LocalizationRow[] | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [richPastedOrigin, setRichPastedOrigin] = useState<{ text: string; values: [string, string, string, string] } | null>(null);
  const [error, setError] = useState("");
  const [confirming, setConfirming] = useState(false);
  const importTitle = kind === "CATEGORY" ? "외국어 불러오기" : importLabels[field];
  const dialogTitle = kind === "MENU" ? `${props.name} 외국어 불러오기` : importTitle;
  const target = { kind, id, field };
  useLayoutEffect(() => {
    const dialog = editorDialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void loadLocalization("menu", { kind, id, field }, controller.signal).then(value => {
      if (controller.signal.aborted) return;
      setDetail(value);
      setDrafts(foreignLanguages.map((_, index) => value.translations[index]?.translatedText ?? ""));
    }).catch(reason => {
      if (!controller.signal.aborted) setLoadingError(reason instanceof Error ? reason.message : "번역을 불러오지 못했습니다.");
    });
    return () => controller.abort();
  }, [field, id, kind]);

  const displayText = (value: string) => field === "origin" ? decodeQrOriginDocument(value).text : value;
  const changed = drafts.map((text, index) => text !== (detail?.translations[index]?.translatedText ?? ""));
  const dirty = changed.some(Boolean);
  const pending: MenuTranslationEdit[] = foreignLanguages.flatMap((language, index) => {
    const baseline = detail?.translations[index];
    if (!baseline) return [];
    const text = drafts[index] ?? "";
    const visible = displayText(text);
    // Match the former save button's ability to confirm a legacy or stale translation.
    if (!(dirty ? changed[index] : kind === "MENU" && baseline.state !== "CURRENT" && baseline.sourceHash && visible.trim())) return [];
    const validationError = !visible.trim() ? "빈 번역은 저장할 수 없습니다. 기존 저장값을 유지했습니다."
      : !baseline.sourceHash ? "번역 원문을 먼저 저장해 주세요."
      : !isMenuTranslationLengthAllowed(text, visible) ? importErrors["too-long"] : undefined;
    return [{ index, locale: language.id, text, baseline, validationError }];
  });
  const failures = saveResults.filter(result => "error" in result).sort((a, b) => a.index - b.index);
  const savedCount = saveResults.length - failures.length;

  const save = async () => {
    if (!detail || !pending.length || savingLock.current) return;
    savingLock.current = true;
    setSaving(true);
    setSaveResults([]);
    setImportMessage("");
    try {
      const results = await saveMenuTranslations(pending,
        () => loadLocalization("menu", target), edit => postLocalization(target, edit));
      const verifiedRows = new Map(results.flatMap(result => "row" in result ? [[result.index, result.row] as const] : []));
      setDetail({
        ...detail,
        translations: detail.translations.map((row, index) => verifiedRows.get(index) ?? row),
      });
      setObservedRows(current => current?.map((row, index) => verifiedRows.get(index) ?? row) ?? null);
      setSaveResults(results);
    } finally {
      savingLock.current = false;
      setSaving(false);
    }
  };

  const apply = async () => {
    if (savingLock.current) return;
    const result = parseMenuTranslationImport(pastedText, kind === "MENU" && field === "name", { rejectDefaultLabels: true });
    if (result.status !== "ok") {
      setError(importErrors[result.status]);
      return;
    }
    if (!detail) {
      setError("번역 조회 또는 저장이 끝난 후 다시 적용해 주세요.");
      return;
    }
    const pastedRichValues = kind === "MENU" && field === "origin" && richPastedOrigin?.text === pastedText
      ? richPastedOrigin.values : null;
    const values = pastedRichValues ?? result.values.map(text => kind === "MENU" && field === "origin" ? parseQrOriginImport(text) : text);
    const richOriginUpdates = values.map(text => field === "origin" && decodeQrOriginDocument(text).text !== text);
    const draftUpdates = values.map((text, index) => richOriginUpdates[index]
      ? text !== (drafts[index] ?? "")
      : displayText(text) !== displayText(drafts[index] ?? ""));
    const hasExisting = drafts.some(text => displayText(text).trim()) ||
      detail.translations.some(row => displayText(row.translatedText ?? "").trim());
    const texts = values.map((text, index) => {
      const stored = detail.translations[index]?.translatedText ?? "";
      if (!draftUpdates[index]) return drafts[index];
      if (richOriginUpdates[index]) return stored === text ? stored : text;
      return displayText(stored) === text ? stored : text;
    });
    const storedUpdates = kind === "MENU" && texts.some((text, index) => text !== (detail.translations[index]?.translatedText ?? ""));
    if (!confirming && (draftUpdates.some(Boolean) || storedUpdates) && hasExisting) {
      setConfirming(true);
      return;
    }

    if (kind === "MENU") {
      const edits = foreignLanguages.map((language, index): MenuTranslationEdit => ({
        index, locale: language.id, text: texts[index], baseline: detail.translations[index],
        validationError: !detail.translations[index]?.sourceHash ? "번역 원문을 먼저 저장해 주세요." : undefined,
      }));
      savingLock.current = true;
      setSaving(true);
      setError("");
      setSaveResults([]);
      setImportMessage("");
      try {
        const result = await saveMenuTranslationImport(edits, () => loadLocalization("menu", target), changes => postMenuTranslationImport(target, changes));
        setDetail(result.detail);
        setObservedRows(null);
        setDrafts(result.detail.translations.map(row => row.translatedText ?? ""));
        if (field === "origin") setOriginEditorVersion(current => current + 1);
        setImportMessage(result.saved ? "4개 언어 번역을 저장했습니다." : "4개 언어 번역이 이미 저장되어 있습니다.");
        importDialogRef.current?.close();
      } catch (reason) {
        if (reason instanceof MenuTranslationImportError && reason.latest) setObservedRows(reason.latest.translations);
        setError(reason instanceof Error ? reason.message : "번역을 저장하지 못했습니다.");
        setConfirming(false);
      } finally {
        savingLock.current = false;
        setSaving(false);
      }
      return;
    }

    if (draftUpdates.some(Boolean)) {
      setDrafts(current => current.map((text, index) => draftUpdates[index] ? values[index] : text));
      setSaveResults([]);
      if (field === "origin") setOriginEditorVersion(current => current + 1);
    }
    importDialogRef.current?.close();
  };

  const inputs = <>
    <button className="min-h-11 rounded-lg bg-slate-100 px-3 text-sm font-bold text-slate-700 disabled:opacity-50" disabled={!detail || saving} onClick={() => {
      setPastedText("");
      setRichPastedOrigin(null);
      setError("");
      setConfirming(false);
      importDialogRef.current?.showModal();
      requestAnimationFrame(() => {
        const dialog = importDialogRef.current;
        if (dialog?.open) dialog.querySelector("textarea")?.focus({ preventScroll: true });
      });
    }} type="button">{importTitle}</button>
    {foreignLanguages.map((language, index) => <TranslationFields
      key={language.id} target={target} title={language.label} row={observedRows?.[index] ?? detail?.translations[index]}
      text={drafts[index] ?? ""} disabled={!detail || saving} originEditorKey={originEditorVersion} multilineName={kind === "CATEGORY"}
      onChange={text => setDrafts(current => current.map((draft, localeIndex) => localeIndex === index ? text : draft))}
    />)}
  </>;
  const saveButton = <button type="button" className="min-h-11 rounded-lg bg-blue-700 px-3 text-sm font-bold text-white disabled:opacity-50"
    disabled={saving || !pending.length} onClick={() => void save()}>{saving ? "저장 중…" : "전체 번역 저장"}</button>;
  const feedback = <>
    {loadingError && <p role="alert" className="text-sm text-red-700">{loadingError}</p>}
    {importMessage && <p role="status" className="text-sm">{importMessage}</p>}
    {saveResults.length > 0 && (failures.length ? <div role="alert" className="space-y-1 text-sm text-red-700">
      <p>{savedCount > 0 ? `${savedCount}개 언어 저장을 확인했습니다. 다음 언어는 저장을 완료하지 못했습니다.` : "번역 저장을 완료하지 못했습니다."}</p>
      <ul className="space-y-1">{failures.map(({ index, error }) => <li key={index}>{foreignLanguages[index].label} · {error}</li>)}</ul>
    </div> : <p role="status" className="text-sm">{savedCount}개 언어 번역을 저장했습니다.</p>)}
  </>;

  return <>
    {kind === "CATEGORY"
      ? <dialog aria-labelledby={editorTitleId} className={styles.customerModal} ref={editorDialogRef}
          data-translation-dirty={dirty || saving ? "true" : undefined}
          onCancel={event => { if (savingLock.current) event.preventDefault(); }} onClose={props.onClose}>
          <header className={styles.customerModalHeader}><h2 id={editorTitleId}>분류명 외국어 등록</h2></header>
          <div className="space-y-3 p-4">
            <p className="break-words rounded-lg bg-slate-50 p-3 text-sm"><strong className="mr-2">한국어 분류명</strong>{detail?.korean ?? props.name}</p>
            {inputs}
            {feedback}
          </div>
          <div className={styles.customerModalFooter}>
            <button className={styles.customerCancelButton} disabled={saving}
              onClick={() => { if (!savingLock.current) editorDialogRef.current?.close(); }} type="button">취소</button>
            {saveButton}
          </div>
        </dialog>
      : <div className="space-y-3" hidden={props.hidden} data-translation-dirty={dirty || saving ? "true" : undefined}>
          {inputs}
          <div className="flex justify-end">{saveButton}</div>
          {feedback}
        </div>}
    <dialog aria-labelledby={importTitleId} className={styles.customerModal} ref={importDialogRef} onCancel={event => { if (savingLock.current) event.preventDefault(); }}>
      <header className={`${styles.customerModalHeader}${kind === "MENU" ? ` ${styles.menuTranslationImportHeader}` : ""}`}><h2 id={importTitleId}>{dialogTitle}</h2></header>
      <form onSubmit={event => { event.preventDefault(); void apply(); }} aria-busy={saving}>
        <div className="space-y-2 p-4">
          {kind === "MENU" && <p className="text-sm text-slate-600">{fieldLabels[field]}</p>}
          {confirming ? <p role="alert" className="text-sm">기존 번역 내용이 변경됩니다.{kind === "MENU" ? <br /> : " "}새 번역으로 적용하시겠습니까?</p> :
            <textarea aria-label="번역문 붙여넣기" aria-invalid={Boolean(error)}
            className="h-[min(40dvh,18rem)] w-full resize-y rounded-xl border border-slate-300 p-3 text-base leading-6"
            disabled={saving} onChange={event => { setPastedText(event.target.value); setRichPastedOrigin(null); setError(""); }}
            onPaste={event => {
              if (kind !== "MENU" || field !== "origin") return;
              const html = event.clipboardData.getData("text/html");
              const plain = event.clipboardData.getData("text/plain");
              const document = parseQrOriginClipboard(html, plain);
              if (!document.boldRanges.length) return;
              const blocks = splitQrOriginTranslationDocument(document);
              if (!blocks) return;
              event.preventDefault();
              const text = document.text;
              setPastedText(text);
              setRichPastedOrigin({ text, values: blocks.map(encodeQrOriginDocument) as [string, string, string, string] });
              setError("");
            }} placeholder={MENU_TRANSLATION_IMPORT_TEMPLATE} value={pastedText} />}
          {error && <p className="text-sm text-red-700" role="alert">{error}</p>}
        </div>
        <div className={styles.customerModalFooter}>
          <button className={styles.customerCancelButton} disabled={saving} onClick={() => {
            if (savingLock.current) return;
            if (confirming) setConfirming(false);
            else importDialogRef.current?.close();
          }} type="button">취소</button>
          <button className={styles.customerSubmitButton} disabled={saving} type="submit">{saving ? "저장 중…" : confirming ? "확인" : "적용"}</button>
        </div>
      </form>
    </dialog>
  </>;
}
