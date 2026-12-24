import api from './api.js';
import { getToken } from './auth.js';

export const PRODUCT_STATUSES = ['draft', 'pending', 'approved', 'rejected'];
export const MAX_PRODUCT_IMAGES = 5;

export function isSafeImageUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    return ['http:', 'https:'].includes(new URL(value.trim()).protocol);
  } catch {
    return false;
  }
}

export function productDraft(product = null) {
  const categoryId = product?.category?._id || (typeof product?.category === 'string' ? product.category : '');
  const images = Array.isArray(product?.images)
    ? product.images.filter(item => typeof item === 'string' && item.trim()).slice(0, MAX_PRODUCT_IMAGES)
    : [];
  const materialsText = Array.isArray(product?.materials)
    ? product.materials.filter(item => typeof item === 'string' && item.trim()).join(', ')
    : '';
  return {
    name: typeof product?.name === 'string' ? product.name : '',
    description: typeof product?.description === 'string' ? product.description : '',
    price: product?.price !== undefined && product?.price !== null ? String(product.price) : '',
    stock: product?.stock !== undefined && product?.stock !== null ? String(product.stock) : '',
    category: categoryId,
    images: images.length > 0 ? images : [''],
    materialsText,
    customizationAvailable: Boolean(product?.customizationAvailable),
  };
}

export function parseMaterials(materialsText) {
  if (typeof materialsText !== 'string') return [];
  return [...new Set(materialsText.split(',').map(item => item.trim()).filter(Boolean))];
}

export function cleanImages(images) {
  if (!Array.isArray(images)) return [];
  return [...new Set(images.map(item => (typeof item === 'string' ? item.trim() : '')).filter(Boolean))].slice(0, MAX_PRODUCT_IMAGES);
}

export function validateProductDraft(draft, categories = []) {
  const errors = {};
  const name = typeof draft?.name === 'string' ? draft.name.trim() : '';
  const description = typeof draft?.description === 'string' ? draft.description.trim() : '';
  const priceText = typeof draft?.price === 'string' ? draft.price.trim() : String(draft?.price ?? '').trim();
  const stockText = typeof draft?.stock === 'string' ? draft.stock.trim() : String(draft?.stock ?? '').trim();
  const category = typeof draft?.category === 'string' ? draft.category.trim() : '';

  if (!name) errors.name = 'Product name is required.';
  else if (name.length < 2) errors.name = 'Use at least 2 characters.';
  else if (name.length > 100) errors.name = 'Use at most 100 characters.';

  if (!description) errors.description = 'Product description is required.';
  else if (description.length < 10) errors.description = 'Use at least 10 characters.';
  else if (description.length > 2000) errors.description = 'Use at most 2,000 characters.';

  const price = Number(priceText);
  if (!priceText) errors.price = 'Price is required.';
  else if (!Number.isFinite(price) || price < 0) errors.price = 'Enter a non-negative price.';

  const stock = Number(stockText);
  if (!stockText) errors.stock = 'Stock quantity is required.';
  else if (!/^\d+$/.test(stockText) || !Number.isInteger(stock) || stock < 0) errors.stock = 'Enter a non-negative whole number.';

  if (!category) errors.category = 'Select a category.';
  else if (Array.isArray(categories) && categories.length > 0 && !categories.some(item => item?._id === category)) {
    errors.category = 'Select an active category.';
  }

  const rawImages = Array.isArray(draft?.images) ? draft.images : [];
  const nonEmptyImages = rawImages.map(item => (typeof item === 'string' ? item.trim() : '')).filter(Boolean);
  if (nonEmptyImages.length > MAX_PRODUCT_IMAGES) {
    errors.images = `Add at most ${MAX_PRODUCT_IMAGES} image URLs.`;
  } else if (nonEmptyImages.some(url => !isSafeImageUrl(url))) {
    errors.images = 'Every image URL must be a complete HTTP or HTTPS link.';
  }

  return errors;
}

export function buildProductPayload(draft) {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    price: Number(String(draft.price).trim()),
    stock: Number(String(draft.stock).trim()),
    category: draft.category.trim(),
    images: cleanImages(draft.images),
    materials: parseMaterials(draft.materialsText),
    customizationAvailable: Boolean(draft.customizationAvailable),
  };
}

export function isValidSellerProduct(product) {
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

function assertValidProductResponse(data) {
  if (data?.success !== true || !isValidSellerProduct(data.product)) {
    throw new Error('The server returned an invalid product response. Please refresh.');
  }
  return data.product;
}

function assertSessionValid(token, isCurrent) {
  if (!isCurrent() || token !== getToken()) {
    throw new Error('Your session changed. Please sign in again.');
  }
}

export async function loadSellerProducts({ signal, isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to manage your products.');
  const profile = await api.get('/auth/profile', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  if (!profile.data?.success || !profile.data.user?.role) {
    throw new Error('Unable to verify your seller account.');
  }
  if (profile.data.user.role !== 'seller' || profile.data.user.sellerApprovalStatus !== 'approved') {
    return { access: 'denied', products: [], categories: [] };
  }
  const [productsResponse, categoriesResponse] = await Promise.all([
    api.get('/products/mine', { signal }),
    api.get('/categories', { signal }),
  ]);
  if (!isCurrent() || token !== getToken()) return null;
  const productsData = productsResponse.data;
  const categoriesData = categoriesResponse.data;
  if (
    productsData?.success !== true ||
    !Array.isArray(productsData.products) ||
    productsData.products.some(item => !isValidSellerProduct(item))
  ) {
    throw new Error('The server returned an invalid product list. Please refresh.');
  }
  if (
    categoriesData?.success !== true ||
    !Array.isArray(categoriesData.categories) ||
    categoriesData.categories.some(item => !item?._id || typeof item.name !== 'string')
  ) {
    throw new Error('The server returned an invalid category list. Please refresh.');
  }
  return {
    access: 'approved',
    products: productsData.products,
    categories: categoriesData.categories,
  };
}

export async function createSellerProduct(draft, categories = [], { isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to create a product.');
  const errors = validateProductDraft(draft, categories);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
  const payload = buildProductPayload(draft);
  const { data } = await api.post('/products', payload);
  assertSessionValid(token, isCurrent);
  return {
    product: assertValidProductResponse(data),
    message: typeof data.message === 'string' && data.message.trim()
      ? data.message
      : 'Product created and submitted for admin approval.',
  };
}

export async function updateSellerProduct(productId, draft, categories = [], { isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to update a product.');
  if (!productId) throw new Error('Product identifier is missing.');
  const errors = validateProductDraft(draft, categories);
  if (Object.keys(errors).length > 0) {
    throw new Error(Object.values(errors)[0]);
  }
  const payload = buildProductPayload(draft);
  const { data } = await api.put(`/products/${productId}`, payload);
  assertSessionValid(token, isCurrent);
  return {
    product: assertValidProductResponse(data),
    message: typeof data.message === 'string' && data.message.trim()
      ? data.message
      : 'Product updated and submitted for admin approval.',
  };
}

export async function updateSellerProductAvailability(productId, isActive, { isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to update product availability.');
  if (!productId) throw new Error('Product identifier is missing.');
  if (typeof isActive !== 'boolean') throw new Error('Availability must be active or inactive.');
  const { data } = await api.put(`/products/${productId}/status`, { isActive });
  assertSessionValid(token, isCurrent);
  return {
    product: assertValidProductResponse(data),
    message: typeof data.message === 'string' && data.message.trim()
      ? data.message
      : isActive ? 'Product activated successfully.' : 'Product deactivated successfully.',
  };
}

export async function deleteSellerProduct(productId, { isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to delete a product.');
  if (!productId) throw new Error('Product identifier is missing.');
  const { data } = await api.delete(`/products/${productId}`);
  assertSessionValid(token, isCurrent);
  if (data?.success !== true || String(data.productId) !== String(productId)) {
    throw new Error('The server did not confirm product deletion. Refresh your catalog before retrying.');
  }
  return typeof data.message === 'string' && data.message.trim()
    ? data.message
    : 'Product permanently deleted.';
}

export function filterSellerProducts(products, { search = '', status = 'all', availability = 'all' } = {}) {
  const query = search.trim().toLowerCase();
  return products.filter(product => {
    if (status !== 'all' && product.status !== status) return false;
    if (availability === 'active' && !product.isActive) return false;
    if (availability === 'inactive' && product.isActive) return false;
    if (!query) return true;
    return [product.name, product.productId, product.category?.name]
      .some(value => typeof value === 'string' && value.toLowerCase().includes(query));
  });
}
