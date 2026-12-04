export interface StorageDriver {
  put(key: string, ciphertext: Uint8Array): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
  check(): Promise<void>;
}
