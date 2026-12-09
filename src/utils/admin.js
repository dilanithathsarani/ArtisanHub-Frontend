import api from './api.js';
import { getToken } from './auth.js';

export function validateAdminDashboard(data) {
  const dashboard = data?.dashboard;
  const counts = [
    dashboard?.users?.total,
    dashboard?.users?.buyers,
    dashboard?.users?.sellers,
    dashboard?.users?.pendingSellers,
    dashboard?.categories?.total,
    dashboard?.products?.total,
    dashboard?.products?.pending,
    dashboard?.products?.approved,
    dashboard?.orders?.total,
    dashboard?.orders?.active,
    dashboard?.orders?.delivered,
    dashboard?.totalReviews,
  ];
  if (
    data?.success !== true ||
    counts.some(value => !Number.isInteger(value) || value < 0) ||
    !Number.isFinite(dashboard?.totalRevenue) ||
    dashboard.totalRevenue < 0 ||
    !Array.isArray(dashboard?.recentOrders)
  ) {
    throw new Error('The server returned an invalid admin dashboard. Please refresh.');
  }
  if (
    dashboard.recentOrders.some(
      order =>
        !order ||
        typeof order._id !== 'string' ||
        typeof order.orderStatus !== 'string' ||
        !Number.isFinite(order.totalAmount) ||
        order.totalAmount < 0,
    )
  ) {
    throw new Error('The server returned invalid recent orders. Please refresh.');
  }
  return dashboard;
}

export function createAuditEntry({ action, target = 'Marketplace', outcome, message, timestamp = new Date().toISOString() }) {
  return {
    id: `${timestamp}-${Math.random().toString(36).slice(2, 8)}`,
    action,
    target,
    outcome: outcome === 'error' ? 'error' : 'success',
    message,
    timestamp,
  };
}

export async function verifyAdminAccount({ signal, isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in with an administrator account.');
  const { data } = await api.get('/auth/profile', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  if (!data?.success || !data.user?.role) {
    throw new Error('Unable to verify your administrator account.');
  }
  if (data.user.role !== 'admin') {
    return { access: 'denied', user: data.user };
  }
  return { access: 'admin', user: data.user };
}

export async function loadAdminDashboard({ signal, isCurrent = () => true } = {}) {
  const token = getToken();
  const verification = await verifyAdminAccount({ signal, isCurrent });
  if (!verification) return null;
  if (verification.access !== 'admin') {
    return { access: 'denied', dashboard: null, user: verification.user };
  }
  const response = await api.get('/dashboard/admin', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  return {
    access: 'admin',
    user: verification.user,
    dashboard: validateAdminDashboard(response.data),
  };
}
