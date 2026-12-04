# Self-hosting Life Vault

## Install

1. Install Docker with Compose and clone this repository.
2. Follow the [README](../README.md) to fill `.env` and start the instance. Keep `.env` and any server-side credentials out of version control.
3. Set `APP_URL` to the external HTTPS origin when the app is available from another device. For a local reverse proxy, keep the published port bound to `127.0.0.1`.
4. Configure SMTP, create the first owner account, and verify its email address. Set `SIGNUPS_ENABLED=false` after provisioning if you want to require invitations.
5. Save and test an instance backup. Confirm `/api/health` returns `ok: true`. See the [configuration reference](configuration.md) and [backup guide](backups.md).

## Upgrade

1. Review [CHANGELOG.md](../CHANGELOG.md) for configuration or compatibility changes.
2. Stop the app and make a consistent backup of PostgreSQL, stored files, and `.env`. Keep the database and file volumes for the upgrade.
3. Check out the desired release and rebuild the image.

   ```sh
   docker compose up --build --wait
   ```

4. Confirm `/api/health`, sign in, and download a document. The app applies checked-in PostgreSQL migrations before starting the web and worker. To roll back after a schema change, restore the pre-upgrade instance backup using the matching release.

## HTTPS reverse proxy

This Caddy example assumes that the proxy runs on the same host as Docker, the app listens on `127.0.0.1:3000`, and DNS points to this host. Set `APP_URL=https://vault.example.com` in `.env`.

```caddyfile
vault.example.com {
    reverse_proxy 127.0.0.1:3000
}
```

Expose TCP ports 80 and 443 for Caddy and keep the app port and PostgreSQL private. Preserve the external Host and scheme. Have your trusted proxy replace `X-Forwarded-For` with the verified client address so an incoming header cannot replace the application's rate-limit key. If your proxy imposes upload sizes or request deadlines, allow enough room for document uploads and ZIP imports. The proxy should stream large bodies.

Test sign-in and email links through HTTPS. Verify a phone on the same network can open the external address and install the app from its browser menu.
