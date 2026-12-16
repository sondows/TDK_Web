import { readWebtoonImage } from "@/lib/webtoon-image-storage";
import { getWebtoonImageAsset } from "@/lib/webtoons";
import { resolveQrOrderRequest } from "@/lib/qr-order-auth";
import { requireWebtoonManager } from "@/lib/webtoon-admin-auth";
import { isWebtoonAssetId } from "@/lib/webtoon-model";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", Vary: "Cookie" };
export async function GET(request: Request, context: { params: Promise<{ assetId: string }> }) {
  const { assetId } = await context.params;
  if (!isWebtoonAssetId(assetId)) return new Response(null, { status: 404, headers: privateHeaders });
  const asset = await getWebtoonImageAsset(assetId);
  if (!asset) return new Response(null, { status: 404, headers: privateHeaders });
  const isAdmin = !("error" in await requireWebtoonManager());
  if (!asset.referenced && !isAdmin) return new Response(null, { status: 404, headers: privateHeaders });
  const hasQrSession = asset.qrEnabled && Boolean(await resolveQrOrderRequest(request, false));
  if (!asset.publicEnabled && !hasQrSession && !isAdmin) return new Response(null, { status: 404, headers: privateHeaders });
  const image = await readWebtoonImage(assetId);
  return image ? new Response(new Uint8Array(image), { headers: { ...privateHeaders, "Content-Type": "image/webp", "Content-Length": String(image.length) } }) : new Response(null, { status: 404, headers: privateHeaders });
}
