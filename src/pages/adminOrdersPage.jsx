import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { formatCurrency } from '../utils/formatCurrency';
import { formatOrderDate, statusLabel } from '../utils/orders';
import { activityDay, validateActivityFilters } from '../utils/sellerActivity';
import { createAuditEntry } from '../utils/admin';
import {
  ADMIN_ORDER_STATUSES,
  ADMIN_ORDER_TRANSITIONS,
  filterAdminOrders,
  loadAdminOrderDetail,
  loadAdminOrders,
  updateAdminOrderStatus,
} from '../utils/adminOrders';

const DEFAULT_FILTERS = { search: '', status: 'all', from: '', to: '' };

const STATUS_BADGE = {
  placed: 'border-amber-200 bg-amber-50 text-amber-800',
  confirmed: 'border-sky-200 bg-sky-50 text-sky-800',
  processing: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  shipped: 'border-purple-200 bg-purple-50 text-purple-800',
  delivered: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  cancelled: 'border-red-200 bg-red-50 text-red-700',
};

export default function AdminOrdersPage() {
  const [state, setState] = useState({ loading: true, orders: [] });
  const [revision, setRevision] = useState(0);
  const [draft, setDraft] = useState(DEFAULT_FILTERS);
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [filterError, setFilterError] = useState('');
  const [page, setPage] = useState(1);
  const [expandedDetails, setExpandedDetails] = useState({});
  const [detailLoadingId, setDetailLoadingId] = useState('');
  const [detailError, setDetailError] = useState('');
  const [pendingAction, setPendingAction] = useState(null);
  const [cancellationReason, setCancellationReason] = useState('');
  const [statusUpdateId, setStatusUpdateId] = useState('');
  const [statusActionError, setStatusActionError] = useState('');
  const [auditLog, setAuditLog] = useState([]);

  const generation = useRef(0);
  const statusActionLock = useRef(false);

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
      setState({ loading: true, orders: [] });
      setPage(1);
      setExpandedDetails({});
      setDetailLoadingId('');
      setDetailError('');
      setPendingAction(null);
      setCancellationReason('');
      setStatusActionError('');
      setAuditLog([]);
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);

    loadAdminOrders({ signal: controller.signal, isCurrent })
      .then(result => {
        if (!isCurrent() || !result) return;
        setState({ loading: false, ...result });
        setAuditLog(previous => [
          createAuditEntry({
            action: 'Load marketplace orders',
            target: 'All orders',
            outcome: result.access === 'admin' ? 'success' : 'error',
            message: result.access === 'admin'
              ? `Loaded ${result.orders.length} marketplace order(s).`
              : 'Blocked non-administrator account from viewing marketplace orders.',
          }),
          ...previous,
        ].slice(0, 15));
      })
      .catch(failure => {
        if (!isCurrent() || controller.signal.aborted) return;
        const message = getApiError(failure, failure.message || 'Unable to load marketplace orders.');
        setState({ loading: false, orders: [], error: message });
        setAuditLog(previous => [
          createAuditEntry({
            action: 'Load marketplace orders',
            target: 'All orders',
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
    setExpandedDetails({});
    setDetailError('');
    setPendingAction(null);
    setCancellationReason('');
    setStatusActionError('');
    setPage(1);
    setRevision(value => value + 1);
  };

  function applyFilters(event) {
    event.preventDefault();
    const problem = validateActivityFilters({ from: draft.from, to: draft.to, status: draft.status });
    setFilterError(problem);
    if (!problem) {
      setFilters({ ...draft });
      setPage(1);
    }
  }

  function clearFilters() {
    setDraft(DEFAULT_FILTERS);
    setFilters(DEFAULT_FILTERS);
    setFilterError('');
    setPage(1);
  }

  async function toggleDetail(order) {
    if (expandedDetails[order._id]) {
      setExpandedDetails(previous => {
        const next = { ...previous };
        delete next[order._id];
        return next;
      });
      return;
    }
    if (detailLoadingId) return;
    setDetailLoadingId(order._id);
    setDetailError('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();

    try {
      const detail = await loadAdminOrderDetail(order._id, { isCurrent });
      if (!isCurrent()) return;
      setExpandedDetails(previous => ({ ...previous, [order._id]: detail }));
      appendAudit({
        action: 'Inspect order detail',
        target: order.orderId,
        outcome: 'success',
        message: `Loaded shipping and item snapshot for ${order.orderId}.`,
      });
    } catch (failure) {
      if (isCurrent()) {
        const message = getApiError(failure, failure.message || 'Unable to load order details.');
        setDetailError(message);
        appendAudit({
          action: 'Inspect order detail',
          target: order.orderId,
          outcome: 'error',
          message,
        });
      }
    } finally {
      setDetailLoadingId('');
    }
  }

  async function confirmStatusChange() {
    if (!pendingAction || statusActionLock.current || state.access !== 'admin') return;
    const { orderId, status } = pendingAction;
    const order = state.orders.find(item => item._id === orderId);
    if (!order || !ADMIN_ORDER_TRANSITIONS[order.orderStatus]?.includes(status)) {
      setStatusActionError('This order status has changed. Refresh the order before taking another action.');
      return;
    }
    statusActionLock.current = true;
    setStatusUpdateId(orderId);
    setStatusActionError('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();
    try {
      const result = await updateAdminOrderStatus(orderId, status, { cancellationReason, isCurrent });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        orders: previous.orders.map(item => item._id === orderId
          ? { ...item, ...result.order, buyer: item.buyer, seller: item.seller }
          : item),
      }));
      setExpandedDetails(previous => previous[orderId]
        ? { ...previous, [orderId]: { ...previous[orderId], ...result.order, buyer: previous[orderId].buyer, seller: previous[orderId].seller } }
        : previous);
      setPendingAction(null);
      setCancellationReason('');
      appendAudit({
        action: `Set order ${status}`,
        target: order.orderId,
        outcome: 'success',
        message: result.message,
      });
    } catch (failure) {
      if (isCurrent()) {
        const message = getApiError(failure, failure.message || 'Unable to update order status.');
        setStatusActionError(message);
        appendAudit({ action: `Set order ${status}`, target: order.orderId, outcome: 'error', message });
      }
    } finally {
      statusActionLock.current = false;
      setStatusUpdateId('');
    }
  }

  const result = state.access === 'admin' ? filterAdminOrders(state.orders, filters, page) : null;

  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-[#70472c]">Marketplace orders</h1>
            <p className="mt-2 text-stone-600">Inspect orders across all buyers and artisan shops with status, search, and date filters.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Admin dashboard
            </Link>
            <Link to="/admin/sellers" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Seller applications
            </Link>
            <Link to="/admin/products" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Product moderation
            </Link>
          </div>
        </div>

        <p className="mb-6 rounded-xl bg-[#f4eadb] p-4 text-sm text-stone-700">
          Administrators can apply valid order status transitions. Cancellation restores stock; marking a cash-on-delivery order delivered records payment as paid.
        </p>

        <button
          type="button"
          disabled={state.loading}
          onClick={refresh}
          className="mb-6 underline disabled:opacity-50"
        >
          {state.loading ? 'Loading…' : state.error ? 'Retry loading' : 'Refresh orders'}
        </button>

        {state.loading && <p role="status">Verifying administrator access and loading marketplace orders…</p>}
        {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}

        {state.access === 'denied' && (
          <section className="rounded-xl bg-[#f4eadb] p-6">
            <h2 className="text-xl font-semibold">Administrator access required</h2>
            <p className="my-3">Marketplace order management is restricted to administrator accounts.</p>
            <Link to="/" className="underline">Return to homepage</Link>
          </section>
        )}

        {result && (
          <div className="space-y-8">
            <section aria-labelledby="admin-orders-heading">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
                <h2 id="admin-orders-heading" className="font-serif text-2xl text-[#70472c]">All orders</h2>
                <p role="status" className="text-sm text-stone-600">
                  {result.total} matching order(s) · {filters.from || 'Any start date'} to {filters.to || 'Any end date'} · {filters.status === 'all' ? 'All statuses' : statusLabel(filters.status)}
                </p>
              </div>

              <form onSubmit={applyFilters} className="mb-6 grid gap-4 rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-sm font-medium">
                  Search
                  <input
                    type="search"
                    placeholder="Order ID, buyer, seller, or item"
                    value={draft.search}
                    onChange={event => setDraft({ ...draft, search: event.target.value })}
                    className="mt-1 block w-full rounded-lg border p-2.5 font-normal"
                  />
                </label>

                <label className="text-sm font-medium">
                  Order status
                  <select
                    value={draft.status}
                    onChange={event => setDraft({ ...draft, status: event.target.value })}
                    className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                  >
                    {ADMIN_ORDER_STATUSES.map(status => (
                      <option key={status} value={status}>
                        {status === 'all' ? 'All statuses' : statusLabel(status)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-sm font-medium">
                  Start date (SL)
                  <input
                    type="date"
                    value={draft.from}
                    onChange={event => setDraft({ ...draft, from: event.target.value })}
                    className="mt-1 block w-full rounded-lg border p-2.5 font-normal"
                  />
                </label>

                <label className="text-sm font-medium">
                  End date (SL)
                  <input
                    type="date"
                    value={draft.to}
                    onChange={event => setDraft({ ...draft, to: event.target.value })}
                    className="mt-1 block w-full rounded-lg border p-2.5 font-normal"
                  />
                </label>

                <div className="flex flex-wrap items-center gap-4 sm:col-span-2 lg:col-span-4">
                  <button type="submit" className="rounded-full bg-[#8b5e3c] px-5 py-2 text-sm font-medium text-white hover:bg-[#70472c]">
                    Apply filters
                  </button>
                  <button type="button" onClick={clearFilters} className="text-sm underline">
                    Clear filters
                  </button>
                </div>
              </form>

              {filterError && (
                <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
                  {filterError} Displayed orders still use the last valid filters.
                </p>
              )}

              {result.excludedDates > 0 && (
                <p className="mb-4 text-sm text-amber-800">
                  {result.excludedDates} order(s) were excluded because their placement dates are unavailable.
                </p>
              )}

              {detailError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{detailError}</p>}
              {statusActionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{statusActionError}</p>}

              {state.orders.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-6">No marketplace orders exist yet.</p>
              ) : result.total === 0 ? (
                <div className="rounded-xl bg-stone-50 p-6">
                  <p>No orders match your current filters.</p>
                  <button type="button" onClick={clearFilters} className="mt-2 text-sm underline">
                    Clear filters
                  </button>
                </div>
              ) : (
                <>
                  <ul className="space-y-4">
                    {result.orders.map(order => {
                      const detail = expandedDetails[order._id];
                      const isExpanded = Boolean(detail);
                      const isLoadingDetail = detailLoadingId === order._id;
                      const transitions = ADMIN_ORDER_TRANSITIONS[order.orderStatus] || [];
                      const isConfirmingStatus = pendingAction?.orderId === order._id;
                      const shipping = detail?.shippingAddress || order.shippingAddress;

                      return (
                        <li key={order._id} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-5">
                          <div className="flex flex-wrap items-start justify-between gap-4">
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap items-center gap-2.5">
                                <h3 className="text-lg font-semibold text-stone-900">{order.orderId}</h3>
                                <span className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_BADGE[order.orderStatus] || 'border-stone-200 bg-stone-100 text-stone-700'}`}>
                                  {statusLabel(order.orderStatus)}
                                </span>
                                <span className="rounded-full border border-[#eadfd3] bg-stone-50 px-2.5 py-0.5 text-xs text-stone-700">
                                  Payment: {order.paymentStatus || 'pending'} ({order.paymentMethod || 'N/A'})
                                </span>
                              </div>
                              <p className="text-sm text-stone-600">
                                Placed {activityDay(order.createdAt) || formatOrderDate(order.createdAt)}
                                {order.deliveredAt ? ` · Delivered ${formatOrderDate(order.deliveredAt)}` : ''}
                              </p>
                              <p className="text-sm text-stone-700">
                                Buyer: <strong>{order.buyer?.name || 'Buyer unavailable'}</strong>
                                {order.buyer?.email ? ` (${order.buyer.email})` : ''}
                                {' · '}
                                Seller: <strong>{order.seller?.name || 'Seller unavailable'}</strong>
                                {order.seller?.email ? ` (${order.seller.email})` : ''}
                              </p>
                            </div>

                            <div className="flex flex-col items-end gap-2">
                              <p className="text-lg font-semibold text-[#70472c]">{formatCurrency(order.totalAmount)}</p>
                              <p className="text-xs text-stone-500">
                                Items {formatCurrency(order.subtotal)} · Delivery {formatCurrency(order.deliveryFee)}
                              </p>
                              <button
                                type="button"
                                disabled={isLoadingDetail}
                                aria-expanded={isExpanded}
                                onClick={() => toggleDetail(order)}
                                className="rounded-full border border-[#d9c7b4] px-4 py-1.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb] disabled:opacity-50"
                              >
                                {isLoadingDetail ? 'Loading…' : isExpanded ? 'Hide details' : 'Inspect details'}
                              </button>
                            </div>
                          </div>

                          {transitions.length > 0 && (
                            <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[#eadfd3] pt-4">
                              <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-stone-500">Status actions</span>
                              {transitions.map(status => (
                                <button
                                  key={status}
                                  type="button"
                                  disabled={statusUpdateId !== '' || state.loading}
                                  onClick={() => { setPendingAction({ orderId: order._id, status }); setCancellationReason(''); setStatusActionError(''); }}
                                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${status === 'cancelled' ? 'border-red-200 text-red-700 hover:bg-red-50' : 'border-[#d9c7b4] text-[#70472c] hover:bg-[#f4eadb]'}`}
                                >
                                  {status === 'cancelled' ? 'Cancel order' : `Mark ${statusLabel(status).toLowerCase()}`}
                                </button>
                              ))}
                            </div>
                          )}

                          {isConfirmingStatus && (
                            <div role="region" aria-label={`Confirm order ${pendingAction.status}`} className="mt-4 space-y-3 rounded-xl border border-[#d9c7b4] bg-[#f4eadb] p-4 text-sm text-stone-800">
                              <p>Change <strong>{order.orderId}</strong> from {statusLabel(order.orderStatus)} to {statusLabel(pendingAction.status)}?</p>
                              {pendingAction.status === 'cancelled' && <label className="block font-medium">Cancellation reason (optional)<textarea value={cancellationReason} maxLength={500} rows={2} onChange={event => setCancellationReason(event.target.value)} className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal" /></label>}
                              {pendingAction.status === 'delivered' && <p className="text-xs text-stone-600">For cash on delivery, this also marks payment as paid.</p>}
                              <div className="flex flex-wrap gap-3">
                                <button type="button" disabled={statusUpdateId !== ''} onClick={confirmStatusChange} className="rounded-full bg-[#8b5e3c] px-4 py-2 font-medium text-white disabled:opacity-50">{statusUpdateId === order._id ? 'Saving…' : 'Confirm status change'}</button>
                                <button type="button" disabled={statusUpdateId !== ''} onClick={() => { setPendingAction(null); setCancellationReason(''); }} className="underline disabled:opacity-50">Cancel</button>
                              </div>
                            </div>
                          )}

                          {isExpanded && (
                            <div className="mt-4 grid gap-5 border-t border-[#eadfd3] pt-4 md:grid-cols-3">
                              <div className="md:col-span-2">
                                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
                                  Items ({detail.items.length})
                                </h4>
                                <ul className="divide-y divide-[#eadfd3] rounded-xl border border-[#eadfd3] bg-white text-sm">
                                  {detail.items.map((item, idx) => (
                                    <li key={`${detail._id}-${item.product || item.productId || idx}`} className="flex items-center justify-between gap-3 p-3">
                                      <div>
                                        <p className="font-medium text-stone-900">{item.name}</p>
                                        <p className="text-xs text-stone-500">
                                          {item.productId ? `${item.productId} · ` : ''}
                                          {item.quantity} × {formatCurrency(item.price)}
                                        </p>
                                      </div>
                                      <span className="font-semibold">{formatCurrency(item.subtotal)}</span>
                                    </li>
                                  ))}
                                </ul>
                              </div>

                              <div>
                                <h4 className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
                                  Shipping summary
                                </h4>
                                {shipping ? (
                                  <div className="space-y-1 rounded-xl border border-[#eadfd3] bg-white p-3.5 text-sm text-stone-700">
                                    <p className="font-medium text-stone-900">{shipping.fullName}</p>
                                    {shipping.phone && <p>Phone: {shipping.phone}</p>}
                                    {shipping.addressLine1 && <p>{shipping.addressLine1}</p>}
                                    {shipping.addressLine2 && <p>{shipping.addressLine2}</p>}
                                    <p>{[shipping.city, shipping.district, shipping.postalCode].filter(Boolean).join(', ')}</p>
                                    {shipping.country && <p>{shipping.country}</p>}
                                  </div>
                                ) : (
                                  <p className="text-sm text-stone-500">Shipping details unavailable.</p>
                                )}

                                {detail.orderStatus === 'cancelled' && detail.cancellationReason && (
                                  <p role="note" className="mt-3 rounded-lg bg-red-50 p-3 text-xs text-red-700">
                                    Cancellation reason: {detail.cancellationReason}
                                  </p>
                                )}
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  {result.pages > 1 && (
                    <nav aria-label="Marketplace order pages" className="mt-6 flex items-center gap-5">
                      <button
                        type="button"
                        disabled={result.page <= 1}
                        onClick={() => setPage(result.page - 1)}
                        className="underline disabled:opacity-50"
                      >
                        Previous
                      </button>
                      <span>Page {result.page} of {result.pages}</span>
                      <button
                        type="button"
                        disabled={result.page >= result.pages}
                        onClick={() => setPage(result.page + 1)}
                        className="underline disabled:opacity-50"
                      >
                        Next
                      </button>
                    </nav>
                  )}
                </>
              )}
            </section>

            <section aria-labelledby="orders-audit-heading">
              <h2 id="orders-audit-heading" className="mb-3 font-serif text-2xl text-[#70472c]">Oversight activity log</h2>
              {auditLog.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-5 text-sm text-stone-600">No actions recorded in this session yet.</p>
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
