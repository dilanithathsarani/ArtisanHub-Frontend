import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import api from './api.js';
import { loadAdminProducts, reviewAdminProduct } from './adminProducts.js';

const makeProduct = (overrides = {}) => ({
  _id: 'prod-1',
  productId: 'PRD-00001',
  name: 'Terracotta Vase',
  description: 'Hand-thrown clay vase with matte finish.',
  price: 1850,
  stock: 4,
  status: 'pending',
  rejectionReason: '',
  isActive: true,
  category: { _id: 'cat-1', name: 'Pottery', slug: 'pottery' },
  seller: { _id: 'seller-1', name: 'Kamal', email: 'kamal@example.com', sellerProfile: { shopName: 'Clay Studio' } },
  images: ['https://example.com/vase.jpg'],
  materials: ['Terracotta'],
  ...overrides,
});

const categories = [{ _id: 'cat-1', name: 'Pottery', slug: 'pottery' }];

beforeEach(() => {
  globalThis.localStorage = { getItem: () => 'admin-token' };
});

test('non-admin accounts and unauthenticated callers never request /products/admin/all', async () => {
  const previous = api.defaults.adapter;
  try {
    globalThis.localStorage = { getItem: () => '' };
    await assert.rejects(loadAdminProducts(), /sign in/);

    globalThis.localStorage = { getItem: () => 'seller-token' };
    for (const user of [{ role: 'buyer' }, { role: 'seller', sellerApprovalStatus: 'approved' }]) {
      const paths = [];
      api.defaults.adapter = async config => {
        paths.push(config.url);
        return { status: 200, config, data: { success: true, user } };
      };
      const result = await loadAdminProducts();
      assert.equal(result.access, 'denied');
      assert.deepEqual(paths, ['/auth/profile']);
    }
  } finally {
    api.defaults.adapter = previous;
  }
});

test('loadAdminProducts forwards filters/pagination, validates shapes and guards session changes', async () => {
  const previous = api.defaults.adapter;
  try {
    api.defaults.adapter = async config => {
      assert.equal(config.headers.get('Authorization'), 'Bearer admin-token');
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      if (config.url === '/products/admin/all') {
        assert.deepEqual(config.params, { page: 2, limit: 20, status: 'pending', category: 'cat-1' });
        return {
          status: 200,
          config,
          data: {
            success: true,
            totalProducts: 25,
            currentPage: 2,
            totalPages: 2,
            products: [makeProduct()],
          },
        };
      }
      return { status: 200, config, data: { success: true, categories } };
    };
    const loaded = await loadAdminProducts({ status: 'pending', category: 'cat-1', page: 2 });
    assert.equal(loaded.access, 'admin');
    assert.equal(loaded.products.length, 1);
    assert.deepEqual(loaded.pagination, { currentPage: 2, totalPages: 2, totalProducts: 25 });

    api.defaults.adapter = async config => {
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      if (config.url === '/products/admin/all') {
        return { status: 200, config, data: { success: true, totalProducts: 1, currentPage: 1, totalPages: 1, products: [{ _id: 'bad' }] } };
      }
      return { status: 200, config, data: { success: true, categories } };
    };
    await assert.rejects(loadAdminProducts(), /invalid admin product list/);

    let current = true;
    api.defaults.adapter = async config => {
      if (config.url === '/products/admin/all') current = false;
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      if (config.url === '/products/admin/all') {
        return { status: 200, config, data: { success: true, totalProducts: 0, currentPage: 1, totalPages: 0, products: [] } };
      }
      return { status: 200, config, data: { success: true, categories } };
    };
    assert.equal(await loadAdminProducts({ isCurrent: () => current }), null);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('reviewAdminProduct requires rejection reason, approves/rejects cleanly, blocks concurrent reviews and guards sessions', async () => {
  const previous = api.defaults.adapter;
  let calls = 0;
  try {
    api.defaults.adapter = async config => {
      calls++;
      return { status: 200, config, data: { success: true } };
    };
    await assert.rejects(reviewAdminProduct('prod-1', 'rejected', { rejectionReason: '   ' }), /rejection reason is required/);
    await assert.rejects(reviewAdminProduct('prod-1', 'pending'), /approved or rejected/);
    assert.equal(calls, 0);

    api.defaults.adapter = async config => {
      assert.equal(config.method, 'put');
      assert.equal(config.url, '/products/prod-1/review');
      assert.deepEqual(JSON.parse(config.data), { status: 'approved' });
      return {
        status: 200,
        config,
        data: { success: true, message: 'Product approved successfully', product: makeProduct({ status: 'approved' }) },
      };
    };
    const approved = await reviewAdminProduct('prod-1', 'approved');
    assert.equal(approved.product.status, 'approved');

    api.defaults.adapter = async config => {
      assert.deepEqual(JSON.parse(config.data), { status: 'rejected', rejectionReason: 'Blurry product photo' });
      return {
        status: 200,
        config,
        data: {
          success: true,
          message: 'Product rejected successfully',
          product: makeProduct({ status: 'rejected', rejectionReason: 'Blurry product photo' }),
        },
      };
    };
    const rejected = await reviewAdminProduct('prod-1', 'rejected', { rejectionReason: '  Blurry product photo  ' });
    assert.equal(rejected.product.status, 'rejected');
    assert.equal(rejected.product.rejectionReason, 'Blurry product photo');

    // Concurrent calls for the same product are blocked
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    api.defaults.adapter = async config => {
      await gate;
      return { status: 200, config, data: { success: true, product: makeProduct({ status: 'approved' }) } };
    };
    const first = reviewAdminProduct('prod-concurrent', 'approved');
    await assert.rejects(reviewAdminProduct('prod-concurrent', 'approved'), /already in progress/);
    release();
    await first;

    // Session change rejects response
    let token = 'admin-token';
    globalThis.localStorage = { getItem: () => token };
    api.defaults.adapter = async config => {
      token = 'other-token';
      return { status: 200, config, data: { success: true, product: makeProduct({ status: 'approved' }) } };
    };
    await assert.rejects(reviewAdminProduct('prod-1', 'approved'), /session changed/);
  } finally {
    api.defaults.adapter = previous;
  }
});
