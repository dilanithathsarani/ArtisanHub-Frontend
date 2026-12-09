import api from './api.js';
import { getToken } from './auth.js';
import { statusLabel } from './orders.js';

export const SELLER_ORDER_STATUSES = ['placed', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];

export const SELLER_ALLOWED_TRANSITIONS = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};

export function getAllowedSellerTransitions(status) {
  return SELLER_ALLOWED_TRANSITIONS[status] || [];
}

export function canSellerTransition(currentStatus, nextStatus) {
  return getAllowedSellerTransitions(currentStatus).includes(nextStatus);
}

export function formatBuyerSafeDelivery(order) {
  const shipping = order?.shippingAddress || {};
  const recipientName = typeof shipping.fullName === 'string' && shipping.fullName.trim()
    ? shipping.fullName.trim()
    : (typeof order?.buyer?.name === 'string' && order.buyer.name.trim() ? order.buyer.name.trim() : 'Recipient unavailable');
  const phone = typeof shipping.phone === 'string' ? shipping.phone.trim() : '';
  const addressLines = [shipping.addressLine1, shipping.addressLine2]
    .map(value => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean);
  const locality = [shipping.city, shipping.district, shipping.postalCode]
    .map(value => (typeof value === 'string' ? value.trim() : ''))
    .filter(Boolean)
    .join(', ');
  const country = typeof shipping.country === 'string' && shipping.country.trim()
    ? shipping.country.trim()
    : '';
  return { recipientName, phone, addressLines, locality, country };
}

export function isValidSellerOrder(order) {
  return Boolean(
    order &&
    typeof order._id === 'string' &&
    typeof order.orderId === 'string' &&
    typeof order.orderStatus === 'string' &&
    Array.isArray(order.items) &&
    order.items.length > 0 &&
    !order.items.some(item => (
      !item ||
      typeof item.name !== 'string' ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      !Number.isFinite(item.subtotal) ||
      item.subtotal < 0
    )) &&
    Number.isFinite(order.subtotal) &&
    order.subtotal >= 0 &&
    Number.isFinite(order.deliveryFee) &&
    order.deliveryFee >= 0 &&
    Number.isFinite(order.totalAmount) &&
    order.totalAmount >= 0
  );
}

function assertSessionValid(token, isCurrent) {
  if (!token || !isCurrent() || token !== getToken()) {
    throw new Error('Your session changed. Please sign in again.');
  }
}

export async function loadSellerOrders({ signal, isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to manage seller orders.');
  const profile = await api.get('/auth/profile', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  if (!profile.data?.success || !profile.data.user?.role) {
    throw new Error('Unable to verify your seller account.');
  }
  if (profile.data.user.role !== 'seller' || profile.data.user.sellerApprovalStatus !== 'approved') {
    return { access: 'denied', orders: [] };
  }
  const { data } = await api.get('/orders/seller', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  if (
    data?.success !== true ||
    !Array.isArray(data.orders) ||
    data.orders.some(order => !isValidSellerOrder(order)) ||
    new Set(data.orders.map(order => order._id)).size !== data.orders.length
  ) {
    throw new Error('The server returned invalid seller orders. Please refresh.');
  }
  const orders = [...data.orders].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  return { access: 'approved', orders };
}

const inFlightUpdates = new Set();

export async function transitionSellerOrderStatus(
  orderId,
  currentStatus,
  nextStatus,
  { cancellationReason = '', isCurrent = () => true } = {},
) {
  const token = getToken();
  if (!token) throw new Error('Please sign in to update order status.');
  if (!orderId) throw new Error('Order identifier is missing.');
  if (!canSellerTransition(currentStatus, nextStatus)) {
    throw new Error(`Orders in ${statusLabel(currentStatus).toLowerCase()} status cannot move to ${statusLabel(nextStatus).toLowerCase()}.`);
  }

  const key = `${token}:${orderId}`;
  if (inFlightUpdates.has(key)) {
    throw new Error('An order status update is already in progress.');
  }
  inFlightUpdates.add(key);

  try {
    const latest = await api.get(`/orders/${encodeURIComponent(orderId)}`);
    assertSessionValid(token, isCurrent);
    const freshOrder = latest.data?.order;
    if (latest.data?.success !== true || !isValidSellerOrder(freshOrder)) {
      throw new Error('Unable to verify the latest order status. Please refresh.');
    }
    if (!canSellerTransition(freshOrder.orderStatus, nextStatus)) {
      throw new Error(`Order is now ${statusLabel(freshOrder.orderStatus).toLowerCase()} and cannot move to ${statusLabel(nextStatus).toLowerCase()}. Refresh your orders.`);
    }

    const payload = { status: nextStatus };
    const trimmedReason = typeof cancellationReason === 'string' ? cancellationReason.trim() : '';
    if (nextStatus === 'cancelled' && trimmedReason) {
      payload.cancellationReason = trimmedReason.slice(0, 200);
    }

    const { data } = await api.put(`/orders/${encodeURIComponent(freshOrder._id)}/status`, payload);
    assertSessionValid(token, isCurrent);
    if (data?.success !== true || !isValidSellerOrder(data.order) || data.order.orderStatus !== nextStatus) {
      throw new Error('The server did not confirm the status update. Refresh your orders before trying again.');
    }

    return {
      order: data.order,
      message: typeof data.message === 'string' && data.message.trim()
        ? data.message
        : `Order updated to ${statusLabel(nextStatus).toLowerCase()}.`,
    };
  } finally {
    inFlightUpdates.delete(key);
  }
}

export function filterSellerOrders(orders, { search = '', status = 'all' } = {}) {
  const query = search.trim().toLowerCase();
  return orders.filter(order => {
    if (status !== 'all' && order.orderStatus !== status) return false;
    if (!query) return true;
    const delivery = formatBuyerSafeDelivery(order);
    const matchesOrder = [order.orderId, delivery.recipientName, delivery.cityDistrictPostal, order.shippingAddress?.city, order.shippingAddress?.district]
      .some(value => typeof value === 'string' && value.toLowerCase().includes(query));
    if (matchesOrder) return true;
    return order.items.some(item => (
      (typeof item.name === 'string' && item.name.toLowerCase().includes(query)) ||
      (typeof item.productId === 'string' && item.productId.toLowerCase().includes(query))
    ));
  });
}
