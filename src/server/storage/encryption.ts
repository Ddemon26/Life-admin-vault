import { createCipheriv, randomBytes } from "node:crypto";
import { getRuntimeConfig } from "../config";

export function wrapNewHouseholdKey(householdId: string) {
  const key = Buffer.from(getRuntimeConfig().ENCRYPTION_KEY, "hex");
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  cipher.setAAD(Buffer.from(`life-vault:household-key:v1:${householdId}`));
  const ciphertext = Buffer.concat([
    cipher.update(randomBytes(32)),
    cipher.final(),
  ]);
  return Buffer.concat([
    Buffer.from([1]),
    nonce,
    cipher.getAuthTag(),
    ciphertext,
  ]).toString("base64url");
}
