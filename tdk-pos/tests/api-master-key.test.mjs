import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { access, mkdtemp, readFile, readdir, rm, unlink, writeFile } from "node:fs/promises";
import { register } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import test from "node:test";

register("./qr-promotion-test-loader.mjs", import.meta.url);
const { loadApiMasterKey, openAiCredential, openAiCostsCredential } = await import("../src/lib/api-master-key.ts");
const { encryptOpenAiKey } = await import("../src/lib/openai-key-crypto.ts");
const empty = async () => new Map();
const launch = promisify(execFile);
const worker = fileURLToPath(import.meta.url);
const envFor = directory => ({ NODE_ENV: "test", DB_NAME: "TDK_POS_TEST", TDK_API_SECRET_DIRECTORY: directory });
const keyFile = (root, database = "TDK_POS_TEST") => join(root, database, "master-key.json");
const noFile = path => assert.rejects(access(path), { code: "ENOENT" });

function ciphertext(record, key) {
  return new Map([[record.meta, '{"parts":1}'], [record.chunks[0], encryptOpenAiKey("sk-synthetic-test", key)]]);
}

async function privateRoot(t) {
  const path = await mkdtemp(join(process.env.TDK_KEY_TEST_TEMP_ROOT ?? tmpdir(), "tdkon-key-test-"));
  t.after(async () => rm(path, { recursive: true, force: true }));
  return path;
}

if (process.argv[2] === "--worker") {
  const env = envFor(process.argv[3]);
  const key = await loadApiMasterKey(env, empty);
  assert.ok(key.equals(Buffer.from(JSON.parse(await readFile(keyFile(process.argv[3]), "utf8")).key, "hex")));
} else {
  test("concurrent server processes publish one complete key and a new process reuses it", async t => {
    const root = await privateRoot(t);
    const start = () => launch(process.execPath, ["--experimental-transform-types", worker, "--worker", root]);
    await Promise.all([start(), start()]);
    const initial = await loadApiMasterKey(envFor(root), empty);
    await start();
    assert.ok(initial.equals(await loadApiMasterKey(envFor(root), empty)));
    assert.deepEqual(await readdir(join(root, "TDK_POS_TEST")), ["master-key.json"]);
  });

  test("an existing legacy key decrypts both credential sets and is persisted unchanged", async t => {
    const root = await privateRoot(t);
    const key = randomBytes(32);
    const rows = new Map([...ciphertext(openAiCredential, key), ...ciphertext(openAiCostsCredential, key)]);
    const env = envFor(root);
    await assert.rejects(loadApiMasterKey(env, async () => rows), { reason: "DECRYPTION_ERROR" });
    await noFile(keyFile(root));
    const loaded = await loadApiMasterKey({ ...env, TDK_API_ENCRYPTION_KEY: key.toString("hex") }, async () => rows);
    assert.ok(loaded.equals(key));
    assert.ok(key.equals(await loadApiMasterKey(env, async () => rows)));
    const differentKey = randomBytes(32).toString("hex");
    await assert.rejects(loadApiMasterKey({ ...env, TDK_API_ENCRYPTION_KEY: differentKey }, async () => rows), { reason: "DECRYPTION_ERROR" });
    assert.ok(key.equals(await loadApiMasterKey(env, async () => rows)));
    await unlink(keyFile(root));
    await assert.rejects(loadApiMasterKey(env, async () => rows), { reason: "DECRYPTION_ERROR" });
    await noFile(keyFile(root));
    await assert.rejects(loadApiMasterKey({ ...env, TDK_API_ENCRYPTION_KEY: differentKey }, async () => rows), { reason: "DECRYPTION_ERROR" });
    await noFile(keyFile(root));
  });

  test("damaged files, public paths, orphan ciphertext and storage errors fail closed", async t => {
    const root = await privateRoot(t);
    const env = envFor(root);
    const blocked = join(root, "blocked");
    await writeFile(blocked, "occupied");
    await assert.rejects(loadApiMasterKey(envFor(blocked), empty), { reason: "MASTER_KEY_ERROR" });
    await assert.rejects(loadApiMasterKey(envFor(join(root, "public")), empty, root), { reason: "MASTER_KEY_ERROR" });
    const orphan = new Map([[openAiCostsCredential.chunks[0], "orphaned"]]);
    await assert.rejects(loadApiMasterKey(env, async () => orphan), { reason: "DECRYPTION_ERROR" });
    await noFile(keyFile(root));
    await loadApiMasterKey(env, empty);
    await writeFile(keyFile(root), "damaged");
    await assert.rejects(loadApiMasterKey(env, empty), { reason: "DECRYPTION_ERROR" });
    assert.equal(await readFile(keyFile(root), "utf8"), "damaged");
  });

  test("declared deployment and DB must match before any key is written", async t => {
    const root = await privateRoot(t);
    const env = envFor(root);
    let read = false;
    await assert.rejects(loadApiMasterKey({ ...env, TDK_API_SECRET_SCOPE: "PRODUCTION" }, async () => { read = true; return new Map(); }), { reason: "MASTER_KEY_ERROR" });
    assert.equal(read, false);
    await assert.rejects(loadApiMasterKey(env, async () => { throw Error("DB mismatch"); }), { reason: "MASTER_KEY_ERROR" });
    await noFile(keyFile(root));
    const testKey = await loadApiMasterKey(env, empty);
    const productionKey = await loadApiMasterKey({ ...env, NODE_ENV: "production", DB_NAME: "TDK_POS" }, async expected => {
      assert.equal(expected, "TDK_POS");
      return new Map();
    });
    assert.ok(!testKey.equals(productionKey));
    const copied = await readFile(keyFile(root, "TDK_POS"));
    await writeFile(keyFile(root), copied);
    await assert.rejects(loadApiMasterKey(env, empty), { reason: "DECRYPTION_ERROR" });
  });
}
