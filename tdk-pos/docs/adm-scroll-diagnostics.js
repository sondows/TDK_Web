/* Run in the top-frame DevTools Console on an authenticated ADM page. */
(() => {
  const mainSelector = "[data-admin-main], #admin-main";
  const layerSelector = [
    "dialog", "[role=dialog]", "[aria-modal=true]", "[popover]:popover-open",
    "#admin-mobile-drawer", '[class*="mobileOverlay"]', '[class*="exitOverlay"]',
    ".fixed.inset-0", "nextjs-portal", "iframe",
  ].join(", ");
  if (!document.querySelector(mainSelector)) {
    console.warn("ADM 본문을 찾지 못했습니다. 로그인 후 문제 화면의 최상위 프레임에서 실행하세요.");
    return;
  }

  window.admScrollDiag?.stop();
  const listeners = new AbortController();
  const ids = new WeakMap();
  const records = { input: [], scroll: [], marks: [] };
  const counts = { trustedWheel: 0, untrustedWheel: 0, navigationKey: 0, scroll: 0 };
  const pending = new Map();
  const inputs = new WeakMap();
  const navigationKeys = new Set(["PageDown", "PageUp", "ArrowDown", "ArrowUp"]);
  let nextId = 0;
  let pointer = null;
  let lastWheel = -Infinity;
  const start = performance.now();
  const startedAt = new Date().toISOString();
  const elapsed = () => Math.round(performance.now() - start);

  function adminLayout() {
    const main = document.querySelector(mainSelector);
    const workspace = main?.closest("[data-admin-workspace]") ?? main?.parentElement;
    return {
      main, workspace,
      sidebar: workspace?.querySelector(":scope > aside") ?? null,
      shell: workspace?.closest("[data-admin-workspace-shell]") ?? workspace?.parentElement ?? null,
    };
  }

  function identify(node) {
    if (!node) return null;
    if (node === window) return "window";
    if (node === document) return "document";
    if (!(node instanceof Element)) return node.nodeName ?? null;
    if (!ids.has(node)) ids.set(node, ++nextId);
    const className = [...node.classList].slice(0, 10).join(" ");
    return {
      id: ids.get(node),
      tag: node.localName,
      ...(className && { className }),
      ...(node.getAttribute("role") && { role: node.getAttribute("role") }),
      ...(node.matches(mainSelector) && { adminMain: true }),
      ...(node.matches("[data-admin-workspace] > aside") && { adminSidebar: true }),
      ...(node === document.scrollingElement && { documentScroller: true }),
    };
  }

  function measure(node, withStyle = false) {
    if (!node) return null;
    const result = {
      element: identify(node),
      connected: node.isConnected,
      scrollTop: node.scrollTop,
      scrollLeft: node.scrollLeft,
      scrollHeight: node.scrollHeight,
      clientHeight: node.clientHeight,
      scrollWidth: node.scrollWidth,
      clientWidth: node.clientWidth,
    };
    if (!withStyle) return result;
    const style = getComputedStyle(node);
    const rect = node.getBoundingClientRect();
    return { ...result, style: {
      overflow: style.overflow,
      overflowY: style.overflowY,
      overflowX: style.overflowX,
      overscrollY: style.overscrollBehaviorY,
      display: style.display,
      position: style.position,
      inset: style.inset,
      width: style.width,
      height: style.height,
      minHeight: style.minHeight,
      maxHeight: style.maxHeight,
      gridRows: style.gridTemplateRows,
      flexBasis: style.flexBasis,
      flexGrow: style.flexGrow,
      flexShrink: style.flexShrink,
      touchAction: style.touchAction,
      pointerEvents: style.pointerEvents,
      zIndex: style.zIndex,
      transform: style.transform,
      isolation: style.isolation,
      contain: style.contain,
      filter: style.filter,
      visibility: style.visibility,
      opacity: style.opacity,
      inlineOverflow: node.style?.overflow ?? "",
      inert: node.hasAttribute("inert"),
      ariaHidden: node.getAttribute("aria-hidden") === "true",
      nativeModal: node.matches(":modal"),
      open: node.hasAttribute("open"),
      hidden: node.hasAttribute("hidden"),
    }, rect: { x: rect.x, y: rect.y, width: rect.width, height: rect.height } };
  }

  const pointOf = event => ({ x: event.clientX, y: event.clientY });

  function coversPoint(node, point) {
    if (!node || !point) return false;
    const { left, right, top, bottom } = node.getBoundingClientRect();
    return point.x >= left && point.x < right && point.y >= top && point.y < bottom;
  }

  function pseudoLayers(node) {
    const layers = {};
    const nativeModal = node.matches(":modal");
    for (const pseudo of ["::before", "::after", ...(nativeModal ? ["::backdrop"] : [])]) {
      const style = getComputedStyle(node, pseudo);
      if (pseudo !== "::backdrop" && (style.content === "none" || style.content === "normal")) continue;
      layers[pseudo] = {
        position: style.position, inset: style.inset, width: style.width, height: style.height,
        pointerEvents: style.pointerEvents, visibility: style.visibility, display: style.display,
        opacity: style.opacity, transform: style.transform, zIndex: style.zIndex,
      };
    }
    return layers;
  }

  function shadowStacks(nodes, point) {
    return nodes.flatMap(host => {
      const root = host.shadowRoot;
      if (!root?.elementsFromPoint) return [];
      const hits = root.elementsFromPoint(point.x, point.y).filter(node => node.getRootNode() === root);
      if (!hits.length) return [];
      return [{ host: identify(host), layers: hits.map(node => measure(node, true)) }, ...shadowStacks(hits, point)];
    });
  }

  function hitTest(point, eventPath = null) {
    if (!point) return null;
    const top = document.elementFromPoint(point.x, point.y);
    const hits = document.elementsFromPoint(point.x, point.y);
    const { main, sidebar } = adminLayout();
    const paneRelation = pane => {
      if (!pane) return null;
      return {
        element: identify(pane),
        boundsContainPoint: coversPoint(pane, point),
        topInside: top !== null && pane.contains(top),
        hitStackIncludesPane: hits.includes(pane),
        eventPathIncludesPane: eventPath?.includes(pane) ?? null,
      };
    };
    return {
      elementFromPoint: identify(top),
      elementsFromPoint: hits.map(identify),
      layers: hits.map(node => ({ ...measure(node, true), pseudoElements: pseudoLayers(node) })),
      openShadowRoots: shadowStacks(hits, point),
      main: paneRelation(main),
      sidebar: paneRelation(sidebar),
    };
  }

  function measureLayerCandidates(point) {
    return [...document.querySelectorAll(layerSelector)].slice(0, 40)
      .map(node => ({ ...measure(node, true), boundsContainPoint: coversPoint(node, point) }));
  }

  function snapshot(watched = [], withStyle = false) {
    const { main, sidebar, shell } = adminLayout();
    return {
      atMs: elapsed(),
      documentScroller: measure(document.scrollingElement, withStyle),
      shell: measure(shell, withStyle),
      sidebar: measure(sidebar, withStyle),
      main: measure(main, withStyle),
      watched: watched.map(node => measure(node, withStyle)),
    };
  }

  function append(list, value, limit) {
    list.push(value);
    if (list.length > limit) list.shift();
  }

  function observeInput(event) {
    if (event.type === "wheel" && !event.isTrusted) {
      counts.untrustedWheel++;
      return;
    }
    let point = pointer;
    if (event.type === "wheel") {
      counts.trustedWheel++;
      point = pointer = pointOf(event);
      if (performance.now() - lastWheel < 90) return;
      lastWheel = performance.now();
    } else {
      if (!event.isTrusted || !navigationKeys.has(event.key)) return;
      counts.navigationKey++;
    }

    const path = event.composedPath();
    const layerHit = hitTest(point, path);
    const pathElements = path.filter(node => node instanceof Element);
    const context = [...new Set([
      ...pathElements,
      document.body,
      document.documentElement,
    ])].filter(Boolean);
    const ancestors = context.map(node => measure(node, true));
    const watched = context.filter(node =>
      node.scrollHeight > node.clientHeight ||
      node.matches("html, body, dialog, [role=dialog], [data-admin-workspace]"));
    const entry = {
      type: event.type,
      atMs: elapsed(),
      isTrusted: event.isTrusted,
      point,
      ...(event.type === "wheel" ? {
        deltaX: event.deltaX, deltaY: event.deltaY, deltaZ: event.deltaZ,
        deltaMode: event.deltaMode, ctrlKey: event.ctrlKey, shiftKey: event.shiftKey,
      } : { key: event.key }),
      cancelable: event.cancelable,
      target: identify(event.target),
      composedPath: path.map(identify),
      hitTest: layerHit,
      layerCandidates: measureLayerCandidates(point),
      ancestors,
      verticalScrollCandidates: ancestors.filter((entry, index) =>
        pathElements.includes(context[index]) &&
        entry.scrollHeight > entry.clientHeight && /^(auto|scroll|overlay)$/.test(entry.style.overflowY))
        .map(entry => entry.element),
      phases: [],
      before: snapshot(watched),
    };
    inputs.set(event, entry);
    phase(event, "window capture");
    append(records.input, entry, 12);

    const frame = requestAnimationFrame(() => {
      entry.nextFrame = snapshot(watched);
      entry.defaultPreventedAtFrame = event.defaultPrevented;
    });
    const afterDispatch = setTimeout(() => {
      entry.afterDispatch = snapshot(watched);
      entry.defaultPreventedAfterDispatch = event.defaultPrevented;
    }, 0);
    const later = setTimeout(() => {
      entry.after450ms = snapshot(watched);
      pending.delete(entry);
    }, 450);
    pending.set(entry, { frame, afterDispatch, later });
  }

  function phase(event, name) {
    inputs.get(event)?.phases.push({ name, atMs: elapsed(), defaultPrevented: event.defaultPrevented });
  }

  function listen(target, type, handler, capture = false) {
    target.addEventListener(type, handler, { capture, passive: true, signal: listeners.signal });
  }

  for (const type of ["wheel", "keydown"]) {
    listen(window, type, observeInput, true);
    listen(document, type, event => phase(event, "document capture"), true);
    listen(document, type, event => phase(event, "document bubble"));
    listen(window, type, event => phase(event, "window bubble"));
  }
  listen(window, "pointermove", event => { if (event.isTrusted) pointer = pointOf(event); }, true);
  listen(window, "scroll", event => {
    const target = event.target === document ? document.scrollingElement : event.target;
    if (!(target instanceof Element)) return;
    counts.scroll++;
    append(records.scroll, { ...measure(target), atMs: elapsed() }, 70);
  }, true);

  function mark(label) {
    append(records.marks, {
      label: String(label).slice(0, 80), path: location.pathname, point: pointer,
      hitTest: hitTest(pointer),
      layerCandidates: measureLayerCandidates(pointer),
      html: measure(document.documentElement, true),
      body: measure(document.body, true),
      workspace: measure(adminLayout().workspace, true),
      ...snapshot([], true),
    }, 12);
  }

  function staticResource(url) {
    try {
      const parsed = new URL(url, location.origin);
      return parsed.origin === location.origin && parsed.pathname.startsWith("/_next/static/") ? parsed.pathname : null;
    } catch {
      return null;
    }
  }

  function report() {
    mark("export");
    const resources = performance.getEntriesByType("resource").flatMap(entry => {
      const path = staticResource(entry.name);
      if (!path) return [];
      return [{
        path, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize,
        responseStatus: entry.responseStatus, deliveryType: entry.deliveryType,
        workerStart: entry.workerStart,
      }];
    });
    return JSON.stringify({
      version: 3,
      origin: location.origin, path: location.pathname, startedAt,
      viewport: { width: innerWidth, height: innerHeight, scale: visualViewport?.scale },
      browser: navigator.userAgent.match(/(?:Chrome|Edg)\/[\d.]+/g),
      buildId: window.__NEXT_DATA__?.buildId ?? null,
      navigationType: performance.getEntriesByType("navigation")[0]?.type ?? null,
      serviceWorkerControlled: Boolean(navigator.serviceWorker?.controller),
      assets: [...new Set([...document.querySelectorAll("script[src], link[rel=stylesheet]")]
        .map(node => staticResource(node.src || node.href)).filter(Boolean))],
      resources,
      counts,
      ...records,
    }, null, 2);
  }

  function stop() {
    listeners.abort();
    for (const { frame, afterDispatch, later } of pending.values()) {
      cancelAnimationFrame(frame);
      clearTimeout(afterDispatch);
      clearTimeout(later);
    }
    pending.clear();
  }

  window.admScrollDiag = { mark, report, stop };
  mark("start");
  console.info("ADM 휠 계측 시작. 화면에서 휠을 돌린 후 콘솔에서 copy(admScrollDiag.report())를 실행하세요.");
})();
