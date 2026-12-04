import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, it } from "vitest";
import { parseRuntimeConfig } from "@/server/config";
import { S3Storage } from "@/server/storage/s3";

it("checks, writes, reads and deletes private objects through an S3-compatible endpoint", async () => {
  const objects = new Map<string, Buffer>();
  const calls: string[] = [];
  const server = createServer(async (request, response) => {
    const [, bucket, key] = new URL(
      request.url ?? "/",
      "http://localhost",
    ).pathname.split("/");
    if (
      bucket !== "vault" ||
      !request.headers.authorization?.startsWith("AWS4-HMAC-SHA256 ")
    ) {
      response.writeHead(403).end();
      return;
    }
    calls.push(request.method ?? "");
    switch (request.method) {
      case "HEAD":
        response.writeHead(200).end();
        break;
      case "PUT": {
        const chunks: Buffer[] = [];
        for await (const chunk of request) chunks.push(chunk);
        objects.set(key, Buffer.concat(chunks));
        response.writeHead(200).end();
        break;
      }
      case "GET": {
        const bytes = objects.get(key);
        if (!bytes) response.writeHead(404).end();
        else
          response
            .writeHead(200, { "Content-Length": bytes.length })
            .end(bytes);
        break;
      }
      case "DELETE":
        objects.delete(key);
        response.writeHead(204).end();
        break;
      default:
        response.writeHead(405).end();
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const { port } = server.address() as AddressInfo;
    const config = parseRuntimeConfig({
      DATABASE_URL: "postgres://localhost/vault",
      APP_URL: "http://localhost:3000",
      AUTH_SECRET: "test-only-secret-01234567890123456",
      ENCRYPTION_KEY: "00".repeat(32),
      SMTP_URL: "smtp://localhost:1025",
      EMAIL_FROM: "vault@example.test",
      STORAGE_DRIVER: "s3",
      S3_ENDPOINT: `http://127.0.0.1:${port}`,
      S3_BUCKET: "vault",
      S3_ACCESS_KEY: "test",
      S3_SECRET_KEY: "test",
      S3_REGION: "us-east-1",
    });
    if (config.STORAGE_DRIVER !== "s3") throw new Error("Expected S3 storage.");
    const driver = new S3Storage(config);
    const key = randomUUID();
    const ciphertext = Buffer.from([1, 8, 25, 125, 9, 10]);
    await driver.check();
    await driver.put(key, ciphertext);
    expect(objects.get(key)).toEqual(ciphertext);
    expect(await driver.get(key)).toEqual(ciphertext);
    await driver.delete(key);
    expect(objects.has(key)).toBe(false);
    expect(calls).toEqual(["HEAD", "PUT", "GET", "DELETE"]);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
