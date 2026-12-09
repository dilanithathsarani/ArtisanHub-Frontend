import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import api from './api.js';
import {
  buildProductPayload,
  createSellerProduct,
  filterSellerProducts,
  loadSellerProducts,
  productDraft,
  updateSellerProduct,
  updateSellerProductAvailability,
  validateProductDraft,
} from './sellerProducts.js';

const categories = [
  { _id: 'cat-1', name: 'Pottery', slug: 'pottery' },
  { _id: 'cat-2', name: 'Textiles', slug: 'textiles' },
];

const validDraft = () => ({
  name: 'Handwoven Cane Basket',
  description: 'Woven by hand from seasoned local rattan with reinforced handles.',
  price: '2450.5',
  stock: '8',
  category: 'cat-1',
  images: ['https://example.com/basket-1.jpg', 'https://example.com/basket-1.jpg', ' '],
  materialsText: 'Cane, Natural dye, Cane',
  customizationAvailable: true,
});

const serverProduct = (overrides = {}) => ({
  _id: 'prod-1',
  productId: 'PRD-00001',
  name: 'Handwoven Cane Basket',
  description: 'Woven by hand from seasoned local rattan with reinforced handles.',
  price: 2450.5,
  stock: 8,
  category: { _id: 'cat-1', name: 'Pottery', slug: 'pottery' },
  images: ['https://example.com/basket-1.jpg'],
  materials: ['Cane', 'Natural dye'],
  customizationAvailable: true,
  status: 'pending',
  rejectionReason: '',
  isActive: true,
  ...overrides,
});

beforeEach(() => {
  globalThis.localStorage = { getItem: () => 'seller-token' };
});

test('validation enforces backend product bounds, active categories and safe image URLs', () => {
  assert.deepEqual(validateProductDraft(validDraft(), categories), {});

  const invalid = {
    name: 'A',
    description: 'Too short',
    price: '-10',
    stock: '2.5',
    category: 'cat-inactive',
    images: ['javascript:alert(1)'],
    materialsText: '',
    customizationAvailable: false,
  };
  const errors = validateProductDraft(invalid, categories);
  for (const field of ['name', 'description', 'price', 'stock', 'category', 'images']) {
    assert.ok(errors[field], `Expected validation error for ${field}`);
  }

  const tooLong = validateProductDraft({
    ...validDraft(),
    name: 'x'.repeat(101),
    description: 'y'.repeat(2001),
    images: Array.from({ length: 6 }, (_, index) => `https://example.com/${index}.jpg`),
  }, categories);
  assert.ok(tooLong.name);
  assert.ok(tooLong.description);
  assert.ok(tooLong.images);
});

test('drafts and payloads sanitize inputs and exclude server-owned fields', () => {
  const draft = productDraft({
    ...serverProduct(),
    _id: 'prod-1',
    status: 'approved',
    rejectionReason: 'none',
    isActive: false,
  });
  assert.equal('status' in draft, false);
  assert.equal('productId' in draft, false);
  assert.equal(draft.category, 'cat-1');

  const payload = buildProductPayload({
    ...validDraft(),
    name: '  Handwoven Cane Basket  ',
    description: '  Woven by hand from seasoned local rattan with reinforced handles.  ',
  });
  assert.deepEqual(payload, {
    name: 'Handwoven Cane Basket',
    description: 'Woven by hand from seasoned local rattan with reinforced handles.',
    price: 2450.5,
    stock: 8,
    category: 'cat-1',
    images: ['https://example.com/basket-1.jpg'],
    materials: ['Cane', 'Natural dye'],
    customizationAvailable: true,
  });
});

test('loadSellerProducts blocks unauthenticated, buyer, pending and rejected accounts before product queries', async () => {
  const previous = api.defaults.adapter;
  try {
    globalThis.localStorage = { getItem: () => '' };
    await assert.rejects(loadSellerProducts(), /sign in/);

    globalThis.localStorage = { getItem: () => 'seller-token' };
    for (const user of [
      { role: 'buyer' },
      { role: 'seller', sellerApprovalStatus: 'pending' },
      { role: 'seller', sellerApprovalStatus: 'rejected' },
    ]) {
      const paths = [];
      api.defaults.adapter = async config => {
        paths.push(config.url);
        return { status: 200, config, data: { success: true, user } };
      };
      const result = await loadSellerProducts();
      assert.equal(result.access, 'denied');
      assert.deepEqual(paths, ['/auth/profile']);
    }
  } finally {
    api.defaults.adapter = previous;
  }
});

test('loadSellerProducts loads authenticated seller catalog, validates shapes and guards session changes', async () => {
  const previous = api.defaults.adapter;
  try {
    const paths = [];
    api.defaults.adapter = async config => {
      paths.push(config.url);
      assert.equal(config.headers.get('Authorization'), 'Bearer seller-token');
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'seller', sellerApprovalStatus: 'approved' } } };
      }
      if (config.url === '/products/mine') {
        return { status: 200, config, data: { success: true, products: [serverProduct()] } };
      }
      if (config.url === '/categories') {
        return { status: 200, config, data: { success: true, categories } };
      }
      throw new Error(`Unexpected path: ${config.url}`);
    };
    const loaded = await loadSellerProducts();
    assert.equal(loaded.access, 'approved');
    assert.equal(loaded.products.length, 1);
    assert.equal(loaded.categories.length, 2);
    assert.deepEqual(paths, ['/auth/profile', '/products/mine', '/categories']);

    api.defaults.adapter = async config => {
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'seller', sellerApprovalStatus: 'approved' } } };
      }
      if (config.url === '/products/mine') {
        return { status: 200, config, data: { success: true, products: [{ _id: 'bad', name: 'Bad', price: -1, stock: 0, status: 'pending', isActive: true }] } };
      }
      return { status: 200, config, data: { success: true, categories } };
    };
    await assert.rejects(loadSellerProducts(), /invalid product list/);

    let current = true;
    api.defaults.adapter = async config => {
      if (config.url === '/products/mine') current = false;
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'seller', sellerApprovalStatus: 'approved' } } };
      }
      return { status: 200, config, data: { success: true, products: [], categories } };
    };
    assert.equal(await loadSellerProducts({ isCurrent: () => current }), null);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('create, edit and availability mutations validate inputs, send expected contracts and guard sessions', async () => {
  const previous = api.defaults.adapter;
  let calls = 0;
  try {
    api.defaults.adapter = async config => {
      calls++;
      return { status: 200, config, data: { success: true, product: serverProduct() } };
    };
    await assert.rejects(createSellerProduct({ ...validDraft(), name: '' }, categories), /Product name is required/);
    assert.equal(calls, 0);

    api.defaults.adapter = async config => {
      assert.equal(config.method, 'post');
      assert.equal(config.url, '/products');
      assert.equal(config.headers.get('Authorization'), 'Bearer seller-token');
      const body = JSON.parse(config.data);
      assert.equal(body.price, 2450.5);
      assert.equal(body.stock, 8);
      assert.deepEqual(body.images, ['https://example.com/basket-1.jpg']);
      return { status: 201, config, data: { success: true, message: 'Created for review', product: serverProduct() } };
    };
    const created = await createSellerProduct(validDraft(), categories);
    assert.equal(created.product.status, 'pending');
    assert.equal(created.message, 'Created for review');

    api.defaults.adapter = async config => {
      assert.equal(config.method, 'put');
      assert.equal(config.url, '/products/prod-1');
      return { status: 200, config, data: { success: true, product: serverProduct({ price: 2900, status: 'pending' }) } };
    };
    const updated = await updateSellerProduct('prod-1', { ...validDraft(), price: '2900' }, categories);
    assert.equal(updated.product.price, 2900);
    assert.equal(updated.product.status, 'pending');

    api.defaults.adapter = async config => {
      assert.equal(config.method, 'put');
      assert.equal(config.url, '/products/prod-1/status');
      assert.deepEqual(JSON.parse(config.data), { isActive: false });
      return { status: 200, config, data: { success: true, message: 'Product deactivated successfully', product: serverProduct({ isActive: false }) } };
    };
    const deactivated = await updateSellerProductAvailability('prod-1', false);
    assert.equal(deactivated.product.isActive, false);

    let token = 'seller-token';
    globalThis.localStorage = { getItem: () => token };
    api.defaults.adapter = async config => {
      token = 'another-token';
      return { status: 200, config, data: { success: true, product: serverProduct() } };
    };
    await assert.rejects(updateSellerProductAvailability('prod-1', true), /session changed/);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('filterSellerProducts filters by search text, moderation status and availability', () => {
  const items = [
    serverProduct({ _id: '1', productId: 'PRD-00001', name: 'Clay Pot', status: 'approved', isActive: true }),
    serverProduct({ _id: '2', productId: 'PRD-00002', name: 'Silk Scarf', category: { _id: 'cat-2', name: 'Textiles' }, status: 'rejected', isActive: false }),
  ];
  assert.equal(filterSellerProducts(items, { search: 'silk' }).length, 1);
  assert.equal(filterSellerProducts(items, { search: 'PRD-00001' }).length, 1);
  assert.equal(filterSellerProducts(items, { status: 'rejected' }).length, 1);
  assert.equal(filterSellerProducts(items, { availability: 'inactive' }).length, 1);
  assert.equal(filterSellerProducts(items, { status: 'approved', availability: 'inactive' }).length, 0);
});
