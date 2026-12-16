import { getPublicWebtoon } from "@/lib/webtoons";
import { isWebtoonLocale, isWebtoonSlug } from "@/lib/webtoon-model";
export const dynamic = "force-dynamic";
export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const locale = new URL(request.url).searchParams.get("locale");
  const webtoon = isWebtoonSlug(slug) ? await getPublicWebtoon(slug, isWebtoonLocale(locale) ? locale : "ko") : null;
  return webtoon ? Response.json({ webtoon }, { headers: { "Cache-Control": "no-store" } }) : Response.json({ success: false }, { status: 404, headers: { "Cache-Control": "no-store" } });
}
