"use client";

import { useEffect, useState } from "react";
import { readJsonResponse } from "@/lib/api-response";
import type { PromotionRecord } from "@/lib/promotion-admin";
import type { PromotionRule } from "@/lib/promotion-engine";
import { PROMOTION_NAME_MAX_LENGTH, type PromotionNameTranslations } from "@/lib/promotion-name-localization";
import PromotionNameFields from "./PromotionNameFields";
import styles from "./promotions.module.css";

type Menu = { id: number; name: string; price: number; active: boolean };
type Form = {
  id: number | null; revision: number; name: string; menuId: string; kind: PromotionRule["kind"]; enabled: boolean;
  nameTranslations: PromotionNameTranslations; nameTranslationsRevision: number;
  always: boolean; startsAt: string; endsAt: string; buyQuantity: string; rewardQuantity: string; value: string;
};
type Result = { gross: number; discount: number; finalAmount: number };
type Preview = { request: string; result: Result; status: PromotionRecord["status"] } | { request: string; error: string };

const empty: Form = {
  id: null, revision: 1, name: "", menuId: "", kind: "N_PLUS_M", enabled: false, always: true,
  nameTranslations: {}, nameTranslationsRevision: 0,
  startsAt: "", endsAt: "", buyQuantity: "2", rewardQuantity: "1", value: "",
};
const types: Record<PromotionRule["kind"], string> = {
  N_PLUS_M: "N+M 수량 할인", AMOUNT: "정액 할인", PERCENT: "정률 할인", FIXED_PRICE: "행사가 지정",
};
const statusLabels: Record<PromotionRecord["status"], string> = {
  DISABLED: "사용 중지", SCHEDULED: "시작 예정", ENDED: "종료", ACTIVE: "진행 중",
  MENU_INACTIVE: "메뉴 사용 중지", PRICE_CHANGED: "변경된 정상가 확인 필요",
};
const statusStyles: Record<PromotionRecord["status"], string> = {
  ACTIVE: styles.active, SCHEDULED: styles.scheduled, ENDED: styles.ended, DISABLED: styles.disabled,
  MENU_INACTIVE: styles.warning, PRICE_CHANGED: styles.warning,
};
const number = (value: string) => value === "" ? null : Number(value);
const toKst = (value: string) => value ? `${value.length === 16 ? value + ":00" : value}+09:00` : null;
const won = (value: number) => `${value.toLocaleString("ko-KR")}원`;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "요청을 처리하지 못했습니다.";

function formPayload(form: Form) {
  return {
    name: form.name, menuId: number(form.menuId), kind: form.kind, enabled: form.enabled,
    startsAt: form.always ? null : toKst(form.startsAt), endsAt: form.always ? null : toKst(form.endsAt),
    buyQuantity: number(form.buyQuantity), rewardQuantity: number(form.rewardQuantity), value: number(form.value),
    revision: form.revision,
  };
}

function Period({ startsAt, endsAt }: Pick<PromotionRecord, "startsAt" | "endsAt">) {
  const start = startsAt?.slice(0, 19).replace("T", " ");
  const end = endsAt?.slice(0, 19).replace("T", " ");
  if (start && end) return <span className={styles.period}><span>{start}부터</span><span>{end}까지</span></span>;
  if (start) return <span>{start}부터</span>;
  if (end) return <span>{end}까지</span>;
  return <span>상시</span>;
}

function Status({ status }: { status: PromotionRecord["status"] }) {
  return <span className={`${styles.status} ${statusStyles[status]}`}>{statusLabels[status]}</span>;
}

function Toggle({ label, enabled, disabled, onChange }: { label: string; enabled: boolean; disabled: boolean; onChange: () => void }) {
  return <button type="button" role="switch" aria-label={label} aria-checked={enabled} disabled={disabled}
    className={styles.toggle} onClick={onChange}><span aria-hidden="true" /></button>;
}

export default function PromotionsClient({ initialPromotions, menus }: { initialPromotions: PromotionRecord[]; menus: Menu[] }) {
  const [items, setItems] = useState(initialPromotions);
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [quantity, setQuantity] = useState("3");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const selected = menus.find(menu => String(menu.id) === form?.menuId);

  // The preview endpoint validates the complete rule using the current menu price.
  let previewRequest = "";
  let previewHint = "행사 이름, 메뉴, 할인 조건을 입력하면 자동으로 계산됩니다.";
  if (form?.name.trim() && selected) {
    const count = number(quantity);
    if (count === null || !Number.isInteger(count) || count < 1 || count > 10000) {
      previewHint = "미리보기 수량은 1~10000 사이여야 합니다.";
    } else {
      previewRequest = JSON.stringify({ promotion: formPayload(form), quantity: count });
    }
  }

  useEffect(() => {
    if (!previewRequest) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/admin/promotions/preview", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: previewRequest, signal: controller.signal,
        });
        const body = await readJsonResponse(response, response.url, "행사 미리보기") as {
          success?: boolean; message?: string; result: Result; status: PromotionRecord["status"];
        };
        if (!response.ok || !body.success) throw new Error(body.message || "미리보기를 계산하지 못했습니다.");
        if (!controller.signal.aborted) setPreview({ request: previewRequest, result: body.result, status: body.status });
      } catch (reason) {
        if (!controller.signal.aborted) setPreview({ request: previewRequest, error: errorMessage(reason) });
      }
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [previewRequest, previewAttempt]);

  const currentPreview = previewRequest && preview?.request === previewRequest ? preview : null;
  const result = currentPreview && "result" in currentPreview ? currentPreview.result : null;
  const update = (patch: Partial<Form>) => {
    setForm(current => current ? { ...current, ...patch } : null);
    setPreview(null);
    setPreviewAttempt(value => value + 1);
  };
  const open = (next: Form) => { setForm(next); setPreview(null); setPreviewAttempt(value => value + 1); setError(""); setNotice(""); };
  const close = () => { setForm(null); setPreview(null); setError(""); };

  const save = async (id: number | null, data: unknown, message: string) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(id ? `/api/admin/promotions/${id}` : "/api/admin/promotions", {
        method: id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
      });
      const body = await readJsonResponse(response, response.url, "행사 저장") as {
        success?: boolean; message?: string; promotion: PromotionRecord;
      };
      if (!response.ok || !body.success) throw new Error(body.message || "저장하지 못했습니다.");
      setItems(current => current.some(item => item.id === body.promotion.id)
        ? current.map(item => item.id === body.promotion.id ? body.promotion : item)
        : [body.promotion, ...current]);
      close();
      setNotice(message);
    } catch (reason) { setError(errorMessage(reason)); }
    finally { setBusy(false); }
  };
  const togglePromotion = (item: PromotionRecord) => void save(item.id, { enabled: !item.enabled, revision: item.revision },
    item.enabled ? "행사를 중지했습니다." : "행사를 재개했습니다.");
  const edit = (item: PromotionRecord) => open({
    id: item.id, revision: item.revision, name: item.name, menuId: String(item.menuId), kind: item.kind, enabled: item.enabled,
    nameTranslations: item.nameTranslations ?? {}, nameTranslationsRevision: item.nameTranslationsRevision ?? 0,
    always: !item.startsAt && !item.endsAt, startsAt: item.startsAt?.slice(0, 19) ?? "", endsAt: item.endsAt?.slice(0, 19) ?? "",
    buyQuantity: String(item.buyQuantity ?? 2), rewardQuantity: String(item.rewardQuantity ?? 1), value: item.value == null ? "" : String(item.value),
  });
  const buy = number(form?.buyQuantity ?? "");
  const reward = number(form?.rewardQuantity ?? "");
  const validGroup = buy !== null && reward !== null && Number.isSafeInteger(buy) && Number.isSafeInteger(reward) && buy > 0 && reward > 0 && buy <= 100000 && reward <= 100000;

  return <div className={styles.page}>
    <div className={styles.heading}>
      <h1>행사 관리</h1>
      <button className={styles.primaryButton} disabled={busy} onClick={() => open({ ...empty })} type="button">행사 등록</button>
    </div>
    {error && !form && <p role="alert" className={styles.error}>{error}</p>}
    {notice && <p role="status" className={styles.notice}>{notice}</p>}
    <div className={styles.list}>
      <table className={styles.table} role="table" aria-label="행사 목록">
        <thead role="rowgroup"><tr role="row">
          {["행사 이름", "유형", "메뉴", "조건", "기간", "사용", "상태", "관리"].map(label => <th scope="col" role="columnheader" key={label}>{label}</th>)}
        </tr></thead>
        <tbody role="rowgroup">{items.map(item => <tr key={item.id} role="row">
          <td role="cell" data-label="행사 이름" className={styles.nameCell}>{item.name}</td>
          <td role="cell" data-label="유형">{types[item.kind]}</td>
          <td role="cell" data-label="메뉴">{item.menuName}</td>
          <td role="cell" data-label="조건" className={styles.conditionCell}>{item.kind === "N_PLUS_M" ? `${item.buyQuantity}+${item.rewardQuantity}` : item.kind === "PERCENT" ? `${item.value}%` : won(item.value!)}</td>
          <td role="cell" data-label="기간" className={styles.periodCell}><Period startsAt={item.startsAt} endsAt={item.endsAt} /></td>
          <td role="cell" data-label="사용" className={styles.toggleCell}><Toggle label={`${item.name} 사용`} enabled={item.enabled} disabled={busy || form !== null} onChange={() => togglePromotion(item)} /></td>
          <td role="cell" data-label="상태"><Status status={item.status} /></td>
          <td role="cell" data-label="관리" className={styles.manageCell}>
            <div className={styles.actions}>
              <button className={styles.rowButton} disabled={busy} onClick={() => edit(item)} type="button">수정</button>
              <button className={styles.rowButton} disabled={busy || form !== null} onClick={() => togglePromotion(item)} type="button">{item.enabled ? "중지" : "재개"}</button>
            </div>
          </td>
        </tr>)}</tbody>
      </table>
      {!items.length && <p className={styles.empty}>등록된 행사가 없습니다.</p>}
    </div>

    {form && <section className={styles.editor} aria-label="행사 설정">
      <header className={styles.editorHeader}>
        <h2>{form.id ? "행사 수정" : "행사 등록"}</h2>
        <div className={styles.enabledControl}><span>행사 사용</span><Toggle label="행사 사용" enabled={form.enabled} disabled={busy} onChange={() => update({ enabled: !form.enabled })} /></div>
      </header>
      <fieldset className={styles.editorFields} disabled={busy}>
        <section className={styles.group} aria-labelledby="promotion-basic-heading">
          <h3 id="promotion-basic-heading">기본 정보</h3>
          <div className={styles.fields}>
            <label className={styles.nameField}>행사 이름(한국어)<input value={form.name} maxLength={PROMOTION_NAME_MAX_LENGTH} required onChange={event => update({ name: event.target.value })} /></label>
            <label className={styles.typeField}>행사 유형<select value={form.kind} onChange={event => update({ kind: event.target.value as Form["kind"] })}>{Object.entries(types).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
          </div>
          <label className={styles.menuField}>적용 메뉴<select value={form.menuId} onChange={event => update({ menuId: event.target.value })}>
            <option value="">메뉴 선택</option>{menus.map(menu => <option key={menu.id} value={menu.id} disabled={!menu.active}>{menu.name} · {won(menu.price)}{menu.active ? "" : " (사용 중지)"}</option>)}
          </select></label>
          <PromotionNameFields key={form.id ?? "new"} value={form.nameTranslations} disabled={busy}
            onChange={nameTranslations => setForm(current => current ? { ...current, nameTranslations } : null)} />
        </section>

        <section className={styles.group} aria-labelledby="promotion-discount-heading">
          <h3 id="promotion-discount-heading">할인 조건</h3>
          {form.kind === "N_PLUS_M" ? <div className={styles.discountFields}>
            <div className={styles.quantityPair}>
              <label className={styles.numberField}>구매 수량 N<input type="number" min="1" max="100000" value={form.buyQuantity} onChange={event => update({ buyQuantity: event.target.value })} /></label>
              <span className={styles.plus} aria-hidden="true">+</span>
              <label className={styles.numberField}>할인 수량 M<input type="number" min="1" max="100000" value={form.rewardQuantity} onChange={event => update({ rewardQuantity: event.target.value })} /></label>
            </div>
            {validGroup ? <p className={styles.conditionSummary}><strong>{buy}+{reward} 행사</strong><span> / {buy + reward}개 구매 시 {reward}개 무료</span></p> : <p className={styles.help}>구매 수량과 할인 수량을 입력해 주세요.</p>}
          </div> : <label className={styles.valueField}>{form.kind === "PERCENT" ? "할인율 (%)" : form.kind === "AMOUNT" ? "개당 할인 금액 (원)" : "행사가 (원)"}
            <input type="number" min={form.kind === "FIXED_PRICE" ? 0 : 1} max={form.kind === "PERCENT" ? 100 : selected ? Math.min(selected.price, 4294967295) : undefined} value={form.value} onChange={event => update({ value: event.target.value })} />
          </label>}
          <p className={styles.help}>메뉴 정상가격 변경 시 할인 조건을 다시 확인해 주세요.</p>
        </section>

        <section className={styles.group} aria-labelledby="promotion-period-heading">
          <h3 id="promotion-period-heading">행사 기간</h3>
          <div className={styles.periodChoice} role="group" aria-label="행사 기간 유형">
            <label><input type="radio" name="promotion-period" checked={form.always} onChange={() => update({ always: true })} /> 상시 적용</label>
            <label><input type="radio" name="promotion-period" checked={!form.always} onChange={() => update({ always: false })} /> 기간 지정</label>
          </div>
          <div className={styles.fields}>
            <label className={styles.dateField}>시작일시<input type="datetime-local" step="1" disabled={form.always} value={form.always ? "" : form.startsAt} onChange={event => update({ startsAt: event.target.value })} /></label>
            <label className={styles.dateField}>종료일시<input type="datetime-local" step="1" disabled={form.always} value={form.always ? "" : form.endsAt} onChange={event => update({ endsAt: event.target.value })} /></label>
          </div>
          <p className={styles.help}>한국 시간 기준으로 시작 시각부터 적용되며 종료 시각에 끝납니다. 시작·종료를 모두 비우면 상시 적용됩니다.</p>
        </section>

        <section className={styles.group} aria-labelledby="promotion-preview-heading">
          <h3 id="promotion-preview-heading">할인 미리보기</h3>
          <div className={styles.previewInputs}>
            <div className={styles.priceField}><span>메뉴 정상가격</span><strong>{selected ? won(selected.price) : "—"}</strong></div>
            <label className={styles.previewQuantity}>미리보기 주문 수량<input type="number" min="1" max="10000" value={quantity} onChange={event => { setQuantity(event.target.value); setPreview(null); setPreviewAttempt(value => value + 1); }} /></label>
          </div>
          <div className={styles.previewBox} aria-live="polite" aria-busy={Boolean(previewRequest && !currentPreview)}>
            <dl className={styles.amounts} aria-label="행사 적용 시 예상 할인 금액">
              <div><dt>정상 금액</dt><dd data-preview="gross">{result ? won(result.gross) : "—"}</dd></div>
              <div><dt>할인 금액</dt><dd className={styles.discountAmount} data-preview="discount">{result ? `${result.discount > 0 ? "-" : ""}${won(result.discount)}` : "—"}</dd></div>
              <div className={styles.total}><dt>최종 결제금액</dt><dd data-preview="final">{result ? won(result.finalAmount) : "—"}</dd></div>
            </dl>
            {currentPreview && "status" in currentPreview ? <div className={styles.previewStatus}><span>행사 적용 시 예상 금액</span><Status status={currentPreview.status} /></div>
              : currentPreview && "error" in currentPreview ? <div className={styles.previewStatus}><p className={styles.error} role="alert">{currentPreview.error}</p><button type="button" className={styles.rowButton} onClick={() => { setPreview(null); setPreviewAttempt(value => value + 1); }}>다시 계산</button></div>
              : <p className={styles.help}>{previewRequest ? "할인 금액 계산 중…" : previewHint}</p>}
          </div>
        </section>
      </fieldset>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      <footer className={styles.editorFooter}>
        <button type="button" className={styles.button} disabled={busy} onClick={close}>닫기</button>
        <button type="button" className={styles.primaryButton} disabled={busy} onClick={() => void save(form.id, { ...formPayload(form), nameTranslations: form.nameTranslations, nameTranslationsRevision: form.nameTranslationsRevision }, "행사를 저장했습니다.")}>{form.id ? "저장" : "등록"}</button>
      </footer>
    </section>}
  </div>;
}
