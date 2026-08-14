# Mailbox backend (account + publishing only)

This is the tiny internet backend. It must **never** receive chats, voice, documents, or RAG.

## Endpoints (v1)

- `GET /tools` — list published JSON tools
- `POST /tools` — publish a declarative tool JSON (auth required)
- `GET /me` — name/email from Google/Apple

## Payments

Do not add Stripe until [STORE_PAYMENTS.md](./STORE_PAYMENTS.md) is signed off. `paymentsEnabled()` is `false`.

Set `EXPO_PUBLIC_MARKETPLACE_URL` when the mailbox is live.
