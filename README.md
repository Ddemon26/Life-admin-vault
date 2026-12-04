# Life Vault

Life Vault is a self-hosted household document vault. Create an account to set up your household, invite members, and add profiles for the people in your vault. See [CHANGELOG.md](CHANGELOG.md) for implemented features.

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

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and verification commands.

## License

Life Vault is distributed under the [GNU Affero General Public License, version 3](LICENSE).
