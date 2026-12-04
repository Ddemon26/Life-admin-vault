import { z } from "zod";

const httpUrl = z.url({ protocol: /^https?$/ });
const configSchema = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
    APP_URL: httpUrl,
    AUTH_SECRET: z.string().min(32),
    ENCRYPTION_KEY: z.string().regex(/^[a-f0-9]{64}$/i),
    SMTP_URL: z.url({ protocol: /^smtps?$/ }),
    EMAIL_FROM: z.email(),
    AI_BASE_URL: httpUrl.optional(),
    AI_MODEL: z.string().trim().min(1).max(160).optional(),
    AI_API_KEY: z.string().min(1).optional(),
    INBOUND_EMAIL_DOMAIN: z
      .string()
      .trim()
      .toLowerCase()
      .max(253)
      .regex(
        /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/,
      )
      .optional(),
    INBOUND_WEBHOOK_SECRET: z.string().min(32).optional(),
    SIGNUPS_ENABLED: z
      .enum(["true", "false"])
      .default("true")
      .transform((value) => value === "true"),
  })
  .and(
    z.discriminatedUnion("STORAGE_DRIVER", [
      z.object({
        STORAGE_DRIVER: z.literal("local"),
        STORAGE_PATH: z.string().min(1),
      }),
      z.object({
        STORAGE_DRIVER: z.literal("s3"),
        S3_ENDPOINT: httpUrl,
        S3_BUCKET: z.string().min(1),
        S3_ACCESS_KEY: z.string().min(1),
        S3_SECRET_KEY: z.string().min(1),
        S3_REGION: z.string().min(1),
      }),
    ]),
  )
  .superRefine((config, context) => {
    if (
      Boolean(config.INBOUND_EMAIL_DOMAIN) !==
      Boolean(config.INBOUND_WEBHOOK_SECRET)
    ) {
      context.addIssue({
        code: "custom",
        path: [
          config.INBOUND_EMAIL_DOMAIN
            ? "INBOUND_WEBHOOK_SECRET"
            : "INBOUND_EMAIL_DOMAIN",
        ],
        message: "Missing inbound configuration",
      });
    }
    if (config.AI_BASE_URL && !config.AI_MODEL)
      context.addIssue({
        code: "custom",
        path: ["AI_MODEL"],
        message: "Missing model",
      });
    if (config.AI_BASE_URL) {
      const url = new URL(config.AI_BASE_URL);
      if (url.username || url.password || url.search || url.hash)
        context.addIssue({
          code: "custom",
          path: ["AI_BASE_URL"],
          message: "Invalid endpoint URL",
        });
    }
  });

export type RuntimeConfig = z.infer<typeof configSchema>;

export function parseRuntimeConfig(
  environment: Record<string, string | undefined>,
): RuntimeConfig {
  const result = configSchema.safeParse(environment);
  if (!result.success) {
    const names = result.error.issues.map(({ path }) => path.join("."));
    throw new Error(`Missing or invalid configuration: ${names.join(", ")}`);
  }
  return result.data;
}

let config: RuntimeConfig | undefined;

export function getRuntimeConfig() {
  return (config ??= parseRuntimeConfig(process.env));
}
