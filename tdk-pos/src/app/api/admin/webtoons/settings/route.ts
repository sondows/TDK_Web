import { eq } from "drizzle-orm";
import { db } from "@/db";
import { webtoonDisplaySettings } from "@/db/schema";
import { requireWebtoonManager } from "@/lib/webtoon-admin-auth";
import { isWebtoonDisplayColumns, parseWebtoonDisplayTranslations, webtoonSourceHash } from "@/lib/webtoon-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function PUT(request: Request) {
  const auth = await requireWebtoonManager();
  if ("error" in auth) return auth.error;
  const body = await request.json().catch(() => null) as { titleKo?: unknown; translations?: unknown; columns?: unknown; revision?: unknown } | null;
  const titleKo = typeof body?.titleKo === "string" ? body.titleKo.trim() : "";
  const translations = parseWebtoonDisplayTranslations(body?.translations);
  if (!body || !titleKo || new TextEncoder().encode(titleKo).length > 200 || !translations || !isWebtoonDisplayColumns(body.columns) || !Number.isSafeInteger(body.revision)) return Response.json({ success: false }, { status: 400, headers });
  const columns = body.columns as 1 | 2;
  const requestedRevision = Number(body.revision);
  try {
    const revision = await db.transaction(async tx => {
      const [row] = await tx.select().from(webtoonDisplaySettings).where(eq(webtoonDisplaySettings.settingId, 1)).limit(1).for("update");
      if (Number(row?.revision ?? 0) !== requestedRevision) throw new Error("REVISION_CONFLICT");
      const oldTranslations = parseWebtoonDisplayTranslations(row?.translationsJson) ?? {};
      const values = Object.fromEntries(Object.entries(translations).map(([locale, value]) => [locale, {
        ...value,
        sourceHash: value?.text === oldTranslations[locale as keyof typeof oldTranslations]?.text && value?.sourceHash !== webtoonSourceHash(titleKo)
          ? value.sourceHash : webtoonSourceHash(titleKo),
      }]));
      await tx.insert(webtoonDisplaySettings).values({ settingId: 1, listTitleKo: titleKo, translationsJson: JSON.stringify(values), columns,
        revision: requestedRevision + 1, updatedByStaffId: auth.staff.staffId, updatedAt: new Date() }).onDuplicateKeyUpdate({ set: {
        listTitleKo: titleKo, translationsJson: JSON.stringify(values), columns, revision: requestedRevision + 1,
        updatedByStaffId: auth.staff.staffId, updatedAt: new Date(),
      } });
      return requestedRevision + 1;
    });
    return Response.json({ success: true, revision }, { headers });
  } catch (error) { const conflict = error instanceof Error && error.message === "REVISION_CONFLICT"; return Response.json({ success: false, message: conflict ? "Settings changed; reload and try again." : undefined }, { status: conflict ? 409 : 500, headers }); }
}
