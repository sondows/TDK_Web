import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

async function waitFor(check, description) {
  for (let attempt = 0; attempt < 150; attempt++) {
    const result = await check();
    if (result) return result;
    await sleep(200);
  }
  throw new Error(`Chrome timed out: ${description}`);
}

export async function withPromotionChrome({ base, cookie, viewport }, verify) {
  const chrome = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
  const profileRoot = resolve(".codex-backups");
  const profile = await mkdtemp(join(profileRoot, "promotion-chrome-"));
  assert.equal(dirname(resolve(profile)), profileRoot);
  const browser = spawn(chrome, ["--headless", "--remote-debugging-port=0", `--user-data-dir=${profile}`,
    "--no-first-run", "--window-size=1440,1000", "about:blank"], { stdio: "ignore", windowsHide: true });
  let launchError;
  const exited = new Promise(resolveExit => {
    browser.once("exit", resolveExit);
    browser.once("error", error => { launchError = error; resolveExit(); });
  });
  let socket;
  let send;
  const diagnostics = [];
  try {
    const port = await waitFor(async () => {
      if (launchError) throw launchError;
      const content = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => "");
      return content.split(/\r?\n/)[0];
    }, "DevTools startup");
    const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
    socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
    await new Promise((resolveOpen, reject) => {
      socket.addEventListener("open", resolveOpen, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    let sequence = 0;
    const pending = new Map();
    socket.addEventListener("message", event => {
      const response = JSON.parse(event.data);
      pending.get(response.id)?.(response);
      if (response.method === "Runtime.exceptionThrown") {
        const { text, exception } = response.params.exceptionDetails;
        diagnostics.push(exception?.description?.split("\n")[0] ?? text);
      }
      if (response.method === "Runtime.consoleAPICalled" && ["error", "warning"].includes(response.params.type)) {
        diagnostics.push(response.params.args.map(arg => String(arg.value ?? arg.description ?? "")).join(" ").slice(0, 250));
      }
      if (response.method === "Network.responseReceived" && response.params.response.status >= 400) {
        const { status, url } = response.params.response;
        diagnostics.push(`HTTP ${status} ${new URL(url).pathname}`);
      }
      if (response.method === "Network.loadingFailed") diagnostics.push(response.params.errorText);
    });
    send = (method, params = {}) => new Promise((resolveRequest, reject) => {
      const id = ++sequence;
      const timeout = setTimeout(() => { pending.delete(id); reject(new Error(`DevTools timeout: ${method}`)); }, 15000);
      pending.set(id, response => {
        clearTimeout(timeout);
        pending.delete(id);
        if (response.error) reject(new Error(response.error.message));
        else resolveRequest(response.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
    const evaluate = async expression => {
      const evaluation = await send("Runtime.evaluate", { expression, returnByValue: true });
      assert.equal(evaluation.exceptionDetails, undefined, JSON.stringify(evaluation.exceptionDetails));
      return evaluation.result.value;
    };
    const button = (label, scope = "document") =>
      `[...(${scope} ?? document.createElement("div")).querySelectorAll("button")].find(b => b.textContent.trim() === ${JSON.stringify(label)} && !b.disabled)`;
    const click = async expression => assert.equal(await evaluate(`(() => {
      const element = (${expression}); if (!element) return false; element.click(); return true;
    })()`), true);
    await send("Runtime.enable");
    await send("Network.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__codexBrowserErrors=[]; window.addEventListener('error',e=>window.__codexBrowserErrors.push(String(e.message))); window.addEventListener('unhandledrejection',e=>window.__codexBrowserErrors.push(String(e.reason?.stack || e.reason)));` });
    if (viewport) await send("Emulation.setDeviceMetricsOverride", viewport);
    const cookies = cookie.split("; ").map(pair => {
      const [name, value] = pair.split("=");
      return { url: base.origin, name, value, httpOnly: true };
    });
    await send("Network.setCookies", { cookies });
    const navigate = path => send("Page.navigate", { url: new URL(path, base).href });
    const setViewport = viewport => send("Emulation.setDeviceMetricsOverride", viewport);
    const wait = (expression, label) => waitFor(() => evaluate(expression), label);
    const screenshot = async path => {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      await writeFile(path, Buffer.from(data, "base64"));
    };
    await verify({ navigate, evaluate, wait, button, click, setViewport, screenshot, send });
  } catch (error) {
    const state = await send?.("Runtime.evaluate", { returnByValue: true, expression: `({
      path: location.pathname, ready: document.readyState,
      headings: [...document.querySelectorAll("h1,h2")].map(e => e.textContent.trim()),
      messages: [...document.querySelectorAll('[role="alert"],[role="status"]')].map(e => e.textContent.trim())
    })` }).catch(() => null);
    throw new Error(`${error.message} ${JSON.stringify(state?.result?.value)} ${JSON.stringify(diagnostics.slice(-12))}`, { cause: error });
  } finally {
    if (send) await send("Browser.close").catch(() => undefined);
    socket?.close();
    if (browser.exitCode === null) browser.kill();
    await Promise.race([exited, sleep(5000, undefined, { ref: false })]);
    await rm(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}

export function verifyPromotionInBrowser({ base, cookie, menuId, name }) {
  return withPromotionChrome({ base, cookie }, async ({ navigate, evaluate, wait, button, click }) => {
    const field = label => `[...document.querySelectorAll('section[aria-label="행사 설정"] label')]
      .find(e => [...e.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim() === ${JSON.stringify(label)}))
      ?.querySelector("input,select")`;
    const setField = async (label, value) => evaluate(`(() => {
      const element = ${field(label)};
      const prototype = element.tagName === "SELECT" ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, ${JSON.stringify(value)});
      element.dispatchEvent(new Event(element.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
    })()`);
    const row = title => `[...document.querySelectorAll("tbody tr")].find(r => r.cells[0]?.textContent === ${JSON.stringify(title)})`;
    await navigate("/tdkadm/menus");
    const link = `document.querySelector('a[href="/tdkadm/menus/promotions"]')`;
    await wait(`!!(${link}) && !(${link}).closest("[inert]")`, "promotion link under ADM menu");
    await click(link);
    await waitFor(() => evaluate(`(${link})?.getAttribute("aria-current") === "page" && !!(${button("행사 등록")})`), "promotion list loaded");
    await click(button("행사 등록"));
    await waitFor(() => evaluate(`!!(${field("행사 이름")})`), "creation form");
    await setField("행사 이름", name);
    await setField("적용 메뉴", String(menuId));
    await click(field("행사 사용"));
    await click(button("계산"));
    await waitFor(() => evaluate(`document.body.innerText.includes("정상 3,000원 · 할인 1,000원 · 예상 2,000원")`), "2+1 preview");
    await click(button("저장"));
    await waitFor(() => evaluate(`!!(${row(name)})`), "new promotion row");
    await click(button("수정", row(name)));
    await waitFor(() => evaluate(`!!(${field("행사 이름")})`), "edit form");
    const edited = name + " 수정";
    await setField("행사 이름", edited);
    await setField("구매 수량 N", "3");
    await click(button("저장"));
    await waitFor(() => evaluate(`(${row(edited)})?.cells[3].textContent === "3+1"`), "updated 3+1 rule");
    await click(button("중지", row(edited)));
    await waitFor(() => evaluate(`(${row(edited)})?.cells[6].textContent === "사용 중지"`), "stopped promotion");
    await click(button("재개", row(edited)));
    await waitFor(() => evaluate(`(${row(edited)})?.cells[6].textContent === "진행 중"`), "restarted promotion");
  });
}
