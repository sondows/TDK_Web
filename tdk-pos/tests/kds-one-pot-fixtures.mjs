// 테스트 전용 고정 시각 fixture. 주문 및 품목 ID는 실제 DB와 무관하다.
export function kitchenTask({ taskId, orderId, at, kind = "POT", sessionId = 100, tableId = 9,
  groupKey = "STEW", options = [], status = "WAITING", windowKey = "cooking:9:100:101" }) {
  const addon = kind === "ADDON";
  return {
    taskId, orderId, sessionId, tableId, groupId: null, sessionKind: "DINE_IN",
    orderedAtMs: at, confirmedAtMs: at, cookingWindowKey: windowKey,
    orderBundleKey: "table:9:bundle:101", kind: addon ? "SOLO" : "POT",
    compatibilityKey: addon ? "MENU:addon" : groupKey, cookSignature: addon ? "" : options.join("|"),
    status, cancelled: false, startedAtMs: null, completedAtMs: null, changedAtMs: null,
    completionRequestScope: null, completionRequestId: null, completionRequestedAtMs: null,
    items: [{ itemId: taskId + 1000, name: `menu-${taskId}`, qty: 1,
      kind: addon ? "SOLO" : "POT", kdsKind: addon ? "ADDON" : "POT", kdsGroupKey: groupKey,
      completionTimer: false, note: null, options: options.map(name => ({ name, qty: 1 })) }],
  };
}

export function sameWindowTasks() {
  return [
    kitchenTask({ taskId: 1, orderId: 101, at: 0, groupKey: "STEW-A", options: ["spicy-1"] }),
    kitchenTask({ taskId: 2, orderId: 102, at: 60_000, groupKey: "STEW-B", options: ["spicy-2"] }),
    kitchenTask({ taskId: 3, orderId: 103, at: 120_000, kind: "ADDON", groupKey: "OTHER" }),
  ];
}
