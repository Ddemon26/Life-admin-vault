# Back up and restore Life Vault

A household ZIP contains decrypted originals and document metadata. An instance backup also preserves accounts, household membership, settings, and encrypted file objects. Use both when you need a portable copy and disaster recovery.

## Household ZIP

1. Sign in as household owner and open the household settings.
2. Select **Download vault ZIP**. Keep the ZIP somewhere private because its originals and `vault.json` are readable.
3. In an empty destination household, select the ZIP and choose **Import vault ZIP**. An empty household has no documents or people profiles. The app validates the manifest and original checksums before completing the restore.

The ZIP has originals under `documents/<person>/<category>/<document-id>/` and metadata in `vault.json`. It preserves people profiles, files and extracted text, document fields and statuses, suggestions, and reminder schedules. People profiles and reminder history can reconnect to existing destination members with matching verified emails. It creates fresh record IDs and uses the destination household key to encrypt restored files. Account credentials, invitation links, calendar secrets, forwarding addresses, and billing settings stay with the instance backup.

Keep enough temporary disk space on the app host for the ZIP during import. The app stages temporary data as encrypted chunks, with the temporary key held in memory. It accepts up to 128 MiB of `vault.json` metadata and files within the application's upload size limit.

## Instance backup

The commands below use a POSIX shell. Keep the database dump, the corresponding objects, and a secure copy of `.env` together. Protect the database dump because extracted text and metadata are sensitive. Preserve `ENCRYPTION_KEY` exactly. It is required to decrypt the files after restore.

Stop the app and worker so that storage and the database represent the same point in time.

```sh
docker compose stop app
docker compose exec -T db pg_dump -U life_vault -d life_vault -Fc > life-vault-db.dump
```

For local storage, archive the contents of the storage volume. Adjust the path if you configured a different volume.

```sh
docker compose run --rm --no-deps -T --entrypoint tar app -C /app/storage -cf - . > life-vault-files.tar
```

For S3-compatible storage, copy the contents of the configured bucket to your backup location while the app is stopped. Preserve exact object keys and retain the backup independently of bucket lifecycle rules. Resume the app after the dump and file backup both succeed.

```sh
docker compose up --wait
```

## Restore an instance

Restore into fresh volumes using the Life Vault release that produced the backup. Restore the original `.env`, including `ENCRYPTION_KEY`, and adapt the host URL and external credentials as needed. Start PostgreSQL and wait for it to be healthy.

```sh
docker compose up --wait db
docker compose exec -T db pg_restore --exit-on-error -U life_vault -d life_vault < life-vault-db.dump
docker compose run --rm --no-deps -T --entrypoint tar app -C /app/storage -xf - < life-vault-files.tar
docker compose up --wait
```

For S3 storage, restore the backed-up objects with their original keys before starting the app and use the credentials for the restored bucket. Test the restore in an isolated instance by signing in, opening a document, downloading its original, and checking the worker and health endpoint.
