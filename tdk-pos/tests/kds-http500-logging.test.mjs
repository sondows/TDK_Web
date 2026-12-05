import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const source = readFileSync('src/app/api/kitchen/tasks/[taskId]/route.ts', 'utf8');
function harness(error, brokenLog = false, realConsole = false) {
  const logs = [];
  class KdsActionError extends Error { statusCode = 409; }
  const context = vm.createContext({ Response, Error, performance, randomUUID, process: { env: { DB_PASSWORD: 'secret-db-value' } },
    console: { error: (...args) => { if (brokenLog) throw Error('logger unavailable'); logs.push(args); if (realConsole) console.error(...args); } },
    getCurrentKdsStaff: async () => true, getKdsCompletionCountdownSeconds: async () => 3,
    kdsStartUndoWindowMs: () => 3000, MAX_KDS_COMPLETION_COUNTDOWN_SECONDS: 30,
    isKdsPostCookTimerMinutes: () => true, KdsActionError,
    updateKdsTask: async () => { if (error) throw error === 'conflict' ? new KdsActionError('conflict') : error; return { status: 'COOKING' }; },
  });
  const stripped = source.replace(/^import .*;\r?\n/gm, '').replace('export async function POST', 'async function POST');
  vm.runInContext(ts.transpileModule(stripped, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText, context);
  return { logs, post: context.POST, run: () => context.POST(new Request('http://localhost/api/kitchen/tasks/7', {
    method: 'POST', body: JSON.stringify({ action: 'STATUS', expectedStatus: 'WAITING', expectedChangedAtMs: null, pin: '1234', customer: 'never-log-body' }),
  }), { params: Promise.resolve({ taskId: '7' }) }) };
}
test('unexpected error logs selected redacted fields and preserves 500 contract', async () => {
  const error = Object.assign(new Error("Deadlock 'customer-private' password=private-pin secret-db-value"), {
    code: 'ER_LOCK_DEADLOCK', sql: 'never-log-sql', parameters: ['private-customer'],
  });
  const h = harness(error); const response = await h.run();
  assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { success: false, message: '조리 상태를 변경하지 못했습니다.' });
  const [prefix, log] = h.logs[0]; assert.equal(prefix, '[KDS_HTTP500]');
  assert.match(log.requestId, /^[a-f0-9-]{36}$/); assert.ok(Date.parse(log.time));
  assert.ok(Number.isFinite(log.elapsedMs) && log.elapsedMs >= 0);
  assert.equal(log.action, 'STATUS'); assert.equal(log.taskId, 7); assert.equal(log.method, 'POST');
  assert.equal(log.errorCode, 'ER_LOCK_DEADLOCK'); assert.equal(log.errorName, 'Error'); assert.match(log.stack, /at /);
  assert.doesNotMatch(JSON.stringify(h.logs), /customer-private|private-pin|secret-db-value|never-log|private-customer/);
});
test('success and expected conflicts do not log unexpected errors', async () => {
  for (const [error, status] of [[null, 200], ['conflict', 409]]) {
    const h = harness(error); const response = await h.run(); assert.equal(response.status, status); assert.equal(h.logs.length, 0);
    if (error) assert.deepEqual(await response.json(), { success: false, message: 'conflict' });
  }
});
test('logger failure preserves the 500 response', async () => {
  const response = await harness(new Error('failure'), true).run(); assert.equal(response.status, 500);
  assert.deepEqual(await response.json(), { success: false, message: '조리 상태를 변경하지 못했습니다.' });
});

test('cold Node HTTP processes retain route logging and emit to actual stderr', () => {
  const script = `
    import { readFileSync } from 'node:fs';
    import vm from 'node:vm';
    import ts from 'typescript';
    import { randomUUID } from 'node:crypto';
    import { createServer } from 'node:http';
    const source = readFileSync('src/app/api/kitchen/tasks/[taskId]/route.ts', 'utf8');
    ${harness.toString()}
    const h = harness(Object.assign(new Error("simulated DB failure 'private-customer'"), {code:'ER_LOCK_DEADLOCK'}), false, true);
    const server = createServer(async (request, response) => {
      let body = ''; for await (const chunk of request) body += chunk;
      const result = await h.post(new Request('http://localhost/api/kitchen/tasks/7', {method:'POST',body}), {params:Promise.resolve({taskId:'7'})});
      response.writeHead(result.status, {'Content-Type':'application/json'}); response.end(await result.text());
    });
    await new Promise(done => server.listen(0,'127.0.0.1',done));
    try {
      const result = await fetch('http://127.0.0.1:'+server.address().port+'/api/kitchen/tasks/7', {
        method:'POST',body:JSON.stringify({action:'STATUS',expectedStatus:'WAITING',expectedChangedAtMs:null})
      });
      console.log(JSON.stringify({status:result.status,body:await result.json(),requestId:h.logs[0][1].requestId}));
    } finally { await new Promise(done => server.close(done)); }
  `;
  const ids = [];
  for (let restart = 0; restart < 2; restart++) {
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', script], { encoding:'utf8', windowsHide:true, timeout:15000 });
    assert.equal(child.status,0,child.stderr || String(child.error));
    const result = JSON.parse(child.stdout.trim());
    assert.equal(result.status,500);
    assert.deepEqual(result.body,{success:false,message:'조리 상태를 변경하지 못했습니다.'});
    assert.match(child.stderr,/\[KDS_HTTP500\]/); assert.match(child.stderr,/ER_LOCK_DEADLOCK/);
    assert.match(child.stderr,/elapsedMs/); assert.match(child.stderr,/stack/);
    assert.doesNotMatch(child.stderr,/private-customer/);
    ids.push(result.requestId);
  }
  assert.notEqual(ids[0],ids[1]);
});
