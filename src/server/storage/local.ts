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
import { z } from "zod";
import type { StorageDriver } from "./driver";

export async function checkLocalStorage(path: string) {
  await mkdir(path, { recursive: true, mode: 0o700 });
  const probeDirectory = await mkdtemp(join(path, ".health-"));
  const probeFile = join(probeDirectory, "probe");

  try {
    const marker = randomUUID();
    await writeFile(probeFile, marker, { flag: "wx", mode: 0o600 });
    if ((await readFile(probeFile, "utf8")) !== marker)
      throw new Error("Storage probe did not match.");
  } finally {
    await rm(probeFile, { force: true });
    await rmdir(probeDirectory);
  }
}

export class LocalStorage implements StorageDriver {
  constructor(private readonly path: string) {}

  private locate(key: string) {
    return join(this.path, z.uuid().parse(key));
  }

  async put(key: string, ciphertext: Uint8Array) {
    await mkdir(this.path, { recursive: true, mode: 0o700 });
    await writeFile(this.locate(key), ciphertext, { flag: "wx", mode: 0o600 });
  }

  get(key: string) {
    return readFile(this.locate(key));
  }

  delete(key: string) {
    return rm(this.locate(key), { force: true });
  }

  check() {
    return checkLocalStorage(this.path);
  }
}
