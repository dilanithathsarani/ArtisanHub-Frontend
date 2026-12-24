import api from './api.js';
import { getToken } from './auth.js';
import { verifyAdminAccount } from './admin.js';
import { PRODUCT_STATUSES } from './sellerProducts.js';

export const ADMIN_PRODUCT_STATUSES = ['pending', 'approved', 'rejected', 'draft'];

export function isValidAdminProduct(product) {
  return Boolean(
    product &&
    typeof product._id === 'string' &&
    typeof product.name === 'string' &&
    Number.isFinite(product.price) &&
    product.price >= 0 &&
    Number.isInteger(product.stock) &&
    product.stock >= 0 &&
    PRODUCT_STATUSES.includes(product.status) &&
    typeof product.isActive === 'boolean'
  );
}

function assertSessionValid(token, isCurrent) {
  if (!token || !isCurrent() || token !== getToken()) {
    throw new Error('Your session changed. Please sign in again.');
  }
}

export async function loadAdminProducts({
  status = '',
  category = '',
  page = 1,
  limit = 20,
  signal,
  isCurrent = () => true,
} = {}) {
  const token = getToken();
  const verification = await verifyAdminAccount({ signal, isCurrent });
  if (!verification) return null;
  if (verification.access !== 'admin') {
    return {
      access: 'denied',
      products: [],
      categories: [],
      pagination: { currentPage: 1, totalPages: 1, totalProducts: 0 },
    };
  }

  const params = {
    page: Math.max(1, Number(page) || 1),
    limit: Math.min(100, Math.max(1, Number(limit) || 20)),
  };
  if (status && ADMIN_PRODUCT_STATUSES.includes(status)) params.status = status;
  if (category) params.category = category;

  const [productsResponse, categoriesResponse] = await Promise.all([
    api.get('/products/admin/all', { params, signal }),
    api.get('/categories', { signal }),
  ]);
  if (!isCurrent() || token !== getToken()) return null;

  const productsData = productsResponse.data;
  const categoriesData = categoriesResponse.data;

  if (
    productsData?.success !== true ||
    !Array.isArray(productsData.products) ||
    !Number.isInteger(productsData.totalProducts) ||
    productsData.totalProducts < 0 ||
    !Number.isInteger(productsData.currentPage) ||
    productsData.currentPage < 1 ||
    !Number.isInteger(productsData.totalPages) ||
    productsData.totalPages < 0 ||
    productsData.products.some(item => !isValidAdminProduct(item)) ||
    new Set(productsData.products.map(item => item._id)).size !== productsData.products.length
  ) {
    throw new Error('The server returned an invalid admin product list. Please refresh.');
  }

  if (
    categoriesData?.success !== true ||
    !Array.isArray(categoriesData.categories) ||
    categoriesData.categories.some(item => !item?._id || typeof item.name !== 'string')
  ) {
    throw new Error('The server returned an invalid category list. Please refresh.');
  }

  return {
    access: 'admin',
    products: productsData.products,
    categories: categoriesData.categories,
    pagination: {
      currentPage: productsData.currentPage,
      totalPages: Math.max(1, productsData.totalPages),
      totalProducts: productsData.totalProducts,
    },
  };
}

const inFlightReviews = new Set();

export async function reviewAdminProduct(
  productId,
  status,
  { rejectionReason = '', isCurrent = () => true } = {},
) {
  const token = getToken();
  if (!token) throw new Error('Please sign in with an administrator account.');
  if (!productId) throw new Error('Product identifier is missing.');
  if (!['approved', 'rejected'].includes(status)) {
    throw new Error('Product review status must be approved or rejected.');
  }

  const trimmedReason = typeof rejectionReason === 'string' ? rejectionReason.trim() : '';
  if (status === 'rejected' && !trimmedReason) {
    throw new Error('A rejection reason is required when rejecting a product.');
  }

  const key = `${token}:${productId}`;
  if (inFlightReviews.has(key)) {
    throw new Error('A moderation update for this product is already in progress.');
  }
  inFlightReviews.add(key);

  try {
    const payload = status === 'rejected'
      ? { status: 'rejected', rejectionReason: trimmedReason.slice(0, 500) }
      : { status: 'approved' };

    const { data } = await api.put(`/products/${encodeURIComponent(productId)}/review`, payload);
    assertSessionValid(token, isCurrent);
    if (
      data?.success !== true ||
      !isValidAdminProduct(data.product) ||
      data.product.status !== status
    ) {
      throw new Error('The server did not confirm the product review. Please refresh.');
    }
    return {
      product: data.product,
      message: typeof data.message === 'string' && data.message.trim()
        ? data.message
        : `Product ${status} successfully.`,
    };
  } finally {
    inFlightReviews.delete(key);
  }
}

const inFlightAvailability = new Set();

export async function updateAdminProductAvailability(
  productId,
  isActive,
  { isCurrent = () => true } = {},
) {
  const token = getToken();
  if (!token) throw new Error('Please sign in with an administrator account.');
  if (!productId) throw new Error('Product identifier is missing.');
  if (typeof isActive !== 'boolean') throw new Error('Availability must be active or inactive.');
  const key = `${token}:${productId}`;
  if (inFlightAvailability.has(key)) throw new Error('An availability update for this product is already in progress.');
  inFlightAvailability.add(key);
  try {
    const { data } = await api.put(`/products/admin/${encodeURIComponent(productId)}/status`, { isActive });
    assertSessionValid(token, isCurrent);
    if (data?.success !== true || !isValidAdminProduct(data.product) || data.product.isActive !== isActive) {
      throw new Error('The server did not confirm the availability change. Please refresh.');
    }
    return {
      product: data.product,
      message: typeof data.message === 'string' && data.message.trim()
        ? data.message
        : isActive ? 'Product activated successfully.' : 'Product deactivated successfully.',
    };
  } finally {
    inFlightAvailability.delete(key);
  }
}
