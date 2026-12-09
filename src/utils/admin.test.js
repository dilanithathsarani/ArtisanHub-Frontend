import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import api from './api.js';
import { createAuditEntry, loadAdminDashboard, validateAdminDashboard } from './admin.js';

const emptyDashboard = () => ({
  success: true,
  dashboard: {
    users: { total: 0, buyers: 0, sellers: 0, pendingSellers: 0 },
    categories: { total: 0 },
    products: { total: 0, pending: 0, approved: 0 },
    orders: { total: 0, active: 0, delivered: 0 },
    totalReviews: 0,
    totalRevenue: 0,
    recentOrders: [],
  },
});

beforeEach(() => {
  globalThis.localStorage = { getItem: () => 'admin-token' };
});

test('validateAdminDashboard accepts zeroed stats and rejects malformed counts, revenue or recent orders', () => {
  assert.equal(validateAdminDashboard(emptyDashboard()).totalRevenue, 0);

  const badCounts = emptyDashboard();
  badCounts.dashboard.users.pendingSellers = -1;
  assert.throws(() => validateAdminDashboard(badCounts), /invalid admin dashboard/);

  const badRevenue = emptyDashboard();
  badRevenue.dashboard.totalRevenue = '100';
  assert.throws(() => validateAdminDashboard(badRevenue), /invalid admin dashboard/);

  const badRow = emptyDashboard();
  badRow.dashboard.recentOrders = [{ _id: 'ord-1', orderStatus: 'placed', totalAmount: -5 }];
  assert.throws(() => validateAdminDashboard(badRow), /invalid recent orders/);

  assert.throws(() => validateAdminDashboard({ success: false }), /invalid admin dashboard/);
});

test('non-admin accounts and unauthenticated callers never request /dashboard/admin', async () => {
  const previous = api.defaults.adapter;
  try {
    globalThis.localStorage = { getItem: () => '' };
    await assert.rejects(loadAdminDashboard(), /sign in/);

    globalThis.localStorage = { getItem: () => 'user-token' };
    for (const user of [
      { role: 'buyer' },
      { role: 'seller', sellerApprovalStatus: 'approved' },
    ]) {
      const paths = [];
      api.defaults.adapter = async config => {
        paths.push(config.url);
        return { status: 200, config, data: { success: true, user } };
      };
      const result = await loadAdminDashboard();
      assert.equal(result.access, 'denied');
      assert.equal(result.dashboard, null);
      assert.deepEqual(paths, ['/auth/profile']);
    }
  } finally {
    api.defaults.adapter = previous;
  }
});

test('admin requests authenticated /dashboard/admin, preserves stats and rejects session changes or failures', async () => {
  const previous = api.defaults.adapter;
  try {
    const paths = [];
    const payload = emptyDashboard();
    payload.dashboard.users = { total: 12, buyers: 8, sellers: 3, pendingSellers: 1 };
    payload.dashboard.totalRevenue = 45000;
    payload.dashboard.recentOrders = [{
      _id: 'ord-1',
      orderId: 'ORD-00001',
      orderStatus: 'placed',
      totalAmount: 4500,
      buyer: { name: 'Nimali' },
      seller: { name: 'Kamal', sellerProfile: { shopName: 'Clay Studio' } },
      createdAt: '2026-03-10T10:00:00Z',
    }];

    api.defaults.adapter = async config => {
      paths.push(config.url);
      assert.equal(config.headers.get('Authorization'), 'Bearer admin-token');
      return {
        status: 200,
        config,
        data: config.url === '/auth/profile' ? { success: true, user: { role: 'admin' } } : payload,
      };
    };
    const loaded = await loadAdminDashboard();
    assert.equal(loaded.access, 'admin');
    assert.equal(loaded.dashboard.users.pendingSellers, 1);
    assert.equal(loaded.dashboard.totalRevenue, 45000);
    assert.deepEqual(paths, ['/auth/profile', '/dashboard/admin']);

    // Session change after profile verification stops before /dashboard/admin
    let current = true;
    let calls = 0;
    api.defaults.adapter = async config => {
      calls++;
      current = false;
      return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
    };
    assert.equal(await loadAdminDashboard({ isCurrent: () => current }), null);
    assert.equal(calls, 1);

    // Token change during /dashboard/admin discards response
    let token = 'admin-token';
    globalThis.localStorage = { getItem: () => token };
    api.defaults.adapter = async config => {
      if (config.url === '/dashboard/admin') token = 'other-token';
      return {
        status: 200,
        config,
        data: config.url === '/auth/profile' ? { success: true, user: { role: 'admin' } } : payload,
      };
    };
    assert.equal(await loadAdminDashboard(), null);

    // Server error fails explicitly
    token = 'admin-token';
    api.defaults.adapter = async config => {
      if (config.url === '/dashboard/admin') {
        throw { config, response: { status: 403, data: { message: 'Admin permission required' } } };
      }
      return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
    };
    await assert.rejects(loadAdminDashboard(), error => error.response.status === 403);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('createAuditEntry records outcome, target and timestamp for admin feedback', () => {
  const ok = createAuditEntry({ action: 'Dashboard load', target: 'Marketplace', outcome: 'success', message: 'Loaded stats.', timestamp: '2026-03-10T10:00:00Z' });
  assert.equal(ok.outcome, 'success');
  assert.equal(ok.timestamp, '2026-03-10T10:00:00Z');
  const err = createAuditEntry({ action: 'Dashboard load', outcome: 'error', message: 'Failed.' });
  assert.equal(err.outcome, 'error');
});
