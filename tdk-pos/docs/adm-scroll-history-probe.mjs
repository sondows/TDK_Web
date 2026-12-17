import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// Run from tdk-pos. Output is a local HTML file and makes no application requests.
const appPath = resolve(fileURLToPath(new URL("..", import.meta.url)));
const historical = (revision, path) => execFileSync("git", ["show", `${revision}:tdk-pos/${path}`], {
  cwd: appPath, encoding: "utf8",
});
const adminCssPath = "src/app/admin/admin.module.css";
const globalCssPath = "src/app/globals.css";
const local = path => readFileSync(resolve(appPath, path), "utf8");
const initial = { adm: historical("011de6d4", adminCssPath), global: historical("011de6d4", globalCssPath) };
const splitSidebar = { adm: historical("6952e91e", adminCssPath), global: historical("6952e91e", globalCssPath) };
const splitDesktop = { adm: historical("d9aa496d", adminCssPath), global: historical("d9aa496d", globalCssPath) };
const current = { adm: local(adminCssPath), global: local(globalCssPath) };
const preflight = local("node_modules/tailwindcss/preflight.css");

const cases = [
  { id: "document", css: initial, bare: true, label: "문서만" },
  { id: "shell", css: initial, withoutAdminCss: true, label: "초기 DOM에 ADM 높이 CSS 미적용" },
  { id: "first", css: initial, label: "011de6d4 최초 ADM" },
  { id: "sidebar-short", css: splitSidebar, shortSidebar: true, label: "6952e91e 짧은 좌측 메뉴" },
  { id: "sidebar-long", css: splitSidebar, label: "6952e91e 긴 좌측 메뉴" },
  { id: "old-drawer-mobile", css: splitSidebar, drawer: true, width: 390, label: "6952e91e 모바일 메뉴 열린 상태" },
  { id: "old-drawer-resized", css: splitSidebar, drawer: true, label: "6952e91e 메뉴 열린 채 데스크톱 폭" },
  { id: "desktop-split", css: splitDesktop, label: "d9aa496d 좌우 독립 스크롤" },
  { id: "current", css: current, label: "현재 워크트리 데스크톱" },
  { id: "current-short", css: current, shortSidebar: true, label: "현재 워크트리 짧은 좌측 메뉴" },
  { id: "current-chain", css: current, allowChain: true, label: "비교군 · 부모로 휠 전달만 허용" },
  { id: "current-root-locked", css: current, rootLocked: true, label: "비교군 · 문서 잠금만 적용" },
  { id: "current-definite", css: current, definiteShell: true, label: "비교군 · 데스크톱 셸에 flex: none" },
  { id: "current-definite-locked", css: current, definiteShell: true, rootLocked: true, label: "비교군 · 셸 높이 고정과 문서 잠금" },
  { id: "current-mobile", css: current, width: 390, label: "현재 워크트리 모바일" },
].map(item => ({ width: 1024, height: 650, ...item }));

function reportFixture(id) {
  const selectors = {
    html: "html", body: "body", shell: ".shell", header: ".header", workspace: ".workspace",
    sidebar: ".workspace > .sidebar", main: "#admin-main", content: ".content",
    overlay: ".mobileOverlay", drawer: ".mobileDrawer", drawerSidebar: ".mobileDrawerSidebar",
  };
  const elements = Object.fromEntries(Object.entries(selectors).map(([key, selector]) => [key, document.querySelector(selector)]));
  const describe = node => {
    if (!node) return null;
    const css = getComputedStyle(node);
    return {
      position: css.position, display: css.display, height: css.height, minHeight: css.minHeight,
      maxHeight: css.maxHeight, overflow: css.overflow, overflowY: css.overflowY, gridRows: css.gridTemplateRows,
      flexGrow: css.flexGrow, flexShrink: css.flexShrink, flexBasis: css.flexBasis,
      zIndex: css.zIndex, pointerEvents: css.pointerEvents,
      touchAction: css.touchAction, overscrollY: css.overscrollBehaviorY,
      clientHeight: node.clientHeight, scrollHeight: node.scrollHeight, scrollTop: node.scrollTop,
    };
  };
  const hit = selector => {
    const bounds = elements[selector]?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return null;
    const x = bounds.x + Math.min(bounds.width / 2, 80);
    const y = bounds.y + Math.min(bounds.height / 2, 110);
    return document.elementsFromPoint(x, y).map(node => [node.localName, node.className || ""]);
  };
  const sizes = Object.fromEntries(Object.entries(elements).map(([key, node]) => [key, describe(node)]));
  const scrollOwner = Object.entries(elements).find(([, node]) => node === document.scrollingElement)?.[0] ?? null;
  const result = { id, viewport: [innerWidth, innerHeight], scrollOwner, sizes, hits: { main: hit("main"), sidebar: hit("sidebar") } };
  parent.postMessage(result, "*");
}

function fixture(item) {
  const nav = (className, count) => `<aside class="${className}"><nav class="navigation">${Array.from({ length: count },
    (_, index) => `<a class="navLink" href="#nav-${index}">메뉴 ${index + 1}</a>`).join("")}</nav></aside>`;
  const body = `<section class="content"><div class="pageHeading"><h1>ADM 일반 화면</h1></div>
    <div class="fixtureRows">${Array.from({ length: 28 }, (_, index) => `<p>본문 ${index + 1}</p>`).join("")}</div></section>`;
  const shell = `<div class="shell" data-admin-workspace-shell>
    <header class="header"><div class="brand">TDK <span>관리센터</span></div><div class="userArea">담당자</div></header>
    <div class="workspace" data-admin-workspace>${nav("sidebar", item.shortSidebar ? 3 : 30)}
    <main class="main" data-admin-main id="admin-main">${body}</main></div>
    ${item.drawer ? `<button class="mobileOverlay" aria-label="메뉴 닫기"></button><aside class="mobileDrawer" role="dialog"><div class="mobileDrawerHeader">메뉴</div>${nav("sidebar mobileDrawerSidebar", 30)}</aside>` : ""}
    </div>`;
  // Keep Tailwind's actual reset and the three root utilities used by ADM.
  const globals = item.css.global.replace(/^\s*@(?:import|source)[^;]+;/gm, "");
  const utilities = ".h-full{height:100%}.min-h-full{min-height:100%}.flex{display:flex}.flex-col{flex-direction:column}.antialiased{-webkit-font-smoothing:antialiased}";
  const rows = ".fixtureRows > p{height:46px;border-bottom:1px solid #ddd;padding:8px}";
  const comparison = item.definiteShell
    ? "@media (min-width:768px){.shell{flex:none}}"
    : item.allowChain ? ".workspace > .sidebar,.main{overscroll-behavior-y:auto}" : "";
  return `<!doctype html><html class="h-full antialiased"><head><meta charset="utf-8"><style>
    ${preflight}\n${globals}\n${utilities}\n${item.bare || item.withoutAdminCss ? "" : item.css.adm}\n${rows}\n${comparison}
    </style></head><body class="min-h-full flex flex-col"${item.drawer || item.rootLocked ? ' style="overflow:hidden"' : ""}>
    ${item.bare ? body : shell}
    <script>window.addEventListener("load", () => (${reportFixture.toString()})(${JSON.stringify(item.id)}));</script>
    </body></html>`;
}

const encode = value => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");
const output = resolve(process.argv[2] ?? resolve(appPath, ".codex-backups/adm-scroll-history.html"));
const stage = process.argv[3];
const selected = stage ? cases.filter(item => item.id === stage) : cases;
if (!selected.length) throw new Error(`Unknown stage: ${stage}`);
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `<!doctype html><html lang="ko"><meta charset="utf-8"><title>ADM 스크롤 이력 비교</title>
<style>body{font:16px system-ui;margin:16px}iframe{display:block;max-width:none;border:1px solid #aaa}section{margin:24px 0}</style>
<h1>ADM 스크롤 이력 비교</h1><p>각 프레임 안에서 왼쪽 메뉴와 오른쪽 본문에 휠을 돌려 비교합니다.</p>
<pre id="results">[]</pre>
<script>
const reports = new Map();
window.addEventListener("message", event => {
  const frames = [...document.querySelectorAll("iframe")];
  if (!frames.some(frame => frame.contentWindow === event.source) || !event.data?.sizes) return;
  reports.set(event.data.id, event.data);
  document.getElementById("results").textContent = JSON.stringify([...reports.values()]);
});
</script>
${selected.map(item => `<section><h2>${item.label}</h2><iframe title="${item.id}" width="${item.width}" height="${item.height}" srcdoc="${encode(fixture(item))}"></iframe></section>`).join("\n")}`);
console.log(output);
