/* eslint-disable @typescript-eslint/no-require-imports -- Standalone release preflight runner. */
const { spawn } = require("node:child_process");
const { once } = require("node:events");
const net = require("node:net");
const { setTimeout: delay } = require("node:timers/promises");
const dotenv = require("dotenv");

dotenv.config({ path: ".env.local", quiet: true });

const checks = [
  ["TEST QR entry", "scripts/verify-qr-entry-development.cjs"],
  ["TEST QR invite join", "scripts/verify-qr-invite-development.cjs"],
  ["TEST cancellation scope", "scripts/verify-qr-cancellation-scope.cjs"],
];

async function findPort() {
  const socket = net.createServer().listen(0, "127.0.0.1");
  await once(socket, "listening");
  const port = socket.address().port;
  socket.close();
  await once(socket, "close");
  return port;
}

async function probe(origin) {
  try {
    const response = await fetch(`${origin}/api/db-test`, { redirect: "error", signal: AbortSignal.timeout(2000) });
    if (!response.ok) return `HTTP ${response.status}`;
    const data = await response.json();
    if (data.result?.[0]?.database_name !== "TDK_POS_TEST") return "database is not TDK_POS_TEST";
    const qrRoute = await fetch(`${origin}/api/qr/table-orders`, {
      redirect: "error", signal: AbortSignal.timeout(2000),
    });
    if (!qrRoute.headers.get("content-type")?.toLowerCase().includes("application/json")) {
      return `current checkout QR API route is unavailable (HTTP ${qrRoute.status})`;
    }
    return null;
  } catch (error) {
    return error.cause?.code ?? error.name;
  }
}

async function run() {
  const configuredOrigin = process.env.TDK_QR_TEST_BASE_URL?.trim();
  const url = new URL(configuredOrigin || "http://127.0.0.1:3000");
  if (url.protocol !== "http:" || url.hostname !== "127.0.0.1" ||
      url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("TDK_QR_TEST_BASE_URL must be an HTTP origin on 127.0.0.1.");
  }
  let origin = url.origin;
  let server;
  let serverExit;
  let startupError = "";
  try {
    let existingProblem = await probe(origin);
    if (configuredOrigin && existingProblem) throw new Error(`Configured TEST server is unavailable (${existingProblem}): ${origin}`);
    if (!configuredOrigin && existingProblem) {
      const alternateOrigin = "http://127.0.0.1:3001";
      const alternateProblem = await probe(alternateOrigin);
      if (!alternateProblem) {
        origin = alternateOrigin;
        existingProblem = null;
      }
    }
    if (existingProblem) {
      const port = await findPort();
      origin = `http://127.0.0.1:${port}`;
      server = spawn(process.execPath, ["server.cjs"], {
        env: { ...process.env, NODE_ENV: "development", DB_NAME: "TDK_POS_TEST",
          TDK_APP_BIND_HOST: "127.0.0.1", PORT: String(port) },
        stdio: ["ignore", "ignore", "pipe"], windowsHide: true,
      });
      serverExit = new Promise(resolve => {
        server.once("error", error => { startupError = error.message; resolve(); });
        server.once("close", resolve);
      });
      server.stderr.on("data", chunk => { startupError = (startupError + chunk.toString()).slice(-1200); });

      let problem = existingProblem;
      for (let attempt = 0; attempt < 60; attempt += 1) {
        if (server.exitCode !== null || server.signalCode !== null || !server.pid) break;
        problem = await probe(origin);
        if (!problem) break;
        await delay(1000);
      }
      if (problem) throw new Error(`TEST server at ${origin} failed its database probe (${problem}). ${startupError.trim()}`);
    }

    console.log(`TEST QR server: ${origin} (TDK_POS_TEST)`);
    for (const [label, script] of checks) {
      console.log(`Checking ${label}...`);
      const child = spawn(process.execPath, [script], {
        env: { ...process.env, TDK_QR_TEST_BASE_URL: origin },
        stdio: "inherit", windowsHide: true,
      });
      const [code, signal] = await once(child, "exit");
      if (code !== 0) throw new Error(`${label} failed (${signal ?? `exit ${code}`}).`);
    }
  } finally {
    if (server) {
      server.kill();
      await Promise.race([serverExit, delay(5000, undefined, { ref: false })]);
    }
  }
}

run().catch(error => {
  console.error("QR release preflight failed:", error.message);
  process.exitCode = 1;
});
