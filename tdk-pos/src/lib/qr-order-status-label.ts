export type QrOrderApprovalStatus = "PENDING" | "ACCEPTED" | "REJECTED";

export function qrOrderApprovalStatusLabel(status: QrOrderApprovalStatus): string {
  switch (status) {
    case "PENDING": return "승인대기";
    case "ACCEPTED": return "승인완료";
    case "REJECTED": return "승인거절";
  }
}
