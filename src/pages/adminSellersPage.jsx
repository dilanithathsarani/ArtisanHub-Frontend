import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { formatOrderDate } from '../utils/orders';
import { createAuditEntry } from '../utils/admin';
import {
  SELLER_APPROVAL_STATUSES,
  filterAdminSellers,
  loadAdminSellers,
  updateSellerApprovalStatus,
} from '../utils/adminSellers';

const PAGE_SIZE = 10;

const APPROVAL_BADGE = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  rejected: 'border-red-200 bg-red-50 text-red-700',
  'not-applicable': 'border-stone-200 bg-stone-100 text-stone-700',
};

export default function AdminSellersPage() {
  const [state, setState] = useState({ loading: true, sellers: [] });
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState({ search: '', status: 'all' });
  const [page, setPage] = useState(1);
  const [updatingId, setUpdatingId] = useState('');
  const [confirmRejectId, setConfirmRejectId] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [auditLog, setAuditLog] = useState([]);

  const generation = useRef(0);
  const actionLock = useRef(false);

  const appendAudit = entry => {
    setAuditLog(previous => [createAuditEntry(entry), ...previous].slice(0, 15));
  };

  useEffect(() => {
    const controller = new AbortController();
    const current = ++generation.current;
    const token = getToken();
    let active = true;
    const isCurrent = () => active && generation.current === current && token === getToken();
    const invalidate = () => {
      ++generation.current;
      controller.abort();
      setState({ loading: true, sellers: [] });
      setPage(1);
      setConfirmRejectId('');
      setActionError('');
      setActionMessage('');
      setAuditLog([]);
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);

    loadAdminSellers({ signal: controller.signal, isCurrent })
      .then(result => {
        if (!isCurrent() || !result) return;
        setState({ loading: false, ...result });
        setAuditLog(previous => [
          createAuditEntry({
            action: 'Load seller applications',
            target: 'Seller directory',
            outcome: result.access === 'admin' ? 'success' : 'error',
            message: result.access === 'admin'
              ? `Loaded ${result.sellers.length} seller account(s).`
              : 'Blocked non-administrator account from viewing seller applications.',
          }),
          ...previous,
        ].slice(0, 15));
      })
      .catch(failure => {
        if (!isCurrent() || controller.signal.aborted) return;
        const message = getApiError(failure, failure.message || 'Unable to load seller applications.');
        setState({ loading: false, sellers: [], error: message });
        setAuditLog(previous => [
          createAuditEntry({
            action: 'Load seller applications',
            target: 'Seller directory',
            outcome: 'error',
            message,
          }),
          ...previous,
        ].slice(0, 15));
      });

    return () => {
      active = false;
      controller.abort();
      window.removeEventListener(AUTH_EVENT, invalidate);
      window.removeEventListener('storage', invalidate);
    };
  }, [revision]);

  const refresh = () => {
    setState(previous => ({ ...previous, loading: true, error: '' }));
    setConfirmRejectId('');
    setActionError('');
    setRevision(value => value + 1);
  };

  async function applyApproval(seller, nextStatus) {
    if (actionLock.current || state.access !== 'admin') return;
    actionLock.current = true;
    setUpdatingId(seller._id);
    setActionError('');
    setActionMessage('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();

    try {
      const result = await updateSellerApprovalStatus(seller._id, nextStatus, { isCurrent });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        sellers: previous.sellers.map(item => (
          item._id === seller._id ? { ...item, ...result.seller } : item
        )),
      }));
      setConfirmRejectId('');
      setActionMessage(`${seller.name}: ${result.message}`);
      appendAudit({
        action: nextStatus === 'approved' ? 'Approve seller' : 'Reject seller',
        target: seller.sellerProfile?.shopName || seller.name,
        outcome: 'success',
        message: `${result.message} (${seller.email || seller._id})`,
      });
    } catch (failure) {
      if (isCurrent()) {
        const message = getApiError(failure, failure.message || 'Unable to update seller approval.');
        setActionError(message);
        appendAudit({
          action: nextStatus === 'approved' ? 'Approve seller' : 'Reject seller',
          target: seller.sellerProfile?.shopName || seller.name,
          outcome: 'error',
          message,
        });
      }
    } finally {
      actionLock.current = false;
      setUpdatingId('');
    }
  }

  const pendingCount = state.sellers.filter(item => item.sellerApprovalStatus === 'pending').length;
  const approvedCount = state.sellers.filter(item => item.sellerApprovalStatus === 'approved').length;
  const rejectedCount = state.sellers.filter(item => item.sellerApprovalStatus === 'rejected').length;

  const filteredSellers = filterAdminSellers(state.sellers, filters);
  const totalPages = Math.max(1, Math.ceil(filteredSellers.length / PAGE_SIZE));
  const currentPage = Math.min(totalPages, Math.max(1, page));
  const pagedSellers = filteredSellers.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-[#70472c]">Seller applications</h1>
            <p className="mt-2 text-stone-600">Review artisan seller registrations and approve or reject shop access.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Admin dashboard
            </Link>
            <Link to="/admin/products" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Product moderation
            </Link>
            <Link to="/admin/orders" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              All orders
            </Link>
          </div>
        </div>

        <button
          type="button"
          disabled={state.loading}
          onClick={refresh}
          className="mb-6 underline disabled:opacity-50"
        >
          {state.loading ? 'Loading…' : state.error ? 'Retry loading' : 'Refresh sellers'}
        </button>

        {state.loading && <p role="status">Verifying administrator access and loading seller applications…</p>}
        {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}

        {state.access === 'denied' && (
          <section className="rounded-xl bg-[#f4eadb] p-6">
            <h2 className="text-xl font-semibold">Administrator access required</h2>
            <p className="my-3">Seller application review is restricted to administrator accounts.</p>
            <Link to="/" className="underline">Return to homepage</Link>
          </section>
        )}

        {state.access === 'admin' && (
          <div className="space-y-8">
            <section aria-label="Seller application counts" className="grid gap-4 sm:grid-cols-4">
              {[
                ['Total sellers', state.sellers.length],
                ['Pending review', pendingCount],
                ['Approved', approvedCount],
                ['Rejected', rejectedCount],
              ].map(([label, value]) => (
                <article key={label} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-5">
                  <h2 className="text-sm font-medium text-stone-600">{label}</h2>
                  <p className="mt-2 text-3xl font-semibold text-[#70472c]">{value}</p>
                </article>
              ))}
            </section>

            <section aria-labelledby="seller-review-heading">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
                <h2 id="seller-review-heading" className="font-serif text-2xl text-[#70472c]">Applications and seller accounts</h2>
                <p role="status" className="text-sm text-stone-600">
                  Showing {filteredSellers.length} of {state.sellers.length} seller(s)
                </p>
              </div>

              <div className="mb-6 grid gap-4 rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Search sellers
                  <input
                    type="search"
                    placeholder="Name, email, shop name, or city"
                    value={filters.search}
                    onChange={event => {
                      setFilters({ ...filters, search: event.target.value });
                      setPage(1);
                    }}
                    className="mt-1 block w-full rounded-lg border p-2.5 font-normal"
                  />
                </label>

                <label className="text-sm font-medium">
                  Approval status
                  <select
                    value={filters.status}
                    onChange={event => {
                      setFilters({ ...filters, status: event.target.value });
                      setPage(1);
                    }}
                    className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                  >
                    <option value="all">All statuses</option>
                    {SELLER_APPROVAL_STATUSES.map(status => (
                      <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>
                    ))}
                  </select>
                </label>
              </div>

              {actionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{actionError}</p>}
              {actionMessage && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{actionMessage}</p>}

              {state.sellers.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-6">No seller accounts are registered yet.</p>
              ) : filteredSellers.length === 0 ? (
                <div className="rounded-xl bg-stone-50 p-6">
                  <p>No seller accounts match your current filters.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setFilters({ search: '', status: 'all' });
                      setPage(1);
                    }}
                    className="mt-2 text-sm underline"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <>
                  <ul className="space-y-4">
                    {pagedSellers.map(seller => {
                      const profile = seller.sellerProfile || {};
                      const isBusy = updatingId === seller._id;
                      const confirmingReject = confirmRejectId === seller._id;
                      const locationText = [profile.city, profile.district, profile.country].filter(Boolean).join(', ');

                      return (
                        <li key={seller._id} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-5">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <h3 className="text-lg font-semibold text-stone-900">{seller.name}</h3>
                                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${APPROVAL_BADGE[seller.sellerApprovalStatus] || APPROVAL_BADGE['not-applicable']}`}>
                                  {seller.sellerApprovalStatus}
                                </span>
                                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${seller.isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-stone-300 bg-stone-100 text-stone-700'}`}>
                                  {seller.isActive ? 'Active' : 'Deactivated'}
                                </span>
                              </div>

                              <p className="text-sm text-stone-600">
                                {seller.email || 'Email unavailable'}
                                {seller.phone ? ` · ${seller.phone}` : ''}
                                {seller.createdAt ? ` · Joined ${formatOrderDate(seller.createdAt)}` : ''}
                              </p>

                              {profile.shopName ? (
                                <p className="text-sm text-stone-700">
                                  Shop: <strong>{profile.shopName}</strong>
                                  {profile.shopId ? ` (${profile.shopId})` : ''}
                                  {locationText ? ` · ${locationText}` : ''}
                                </p>
                              ) : (
                                <p className="text-xs text-stone-500">No shop profile created yet.</p>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              {seller.sellerApprovalStatus !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={isBusy || updatingId !== ''}
                                  onClick={() => applyApproval(seller, 'approved')}
                                  className="rounded-full bg-[#8b5e3c] px-4 py-2 text-sm font-medium text-white hover:bg-[#70472c] disabled:opacity-50"
                                >
                                  {isBusy ? 'Updating…' : 'Approve seller'}
                                </button>
                              )}

                              {seller.sellerApprovalStatus !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={isBusy || updatingId !== ''}
                                  onClick={() => setConfirmRejectId(confirmingReject ? '' : seller._id)}
                                  className="rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                >
                                  Reject seller
                                </button>
                              )}
                            </div>
                          </div>

                          {confirmingReject && (
                            <div role="region" aria-label={`Confirm rejecting ${seller.name}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                              <p>
                                Reject seller application for <strong>{seller.name}</strong>? Rejected sellers cannot manage shop profiles or publish products.
                              </p>
                              <div className="flex items-center gap-3">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => applyApproval(seller, 'rejected')}
                                  className="rounded-full bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
                                >
                                  {isBusy ? 'Rejecting…' : 'Confirm reject'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmRejectId('')}
                                  className="underline disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {totalPages > 1 && (
                    <nav aria-label="Seller application pages" className="mt-6 flex items-center gap-5">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() => setPage(currentPage - 1)}
                        className="underline disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <span>Page {currentPage} of {totalPages}</span>
                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() => setPage(currentPage + 1)}
                        className="underline disabled:opacity-50"
                      >
                        Next
                      </button>
                    </nav>
                  )}
                </>
              )}
            </section>

            <section aria-labelledby="seller-audit-heading">
              <h2 id="seller-audit-heading" className="mb-3 font-serif text-2xl text-[#70472c]">Review activity log</h2>
              {auditLog.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-5 text-sm text-stone-600">No review actions recorded in this session yet.</p>
              ) : (
                <ul className="divide-y divide-[#eadfd3] rounded-xl border border-[#eadfd3] bg-[#fffdf9] text-sm">
                  {auditLog.map(entry => (
                    <li key={entry.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                      <div>
                        <span className={`mr-2 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${entry.outcome === 'error' ? 'bg-red-50 text-red-700' : 'bg-emerald-50 text-emerald-800'}`}>
                          {entry.outcome === 'error' ? 'Failed' : 'Recorded'}
                        </span>
                        <span className="font-medium text-stone-900">{entry.action}</span>
                        <span className="text-stone-600"> ({entry.target}) — {entry.message}</span>
                      </div>
                      <time dateTime={entry.timestamp} className="text-xs text-stone-500">
                        {new Date(entry.timestamp).toLocaleTimeString('en-LK')}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </main>
      <Footer />
    </>
  );
}
