export const sectionNames = { hero: 'Campaign', collection: 'Collection', lookbook: 'Lookbook', story: 'Brand story', services: 'Service strip' };
export const defaultSiteSettings = {
  theme: { background: '#f0f0ee', text: '#171717', accent: '#b70017', panel: '#dcdcd8', font: 'sans', spacing: 'regular' },
  header: { logo: '/assets/yome-logo.jpeg', logoWidth: 82, cropLogo: true },
  announcement: { visible: true, text: 'THE EVERYDAY COLLECTION', button: 'SHOP NOW' },
  sections: Object.keys(sectionNames).map(id => ({ id, visible: true })),
  hero: { image: '/assets/yome-campaign.png', alt: 'YOME studio collection campaign', caption: 'YOME / MADE FOR CREATIVE MINDS', note: 'CONCEPT EDITORIAL', fit: 'contain', height: 'regular' },
  collection: { title: 'THE COLLECTION', columns: 4, showTitle: false },
  lookbook: { image: '/assets/yome-editorial.png', alt: 'YOME streetwear editorial', eyebrow: 'THE YOME PERSPECTIVE', title: 'For the ones\nwho create.', text: 'For the sketchbook margins, the late-night ideas, and the things you haven’t made yet. Wear your creativity wherever it takes you.', button: 'Find your everyday', note: 'FIELD NOTES / CAIRO / CONCEPT EDITORIAL', tagline: 'YOUR CITY. YOUR PACE. YOUR STORY.', imageSide: 'left' },
  story: { eyebrow: 'A NOTE FROM THE STUDIO', title: 'Big ideas.\nYour everyday.', lead: 'YOME is bold Egyptian streetwear for creative minds. For people who make things, question things, and see things a little differently.', text: 'Our vision is simple: expressive clothes at accessible prices. Everyday pieces with room for your ideas, your energy, and your way of putting it all together.', button: 'Meet the collection' },
  services: { first: 'Delivered in Egypt', second: 'Pay when it arrives', third: 'Wear your own story' },
  footer: { eyebrow: 'THERE’S ROOM FOR YOU HERE.', title: 'Make yourself\nat home.', text: 'Your pieces. Your orders. All in one place.\nCreate your YOME account.', button: 'Join the community', tagline: 'MADE FOR CREATIVE MINDS.', note: 'Editorial imagery is AI-generated concept photography.' },
  // Empty by default: the storefront hides every contact link and policy the owner has not filled in.
  contact: { whatsapp: '', instagram: '', tiktok: '', facebook: '' },
  policies: { delivery: '', returns: '', sizeGuide: '' },
};

// Settings saved before a new group or field existed are completed from the
// defaults, so older stored designs keep working with a newer storefront.
export function normalizeSiteSettings(value) {
  const fill = (actual, template) => {
    if (Array.isArray(template) || !template || typeof template !== 'object') return actual === undefined ? structuredClone(template) : actual;
    const source = actual && typeof actual === 'object' && !Array.isArray(actual) ? actual : {};
    return Object.fromEntries(Object.keys(template).map(key => [key, fill(source[key], template[key])]));
  };
  return fill(value, defaultSiteSettings);
}

// wa.me needs the international number without "+": 01012345678 becomes 201012345678.
export function whatsappNumber(value) {
  const digits = String(value || '').replace(/\D/g, '').replace(/^00/, '');
  return /^01\d{9}$/.test(digits) ? '2' + digits : digits;
}

export function validImageUrl(value) {
  if (typeof value !== 'string' || value.length > 2048) return false;
  if (/^\/media\/[a-f0-9-]{36}$/.test(value) || /^\/assets\/[a-zA-Z0-9_-]+\.(png|jpe?g|webp)$/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password; } catch { return false; }
}

// A complete typed schema: no arbitrary CSS, script, HTML or unknown settings.
export function validateSiteSettings(value) {
  function walk(actual, template, path = '') {
    if (Array.isArray(template)) {
      return Array.isArray(actual) && actual.length === template.length &&
        new Set(actual.map(s => s?.id)).size === template.length &&
        actual.every(s => s && Object.keys(s).length === 2 && Object.keys(sectionNames).includes(s.id) && typeof s.visible === 'boolean') && actual.some(s => s.visible);
    }
    if (template && typeof template === 'object') return actual && typeof actual === 'object' && !Array.isArray(actual) && Object.keys(actual).length === Object.keys(template).length && Object.keys(template).every(key => Object.hasOwn(actual, key) && walk(actual[key], template[key], path ? `${path}.${key}` : key));
    if (typeof actual !== typeof template) return false;
    if (typeof template === 'boolean') return true;
    if (path === 'header.logoWidth') return Number.isInteger(actual) && actual >= 45 && actual <= 150;
    if (path === 'collection.columns') return [2, 3, 4].includes(actual);
    const enums = { 'theme.font': ['sans', 'serif', 'mono'], 'theme.spacing': ['compact', 'regular', 'airy'], 'hero.fit': ['contain', 'cover'], 'hero.height': ['short', 'regular', 'tall'], 'lookbook.imageSide': ['left', 'right'] };
    if (enums[path]) return enums[path].includes(actual);
    if (path.startsWith('theme.')) return /^#[a-f0-9]{6}$/i.test(actual);
    if (['header.logo', 'hero.image', 'lookbook.image'].includes(path)) return validImageUrl(actual);
    if (path === 'contact.whatsapp') return /^(\+?\d{8,15})?$/.test(actual);
    if (path.startsWith('contact.')) return /^[A-Za-z0-9._-]{0,50}$/.test(actual);
    if (path.startsWith('policies.')) return actual.length <= 2000;
    return typeof actual === 'string' && actual.length <= (['text', 'lead'].includes(path.split('.').at(-1)) ? 2000 : 300);
  }
  return Boolean(walk(value, defaultSiteSettings));
}
