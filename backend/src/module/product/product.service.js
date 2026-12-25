import { Product } from '../../database/model/product.model.js';

// Services work with data, without depending on Express requests or responses.
export function createProductService(productModel = Product) {
  async function listProducts({ page, limit, category, q = '', sort = 'newest', stock = '', min, max }) {
    const filter = { active: true, ...(category ? { category } : {}) };
    if (q) {
      // Search text is literal; customer input cannot become a regex operator.
      const text = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$or = [{ name: text }, { description: text }];
    }
    if (stock === 'in') filter.variants = { $elemMatch: { stock: { $gt: 0 } } };
    if (stock === 'out') filter.variants = { $not: { $elemMatch: { stock: { $gt: 0 } } } };
    if (min !== undefined || max !== undefined) filter.pricePiastres = { ...(min !== undefined ? { $gte: min } : {}), ...(max !== undefined ? { $lte: max } : {}) };
    const order = { newest: { createdAt: -1, _id: -1 }, oldest: { createdAt: 1, _id: 1 }, 'price-asc': { pricePiastres: 1, _id: 1 }, 'price-desc': { pricePiastres: -1, _id: -1 }, 'name-asc': { name: 1, _id: 1 }, 'name-desc': { name: -1, _id: -1 } }[sort];
    const [products, total] = await Promise.all([
      productModel.find(filter)
        .sort(order)
        .skip((page - 1) * limit)
        .limit(limit)
        .select('-__v')
        .lean(),
      productModel.countDocuments(filter),
    ]);

    return { products, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  async function getProductBySlug(slug) {
    return productModel.findOne({ slug, active: true }).select('-__v').lean();
  }

  return { listProducts, getProductBySlug };
}
