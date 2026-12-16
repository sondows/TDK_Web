import { and, asc, eq } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db } from "@/db";
import { webtoons } from "@/db/schema";
import { requireWebtoonManager } from "@/lib/webtoon-admin-auth";
import { isWebtoonSlug } from "@/lib/webtoon-model";
import { getAdminWebtoon, listAdminWebtoons } from "@/lib/webtoons";

export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  try {
    const [webtoonList, settings] = await Promise.all([listAdminWebtoons(), import("@/lib/webtoons").then(module => module.getWebtoonDisplaySettings())]);
    return Response.json({ success: true, webtoons: webtoonList, settings }, { headers: noStore });
  } catch {
    return Response.json({ success: false, message: "웹툰 목록을 불러오지 못했습니다." }, { status: 503, headers: noStore });
  }
}

export async function POST(request: Request) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  try {
    const body = await request.json() as { titleKo?: unknown; slug?: unknown };
    const titleKo = typeof body.titleKo === "string" ? body.titleKo.trim() : "새 웹툰";
    const slug = body.slug === undefined ? `webtoon-${randomUUID().slice(0, 8)}` : body.slug;
    if (!titleKo || new TextEncoder().encode(titleKo).length > 480 || !isWebtoonSlug(slug)) {
      return Response.json({ success: false, message: "웹툰 제목 또는 공개 주소가 올바르지 않습니다." }, { status: 400, headers: noStore });
    }
    const id = await db.transaction(async tx => {
      const rows = await tx.select({ sortOrder: webtoons.sortOrder }).from(webtoons).orderBy(asc(webtoons.sortOrder)).for("update");
      const sortOrder = rows.length ? Math.max(...rows.map(row => Number(row.sortOrder))) + 1 : 0;
      const [result] = await tx.insert(webtoons).values({ slug, titleKo, contentJson: "[]", translationsJson: "{}",
        qrEnabled: 0, publicEnabled: 0, sortOrder, revision: 0, updatedByStaffId: auth.staff.staffId });
      return Number(result.insertId);
    });
    return Response.json({ success: true, webtoon: await getAdminWebtoon(id) }, { status: 201, headers: noStore });
  } catch (error) {
    const code = (error as { code?: string }).code;
    console.error("Admin webtoon creation failed", { code: code ?? "UNKNOWN" });
    const duplicate = code === "ER_DUP_ENTRY";
    const schemaMissing = code === "ER_NO_SUCH_TABLE" || code === "ER_BAD_FIELD_ERROR";
    const permissionDenied = code === "ER_TABLEACCESS_DENIED_ERROR" || code === "ER_DBACCESS_DENIED_ERROR" || code === "ER_COLUMNACCESS_DENIED_ERROR";
    const message = duplicate ? "이미 사용 중인 공개 주소입니다."
      : schemaMissing ? "웹툰 저장용 데이터베이스 구조가 준비되지 않았습니다. 관리자에게 문의해 주세요."
        : permissionDenied ? "웹툰 저장 권한이 부족합니다. 관리자에게 문의해 주세요."
          : "웹툰을 등록하지 못했습니다. 입력한 내용은 화면에 유지됩니다.";
    return Response.json({ success: false, message }, { status: duplicate ? 409 : schemaMissing || permissionDenied ? 503 : 500, headers: noStore });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  try {
    const body = await request.json() as { items?: unknown };
    if (!Array.isArray(body.items) || body.items.some(item => !item || typeof item !== "object"
      || !/^[1-9]\d{0,14}$/.test(String((item as { id?: unknown }).id))
      || !Number.isSafeInteger((item as { revision?: unknown }).revision))
      || new Set(body.items.map(item => String((item as { id: unknown }).id))).size !== body.items.length) {
      return Response.json({ success: false, message: "웹툰 순서 정보가 올바르지 않습니다." }, { status: 400, headers: noStore });
    }
    await db.transaction(async tx => {
      const rows = await tx.select({ id: webtoons.webtoonId, revision: webtoons.revision }).from(webtoons)
        .orderBy(asc(webtoons.sortOrder), asc(webtoons.webtoonId)).for("update");
      const items = body.items as Array<{ id: string; revision: number }>;
      const currentIds = new Set(rows.map(row => String(row.id)));
      if (rows.length !== items.length || items.some(item => !currentIds.has(item.id)
        || Number(rows.find(row => String(row.id) === item.id)?.revision) !== item.revision)) throw new Error("WEBTOON_ORDER_CONFLICT");
      for (const [sortOrder, item] of items.entries()) {
        await tx.update(webtoons).set({ sortOrder, revision: item.revision + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date() })
          .where(and(eq(webtoons.webtoonId, Number(item.id)), eq(webtoons.revision, item.revision)));
      }
    });
    return Response.json({ success: true, webtoons: await listAdminWebtoons() }, { headers: noStore });
  } catch (error) {
    const conflict = error instanceof Error && error.message === "WEBTOON_ORDER_CONFLICT";
    return Response.json({ success: false, message: conflict ? "웹툰 목록이 변경되었습니다. 새로고침해 주세요." : "웹툰 순서를 저장하지 못했습니다." }, { status: conflict ? 409 : 500, headers: noStore });
  }
}
