import { requireQrNoticeManager } from "@/lib/qr-notice-admin-auth";
import { listQrContentWebtoonChoices } from "@/lib/qr-content";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireQrNoticeManager();
  if ("error" in auth) return auth.error;
  try {
    const webtoons = await listQrContentWebtoonChoices();
    return Response.json({ success: true, webtoons }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ success: false, message: "웹툰 목록을 불러오지 못했습니다." }, { status: 500, headers: { "Cache-Control": "no-store" } });
  }
}
