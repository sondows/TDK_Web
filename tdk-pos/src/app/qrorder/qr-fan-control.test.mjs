import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = readFileSync(new URL("./QrFanControl.tsx", import.meta.url), "utf8");

test("bottom fan action keeps the icon and shows only a known ON or OFF state", () => {
  assert.match(source, /const statusLabel = confirmedState === "on" \? "ON" : confirmedState === "off" \? "OFF" : ""/);
  assert.match(source, /<svg aria-hidden="true" className="size-6"/);
  assert.match(source, /\{statusLabel && <span className="max-w-full truncate text-\[11px\] leading-tight">\{statusLabel\}<\/span>\}/);
  assert.doesNotMatch(source, /<span className="text-\[11px\] leading-tight">선풍기<\/span>/);
});

test("fan dialog uses actual state for a large two-way slide toggle and prevents redundant commands", () => {
  assert.match(source, /fan\?\.name \?\? "선풍기"/);
  assert.match(source, /role="group" aria-label="선풍기 전원"|aria-label="선풍기 전원"[^>]*role="group"/);
  assert.match(source, /w-4\/5 grid-cols-2 rounded-full bg-\[#E5E7EB\]/);
  assert.match(source, /duration-200[^`]*bg-\[#2459DF\]/);
  assert.match(source, /translate-x-full bg-\[#64748B\]/);
  assert.match(source, /fan\.state === state\) return/);
  assert.doesNotMatch(source, /현재 상태:|>켜기<|>끄기</);

  const commandHandler = source.slice(source.indexOf("const command = async"), source.indexOf("const selectState"));
  assert.doesNotMatch(commandHandler, /setFan\(current => current \? \{ \.\.\.current, state: "unknown" \}/);
});
