import api from './api.js';
import { getToken } from './auth.js';
import { verifyAdminAccount } from './admin.js';

export const SELLER_APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];
const ALL_SELLER_STATUSES = ['not-applicable', ...SELLER_APPROVAL_STATUSES];

export function isValidAdminSeller(user) {
  return Boolean(
    user &&
    typeof user._id === 'string' &&
    typeof user.name === 'string' &&
    user.role === 'seller' &&
    typeof user.isActive === 'boolean' &&
    ALL_SELLER_STATUSES.includes(user.sellerApprovalStatus)
  );
}

function assertSessionValid(token, isCurrent) {
  if (!token || !isCurrent() || token !== getToken()) {
    throw new Error('Your session changed. Please sign in again.');
  }
}

export async function loadAdminSellers({ signal, isCurrent = () => true } = {}) {
  const token = getToken();
  const verification = await verifyAdminAccount({ signal, isCurrent });
  if (!verification) return null;
  if (verification.access !== 'admin') {
    return { access: 'denied', sellers: [] };
  }
  const { data } = await api.get('/admin/users', { signal });
  if (!isCurrent() || token !== getToken()) return null;
  if (data?.success !== true || !Array.isArray(data.users)) {
    throw new Error('The server returned an invalid user list. Please refresh.');
  }
  const sellers = data.users.filter(user => user?.role === 'seller');
  if (
    sellers.some(seller => !isValidAdminSeller(seller)) ||
    new Set(sellers.map(seller => seller._id)).size !== sellers.length
  ) {
    throw new Error('The server returned invalid seller applications. Please refresh.');
  }
  sellers.sort((a, b) => {
    const aPending = a.sellerApprovalStatus === 'pending' ? 0 : 1;
    const bPending = b.sellerApprovalStatus === 'pending' ? 0 : 1;
    if (aPending !== bPending) return aPending - bPending;
    return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
  });
  return { access: 'admin', sellers };
}

const inFlightApprovals = new Set();

export async function updateSellerApprovalStatus(sellerId, status, { isCurrent = () => true } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please sign in with an administrator account.');
  if (!sellerId) throw new Error('Seller identifier is missing.');
  if (!['approved', 'rejected'].includes(status)) {
    throw new Error('Seller approval status must be approved or rejected.');
  }

  const key = `${token}:${sellerId}`;
  if (inFlightApprovals.has(key)) {
    throw new Error('A seller review update is already in progress.');
  }
  inFlightApprovals.add(key);

  try {
    const { data } = await api.put(`/admin/sellers/${encodeURIComponent(sellerId)}/approval`, { status });
    assertSessionValid(token, isCurrent);
    if (
      data?.success !== true ||
      !isValidAdminSeller(data.seller) ||
      data.seller.sellerApprovalStatus !== status
    ) {
      throw new Error('The server did not confirm the seller status update. Refresh and check the list.');
    }
    return {
      seller: data.seller,
      message: typeof data.message === 'string' && data.message.trim()
        ? data.message
        : `Seller ${status} successfully.`,
    };
  } finally {
    inFlightApprovals.delete(key);
  }
}

export function filterAdminSellers(sellers, { search = '', status = 'all' } = {}) {
  const query = search.trim().toLowerCase();
  return sellers.filter(seller => {
    if (status !== 'all' && seller.sellerApprovalStatus !== status) return false;
    if (!query) return true;
    const profile = seller.sellerProfile || {};
    return [
      seller.name,
      seller.email,
      seller.phone,
      profile.shopName,
      profile.shopId,
      profile.city,
      profile.district,
    ].some(value => typeof value === 'string' && value.toLowerCase().includes(query));
  });
}
