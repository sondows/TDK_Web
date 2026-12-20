/* eslint-disable @typescript-eslint/no-require-imports -- isolated TEST runner */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { spawn } = require("node:child_process");
const dotenv = require("dotenv");
const root = process.cwd();
const env = dotenv.config({ path: path.join(root, ".env.local"), quiet: true }).parsed;
assert.equal(env?.DB_NAME, "TDK_POS_TEST");
const dir = path.resolve(root, ".codex-backups/qr-notice-fix-test-1h86hS");
for (const file of ["src/app/qr/QrMenuClient.tsx", "src/app/qr/QrStoreTitle.tsx", "src/app/qrorder/QrOrderHistory.tsx", "src/lib/qr-title-model.ts"]) {
  assert.ok(fs.readFileSync(path.join(root,file)).equals(fs.readFileSync(path.join(dir,file))), `Stale isolated source: ${file}`);
}
assert.equal(fs.realpathSync(path.join(dir,"node_modules")),fs.realpathSync(path.join(root,"node_modules")));
const run = async () => {
  const isolatedEnv = { ...process.env, ...env, DB_NAME: "TDK_POS_TEST", NODE_ENV: "development", PORT: "3017",
    TDK_APP_BIND_HOST: "127.0.0.1", QR_TITLE_IMAGE_STORAGE_PATH: path.join(root,".pos-runtime/qr-title"),
    QR_NOTICE_IMAGE_STORAGE_PATH: path.join(dir,"notice-images") };
  const server = spawn(process.execPath,["server.cjs"],{cwd:dir,env:isolatedEnv,windowsHide:true,stdio:["ignore","pipe","pipe"]});
  let exited=false, listening=false;
  const diagnostics=[];
  const capture=data=>{for(const line of String(data).split(/\r?\n/)) if(/Module not found|Cannot find module|Module parse|Can't resolve|ENOENT/.test(line)) diagnostics.push(line.slice(0,250));};
  server.on("exit",()=>{exited=true});
  server.stdout.on("data",data=>{if(String(data).includes("TDK app listening on 127.0.0.1:3017")) listening=true});
  server.stdout.on("data",capture); server.stderr.on("data",capture);
  try {
    let ready=false;
    for(let i=0;i<120;i++) {
      if(exited) throw new Error("Isolated TEST server exited");
      if(listening) try {
        const result=await (await fetch("http://127.0.0.1:3017/api/db-test",{signal:AbortSignal.timeout(3000)})).json();
        if(result.result?.[0]?.database_name === "TDK_POS_TEST") {ready=true;break;}
      } catch { /* wait */ }
      await new Promise(resolve=>setTimeout(resolve,500));
    }
    if(!ready) throw new Error("Isolated TEST server not ready");
    const child=spawn(process.execPath,["tests/qr-center-scroll-browser.integration.mjs"],{cwd:root,env:{...process.env,...env},windowsHide:true,stdio:"inherit"});
    const code=await new Promise((resolve,reject)=>{child.on("error",reject);child.on("exit",resolve)});
    if(code!==0) throw new Error(`Scroll browser test exited ${code}; ${diagnostics.slice(-5).join(' | ')}`);
  } finally {if(!exited) server.kill();}
};
run().catch(error=>{console.error(error.message);process.exitCode=1});
