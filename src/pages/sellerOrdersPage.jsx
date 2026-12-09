import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { formatCurrency } from '../utils/formatCurrency';
import { formatOrderDate, statusLabel } from '../utils/orders';
import { isSafeImageUrl } from '../utils/sellerProducts';
import {
  SELLER_ORDER_STATUSES,
  filterSellerOrders,
  formatBuyerSafeDelivery,
  getAllowedSellerTransitions,
  loadSellerOrders,
  transitionSellerOrderStatus,
} from '../utils/sellerOrders';

const PAGE_SIZE = 10;

const STATUS_BADGE = {
  placed: 'border-amber-200 bg-amber-50 text-amber-800',
  confirmed: 'border-sky-200 bg-sky-50 text-sky-800',
  processing: 'border-indigo-200 bg-indigo-50 text-indigo-800',
  shipped: 'border-purple-200 bg-purple-50 text-purple-800',
  delivered: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  cancelled: 'border-red-200 bg-red-50 text-red-700',
};

const TRANSITION_LABELS = {
  confirmed: 'Confirm order',
  processing: 'Start processing',
  shipped: 'Mark as shipped',
  delivered: 'Mark as delivered',
  cancelled: 'Cancel order',
};

export default function SellerOrdersPage() {
  const [state, setState] = useState({ loading: true, orders: [] });
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState({ search: '', status: 'all' });
  const [page, setPage] = useState(1);
  const [updatingId, setUpdatingId] = useState('');
  const [pendingConfirm, setPendingConfirm] = useState(null);
  const [cancelReason, setCancelReason] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const generation = useRef(0);
  const actionLock = useRef(false);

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
      setPendingConfirm(null);
      setCancelReason('');
      setActionError('');
      setActionMessage('');
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);

    loadSellerOrders({ signal: controller.signal, isCurrent })
      .then(result => {
        if (isCurrent() && result) {
          setState({ loading: false, ...result });
        }
      })
      .catch(failure => {
        if (isCurrent() && !controller.signal.aborted) {
          setState({
            loading: false,
            orders: [],
            error: getApiError(failure, failure.message || 'Unable to load seller orders.'),
          });
        }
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
    setPendingConfirm(null);
    setCancelReason('');
    setActionError('');
    setRevision(value => value + 1);
  };

  async function applyTransition(order, nextStatus, reason = '') {
    if (actionLock.current || state.access !== 'approved') return;
    actionLock.current = true;
    setUpdatingId(order._id);
    setActionError('');
    setActionMessage('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();

    try {
      const result = await transitionSellerOrderStatus(order._id, order.orderStatus, nextStatus, {
        cancellationReason: reason,
        isCurrent,
      });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        orders: previous.orders.map(item => (
          item._id === order._id ? { ...item, ...result.order, buyer: item.buyer } : item
        )),
      }));
      setPendingConfirm(null);
      setCancelReason('');
      setActionMessage(`${order.orderId}: ${result.message}`);
    } catch (failure) {
      if (isCurrent()) {
        setActionError(getApiError(failure, failure.message || 'Unable to update order status.'));
      }
    } finally {
      actionLock.current = false;
      setUpdatingId('');
    }
  }

  function handleTransitionClick(order, nextStatus) {
    setActionError('');
    setActionMessage('');
    if (nextStatus === 'cancelled' || nextStatus === 'delivered') {
      setCancelReason('');
      setPendingConfirm({ orderId: order._id, nextStatus });
      return;
    }
    applyTransition(order, nextStatus);
  }

  const filteredOrders = filterSellerOrders(state.orders, filters);
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / PAGE_SIZE));
  const currentPage = Math.min(totalPages, Math.max(1, page));
  const pagedOrders = filteredOrders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-[#70472c]">Seller orders</h1>
            <p className="mt-2 text-stone-600">
              Review seller-owned order items, buyer-safe delivery details, and advance eligible order stages.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/seller/dashboard" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Seller dashboard
            </Link>
            <Link to="/seller/products" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Manage products
            </Link>
            <Link to="/seller" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Manage shop profile
            </Link>
          </div>
        </div>

        <p className="mb-6 rounded-xl bg-[#f4eadb] p-4 text-sm text-stone-700">
          Status updates appear in the buyer&apos;s My Orders view right away. Automated email or push notifications on order updates are not yet supported by the backend API.
        </p>

        <button
          type="button"
          disabled={state.loading}
          onClick={refresh}
          className="mb-6 underline disabled:opacity-50"
        >
          {state.loading ? 'Loading…' : state.error ? 'Retry loading' : 'Refresh orders'}
        </button>

        {state.loading && <p role="status">Loading seller orders…</p>}
        {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}

        {state.access === 'denied' && (
          <section className="rounded-xl bg-[#f4eadb] p-6">
            <h2 className="text-xl font-semibold">Approved seller access required</h2>
            <p className="my-3">Seller order management is available only to approved seller accounts.</p>
            <Link to="/seller" className="underline">Check your application status</Link>
          </section>
        )}

        {state.access === 'approved' && (
          <section aria-labelledby="orders-list-heading">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
              <h2 id="orders-list-heading" className="font-serif text-2xl text-[#70472c]">Incoming and fulfilled orders</h2>
              <p role="status" className="text-sm text-stone-600">
                Showing {filteredOrders.length} of {state.orders.length} order(s)
              </p>
            </div>

            <div className="mb-6 grid gap-4 rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Search orders
                <input
                  type="search"
                  placeholder="Order ID, recipient, city, or item"
                  value={filters.search}
                  onChange={event => {
                    setFilters({ ...filters, search: event.target.value });
                    setPage(1);
                  }}
                  className="mt-1 block w-full rounded-lg border p-2.5 font-normal"
                />
              </label>

              <label className="text-sm font-medium">
                Order status
                <select
                  value={filters.status}
                  onChange={event => {
                    setFilters({ ...filters, status: event.target.value });
                    setPage(1);
                  }}
                  className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                >
                  <option value="all">All statuses</option>
                  {SELLER_ORDER_STATUSES.map(status => (
                    <option key={status} value={status}>{statusLabel(status)}</option>
                  ))}
                </select>
              </label>
            </div>

            {actionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{actionError}</p>}
            {actionMessage && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{actionMessage}</p>}

            {state.orders.length === 0 ? (
              <p className="rounded-xl bg-stone-50 p-6">You have not received any orders yet.</p>
            ) : filteredOrders.length === 0 ? (
              <div className="rounded-xl bg-stone-50 p-6">
                <p>No orders match your current filters.</p>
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
                <ul className="space-y-5">
                  {pagedOrders.map(order => {
                    const delivery = formatBuyerSafeDelivery(order);
                    const allowedNext = getAllowedSellerTransitions(order.orderStatus);
                    const isBusy = updatingId === order._id;
                    const confirmingCancel = pendingConfirm?.orderId === order._id && pendingConfirm.nextStatus === 'cancelled';
                    const confirmingDeliver = pendingConfirm?.orderId === order._id && pendingConfirm.nextStatus === 'delivered';

                    return (
                      <li key={order._id} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#eadfd3] pb-4">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2.5">
                              <h3 className="text-lg font-semibold text-stone-900">{order.orderId}</h3>
                              <span className={`rounded-full border px-3 py-0.5 text-xs font-medium ${STATUS_BADGE[order.orderStatus] || 'border-stone-200 bg-stone-100 text-stone-700'}`}>
                                {statusLabel(order.orderStatus)}
                              </span>
                              <span className="rounded-full border border-[#eadfd3] bg-stone-50 px-3 py-0.5 text-xs text-stone-700">
                                Payment: {order.paymentStatus || 'pending'} ({order.paymentMethod === 'cash-on-delivery' ? 'COD' : (order.paymentMethod || 'N/A')})
                              </span>
                            </div>
                            <p className="text-sm text-stone-500">
                              Placed {formatOrderDate(order.createdAt)}
                              {order.deliveredAt ? ` · Delivered ${formatOrderDate(order.deliveredAt)}` : ''}
                            </p>
                          </div>

                          <div className="text-right">
                            <p className="text-lg font-semibold text-[#70472c]">{formatCurrency(order.totalAmount)}</p>
                            <p className="text-xs text-stone-500">
                              Items {formatCurrency(order.subtotal)} · Delivery {formatCurrency(order.deliveryFee)}
                            </p>
                          </div>
                        </div>

                        <div className="mt-4 grid gap-6 md:grid-cols-3">
                          <div className="md:col-span-2">
                            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
                              Order items ({order.items.length})
                            </h4>
                            <ul className="divide-y divide-[#eadfd3] rounded-xl border border-[#eadfd3] bg-white">
                              {order.items.map((item, index) => (
                                <li key={`${order._id}-${item.product || item.productId || index}`} className="flex items-center justify-between gap-4 p-3.5 text-sm">
                                  <div className="flex min-w-0 items-center gap-3">
                                    {isSafeImageUrl(item.image) ? (
                                      <img
                                        src={item.image.trim()}
                                        alt={item.name}
                                        className="h-12 w-12 shrink-0 rounded-lg border border-[#eadfd3] object-cover"
                                      />
                                    ) : (
                                      <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#f4eadb] text-[10px] text-stone-500">
                                        No image
                                      </div>
                                    )}
                                    <div className="min-w-0">
                                      <p className="truncate font-medium text-stone-900">{item.name}</p>
                                      <p className="text-xs text-stone-500">
                                        {item.productId ? `${item.productId} · ` : ''}
                                        {item.quantity} × {formatCurrency(item.price)}
                                      </p>
                                    </div>
                                  </div>
                                  <span className="shrink-0 font-semibold text-stone-800">{formatCurrency(item.subtotal)}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                          <div>
                            <h4 className="mb-3 text-sm font-semibold uppercase tracking-wide text-stone-500">
                              Delivery details
                            </h4>
                            <div className="space-y-1 rounded-xl border border-[#eadfd3] bg-white p-4 text-sm text-stone-700">
                              <p className="font-semibold text-stone-900">{delivery.recipientName}</p>
                              {delivery.phone && <p>Phone: {delivery.phone}</p>}
                              {delivery.addressLines.map((line, idx) => (
                                <p key={idx}>{line}</p>
                              ))}
                              {delivery.locality && <p>{delivery.locality}</p>}
                              {delivery.country && <p>{delivery.country}</p>}
                            </div>
                          </div>
                        </div>

                        {order.orderStatus === 'cancelled' && order.cancellationReason && (
                          <p role="note" className="mt-4 rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">
                            Cancellation reason: {order.cancellationReason}
                          </p>
                        )}

                        {allowedNext.length > 0 && (
                          <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-[#eadfd3] pt-4">
                            <span className="text-sm font-medium text-stone-600">Next action:</span>
                            {allowedNext.map(nextStatus => (
                              <button
                                key={nextStatus}
                                type="button"
                                disabled={isBusy || updatingId !== ''}
                                onClick={() => handleTransitionClick(order, nextStatus)}
                                className={
                                  nextStatus === 'cancelled'
                                    ? 'rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50'
                                    : 'rounded-full bg-[#8b5e3c] px-4 py-2 text-sm font-medium text-white hover:bg-[#70472c] disabled:opacity-50'
                                }
                              >
                                {isBusy ? 'Updating…' : (TRANSITION_LABELS[nextStatus] || statusLabel(nextStatus))}
                              </button>
                            ))}
                          </div>
                        )}

                        {confirmingCancel && (
                          <div role="region" aria-label={`Confirm cancelling ${order.orderId}`} className="mt-4 space-y-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                            <p>
                              Cancel order <strong>{order.orderId}</strong>? Product stock will be restored and this action cannot be undone.
                            </p>
                            <label className="block font-medium">
                              Cancellation reason (optional)
                              <input
                                type="text"
                                maxLength={200}
                                placeholder="e.g. Item damaged before dispatch"
                                value={cancelReason}
                                onChange={event => setCancelReason(event.target.value)}
                                className="mt-1 block w-full rounded-lg border border-red-200 bg-white p-2.5 text-stone-800 font-normal"
                              />
                            </label>
                            <div className="flex flex-wrap items-center gap-3">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => applyTransition(order, 'cancelled', cancelReason)}
                                className="rounded-full bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
                              >
                                {isBusy ? 'Cancelling…' : 'Confirm cancellation'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => {
                                  setPendingConfirm(null);
                                  setCancelReason('');
                                }}
                                className="underline disabled:opacity-50"
                              >
                                Keep order
                              </button>
                            </div>
                          </div>
                        )}

                        {confirmingDeliver && (
                          <div role="region" aria-label={`Confirm delivering ${order.orderId}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#d9c7b4] bg-[#f4eadb] p-4 text-sm text-stone-800">
                            <p>
                              Mark <strong>{order.orderId}</strong> as delivered?
                              {order.paymentMethod === 'cash-on-delivery' ? ' This will also record the cash-on-delivery payment as paid.' : ''}
                            </p>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => applyTransition(order, 'delivered')}
                                className="rounded-full bg-[#8b5e3c] px-4 py-2 font-medium text-white hover:bg-[#70472c] disabled:opacity-50"
                              >
                                {isBusy ? 'Updating…' : 'Confirm delivery'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setPendingConfirm(null)}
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
                  <nav aria-label="Seller order pages" className="mt-6 flex items-center gap-5">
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
        )}
      </main>
      <Footer />
    </>
  );
}
