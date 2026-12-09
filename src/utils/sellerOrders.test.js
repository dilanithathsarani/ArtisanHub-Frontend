import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import api from './api.js';
import {
  canSellerTransition,
  filterSellerOrders,
  formatBuyerSafeDelivery,
  getAllowedSellerTransitions,
  loadSellerOrders,
  transitionSellerOrderStatus,
} from './sellerOrders.js';

const makeOrder = (overrides = {}) => ({
  _id: 'ord-1',
  orderId: 'ORD-00001',
  orderStatus: 'placed',
  paymentMethod: 'cash-on-delivery',
  paymentStatus: 'pending',
  subtotal: 2500,
  deliveryFee: 350,
  totalAmount: 2850,
  createdAt: '2026-03-10T10:00:00Z',
  buyer: { _id: 'buyer-1', name: 'Nimali Perera', email: 'nimali@example.com', phone: '0770000000' },
  shippingAddress: {
    fullName: 'Nimali Perera',
    phone: '0771234567',
    addressLine1: '12 Temple Road',
    addressLine2: 'Apartment 3B',
    city: 'Kandy',
    district: 'Kandy',
    postalCode: '20000',
    country: 'Sri Lanka',
  },
  items: [
    { product: 'prod-1', productId: 'PRD-00001', name: 'Brass Lamp', price: 2500, quantity: 1, subtotal: 2500 },
  ],
  ...overrides,
});

beforeEach(() => {
  globalThis.localStorage = { getItem: () => 'seller-token' };
});

test('transition rules match backend allowed transitions and block invalid jumps or terminal states', () => {
  assert.deepEqual(getAllowedSellerTransitions('placed'), ['confirmed', 'cancelled']);
  assert.deepEqual(getAllowedSellerTransitions('confirmed'), ['processing', 'cancelled']);
  assert.deepEqual(getAllowedSellerTransitions('processing'), ['shipped']);
  assert.deepEqual(getAllowedSellerTransitions('shipped'), ['delivered']);
  assert.deepEqual(getAllowedSellerTransitions('delivered'), []);
  assert.deepEqual(getAllowedSellerTransitions('cancelled'), []);
  assert.equal(canSellerTransition('placed', 'shipped'), false);
  assert.equal(canSellerTransition('processing', 'cancelled'), false);
  assert.equal(canSellerTransition('delivered', 'cancelled'), false);
});

test('formatBuyerSafeDelivery extracts shipping details without exposing buyer account email or ID', () => {
  const delivery = formatBuyerSafeDelivery(makeOrder());
  assert.equal(delivery.recipientName, 'Nimali Perera');
  assert.equal(delivery.phone, '0771234567');
  assert.deepEqual(delivery.addressLines, ['12 Temple Road', 'Apartment 3B']);
  assert.equal(delivery.locality, 'Kandy, Kandy, 20000');
  assert.equal(delivery.country, 'Sri Lanka');
  assert.equal('email' in delivery, false);
  assert.equal('_id' in delivery, false);
});

test('loadSellerOrders blocks unauthenticated, buyer, pending and rejected accounts before fetching orders', async () => {
  const previous = api.defaults.adapter;
  try {
    globalThis.localStorage = { getItem: () => '' };
    await assert.rejects(loadSellerOrders(), /sign in/);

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
      const result = await loadSellerOrders();
      assert.equal(result.access, 'denied');
      assert.deepEqual(paths, ['/auth/profile']);
    }
  } finally {
    api.defaults.adapter = previous;
  }
});

test('loadSellerOrders authenticates, sorts newest first, rejects malformed rows and guards session changes', async () => {
  const previous = api.defaults.adapter;
  try {
    api.defaults.adapter = async config => {
      assert.equal(config.headers.get('Authorization'), 'Bearer seller-token');
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'seller', sellerApprovalStatus: 'approved' } } };
      }
      return {
        status: 200,
        config,
        data: {
          success: true,
          orders: [
            makeOrder({ _id: 'old', orderId: 'ORD-00001', createdAt: '2026-03-01T10:00:00Z' }),
            makeOrder({ _id: 'new', orderId: 'ORD-00002', createdAt: '2026-03-11T10:00:00Z' }),
          ],
        },
      };
    };
    const loaded = await loadSellerOrders();
    assert.equal(loaded.access, 'approved');
    assert.deepEqual(loaded.orders.map(order => order._id), ['new', 'old']);

    api.defaults.adapter = async config => {
      if (config.url === '/auth/profile') {
        return { status: 200, config, data: { success: true, user: { role: 'seller', sellerApprovalStatus: 'approved' } } };
      }
      return { status: 200, config, data: { success: true, orders: [{ _id: 'bad', orderId: 'ORD-1', orderStatus: 'placed', items: [] }] } };
    };
    await assert.rejects(loadSellerOrders(), /invalid seller orders/);

    let current = true;
    api.defaults.adapter = async config => {
      if (config.url === '/orders/seller') current = false;
      return {
        status: 200,
        config,
        data: config.url === '/auth/profile'
          ? { success: true, user: { role: 'seller', sellerApprovalStatus: 'approved' } }
          : { success: true, orders: [] },
      };
    };
    assert.equal(await loadSellerOrders({ isCurrent: () => current }), null);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('transitionSellerOrderStatus rejects invalid transitions, rechecks server status, sends trimmed reason and blocks concurrent updates', async () => {
  const previous = api.defaults.adapter;
  let calls = 0;
  try {
    api.defaults.adapter = async config => {
      calls++;
      return { status: 200, config, data: { success: true } };
    };
    await assert.rejects(transitionSellerOrderStatus('ord-1', 'placed', 'delivered'), /cannot move/);
    assert.equal(calls, 0);

    // Rejects stale client state when server order was already cancelled by buyer
    api.defaults.adapter = async config => {
      if (config.method === 'get') {
        return { status: 200, config, data: { success: true, order: makeOrder({ orderStatus: 'cancelled' }) } };
      }
      throw new Error('PUT should not run after stale check');
    };
    await assert.rejects(transitionSellerOrderStatus('ord-1', 'placed', 'confirmed'), /now cancelled/);

    // Valid transition with cancellation reason
    const seen = [];
    api.defaults.adapter = async config => {
      seen.push(`${config.method}:${config.url}`);
      if (config.method === 'get') {
        return { status: 200, config, data: { success: true, order: makeOrder({ orderStatus: 'confirmed' }) } };
      }
      const body = JSON.parse(config.data);
      assert.deepEqual(body, { status: 'cancelled', cancellationReason: 'Out of clay glaze' });
      return {
        status: 200,
        config,
        data: {
          success: true,
          message: 'Order status updated successfully',
          order: makeOrder({ orderStatus: 'cancelled', cancellationReason: 'Out of clay glaze' }),
        },
      };
    };
    const updated = await transitionSellerOrderStatus('ord-1', 'confirmed', 'cancelled', { cancellationReason: '  Out of clay glaze  ' });
    assert.equal(updated.order.orderStatus, 'cancelled');
    assert.deepEqual(seen, ['get:/orders/ord-1', 'put:/orders/ord-1/status']);

    // Concurrent updates for same order are blocked
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    api.defaults.adapter = async config => {
      await gate;
      if (config.method === 'get') return { status: 200, config, data: { success: true, order: makeOrder({ orderStatus: 'placed' }) } };
      return { status: 200, config, data: { success: true, order: makeOrder({ orderStatus: 'confirmed' }) } };
    };
    const first = transitionSellerOrderStatus('ord-concurrent', 'placed', 'confirmed');
    await assert.rejects(transitionSellerOrderStatus('ord-concurrent', 'placed', 'confirmed'), /already in progress/);
    release();
    await first;

    // Session change rejects response
    let token = 'seller-token';
    globalThis.localStorage = { getItem: () => token };
    api.defaults.adapter = async config => {
      if (config.method === 'get') return { status: 200, config, data: { success: true, order: makeOrder({ orderStatus: 'placed' }) } };
      token = 'other-token';
      return { status: 200, config, data: { success: true, order: makeOrder({ orderStatus: 'confirmed' }) } };
    };
    await assert.rejects(transitionSellerOrderStatus('ord-1', 'placed', 'confirmed'), /session changed/);
  } finally {
    api.defaults.adapter = previous;
  }
});

test('filterSellerOrders filters by status, orderId, recipient, locality and item details', () => {
  const orders = [
    makeOrder({ _id: '1', orderId: 'ORD-00001', orderStatus: 'placed' }),
    makeOrder({
      _id: '2',
      orderId: 'ORD-00002',
      orderStatus: 'shipped',
      shippingAddress: { fullName: 'Kasun Silva', phone: '0711111111', addressLine1: '5 Main St', city: 'Galle', district: 'Galle', postalCode: '80000', country: 'Sri Lanka' },
      items: [{ product: 'p2', productId: 'PRD-00009', name: 'Handloom Shawl', price: 3200, quantity: 1, subtotal: 3200 }],
    }),
  ];
  assert.equal(filterSellerOrders(orders, { status: 'shipped' }).length, 1);
  assert.equal(filterSellerOrders(orders, { search: 'galle' }).length, 1);
  assert.equal(filterSellerOrders(orders, { search: 'handloom' }).length, 1);
  assert.equal(filterSellerOrders(orders, { search: 'ORD-00001' }).length, 1);
  assert.equal(filterSellerOrders(orders, { status: 'placed', search: 'kasun' }).length, 0);
});
