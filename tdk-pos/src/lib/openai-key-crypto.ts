import "server-only";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const aad = Buffer.from("tdkon:external-api:openai:v1", "utf8");

export function readApiEncryptionKey(value = process.env.TDK_API_ENCRYPTION_KEY): Buffer {
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) throw new Error("API_ENCRYPTION_KEY_INVALID");
  return Buffer.from(value, "hex");
}

export function encryptOpenAiKey(value: string, masterKey: Buffer): string {
  if (masterKey.length !== 32) throw new Error("API_ENCRYPTION_KEY_INVALID");
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", masterKey, iv);
  cipher.setAAD(aad);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return ["v1", iv.toString("base64url"), cipher.getAuthTag().toString("base64url"), encrypted.toString("base64url")].join(".");
}

export function decryptOpenAiKey(value: string, masterKey: Buffer): string {
  if (masterKey.length !== 32) throw new Error("API_ENCRYPTION_KEY_INVALID");
  const [version, ivPart, tagPart, dataPart, extra] = value.split(".");
  if (version !== "v1" || !ivPart || !tagPart || !dataPart || extra !== undefined ||
    ![ivPart, tagPart, dataPart].every(part => /^[A-Za-z0-9_-]+$/.test(part))) throw new Error("API_CIPHERTEXT_INVALID");
  const iv = Buffer.from(ivPart, "base64url"), tag = Buffer.from(tagPart, "base64url"), encrypted = Buffer.from(dataPart, "base64url");
  if (iv.length !== 12 || tag.length !== 16 || !encrypted.length ||
    iv.toString("base64url") !== ivPart || tag.toString("base64url") !== tagPart || encrypted.toString("base64url") !== dataPart) throw new Error("API_CIPHERTEXT_INVALID");
  const decipher = createDecipheriv("aes-256-gcm", masterKey, iv);
  decipher.setAAD(aad);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}
