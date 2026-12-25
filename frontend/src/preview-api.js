// Sample catalog and browser-local bag for the design preview only.
// This module never sends customer data, creates orders, or authenticates users.
export const previewProducts = [
  {
    _id: "concept-tee",
    name: "The Everyday Tee",
    category: "t-shirts",
    pricePiastres: 65000,
    color: "Washed black",
    conceptArt: "tee",
    description:
      "Illustrative sample piece: a boxy silhouette in washed black. Product, price, stock, and imagery are examples for this design preview.",
  },
  {
    _id: "concept-hoodie",
    name: "The Slow Days Hoodie",
    category: "hoodies",
    pricePiastres: 125000,
    color: "Mushroom",
    conceptArt: "hoodie",
    description:
      "Illustrative sample piece: a relaxed hoodie in a quiet neutral. Product, price, stock, and imagery are examples for this design preview.",
  },
  {
    _id: "concept-pants",
    name: "The Wide Leg Denim",
    category: "pants",
    pricePiastres: 110000,
    color: "Faded indigo",
    conceptArt: "pants",
    description:
      "Illustrative sample piece: wide leg denim for everyday styling. Product, price, stock, and imagery are examples for this design preview.",
  },
  {
    _id: "concept-cap",
    name: "The Studio Cap",
    category: "accessories",
    pricePiastres: 35000,
    color: "Washed black",
    conceptArt: "cap",
    description:
      "Illustrative sample piece: a simple washed cotton cap. Product, price, stock, and imagery are examples for this design preview.",
  },
].map((product) => ({
  ...product,
  images: [],
  variants: (product.category === "accessories"
    ? ["One size"]
    : ["S", "M", "L", "XL"]
  ).map((size) => ({ size, color: product.color, stock: 10 })),
}));

const storageKey = "yome-design-preview-bag-v1";
function savedItems() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || "[]");
    if (!Array.isArray(saved)) return [];
    return saved
      .filter((item) => {
        const product = previewProducts.find(
          (product) => product._id === item?.productId,
        );
        return (
          product &&
          Number.isInteger(item.quantity) &&
          item.quantity > 0 &&
          item.quantity <= 10 &&
          product.variants.some(
            (variant) =>
              variant.size === item.size && variant.color === item.color,
          )
        );
      })
      .map(({ productId, size, color, quantity }) => ({
        productId,
        size,
        color,
        quantity,
      }));
  } catch {
    return [];
  }
}
function cartFrom(items) {
  const enriched = items.map((item) => {
    const product = previewProducts.find(
      (product) => product._id === item.productId,
    );
    return {
      ...item,
      name: product.name,
      pricePiastres: product.pricePiastres,
      subtotalPiastres: product.pricePiastres * item.quantity,
      available: true,
      conceptArt: product.conceptArt,
    };
  });
  return {
    items: enriched,
    subtotalPiastres: enriched.reduce(
      (sum, item) => sum + item.subtotalPiastres,
      0,
    ),
  };
}
export async function previewApi(path, { method = "GET", body, signal } = {}) {
  if (signal?.aborted) throw new DOMException("Request aborted", "AbortError");
  const url = new URL(path, "https://preview.invalid");
  if (method === "GET" && url.pathname === "/users/me")
    return { user: { name: "Preview guest", role: "customer" } };
  if (method === "GET" && url.pathname.startsWith("/products/")) {
    const slug = decodeURIComponent(url.pathname.slice(10));
    const product = previewProducts.find(product => (product.slug || product._id) === slug);
    if (!product) throw new Error("Product not found.");
    return { product };
  }
  if (method === "GET" && url.pathname === "/products") {
    const p = url.searchParams,
      q = (p.get("q") || "").toLowerCase();
    const products = previewProducts.filter(
      (product) =>
        (!p.get("category") || product.category === p.get("category")) &&
        (!q ||
          (product.name + " " + product.description)
            .toLowerCase()
            .includes(q)) &&
        (!p.get("min") || product.pricePiastres >= Number(p.get("min"))) &&
        (!p.get("max") || product.pricePiastres <= Number(p.get("max"))) &&
        p.get("stock") !== "out",
    );
    const sorts = {
      "price-asc": (a, b) => a.pricePiastres - b.pricePiastres,
      "price-desc": (a, b) => b.pricePiastres - a.pricePiastres,
      "name-asc": (a, b) => a.name.localeCompare(b.name),
      "name-desc": (a, b) => b.name.localeCompare(a.name),
    };
    if (sorts[p.get("sort")]) products.sort(sorts[p.get("sort")]);
    else if (p.get("sort") === "oldest") products.reverse();
    return {
      products,
      pagination: {
        page: 1,
        pages: products.length ? 1 : 0,
        total: products.length,
      },
    };
  }
  if (method === "GET" && url.pathname === "/cart")
    return cartFrom(savedItems());
  if (method === "PUT" && url.pathname === "/cart/items") {
    const product = previewProducts.find(
      (product) => product._id === body?.productId,
    );
    if (
      !product ||
      !product.variants.some(
        (variant) => variant.size === body.size && variant.color === body.color,
      )
    )
      throw new Error("Choose an available size and colour.");
    if (
      !Number.isInteger(body.quantity) ||
      body.quantity < 0 ||
      body.quantity > 10
    )
      throw new Error(
        "Choose a quantity between 1 and 10, or remove this piece.",
      );
    const items = savedItems().filter(
      (item) =>
        !(
          item.productId === body.productId &&
          item.size === body.size &&
          item.color === body.color
        ),
    );
    if (body.quantity)
      items.push({
        productId: body.productId,
        size: body.size,
        color: body.color,
        quantity: body.quantity,
      });
    try {
      localStorage.setItem(storageKey, JSON.stringify(items));
    } catch {
      throw new Error(
        "Your browser could not save the preview bag. Allow local storage and try again.",
      );
    }
    return cartFrom(items);
  }
  throw new Error(
    "Accounts and checkout are unavailable in this design preview.",
  );
}
