import { describe, expect, it } from "vitest";
import { parseRuntimeConfig } from "@/server/config";

const environment = {
  DATABASE_URL: "postgres://life_vault:example@localhost/life_vault",
  APP_URL: "http://localhost:3000",
  AUTH_SECRET: "test-only-secret-01234567890123456",
  ENCRYPTION_KEY: "00".repeat(32),
  STORAGE_DRIVER: "local",
  STORAGE_PATH: "./storage",
  SMTP_URL: "smtp://localhost:1025",
  EMAIL_FROM: "vault@example.test",
};

describe("runtime configuration", () => {
  it("accepts local storage without S3 credentials", () => {
    expect(parseRuntimeConfig(environment).STORAGE_DRIVER).toBe("local");
  });

  it("requires a 32-byte hex encryption key without exposing its value", () => {
    const invalidKey = "invalid-secret";
    expect(() =>
      parseRuntimeConfig({ ...environment, ENCRYPTION_KEY: invalidKey }),
    ).toThrow(/^Missing or invalid configuration: ENCRYPTION_KEY$/);
    expect(() =>
      parseRuntimeConfig({ ...environment, ENCRYPTION_KEY: undefined }),
    ).toThrow("ENCRYPTION_KEY");
  });

  it("requires the endpoint and credentials when S3 storage is selected", () => {
    expect(() =>
      parseRuntimeConfig({ ...environment, STORAGE_DRIVER: "s3" }),
    ).toThrow("S3_BUCKET");
    expect(
      parseRuntimeConfig({
        ...environment,
        STORAGE_DRIVER: "s3",
        S3_ENDPOINT: "https://objects.example.test",
        S3_REGION: "us-east-1",
        S3_BUCKET: "vault",
        S3_ACCESS_KEY: "test-access",
        S3_SECRET_KEY: "test-secret",
      }).STORAGE_DRIVER,
    ).toBe("s3");
  });
});
