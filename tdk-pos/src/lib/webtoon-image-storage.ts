import "server-only";

import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { isWebtoonAssetId } from "@/lib/webtoon-model";

export const WEBTOON_IMAGE_MAX_BYTES = 10 * 1024 * 1024;
const MAX_PIXELS = 40_000_000;
const storagePath = () => process.env.WEBTOON_IMAGE_STORAGE_PATH || path.join(
  process.cwd(),
  process.env.NODE_ENV === "production" ? "storage" : ".pos-runtime",
  "webtoons",
);

function imagePath(assetId: string) {
  if (!isWebtoonAssetId(assetId)) throw new Error("Invalid webtoon image id");
  return path.join(/*turbopackIgnore: true*/ storagePath(), `${assetId}.webp`);
}

export async function encodeWebtoonImage(source: Buffer) {
  if (!source.length || source.length > WEBTOON_IMAGE_MAX_BYTES) throw new Error("이미지는 10MB 이하로 등록해 주세요.");
  const pipeline = sharp(source, { limitInputPixels: MAX_PIXELS });
  const metadata = await pipeline.metadata();
  if (!metadata.format || !["jpeg", "png", "webp"].includes(metadata.format) || !metadata.width || !metadata.height
    || metadata.width * metadata.height > MAX_PIXELS) throw new Error("JPG, PNG, WebP 이미지 파일만 등록할 수 있습니다.");
  const output = await sharp(source, { limitInputPixels: MAX_PIXELS }).rotate()
    .resize({ width: 2200, height: 12000, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 90 }).toBuffer();
  const outputMetadata = await sharp(output).metadata();
  if (!outputMetadata.width || !outputMetadata.height || output.length === 0) throw new Error("웹툰 이미지를 처리하지 못했습니다.");
  return { buffer: output, width: outputMetadata.width, height: outputMetadata.height };
}

export async function saveWebtoonImage(assetId: string, source: Buffer) {
  if (!isWebtoonAssetId(assetId)) throw new Error("이미지 식별값이 올바르지 않습니다.");
  const image = await encodeWebtoonImage(source);
  await mkdir(storagePath(), { recursive: true });
  await writeFile(imagePath(assetId), image.buffer, { flag: "wx" });
  return { ...image, byteSize: image.buffer.length };
}

export async function readWebtoonImage(assetId: string) {
  if (!isWebtoonAssetId(assetId)) return null;
  try { return await readFile(imagePath(assetId)); } catch { return null; }
}

export async function removeWebtoonImage(assetId: string) {
  if (!isWebtoonAssetId(assetId)) return;
  await rm(imagePath(assetId), { force: true });
}
