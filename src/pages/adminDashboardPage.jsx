import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { formatCurrency } from '../utils/formatCurrency';
import { formatOrderDate, statusLabel } from '../utils/orders';
import { createAuditEntry, getAdminAuditLog, loadAdminDashboard } from '../utils/admin';

export default function AdminDashboardPage() {
  const [state, setState] = useState({ loading: true });
  const [revision, setRevision] = useState(0);
  const [auditLog, setAuditLog] = useState([]);

  useEffect(() => {
    const controller = new AbortController();
    const token = getToken();
    let active = true;
    const isCurrent = () => active && token === getToken();
    const invalidate = () => {
      active = false;
      controller.abort();
      setState({ loading: true });
      setAuditLog([]);
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);

    loadAdminDashboard({ signal: controller.signal, isCurrent })
      .then(result => {
        if (!isCurrent() || !result) return;
        setState({ loading: false, ...result });
        const entry = createAuditEntry({
            action: 'Admin dashboard sync',
            target: 'Marketplace overview',
            outcome: result.access === 'admin' ? 'success' : 'error',
            message: result.access === 'admin'
              ? 'Verified administrator role and loaded marketplace statistics.'
              : 'Blocked non-administrator account from accessing dashboard statistics.',
          });
        setAuditLog(getAdminAuditLog().length ? getAdminAuditLog() : [entry]);
      })
      .catch(failure => {
        if (!isCurrent() || controller.signal.aborted) return;
        const message = getApiError(failure, failure.message || 'Unable to load the admin dashboard.');
        setState({ loading: false, error: message });
        const entry = createAuditEntry({
            action: 'Admin dashboard sync',
            target: 'Marketplace overview',
            outcome: 'error',
            message,
          });
        setAuditLog(getAdminAuditLog().length ? getAdminAuditLog() : [entry]);
      });

    return () => {
      active = false;
      controller.abort();
      window.removeEventListener(AUTH_EVENT, invalidate);
      window.removeEventListener('storage', invalidate);
    };
  }, [revision]);

  const refresh = () => {
    setState({ loading: true });
    setRevision(value => value + 1);
  };

  const dashboard = state.dashboard;

  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-[#70472c]">Admin dashboard</h1>
            <p className="mt-2 text-stone-600">Marketplace overview across users, listings, categories, reviews, and orders.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/admin/sellers" className="rounded-full bg-[#8b5e3c] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#70472c]">
              Seller applications
            </Link>
            <Link to="/admin/products" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Product moderation
            </Link>
            <Link to="/admin/orders" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              All orders
            </Link>
            <Link to="/admin/users" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              User management
            </Link>
            <Link to="/shop" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              View storefront
            </Link>
          </div>
        </div>

        <button
          type="button"
          disabled={state.loading}
          onClick={refresh}
          className="mb-6 underline disabled:opacity-50"
        >
          {state.loading ? 'Loading…' : state.error ? 'Retry dashboard' : 'Refresh dashboard'}
        </button>

        {state.loading && <p role="status">Verifying administrator access and loading statistics…</p>}
        {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}

        {state.access === 'denied' && (
          <section className="rounded-xl bg-[#f4eadb] p-6">
            <h2 className="text-xl font-semibold">Administrator access required</h2>
            <p className="my-3">This workspace is restricted to administrator accounts.</p>
            <Link to="/" className="underline">Return to homepage</Link>
          </section>
        )}

        {dashboard && (
          <div className="space-y-10">
            <section aria-label="Marketplace statistics" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {[
                [
                  'Users',
                  dashboard.users.total,
                  `${dashboard.users.buyers} buyers · ${dashboard.users.sellers} sellers · ${dashboard.users.pendingSellers} pending sellers`,
                ],
                [
                  'Products',
                  dashboard.products.total,
                  `${dashboard.products.approved} approved · ${dashboard.products.pending} pending · ${dashboard.categories.total} categories`,
                ],
                [
                  'Orders',
                  dashboard.orders.total,
                  `${dashboard.orders.active} active · ${dashboard.orders.delivered} delivered · ${dashboard.totalReviews} reviews`,
                ],
                [
                  'Marketplace revenue',
                  formatCurrency(dashboard.totalRevenue),
                  'Total amount from delivered, paid orders (including delivery fees).',
                ],
              ].map(([label, value, detail]) => (
                <article key={label} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-6">
                  <h2 className="font-medium text-stone-600">{label}</h2>
                  <p className="my-3 text-3xl font-semibold text-[#70472c]">{value}</p>
                  <p className="text-sm text-stone-500">{detail}</p>
                </article>
              ))}
            </section>

            <section aria-labelledby="admin-recent-orders">
              <h2 id="admin-recent-orders" className="mb-4 font-serif text-2xl text-[#70472c]">Recent marketplace orders</h2>
              {dashboard.recentOrders.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-6">No marketplace orders have been placed yet.</p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[#eadfd3]">
                  <table className="w-full text-left text-sm">
                    <caption className="sr-only">Latest five marketplace orders</caption>
                    <thead className="bg-[#f4eadb]">
                      <tr>
                        {['Order', 'Buyer', 'Seller', 'Date', 'Status', 'Total'].map(label => (
                          <th key={label} scope="col" className="p-4">{label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {dashboard.recentOrders.map(order => (
                        <tr key={order._id} className="border-t border-[#eadfd3]">
                          <th scope="row" className="p-4">{order.orderId || order._id}</th>
                          <td className="p-4">{order.buyer?.name || 'Buyer unavailable'}</td>
                          <td className="p-4">{order.seller?.sellerProfile?.shopName || order.seller?.name || 'Seller unavailable'}</td>
                          <td className="p-4">{formatOrderDate(order.createdAt)}</td>
                          <td className="p-4">{statusLabel(order.orderStatus)}</td>
                          <td className="p-4">{formatCurrency(order.totalAmount)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section aria-labelledby="admin-audit-log">
              <h2 id="admin-audit-log" className="mb-3 font-serif text-2xl text-[#70472c]">Session activity log</h2>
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
                        <span className="text-stone-600"> — {entry.message}</span>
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
