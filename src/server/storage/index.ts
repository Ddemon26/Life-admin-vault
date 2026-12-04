import { getRuntimeConfig } from "../config";
import type { StorageDriver } from "./driver";
import { LocalStorage } from "./local";
import { S3Storage } from "./s3";

let driver: StorageDriver | undefined;

export function getStorage() {
  const config = getRuntimeConfig();
  return (driver ??=
    config.STORAGE_DRIVER === "local"
      ? new LocalStorage(config.STORAGE_PATH)
      : new S3Storage(config));
}
