import "server-only";

import { cookies } from "next/headers";
import { and, eq, gt, lte, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { adminSecurityOwners, staff, staffSessions } from "@/db/schema";
import { getCurrentProgramTrust } from "@/lib/program-trust";
import { createSessionToken, hashSessionToken, sessionCookieSecure, type CurrentStaff } from "@/lib/auth";

export const ADMIN_SESSION_COOKIE_NAME = "tdk_admin_session";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 8;
const ADMIN_TOKEN_PREFIX = "admin.";

export const adminSessionCookieOptions = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: sessionCookieSecure,
  maxAge: ADMIN_SESSION_MAX_AGE_SECONDS,
  path: "/",
};

export function normalizeAdminLoginId(value: unknown) {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidAdminLoginId(value: string) {
  return /^[a-z][a-z0-9._-]{2,31}$/.test(value);
}

export function createAdminSessionToken() {
  return `${ADMIN_TOKEN_PREFIX}${createSessionToken()}`;
}

type AuthReader = Pick<typeof db, "select">;

export async function getCurrentAdminStaff(tx?: AuthReader): Promise<CurrentStaff | null> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!token?.startsWith(ADMIN_TOKEN_PREFIX)) return null;
  const query = (tx ?? db).select({
    staffId: staff.staffId,
    managedDeviceId: staffSessions.managedDeviceId,
    trustTokenId: staffSessions.trustTokenId,
    staffCode: staff.staffCode,
    loginId: staff.adminLoginId,
    name: staff.name,
    role: staff.role,
  }).from(staffSessions).innerJoin(staff, eq(staffSessions.staffId, staff.staffId)).where(and(
    eq(staffSessions.sessionTokenHash, hashSessionToken(token)),
    eq(staffSessions.status, "ACTIVE"),
    eq(staffSessions.sessionType, "ADMIN"),
    // logged_in_at is populated by the database CURRENT_TIMESTAMP, so compare
    // against that same database clock instead of a UTC application timestamp.
    gt(staffSessions.loggedInAt, sql`DATE_SUB(NOW(), INTERVAL ${sql.raw(String(ADMIN_SESSION_MAX_AGE_SECONDS))} SECOND)`),
    lte(staffSessions.loggedInAt, sql`NOW()`),
    eq(staff.isActive, 1),
    ne(staff.staffCode, "000"),
    eq(staff.adminEnabled, 1),
  )).limit(1);
  const [member] = tx ? await query.for("update") : await query;
  if (!member) return null;
  const trust = await getCurrentProgramTrust("ADM", { tokenId: member.trustTokenId ?? undefined }, tx);
  return trust && member.trustTokenId === trust.tokenId ? member : null;
}

export type OwnerSecurityState = "NOT_OWNER" | "OWNER_UNCONFIGURED" | "NEEDS_REAUTH" | "AUTHORIZED";

export async function getOwnerSecurityState(tx?: AuthReader): Promise<OwnerSecurityState> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE_NAME)?.value;
  if (!token?.startsWith(ADMIN_TOKEN_PREFIX)) return "NOT_OWNER";
  const query = (tx ?? db).select({
    staffId: staff.staffId, isActive: staff.isActive,
    adminEnabled: staff.adminEnabled,
    ownerStaffId: adminSecurityOwners.staffId,
    masterPasswordHash: staff.securityPasswordHash,
    ownerReauthenticatedAt: staffSessions.ownerReauthenticatedAt,
  }).from(staffSessions)
    .innerJoin(staff, eq(staffSessions.staffId, staff.staffId))
    .leftJoin(adminSecurityOwners, eq(adminSecurityOwners.staffId, staff.staffId))
    .where(and(eq(staffSessions.sessionTokenHash, hashSessionToken(token)), eq(staffSessions.sessionType, "ADMIN"),
      eq(staffSessions.status, "ACTIVE"), eq(staff.isActive, 1), eq(staff.adminEnabled, 1), ne(staff.staffCode, "000")))
    .limit(1);
  const [record] = tx ? await query.for("update") : await query;
  if (!record || record.ownerStaffId !== record.staffId) return "NOT_OWNER";
  if (!record.masterPasswordHash) return "OWNER_UNCONFIGURED";
  const freshAfter = new Date(Date.now() - 5 * 60 * 1000);
  return record.ownerReauthenticatedAt && record.ownerReauthenticatedAt >= freshAfter ? "AUTHORIZED" : "NEEDS_REAUTH";
}

export async function isDesignatedOwnerStaff(staffId: number) {
  const [record] = await db.select({ ownerStaffId: adminSecurityOwners.staffId })
    .from(adminSecurityOwners).where(eq(adminSecurityOwners.staffId, staffId)).limit(1);
  return record?.ownerStaffId === staffId;
}

export async function requireOwnerSecurityAccess(tx?: AuthReader) {
  if (!await getCurrentAdminStaff(tx)) return Response.json(
    { success: false, message: "관리센터 로그인 및 승인된 ADM 기기가 필요합니다." }, { status: 401 },
  );
  const state = await getOwnerSecurityState(tx);
  if (state === "AUTHORIZED") return null;
  const status = state === "NOT_OWNER" ? 403 : 428;
  return Response.json({ success: false, code: state, message: state === "NOT_OWNER" ? "OWNER 보안 권한이 필요합니다." : "관리자 보안 비밀번호 인증이 필요합니다." }, { status });
}

export async function requireAdminAccess() {
  const member = await getCurrentAdminStaff();
  return member ? null : Response.json(
    { success: false, message: "ADM 사용 권한이 필요합니다." }, { status: 403 },
  );
}

/** Management APIs shared with POS keep POS permissions when no admin session is present. */
export async function requireAdminAccessForAdminSession() {
  if ((await cookies()).has(ADMIN_SESSION_COOKIE_NAME)) return requireAdminAccess();
  return null;
}
