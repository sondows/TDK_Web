import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const packageRoot = path.join(projectRoot, "node_modules", "next", "dist", "compiled", "next-devtools");
const bundlePath = path.join(packageRoot, "index.js");
const mapPath = path.join(packageRoot, "index.js.map");

function replaceOnce(input, before, after, description) {
  const first = input.indexOf(before);
  if (first < 0) {
    if (input.includes(after)) return input;
    throw new Error(`Next.js devtools patch target not found: ${description}`);
  }
  if (input.indexOf(before, first + before.length) >= 0) {
    throw new Error(`Next.js devtools patch target is ambiguous: ${description}`);
  }
  return input.slice(0, first) + after + input.slice(first + before.length);
}

export function patchBundle(input) {
  let output = input;
  output = replaceOnce(output,
    'function f(n){if("press"===r.current.state){',
    'function f(n){if(("press"===r.current.state||"drag"===r.current.state)&&r.current.pointerId!==n.pointerId)return;if("press"===r.current.state){',
    "pointer-move pointer ID filtering");
  output = replaceOnce(output,
    'r.current={state:"press"},window.addEventListener("pointermove",f),window.addEventListener("pointerup",p),null!==n.current&&(n.current(),n.current=null),n.current=()=>{window.removeEventListener("pointermove",f),window.removeEventListener("pointerup",p)}',
    'r.current={state:"press",pointerId:a.pointerId},null!==n.current&&(n.current(),n.current=null),window.addEventListener("pointermove",f),window.addEventListener("pointerup",p),window.addEventListener("pointercancel",p),window.addEventListener("lostpointercapture",p),n.current=()=>{window.removeEventListener("pointermove",f),window.removeEventListener("pointerup",p),window.removeEventListener("pointercancel",p),window.removeEventListener("lostpointercapture",p)}',
    "pointer listeners and cleanup");
  output = replaceOnce(output,
    'onPointerDown:function(a){0!==a.button||',
    'onPointerDown:function(a){if(a.isPrimary===!1||"press"===r.current.state||"drag"===r.current.state)return;0!==a.button||',
    "primary pointer and concurrent pointer guard");
  output = replaceOnce(output,
    'function p(){let t=function(e){if(e.length<2)',
    'function p(n){if(!n||!("press"===r.current.state||"drag"===r.current.state)||r.current.pointerId!==n.pointerId)return;let t=function(e){if(e.length<2)',
    "pointerup and pointercancel state guard");
  output = replaceOnce(output,
    '"drag"===r.current.state&&t.current?.releasePointerCapture(r.current.pointerId),',
    '"drag"===r.current.state&&t.current?.hasPointerCapture(r.current.pointerId)&&safeReleasePointerCapture(t.current,r.current.pointerId),',
    "guarded pointer capture release");
  output = replaceOnce(output,
    't.current?.setPointerCapture(n.pointerId),',
    'safeSetPointerCapture(t.current,n.pointerId),',
    "safe pointer capture set");
  if (!output.includes("function safeReleasePointerCapture(element,pointerId)")) {
    output = replaceOnce(output,
      'function f(n){if(("press"===r.current.state||"drag"===r.current.state)&&r.current.pointerId!==n.pointerId)return;',
      'function safeReleasePointerCapture(element,pointerId){try{element.releasePointerCapture(pointerId)}catch(error){if(!(error instanceof DOMException&&error.name==="NotFoundError"))throw error}}function safeSetPointerCapture(element,pointerId){if(!element||!element.isConnected)return;try{element.setPointerCapture(pointerId)}catch(error){if(!(error instanceof DOMException&&error.name==="NotFoundError"))throw error}}function f(n){if(("press"===r.current.state||"drag"===r.current.state)&&r.current.pointerId!==n.pointerId)return;',
      "narrow pointer capture error handling");
  }
  output = replaceOnce(output,
    '(0,E.useLayoutEffect)(()=>{e.disabled&&l()},[l,e.disabled])',
    '(0,E.useLayoutEffect)(()=>{e.disabled&&l();return()=>l()},[l,e.disabled])',
    "unmount cleanup");
  return output;
}

export function patchSourceMap(input) {
  const map = JSON.parse(input);
  const sourceIndex = map.sources.findIndex((source) => source.endsWith("/dev-tools-indicator/draggable.tsx"));
  if (sourceIndex < 0 || typeof map.sourcesContent?.[sourceIndex] !== "string") {
    throw new Error("Next.js devtools draggable.tsx source map entry not found");
  }
  let source = map.sourcesContent[sourceIndex];
  const sourceReplacements = [
    ["    | { state: 'idle' | 'press' | 'drag-end' }", "    | { state: 'idle' | 'drag-end' }\n    | { state: 'press'; pointerId: number }"],
    ["    if (machine.current.state === 'drag') {\n      ref.current?.releasePointerCapture(machine.current.pointerId)\n    }", "    if (machine.current.state === 'drag') {\n      const element = ref.current\n      const pointerId = machine.current.pointerId\n      if (element?.hasPointerCapture(pointerId)) {\n        try {\n          element.releasePointerCapture(pointerId)\n        } catch (error) {\n          if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error\n        }\n      }\n    }"],
    ["  useLayoutEffect(() => {\n    if (options.disabled) {\n      cancel()\n    }\n  }, [cancel, options.disabled])", "  useLayoutEffect(() => {\n    if (options.disabled) cancel()\n    return cancel\n  }, [cancel, options.disabled])"],
    ["    if (e.button !== 0) {", "    if (e.button !== 0 || e.isPrimary === false || machine.current.state === 'press' || machine.current.state === 'drag') {"],
    ["    machine.current = { state: 'press' }", "    cleanup.current?.()\n    cleanup.current = null\n    machine.current = { state: 'press', pointerId: e.pointerId }"],
    ["    cleanup.current?.()\n    cleanup.current = null\n    machine.current = { state: 'press', pointerId: e.pointerId }\n    window.addEventListener('pointermove', onPointerMove)\n    window.addEventListener('pointerup', onPointerUp)\n\n    if (cleanup.current !== null) {\n      cleanup.current()\n      cleanup.current = null\n    }\n    cleanup.current = () => {\n      window.removeEventListener('pointermove', onPointerMove)\n      window.removeEventListener('pointerup', onPointerUp)\n    }", "    cleanup.current?.()\n    cleanup.current = null\n    machine.current = { state: 'press', pointerId: e.pointerId }\n    window.addEventListener('pointermove', onPointerMove)\n    window.addEventListener('pointerup', onPointerUp)\n    window.addEventListener('pointercancel', onPointerUp)\n    window.addEventListener('lostpointercapture', onPointerUp)\n    cleanup.current = () => {\n      window.removeEventListener('pointermove', onPointerMove)\n      window.removeEventListener('pointerup', onPointerUp)\n      window.removeEventListener('pointercancel', onPointerUp)\n      window.removeEventListener('lostpointercapture', onPointerUp)\n    }"],
    ["  function onPointerMove(e: PointerEvent) {\n    if (machine.current.state === 'press') {", "  function onPointerMove(e: PointerEvent) {\n    if ((machine.current.state === 'press' || machine.current.state === 'drag') && machine.current.pointerId !== e.pointerId) return\n    if (machine.current.state === 'press') {"],
    ["  function onPointerUp() {\n    const velocity", "  function onPointerUp(e: PointerEvent) {\n    if ((machine.current.state !== 'press' && machine.current.state !== 'drag') || machine.current.pointerId !== e.pointerId) return\n    const velocity"],
    ["        machine.current = { state: 'drag', pointerId: e.pointerId }\n        ref.current?.setPointerCapture(e.pointerId)", "        machine.current = { state: 'drag', pointerId: e.pointerId }\n        const element = ref.current\n        if (element?.isConnected) {\n          try {\n            element.setPointerCapture(e.pointerId)\n          } catch (error) {\n            if (!(error instanceof DOMException && error.name === 'NotFoundError')) throw error\n          }\n        }"],
  ];
  for (const [before, after] of sourceReplacements) {
    source = replaceOnce(source, before, after, `source map: ${before.slice(0, 50)}`);
  }
  map.sourcesContent[sourceIndex] = source;
  return JSON.stringify(map);
}

async function main() {
  const [bundle, sourceMap] = await Promise.all([readFile(bundlePath, "utf8"), readFile(mapPath, "utf8")]);
  const patchedBundle = patchBundle(bundle);
  const patchedSourceMap = patchSourceMap(sourceMap);
  if (patchedBundle !== bundle) await writeFile(bundlePath, patchedBundle);
  if (patchedSourceMap !== sourceMap) await writeFile(mapPath, patchedSourceMap);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
