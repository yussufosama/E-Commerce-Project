import { Router, json } from 'express';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import { Site, Media } from '../../database/model/site.model.js';
import { requireAuth, requireRole, protectBrowserWrites } from '../../middleware/auth.middleware.js';
import { fail, objectBody } from '../../utils/http-error.js';
import { defaultSiteSettings, validateSiteSettings, normalizeSiteSettings } from '../../../../shared/site-settings.js';
import { shippingFee } from '../order/order.service.js';

// Designs saved before a settings group existed are completed from the defaults on every read.
const complete = site => site && { ...site, draft: normalizeSiteSettings(site.draft), published: normalizeSiteSettings(site.published) };
async function currentSite() {
  return complete(await Site.findOneAndUpdate({ _id: 'storefront' }, { $setOnInsert: { draft: defaultSiteSettings, published: defaultSiteSettings, revision: 0 } }, { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true }).select('-__v').lean());
}
export function publicSiteRoutes() {
  const router = Router();
  router.get('/', async (_req, res) => {
    const site = await currentSite();
    // The delivery fee is public at checkout already; product pages show it earlier. Null while unconfigured.
    let shippingPiastres = null;
    try { shippingPiastres = shippingFee(); } catch { /* Checkout reports the missing configuration. */ }
    res.set('Cache-Control', 'no-store').json({ settings: site.published, publishedAt: site.publishedAt, shippingPiastres });
  });
  return router;
}
export function adminSiteRoutes() {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  router.get('/', async (_req, res) => res.json(await currentSite()));
  router.put('/draft', async (req, res) => {
    if (!objectBody(req.body, ['settings', 'revision']) || !validateSiteSettings(req.body.settings) || !Number.isSafeInteger(req.body.revision) || req.body.revision < 0) fail(400, 'Check your website settings and revision.');
    await currentSite();
    const site = await Site.findOneAndUpdate({ _id: 'storefront', revision: req.body.revision }, { $set: { draft: req.body.settings }, $inc: { revision: 1 } }, { returnDocument: 'after' }).select('-__v').lean();
    if (!site) fail(409, 'Someone saved newer changes. Reload the editor before saving.');
    res.json(complete(site));
  });
  router.post('/publish', async (req, res) => {
    if (!objectBody(req.body, ['revision']) || !Number.isSafeInteger(req.body.revision)) fail(400, 'Provide the saved draft revision.');
    const existing = await currentSite();
    if (existing.revision !== req.body.revision) fail(409, 'Someone saved newer changes. Reload the editor before publishing.');
    const site = await Site.findOneAndUpdate({ _id: 'storefront', revision: req.body.revision }, { $set: { published: existing.draft, publishedAt: new Date() }, $inc: { revision: 1 } }, { returnDocument: 'after' }).select('-__v').lean();
    if (!site) fail(409, 'Someone saved newer changes. Reload the editor before publishing.');
    res.json(complete(site));
  });
  return router;
}

export function mediaUploadRoutes() {
  const router = Router();
  // Authenticate before parsing a larger body. Other API requests keep 20 KB.
  router.post('/', requireAuth, requireRole('admin'), protectBrowserWrites, json({ limit: '7mb' }), async (req, res) => {
    if (!objectBody(req.body, ['data', 'name']) || typeof req.body.data !== 'string' || typeof req.body.name !== 'string' || req.body.name.length > 120) fail(400, 'Choose a JPG, PNG or WebP image.');
    const match = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(req.body.data);
    if (!match) fail(400, 'Choose a JPG, PNG or WebP image.');
    const input = Buffer.from(match[2], 'base64');
    if (!input.length || input.length > 5 * 1024 * 1024) fail(413, 'Choose an image smaller than 5 MB.');
    let data;
    try {
      const image = sharp(input, { limitInputPixels: 40000000 });
      const metadata = await image.metadata();
      if (!['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages || 1) > 1) fail(400, 'Choose a still JPG, PNG or WebP image.');
      data = await image.rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
    } catch { fail(400, 'This image could not be read. Choose a valid JPG, PNG or WebP under 40 megapixels.'); }
    const media = await Media.create({ _id: randomUUID(), contentType: 'image/webp', data, name: req.body.name, uploadedBy: req.user.id });
    res.status(201).json({ url: `/media/${media._id}`, name: media.name });
  });
  return router;
}
export function publicMediaRoutes() {
  const router = Router();
  router.get('/:id', async (req, res) => {
    if (!/^[a-f0-9-]{36}$/.test(req.params.id)) return res.sendStatus(404);
    const media = await Media.findById(req.params.id).select('+data');
    if (!media) return res.sendStatus(404);
    res.set({ 'Content-Type': media.contentType, 'Cache-Control': 'public, max-age=31536000, immutable' }).send(media.data);
  });
  return router;
}
