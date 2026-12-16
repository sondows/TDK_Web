import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { isWebtoonLocale } from "@/lib/webtoon-model";
import { getQrWebtoon, listQrWebtoons } from "@/lib/webtoons";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "no-store" };
export async function GET(request: Request) {
  if (!(await resolveQrOrderRequest(request, false))) return Response.json({ success: false }, { status: 401, headers });
  const url = new URL(request.url);
  const localeValue = url.searchParams.get("locale");
  const locale = isWebtoonLocale(localeValue) ? localeValue : "ko";
  const id = url.searchParams.get("id");
  if (id !== null) {
    const webtoon = /^[1-9]\d{0,14}$/.test(id) ? await getQrWebtoon(Number(id), locale) : null;
    return webtoon ? Response.json({ webtoon }, { headers }) : Response.json({ success: false }, { status: 404, headers });
  }
  return Response.json(await listQrWebtoons(locale), { headers });
}
