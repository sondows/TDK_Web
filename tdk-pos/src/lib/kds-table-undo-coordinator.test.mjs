import test from 'node:test';
import assert from 'node:assert/strict';
import { KdsTableUndoCoordinator } from './kds-table-undo-coordinator.ts';

test('cancellation waits for in-flight successes and skips failed requests', async () => {
  const tracker = new KdsTableUndoCoordinator();
  const undone = [];
  let finish;
  tracker.begin('table:1:visit:5', 100);
  tracker.track('table:1:visit:5', new Promise(resolve => { finish = resolve; }));
  tracker.track('table:1:visit:5', Promise.reject(new Error('request failed')));
  const cancellation = tracker.cancel('table:1:visit:5', 1200);
  assert.equal(await tracker.cancel('table:1:visit:5', 1201), 'cancelled');
  finish(async () => { undone.push('start batch'); });
  assert.equal(await cancellation, 'cancelled');
  assert.deepEqual(undone, ['start batch']);
});

test('expired gestures cannot be cancelled and cancellation failures remain visible', async () => {
  const tracker = new KdsTableUndoCoordinator();
  tracker.begin('table:1:visit:5', 0);
  tracker.track('table:1:visit:5', Promise.resolve(async () => { throw Error('not cancelled'); }));
  await assert.rejects(tracker.cancel('table:1:visit:5', 3000), /일부 품목/);
  tracker.begin('table:1:visit:6', 0);
  assert.equal(await tracker.cancel('table:1:visit:6', 3001), 'expired');
});
