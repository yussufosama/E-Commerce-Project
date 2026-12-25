import React, { useState } from "react";
import { api, money } from "../api.js";
import { Modal, useResource, ProductImage, Feedback } from "./Shared.jsx";
import { Icon } from "./Icons.jsx";

export function PreviewAccount({ close }) {
  return (
    <Modal title="A FIRST LOOK" close={close}>
      <h2>Welcome to the studio.</h2>
      <p>
        This is the YOME design preview. Explore the sample collection, choose a
        size, and try the bag.
      </p>
      <p className="muted">
        Accounts and real checkout are available in the full local store. This
        preview does not collect personal details or place orders.
      </p>
      <button className="primary" onClick={close}>
        Keep exploring <Icon name="arrow" />
      </button>
    </Modal>
  );
}

export function PreviewBag({ onBag, goShop }) {
  const [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const {
    data: cart,
    loading,
    error: loadError,
  } = useResource("/cart", revision);
  async function change(item, quantity) {
    setBusy(true);
    setError("");
    try {
      const next = await api("/cart/items", {
        method: "PUT",
        body: {
          productId: item.productId,
          size: item.size,
          color: item.color,
          quantity,
        },
      });
      onBag(next);
      setRevision((value) => value + 1);
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  if (loading) return <p className="empty">Loading your preview bag…</p>;
  if (loadError)
    return (
      <div className="empty">
        <Feedback error={loadError} />
      </div>
    );
  if (!cart.items.length)
    return (
      <section className="empty">
        <span className="micro">YOUR YOME PREVIEW BAG</span>
        <h2>Room for something good.</h2>
        <p>Your bag is empty. Explore the sample collection to try a piece.</p>
        <button className="primary" onClick={goShop}>
          Explore the collection <Icon name="arrow" />
        </button>
      </section>
    );
  return (
    <section className="page-section section-pad">
      <span className="micro">YOUR SELECTION / DESIGN PREVIEW</span>
      <h1>The bag.</h1>
      <div className="checkout-grid">
        <div>
          {cart.items.map((item) => (
            <article
              className="bag-item"
              key={item.productId + item.size + item.color}
            >
              <div className="bag-image">
                <ProductImage
                  product={{ name: item.name, conceptArt: item.conceptArt }}
                />
              </div>
              <div>
                <h3>{item.name}</h3>
                <p className="micro">
                  {item.size} / {item.color}
                </p>
                <div className="quantity">
                  <button
                    disabled={busy}
                    aria-label={`Decrease ${item.name}`}
                    onClick={() => change(item, item.quantity - 1)}
                  >
                    −
                  </button>
                  <span>{item.quantity}</span>
                  <button
                    disabled={busy || item.quantity >= 10}
                    aria-label={`Increase ${item.name}`}
                    onClick={() => change(item, item.quantity + 1)}
                  >
                    +
                  </button>
                  <button
                    disabled={busy}
                    className="text-button"
                    onClick={() => change(item, 0)}
                  >
                    Remove
                  </button>
                </div>
              </div>
              <strong>{money(item.subtotalPiastres)}</strong>
            </article>
          ))}
          <button className="text-button" onClick={goShop}>
            ← Continue exploring
          </button>
          {error && <Feedback error={error} />}
        </div>
        <aside className="checkout-panel">
          <h2>Your first look.</h2>
          <div className="total-row">
            <span>Sample subtotal</span>
            <strong>{money(cart.subtotalPiastres)}</strong>
          </div>
          <p className="muted">
            These pieces, images, and prices are illustrative. Your preview bag
            is saved only in this browser.
          </p>
          <p className="feedback">
            Ordering is disabled in this design preview. No payment or personal
            details are collected.
          </p>
          <button className="primary" onClick={goShop}>
            Explore more pieces <Icon name="arrow" />
          </button>
        </aside>
      </div>
    </section>
  );
}
