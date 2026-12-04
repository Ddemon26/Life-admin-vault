import { execFileSync } from "node:child_process";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import journal from "@/server/db/migrations/meta/_journal.json";
import { Pool } from "pg";
import { afterAll, afterEach, beforeAll, expect, it, vi } from "vitest";

let storagePath: string;
const testDatabase = process.env.TEST_DATABASE_URL;

beforeAll(async () => {
  if (!testDatabase)
    throw new Error(
      "Set TEST_DATABASE_URL to a dedicated PostgreSQL test database.",
    );
  storagePath = await mkdtemp(join(tmpdir(), "life-vault-test-"));
  vi.stubEnv("DATABASE_URL", testDatabase);
  vi.stubEnv("APP_URL", "http://localhost:3000");
  vi.stubEnv("AUTH_SECRET", "test-only-secret-01234567890123456");
  vi.stubEnv("ENCRYPTION_KEY", "00".repeat(32));
  vi.stubEnv("STORAGE_DRIVER", "local");
  vi.stubEnv("STORAGE_PATH", storagePath);
  vi.stubEnv("SMTP_URL", "smtp://localhost:1025");
  vi.stubEnv("EMAIL_FROM", "vault@example.test");
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "src/server/db/migrate.ts",
  ]);
  execFileSync(process.execPath, [
    "--import",
    "tsx",
    "src/server/db/migrate.ts",
  ]);
});

afterEach(() => {
  vi.stubEnv("DATABASE_URL", testDatabase);
  vi.stubEnv("STORAGE_PATH", storagePath);
  vi.resetModules();
});

afterAll(async () => {
  vi.unstubAllEnvs();
  if (storagePath) await rm(storagePath, { recursive: true, force: true });
});

it("applies the household migration once and checks both dependencies", async () => {
  const pool = new Pool({ connectionString: testDatabase });
  try {
    const { rows } = await pool.query(
      "select to_regclass('public.households') as table_name",
    );
    expect(rows[0].table_name).toBe("households");
    const migrations = await pool.query(
      "select count(*) from drizzle.__drizzle_migrations",
    );
    expect(migrations.rows[0].count).toBe(String(journal.entries.length));
  } finally {
    await pool.end();
  }

  const { GET } = await import("@/app/api/health/route");
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("no-store");
  expect(await response.json()).toEqual({
    ok: true,
    checks: { database: "ok", storage: "ok" },
  });
  expect(await readdir(storagePath)).toEqual([]);
});

it("returns a sanitized 503 when the storage path is not usable", async () => {
  const blockedPath = join(storagePath, "blocked");
  await writeFile(blockedPath, "test");
  vi.stubEnv("STORAGE_PATH", blockedPath);
  const { GET } = await import("@/app/api/health/route");
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    ok: false,
    checks: { database: "ok", storage: "unavailable" },
  });
});

it("returns a sanitized 503 when the database cannot connect", async () => {
  vi.stubEnv(
    "DATABASE_URL",
    "postgres://life_vault:test@127.0.0.1:1/life_vault",
  );
  const { GET } = await import("@/app/api/health/route");
  const response = await GET();
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({
    ok: false,
    checks: { database: "unavailable", storage: "ok" },
  });
});
