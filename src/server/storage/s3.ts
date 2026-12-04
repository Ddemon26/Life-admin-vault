import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { z } from "zod";
import type { RuntimeConfig } from "../config";
import type { StorageDriver } from "./driver";

export class S3Storage implements StorageDriver {
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(config: Extract<RuntimeConfig, { STORAGE_DRIVER: "s3" }>) {
    this.bucket = config.S3_BUCKET;
    this.client = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: config.S3_REGION,
      credentials: {
        accessKeyId: config.S3_ACCESS_KEY,
        secretAccessKey: config.S3_SECRET_KEY,
      },
      forcePathStyle: true,
      requestChecksumCalculation: "WHEN_REQUIRED",
      responseChecksumValidation: "WHEN_REQUIRED",
      maxAttempts: 2,
    });
  }

  async put(key: string, ciphertext: Uint8Array) {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: z.uuid().parse(key),
        Body: ciphertext,
        ContentType: "application/octet-stream",
      }),
      { abortSignal: AbortSignal.timeout(30_000) },
    );
  }

  async get(key: string) {
    const { Body } = await this.client.send(
      new GetObjectCommand({ Bucket: this.bucket, Key: z.uuid().parse(key) }),
      {
        abortSignal: AbortSignal.timeout(30_000),
      },
    );
    if (!Body) throw new Error("The encrypted file could not be read.");
    return Buffer.from(await Body.transformToByteArray());
  }

  async delete(key: string) {
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: z.uuid().parse(key),
      }),
      {
        abortSignal: AbortSignal.timeout(30_000),
      },
    );
  }

  async check() {
    await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }), {
      abortSignal: AbortSignal.timeout(2_000),
    });
  }
}
