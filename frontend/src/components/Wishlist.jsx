import React, { createContext, useContext, useEffect, useState } from "react";
import { money } from "../api.js";
import { ProductImage, useResource } from "./Shared.jsx";
import "./wishlist.css";

const Context = createContext(null);
const storageKey = "yome.wishlist.v1";
function readSaved() {
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) || "[]");
    return Array.isArray(value)
      ? [
          ...new Set(
            value.filter(
              (id) =>
                typeof id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(id),
            ),
          ),
        ].slice(0, 100)
      : [];
  } catch {
    return [];
  }
}
export function WishlistProvider({ children }) {
  const [ids, setIds] = useState(readSaved);
  const [message, setMessage] = useState("");
  useEffect(() => {
    const sync = (event) => {
      if (event.key === storageKey || event.key === null) setIds(readSaved());
    };
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  function toggle(id) {
    if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return;
    const exists = ids.includes(id);
    if (!exists && ids.length >= 100) {
      setMessage(
        "Your wishlist holds up to 100 pieces. Remove one to save another.",
      );
      return;
    }
    const next = exists ? ids.filter((value) => value !== id) : [...ids, id];
    setIds(next);
    try {
      localStorage.setItem(storageKey, JSON.stringify(next));
      setMessage(
        exists ? "Removed from your wishlist." : "Saved to your wishlist.",
      );
    } catch {
      setMessage(
        "Updated for this visit. Browser storage is unavailable, so this change may not survive a refresh.",
      );
    }
  }
  return (
    <Context.Provider value={{ ids, toggle }}>
      {children}
      <div className="wish-feedback" role="status">
        {message && (
          <>
            <span>{message}</span>
            <button
              aria-label="Dismiss wishlist message"
              onClick={() => setMessage("")}
            >
              ×
            </button>
          </>
        )}
      </div>
    </Context.Provider>
  );
}
export function WishlistLink({ onClick }) {
  const { ids } = useContext(Context);
  return (
    <button
      className="wishlist-link"
      onClick={onClick}
      aria-label={`Wishlist, ${ids.length} saved pieces`}
    >
      <span aria-hidden="true">♡</span>
      <span className="wish-count">{ids.length}</span>
    </button>
  );
}
export function SavePiece({ product, compact = false }) {
  const context = useContext(Context);
  if (!context) return null;
  const saved = context.ids.includes(product.slug || product._id);
  return (
    <button
      type="button"
      className={compact ? "save-piece compact" : "save-piece"}
      aria-pressed={saved}
      aria-label={`${saved ? "Remove" : "Save"} ${product.name} ${saved ? "from" : "to"} wishlist`}
      onClick={() => context.toggle(product.slug || product._id)}
    >
      <span aria-hidden="true">{saved ? "♥" : "♡"}</span>
      {!compact && (saved ? "SAVED FOR LATER" : "SAVE FOR LATER")}
    </button>
  );
}
function SavedCard({ id, index, open }) {
  const { toggle } = useContext(Context);
  const [revision, retry] = useState(0);
  const { data, loading, error } = useResource(
    "/products/" + encodeURIComponent(id),
    revision,
  );
  const product = data?.product;
  return (
    <article className="wish-card">
      <div className="wish-card-top">
        <span>FILE / {String(index + 1).padStart(2, "0")}</span>
        <button
          onClick={() => toggle(id)}
          aria-label={`Remove ${product?.name || "saved piece"} from wishlist`}
        >
          ×
        </button>
      </div>
      {loading ? (
        <p role="status" className="wish-unavailable">
          Finding your piece…
        </p>
      ) : product ? (
        <>
          <button
            className="wish-photo"
            aria-label={`View ${product.name}`}
            onClick={() => open(product)}
          >
            <ProductImage product={product} />
          </button>
          <div className="wish-card-copy">
            <span className="wish-category">{product.category}</span>
            <h2>{product.name}</h2>
            <div className="wish-price">
              <strong>{money(product.pricePiastres)}</strong>
              <span>
                {product.variants.some((v) => v.stock > 0)
                  ? "IN STOCK"
                  : "SOLD OUT"}
              </span>
            </div>
            <button className="wish-view" onClick={() => open(product)}>
              CHOOSE YOUR FIT <span aria-hidden="true">↗</span>
            </button>
          </div>
        </>
      ) : (
        <div className="wish-unavailable">
          <h2>On hold.</h2>
          <p>{error || "This piece is currently unavailable."}</p>
          <button onClick={() => retry((value) => value + 1)}>Try again</button>
          <p>You can remove this saved piece using × above.</p>
        </div>
      )}
    </article>
  );
}
export function Wishlist({ open, goShop }) {
  const { ids } = useContext(Context);
  useEffect(() => {
    const previous = document.title;
    document.title = "Your wishlist | YOME";
    return () => {
      document.title = previous;
    };
  }, []);
  return (
    <section className="wishlist-page">
      <div className="wish-topline">
        <button onClick={goShop}>← BACK TO THE COLLECTION</button>
        <span>YOME / PERSONAL ARCHIVE</span>
      </div>
      <header className="wish-heading">
        <div>
          <span className="wish-kicker">GOOD FINDS. KEPT CLOSE.</span>
          <h1>
            The wish
            <br />
            <em>list.</em>
            <span className="wish-spark" aria-hidden="true">
              ✳
            </span>
          </h1>
        </div>
        <div className="wish-stamp">
          <span>YOUR EDIT</span>
          <strong>{String(ids.length).padStart(2, "0")}</strong>
          <span>PIECES ON FILE</span>
        </div>
      </header>
      <div className="wish-caption">
        <p>A little collection of things that feel like you.</p>
        <span>SAVED IN THIS BROWSER · STOCK IS NOT RESERVED</span>
      </div>
      {ids.length ? (
        <div className="wish-grid">
          {ids.map((id, index) => (
            <SavedCard key={id} id={id} index={index} open={open} />
          ))}
        </div>
      ) : (
        <div className="wish-empty">
          <span aria-hidden="true">♡</span>
          <h2>Your next favourite lives here.</h2>
          <p>Tap the heart on any piece to start your own collection.</p>
          <button onClick={goShop}>FIND YOUR FIRST PIECE ↗</button>
        </div>
      )}
      <div className="wish-bottom">
        <span>WEAR YOUR OWN STORY.</span>
        <span>YOME © {new Date().getFullYear()}</span>
      </div>
    </section>
  );
}
