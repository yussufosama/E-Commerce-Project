import React, { useState } from "react";
import { api, money } from "../api.js";
import { useResource, Feedback, Pagination } from "./Shared.jsx";
export function Orders({ notify, guest = false }) {
  const [page, setPage] = useState(1),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const {
    data,
    error: loadError,
    loading,
  } = useResource(`/orders?page=${page}`, revision);
  async function cancel(id) {
    if (!window.confirm("Cancel this pending order?")) return;
    setBusy(true);
    setError("");
    try {
      await api(`/orders/${id}/cancel`, { method: "POST", body: {} });
      setRevision(revision + 1);
      notify("Order cancelled.");
    } catch (error) {
      setError(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="section-pad page-section">
      <span className="micro">YOUR HISTORY / YOME</span>
      <h1>YOUR ORDERS.</h1>
      {guest && <p className="muted">Guest orders placed in this browser appear here. Keep your order number for reference.</p>}
      {loading && <p>Loading orders…</p>}
      {(error || loadError) && <Feedback error={error || loadError} />}{" "}
      {loadError && (
        <button onClick={() => setRevision(revision + 1)}>Try again</button>
      )}
      {data?.orders.map((order) => (
        <article className="order-panel" key={order._id}>
          <div className="order-top">
            <h3>NO. {order._id.slice(-8).toUpperCase()}</h3>
            <span className="badge">{order.status}</span>
            <strong>{money(order.totalPiastres)}</strong>
          </div>
          {order.items.map((item, i) => (
            <p key={i}>
              {item.name}{" "}
              <span className="muted">
                / {item.size} / {item.color} × {item.quantity}
              </span>
            </p>
          ))}
          <p className="muted">
            {order.address.street}, {order.address.city} ·{" "}
            {new Date(order.createdAt).toLocaleDateString()}
          </p>
          <p className="micro">CASH ON DELIVERY / {order.paymentStatus}</p>
          {order.status === "pending" && (
            <button disabled={busy} onClick={() => cancel(order._id)}>
              Cancel order
            </button>
          )}
        </article>
      ))}
      {data && !data.orders.length && (
        <p className="empty">Your first roll is still ahead. No orders yet.</p>
      )}
      {data && (
        <Pagination
          page={page}
          pages={data.pagination.pages}
          setPage={setPage}
        />
      )}
    </section>
  );
}

export function OrderConfirmation({ id, guest, goShop, goOrders }) {
  const { data, error, loading } = useResource('/orders/' + encodeURIComponent(id));
  if (loading) return <p className="empty" role="status">Finding your order…</p>;
  if (error) return <section className="empty"><h1>Order unavailable.</h1><Feedback error={error} /><p>For a guest order, use the same browser you checked out with.</p><button onClick={goOrders}>View my orders</button></section>;
  const { order } = data;
  return <section className="order-confirmation section-pad page-section">
    <div className="confirmation-mark" aria-hidden="true">✓</div>
    <span className="micro">YOME / THANK YOU FOR YOUR ORDER</span>
    <h1>{order.status === 'cancelled' ? 'Order cancelled.' : 'Order received.'}</h1>
    <p className="confirmation-reference">Order #{order._id.slice(-8).toUpperCase()}</p>
    <p>{order.status === 'pending' ? 'We’ve received your order and delivery details. You’ll pay when it arrives.' : `Current status: ${order.status}.`}</p>
    <div className="confirmation-card">
      <div><h2>Your pieces</h2>{order.items.map((item, index) => <div className="total-row" key={index}><span>{item.name}<small>{item.size} / {item.color} × {item.quantity}</small></span><span>{money(item.pricePiastres * item.quantity)}</span></div>)}<div className="total-row"><span>Delivery</span><span>{money(order.shippingPiastres)}</span></div><div className="total-row grand"><strong>Pay on delivery</strong><strong>{money(order.totalPiastres)}</strong></div></div>
      <div><h2>Delivering to</h2><p>{order.address.name}<br />{order.address.phone}<br />{order.address.street}<br />{order.address.city}, {order.address.governorate}</p></div>
    </div>
    {guest && <p className="muted">Keep your order number. You can view this guest order in this browser without an account.</p>}
    <div className="confirmation-actions"><button className="checkout-place" onClick={goOrders}>View my order</button><button onClick={goShop}>Continue shopping →</button></div>
  </section>;
}


