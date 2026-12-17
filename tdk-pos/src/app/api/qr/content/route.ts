import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { listCustomerQrContent } from "@/lib/qr-content";
import { parseQrContentArea } from "@/lib/qr-content-model";
import { isWebtoonLocale } from "@/lib/webtoon-model";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  if (!(await resolveQrOrderRequest(request, false))) return Response.json({ success: false }, { status: 401, headers });
  const url = new URL(request.url);
  const area = parseQrContentArea(url.searchParams.get("screen"), url.searchParams.get("position"));
  if (!area) return Response.json({ success: false, message: "화면 및 표시 위치를 확인해 주세요." }, { status: 400, headers });
  const rawLocale = url.searchParams.get("locale");
  const locale = isWebtoonLocale(rawLocale) ? rawLocale : "ko";
  try {
    const items = await listCustomerQrContent(area.screen, area.position, locale);
    return Response.json({ success: true, area, items }, { headers });
  } catch {
    return Response.json({ success: false, message: "안내 콘텐츠를 불러오지 못했습니다." }, { status: 500, headers });
  }
}
