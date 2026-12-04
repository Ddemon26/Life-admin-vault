# Configuration

Copy `.env.example` to `.env` for Docker Compose. Restart the app when changing its configuration. Use an HTTPS `APP_URL` when deploying behind an HTTPS reverse proxy.

| Variable                                                                  | Used for                                                                                                                                 |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                            | PostgreSQL connection string. Use `db:5432` for the bundled Compose service.                                                             |
| `POSTGRES_PASSWORD`                                                       | Password for the initial bundled PostgreSQL database. Match the password in `DATABASE_URL`.                                              |
| `APP_URL`                                                                 | Public origin for links and email.                                                                                                       |
| `APP_BIND_ADDRESS`, `APP_PORT`                                            | Published address and port for Docker Compose. Defaults are `127.0.0.1` and `3000`.                                                      |
| `AUTH_SECRET`                                                             | Session signing secret. Use at least 32 random characters.                                                                               |
| `ENCRYPTION_KEY`                                                          | Key for wrapping household data keys. Use 32 random bytes encoded as 64 hex characters. A valid key is required at startup.              |
| `STORAGE_DRIVER`                                                          | Select `local` or `s3`.                                                                                                                  |
| `STORAGE_PATH`                                                            | Writable directory for local storage. The bundled volume is mounted at `/app/storage`.                                                   |
| `S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_REGION` | S3-compatible endpoint and bucket configuration. These values are required when `STORAGE_DRIVER=s3`. The health check uses `HeadBucket`. |
| `SMTP_URL`, `EMAIL_FROM`                                                  | SMTP connection string and sender email address.                                                                                         |
| `NEXT_TELEMETRY_DISABLED`                                                 | Keep set to `1` for local development. Docker and CI set it themselves.                                                                  |

`SIGNUPS_ENABLED` defaults to `true`. When set to `false`, new accounts require a valid invitation for their email address.

The worker checks for due reminders hourly. Email digests default to 09:00 UTC. Each account can change its hour and time zone or disable email in settings. If the SMTP delivery outcome is uncertain, the worker keeps the delivery claim to avoid sending duplicates. Calendar links are private bearer URLs. Replace or revoke a link from settings if it has been shared accidentally.

AI extraction is optional. Set `AI_BASE_URL` to the OpenAI-compatible base URL, including the `/v1` path when your provider uses it, and set `AI_MODEL` to an available model. Set `AI_API_KEY` only if your provider requires it. The app sends extracted text to that endpoint and shows its host and model in settings and at upload. OCR and rules run locally with AI off. Automatic extraction reads up to 200 PDF pages per file and budgets about 90 seconds per document for OCR. Fields stay editable if a file cannot be read or the provider is unavailable.

The following settings are reserved for upcoming milestones.

| Variable                                                                                                                     | Used for                                                                               |
| ---------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| `INBOUND_EMAIL_DOMAIN`, `INBOUND_WEBHOOK_SECRET`                                                                             | Optional forwarded mail domain and signing secret. Set both to enable forwarded email. |
| `BILLING_ENABLED`                                                                                                            | Optional Stripe billing. Defaults to `false`.                                          |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`                                                                                 | Stripe credentials, required with billing enabled.                                     |
| `STRIPE_PRICE_PERSONAL_MONTHLY`, `STRIPE_PRICE_PERSONAL_YEARLY`, `STRIPE_PRICE_FAMILY_MONTHLY`, `STRIPE_PRICE_FAMILY_YEARLY` | Stripe price identifiers, required with billing enabled.                               |
