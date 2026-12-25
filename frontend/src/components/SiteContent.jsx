import React from 'react';
import { defaultSiteSettings } from '../../../shared/site-settings.js';
import { SiteContext, ShippingContext, useSiteSettings } from '../site-context.js';
import { Icon, Star } from './Icons.jsx';
import { Catalog } from './Catalog.jsx';
import { VisitorPrivacy } from './VisitorPrivacy.jsx';
import { ContactLinks } from './Trust.jsx';

export { useSiteSettings };
export function SiteTheme({ settings, children, admin = false, shippingPiastres = null }) {
  const theme = (admin ? defaultSiteSettings : settings).theme;
  const rgb = theme.background.slice(1).match(/../g).map(v => parseInt(v, 16));
  const dark = (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 < 125;
  const font = { sans: 'Arial, Helvetica, sans-serif', serif: 'Georgia, serif', mono: '"Courier New", monospace' }[theme.font];
  return <SiteContext.Provider value={settings}><ShippingContext.Provider value={shippingPiastres}><div className="storefront" data-spacing={theme.spacing} style={{ '--paper': theme.background, '--ink': theme.text, '--cream': theme.text, '--accent': theme.accent, '--editor-panel': theme.panel, '--muted': `${theme.text}a6`, '--logo-blend': dark ? 'normal' : 'multiply', '--line': `${theme.text}22`, '--display': font, color: theme.text, background: theme.background, fontFamily: font }}>{children}</div></ShippingContext.Provider></SiteContext.Provider>;
}
export function Wordmark() {
  const { header } = useSiteSettings();
  return <span className="wordmark brand-logo" style={{ width: header.logoWidth, height: header.logoWidth * (header.cropLogo ? .55 : .7) }}><img src={header.logo} alt="YOME logo" width="500" height="500" style={{ width: header.cropLogo ? header.logoWidth * 1.37 : '100%', height: header.cropLogo ? header.logoWidth * 1.37 : '100%', objectFit: 'contain' }} /></span>;
}
export function Announcement({ preview = false }) {
  const { announcement } = useSiteSettings();
  if (!announcement.visible && !preview) return null;
  return <div className={`announcement ${preview ? 'preview-announcement' : ''}`}><span>{preview ? 'DESIGN PREVIEW — SAMPLE COLLECTION' : announcement.text}</span><a href="#collection">{announcement.button} <Icon name="arrow" size={14} /></a>{preview && <span className="announcement-note">ORDERING DISABLED</span>}</div>;
}
function Campaign() {
  const { hero } = useSiteSettings();
  const heights = { short: 'clamp(220px, 30vw, 420px)', regular: 'clamp(270px, 42vw, 600px)', tall: 'clamp(360px, 60vw, 800px)' };
  return <section className="campaign" aria-label="YOME studio collection campaign"><img src={hero.image} alt={hero.alt} fetchPriority="high" style={{ objectFit: hero.fit, height: heights[hero.height] }} /><div className="campaign-caption"><span>{hero.caption}</span><span>{hero.note}</span></div></section>;
}
function Lookbook() {
  const { lookbook } = useSiteSettings();
  return <section id="lookbook" className={`lookbook section-pad image-${lookbook.imageSide}`}><div className="lookbook-image"><img src={lookbook.image} alt={lookbook.alt} loading="lazy" /><span className="micro lookbook-image-note">{lookbook.note}</span></div><div className="lookbook-copy"><span className="micro">{lookbook.eyebrow}</span><Star /><h2 className="site-lines">{lookbook.title}</h2><p className="site-lines">{lookbook.text}</p><a className="text-link" href="#collection">{lookbook.button} <Icon name="arrow" /></a><span className="micro lookbook-bottom">{lookbook.tagline}</span></div></section>;
}
function Story() {
  const { story } = useSiteSettings();
  return <section id="about" className="story section-pad"><div><span className="micro">{story.eyebrow}</span><h2 className="site-lines">{story.title}</h2></div><div className="story-copy"><p className="story-lead site-lines">{story.lead}</p><p className="site-lines">{story.text}</p><a href="#collection" className="text-link">{story.button} <Icon name="diagonal" size={18} /></a></div></section>;
}
function Services() {
  const { services } = useSiteSettings();
  return <div className="service-strip section-pad"><span><Icon name="box" /> {services.first}</span><span><Icon name="check" /> {services.second}</span><span><Star /> {services.third}</span></div>;
}
export function Homepage({ onProduct, category, setCategory, selectSection }) {
  const settings = useSiteSettings();
  const sections = { hero: <Campaign />, collection: <Catalog onProduct={onProduct} category={category} setCategory={setCategory} />, lookbook: <Lookbook />, story: <Story />, services: <Services /> };
  return settings.sections.filter(s => s.visible).map(s => <div key={s.id} className={selectSection ? 'editor-preview-section' : undefined} data-section={s.id} {...(selectSection ? { role: 'button', tabIndex: 0, 'aria-label': `Edit ${s.id} section`, onClickCapture: event => { event.preventDefault(); event.stopPropagation(); selectSection(s.id); }, onKeyDown: event => { if (event.key === 'Enter') selectSection(s.id); } } : {})}>{sections[s.id]}</div>);
}
export function Footer({ openAccount }) {
  const { footer } = useSiteSettings();
  return <footer id="community" className="section-pad"><div className="footer-top"><div><span className="micro">{footer.eyebrow}</span><h2 className="site-lines">{footer.title}</h2></div><div className="footer-join"><p className="site-lines">{footer.text}</p><button className="join-button" onClick={openAccount}>{footer.button} <Icon name="diagonal" /></button></div></div><nav className="footer-help" aria-label="Help and contact"><a href="#help">Delivery, returns &amp; help</a><a href="#orders">My orders</a><ContactLinks /></nav><div className="footer-bottom"><a href="#" aria-label="YOME home"><Wordmark /></a><span className="micro">EGYPT / {footer.tagline}</span><a href="#main" className="text-link" onClick={event => { event.preventDefault(); document.getElementById('main')?.focus({ preventScroll: true }); window.scrollTo({ top: 0 }); }}>Back to top ↑</a></div><div className="footer-fine"><span>© {new Date().getFullYear()} YOME Studio.</span><span>{footer.note}</span><span>Built by Youssef Osama</span></div><VisitorPrivacy /></footer>;
}
