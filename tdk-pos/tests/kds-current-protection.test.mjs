import assert from "node:assert/strict";
import { test } from "node:test";
import { buildKdsTableCompletionTaskSnapshot, matchesKdsTableStartBatch } from "../src/lib/kds-model.ts";
import { buildKdsCookingWindowKeys, buildKdsTableOrderBundleKeys, selectKdsCookingUnit } from "../src/lib/kds-party-grouping.ts";
import { kitchenTask, sameWindowTasks } from "./kds-one-pot-fixtures.mjs";

test("고정 시각 fixture는 호출마다 독립적인 품목과 옵션을 생성한다", () => {
  const first = sameWindowTasks();
  const second = sameWindowTasks();
  first[0].items[0].options[0].name = "changed";
  assert.equal(second[0].items[0].options[0].name, "spicy-1");
  assert.equal(second[0].confirmedAtMs, 0);
});

test("회차 격리: 다른 회차가 같은 공용 묶음 키를 가져도 냄비 후보에 포함되지 않는다", () => {
  const [pot, , addon] = sameWindowTasks();
  const other = { ...addon, taskId: 4, sessionId: 101 };
  assert.deepEqual(selectKdsCookingUnit([pot, addon, other], pot.taskId).map(task => task.taskId), [1, 3]);
  assert.deepEqual(selectKdsCookingUnit([pot, { ...addon, sessionId: undefined }], pot.taskId).map(task => task.taskId), [1]);
});

test("기존 공용 키와 KDS 회차별 시간 창은 각자의 정책을 유지한다", () => {
  const first = kitchenTask({ taskId: 1, orderId: 101, at: 0 });
  const second = kitchenTask({ taskId: 2, orderId: 102, at: 60_000, sessionId: 101 });
  const shared = buildKdsTableOrderBundleKeys([first, second], 180_000);
  const cooking = buildKdsCookingWindowKeys([first, second], 180_000);
  assert.equal(shared.get("9:101"), shared.get("9:102"));
  assert.notEqual(cooking.get("9:100:101"), cooking.get("9:101:102"));
});

test("시작 배치 검증은 누락·추가·중복 task를 거부한다", () => {
  assert.equal(matchesKdsTableStartBatch([1, 2], [2, 1]), true);
  for (const received of [[1], [1, 2, 3], [1, 1]]) assert.equal(matchesKdsTableStartBatch([1, 2], received), false);
});

test("선택 완료 스냅샷은 타 회차·대기·취소 첨가를 제외한다", () => {
  const tasks = [
    { taskId: 1, sessionId: 100, status: "COOKING", displayAddonTaskIds: [2, 3, 4, 5] },
    { taskId: 2, sessionId: 100, status: "COOKING" },
    { taskId: 3, sessionId: 101, status: "COOKING" },
    { taskId: 4, sessionId: 100, status: "WAITING" },
    { taskId: 5, sessionId: 100, status: "COOKING", cancelled: true },
  ];
  assert.deepEqual(buildKdsTableCompletionTaskSnapshot(100, [tasks[0]], tasks, false).map(task => task.taskId), [1, 2]);
});
