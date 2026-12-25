# YOME storefront

A light, spacious clothing collection layout inspired by the owner's SN2 Studios reference. The supplied red YOME logo is displayed in a compact header and footer. The brand voice is bold Egyptian streetwear for creators, ages 18–28, with accessible prices.

## Design preview

From the repository root:

```powershell
npm --prefix frontend ci
npm run preview
```

Vite's `preview` mode enables the sample API locally. The four products, prices and product artwork are illustrative. Search, filtering, sorting, product details and a browser-local bag are interactive. Accounts and checkout explain that they are unavailable in this mode. No personal or payment data is collected.

`npm --prefix frontend run build:preview` creates a static preview in `frontend/dist`. Only preview mode or `VITE_PREVIEW_MODE=true` enables sample data; normal builds use the real same-origin API.

## Full store

Install both frontend and backend dependencies and configure the backend environment. For the local PC setup, install MongoDB and run `npm run local` from the root. For an externally configured database, run `npm run dev`. Open `http://127.0.0.1:5000/`. Both commands build React before starting the server. Run `npm run build` after frontend edits. See the [full-store setup](../README.md#full-store) for account email and admin access.

Authentication and checkout use the backend's configured `APP_ORIGIN`. Use its same-origin port 5000 build for these flows. Prices, inventory and authorization are enforced on the server.

## Editing the website

Sign in as admin on port 5000, open **Website editor**, and click a section in the live preview. Drag homepage sections to reorder them or use the arrows; use their checkboxes to show/hide them. Edit colours, fonts, spacing, logo size, banner fit/height, collection columns, lookbook photo position and plain-text content. Upload JPG, PNG or WebP photos from the PC (up to 5 MB each), or paste an HTTPS image URL.

**Save draft** persists the editor design without changing the storefront. **Publish changes** saves and applies it to the storefront. **Restore published design** puts the current storefront design back into the draft preview; save that draft to retain it. **Reload saved draft** refreshes from the database. Conflicting saves from another editor return a clear error rather than overwriting their work. Desktop/mobile preview controls resize only the embedded preview. Preview shopping is disabled.

**Products & stock** also supports PC product-photo uploads, thumbnails, photo removal and one-link-per-line editing. Press **Save photos** to apply them. The first photo is the product's cover. Port 5173 remains a separate sample design preview; it does not edit or display the live catalog or published website settings.

## Source

- `src/App.jsx`: navigation, campaign, lookbook, brand story, footer and session state.
- `src/components/Catalog.jsx`: collection controls, product cards and size/colour selection.
- `src/components/Account.jsx`, `Bag.jsx`, `Orders.jsx`: customer flows.
- `src/components/Admin.jsx`: catalog, inventory, fulfillment and reports.
- `src/components/WebsiteEditor.jsx`, `SitePreview.jsx`, `SiteContent.jsx`: editor and shared live storefront rendering.
- `src/components/PhotoInput.jsx`: website and product uploads.
- `src/components/Preview.jsx`, `src/preview-api.js`: isolated design preview.
- `src/brand.js`: brand identity and preview flag.
- `src/styles.css`: responsive neutral palette with the logo's red accents.

The full-store production build writes to `backend/frontend-dist`. Product photographs come from actual catalog image URLs; missing photographs are labeled placeholders. Campaign images are AI-generated concepts. See [asset notes](ASSETS.md).
