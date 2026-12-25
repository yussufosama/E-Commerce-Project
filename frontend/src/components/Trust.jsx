import React, { useEffect } from 'react';
import { money } from '../api.js';
import { whatsappNumber } from '../../../shared/site-settings.js';
import { useSiteSettings, useShippingFee } from '../site-context.js';
import { Icon } from './Icons.jsx';
import { Modal, ProductImage, useResource } from './Shared.jsx';
import './trust.css';

// Contact links, store policies, the size guide and price savings.
// Everything here stays hidden until the owner fills it in from the website editor.

export function contactLinks(contact, message = '') {
  const number = whatsappNumber(contact.whatsapp);
  return [
    number && { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/${number}${message ? '?text=' + encodeURIComponent(message) : ''}` },
    contact.instagram && { id: 'instagram', label: 'Instagram', href: `https://www.instagram.com/${contact.instagram}/` },
    contact.tiktok && { id: 'tiktok', label: 'TikTok', href: `https://www.tiktok.com/@${contact.tiktok}` },
    contact.facebook && { id: 'facebook', label: 'Facebook', href: `https://www.facebook.com/${contact.facebook}` },
  ].filter(Boolean);
}

export function ContactLinks({ message }) {
  const { contact } = useSiteSettings();
  return contactLinks(contact, message).map(link => <a key={link.id} href={link.href} target="_blank" rel="noopener noreferrer">{link.label} <span aria-hidden="true">↗</span></a>);
}

// Plain text from the editor. Consecutive lines containing "|" become a table whose first row is the heading.
export function PolicyText({ text }) {
  const blocks = [];
  for (const line of text.split('\n').map(value => value.trim()).filter(Boolean)) {
    const row = line.includes('|') ? line.split('|').map(cell => cell.trim()) : null;
    const last = blocks.at(-1);
    if (row && last?.rows) last.rows.push(row);
    else blocks.push(row ? { rows: [row] } : { line });
  }
  return <div className="policy-text">{blocks.map((block, index) => block.rows
    ? <div className="policy-table-wrap" key={index}><table dir="auto">
      <thead><tr>{block.rows[0].map((cell, i) => <th key={i} scope="col">{cell}</th>)}</tr></thead>
      <tbody>{block.rows.slice(1).map((row, r) => <tr key={r}>{row.map((cell, i) => i === 0 ? <th key={i} scope="row">{cell}</th> : <td key={i}>{cell}</td>)}</tr>)}</tbody>
    </table></div>
    : <p key={index} dir="auto">{block.line}</p>)}</div>;
}

export function SizeGuideModal({ close }) {
  const { policies } = useSiteSettings();
  return <Modal title="SIZE GUIDE" close={close}><h2>Size guide</h2><PolicyText text={policies.sizeGuide} /></Modal>;
}

export function DeliveryNote() {
  const fee = useShippingFee();
  if (fee === null) return null;
  return <p className="delivery-note"><Icon name="box" size={18} /><span>Delivery across Egypt: <strong>{fee === 0 ? 'Free' : money(fee)}</strong> · Cash on delivery</span></p>;
}

export function AskOnWhatsApp({ product }) {
  const { contact } = useSiteSettings();
  const link = contactLinks(contact, `Hi YOME, I have a question about ${product.name}.`).find(item => item.id === 'whatsapp');
  if (!link) return null;
  return <p className="ask-whatsapp">Not sure about your size? <a href={link.href} target="_blank" rel="noopener noreferrer">Ask us on WhatsApp <span aria-hidden="true">↗</span></a></p>;
}

export const saving = product => product.compareAtPiastres > product.pricePiastres ? product.compareAtPiastres - product.pricePiastres : 0;
export function PriceTag({ product }) {
  if (!saving(product)) return money(product.pricePiastres);
  return <><s className="price-was"><span className="sr-only">Original price </span>{money(product.compareAtPiastres)}</s> <span className="price-now"><span className="sr-only">Now </span>{money(product.pricePiastres)}</span></>;
}
export function SavingBadge({ product, className = 'saving-badge' }) {
  const off = saving(product);
  return off ? <span className={className}>SAVE {money(off)}</span> : null;
}

// Other pieces that are in stock, with offers such as bundles first.
export function MoreProducts({ current, open }) {
  const { data } = useResource('/products?page=1&limit=12&sort=newest');
  const others = (data?.products || [])
    .filter(product => product._id !== current._id && product.variants.some(variant => variant.stock > 0))
    .sort((a, b) => saving(b) - saving(a)).slice(0, 4);
  if (!others.length) return null;
  return <section className="more-products" aria-labelledby="more-products-title">
    <h2 id="more-products-title">Complete the look</h2>
    <div className="more-grid">{others.map(product => <button key={product._id} className="more-card" onClick={() => open(product)} aria-label={'View ' + product.name}>
      <span className="more-photo"><ProductImage product={product} /><SavingBadge product={product} className="spec spec-saving" /></span>
      <span className="more-name">{product.name}</span>
      <span className="more-price"><PriceTag product={product} /></span>
    </button>)}</div>
  </section>;
}

export function HelpPage({ goShop, goOrders }) {
  const { contact, policies } = useSiteSettings();
  const fee = useShippingFee();
  const links = contactLinks(contact);
  useEffect(() => {
    const previous = document.title;
    document.title = 'Delivery, returns & help | YOME';
    window.scrollTo({ top: 0 });
    document.getElementById('help-title')?.focus({ preventScroll: true });
    return () => { document.title = previous; };
  }, []);
  return <section className="help-page section-pad page-section" aria-labelledby="help-title">
    <span className="micro">YOME / HERE TO HELP</span>
    <h1 id="help-title" tabIndex={-1}>DELIVERY, RETURNS &amp; HELP.</h1>
    <div className="help-grid">
      <article>
        <h2>Delivery &amp; payment</h2>
        <ul className="help-facts">
          {fee !== null && <li>Delivery across Egypt: <strong>{fee === 0 ? 'Free' : money(fee)}</strong> per order.</li>}
          <li>Cash on delivery. You pay when your order arrives; nothing is paid online.</li>
          <li>No account needed. You see the full total before you place the order.</li>
        </ul>
        {policies.delivery && <PolicyText text={policies.delivery} />}
      </article>
      {policies.returns && <article><h2>Returns &amp; exchanges</h2><PolicyText text={policies.returns} /></article>}
      {policies.sizeGuide && <article><h2>Size guide</h2><PolicyText text={policies.sizeGuide} /></article>}
      <article>
        <h2>Your order</h2>
        <p>You can cancel an order yourself while it is still pending.</p>
        <button className="text-button" onClick={goOrders}>View my orders →</button>
      </article>
      {links.length > 0 && <article><h2>Contact us</h2><p>Questions about sizing, delivery or an order? Message us.</p><div className="help-contact"><ContactLinks /></div></article>}
    </div>
    <button className="primary" onClick={goShop}>Back to the collection <Icon name="arrow" /></button>
  </section>;
}
