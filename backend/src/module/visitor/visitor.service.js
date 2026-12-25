import mongoose from 'mongoose';
import { createHash } from 'node:crypto';
import { VisitorSession, PageView } from '../../database/model/visitor.model.js';
import { fail, objectBody } from '../../utils/http-error.js';

const hash = value => createHash('sha256').update(value).digest('hex');
const id = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const publicPages = new Set(['/', '/collection', '/lookbook', '/about', '/community', '/checkout', '/wishlist']);
export const validPage = page => typeof page === 'string' && (publicPages.has(page) || /^\/products\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(page) && page.length <= 170);

function input(body) {
  if (!objectBody(body, ['kind', 'visitorId', 'sessionId', 'eventId', 'page', 'source', 'device'])
    || !['pageview', 'heartbeat'].includes(body.kind) || !id(body.visitorId) || !id(body.sessionId)) fail(400, 'Invalid visitor event.');
  if (body.kind === 'pageview' && (!id(body.eventId) || !validPage(body.page)
    || !['desktop', 'mobile', 'tablet'].includes(body.device)
    || typeof body.source !== 'string' || body.source.length > 253
    || !/^(?=.*[a-z])[a-z0-9]+(?:[.-][a-z0-9]+)*$/.test(body.source))) fail(400, 'Provide a public page, source domain and device.');
  return body;
}

// No IP addresses, raw user agents, customer IDs, form fields or URL queries.
export async function recordVisit(body, now = new Date()) {
  const event = input(body), day = now.toISOString().slice(0, 10);
  const sessionHash = hash(day + ':' + event.sessionId), visitorHash = hash(day + ':' + event.visitorId);
  if (event.kind === 'heartbeat') {
    await VisitorSession.updateOne({ _id: sessionHash, visitorHash }, { $max: { lastSeenAt: now } });
    return;
  }
  const eventHash = hash(event.eventId), expiresAt = new Date(now.getTime() + 181 * 86400000);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await mongoose.connection.transaction(async session => {
        if (await PageView.exists({ _id: eventHash }).session(session)) return;
        await PageView.create([{ _id: eventHash, sessionHash, visitorHash, day, page: event.page, occurredAt: now, expiresAt }], { session });
        await VisitorSession.updateOne({ _id: sessionHash, visitorHash }, {
          $max: { lastSeenAt: now },
          $setOnInsert: { day, startedAt: now, visitorHash, landingPage: event.page, source: event.source, device: event.device, expiresAt },
        }, { upsert: true, session });
      });
      return;
    } catch (error) {
      if (error.code !== 11000) throw error;
      if (await PageView.exists({ _id: eventHash })) return;
      if (attempt === 2) fail(409, 'Visitor session changed.');
    }
  }
}

const visitMetrics = [
  { $group: { _id: '$visitorHash', visits: { $sum: 1 } } },
  { $group: { _id: null, visitors: { $sum: 1 }, visits: { $sum: '$visits' } } },
];
const totals = rows => ({ visitors: rows?.[0]?.visitors || 0, visits: rows?.[0]?.visits || 0 });

export async function visitorStats(days, now = new Date()) {
  const dayMs = 86400000, today = new Date(now.toISOString().slice(0, 10) + 'T00:00:00.000Z');
  const end = new Date(today.getTime() + dayMs), start = new Date(end.getTime() - days * dayMs);
  const previousStart = new Date(start.getTime() - days * dayMs);
  const [[visits], [views], active] = await Promise.all([
    VisitorSession.aggregate([
      { $match: { startedAt: { $gte: previousStart, $lt: end } } },
      { $facet: {
        current: [{ $match: { startedAt: { $gte: start } } }, ...visitMetrics],
        previous: [{ $match: { startedAt: { $lt: start } } }, ...visitMetrics],
        today: [{ $match: { startedAt: { $gte: today } } }, ...visitMetrics],
        daily: [{ $match: { startedAt: { $gte: start } } },
          { $group: { _id: { day: '$day', visitor: '$visitorHash' }, visits: { $sum: 1 } } },
          { $group: { _id: '$_id.day', visitors: { $sum: 1 }, visits: { $sum: '$visits' } } }, { $sort: { _id: 1 } }],
        sources: [{ $match: { startedAt: { $gte: start } } }, { $group: { _id: '$source', visits: { $sum: 1 } } }, { $sort: { visits: -1, _id: 1 } }, { $limit: 10 }],
        devices: [{ $match: { startedAt: { $gte: start } } }, { $group: { _id: '$device', visits: { $sum: 1 } } }, { $sort: { visits: -1, _id: 1 } }],
      } },
    ]),
    PageView.aggregate([
      { $match: { occurredAt: { $gte: previousStart, $lt: end } } },
      { $facet: {
        current: [{ $match: { occurredAt: { $gte: start } } }, { $count: 'views' }],
        previous: [{ $match: { occurredAt: { $lt: start } } }, { $count: 'views' }],
        today: [{ $match: { occurredAt: { $gte: today } } }, { $count: 'views' }],
        daily: [{ $match: { occurredAt: { $gte: start } } }, { $group: { _id: '$day', views: { $sum: 1 } } }],
        pages: [{ $match: { occurredAt: { $gte: start } } }, { $group: { _id: '$page', views: { $sum: 1 } } }, { $sort: { views: -1, _id: 1 } }, { $limit: 10 }],
      } },
    ]),
    VisitorSession.aggregate([{ $match: { lastSeenAt: { $gte: new Date(now.getTime() - 5 * 60000), $lte: now } } }, { $group: { _id: '$visitorHash' } }, { $count: 'visitors' }]),
  ]);
  const visitDays = new Map(visits.daily.map(row => [row._id, row]));
  const viewDays = new Map(views.daily.map(row => [row._id, row.views]));
  const summary = name => ({ ...totals(visits[name]), pageViews: views[name][0]?.views || 0 });
  return { days, timezone: 'UTC', start: start.toISOString(), end: end.toISOString(), updatedAt: now.toISOString(), activeNow: active[0]?.visitors || 0,
    current: summary('current'), previous: summary('previous'), today: summary('today'),
    daily: Array.from({ length: days }, (_, i) => {
      const date = new Date(start.getTime() + i * dayMs).toISOString().slice(0, 10), row = visitDays.get(date);
      return { date, visitors: row?.visitors || 0, visits: row?.visits || 0, pageViews: viewDays.get(date) || 0 };
    }),
    pages: views.pages.map(row => ({ page: row._id, views: row.views })),
    sources: visits.sources.map(row => ({ source: row._id, visits: row.visits })),
    devices: visits.devices.map(row => ({ device: row._id, visits: row.visits })),
  };
}
