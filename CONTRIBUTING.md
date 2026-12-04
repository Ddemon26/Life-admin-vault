# Contributing

Use Node.js 24 and PostgreSQL 16 or newer. Install dependencies with `npm ci`. Copy `.env.example` to `.env` and follow the [README](README.md) to configure credentials. For development outside Docker, set `DATABASE_URL` to your local PostgreSQL instance and `STORAGE_PATH` to a writable folder such as `./storage`.

```sh
npm run db:migrate
npm run dev
```

Run the background worker in a separate terminal with `npm run worker`. For schema changes, run `npm run db:generate` and include the resulting migration and metadata. Keep user-facing strings in `src/messages/en.ts`.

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

Keep each pull request scoped to one milestone. Include updates to `CHANGELOG.md` and affected docs, tests for the new behavior, and a summary of implementation decisions and open questions.
