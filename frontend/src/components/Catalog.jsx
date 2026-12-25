import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { previewMode } from "../brand.js";
import { Icon } from "./Icons.jsx";
import { SavePiece } from './Wishlist.jsx';
import { useSiteSettings } from '../site-context.js';
import { PolicyText, SizeGuideModal, DeliveryNote, AskOnWhatsApp, PriceTag, SavingBadge, MoreProducts, saving } from './Trust.jsx';
import {
  useResource,
  ProductImage,
  Pagination,
  Feedback,
} from "./Shared.jsx";

export function Catalog({ onProduct, category, setCategory }) {
  const { collection } = useSiteSettings();
  const [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [input, setInput] = useState(""),
    [query, setQuery] = useState(""),
    [sort, setSort] = useState("newest"),
    [filtersOpen, setFiltersOpen] = useState(false),
    [stock, setStock] = useState(""),
    [min, setMin] = useState(""),
    [max, setMax] = useState(""),
    [priceFilter, setPriceFilter] = useState({}),
    [filterError, setFilterError] = useState("");
  useEffect(() => setPage(1), [category]);
  const params = new URLSearchParams({ page: String(page), limit: "12", sort });
  if (category) params.set("category", category);
  if (query) params.set("q", query);
  if (stock) params.set("stock", stock);
  if (priceFilter.min !== undefined) params.set("min", String(priceFilter.min));
  if (priceFilter.max !== undefined) params.set("max", String(priceFilter.max));
  const { data, error, loading } = useResource(
    "/products?" + params.toString(),
    revision,
  );
  function search(event) {
    event.preventDefault();
    setQuery(input.trim());
    setPage(1);
  }
  function prices(event) {
    event.preventDefault();
    const next = {};
    if (min !== "") next.min = Math.round(Number(min) * 100);
    if (max !== "") next.max = Math.round(Number(max) * 100);
    if (
      next.min !== undefined &&
      next.max !== undefined &&
      next.min > next.max
    ) {
      setFilterError(
        "Minimum price must be less than or equal to maximum price.",
      );
      return;
    }
    setFilterError("");
    setPriceFilter(next);
    setPage(1);
    setFiltersOpen(false);
  }
  function clear() {
    setCategory("");
    setStock("");
    setMin("");
    setMax("");
    setPriceFilter({});
    setInput("");
    setQuery("");
    setFilterError("");
    setPage(1);
  }
  const active = Boolean(
    category || stock || query || Object.keys(priceFilter).length,
  );
  const swatch = (color) =>
    ({
      black: "#252525",
      "washed black": "#333333",
      grey: "#939393",
      gray: "#939393",
      mushroom: "#a49e95",
      "faded indigo": "#788e9e",
      blue: "#6b849d",
      white: "#f4f4f2",
      cream: "#e1dccf",
      sand: "#c6b89c",
      beige: "#c6b89c",
    })[color.toLowerCase()] || "#aaa99f";
  return (
    <section
      className="collection section-pad"
      id="collection"
      aria-label="YOME clothing collection"
      style={{ '--product-columns': collection.columns }}
    >
      {collection.showTitle && <h2 className="collection-custom-title">{collection.title}</h2>}
      <h1 className="sr-only">YOME — Shop the collection</h1>
      <form className="collection-search" role="search" onSubmit={search}>
        <input
          aria-label="Search the collection"
          type="search"
          maxLength={80}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="What are you looking for?"
        />
        <button aria-label="Search" type="submit">
          <Icon name="search" size={21} />
        </button>
      </form>
      <div className="collection-toolbar">
        <button
          className="filter-toggle"
          aria-expanded={filtersOpen}
          aria-controls="collection-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
        >
          <Icon name="filter" size={17} /> FILTER{" "}
          {active && <span className="filter-active-dot" />}
        </button>
        <label className="sort-control">
          <Icon name="sort" size={18} />
          <span className="sr-only">Sort by</span>
          <select
            aria-label="Sort products"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
          >
            <option value="newest">SORT BY: NEWEST</option>
            <option value="oldest">OLDEST FIRST</option>
            <option value="price-asc">PRICE: LOW TO HIGH</option>
            <option value="price-desc">PRICE: HIGH TO LOW</option>
            <option value="name-asc">NAME: A—Z</option>
            <option value="name-desc">NAME: Z—A</option>
          </select>
        </label>
      </div>
      {filtersOpen && (
        <form
          className="filter-panel"
          id="collection-filters"
          onSubmit={prices}
        >
          <label className="field">
            Category
            <select
              value={category}
              onChange={(event) => {
                setCategory(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All pieces</option>
              <option value="t-shirts">T-shirts</option>
              <option value="hoodies">Hoodies</option>
              <option value="pants">Pants</option>
              <option value="accessories">Accessories</option>
            </select>
          </label>
          <label className="field">
            Availability
            <select
              value={stock}
              onChange={(event) => {
                setStock(event.target.value);
                setPage(1);
              }}
            >
              <option value="">All pieces</option>
              <option value="in">In stock</option>
              <option value="out">Sold out</option>
            </select>
          </label>
          <label className="field">
            Min. price (EGP)
            <input
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              value={min}
              onChange={(event) => setMin(event.target.value)}
              placeholder="0"
            />
          </label>
          <label className="field">
            Max. price (EGP)
            <input
              type="number"
              min="0"
              max="10000000"
              step="0.01"
              value={max}
              onChange={(event) => setMax(event.target.value)}
              placeholder="Any price"
            />
          </label>
          <button className="primary" type="submit">
            Apply filters
          </button>
          <button type="button" onClick={clear}>
            Clear all
          </button>
          {filterError && <Feedback error={filterError} />}
        </form>
      )}
      <div className="collection-result-line">
        <span>
          {loading
            ? "Loading collection…"
            : data
              ? data.pagination.total + " PIECES"
              : "THE COLLECTION"}
          {query ? ' / SEARCH: "' + query + '"' : ""}
          {category ? " / " + category.toUpperCase() : ""}
        </span>
        {active && (
          <button className="text-button" onClick={clear}>
            Clear filters ×
          </button>
        )}
      </div>
      {loading && (
        <div className="product-grid" aria-label="Loading products">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton" />
          ))}
        </div>
      )}
      {error && (
        <div className="empty">
          <Feedback error={error} />
          <button onClick={() => setRevision(revision + 1)}>
            Retry collection
          </button>
        </div>
      )}
      {data && (
        <>
          <div className="product-grid">
            {data.products.map((product) => {
              const colors = [
                ...new Set(product.variants.map((variant) => variant.color)),
              ];
              const soldOut = product.variants.every(
                (variant) => !variant.stock,
              );
              return (
                <article className="product-card" key={product._id}>
                  <SavePiece product={product} compact />
                  <button
                    className="product-open"
                    onClick={() => onProduct(product)}
                    aria-label={"View " + product.name}
                  >
                    <div className="product-photo">
                      <ProductImage product={product} />
                      {soldOut ? (
                        <span className="spec sold-out">SOLD OUT</span>
                      ) : saving(product) ? (
                        <SavingBadge product={product} className="spec spec-saving" />
                      ) : previewMode ? (
                        <span className="spec">CONCEPT</span>
                      ) : null}
                      <span className="quick-view">VIEW PRODUCT</span>
                    </div>
                  </button>
                  <div
                    className="colorway-swatches"
                    aria-label="Available colours"
                  >
                    {colors.map((color) => (
                      <span
                        key={color}
                        className="color-swatch"
                        style={{ backgroundColor: swatch(color) }}
                        title={color}
                      >
                        <span className="sr-only">{color}</span>
                      </span>
                    ))}
                  </div>
                  <span className="colorway-count">
                    {colors.length}{" "}
                    {colors.length === 1 ? "COLORWAY" : "COLORWAYS"}
                  </span>
                  <button
                    className="product-name"
                    onClick={() => onProduct(product)}
                  >
                    {product.name}
                  </button>
                  <p className="product-price">
                    <PriceTag product={product} />
                  </p>
                </article>
              );
            })}
          </div>
          {!data.products.length && (
            <div className="empty">
              <h2>No pieces found.</h2>
              <p>Try another search or clear your filters.</p>
              <button onClick={clear}>View all pieces</button>
            </div>
          )}
          <Pagination
            page={page}
            pages={data.pagination.pages}
            setPage={(next) => {
              setPage(next);
              document.getElementById("collection")?.scrollIntoView();
            }}
          />
        </>
      )}
    </section>
  );
}

export function ProductPage({ slug, ...props }) {
  const { data, error, loading } = useResource("/products/" + slug);
  if (loading) return <section className="product-loading" aria-busy="true"><p role="status">Loading your piece…</p></section>;
  if (error) return <section className="empty"><h1>Piece unavailable.</h1><Feedback error={error} /><button onClick={props.close}>Back to the collection</button></section>;
  return <Product key={data.product._id} product={data.product} {...props} />;
}

export function Product({ product, cart, cartReady = true, close, onBag, onCheckout, notify, open }) {
  const { policies } = useSiteSettings();
  const [sizeGuide, setSizeGuide] = useState(false);
  const initial = product.variants.find(v => v.stock > 0) || product.variants[0];
  const [color, setColor] = useState(initial?.color || ""),
    [size, setSize] = useState(initial?.size || ""),
    [quantity, setQuantity] = useState(1),
    [busy, setBusy] = useState(""),
    [error, setError] = useState(""),
    [added, setAdded] = useState(false),
    [photo, setPhoto] = useState(0);
  const colors = [...new Set(product.variants.map(v => v.color))];
  const sizes = [...new Set(product.variants.map(v => v.size))];
  const chosen = product.variants.find(v => v.size === size && v.color === color);
  const existingQuantity = (items = []) => items.find(item => item.productId === product._id && item.size === size && item.color === color)?.quantity || 0;
  const limit = Math.max(0, Math.min(10, chosen?.stock || 0) - existingQuantity(cart?.items));
  const available = Boolean(chosen?.stock > 0);
  const photoCount = product.images?.length || 1;

  useEffect(() => {
    const previous = document.title;
    document.title = product.name + " | YOME";
    document.getElementById("product-title")?.focus({ preventScroll: true });
    return () => { document.title = previous; };
  }, [product.name]);
  useEffect(() => { setQuantity(value => Math.min(value, Math.max(1, limit))); }, [limit]);

  function chooseColor(next) {
    setColor(next);
    const options = product.variants.filter(v => v.color === next);
    const nextVariant = options.find(v => v.size === size && v.stock > 0) || options.find(v => v.stock > 0) || options[0];
    setSize(nextVariant?.size || "");
    setQuantity(1);
    setError("");
  }
  async function add(checkout = false) {
    if (!chosen || !limit || busy || !cartReady) return;
    setBusy(checkout ? "checkout" : "add");
    setError("");
    try {
      const latest = await api("/cart");
      const total = existingQuantity(latest.items) + quantity;
      if (total > Math.min(10, chosen.stock)) {
        onBag(latest);
        throw new Error("Your bag already contains this size and colour. Reduce the quantity or review your bag.");
      }
      const next = await api("/cart/items", { method: "PUT", body: {
        productId: product._id, size, color, quantity: total,
      } });
      onBag(next);
      setAdded(true);
      notify(previewMode ? "Sample piece added to your preview bag." : "Added to your bag.");
      if (checkout) onCheckout();
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <section className="product-page" aria-labelledby="product-title">
      <nav className="product-breadcrumb" aria-label="Breadcrumb">
        <button onClick={close}><span aria-hidden="true">←</span> The collection</button>
        <span aria-hidden="true">/</span><span>{product.category}</span>
      </nav>
      <div className="product-detail">
        <div className="product-gallery" role="region" aria-label="Product photos" aria-roledescription="carousel"
          onKeyDown={event => {
            if (event.target.tagName !== 'BUTTON' || photoCount < 2) return;
            if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
              event.preventDefault();
              setPhoto(value => (value + (event.key === 'ArrowRight' ? 1 : photoCount - 1)) % photoCount);
            }
          }}>
          <div className="detail-photo">
            <ProductImage key={photo} product={product} index={photo} eager />
            {photoCount > 1 && <>
              <button className="gallery-arrow gallery-prev" aria-label="Previous product photo" onClick={() => setPhoto((photo + photoCount - 1) % photoCount)}><span aria-hidden="true">‹</span></button>
              <button className="gallery-arrow gallery-next" aria-label="Next product photo" onClick={() => setPhoto((photo + 1) % photoCount)}><span aria-hidden="true">›</span></button>
              <span className="gallery-count" role="status" aria-live="polite">{photo + 1} / {photoCount}</span>
            </>}
          </div>
          {photoCount > 1 && <div className="photo-tabs" aria-label="Choose a product photo">
            {product.images.map((image, i) => <button key={i} aria-label={`Product photo ${i + 1}`} aria-pressed={photo === i} onClick={() => setPhoto(i)}>
              <img src={image} alt="" loading="lazy" /><span className="sr-only">{i + 1}</span>
            </button>)}
          </div>}
        </div>
        <div className="detail-copy">
          <h1 id="product-title" tabIndex={-1}>{product.name}</h1>
          <p className="price"><PriceTag product={product} /><SavingBadge product={product} /></p>
          <SavePiece product={product} />
          <form className="product-purchase" onSubmit={event => { event.preventDefault(); add(); }} aria-busy={Boolean(busy)}>
            <fieldset className="product-options" disabled={Boolean(busy)}>
              {colors.length > 1 && <div className="product-option-group" role="group" aria-labelledby="color-label">
                <span id="color-label">COLOUR <span className="option-value">/ {color}</span></span>
                <div className="variant-buttons color-buttons">{colors.map(value => <button type="button" key={value} aria-pressed={color === value} onClick={() => chooseColor(value)}>{value}</button>)}</div>
              </div>}
              <div className="product-option-group" role="group" aria-labelledby="size-label">
                <div className="size-label-row"><span id="size-label">SIZE{colors.length === 1 && <span className="option-value"> / {color}</span>}</span>{policies.sizeGuide && <button type="button" className="size-guide-link" onClick={() => setSizeGuide(true)}>Size guide</button>}</div>
                <div className="variant-buttons">{sizes.map(value => {
                  const option = product.variants.find(v => v.color === color && v.size === value);
                  return <button type="button" key={value} aria-pressed={size === value} aria-label={`${value}${!option?.stock ? ' — sold out' : ''}`} disabled={!option?.stock} onClick={() => { setSize(value); setQuantity(1); setError(""); }}>{value}</button>;
                })}</div>
              </div>
              <div className="product-option-group">
                <span id="quantity-label">QUANTITY</span>
                <div className="product-quantity" role="group" aria-labelledby="quantity-label">
                  <button type="button" aria-label="Decrease quantity" disabled={quantity <= 1 || !limit} onClick={() => setQuantity(quantity - 1)}>−</button>
                  <output aria-label="Quantity" aria-live="polite">{quantity}</output>
                  <button type="button" aria-label="Increase quantity" disabled={quantity >= limit} onClick={() => setQuantity(quantity + 1)}>+</button>
                </div>
              </div>
            </fieldset>
            <p className="product-stock" role="status">{available ? <><Icon name="check" size={21} /> {limit ? "In stock — Ready to ship" : "Maximum quantity already in your bag"}</> : "Sold out — This option is currently unavailable"}</p>
            <div className="product-buy-buttons">
              <button type="submit" className="product-add" disabled={Boolean(busy) || !limit || !cartReady}>{busy === "add" ? "ADDING…" : available ? "ADD TO CART" : "SOLD OUT"}</button>
              <button type="button" className="product-buy" disabled={Boolean(busy) || !limit || !cartReady} onClick={() => add(true)}>{busy === "checkout" ? "OPENING CHECKOUT…" : previewMode ? "PREVIEW CHECKOUT" : "BUY IT NOW"}</button>
            </div>
            <DeliveryNote />
            {!previewMode && <p className="guest-checkout-note">No account needed. Pay on delivery.</p>}
            <AskOnWhatsApp product={product} />
            {added && <div className="product-added" role="status"><span>In your bag.</span><button type="button" onClick={onCheckout}>Go to checkout →</button></div>}
            {error && <Feedback error={error} />}
          </form>
          <div className="product-information">
            <details open><summary>PRODUCT DETAILS <span aria-hidden="true">+</span></summary><p>{product.description || "More details coming soon."}</p></details>
            <details><summary>DELIVERY & PAYMENT <span aria-hidden="true">+</span></summary><p>{previewMode ? "This is a design preview. Checkout and ordering are disabled." : "Delivery within Egypt. Pay by cash on delivery. Review shipping and your full total at checkout before placing your order."}</p>{policies.delivery && <PolicyText text={policies.delivery} />}</details>
            {policies.returns && <details><summary>RETURNS & EXCHANGES <span aria-hidden="true">+</span></summary><PolicyText text={policies.returns} /></details>}
          </div>
        </div>
      </div>
      {open && <MoreProducts current={product} open={open} />}
      {sizeGuide && <SizeGuideModal close={() => setSizeGuide(false)} />}
    </section>
  );
}
