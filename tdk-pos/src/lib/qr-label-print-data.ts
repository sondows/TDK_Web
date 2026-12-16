import "server-only";

import { eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/mysql-core";
import { db } from "@/db";
import { diningTables, qrCodePreparations, qrCodes, qrTableLinks } from "@/db/schema";
import { publicQrUrl, renderAdminQrPng } from "@/lib/admin-qr-export";

export async function queryQrLabelPrintRows(ids: readonly number[]) {
  const preparedTable = alias(diningTables, "prepared_table");
  return db.select({ qrCodeId: qrCodes.qrCodeId, identifier: qrCodes.identifier, managementNumber: qrCodes.managementNumber,
    targetType: qrCodes.targetType, status: qrCodes.status, tableNo: diningTables.tableNo, preparationTableNo: preparedTable.tableNo })
    .from(qrCodes).leftJoin(qrTableLinks, eq(qrTableLinks.qrCodeId, qrCodes.qrCodeId))
    .leftJoin(diningTables, eq(diningTables.tableId, qrTableLinks.tableId))
    .leftJoin(qrCodePreparations, eq(qrCodePreparations.qrCodeId, qrCodes.qrCodeId))
    .leftJoin(preparedTable, eq(preparedTable.tableId, qrCodePreparations.tableId))
    .where(inArray(qrCodes.qrCodeId, [...ids]));
}

export function renderQrLabelPng(identifier: string) {
  return renderAdminQrPng(publicQrUrl(identifier), "white");
}

export function qrLabelPrintCode(row: Awaited<ReturnType<typeof queryQrLabelPrintRows>>[number], png: Buffer) {
  return { qrCodeId: Number(row.qrCodeId), managementNumber: row.managementNumber, targetType: row.targetType,
    status: row.status === "UNUSED" && row.targetType !== "UNASSIGNED" ? "IN_USE" : row.status,
    tableNo: row.tableNo, preparationTableNo: row.preparationTableNo,
    qrDataUrl: `data:image/png;base64,${png.toString("base64")}` };
}
