import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import api from './api.js';
import { filterAdminOrders, loadAdminOrderDetail, loadAdminOrders } from './adminOrders.js';

const makeOrder = (overrides = {}) => ({
  _id: 'ord-1',
  orderId: 'ORD-00001',
  orderStatus: 'placed',
  paymentMethod: 'cash-on-delivery',
  paymentStatus: 'pending',
  subtotal: 2000,
  deliveryFee: 350,
  totalAmount: 2350,
  createdAt: '2026-03-10T10:00:00Z',
  buyer: { _id: 'b-1', name: 'Nimali', email: 'nimali@example.com' },
  seller: { _id: 's-1', name: 'Kamal', email: 'kamal@example.com' },
  shippingAddress: { fullName: 'Nimali Perera', city: 'Kandy', district: 'Kandy', postalCode: '20000' },
  items: [{ product: 'p-1', productId: 'PRD-00001', name: 'Clay Pot', price: 2000, quantity: 1, subtotal: 2000 }],
  ...overrides,
});

beforeEach(() => {
  globalThis.localStorage = { getItem: () => 'admin-token' };
});

test('non-admin accounts and unauthenticated callers never request /orders/admin/all', async () => {
  const previous = api.defaults.adapter;
  try {
    globalThis.localStorage = { getItem: () => '' };
    await assert.rejects(loadAdminOrders(), /sign in/);

    globalThis.localStorage = { getItem: () => 'buyer-token' };
    for (const user of [{ role: 'buyer' }, { role: 'seller', sellerApprovalStatus: 'approved' }]) {
      const paths = [];
      api.defaults.adapter = async config => {
        paths.push(config.url);
        return { status: 200, config, data: { success: true, user } };
      };
      const result = await loadAdminOrders();
      assert.equal(result.access, 'denied');
      assert.deepEqual(paths, ['/auth/profile']);
    }
  } finally {
    api.defaults.adapter = previous;
  }
});

test('loadAdminOrders forwards status filter, rejects malformed orders and guards session changes', async () => {
  const previous = api.defaults.adapter;
  try {
    api.defaults.adapter = async config => {
      assert.equal(config.headers.get('Authorization'), 'Bearer admin-token');
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      assert.equal(config.url, '/orders/admin/all');
      assert.deepEqual(config.params, { status: 'shipped' });
      return {
        status: 200,
        config,
        data: {
          success: true,
          orders: [
            makeOrder({ _id: 'old', orderId: 'ORD-00001', orderStatus: 'shipped', createdAt: '2026-03-01T10:00:00Z' }),
            makeOrder({ _id: 'new', orderId: 'ORD-00002', orderStatus: 'shipped', createdAt: '2026-03-12T10:00:00Z' }),
          ],
        },
      };
    };
    const loaded = await loadAdminOrders({ status: 'shipped' });
    assert.equal(loaded.access, 'admin');
    assert.deepEqual(loaded.orders.map(order => order._id), ['new', 'old']);

    api.defaults.adapter = async config => {
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'admin' } } };
      }
      return { status: 200, config, data: { success: true, orders: [{ _id: 'bad', orderId: 'ORD-1', orderStatus: 'placed', items: [] }] } };
    };
    await assert.rejects(loadAdminOrders(), /invalid marketplace orders/);

    let current = true;
    api.defaults.adapter = async config => {
      if (config.url === '/orders/admin/all') current = false;
      return {
        status: 200,
        config,
        data: config.url === '/auth/profile'
          ? { success: true, user: { role: 'admin' } }
          : { success: true, orders: [] },
      };
    };
    assert.equal(await loadAdminOrders({ isCurrent: () => current }), null);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('loadAdminOrderDetail fetches /orders/:id and guards session changes', async () => {
  const previous = api.defaults.adapter;
  try {
    api.defaults.adapter = async config => {
      assert.equal(config.url, '/orders/ord-1');
      return { status: 200, config, data: { success: true, order: makeOrder() } };
    };
    const detail = await loadAdminOrderDetail('ord-1');
    assert.equal(detail.orderId, 'ORD-00001');

    let token = 'admin-token';
    globalThis.localStorage = { getItem: () => token };
    api.defaults.adapter = async config => {
      token = 'other-token';
      return { status: 200, config, data: { success: true, order: makeOrder() } };
    };
    await assert.rejects(loadAdminOrderDetail('ord-1'), /session changed/);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('filterAdminOrders filters by status, Sri Lanka placement dates, search text and pages cleanly', () => {
  const orders = [
    makeOrder({ _id: '1', orderId: 'ORD-00001', orderStatus: 'placed', createdAt: '2026-03-10T10:00:00Z' }),
    makeOrder({
      _id: '2',
      orderId: 'ORD-00002',
      orderStatus: 'delivered',
      createdAt: null,
      buyer: { name: 'Kasun', email: 'kasun@example.com' },
      seller: { name: 'Loom House', email: 'loom@example.com' },
      items: [{ product: 'p-2', productId: 'PRD-00002', name: 'Silk Sarong', price: 3000, quantity: 1, subtotal: 3000 }],
    }),
  ];
  assert.equal(filterAdminOrders(orders, { search: 'silk' }).total, 1);
  assert.equal(filterAdminOrders(orders, { search: 'kamal@example.com' }).total, 1);
  assert.equal(filterAdminOrders(orders, { status: 'delivered' }).total, 1);
  const ranged = filterAdminOrders(orders, { from: '2026-03-01', to: '2026-03-31' });
  assert.equal(ranged.total, 1);
  assert.equal(ranged.excludedDates, 1);
  assert.throws(() => filterAdminOrders(orders, { from: '2026-04-01', to: '2026-03-01' }), /Start date/);
});
