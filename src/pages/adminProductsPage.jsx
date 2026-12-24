import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { formatCurrency } from '../utils/formatCurrency';
import { isSafeImageUrl } from '../utils/sellerProducts';
import { createAuditEntry } from '../utils/admin';
import {
  ADMIN_PRODUCT_STATUSES,
  loadAdminProducts,
  reviewAdminProduct,
  updateAdminProductAvailability,
} from '../utils/adminProducts';

const STATUS_BADGE = {
  approved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  rejected: 'border-red-200 bg-red-50 text-red-700',
  draft: 'border-stone-200 bg-stone-100 text-stone-700',
};

export default function AdminProductsPage() {
  const [state, setState] = useState({
    loading: true,
    products: [],
    categories: [],
    pagination: { currentPage: 1, totalPages: 1, totalProducts: 0 },
  });
  const [filters, setFilters] = useState({ status: '', category: '', page: 1 });
  const [revision, setRevision] = useState(0);
  const [updatingId, setUpdatingId] = useState('');
  const [availabilityTargetId, setAvailabilityTargetId] = useState('');
  const [rejectTargetId, setRejectTargetId] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reasonError, setReasonError] = useState('');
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
      setState({
        loading: true,
        products: [],
        categories: [],
        pagination: { currentPage: 1, totalPages: 1, totalProducts: 0 },
      });
      setRejectTargetId('');
      setAvailabilityTargetId('');
      setRejectionReason('');
      setReasonError('');
      setActionError('');
      setActionMessage('');
      setAuditLog([]);
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);

    loadAdminProducts({
      status: filters.status,
      category: filters.category,
      page: filters.page,
      signal: controller.signal,
      isCurrent,
    })
      .then(result => {
        if (!isCurrent() || !result) return;
        setState({ loading: false, ...result });
        setAuditLog(previous => [
          createAuditEntry({
            action: 'Load moderation queue',
            target: 'Product catalog',
            outcome: result.access === 'admin' ? 'success' : 'error',
            message: result.access === 'admin'
              ? `Loaded ${result.products.length} product(s) (page ${result.pagination.currentPage} of ${result.pagination.totalPages}).`
              : 'Blocked non-administrator account from viewing admin product moderation.',
          }),
          ...previous,
        ].slice(0, 15));
      })
      .catch(failure => {
        if (!isCurrent() || controller.signal.aborted) return;
        const message = getApiError(failure, failure.message || 'Unable to load products for moderation.');
        setState(previous => ({ ...previous, loading: false, products: [], error: message }));
        setAuditLog(previous => [
          createAuditEntry({
            action: 'Load moderation queue',
            target: 'Product catalog',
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
  }, [filters.status, filters.category, filters.page, revision]);

  const refresh = () => {
    setState(previous => ({ ...previous, loading: true, error: '' }));
    setRejectTargetId('');
    setAvailabilityTargetId('');
    setRejectionReason('');
    setReasonError('');
    setActionError('');
    setRevision(value => value + 1);
  };

  async function applyReview(product, nextStatus, reason = '') {
    if (actionLock.current || state.access !== 'admin') return;
    if (nextStatus === 'rejected' && !reason.trim()) {
      setReasonError('Enter a clear rejection reason for the seller.');
      return;
    }

    actionLock.current = true;
    setUpdatingId(product._id);
    setReasonError('');
    setActionError('');
    setActionMessage('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();

    try {
      const result = await reviewAdminProduct(product._id, nextStatus, {
        rejectionReason: reason,
        isCurrent,
      });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        products: previous.products.map(item => (
          item._id === product._id
            ? { ...item, ...result.product, category: item.category, seller: item.seller }
            : item
        )),
      }));
      setRejectTargetId('');
      setRejectionReason('');
      setActionMessage(`${product.name}: ${result.message}`);
      appendAudit({
        action: nextStatus === 'approved' ? 'Approve product' : 'Reject product',
        target: product.productId ? `${product.name} (${product.productId})` : product.name,
        outcome: 'success',
        message: nextStatus === 'rejected'
          ? `${result.message} — Reason: ${result.product.rejectionReason}`
          : result.message,
      });
    } catch (failure) {
      if (isCurrent()) {
        const message = getApiError(failure, failure.message || 'Unable to review product.');
        setActionError(message);
        appendAudit({
          action: nextStatus === 'approved' ? 'Approve product' : 'Reject product',
          target: product.productId ? `${product.name} (${product.productId})` : product.name,
          outcome: 'error',
          message,
        });
      }
    } finally {
      actionLock.current = false;
      setUpdatingId('');
    }
  }

  async function applyAvailability(product, isActive) {
    if (actionLock.current || state.access !== 'admin') return;
    actionLock.current = true;
    setUpdatingId(product._id);
    setActionError('');
    setActionMessage('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();
    try {
      const result = await updateAdminProductAvailability(product._id, isActive, { isCurrent });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        products: previous.products.map(item => item._id === product._id
          ? { ...item, ...result.product, category: item.category, seller: item.seller }
          : item),
      }));
      setAvailabilityTargetId('');
      setActionMessage(`${product.name}: ${result.message}`);
      appendAudit({
        action: isActive ? 'Activate product' : 'Deactivate product',
        target: product.productId ? `${product.name} (${product.productId})` : product.name,
        outcome: 'success',
        message: result.message,
      });
    } catch (failure) {
      if (isCurrent()) {
        const message = getApiError(failure, failure.message || 'Unable to update product availability.');
        setActionError(message);
        appendAudit({
          action: isActive ? 'Activate product' : 'Deactivate product',
          target: product.productId ? `${product.name} (${product.productId})` : product.name,
          outcome: 'error',
          message,
        });
      }
    } finally {
      actionLock.current = false;
      setUpdatingId('');
    }
  }

  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-[#70472c]">Product moderation</h1>
            <p className="mt-2 text-stone-600">Review seller submissions, approve listings for the storefront, or reject with guidance.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Admin dashboard
            </Link>
            <Link to="/admin/sellers" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Seller applications
            </Link>
            <Link to="/admin/orders" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              All orders
            </Link>
          </div>
        </div>

        <p className="mb-6 rounded-xl bg-[#f4eadb] p-4 text-sm text-stone-700">
          Administrators control both product approval and storefront availability. Only approved products can be activated.
        </p>

        <button
          type="button"
          disabled={state.loading}
          onClick={refresh}
          className="mb-6 underline disabled:opacity-50"
        >
          {state.loading ? 'Loading…' : state.error ? 'Retry loading' : 'Refresh products'}
        </button>

        {state.loading && <p role="status">Verifying administrator access and loading product moderation queue…</p>}
        {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}

        {state.access === 'denied' && (
          <section className="rounded-xl bg-[#f4eadb] p-6">
            <h2 className="text-xl font-semibold">Administrator access required</h2>
            <p className="my-3">Product moderation is restricted to administrator accounts.</p>
            <Link to="/" className="underline">Return to homepage</Link>
          </section>
        )}

        {state.access === 'admin' && (
          <div className="space-y-8">
            <section aria-labelledby="moderation-queue-heading">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
                <h2 id="moderation-queue-heading" className="font-serif text-2xl text-[#70472c]">Marketplace listings</h2>
                <p role="status" className="text-sm text-stone-600">
                  {state.pagination.totalProducts} matching product(s)
                </p>
              </div>

              <div className="mb-6 grid gap-4 rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Moderation status
                  <select
                    value={filters.status}
                    onChange={event => setFilters({ ...filters, status: event.target.value, page: 1 })}
                    className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                  >
                    <option value="">All statuses</option>
                    {ADMIN_PRODUCT_STATUSES.map(status => (
                      <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium">
                  Category
                  <select
                    value={filters.category}
                    onChange={event => setFilters({ ...filters, category: event.target.value, page: 1 })}
                    className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                  >
                    <option value="">All categories</option>
                    {state.categories.map(category => (
                      <option key={category._id} value={category._id}>{category.name}</option>
                    ))}
                  </select>
                </label>
              </div>

              {actionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{actionError}</p>}
              {actionMessage && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{actionMessage}</p>}

              {state.products.length === 0 ? (
                <div className="rounded-xl bg-stone-50 p-6">
                  <p>No products match the selected filters.</p>
                  {(filters.status || filters.category) && (
                    <button
                      type="button"
                      onClick={() => setFilters({ status: '', category: '', page: 1 })}
                      className="mt-2 text-sm underline"
                    >
                      Clear filters
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <ul className="space-y-4">
                    {state.products.map(product => {
                      const thumb = Array.isArray(product.images) ? product.images.find(isSafeImageUrl) : '';
                      const isBusy = updatingId === product._id;
                      const confirmingReject = rejectTargetId === product._id;
                      const confirmingAvailability = availabilityTargetId === product._id;
                      const nextAvailability = !product.isActive;

                      return (
                        <li key={product._id} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-5">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="flex min-w-0 flex-1 gap-4">
                              {thumb ? (
                                <img
                                  src={thumb}
                                  alt={product.name}
                                  className="h-20 w-20 shrink-0 rounded-xl border border-[#eadfd3] object-cover"
                                />
                              ) : (
                                <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-[#f4eadb] text-xs text-stone-500">
                                  No image
                                </div>
                              )}

                              <div className="min-w-0 flex-1 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <h3 className="text-lg font-semibold text-stone-900">{product.name}</h3>
                                  {product.productId && (
                                    <span className="text-xs text-stone-500">{product.productId}</span>
                                  )}
                                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium capitalize ${STATUS_BADGE[product.status] || STATUS_BADGE.draft}`}>
                                    {product.status}
                                  </span>
                                  <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${product.isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-stone-300 bg-stone-100 text-stone-700'}`}>
                                    {product.isActive ? 'Seller: Active' : 'Seller: Inactive'}
                                  </span>
                                </div>

                                <p className="text-sm text-stone-600 line-clamp-2">{product.description}</p>

                                <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                                  <span className="font-semibold text-[#70472c]">{formatCurrency(product.price)}</span>
                                  <span className="text-stone-700">{product.stock} in stock</span>
                                  {product.category?.name && <span className="text-stone-600">Category: {product.category.name}</span>}
                                  {product.seller && (
                                    <span className="text-stone-600">
                                      Seller: {product.seller.sellerProfile?.shopName || product.seller.name || 'Seller'}
                                      {product.seller.email ? ` (${product.seller.email})` : ''}
                                    </span>
                                  )}
                                </div>

                                {product.status === 'rejected' && product.rejectionReason && (
                                  <p role="note" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                                    Rejection reason: {product.rejectionReason}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                              {product.status !== 'approved' && (
                                <button
                                  type="button"
                                  disabled={isBusy || updatingId !== ''}
                                  onClick={() => applyReview(product, 'approved')}
                                  className="rounded-full bg-[#8b5e3c] px-4 py-2 text-sm font-medium text-white hover:bg-[#70472c] disabled:opacity-50"
                                >
                                  {isBusy ? 'Saving…' : 'Approve product'}
                                </button>
                              )}

                              {product.status !== 'rejected' && (
                                <button
                                  type="button"
                                  disabled={isBusy || updatingId !== ''}
                                  onClick={() => {
                                    setAvailabilityTargetId('');
                                    setRejectTargetId(confirmingReject ? '' : product._id);
                                    setRejectionReason('');
                                    setReasonError('');
                                  }}
                                  className="rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                                >
                                  Reject product
                                </button>
                              )}
                              {product.isActive || product.status === 'approved' ? (
                                <button
                                  type="button"
                                  disabled={isBusy || updatingId !== ''}
                                  onClick={() => {
                                    setRejectTargetId('');
                                    setAvailabilityTargetId(confirmingAvailability ? '' : product._id);
                                  }}
                                  className="rounded-full border border-[#d9c7b4] px-4 py-2 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb] disabled:opacity-50"
                                >
                                  {product.isActive ? 'Deactivate' : 'Activate'}
                                </button>
                              ) : (
                                <span className="text-xs text-stone-500">Approve before activating</span>
                              )}
                            </div>
                          </div>

                          {confirmingReject && (
                            <div role="region" aria-label={`Reject ${product.name}`} className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                              <p>
                                Reject <strong>{product.name}</strong>? It will be hidden from buyers until the seller updates and resubmits it.
                              </p>
                              <label className="block font-medium">
                                Rejection reason *
                                <textarea
                                  rows={2}
                                  maxLength={500}
                                  placeholder="Explain what needs to be updated (e.g. unclear product photo or incomplete materials)."
                                  value={rejectionReason}
                                  aria-invalid={Boolean(reasonError)}
                                  onChange={event => setRejectionReason(event.target.value)}
                                  className="mt-1 block w-full rounded-lg border border-red-200 bg-white p-2.5 text-stone-800 font-normal"
                                />
                              </label>
                              {reasonError && <p role="alert" className="text-red-700">{reasonError}</p>}
                              <div className="flex flex-wrap items-center gap-3">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => applyReview(product, 'rejected', rejectionReason)}
                                  className="rounded-full bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
                                >
                                  {isBusy ? 'Rejecting…' : 'Confirm reject'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setRejectTargetId('');
                                    setRejectionReason('');
                                    setReasonError('');
                                  }}
                                  className="underline disabled:opacity-50"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          )}
                          {confirmingAvailability && (
                            <div role="region" aria-label={`Confirm ${nextAvailability ? 'activating' : 'deactivating'} ${product.name}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d9c7b4] bg-[#f4eadb] p-4 text-sm text-stone-800">
                              <p>{nextAvailability ? 'Activate' : 'Deactivate'} <strong>{product.name}</strong>? {nextAvailability ? 'This approved listing will be visible to buyers.' : 'Buyers will no longer see this listing.'}</p>
                              <div className="flex items-center gap-3">
                                <button type="button" disabled={isBusy} onClick={() => applyAvailability(product, nextAvailability)} className="rounded-full bg-[#8b5e3c] px-4 py-2 font-medium text-white disabled:opacity-50">{isBusy ? 'Saving…' : `Confirm ${nextAvailability ? 'activate' : 'deactivate'}`}</button>
                                <button type="button" disabled={isBusy} onClick={() => setAvailabilityTargetId('')} className="underline disabled:opacity-50">Cancel</button>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {state.pagination.totalPages > 1 && (
                    <nav aria-label="Product moderation pages" className="mt-6 flex items-center gap-5">
                      <button
                        type="button"
                        disabled={state.pagination.currentPage <= 1 || state.loading}
                        onClick={() => setFilters({ ...filters, page: state.pagination.currentPage - 1 })}
                        className="underline disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <span>Page {state.pagination.currentPage} of {state.pagination.totalPages}</span>
                      <button
                        type="button"
                        disabled={state.pagination.currentPage >= state.pagination.totalPages || state.loading}
                        onClick={() => setFilters({ ...filters, page: state.pagination.currentPage + 1 })}
                        className="underline disabled:opacity-50"
                      >
                        Next
                      </button>
                    </nav>
                  )}
                </>
              )}
            </section>

            <section aria-labelledby="product-audit-heading">
              <h2 id="product-audit-heading" className="mb-3 font-serif text-2xl text-[#70472c]">Moderation activity log</h2>
              {auditLog.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-5 text-sm text-stone-600">No moderation actions recorded in this session yet.</p>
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
