# Changelog

## Unreleased

- Added optional hosted billing with Stripe Checkout and the Customer Portal, one 14-day trial per household, and plan limits. Owners can still export a vault when its subscription lapses.
- Added household ZIP export and atomic restore into an empty household, with portable document metadata, suggestions, reminders, and original files.
- Added self-hosting, upgrade, backup, and HTTPS reverse proxy documentation.
- Added signed email forwarding from verified household owners and adults, with one document per attachment and replaceable addresses.
- Added configurable reminders for key dates, a local-time email digest, and renewal links that reschedule future reminders.
- Added revocable iCalendar subscriptions for upcoming household expiries.
- Added OCR for photos and scanned PDFs, rule-based metadata suggestions, and a review screen that identifies each suggestion's source.
- Added optional AI extraction through an OpenAI-compatible endpoint and a settings notice for enabled services.
- Added encrypted PDF and photo uploads, document browsing and filters, previews, authenticated downloads, and document editing.
- Added PDF text indexing, a household dashboard, and a 30-day purge for soft-deleted documents.
- Added an installable PWA with an offline screen.
- Added email and password accounts, email verification, magic links, password reset, and PostgreSQL sessions.
- Added household ownership, email invitations, member roles, people profiles, and an audit log for membership changes.
- Added a public signup setting that preserves invite-only account creation.
- Scaffolded Life Vault with Next.js, strict TypeScript, Tailwind CSS, and a shadcn/ui status page.
- Added the first PostgreSQL migration and a two-service Docker Compose installation with a web server and pg-boss worker.
- Added a health endpoint that checks PostgreSQL and local or S3-compatible storage.
- Added GitHub Actions checks for formatting, linting, types, unit and integration tests, a Docker build, and Playwright tests.
