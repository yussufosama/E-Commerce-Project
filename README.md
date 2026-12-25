# YOME — Business Website

Bold Egyptian streetwear for creative minds, aimed at ages 18–28. A responsive React storefront with the owner's red Arabic/English YOME logo, a collection layout inspired by SN2 Studios, and an Express/MongoDB commerce API.

**Status:** In development. The design preview uses illustrative products and prices. Real merchandise, shipping, email delivery and production checkout still need store configuration.

## Quick design preview

Install Node.js 24 or later, then:

```powershell
git clone https://github.com/yussufosama/bussines-website.git
cd bussines-website
npm --prefix frontend ci
npm run preview
```

Open the Local URL printed by Vite, usually `http://127.0.0.1:5173/`. This mode needs no database. Search, filters, sorting, product details and the browser-local sample bag work. Accounts, payments and order submission are disabled. Preview data never goes to the commerce API.

## Full store

For a store that runs entirely on your PC, install MongoDB (the `mongod` executable), configure account email in `backend/.env`, then run:

```powershell
npm --prefix frontend ci
npm --prefix backend ci
npm run local
```

This starts a loopback-only MongoDB replica set on port 27018 and the store on `http://127.0.0.1:5000/`. A replica set is needed for account verification, password changes and checkout. Data persists in the ignored `backend/.local-mongo` directory. On the first run, an existing local database configured in `.env.local` is copied without changing its original data, preserving accounts and verification links. Later starts reuse the new local data. Stop with Ctrl+C.

After registering and verifying your own account, grant it admin access with:

```powershell
npm --prefix backend run make-admin:local -- your-email@example.com
```

Sign in and open `http://127.0.0.1:5000/#admin`. Passwords remain private; this command only promotes an already verified account.

For an externally configured MongoDB database, use the setup below.

```powershell
npm --prefix backend ci
Copy-Item backend/.env.example backend/.env
```

Edit `backend/.env` privately. Configure a MongoDB Atlas database or a local MongoDB **replica set**, `APP_ORIGIN=http://127.0.0.1:5000`, your shipping fee in integer piastres, and an SMTP provider for account verification and recovery. Checkout transactions require a replica set; a standalone MongoDB server is insufficient.

```powershell
npm --prefix backend run check:email
npm run dev
```

Open `http://127.0.0.1:5000/`. This command builds React and starts the backend. After frontend edits, run `npm run build` and refresh. Register and verify your own account, then promote it to admin with:

```powershell
npm --prefix backend run make-admin -- your-email@example.com
```

Optional sample inventory: `npm --prefix backend run seed`. Replace it with the store's actual products before selling.

## Features

- Responsive collection, literal-text search, category/stock/price filters, six sort options and pagination.
- Size and colour variants, verified customer accounts, account recovery and persistent carts.
- Cash-on-delivery checkout with server-calculated EGP totals, transactional stock updates and idempotent retries.
- Admin product/inventory/order management and sales reports.
- Visual website editor with section ordering/visibility, colours, fonts, layout controls, text and photos; separate saved drafts and publishing.
- PC uploads for website and product photographs (JPG/PNG/WebP, up to 5 MB per image), stored in MongoDB.
- Bosta configuration readiness panel; shipment booking is not implemented.

## Structure

| Directory | Purpose |
| --- | --- |
| `frontend/src/` | React storefront, account, bag, orders and admin UI |
| `frontend/public/assets/` | Supplied YOME logo and generated concept imagery |
| `backend/src/` | Express routes, services, validation and Mongoose models |
| `backend/scripts/` | Test runner, seeding, admin and configuration tools |
| `backend/test/` | API and business-flow integration tests |

The frontend production build goes to `backend/frontend-dist`, which Express serves. Private environment files, dependencies and generated build output are excluded from Git.

## Verification

```powershell
npm test
```

The root command builds React and runs the backend suite against an isolated MongoDB replica set. Install `mongod` on PATH, set `MONGOD_BINARY` to its executable, or supply `TEST_MONGODB_URI` for a dedicated test replica set. The last verified run passed **51 tests**, including editor permissions, draft/publish isolation, conflicting saves and upload validation. The live database and real email/shipping providers require separate acceptance testing.

Accounts use hashed passwords, HttpOnly sessions, verified email and server-enforced roles. Prices, stock and permissions remain authoritative on the backend. Online payments, visitor analytics, courier booking and returns are future work.

See [brand direction](BRAND.md), [frontend setup](frontend/README.md), [asset notes](frontend/ASSETS.md), [backend API](backend/README.md), [launch requirements](backend/docs/launch.md) and [Hostinger deployment preparation](deploy/README.md).
