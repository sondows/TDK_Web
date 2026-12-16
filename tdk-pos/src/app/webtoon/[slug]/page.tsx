import { notFound } from "next/navigation";
import { getPublicWebtoon } from "@/lib/webtoons";
import { WEBTOON_LOCALES } from "@/lib/webtoon-model";
import WebtoonReader from "@/app/webtoon/WebtoonReader";
export const dynamic = "force-dynamic";
export default async function PublicWebtoonPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ locale?: string }> }) {
  const [{ slug }, query] = await Promise.all([params, searchParams]);
  const locale = WEBTOON_LOCALES.includes(query.locale as typeof WEBTOON_LOCALES[number]) ? query.locale as typeof WEBTOON_LOCALES[number] : "ko";
  const webtoon = await getPublicWebtoon(slug, locale);
  if (!webtoon) notFound();
  return <WebtoonReader initialWebtoon={webtoon} publicMode />;
}
