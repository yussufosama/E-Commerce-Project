# Bosta integration for YOME

The integration runs in the full local admin at `http://127.0.0.1:5000/#admin`,
under **Shipping**. The public sample-design preview remains disconnected from
accounts, orders, Bosta credentials and the real database.

## Connect the business account

1. Sign in to the owner's verified YOME admin account.
2. In the Bosta business dashboard, open **Settings → API Integration**.
   The owner completes the OTP and creates a **Read/Write** key. Full Access is
   unnecessary for the supported operations. Do not paste a key in chat.
3. In YOME **Shipping**, paste the key in the password field and choose
   **Save & connect Bosta**. The backend verifies it using read-only metadata
   requests, then saves only `BOSTA_API_KEY` in private `backend/.env`.
   The key is immediately usable and is not returned to the browser.
4. The connected view lists the account's pickup locations and supported
   Egyptian delivery cities. Set up a real pickup location in Bosta if none exist.

On hosted production deployments, use the hosting provider's server-side secret
settings for `BOSTA_API_KEY`; the file-writing setup endpoint is disabled there.
`BOSTA_PICKUP_LOCATION_ID` is an optional default; a location may be chosen for
each order from the authenticated account's returned list.

## Send and track an order

Confirm a real store order in **Orders**, then open **Shipping**. Choose the
pickup location, Bosta destination city/district and parcel size. Review the
customer name, phone, street address and cash-on-delivery total before choosing
**Create Bosta shipment**. This is a live action that shares those details with
Bosta and may incur service charges under the owner's Bosta agreement. Merely
connecting or testing the account creates no delivery.

The backend calculates COD from the saved order total, converts piastres to EGP
and includes the already-charged customer shipping fee once. It uses a stable
`YOME-<order-id>` business/unique-business reference, and an atomic local booking
reservation prevents concurrent double creation. A timeout or interrupted
result stays blocked as **unconfirmed**. Find the business reference in Bosta
and link its existing tracking number; never blindly retry a POST.

**Sync Bosta status** reads the shipment back from Bosta. Reconciliation checks
the business reference, tracking/delivery IDs and COD amount. It never marks
the order paid or changes its financial totals. Cancelling an order that has a
Bosta booking is blocked until its terminated state is verified by a sync.

Request courier collection, print labels and manage cancellations in the
**Bosta dashboard**. Booking a delivery does not request a courier pickup.
No public webhook is enabled while the store remains local-only.

## Shipping prices

**Get Bosta rate estimate** calls the documented shipment pricing endpoint for
the selected route and saved order COD. The published endpoint does not define
a complete response schema, so the admin shows its returned numeric fields
without inventing a total or silently changing the checkout fee. Access can
depend on the account's API permissions; verify a live response before relying
on it. Actual shipment fees returned by the tracking API are stored separately.

Customer checkout still requires the owner's shipping-pricing policy, currently
`SHIPPING_FEE_PIASTRES`. The Bosta contract rate and the fee charged to a shopper
are different values. Automatic destination-based customer pricing is not enabled.

## Validation

`npm --prefix backend test` uses isolated test databases and mocked Bosta
responses. Tests cover role/CSRF protection, private key storage, no secret echo,
payload validation and COD units, duplicate-booking reservations, uncertain
results, reconciliation, cancellation safety and price-estimate isolation.
A successful mock test is not proof of live Bosta account access. Complete the
owner key step and read-only connection check before enabling real fulfilment.

Official contracts:

- https://docs.bosta.co/docs/how-to/get-your-api-key/
- https://docs.bosta.co/docs/how-to/create-your-first-delivery/
- https://docs.bosta.co/docs/how-to/format-bosta-address/
- https://docs.bosta.co/api/#/operations/Businessgetpickup-locations
- https://docs.bosta.co/api/#/operations/Businessviewdelivery
- https://docs.bosta.co/api/#/paths/pricing-shipment-calculator/get
