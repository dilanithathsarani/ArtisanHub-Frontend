import { getUser } from "./auth.js";

const PREFERENCE_PREFIX = "artisanhub-personalization-enabled:";
const HISTORY_PREFIX = "artisanhub-recent-products:";
const HISTORY_LIMIT = 20;

function viewerKey() {
  const user = getUser();
  const id = user?.id || user?._id;
  return id ? String(id) : "guest";
}

function storageRead(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key) || "null") ?? fallback;
  } catch {
    return fallback;
  }
}

export function isPersonalizationEnabled() {
  try {
    return localStorage.getItem(`${PREFERENCE_PREFIX}${viewerKey()}`) === "yes";
  } catch {
    return false;
  }
}

export function setPersonalizationEnabled(enabled) {
  const key = viewerKey();
  try {
    const preference = `${PREFERENCE_PREFIX}${key}`;
    const history = `${HISTORY_PREFIX}${key}`;
    if (enabled) localStorage.setItem(preference, "yes");
    else {
      localStorage.removeItem(preference);
      localStorage.removeItem(history);
    }
  } catch {
    // Recommendations remain unavailable if the opt-in cannot be saved.
    return false;
  }
  return true;
}

export function readRecentProductViews() {
  const values = storageRead(`${HISTORY_PREFIX}${viewerKey()}`, []);
  return Array.isArray(values)
    ? values.filter((item) => item && typeof item.productId === "string").slice(0, HISTORY_LIMIT)
    : [];
}

export function recordProductView(product) {
  if (!isPersonalizationEnabled() || !product?._id) return;
  const userKey = viewerKey();
  const historyKey = `${HISTORY_PREFIX}${userKey}`;
  const category = product.category;
  const seller = product.seller;
  const entry = {
    productId: String(product._id),
    categoryId: String(typeof category === "object" ? category?._id || category?.id || "" : category || ""),
    sellerId: String(typeof seller === "object" ? seller?._id || seller?.id || "" : seller || ""),
    materials: Array.isArray(product.materials) ? product.materials.slice(0, 10).map(String) : [],
    viewedAt: Date.now(),
  };
  const history = readRecentProductViews().filter((item) => item.productId !== entry.productId);
  try {
    localStorage.setItem(historyKey, JSON.stringify([entry, ...history].slice(0, HISTORY_LIMIT)));
  } catch {
    // Product browsing continues if local history cannot be saved.
  }
}

function categoryId(product) {
  const category = product?.category;
  const id = typeof category === "object" ? category?._id || category?.id : category;
  return id ? String(id) : "";
}

function sellerId(product) {
  const seller = product?.seller;
  const id = typeof seller === "object" ? seller?._id || seller?.id : seller;
  return id ? String(id) : "";
}

function normalized(value) {
  return String(value || "").trim().toLowerCase();
}

export function recommendProducts(products, { savedItems = [], cartItems = [], recentViews = [], limit = 4 } = {}) {
  if (!Array.isArray(products)) return [];
  const catalog = products.filter((product) => product?._id && product.isActive !== false && (!product.status || product.status === "approved"));
  const catalogById = new Map(catalog.map((product) => [String(product._id), product]));
  const seeds = [
    ...savedItems,
    ...cartItems.map((item) => catalogById.get(String(item.productId))).filter(Boolean),
    ...recentViews.map((item) => ({
      _id: item.productId,
      category: item.categoryId,
      seller: item.sellerId,
      materials: item.materials,
    })),
  ].filter(Boolean);

  const excluded = new Set([
    ...savedItems.map((item) => String(item?._id || item?.productId || "")),
    ...cartItems.map((item) => String(item?.productId || "")),
    ...recentViews.slice(0, 2).map((item) => item.productId),
  ]);

  const categoryWeights = new Map();
  const sellerWeights = new Map();
  const materialWeights = new Map();
  seeds.forEach((product, index) => {
    const weight = Math.max(1, 5 - Math.floor(index / 2));
    const category = categoryId(product);
    const seller = sellerId(product);
    if (category) categoryWeights.set(category, (categoryWeights.get(category) || 0) + weight);
    if (seller) sellerWeights.set(seller, (sellerWeights.get(seller) || 0) + weight);
    (Array.isArray(product.materials) ? product.materials : []).forEach((material) => {
      const key = normalized(material);
      if (key) materialWeights.set(key, (materialWeights.get(key) || 0) + weight);
    });
  });

  return catalog
    .filter((product) => !excluded.has(String(product._id)) && Number(product.stock ?? 1) > 0)
    .map((product) => {
      const categoryScore = categoryWeights.get(categoryId(product)) || 0;
      const sellerScore = sellerWeights.get(sellerId(product)) || 0;
      const materialScore = (Array.isArray(product.materials) ? product.materials : []).reduce(
        (score, material) => score + (materialWeights.get(normalized(material)) || 0), 0,
      );
      const rating = Number(product.averageRating) || 0;
      const reviewCount = Number(product.reviewCount) || 0;
      const qualityScore = rating > 0 ? Math.min(rating, 5) * Math.log1p(reviewCount) : 0;
      const age = Date.parse(product.createdAt || "") || 0;
      return { product, score: categoryScore * 4 + sellerScore * 2 + materialScore + qualityScore + Math.min(age / 1e15, 1) };
    })
    .sort((a, b) => b.score - a.score || String(a.product.name || "").localeCompare(String(b.product.name || "")))
    .slice(0, Math.max(0, limit))
    .map(({ product }) => product);
}
