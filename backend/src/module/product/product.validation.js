import { categories } from '../../database/model/product.model.js';

function parsePositiveInteger(value, fallback, max) {
  if (value === undefined) return fallback;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed <= max ? parsed : null;
}

export function parseProductQuery(query) {
  const page = parsePositiveInteger(query.page, 1, 10000);
  const limit = parsePositiveInteger(query.limit, 12, 48);
  const { category } = query;

  if (page === null || limit === null || (category !== undefined && !categories.includes(category))) {
    return null;
  }

  const q = query.q === undefined ? '' : query.q;
  const sort = query.sort === undefined ? 'newest' : query.sort;
  const stock = query.stock === undefined ? '' : query.stock;
  const parsePrice = value => value === undefined ? undefined : typeof value === 'string' && /^(0|[1-9]\d*)$/.test(value) && Number.isSafeInteger(Number(value)) && Number(value) <= 1000000000 ? Number(value) : null;
  const min = parsePrice(query.min), max = parsePrice(query.max);
  if (typeof q !== 'string' || q.length > 80 || !['newest', 'oldest', 'price-asc', 'price-desc', 'name-asc', 'name-desc'].includes(sort) || !['', 'in', 'out'].includes(stock) || min === null || max === null || (min !== undefined && max !== undefined && min > max)) return null;
  // Only validated scalar values can reach the database query.
  return { page, limit, category, q: q.trim(), sort, stock, min, max };
}

export function isValidProductSlug(slug) {
  return typeof slug === 'string' && slug.length <= 160 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug);
}
