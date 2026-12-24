import api from './api.js';
import { getToken } from './auth.js';
import { verifyAdminAccount } from './admin.js';
import { ACTIVITY_STATUSES, activityDay, validateActivityFilters } from './sellerActivity.js';

export const ADMIN_ORDER_STATUSES = ACTIVITY_STATUSES;
export const ADMIN_ORDER_TRANSITIONS = {
  placed: ['confirmed', 'cancelled'],
  confirmed: ['processing', 'cancelled'],
  processing: ['shipped'],
  shipped: ['delivered'],
  delivered: [],
  cancelled: [],
};
const PAGE_SIZE = 10;

export function isValidAdminOrder(order) {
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

export async function loadAdminOrders({ status = '', signal, isCurrent = () => true } = {}) {
  const token = getToken();
  const verification = await verifyAdminAccount({ signal, isCurrent });
  if (!verification) return null;
  if (verification.access !== 'admin') {
    return { access: 'denied', orders: [] };
  }

  const params = status && status !== 'all' && ADMIN_ORDER_STATUSES.includes(status)
    ? { status }
    : undefined;
  const { data } = await api.get('/orders/admin/all', { params, signal });
  if (!isCurrent() || token !== getToken()) return null;

  if (
    data?.success !== true ||
    !Array.isArray(data.orders) ||
    data.orders.some(order => !isValidAdminOrder(order)) ||
    new Set(data.orders.map(order => order._id)).size !== data.orders.length
  ) {
    throw new Error('The server returned invalid marketplace orders. Please refresh.');
  }

  const orders = [...data.orders].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  return { access: 'admin', orders };
}

export async function loadAdminOrderDetail(orderId, { signal, isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in with an administrator account.');
  if (!orderId) throw new Error('Order identifier is missing.');
  const { data } = await api.get(`/orders/${encodeURIComponent(orderId)}`, { signal });
  if (!isCurrent() || token !== getToken()) {
    throw new Error('Your session changed. Please sign in again.');
  }
  if (data?.success !== true || !isValidAdminOrder(data.order)) {
    throw new Error('The server returned invalid order details.');
  }
  return data.order;
}

const inFlightAdminOrderUpdates = new Set();

export async function updateAdminOrderStatus(
  orderId,
  status,
  { cancellationReason = '', isCurrent = () => true } = {},
) {
  const token = getToken();
  if (!token) throw new Error('Please sign in with an administrator account.');
  if (!orderId) throw new Error('Order identifier is missing.');
  if (!ADMIN_ORDER_STATUSES.includes(status)) throw new Error('Choose a valid order status.');
  const key = `${token}:${orderId}`;
  if (inFlightAdminOrderUpdates.has(key)) throw new Error('An update for this order is already in progress.');
  inFlightAdminOrderUpdates.add(key);
  try {
    const payload = { status };
    if (status === 'cancelled' && cancellationReason.trim()) payload.cancellationReason = cancellationReason.trim().slice(0, 500);
    const { data } = await api.put(`/orders/admin/${encodeURIComponent(orderId)}/status`, payload);
    if (!isCurrent() || token !== getToken()) throw new Error('Your session changed. Please sign in again.');
    if (data?.success !== true || !isValidAdminOrder(data.order) || data.order.orderStatus !== status) {
      throw new Error('The server did not confirm the order status change. Refresh the order before retrying.');
    }
    return {
      order: data.order,
      message: typeof data.message === 'string' && data.message.trim()
        ? data.message
        : `Order ${status} successfully.`,
    };
  } finally {
    inFlightAdminOrderUpdates.delete(key);
  }
}

export function filterAdminOrders(orders, filters = {}, page = 1) {
  const { search = '', status = 'all', from = '', to = '' } = filters;
  const dateError = validateActivityFilters({ from, to, status });
  if (dateError) throw new Error(dateError);

  const query = search.trim().toLowerCase();
  let excludedDates = 0;

  const matches = orders.filter(order => {
    if (status !== 'all' && order.orderStatus !== status) return false;
    const day = activityDay(order.createdAt);
    if ((from || to) && !day) {
      excludedDates++;
      return false;
    }
    if ((from && day < from) || (to && day > to)) return false;
    if (!query) return true;

    const orderText = [
      order.orderId,
      order.buyer?.name,
      order.buyer?.email,
      order.seller?.name,
      order.seller?.email,
      order.shippingAddress?.fullName,
      order.shippingAddress?.city,
      order.shippingAddress?.district,
    ].some(value => typeof value === 'string' && value.toLowerCase().includes(query));

    if (orderText) return true;
    return order.items.some(item => (
      (typeof item.name === 'string' && item.name.toLowerCase().includes(query)) ||
      (typeof item.productId === 'string' && item.productId.toLowerCase().includes(query))
    ));
  }).sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));

  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const currentPage = Math.min(pages, Math.max(1, Number.isInteger(page) ? page : 1));
  return {
    orders: matches.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    total: matches.length,
    pages,
    page: currentPage,
    excludedDates,
  };
}
