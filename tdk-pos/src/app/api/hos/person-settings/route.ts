import { getCurrentHosStaff } from "@/lib/hos-auth";
import { readHosPersonSettings } from "@/lib/hos-person-settings-store";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!await getCurrentHosStaff()) return Response.json({ success: false },
    { status: 401, headers: { "Cache-Control": "no-store" } });
  try {
    const settings = await readHosPersonSettings();
    return Response.json({ success: true, settings }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("HOS person settings read failed", { code: (error as { code?: string }).code });
    return Response.json({ success: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
