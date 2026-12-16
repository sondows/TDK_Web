export const QR_LABEL_BATCH_MAX = 25;

export type QrLabelPrintItem = {
  qrCodeId: number;
  managementNumber: string;
  targetType: string;
  status: string;
  tableNo: string | null;
  preparationTableNo: string | null;
  qrDataUrl: string;
};

export function qrLabelSortTableNo(item: Pick<QrLabelPrintItem, "tableNo" | "preparationTableNo">) {
  return item.preparationTableNo || item.tableNo || null;
}

function tableNumber(value: string | null) {
  const number = value?.trim().match(/^(\d+)/)?.[1];
  return number === undefined ? null : Number(number);
}

export function sortQrLabelPrintItems<T extends QrLabelPrintItem>(items: readonly T[]): T[] {
  return [...items].sort((left, right) => {
    const leftNo = qrLabelSortTableNo(left);
    const rightNo = qrLabelSortTableNo(right);
    if (leftNo === null || rightNo === null) {
      if (leftNo === null && rightNo !== null) return 1;
      if (rightNo === null && leftNo !== null) return -1;
    } else {
      const leftNumber = tableNumber(leftNo);
      const rightNumber = tableNumber(rightNo);
      if (leftNumber !== null && rightNumber !== null && leftNumber !== rightNumber) return leftNumber - rightNumber;
      const labelOrder = leftNo.localeCompare(rightNo, undefined, { numeric: true, sensitivity: "base" });
      if (labelOrder !== 0) return labelOrder;
    }
    return left.managementNumber.localeCompare(right.managementNumber, undefined, { numeric: true, sensitivity: "base" });
  });
}

export function qrLabelPrintSnapshotChanged(
  previousItems: readonly QrLabelPrintItem[], nextItems: readonly QrLabelPrintItem[],
  previousSettings: { revision: number; format: string; adjustments: unknown },
  nextSettings: { revision: number; format: string; adjustments: unknown },
) {
  if (JSON.stringify(previousSettings) !== JSON.stringify(nextSettings) || previousItems.length !== nextItems.length) return true;
  const previousById = new Map(previousItems.map(item => [item.qrCodeId, item]));
  return nextItems.some(next => {
    const previous = previousById.get(next.qrCodeId);
    return !previous || previous.managementNumber !== next.managementNumber || previous.targetType !== next.targetType
      || previous.status !== next.status || previous.tableNo !== next.tableNo
      || previous.preparationTableNo !== next.preparationTableNo || previous.qrDataUrl !== next.qrDataUrl;
  });
}
