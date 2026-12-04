# Contributing

Use Node.js 24 and PostgreSQL 16 or newer. Install dependencies with `npm ci`. Copy `.env.example` to `.env` and follow the [README](README.md) to configure credentials. For development outside Docker, set `DATABASE_URL` to your local PostgreSQL instance and `STORAGE_PATH` to a writable folder such as `./storage`.

```sh
npm run db:migrate
npm run dev
```

Run the background worker in a separate terminal with `npm run worker`. For schema changes, run `npm run db:generate` and include the resulting migration and metadata. Keep user-facing strings in `src/messages/en.ts`.

PDF previews use Poppler's `pdftoppm` command, which the Docker image includes. Install Poppler on your development machine if you run the app directly and want to test PDF previews.

The OCR worker uses Tesseract with English language data. The Docker image includes both. AI is off in CI. Unit tests stub the configured endpoint, and browser tests use synthetic photo and PDF fixtures.

## Verification

```sh
npm run format:check
npm run lint
npm run typecheck
npm test
npm run test:integration
npx playwright install chromium
npm run test:e2e
```

Set `TEST_DATABASE_URL` to a dedicated empty PostgreSQL database before running integration tests. They apply the repository's migrations. Set `PLAYWRIGHT_BASE_URL` to a running test instance to use it for browser tests. By default, Playwright starts the development server using your local configuration.

For auth browser tests, run a disposable Mailpit inbox and point the test app's `SMTP_URL` at it. For local development, publish ports 1025 and 8025 to `127.0.0.1` and use `smtp://127.0.0.1:1025`. Set `MAILPIT_URL` when the test inbox uses a different HTTP address. CI connects Mailpit to the test Compose network.

Keep each milestone commit scoped to its work. Include updates to `CHANGELOG.md` and affected docs, plus tests for the new behavior.
