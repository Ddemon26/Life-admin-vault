import { randomUUID } from "node:crypto";
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  rmdir,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { HeadBucketCommand, S3Client } from "@aws-sdk/client-s3";
import { getRuntimeConfig } from "../config";

export async function checkLocalStorage(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const probeDirectory = await mkdtemp(join(path, ".health-"));
  const probeFile = join(probeDirectory, "probe");

  try {
    const marker = randomUUID();
    await writeFile(probeFile, marker, { flag: "wx", mode: 0o600 });
    if ((await readFile(probeFile, "utf8")) !== marker) {
      throw new Error("Storage probe did not match.");
    }
  } finally {
    // Only remove the file and directory created by this check.
    await rm(probeFile, { force: true });
    await rmdir(probeDirectory);
  }
}

let s3: S3Client | undefined;

export async function checkStorage() {
  const config = getRuntimeConfig();
  if (config.STORAGE_DRIVER === "local") {
    await checkLocalStorage(config.STORAGE_PATH);
    return;
  }

  s3 ??= new S3Client({
    endpoint: config.S3_ENDPOINT,
    region: config.S3_REGION,
    credentials: {
      accessKeyId: config.S3_ACCESS_KEY,
      secretAccessKey: config.S3_SECRET_KEY,
    },
    forcePathStyle: true,
    maxAttempts: 1,
  });
  await s3.send(new HeadBucketCommand({ Bucket: config.S3_BUCKET }), {
    abortSignal: AbortSignal.timeout(2_000),
  });
}
