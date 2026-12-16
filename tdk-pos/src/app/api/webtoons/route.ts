import { listPublicWebtoons } from "@/lib/webtoons";
import { isWebtoonLocale } from "@/lib/webtoon-model";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const locale = new URL(request.url).searchParams.get("locale");
  const data = await listPublicWebtoons(isWebtoonLocale(locale) ? locale : "ko");
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
