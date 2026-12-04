# Life Vault

Life Vault is a self-hosted household document vault. Upload PDFs and photos, search their text, and organize documents by person and category. See [CHANGELOG.md](CHANGELOG.md) for implemented features.

## Run with Docker Compose

1. Install Docker with Compose. Copy `.env.example` to `.env`.
2. Generate three independent random hex strings. Run the following command three times using Node.js if available, or use `openssl rand -hex 32`.

   ```sh
   node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
   ```

3. Set `POSTGRES_PASSWORD`, `AUTH_SECRET` and `ENCRYPTION_KEY` to one string each. Replace `CHANGE_ME` in `DATABASE_URL` with the same `POSTGRES_PASSWORD`. Keep a secure copy of `.env` with your backups.
4. Set `SMTP_URL` and `EMAIL_FROM` for your mail service. The instance health check only connects to the database and storage.
5. Start the instance from the repository directory.

   ```sh
   docker compose up --build --wait
   ```

6. Open [Life Vault](http://localhost:3000), create your account, and verify your email address. Visit `/status` to check the database and storage. When both are available, `/api/health` returns HTTP 200.

The `app` service runs the web server and a pg-boss worker. The `db` service runs PostgreSQL. Docker volumes persist the database and files. See the [configuration reference](docs/configuration.md) for the environment variables.

Use HTTPS for installations accessed from another device. Supported browsers can install Life Vault from their browser menu on HTTPS or loopback. Documents require a connection to your vault server.

New dates receive reminders 90, 30, and 7 days in advance. Set your local delivery hour and time zone in household settings, where you can also create a private calendar link for upcoming expiries. Each document has its own reminder offsets and on/off switch.

With [email forwarding](docs/inbound-email.md) configured, send copies from your verified address and Life Vault creates a document from each attachment.

Owners can download their household as a ZIP and restore it into an empty household. A ZIP restores document content and metadata. Use an instance backup to restore accounts, sessions, and instance configuration. See the [self-hosting guide](docs/self-hosting.md) and [backup guide](docs/backups.md).

Self-hosted instances have billing disabled and no plan limits. See the [hosted billing guide](docs/hosted-billing.md) to configure Stripe subscriptions.

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and verification commands.

## License

Life Vault is distributed under the [GNU Affero General Public License, version 3](LICENSE).
