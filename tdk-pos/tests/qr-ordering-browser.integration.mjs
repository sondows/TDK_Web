import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { join, sep } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

async function waitFor(read, description) {
  for (let i = 0; i < 150; i++) {
    const value = await read();
    if (value) return value;
    await sleep(200);
  }
  throw new Error(`Browser timed out: ${description}`);
}

export async function verifyQrOrderingInBrowser({ chrome, base, cookie, menuNames, setManualEnabled,
  setAuthEnabled, setBusinessHours, setScheduledHours, getCode, expireCode, rejectPending }) {
  const backupDir = join(process.cwd(), ".codex-backups");
  const profile = await mkdtemp(join(backupDir, "qr-browser-"));
  const browser = spawn(chrome, ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--window-size=420,820", "about:blank"], { stdio: "ignore", windowsHide: true });
  const closed = new Promise(resolve => { browser.once("exit", resolve); browser.once("error", resolve); });
  let socket;
  let send;
  try {
    const port = await waitFor(async () => (await readFile(join(profile, "DevToolsActivePort"), "utf8")
      .catch(() => "")).split(/\r?\n/)[0], "Chromium DevTools startup");
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    const pending = new Map();
    let nextId = 0;
    let issueRequests = 0;
    let tableOrderRequests = 0;
    const tableOrderPayloads = [];
    socket.addEventListener("message", event => {
      const message = JSON.parse(event.data);
      if (message.method === "Network.requestWillBeSent" && message.params.request.method === "POST" &&
          new URL(message.params.request.url).pathname === "/api/qr/order-auth") issueRequests++;
      if (message.method === "Network.requestWillBeSent" && message.params.request.method === "POST" &&
          new URL(message.params.request.url).pathname === "/api/qr/table-orders") {
        tableOrderRequests++;
        try { tableOrderPayloads.push(JSON.parse(message.params.request.postData ?? "{}")); } catch { /* malformed payload is checked by the endpoint */ }
      }
      pending.get(message.id)?.(message);
      pending.delete(message.id);
    });
    send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++nextId;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 5000);
      pending.set(id, message => {
        clearTimeout(timeout);
        if (message.error) reject(new Error(message.error.message));
        else resolve(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const evaluation = await send("Runtime.evaluate", { expression, returnByValue: true });
      assert.equal(evaluation.exceptionDetails, undefined, JSON.stringify(evaluation.exceptionDetails));
      return evaluation.result.value;
    };
    await send("Network.setCookie", { url: base.origin, name: "tdkon_qr_session", value: cookie.split("=")[1] });
    await send("Network.enable");
    await send("Page.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `
      (() => {
        const write = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          if (key.startsWith("tdkon:qr-order-auth:v1:")) {
            window.qrAuthQuotaError = true;
            throw new DOMException("test quota", "QuotaExceededError");
          }
          return write.call(this, key, value);
        };
      })();
    ` });
    const cart = '[data-qr-cart-sheet]';
    const openCart = async () => {
      await send("Page.navigate", { url: new URL("/qrorder/order", base).href });
      for (const [index, name] of menuNames.entries()) {
        const label = JSON.stringify(name + " 장바구니에 담기");
        await waitFor(() => evaluate(`(() => {
          const b = Array.from(document.querySelectorAll("button")).find(button => button.getAttribute("aria-label") === ${label});
          if (!b || b.disabled) return false;
          b.click(); return true;
        })()`), `add menu item ${index + 1}`);
        await waitFor(() => evaluate(`!!document.querySelector('${cart} [aria-label="${index + 1}개"]')`), "cart item count");
      }
      await waitFor(() => evaluate(`(() => {
        const b = document.querySelector('${cart} button[aria-expanded]');
        if (!b?.querySelector('[aria-label="2개"]')) return false;
        b.click(); return true;
      })()`), "open cart with two items");
    };
    const submit = 'Array.from(document.querySelectorAll("button")).find(b => b.textContent.trim() === "주문 전송")';
    const modal = 'document.querySelector("#qr-order-auth-title")';
    const keypad = `[...document.querySelectorAll('[aria-label="인증번호 숫자 키패드"] button:not(:disabled)')]`;
    const readyForDigits = () => evaluate(`!!${modal} && ${keypad}.length > 0 && window.qrAuthQuotaError === true`);
    await openCart();
    const submitAndConfirmVisitorPrompt = async () => {
      await evaluate(`(${submit})?.click()`);
      await waitFor(() => evaluate(`!!document.querySelector('[aria-labelledby="qr-visitor-dialog-title"]') || !!${modal} || location.pathname === "/qrorder"`), "visitor confirmation or order flow");
      if (await evaluate(`!!document.querySelector('[aria-labelledby="qr-visitor-dialog-title"]')`)) {
        await evaluate(`(() => { const button = Array.from(document.querySelectorAll('[aria-labelledby="qr-visitor-dialog-title"] button')).find(candidate => candidate.textContent.trim() === "확인" && !candidate.disabled); button?.click(); button?.click(); return true; })()`);
        await waitFor(() => evaluate(`!document.querySelector('[aria-labelledby="qr-visitor-dialog-title"]') || !!${modal} || location.pathname === "/qrorder"`), "visitor confirmation continues to order flow");
      }
    };
    if (process.env.QR_VISITOR_UI_TEST === "1") {
      const panel = '[aria-labelledby="qr-visitor-dialog-title"]';
      assert.equal(await evaluate(`!!document.querySelector('${cart} [data-qr-visitor-count]')`), false, "visitor controls are not embedded in the cart footer");
      await waitFor(() => evaluate(`(${submit})?.disabled === false`), "order available for visitor prompt");
      await evaluate(`(${submit}).click()`);
      await waitFor(() => evaluate(`!!document.querySelector('${panel}')`), "visitor confirmation popup");
      assert.equal(await evaluate(`document.querySelector('${panel} h2').textContent`), "인원");
      assert.equal(await evaluate(`document.querySelector('${panel} header p').textContent`), "실제 방문 인원");
      assert.equal(await evaluate(`document.querySelector('${panel} [data-visitor-value="child"]').textContent`), "0");
      assert.equal(await evaluate(`document.querySelector('${panel} [aria-label="아동 인원 감소"]').disabled`), true);
      const before = await evaluate(`document.querySelector('${panel} [aria-label="아동 인원 증가"]').getBoundingClientRect().x`);
      for (let i = 0; i < 10; i++) await evaluate(`document.querySelector('${panel} [aria-label="아동 인원 증가"]').click()`);
      assert.equal(await evaluate(`document.querySelector('${panel} [data-visitor-value="child"]').textContent`), "10");
      assert.equal(await evaluate(`document.querySelector('${panel} [aria-label="아동 인원 증가"]').getBoundingClientRect().x`), before);
      const beforeCancel = tableOrderRequests;
      const authBeforeCancel = issueRequests;
      await evaluate(`Array.from(document.querySelectorAll('${panel} button')).find(button => button.textContent.trim() === "취소")?.click()`);
      assert.equal(await evaluate(`!!document.querySelector('${panel}')`), false);
      assert.equal(await evaluate(`!!document.querySelector('${cart} [aria-label="2개"]')`), true, "cancel preserves cart contents");
      assert.equal(tableOrderRequests, beforeCancel, "cancel sends no table order");
      assert.equal(issueRequests, authBeforeCancel, "cancel starts no order authentication");
      await evaluate(`(${submit}).click()`);
      await waitFor(() => evaluate(`!!document.querySelector('${panel}')`), "reopen visitor popup");
      assert.equal(await evaluate(`document.querySelector('${panel} [data-visitor-value="child"]').textContent`), "10", "cancel preserves selected visitor counts");
      await evaluate(`Array.from(document.querySelectorAll('${panel} button')).find(button => button.textContent.trim() === "취소")?.click()`);
      assert.equal(tableOrderRequests, beforeCancel, "reopening and cancelling still sends no table order");
      assert.equal(issueRequests, authBeforeCancel, "reopening and cancelling still starts no authentication");
      console.log("PASS QR visitor prompt: footer removed, defaults, controls, cancel and retained counts");
    }
    await waitFor(() => evaluate(`(${submit})?.disabled === false`), "order available");
    await setManualEnabled(false);
    await waitFor(() => evaluate(`(${submit})?.disabled === true && document.body.innerText.includes("현재 QR 주문을 이용할 수 없습니다.")`), "order closed in the open page");
    assert.equal(await evaluate(`!!document.querySelector('${cart} [aria-label="2개"]')`), true);
    await setManualEnabled(true);
    await waitFor(() => evaluate(`(${submit})?.disabled === false`), "order reopened without reload");
    await setBusinessHours();
    await waitFor(() => evaluate(`(${submit})?.disabled === true && document.body.innerText.includes("현재 QR 주문 가능 시간이 아닙니다.")`),
      "business-hours mode observes the test closure");
    await setScheduledHours();
    await evaluate('document.dispatchEvent(new Event("visibilitychange"))');
    await waitFor(() => evaluate(`(${submit})?.disabled === false`), "visibility refresh applies only the scheduled policy");
    await setManualEnabled(true);
    assert.equal(await evaluate(`!!document.querySelector('${cart} [aria-label="2개"]')`), true);
    await submitAndConfirmVisitorPrompt();
    try {
      await waitFor(readyForDigits, "TV auth dialog and enabled keypad after simulated storage quota failure");
    } catch (error) {
      const state = await evaluate(`({
        alerts: [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent),
        modal: !!document.querySelector("#qr-order-auth-title"),
        quota: window.qrAuthQuotaError === true,
        cartOpen: !!document.querySelector('[data-qr-cart-sheet][aria-modal="true"]')
      })`);
      throw new Error(`${error.message} ${JSON.stringify(state)}`, { cause: error });
    }
    await setAuthEnabled(false);
    await waitFor(() => evaluate(`!${modal} && (${submit})?.disabled === false`), "open dialog closes on auth OFF");
    assert.equal(await evaluate(`!!document.querySelector('${cart} [aria-label="2개"]')`), true);
    const issuedBeforeDirectOrder = issueRequests;
    const ordersBeforeDirectOrder = tableOrderRequests;
    await submitAndConfirmVisitorPrompt();
    await waitFor(() => evaluate('location.pathname === "/qrorder"'), "direct auth OFF order submitted");
    assert.equal(issueRequests, issuedBeforeDirectOrder, "Auth OFF orders must never call the issue endpoint");
    assert.equal(tableOrderRequests, ordersBeforeDirectOrder + 1, "confirm submits one table order even after a double click");
    if (process.env.QR_VISITOR_UI_TEST === "1") assert.ok(tableOrderPayloads.at(-1)?.visitors?.visitorChildCount === 10, "confirmed visitor counts are included in the first order");
    await rejectPending();

    await openCart();
    await setAuthEnabled(true);
    await evaluate('window.dispatchEvent(new Event("focus"))');
    await waitFor(() => evaluate(`(${submit})?.disabled === false`), "ON mode becomes ready in open page");
    await submitAndConfirmVisitorPrompt();
    await waitFor(readyForDigits, "OFF to ON opens the authentication modal");
    const enter = async code => {
      assert.match(code, /^\d{2}$/);
      for (const digit of code) await evaluate(`${keypad}.find(b => b.textContent === "${digit}").click()`);
    };
    const expired = await getCode();
    await expireCode();
    await enter(expired);
    await waitFor(() => evaluate('document.body.innerText.includes("매장 인증번호가 만료되었습니다")'), "server expiry message");
    const retry = 'Array.from(document.querySelectorAll("button")).find(b => b.textContent === "새 인증번호 요청" && !b.disabled)';
    await waitFor(() => evaluate(`!!(${retry})`), "expired dialog allows a fresh code");
    await evaluate(`(${retry}).click()`);
    await waitFor(readyForDigits, "replacement code issued");
    const correct = await getCode();
    await enter(correct === "00" ? "01" : "00");
    await waitFor(() => evaluate('document.body.innerText.includes("인증번호가 일치하지 않습니다")'), "wrong code message");
    await waitFor(readyForDigits, "wrong code is retryable");
    await enter(correct);
    await waitFor(() => evaluate('location.pathname === "/qrorder"'), "two correct digits verify and submit automatically");
    await rejectPending();
  } finally {
    if (send) await send("Browser.close").catch(() => undefined);
    socket?.close();
    if (browser.exitCode === null) browser.kill();
    await closed;
    if (profile.startsWith(backupDir + sep + "qr-browser-")) {
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}
