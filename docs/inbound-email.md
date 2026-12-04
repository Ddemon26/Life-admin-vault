# Email forwarding

Set `INBOUND_EMAIL_DOMAIN` to a domain that your mail gateway receives and `INBOUND_WEBHOOK_SECRET` to at least 32 random characters. Configure the mail gateway to accept mail at that domain and post one parsed message to `/api/inbound` over HTTPS. Use the envelope sender supplied by your gateway. Configure it to verify sender authenticity before signing a delivery.

The household address appears in settings for owners and adults. Use a verified account address to send an attachment to it. Each attachment becomes a separate document. An owner can replace the forwarding address from settings. The previous address stops accepting new mail immediately.

## Webhook contract

Send `Content-Type: application/json`. The JSON body has the following shape.

```json
{
  "messageId": "stable-id-generated-by-your-mail-gateway",
  "from": "member@example.com",
  "to": "replace-with-household-token@inbox.example.com",
  "subject": "Renewed insurance policy",
  "attachments": [{ "content": "BASE64_ENCODED_BYTES" }]
}
```

Use standard padded base64 for attachment bytes. PDF, JPEG, PNG, HEIC, and WebP are supported. A message can attach up to ten files totaling 25 MB. The subject is optional. Keep `messageId` stable across gateway retries.

- `X-Life-Vault-Timestamp` is the time in Unix seconds as a decimal string.
- `X-Life-Vault-Signature` is `sha256=` followed by the hexadecimal HMAC-SHA256 of the timestamp string, a literal period, and the exact request body bytes. Use `INBOUND_WEBHOOK_SECRET` as the HMAC key.

Sign the bytes after JSON serialization. Requests must arrive within five minutes of the signed timestamp. Refresh the timestamp and signature on each retry. HTTP 202 means the files have been accepted and queued. A repeated delivery can return 202 with `duplicate: true`. HTTP 401 indicates an invalid signature or timestamp, 403 a sender or household address that cannot receive mail, 413 an oversized request, 422 invalid fields or attachment bytes, and 429 a rate limit. Retry temporary failures with backoff.

Leave the two inbound variables unset to disable forwarding.
