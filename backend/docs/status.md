# Backend delivery status

## Implemented first version

- Customer registration, verified-email login, session cookies, logout, password change and recovery.
- Admin-only catalog editing, product archiving and atomic variant inventory adjustments.
- Customer carts with live prices and stock availability.
- Cash-on-delivery checkout with server-calculated totals, shipping configuration, transactional stock updates and idempotent retries.
- Customer order history and pending-order cancellation; admin fulfillment and stock restoration.
- Persisted account-email queue with bounded retries and expiring single-use tokens.
- Request validation, CSRF checks, rate limiting, owner/role checks and security headers.
- Readiness endpoint, startup index initialization, explicit proxy configuration, Dockerfile and isolated integration tests.
- A visual website editor with separate saved drafts/publishing, media uploads and product-photo editing.
- Bosta account connection, reviewed shipment creation, duplicate-booking protection, manual tracking/reconciliation and rate estimates. See [Bosta integration](bosta.md).

## Pending owner setup

The owner selected a public sample-design preview only. The commerce backend and admin remain local. Customer delivery pricing still needs an owner-approved policy. A Bosta API key and a successful read-only connection check are required before live fulfilment. Verify the remote database, email, HTTPS origin and account roles separately before a future full-store launch. Do not invent a shipping fee or bypass email verification.

Run `npm run dev` to start locally, `npm test` for isolated tests and `npm run check:launch` to report missing launch configuration without displaying secrets.

## Outside this first version

Online card/wallet payments, tax calculations, returns/refunds and automatic destination-based customer shipping prices are not enabled. Courier pickup requests, labels and delivery cancellation are managed in the Bosta dashboard. Public webhooks are not exposed while the store stays local-only. Payments use cash on delivery; connecting Bosta does not activate online payments.
