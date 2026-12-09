import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { loadAdminUsers, filterAdminUsers } from '../utils/adminUsers';
import { createAuditEntry } from '../utils/admin';

const PAGE_SIZE = 15;

export default function AdminUsersPage() {
  const [state, setState] = useState({ loading: true, users: [] });
  const [revision, setRevision] = useState(0);
  const [filters, setFilters] = useState({ search: '', role: 'all', state: 'all' });
  const [page, setPage] = useState(1);
  const [audit, setAudit] = useState([]);
  const generation = useRef(0);
  const addAudit = entry => setAudit(items => [createAuditEntry(entry), ...items].slice(0, 10));

  useEffect(() => {
    const controller = new AbortController();
    const current = ++generation.current;
    const token = getToken();
    let active = true;
    const valid = () => active && generation.current === current && token === getToken();
    const invalidate = () => {
      ++generation.current;
      controller.abort();
      setState({ loading: true, users: [] });
      setAudit([]);
      setPage(1);
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);
    loadAdminUsers({ signal: controller.signal, isCurrent: valid }).then(result => {
      if (!valid() || !result) return;
      setState({ loading: false, ...result });
      addAudit({ action: 'Load user directory', target: 'All accounts', outcome: result.access === 'admin' ? 'success' : 'error', message: result.access === 'admin' ? `Loaded ${result.users.length} account(s).` : 'Blocked non-administrator access.' });
    }).catch(error => {
      if (!valid() || controller.signal.aborted) return;
      const message = getApiError(error, error.message || 'Unable to load users.');
      setState({ loading: false, users: [], error: message });
      addAudit({ action: 'Load user directory', target: 'All accounts', outcome: 'error', message });
    });
    return () => {
      active = false;
      controller.abort();
      window.removeEventListener(AUTH_EVENT, invalidate);
      window.removeEventListener('storage', invalidate);
    };
  }, [revision]);

  const filtered = state.access === 'admin' ? filterAdminUsers(state.users, filters) : [];
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const refresh = () => { setState(previous => ({ ...previous, loading: true, error: '' })); setRevision(value => value + 1); };

  return <><Navbar /><main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
    <div className="mb-8 flex flex-wrap items-center justify-between gap-4"><div><h1 className="font-serif text-4xl text-[#70472c]">User management</h1><p className="mt-2 text-stone-600">Review buyer, seller, and administrator accounts and their current states.</p></div><div className="flex flex-wrap gap-3"><Link to="/admin" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm">Admin dashboard</Link><Link to="/admin/sellers" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm">Seller applications</Link></div></div>
    <button type="button" disabled={state.loading} onClick={refresh} className="mb-6 underline disabled:opacity-50">{state.loading ? 'Loading…' : state.error ? 'Retry loading' : 'Refresh users'}</button>
    {state.loading && <p role="status">Verifying administrator access and loading users…</p>}
    {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}
    {state.access === 'denied' && <section className="rounded-xl bg-[#f4eadb] p-6"><h2 className="text-xl font-semibold">Administrator access required</h2><p className="my-3">User management is restricted to administrator accounts.</p><Link to="/" className="underline">Return to homepage</Link></section>}
    {state.access === 'admin' && <>
      <section className="mb-6 grid gap-4 sm:grid-cols-3" aria-label="Account counts">{[['Buyers', 'buyer'], ['Sellers', 'seller'], ['Admins', 'admin']].map(([label, role]) => <article key={role} className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-5"><h2 className="text-sm text-stone-600">{label}</h2><p className="mt-2 text-3xl font-semibold text-[#70472c]">{state.users.filter(user => user.role === role).length}</p></article>)}</section>
      <section className="rounded-2xl border border-[#eadfd3] bg-white p-5" aria-label="User directory">
        <div className="grid gap-3 md:grid-cols-3"><label className="text-sm font-medium">Search<input value={filters.search} onChange={event => { setFilters(value => ({ ...value, search: event.target.value })); setPage(1); }} placeholder="Name, email, shop, or ID" className="mt-1 w-full rounded-lg border border-stone-300 p-2.5" /></label><label className="text-sm font-medium">Role<select value={filters.role} onChange={event => { setFilters(value => ({ ...value, role: event.target.value })); setPage(1); }} className="mt-1 w-full rounded-lg border border-stone-300 p-2.5"><option value="all">All roles</option><option value="buyer">Buyers</option><option value="seller">Sellers</option><option value="admin">Admins</option></select></label><label className="text-sm font-medium">Account state<select value={filters.state} onChange={event => { setFilters(value => ({ ...value, state: event.target.value })); setPage(1); }} className="mt-1 w-full rounded-lg border border-stone-300 p-2.5"><option value="all">All states</option><option value="active">Active</option><option value="deactivated">Deactivated</option></select></label></div>
        <p className="my-4 text-sm text-stone-600" role="status">Showing {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–{Math.min(currentPage * PAGE_SIZE, filtered.length)} of {filtered.length} accounts</p>
        {!state.users.length ? <p className="rounded-xl bg-stone-50 p-6">No accounts found.</p> : !filtered.length ? <p className="rounded-xl bg-stone-50 p-6">No accounts match these filters.</p> : <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm"><thead><tr className="border-b text-stone-600"><th className="p-3">Account</th><th className="p-3">Role</th><th className="p-3">Account state</th><th className="p-3">Seller application</th><th className="p-3">Joined</th></tr></thead><tbody>{visible.map(user => <tr key={user._id} className="border-b border-stone-100"><td className="p-3"><span className="block font-medium">{user.name}</span><span className="text-stone-600">{user.email || 'No email provided'}</span>{user.sellerProfile?.shopName && <span className="block text-xs text-stone-500">{user.sellerProfile.shopName}</span>}</td><td className="p-3 capitalize">{user.role}</td><td className="p-3"><span className={`rounded-full px-2.5 py-1 text-xs ${user.isActive ? 'bg-emerald-50 text-emerald-800' : 'bg-stone-100 text-stone-700'}`}>{user.isActive ? 'Active' : 'Deactivated'}</span></td><td className="p-3 capitalize">{user.role === 'seller' ? user.sellerApprovalStatus : '—'}</td><td className="p-3">{user.createdAt && Number.isFinite(Date.parse(user.createdAt)) ? new Date(user.createdAt).toLocaleDateString() : '—'}</td></tr>)}</tbody></table></div>}
        {pages > 1 && <nav className="mt-5 flex items-center justify-center gap-4" aria-label="User pages"><button type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)} className="rounded-full border px-4 py-2 disabled:opacity-40">Previous</button><span aria-live="polite">Page {currentPage} of {pages}</span><button type="button" disabled={currentPage >= pages} onClick={() => setPage(currentPage + 1)} className="rounded-full border px-4 py-2 disabled:opacity-40">Next</button></nav>}
      </section>
      {audit.length > 0 && <section className="mt-8 rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-5"><h2 className="font-semibold text-[#70472c]">Recent activity</h2><ul className="mt-3 space-y-2 text-sm">{audit.map(item => <li key={item.id} className="flex flex-wrap justify-between gap-2"><span>{item.message}</span><time className="text-stone-500">{new Date(item.timestamp).toLocaleString()}</time></li>)}</ul></section>}
    </>}
  </main><Footer /></>;
}
