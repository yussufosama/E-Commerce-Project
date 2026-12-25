import React, { useEffect, useState } from 'react';
import { api, money } from '../api.js';
import { Field, Feedback, Pagination, useResource } from './Shared.jsx';
import './shipping.css';

const endpoint = '/admin/shipping';

export function Shipping({ openOrders }) {
  const [revision, refresh] = useState(0), [page, setPage] = useState(1);
  const config = useResource(`${endpoint}/setup`, revision);
  const queue = useResource(`${endpoint}/orders?page=${page}&limit=8`, revision);
  const [connection, setConnection] = useState(null), [connecting, setConnecting] = useState(false), [error, setError] = useState('');
  const [apiKey, setApiKey] = useState(''), [saving, setSaving] = useState(false), [changingKey, setChangingKey] = useState(false);
  async function saveKey(event) {
    event.preventDefault(); setSaving(true); setError('');
    try {
      const setup = await api(`${endpoint}/configuration`, { method: 'PUT', body: { apiKey: apiKey.trim() } });
      setApiKey(''); setChangingKey(false); setConnection(setup); refresh(v => v + 1);
    } catch (err) { setError(err.message); }
    finally { setSaving(false); }
  }
  async function connect() {
    setConnecting(true); setError(''); setConnection(null);
    try { setConnection(await api(`${endpoint}/connection`, { method: 'POST', body: {} })); }
    catch (err) { setError(err.message); }
    finally { setConnecting(false); }
  }
  return <section className="shipping-page">
    <div className="admin-heading"><div><span className="micro">FULFILMENT / BOSTA</span><h2>READY TO GO.</h2></div>
      <button disabled={queue.loading} onClick={() => refresh(v => v + 1)}>Refresh orders</button></div>
    <article className="order-panel">
      <div className="shipping-title"><div><h3>BOSTA CONNECTION</h3><p>Send confirmed YOME orders to your Bosta dashboard and keep their tracking here.</p></div>
        <span className="badge">{connection ? 'Connected' : config.data?.keyConfigured ? 'Ready to check' : 'API key needed'}</span></div>
      {config.error && <Feedback error={config.error} />}
      {config.loading && <p role="status">Checking integration settings…</p>}
      {config.data && <>
        {!config.data.keyConfigured && <div className="shipping-setup"><h4>Connect your business account</h4>
          <ol><li>In Bosta, open Settings → API Integration and create a Read/Write API key.</li>
            <li>Paste the key in the private field below. YOME checks it with Bosta and saves it on this server.</li>
            <li>Choose your pickup location when you prepare a shipment.</li></ol></div>}
        {config.data.canSaveKey && (!config.data.keyConfigured || changingKey) && <form className="stack shipping-key" onSubmit={saveKey}>
          <label className="field"><span>Bosta Read/Write API key</span><input type="password" autoComplete="off" spellCheck={false} required minLength={12} maxLength={4096}
            value={apiKey} onChange={event => setApiKey(event.target.value)} placeholder="Paste your key here — keep it out of chat" disabled={saving} /></label>
          <p className="muted">Used only by the backend to connect to Bosta. The saved key is never displayed here.</p>
          <div className="button-row"><button className="primary" disabled={saving || !apiKey.trim()}>{saving ? 'VERIFYING CONNECTION…' : 'SAVE & CONNECT BOSTA ↗'}</button>
            {changingKey && <button type="button" disabled={saving} onClick={() => { setChangingKey(false); setApiKey(''); }}>Cancel</button>}</div>
        </form>}
        {!config.data.canSaveKey && <p>Configure <code>BOSTA_API_KEY</code> in your hosting server's secret settings to connect this account.</p>}
        <div className="button-row"><button className="primary" disabled={!config.data.keyConfigured || connecting} onClick={connect}>{connecting ? 'CHECKING BOSTA…' : 'CHECK CONNECTION ↗'}</button>
          <a href="https://business.bosta.co/" target="_blank" rel="noreferrer">Open Bosta dashboard ↗</a>
          <a href="https://docs.bosta.co/docs/how-to/get-your-api-key/" target="_blank" rel="noreferrer">API key instructions ↗</a></div>
        {config.data.keyConfigured && config.data.canSaveKey && !changingKey && <button className="text-button" onClick={() => setChangingKey(true)}>Replace saved API key</button>}
        {!config.data.customerRateConfigured && <p className="muted">Customer checkout is waiting for a delivery rate. Connecting Bosta does not set an unverified customer fee.</p>}
      </>}
      {error && <Feedback error={error} />}
      {connection && <Feedback>{connection.pickups.length} pickup locations · {connection.cities.length} delivery cities loaded from Bosta.</Feedback>}
      {connection?.morePickupLocations && <p>More pickup locations exist in Bosta. Manage locations in your Bosta dashboard if the required one is not listed here.</p>}
    </article>
    <div className="shipping-title"><div><span className="micro">CONFIRMED ORDERS & TRACKING</span><h3>YOUR DISPATCH QUEUE.</h3></div><button onClick={openOrders}>Manage store orders ↗</button></div>
    {queue.loading && <p role="status">Loading shipping orders…</p>}
    {queue.error && <Feedback error={queue.error} />}
    {queue.data?.orders.length === 0 && <article className="order-panel shipping-empty"><h3>Nothing to dispatch yet.</h3><p>Confirm an order in Orders to review its address and create its Bosta shipment here.</p></article>}
    {queue.data?.orders.map(order => <Shipment key={`${order._id}-${order.updatedAt}`} order={order} connection={connection} defaultPickupId={config.data?.defaultPickupId} onError={setError} refresh={() => refresh(v => v + 1)} />)}
    {queue.data && <Pagination page={page} pages={queue.data.pagination.pages} setPage={setPage} />}
    <p className="muted">Creating a shipment and requesting a courier pickup are separate actions. Arrange collection in your Bosta dashboard. Tracking updates never mark COD as paid automatically.</p>
  </section>;
}

function Shipment({ order, connection, defaultPickupId, refresh, onError }) {
  const [pickup, setPickup] = useState(''), [city, setCity] = useState(''), [district, setDistrict] = useState('');
  const [areas, setAreas] = useState([]), [loadingAreas, setLoadingAreas] = useState(false);
  const [size, setSize] = useState('SMALL'), [notes, setNotes] = useState(''), [tracking, setTracking] = useState('');
  const [review, setReview] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [estimate, setEstimate] = useState(null);
  const shipment = order.shipment;
  const canBook = order.status === 'confirmed' && (!shipment?.bookingState || shipment.bookingState === 'rejected');
  useEffect(() => {
    if (!connection) return;
    setPickup(current => connection.pickups.some(p => p.id === current) ? current
      : connection.pickups.find(p => p.id === defaultPickupId)?.id || connection.pickups.find(p => p.isDefault)?.id || '');
    setReview(false); setEstimate(null);
  }, [connection, defaultPickupId]);
  useEffect(() => {
    setAreas([]); setDistrict(''); setEstimate(null); setReview(false);
    setLoadingAreas(Boolean(city));
    if (!city) return;
    const controller = new AbortController(); setLoadingAreas(true);
    api(`${endpoint}/cities/${encodeURIComponent(city)}/districts`, { signal: controller.signal })
      .then(data => setAreas(data.districts)).catch(err => { if (err.name !== 'AbortError') setError(err.message); })
      .finally(() => { if (!controller.signal.aborted) setLoadingAreas(false); });
    return () => controller.abort();
  }, [city]);
  const selectedPickup = connection?.pickups.find(p => p.id === pickup), selectedCity = connection?.cities.find(c => c.id === city), selectedDistrict = areas.find(d => d.id === district);
  async function action(name, body, update = true) {
    setBusy(true); setError('');
    try { const result = await api(`${endpoint}/orders/${order._id}/${name}`, { method: 'POST', body }); if (update) refresh(); else setEstimate(result); }
    catch (err) { setError(err.message); if (name === 'book') { onError(err.message); refresh(); } }
    finally { setBusy(false); }
  }
  return <article className="order-panel">
    <div className="order-top"><h3>ORDER {order._id.slice(-8).toUpperCase()}</h3><span className="badge">{order.status}</span><strong>{money(order.totalPiastres)}</strong></div>
    <p>{order.address.name} · {order.address.phone}</p><p>{order.address.street}, {order.address.city}, {order.address.governorate}</p>
    <p className="micro">{order.items.reduce((sum, item) => sum + item.quantity, 0)} PIECES · CASH TO COLLECT {money(order.totalPiastres)}</p>
    {shipment && <div className="shipment-status">
      <strong>{shipment.bookingState === 'creating' ? 'Booking result pending' : shipment.bookingState === 'uncertain' ? 'Check Bosta before creating anything else' : shipment.stateName || shipment.bookingState}</strong>
      <p>Business reference: {shipment.businessReference}</p>
      {shipment.trackingNumber && <p>Tracking: <strong>{shipment.trackingNumber}</strong></p>}
      {shipment.carrierFeePiastres !== undefined && <p>Bosta shipment fees: {money(shipment.carrierFeePiastres)}</p>}
      {shipment.syncedAt && <p className="micro">LAST SYNC {new Date(shipment.syncedAt).toLocaleString()}</p>}
      {shipment.lastError && <Feedback error={shipment.lastError} />}
      {shipment.trackingNumber ? <button disabled={busy || !connection} onClick={() => action('sync', {})}>Sync Bosta status ↻</button>
        : ['creating', 'uncertain'].includes(shipment.bookingState) && <form className="stack" onSubmit={event => { event.preventDefault(); action('sync', { trackingNumber: tracking }); }}>
          <p>Find this business reference in Bosta. Link its existing tracking number to reconcile an interrupted result.</p>
          <Field label="Existing Bosta tracking number" name="trackingNumber" value={tracking} onChange={e => setTracking(e.target.value)} inputMode="numeric" pattern="[0-9]{1,30}" />
          <button disabled={busy || !connection}>Link existing shipment ↗</button></form>}
    </div>}
    {canBook && !connection && <p>Check the Bosta connection above to prepare this shipment.</p>}
    {canBook && connection && <form className="stack shipping-booking" onSubmit={event => { event.preventDefault(); setReview(true); setError(''); }}>
      <fieldset disabled={busy || review}>
        <label className="field"><span>Pickup location</span><select required value={pickup} onChange={e => { setPickup(e.target.value); setEstimate(null); }}><option value="">Choose your Bosta location</option>
          {connection.pickups.map(p => <option key={p.id} value={p.id}>{p.name} — {p.address}</option>)}</select></label>
        <div className="field-pair"><label className="field"><span>Bosta delivery city</span><select required value={city} onChange={e => setCity(e.target.value)}><option value="">Choose a city</option>
          {connection.cities.map(c => <option key={c.id} value={c.id}>{c.name} {c.nameAr ? `/ ${c.nameAr}` : ''}</option>)}</select></label>
          <label className="field"><span>Delivery district</span><select required value={district} onChange={e => setDistrict(e.target.value)} disabled={!city || loadingAreas}><option value="">{loadingAreas ? 'Loading districts…' : 'Choose a district'}</option>
            {areas.map(d => <option key={d.id} value={d.id}>{d.name} {d.nameAr ? `/ ${d.nameAr}` : ''}</option>)}</select></label></div>
        <label className="field"><span>Parcel size</span><select value={size} onChange={e => setSize(e.target.value)}>{['SMALL', 'MEDIUM', 'LARGE'].map(value => <option key={value}>{value}</option>)}</select></label>
        <label className="field"><span>Courier notes (optional)</span><textarea maxLength={500} value={notes} onChange={e => setNotes(e.target.value)} /></label>
      </fieldset>
      {!review && <div className="button-row"><button type="button" disabled={busy || !pickup || !city} onClick={() => action('estimate', { cityId: city, pickupLocationId: pickup }, false)}>Get Bosta rate estimate</button>
        <button className="primary" disabled={busy || !pickup || !city || !district}>REVIEW SHIPMENT ↗</button></div>}
      {estimate && <div className="shipment-estimate"><h4>BOSTA RATE ESTIMATE</h4>{estimate.fees.map(row => <div className="admin-summary-row" key={row.label}><span>{row.label.replace(/([a-z])([A-Z])/g, '$1 $2')}</span><strong>{row.value.toLocaleString('en-EG')}</strong></div>)}
        <p className="muted">Provider figures shown as returned by Bosta. Customer shipping remains {money(order.shippingPiastres)}. This estimate does not change the order total.</p></div>}
      {review && <div className="shipment-review"><h4>REVIEW BEFORE SENDING</h4>
        <p><strong>{order.address.name}</strong> · {order.address.phone}<br />{order.address.street}<br />{selectedCity?.name} / {selectedDistrict?.name}</p>
        <p>Collect <strong>{money(order.totalPiastres)}</strong> · {size.toLowerCase()} parcel<br />Pickup: {selectedPickup?.name}</p>
        <p>This sends the customer's name, phone, address and COD amount to Bosta and creates a live shipment in your account. Your Bosta service charges apply.</p>
        <div className="button-row"><button type="button" disabled={busy} onClick={() => setReview(false)}>Edit details</button>
          <button type="button" className="primary" disabled={busy} onClick={() => action('book', { cityId: city, districtId: district, pickupLocationId: pickup, size, notes, expectedTotalPiastres: order.totalPiastres, confirm: true })}>{busy ? 'SENDING TO BOSTA…' : 'CREATE BOSTA SHIPMENT ↗'}</button></div>
      </div>}
    </form>}
    {error && <Feedback error={error} />}
  </article>;
}
