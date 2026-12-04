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

  it("validates Stripe keys and distinct price IDs only when hosted billing is enabled", () => {
    const stripe = {
      STRIPE_SECRET_KEY: "sk_test_fixture",
      STRIPE_WEBHOOK_SECRET: "whsec_fixture",
      STRIPE_PRICE_PERSONAL_MONTHLY: "price_personal_monthly",
      STRIPE_PRICE_PERSONAL_YEARLY: "price_personal_yearly",
      STRIPE_PRICE_FAMILY_MONTHLY: "price_family_monthly",
      STRIPE_PRICE_FAMILY_YEARLY: "price_family_yearly",
    };
    expect(parseRuntimeConfig(environment).BILLING_ENABLED).toBe(false);
    expect(() =>
      parseRuntimeConfig({ ...environment, BILLING_ENABLED: "true" }),
    ).toThrow("STRIPE_WEBHOOK_SECRET");
    const enabled = { ...environment, ...stripe, BILLING_ENABLED: "true" };
    expect(parseRuntimeConfig(enabled).BILLING_ENABLED).toBe(true);
    expect(() =>
      parseRuntimeConfig({
        ...enabled,
        STRIPE_PRICE_FAMILY_YEARLY: stripe.STRIPE_PRICE_PERSONAL_YEARLY,
      }),
    ).toThrow("STRIPE_PRICE_*");
  });
});
