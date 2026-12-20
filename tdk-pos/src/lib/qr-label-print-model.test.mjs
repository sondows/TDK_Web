import assert from "node:assert/strict";
import test from "node:test";
import QRCode from "qrcode";
import sharp from "sharp";
import {
  DEFAULT_QR_LABEL_PRINT_SETTINGS,
  QR_LABEL_DEFAULT_SIZE_MM,
  QR_LABEL_MAX_SIZE_MM,
  QR_LABEL_MIN_SIZE_MM,
  QR_LABEL_QR_SIZE_MM,
  QR_LABEL_SIZE_STORAGE_KEY,
  isQrLabelPrintSettings,
  isQrLabelSizeMm,
  parseQrLabelPrintSettings,
  parseQrLabelSizeInput,
  parseQrLabelSizeMm,
  qrLabelPrintCss,
  rememberQrLabelSize,
  restoreQrLabelSize,
  qrLabelTableNo,
  qrLabelLayoutFits,
  parseQrLabelOffsetMm,
  qrLabelPositionFits,
} from "./qr-label-print-model.ts";
import { QR_LABEL_BATCH_MAX, qrLabelPrintSnapshotChanged, sortQrLabelPrintItems } from "./qr-label-print-job.ts";

test("QR-only is the default, centered, and 35 mm including its quiet zone", () => {
  assert.equal(DEFAULT_QR_LABEL_PRINT_SETTINGS.format, "QR_ONLY");
  assert.equal(QR_LABEL_QR_SIZE_MM.QR_ONLY, 35);
  assert.match(qrLabelPrintCss("QR_ONLY"), /@page\{size:40mm 40mm;margin:0\}/);
  assert.match(qrLabelPrintCss("QR_ONLY"), /width:40mm!important;height:40mm!important/);
  assert.match(qrLabelPrintCss("QR_ONLY"), /width:35mm!important;height:35mm!important/);
  assert.equal(qrLabelLayoutFits("QR_ONLY", { xTenthMm: 0, yTenthMm: 0 }), true);
  assert.equal(qrLabelLayoutFits("QR_ONLY", { xTenthMm: 26, yTenthMm: 0 }), false);
});

test("table number format keeps the 35 mm QR and its group inside one 40 mm sheet", () => {
  assert.equal(QR_LABEL_QR_SIZE_MM.TABLE_NO, 35);
  assert.equal(qrLabelLayoutFits("TABLE_NO", { xTenthMm: 0, yTenthMm: 0 }), true);
  assert.equal(qrLabelLayoutFits("TABLE_NO", { xTenthMm: 0, yTenthMm: 8 }), false);
});

test("label print CSS uses one 40 mm page with a 35 mm QR and zero page margins", () => {
  assert.match(qrLabelPrintCss("QR_ONLY"), /@page\{size:40mm 40mm;margin:0\}/);
  assert.match(qrLabelPrintCss("QR_ONLY"), /width:35mm!important;height:35mm!important/);
  assert.match(qrLabelPrintCss("TABLE_NO"), /width:35mm!important;height:35mm!important/);
  assert.match(qrLabelPrintCss("TABLE_NO"), /qr-label-print-with-table/);
});

test("custom QR size accepts only whole millimeters from 20 through 40 without changing page size", () => {
  assert.equal(QR_LABEL_MIN_SIZE_MM, 20);
  assert.equal(QR_LABEL_MAX_SIZE_MM, 40);
  assert.equal(isQrLabelSizeMm(20), true);
  assert.equal(isQrLabelSizeMm(40), true);
  assert.equal(isQrLabelSizeMm(19), false);
  assert.equal(isQrLabelSizeMm(41), false);
  assert.equal(parseQrLabelSizeInput("38"), 38);
  for (const invalid of ["19", "41", "38.5", "", "038", " 38 ", "abc"]) assert.equal(parseQrLabelSizeInput(invalid), null);
  for (const size of [20, 35, 38, 40]) {
    const css = qrLabelPrintCss("QR_ONLY", true, size);
    assert.match(css, /@page\{size:40mm 40mm;margin:0\}/);
    assert.match(css, new RegExp(`width:${size}mm!important;height:${size}mm!important`));
  }
});

test("last QR size restores from storage and invalid stored values recover to 38 mm", () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(QR_LABEL_DEFAULT_SIZE_MM, 38);
  assert.equal(parseQrLabelSizeMm(null), 38);
  assert.equal(parseQrLabelSizeMm("41"), 38);
  assert.equal(restoreQrLabelSize(storage), 38);
  assert.equal(values.get(QR_LABEL_SIZE_STORAGE_KEY), "38");
  rememberQrLabelSize(storage, 37);
  assert.equal(restoreQrLabelSize(storage), 37);
  values.set(QR_LABEL_SIZE_STORAGE_KEY, "38.5");
  assert.equal(restoreQrLabelSize(storage), 38);
  assert.equal(values.get(QR_LABEL_SIZE_STORAGE_KEY), "38");
  assert.throws(() => rememberQrLabelSize(storage, 41));
});

test("label position restores valid half millimeters and detects clipping at each edge", () => {
  for (const value of ["-3", "-1.5", "0", "0.5", "3.0"]) assert.equal(parseQrLabelOffsetMm(value), Number(value));
  for (const value of [null, "", " ", "-3.5", "3.5", "0.25", "NaN", "Infinity", "1e0"]) assert.equal(parseQrLabelOffsetMm(value), 0);
  for (const [size, x, y, fits] of [[38,-1,0,true],[40,0,0,true],[40,-1,0,false],[35,3,0,false],
    [35,0,-3,false],[35,2.5,-2.5,true],[38,0,1,true],[38,0,1.5,false]]) {
    assert.equal(qrLabelPositionFits(size, x, y), fits, JSON.stringify([size, x, y]));
  }
});

test("table number labels use the prepared target first, then current assignment", () => {
  assert.equal(qrLabelTableNo("3", "10"), "10");
  assert.equal(qrLabelTableNo("3", null), "3");
  assert.equal(qrLabelTableNo(null, null), null);
});

test("batch order sorts numeric table numbers, prepared targets, then unassigned QR by management number", () => {
  const item = (qrCodeId, managementNumber, tableNo, preparationTableNo = null) => ({ qrCodeId, managementNumber,
    targetType: "TABLE_ORDER", status: "IN_USE", tableNo, preparationTableNo, qrDataUrl: `data:${qrCodeId}` });
  const sorted = sortQrLabelPrintItems([
    item(1, "Q-4", "10"), item(2, "Q-2", "2"), item(3, "Q-1", null), item(4, "Q-3", "1"), item(5, "Q-5", "3", "12"),
  ]);
  assert.deepEqual(sorted.map(value => value.qrCodeId), [4, 2, 1, 5, 3]);
  assert.equal(QR_LABEL_BATCH_MAX, 25);
});

test("batch snapshot detects settings, QR status, and table assignment changes", () => {
  const item = { qrCodeId: 1, managementNumber: "Q-1", targetType: "TABLE_ORDER", status: "IN_USE",
    tableNo: "2", preparationTableNo: null, qrDataUrl: "data:png" };
  const settings = { revision: 2, format: "QR_ONLY", adjustments: { QR_ONLY: { xTenthMm: 0, yTenthMm: 0 } } };
  assert.equal(qrLabelPrintSnapshotChanged([item], [{ ...item, tableNo: "3" }], settings, settings), true);
  assert.equal(qrLabelPrintSnapshotChanged([item], [item], settings, { ...settings, revision: 3 }), true);
  assert.equal(qrLabelPrintSnapshotChanged([item], [{ ...item }], settings, { ...settings }), false);
});

test("multi-page label CSS assigns one page break between labels and none after the last", () => {
  const css = qrLabelPrintCss("QR_ONLY", true);
  assert.match(css, /\.qr-label-print-root:not\(\.qr-label-preview\)\{position:fixed;left:-10000px/);
  assert.match(css, /html,body\{height:auto!important;overflow:visible!important\}/);
  assert.match(css, /\.qr-label-print-job-page\{[^}]*width:40mm!important;height:40mm!important[^}]*break-after:page/);
  assert.match(css, /\.qr-label-print-job-page:last-child\{break-after:auto/);
  assert.equal((css.match(/break-after:page!important/g) ?? []).length, 1);
  assert.doesNotMatch(css, /page-break-after/);
});

test("settings keep independent offsets per format and reject invalid stored data", () => {
  const value = { ...DEFAULT_QR_LABEL_PRINT_SETTINGS, revision: 4, format: "TABLE_NO",
    adjustments: { QR_ONLY: { xTenthMm: 10, yTenthMm: -20 }, TABLE_NO: { xTenthMm: -10, yTenthMm: 20 } } };
  assert.equal(isQrLabelPrintSettings(value), true);
  assert.deepEqual(parseQrLabelPrintSettings(JSON.stringify(value)), value);
  assert.throws(() => parseQrLabelPrintSettings("{broken"));
  assert.equal(isQrLabelPrintSettings({ ...value, adjustments: { ...value.adjustments, QR_ONLY: { xTenthMm: 26, yTenthMm: 0 } } }), false);
});

test("the standalone print QR is generated locally with a white quiet zone", async () => {
  const png = await QRCode.toBuffer("https://example.com/qr-label-print-test", { type: "png", errorCorrectionLevel: "H", margin: 4,
    width: 800, color: { dark: "#000000FF", light: "#FFFFFFFF" } });
  const { data, info } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 800);
  assert.equal(info.height, 800);
  assert.deepEqual([...data.subarray(0, 4)], [255, 255, 255, 255]);
});
