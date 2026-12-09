import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import api from './api.js';
import {
  filterAdminSellers,
  loadAdminSellers,
  updateSellerApprovalStatus,
} from './adminSellers.js';

const makeSeller = (overrides = {}) => ({
  _id: 'seller-1',
  name: 'Kamal Perera',
  email: 'kamal@example.com',
  phone: '0771234567',
  role: 'seller',
  isActive: true,
  sellerApprovalStatus: 'pending',
  createdAt: '2026-03-10T10:00:00Z',
  sellerProfile: {
    shopId: 'SHP-00001',
    shopName: 'Clay Heritage',
    city: 'Kandy',
    district: 'Kandy',
  },
  ...overrides,
});

beforeEach(() => {
  globalThis.localStorage = { getItem: () => 'admin-token' };
});

test('non-admin accounts and unauthenticated callers never request /admin/users', async () => {
  const previous = api.defaults.adapter;
  try {
    globalThis.localStorage = { getItem: () => '' };
    await assert.rejects(loadAdminSellers(), /sign in/);

    globalThis.localStorage = { getItem: () => 'seller-token' };
    for (const user of [{ role: 'buyer' }, { role: 'seller', sellerApprovalStatus: 'approved' }]) {
      const paths = [];
      api.defaults.adapter = async config => {
        paths.push(config.url);
        return { status: 200, config, data: { success: true, user } };
      };
      const result = await loadAdminSellers();
      assert.equal(result.access, 'denied');
      assert.deepEqual(paths, ['/auth/profile']);
    }
  } finally {
    api.defaults.adapter = previous;
  }
});

test('loadAdminSellers filters sellers, puts pending first, rejects malformed rows and guards session changes', async () => {
  const previous = api.defaults.adapter;
  try {
    api.defaults.adapter = async config => {
      assert.equal(config.headers.get('Authorization'), 'Bearer admin-token');
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      return {
        status: 200,
        config,
        data: {
          success: true,
          users: [
            { _id: 'buyer-1', name: 'Nimali', role: 'buyer', isActive: true, sellerApprovalStatus: 'not-applicable' },
            makeSeller({ _id: 's-app', sellerApprovalStatus: 'approved', createdAt: '2026-03-12T10:00:00Z' }),
            makeSeller({ _id: 's-pen', sellerApprovalStatus: 'pending', createdAt: '2026-03-09T10:00:00Z' }),
          ],
        },
      };
    };
    const loaded = await loadAdminSellers();
    assert.equal(loaded.access, 'admin');
    assert.deepEqual(loaded.sellers.map(item => item._id), ['s-pen', 's-app']);

    api.defaults.adapter = async config => {
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      return {
        status: 200,
        config,
        data: { success: true, users: [{ _id: 'bad', name: 'Bad', role: 'seller', isActive: 'yes', sellerApprovalStatus: 'pending' }] },
      };
    };
    await assert.rejects(loadAdminSellers(), /invalid seller applications/);

    let current = true;
    api.defaults.adapter = async config => {
      if (config.url === '/admin/users') current = false;
      return {
        status: 200,
        config,
        data: config.url === '/auth/profile'
          ? { success: true, user: { role: 'admin' } }
          : { success: true, users: [] },
      };
    };
    assert.equal(await loadAdminSellers({ isCurrent: () => current }), null);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('updateSellerApprovalStatus validates targets, sends approval/rejection, blocks concurrent calls and guards sessions', async () => {
  const previous = api.defaults.adapter;
  let calls = 0;
  try {
    api.defaults.adapter = async config => {
      calls++;
      return { status: 200, config, data: { success: true } };
    };
    await assert.rejects(updateSellerApprovalStatus('seller-1', 'pending'), /approved or rejected/);
    assert.equal(calls, 0);

    api.defaults.adapter = async config => {
      assert.equal(config.method, 'put');
      assert.equal(config.url, '/admin/sellers/seller-1/approval');
      assert.deepEqual(JSON.parse(config.data), { status: 'approved' });
      return {
        status: 200,
        config,
        data: { success: true, message: 'Seller approved successfully', seller: makeSeller({ sellerApprovalStatus: 'approved' }) },
      };
    };
    const approved = await updateSellerApprovalStatus('seller-1', 'approved');
    assert.equal(approved.seller.sellerApprovalStatus, 'approved');

    // Concurrent calls for the same seller are blocked
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    api.defaults.adapter = async config => {
      await gate;
      return { status: 200, config, data: { success: true, seller: makeSeller({ sellerApprovalStatus: 'rejected' }) } };
    };
    const first = updateSellerApprovalStatus('seller-concurrent', 'rejected');
    await assert.rejects(updateSellerApprovalStatus('seller-concurrent', 'rejected'), /already in progress/);
    release();
    await first;

    // Session change rejects response
    let token = 'admin-token';
    globalThis.localStorage = { getItem: () => token };
    api.defaults.adapter = async config => {
      token = 'other-token';
      return { status: 200, config, data: { success: true, seller: makeSeller({ sellerApprovalStatus: 'approved' }) } };
    };
    await assert.rejects(updateSellerApprovalStatus('seller-1', 'approved'), /session changed/);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('filterAdminSellers filters by approval status, name, email and shop metadata', () => {
  const sellers = [
    makeSeller({ _id: '1', name: 'Kamal', sellerApprovalStatus: 'pending', sellerProfile: { shopName: 'Clay Studio', city: 'Kandy' } }),
    makeSeller({ _id: '2', name: 'Sita', email: 'sita@example.com', sellerApprovalStatus: 'approved', sellerProfile: { shopName: 'Loom House', city: 'Galle' } }),
  ];
  assert.equal(filterAdminSellers(sellers, { status: 'pending' }).length, 1);
  assert.equal(filterAdminSellers(sellers, { search: 'loom' }).length, 1);
  assert.equal(filterAdminSellers(sellers, { search: 'sita@example.com' }).length, 1);
  assert.equal(filterAdminSellers(sellers, { status: 'rejected' }).length, 0);
});
