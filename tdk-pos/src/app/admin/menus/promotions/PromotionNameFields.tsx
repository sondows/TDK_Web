"use client";

import { useId, useRef, useState } from "react";
import { MENU_TRANSLATION_IMPORT_TEMPLATE, MENU_TRANSLATION_IMPORT_TEMPLATE_ERROR } from "@/lib/menu-translation-text";
import { parsePromotionNameImport, PROMOTION_NAME_LOCALES, PROMOTION_NAME_MAX_LENGTH, type PromotionNameLocale, type PromotionNameTranslations } from "@/lib/promotion-name-localization";
import styles from "./promotions.module.css";

const labels: Record<PromotionNameLocale, string> = { en: "영어", ja: "일본어", "zh-CN": "중국어 간체", "zh-TW": "중국어 번체" };
const hint = "영어, 일본어, 중국어 간체, 중국어 번체 순서로 빈 줄을 넣어 4개의 행사 이름을 입력해 주세요.";

export default function PromotionNameFields({ value, disabled, onChange }: {
  value: PromotionNameTranslations; disabled: boolean; onChange: (value: PromotionNameTranslations) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [pasted, setPasted] = useState("");
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<PromotionNameTranslations | null>(null);
  const open = () => {
    setPasted(""); setError(""); setConfirmation(null);
    dialog.current?.showModal();
    requestAnimationFrame(() => {
      if (dialog.current?.open) dialog.current.querySelector("textarea")?.focus({ preventScroll: true });
    });
  };
  const finish = (translations: PromotionNameTranslations) => {
    onChange(translations);
    dialog.current?.close();
  };
  const apply = () => {
    if (confirmation) { finish(confirmation); return; }
    const parsed = parsePromotionNameImport(pasted);
    if (parsed.status !== "ok") {
      setError(parsed.status === "default-template" ? MENU_TRANSLATION_IMPORT_TEMPLATE_ERROR
        : parsed.status === "invalid-format" ? hint : parsed.status === "multiline-name" ? "행사 이름은 언어마다 한 줄로 입력해 주세요." : `행사 이름은 언어마다 ${PROMOTION_NAME_MAX_LENGTH}자 이내의 한 줄로 입력해 주세요.`);
      return;
    }
    if (PROMOTION_NAME_LOCALES.some(locale => value[locale]?.trim() && value[locale]?.trim() !== parsed.translations[locale])) {
      setConfirmation(parsed.translations);
      setError("");
      return;
    }
    finish(parsed.translations);
  };

  return <div className={styles.foreignNames}>
    <div className={styles.foreignHeading}>
      <h4>외국어 행사 이름 <span>(선택)</span></h4>
      <button className={styles.rowButton} type="button" disabled={disabled} onClick={open}>행사이름 불러오기</button>
    </div>
    <div className={styles.foreignGrid}>
      {PROMOTION_NAME_LOCALES.map(locale => <label key={locale}>{labels[locale]}<input maxLength={PROMOTION_NAME_MAX_LENGTH}
        aria-label={`${labels[locale]} 행사 이름`} disabled={disabled} value={value[locale] ?? ""} onChange={event => onChange({ ...value, [locale]: event.target.value })} /></label>)}
    </div>
    <dialog ref={dialog} aria-labelledby={title} className={styles.importDialog}>
      <div className={styles.importHeader}><h3 id={title}>행사이름 불러오기</h3></div>
      <div className={styles.importBody}>
        {confirmation ? <p role="alert">기존 외국어 행사 이름을 새 이름으로 덮어쓰시겠습니까?</p> : <>
          <p className={styles.help}>{hint}</p>
          <textarea aria-label="외국어 행사 이름 붙여넣기" aria-invalid={Boolean(error)} value={pasted} onChange={event => { setPasted(event.target.value); setError(""); }}
            placeholder={MENU_TRANSLATION_IMPORT_TEMPLATE} />
        </>}
        {error && <p className={styles.error} role="alert">{error}</p>}
      </div>
      <div className={styles.importFooter}>
        <button type="button" className={styles.button} onClick={() => { if (confirmation) setConfirmation(null); else dialog.current?.close(); }}>취소</button>
        <button type="button" className={styles.primaryButton} disabled={disabled} onClick={apply}>{confirmation ? "덮어쓰기" : "적용"}</button>
      </div>
    </dialog>
  </div>;
}
