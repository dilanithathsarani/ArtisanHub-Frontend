import api from './api.js';
import { getToken } from './auth.js';
import { verifyAdminAccount } from './admin.js';

export const ADMIN_USER_ROLES = ['buyer', 'seller', 'admin'];
export const ADMIN_ACCOUNT_STATES = ['active', 'deactivated'];

export function isValidAdminUser(user) {
  return Boolean(
    user && typeof user._id === 'string' && typeof user.name === 'string' &&
    ADMIN_USER_ROLES.includes(user.role) && typeof user.isActive === 'boolean' &&
    (user.email === undefined || typeof user.email === 'string') &&
    (user.createdAt === undefined || typeof user.createdAt === 'string') &&
    (user.role !== 'seller' || ['not-applicable', 'pending', 'approved', 'rejected'].includes(user.sellerApprovalStatus))
  );
}

export async function loadAdminUsers({ signal, isCurrent = () => true } = {}) {
  const token = getToken();
  const verification = await verifyAdminAccount({ signal, isCurrent });
  if (!verification) return null;
  if (verification.access !== 'admin') return { access: 'denied', users: [] };
  const { data } = await api.get('/admin/users', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  if (data?.success !== true || !Array.isArray(data.users) || data.users.some(user => !isValidAdminUser(user)) ||
      new Set(data.users.map(user => user._id)).size !== data.users.length) {
    throw new Error('The server returned an invalid user list. Please refresh.');
  }
  return { access: 'admin', users: [...data.users].sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0)) };
}

export function filterAdminUsers(users, { search = '', role = 'all', state = 'all' } = {}) {
  const query = search.trim().toLowerCase();
  return users.filter(user => {
    if (role !== 'all' && user.role !== role) return false;
    if (state !== 'all' && (user.isActive ? 'active' : 'deactivated') !== state) return false;
    return !query || [user.name, user.email, user.phone, user._id, user.sellerProfile?.shopName]
      .some(value => typeof value === 'string' && value.toLowerCase().includes(query));
  });
}
