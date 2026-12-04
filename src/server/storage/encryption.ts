import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { getRuntimeConfig } from "../config";

const version = 1;
export const envelopeHeaderLength = 29;

export function sealBytes(data: Uint8Array, key: Buffer, purpose: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(purpose));
  const ciphertext = Buffer.concat([cipher.update(data), cipher.final()]);
  return Buffer.concat([
    Buffer.from([version]),
    nonce,
    cipher.getAuthTag(),
    ciphertext,
  ]);
}

export function openBytes(envelope: Buffer, key: Buffer, purpose: string) {
  if (envelope.length <= envelopeHeaderLength || envelope[0] !== version)
    throw new Error("Invalid encryption envelope.");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    envelope.subarray(1, 13),
  );
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(envelope.subarray(13, envelopeHeaderLength));
  return Buffer.concat([
    decipher.update(envelope.subarray(envelopeHeaderLength)),
    decipher.final(),
  ]);
}

function masterKey() {
  return Buffer.from(getRuntimeConfig().ENCRYPTION_KEY, "hex");
}

export function wrapNewHouseholdKey(householdId: string) {
  return sealBytes(
    randomBytes(32),
    masterKey(),
    `life-vault:household-key:v1:${householdId}`,
  ).toString("base64url");
}

function unwrapHouseholdKey(householdId: string, wrappedKey: string) {
  return openBytes(
    Buffer.from(wrappedKey, "base64url"),
    masterKey(),
    `life-vault:household-key:v1:${householdId}`,
  );
}

type FileKey = { householdId: string; wrappedKey: string; storageKey: string };

export function encryptFile(data: Uint8Array, key: FileKey) {
  return sealBytes(
    data,
    unwrapHouseholdKey(key.householdId, key.wrappedKey),
    `life-vault:file:v1:${key.householdId}:${key.storageKey}`,
  );
}

export function decryptFile(data: Buffer, key: FileKey) {
  return openBytes(
    data,
    unwrapHouseholdKey(key.householdId, key.wrappedKey),
    `life-vault:file:v1:${key.householdId}:${key.storageKey}`,
  );
}
