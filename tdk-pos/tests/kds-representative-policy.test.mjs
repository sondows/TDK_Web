import assert from "node:assert/strict";
import { test } from "node:test";
import { buildKdsTableCompletionTaskSnapshot, transitionKdsLinkedAddonState } from "../src/lib/kds-model.ts";
import { attachKdsOrderBundleAddons, groupKdsPotDisplayRows, selectKdsCookingUnit } from "../src/lib/kds-party-grouping.ts";
import { sameWindowTasks } from "./kds-one-pot-fixtures.mjs";

test("같은 회차와 시간 창의 다른 그룹·옵션 찌개는 입력 순서와 무관하게 한 행에 표시한다", () => {
  const [first, second] = sameWindowTasks();
  for (const tasks of [[first, second], [second, first]]) {
    assert.deepEqual(groupKdsPotDisplayRows(tasks).map(row => row.map(task => task.taskId)), [[1, 2]]);
  }
});

test("시간 창을 벗어난 POT는 표시 그룹과 조리 대상 모두에서 독립한다", () => {
  const [pot, nextPot, addon] = sameWindowTasks();
  const outsideWindowPot = { ...nextPot, cookingWindowKey: "cooking:9:100:later" };
  const tasks = [pot, outsideWindowPot, addon];
  const linked = attachKdsOrderBundleAddons(tasks, 180_000);

  assert.deepEqual(groupKdsPotDisplayRows(tasks).map(row => row.map(task => task.taskId)), [[1], [2], [3]]);
  assert.deepEqual(linked[0].displayAddonTaskIds, [3]);
  assert.equal(linked[1].displayAddonTaskIds.length, 0);
  assert.deepEqual(selectKdsCookingUnit(tasks, pot.taskId).map(task => task.taskId), [1, 3]);
  assert.deepEqual(selectKdsCookingUnit(tasks, outsideWindowPot.taskId).map(task => task.taskId), [2]);
});

test("다른 시간 창·이용 회차와 다른 완료 요청은 대표 행에 합치지 않는다", () => {
  const [first, second] = sameWindowTasks();
  for (const other of [
    { ...second, cookingWindowKey: "later" },
    { ...second, sessionId: 101 },
    { ...second, completionRequestId: "pending", completionRequestScope: "TABLE", completionRequestedAtMs: 123 },
  ]) assert.equal(groupKdsPotDisplayRows([first, other]).length, 2);
});

test("같은 시각의 첨가 task가 먼저여도 찌개를 대표로 유지한다", () => {
  const [pot, , addon] = sameWindowTasks();
  const sameOrderAddon = { ...addon, taskId: 0, orderId: pot.orderId, confirmedAtMs: pot.confirmedAtMs,
    items: addon.items.map(item => ({ ...item, kdsGroupKey: pot.compatibilityKey })) };
  const matchingPot = { ...pot, cookSignature: "", items: pot.items.map(item => ({ ...item, options: [] })) };
  assert.deepEqual(groupKdsPotDisplayRows([sameOrderAddon, matchingPot]).map(row => row.map(task => task.taskId)), [[1, 0]]);
});

test("서버가 합류시킨 찌개는 독립된 시작 버전을 보존하면서 대표 행에 표시된다", () => {
  const [first, second] = sameWindowTasks();
  const representative = { ...first, status: "COOKING", startedAtMs: 10_000, changedAtMs: 10_000 };
  const joined = { ...second, status: "COOKING", startedAtMs: 70_000, changedAtMs: 70_000, joinedPotTaskId: first.taskId };
  assert.deepEqual(groupKdsPotDisplayRows([joined, representative]).map(row => row.map(task => task.taskId)), [[1, 2]]);
  assert.equal(groupKdsPotDisplayRows([{ ...representative, status: "WAITING" }, joined]).length, 2);
  assert.equal(groupKdsPotDisplayRows([{ ...representative, completionRequestId: "request", completionRequestScope: "TABLE", completionRequestedAtMs: 80_000 }, joined]).length, 2);
  assert.equal(groupKdsPotDisplayRows([{ ...representative, cookingWindowKey: null, orderBundleKey: null },
    { ...joined, cookingWindowKey: null, orderBundleKey: null }]).length, 2);
});

test("다른 그룹 키의 같은 시간 창 첨가도 대표 찌개에 표시된다", () => {
  const [pot, , addon] = sameWindowTasks();
  const linked = attachKdsOrderBundleAddons([pot, addon], 180_000);
  assert.equal(linked[1].displayOnlyAsAddon, true);
  assert.deepEqual(linked[0].displayAddonTaskIds, [3]);
});

test("여러 찌개 중 첫 찌개에 옵션이 다른 첨가를 한 번만 연결한다", () => {
  const [first, second, addon] = sameWindowTasks();
  addon.items[0].options = [{ name: "두부 추가", qty: 2 }];
  const linked = attachKdsOrderBundleAddons([second, addon, first], 180_000);
  assert.deepEqual(linked.find(task => task.taskId === first.taskId).displayAddonTaskIds, [addon.taskId]);
  assert.equal(linked.find(task => task.taskId === addon.taskId).displayOnlyAsAddon, true);
  assert.deepEqual(linked.find(task => task.taskId === first.taskId).displayAddonItems[0].options, addon.items[0].options);
  assert.deepEqual(linked.find(task => task.taskId === second.taskId).displayAddonTaskIds, []);
});

test("단순조리 찌개첨가는 같은 시간 창의 대표에 표시하고 시간 초과 시 독립한다", () => {
  const [pot, , addon] = sameWindowTasks();
  const simpleAddon = { ...addon, simpleCook: true };
  const linked = attachKdsOrderBundleAddons([pot, simpleAddon], 180_000);
  assert.equal(linked[1].displayOnlyAsAddon, true);
  assert.deepEqual(linked[0].displayAddonTaskIds, [addon.taskId]);
  const outside = attachKdsOrderBundleAddons([pot, { ...simpleAddon, cookingWindowKey: "later" }], 180_000);
  assert.equal(outside[1].displayOnlyAsAddon, false);
});

test("묶음 설정이 꺼져도 같은 주문의 단순조리 첨가는 대표 찌개에 연결한다", () => {
  const [pot, , addon] = sameWindowTasks();
  const sameOrderPot = { ...pot, orderBundleKey: null, cookingWindowKey: null };
  const sameOrderAddon = { ...addon, orderId: pot.orderId, orderBundleKey: null, cookingWindowKey: null, simpleCook: true };
  const linked = attachKdsOrderBundleAddons([sameOrderPot, sameOrderAddon], 0);
  assert.equal(linked[1].displayOnlyAsAddon, true);
  assert.deepEqual(linked[0].displayAddonTaskIds, [addon.taskId]);
  const otherOrder = attachKdsOrderBundleAddons([sameOrderPot, { ...sameOrderAddon, orderId: 999 }], 0);
  assert.equal(otherOrder[1].displayOnlyAsAddon, false);
});

test("구성품이 있는 첨가는 데이터 계약 검증 전까지 중복 표시 없이 독립한다", () => {
  const [pot, , addon] = sameWindowTasks();
  const withComponent = { ...addon, simpleCook: true, items: [...addon.items,
    { ...addon.items[0], itemId: 9999, kind: "COMPONENT", name: "구성품" }] };
  const linked = attachKdsOrderBundleAddons([pot, withComponent], 180_000);
  assert.equal(linked[1].displayOnlyAsAddon, false);
  assert.deepEqual(linked[0].displayAddonTaskIds, []);
  assert.deepEqual(linked[0].displayAddonItems, []);
});

test("다른 회차·시간 창 또는 완료 대기 중 신규 첨가는 숨기지 않는다", () => {
  const [pot, , addon] = sameWindowTasks();
  for (const other of [
    { ...addon, sessionId: 101 },
    { ...addon, tableId: 10 },
    { ...addon, cookingWindowKey: "later" },
  ]) assert.equal(attachKdsOrderBundleAddons([pot, other], 180_000)[1].displayOnlyAsAddon, false);
  const pending = { ...pot, status: "COOKING", completionRequestedAtMs: 200_000,
    completionRequestScope: "TABLE", completionRequestId: "request" };
  assert.equal(attachKdsOrderBundleAddons([pending, addon], 180_000)[1].displayOnlyAsAddon, false);
  assert.equal(attachKdsOrderBundleAddons([pending, { ...addon, status: "COOKING" }], 180_000)[1].displayOnlyAsAddon, false);
  assert.equal(attachKdsOrderBundleAddons([{ ...pot, status: "COOKING" }, addon], 180_000)[1].displayOnlyAsAddon, false);
  assert.equal(attachKdsOrderBundleAddons([{ ...pot, status: "DONE", completedAtMs: 150_000 }, addon], 180_000)[1].displayOnlyAsAddon, false);
});

test("조리 중 추가된 표시 항목을 완료할 때 영속 task도 완료 대상에 포함한다", () => {
  const waiting = { status: "WAITING", cookingGroupId: null, cookingStartedAtMs: null,
    cookingCompletedAtMs: null, previousState: null, changedAtMs: null };
  const joined = transitionKdsLinkedAddonState(waiting, "START", 123_000);
  assert.equal(joined.status, "COOKING");
  const tasks = [
    { taskId: 1, sessionId: 100, status: "COOKING", displayAddonTaskIds: [2] },
    { taskId: 2, sessionId: 100, status: joined.status },
  ];
  assert.deepEqual(buildKdsTableCompletionTaskSnapshot(100, [tasks[0]], [tasks[0], { ...tasks[1], status: "WAITING" }], false).map(task => task.taskId), [1]);
  assert.deepEqual(buildKdsTableCompletionTaskSnapshot(100, [tasks[0]], tasks, false).map(task => task.taskId), [1, 2]);
});
