import React, { useEffect, useState } from "react";
import { api, money } from "../api.js";
import { Field, Feedback } from "./Shared.jsx";
import { saveCheckoutAttempt, clearCheckoutAttempt } from '../checkout-attempt.js';
import { normalizeEgyptianPhone, isEgyptianMobile } from '../../../shared/phone.js';

const governorates = ['Cairo', 'Giza', 'Alexandria', 'Qalyubia', 'Dakahlia', 'Sharqia', 'Gharbia', 'Monufia', 'Beheira', 'Kafr El Sheikh', 'Damietta', 'Port Said', 'Ismailia', 'Suez', 'Faiyum', 'Beni Suef', 'Minya', 'Asyut', 'Sohag', 'Qena', 'Luxor', 'Aswan', 'Red Sea', 'New Valley', 'Matrouh', 'North Sinai', 'South Sinai'];

export function Bag({ user, signIn, onBag, onOrder, intent, draft, goShop }) {
  const [cart, setCart] = useState(null), [quote, setQuote] = useState(null),
    [revision, setRevision] = useState(0), [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false), [error, setError] = useState(''),
    [loadError, setLoadError] = useState(''), [quoteError, setQuoteError] = useState(''),
    [uncertain, setUncertain] = useState(Boolean(intent.current)),
    [phoneError, setPhoneError] = useState(''),
    [address, setAddress] = useState(intent.current?.body.address || draft.current || { name: user?.name || '', phone: '', governorate: '', city: '', street: '' });
  useEffect(() => {
    const previous = document.title;
    document.title = 'Checkout | YOME';
    return () => { document.title = previous; };
  }, []);
  useEffect(() => { if (!loading) document.getElementById('checkout-title')?.focus({ preventScroll: true }); }, [loading]);
  useEffect(() => {
    let active = true;
    setQuote(null); setQuoteError(''); setLoadError('');
    api('/cart').then(async next => {
      if (!active) return;
      setCart(next); onBag(next);
      if (next.items.length) {
        try { const result = await api('/orders/quote'); if (active) setQuote(result); }
        catch (error) { if (active) setQuoteError(error.message); }
      }
    }).catch(error => { if (active) setLoadError(error.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, user?.id]);
  function update(event) {
    const { name, value } = event.target;
    setAddress(previous => { const next = { ...previous, [name]: value }; draft.current = next; return next; });
    if (name === 'phone') setPhoneError('');
  }
  async function quantity(item, value) {
    if (busy || uncertain) return;
    setBusy(true); setError(''); setQuote(null);
    try {
      const next = await api('/cart/items', { method: 'PUT', body: { productId: item.productId, size: item.size, color: item.color, quantity: value } });
      setCart(next); onBag(next);
    } catch (error) { setError(error.message); }
    finally { setRevision(value => value + 1); setBusy(false); }
  }
  async function place(event) {
    event.preventDefault();
    if (busy || (!intent.current && !quote?.canCheckout)) return;
    if (!intent.current) {
      const phone = normalizeEgyptianPhone(address.phone);
      if (!isEgyptianMobile(phone)) {
        setPhoneError('Enter a valid Egyptian mobile number, for example 01012345678.');
        document.querySelector('[name="phone"]')?.focus();
        return;
      }
      const cleanAddress = Object.fromEntries(Object.entries(address).map(([key, value]) => [key, value.trim()]));
      intent.current = { key: crypto.randomUUID(), createdAt: Date.now(), body: {
        address: { ...cleanAddress, phone, country: 'EG' }, paymentMethod: 'cash_on_delivery',
        expectedSubtotalPiastres: quote.subtotalPiastres, expectedTotalPiastres: quote.totalPiastres,
      } };
      saveCheckoutAttempt(intent.current);
    }
    setBusy(true); setError('');
    try {
      const result = await api('/orders', { method: 'POST', headers: { 'Idempotency-Key': intent.current.key }, body: intent.current.body });
      intent.current = null; clearCheckoutAttempt(); setUncertain(false);
      onBag({ items: [] }); onOrder(result.order);
    } catch (error) {
      if (error.status && error.status < 500 && error.status !== 429) {
        intent.current = null; clearCheckoutAttempt(); setUncertain(false); setRevision(value => value + 1);
      } else setUncertain(true);
      setError(error.message);
    } finally { setBusy(false); }
  }
  if (loading) return <p className="empty" role="status">Loading your checkout…</p>;
  if (loadError || !cart) return <section className="empty"><Feedback error={loadError || 'Your bag could not be loaded.'} /><button onClick={() => setRevision(value => value + 1)}>Try again</button></section>;
  if (!cart.items.length && !uncertain) return <section className="empty"><h1>Your bag is empty.</h1><p>Find something that feels like you.</p><button className="primary" onClick={goShop}>Explore the collection ↗</button></section>;
  const count = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const shownTotal = uncertain ? intent.current?.body.expectedTotalPiastres : quote?.totalPiastres;
  return <section className="guest-checkout section-pad page-section">
    <button className="text-button" onClick={goShop}>← Continue shopping</button>
    <div className="checkout-heading"><div><span className="micro">YOUR PIECES. ONE SIMPLE STEP.</span><h1 id="checkout-title" tabIndex={-1}>CHECKOUT.</h1></div><p>No account needed.<br /> Pay when your order arrives.</p></div>
    {!user && !uncertain && <p className="checkout-optional-login">Already have an account? <button type="button" onClick={signIn}>Sign in (optional)</button></p>}
    <form onSubmit={place} className="checkout-form" aria-busy={busy}>
      <div className="guest-checkout-grid">
        <section className="checkout-delivery" aria-labelledby="delivery-heading">
          <h2 id="delivery-heading">Delivery details</h2><p className="muted checkout-help">Just the details we need to get your order to you.</p>
          <fieldset disabled={busy || uncertain}>
            <Field name="name" label="Full name" value={address.name} onChange={update} autoComplete="name" maxLength={100} placeholder="Your name" />
            <Field name="phone" label="Mobile number" value={address.phone} onChange={update} type="tel" inputMode="tel" autoComplete="tel" maxLength={100} placeholder="01012345678" aria-invalid={Boolean(phoneError)} aria-describedby="checkout-phone-help" />
            <p id="checkout-phone-help" className={phoneError ? 'error checkout-field-help' : 'muted checkout-field-help'} role={phoneError ? 'alert' : undefined}>{phoneError || 'We’ll use this number for your delivery.'}</p>
            <div className="field-pair">
              <label className="field">Governorate<select name="governorate" aria-label="Governorate" required value={address.governorate} onChange={update} autoComplete="address-level1"><option value="">Choose governorate</option>{governorates.map(value => <option key={value}>{value}</option>)}</select></label>
              <Field name="city" label="City / area" value={address.city} onChange={update} autoComplete="address-level2" maxLength={100} placeholder="City or neighbourhood" />
            </div>
            <label className="field">Delivery address<textarea name="street" required value={address.street} onChange={update} autoComplete="street-address" maxLength={300} rows={3} placeholder="Street, building, floor and apartment" /></label>
          </fieldset>
          <div className="checkout-payment"><span aria-hidden="true">✓</span><div><strong>Cash on delivery</strong><p>No payment is taken online. Pay the total shown when your order arrives.</p></div></div>
        </section>
        <aside className="checkout-summary" aria-labelledby="summary-heading">
          <h2 id="summary-heading">Your order <span>({count} {count === 1 ? 'item' : 'items'})</span></h2>
          {cart.items.map(item => <article className="checkout-item" key={`${item.productId}-${item.size}-${item.color}`}>
            <div className="checkout-item-photo">{item.image ? <img src={item.image} alt={item.name} /> : <span aria-hidden="true">Y</span>}</div>
            <div><h3>{item.name}</h3><p className="muted">{item.size} / {item.color}</p>
              {!item.available && <p className="error">This option is unavailable. Remove it to continue.</p>}
              <div className="quantity"><button type="button" disabled={busy || uncertain} aria-label={`Decrease ${item.name}`} onClick={() => quantity(item, item.quantity - 1)}>−</button><span aria-label="Item quantity">{item.quantity}</span><button type="button" disabled={busy || uncertain || item.quantity >= Math.min(10, item.stock ?? 10)} aria-label={`Increase ${item.name}`} onClick={() => quantity(item, item.quantity + 1)}>+</button><button type="button" className="text-button" disabled={busy || uncertain} onClick={() => quantity(item, 0)}>Remove</button></div>
            </div><strong>{money(item.subtotalPiastres)}</strong>
          </article>)}
          <div className="checkout-totals"><div className="total-row"><span>Subtotal</span><span>{money(uncertain ? intent.current.body.expectedSubtotalPiastres : cart.subtotalPiastres)}</span></div>
            <div className="total-row"><span>Delivery</span><span>{uncertain ? money(intent.current.body.expectedTotalPiastres - intent.current.body.expectedSubtotalPiastres) : quote ? quote.shippingPiastres === 0 ? 'Free' : money(quote.shippingPiastres) : 'Calculating…'}</span></div>
            <div className="total-row grand"><span>Total to pay on delivery</span><strong>{shownTotal !== undefined ? money(shownTotal) : '—'}</strong></div>
          </div>
          {quoteError && <><Feedback error={quoteError} /><button type="button" onClick={() => setRevision(value => value + 1)}>Refresh delivery total</button></>}
          {uncertain && <Feedback>We couldn’t confirm the result. Retry the same order to avoid a duplicate. Your original details and total will be used.</Feedback>}
          <button className="checkout-place" disabled={busy || (!uncertain && !quote?.canCheckout)}>{busy ? 'Placing your order…' : uncertain ? 'Retry the same order' : `Place order${shownTotal !== undefined ? ' · ' + money(shownTotal) : ''}`}</button>
          <p className="checkout-final-note">{uncertain ? 'Your order reference will appear here when confirmed.' : 'Check your details and total, then place your order. No account or password required.'}</p>
          {error && <Feedback error={error} />}
        </aside>
      </div>
    </form>
  </section>;
}
