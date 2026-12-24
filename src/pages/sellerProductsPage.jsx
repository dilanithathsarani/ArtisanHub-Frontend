import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Navbar from '../components/navBar';
import Footer from '../components/footer';
import { AUTH_EVENT, getToken } from '../utils/auth';
import { getApiError } from '../utils/api';
import { formatCurrency } from '../utils/formatCurrency';
import {
  MAX_PRODUCT_IMAGES,
  PRODUCT_STATUSES,
  createSellerProduct,
  deleteSellerProduct,
  filterSellerProducts,
  isSafeImageUrl,
  loadSellerProducts,
  productDraft,
  updateSellerProduct,
  updateSellerProductAvailability,
  validateProductDraft,
} from '../utils/sellerProducts';

const STATUS_BADGE = {
  approved: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  pending: 'bg-amber-50 text-amber-800 border-amber-200',
  rejected: 'bg-red-50 text-red-700 border-red-200',
  draft: 'bg-stone-100 text-stone-700 border-stone-200',
};

export default function SellerProductsPage() {
  const [state, setState] = useState({ loading: true, products: [], categories: [] });
  const [revision, setRevision] = useState(0);
  const [editingId, setEditingId] = useState('');
  const [draft, setDraft] = useState(() => productDraft());
  const [fieldErrors, setFieldErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [formMessage, setFormMessage] = useState('');
  const [filters, setFilters] = useState({ search: '', status: 'all', availability: 'all' });
  const [confirmDeactivateId, setConfirmDeactivateId] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState('');
  const [togglingId, setTogglingId] = useState('');
  const [deletingId, setDeletingId] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const generation = useRef(0);
  const submitLock = useRef(false);
  const toggleLock = useRef(false);
  const deleteLock = useRef(false);
  const formHeadingRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const current = ++generation.current;
    const token = getToken();
    let active = true;
    const isCurrent = () => active && generation.current === current && token === getToken();
    const invalidate = () => {
      ++generation.current;
      controller.abort();
      setState({ loading: true, products: [], categories: [] });
      setEditingId('');
      setDraft(productDraft());
      setFieldErrors({});
      setFormError('');
      setFormMessage('');
      setConfirmDeactivateId('');
      setConfirmDeleteId('');
      setActionError('');
      setActionMessage('');
      setRevision(value => value + 1);
    };
    window.addEventListener(AUTH_EVENT, invalidate);
    window.addEventListener('storage', invalidate);

    loadSellerProducts({ signal: controller.signal, isCurrent })
      .then(result => {
        if (isCurrent() && result) {
          setState({ loading: false, ...result });
        }
      })
      .catch(failure => {
        if (isCurrent() && !controller.signal.aborted) {
          setState({
            loading: false,
            products: [],
            categories: [],
            error: getApiError(failure, failure.message || 'Unable to load your products.'),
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
    setConfirmDeactivateId('');
    setActionError('');
    setRevision(value => value + 1);
  };

  const resetForm = () => {
    setEditingId('');
    setDraft(productDraft());
    setFieldErrors({});
    setFormError('');
  };

  const startEdit = product => {
    setEditingId(product._id);
    setDraft(productDraft(product));
    setFieldErrors({});
    setFormError('');
    setFormMessage('');
    formHeadingRef.current?.focus();
  };

  const updateImageAt = (index, value) => {
    setDraft(previous => ({
      ...previous,
      images: previous.images.map((item, idx) => (idx === index ? value : item)),
    }));
  };

  const addImageRow = () => {
    setDraft(previous => (
      previous.images.length >= MAX_PRODUCT_IMAGES
        ? previous
        : { ...previous, images: [...previous.images, ''] }
    ));
  };

  const removeImageRow = index => {
    setDraft(previous => {
      const next = previous.images.filter((_, idx) => idx !== index);
      return { ...previous, images: next.length > 0 ? next : [''] };
    });
  };

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitLock.current || state.access !== 'approved') return;

    const problems = validateProductDraft(draft, state.categories);
    setFieldErrors(problems);
    setFormError('');
    setFormMessage('');
    if (Object.keys(problems).length > 0) return;

    submitLock.current = true;
    setSaving(true);
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();
    const editingTarget = editingId;

    try {
      const result = editingTarget
        ? await updateSellerProduct(editingTarget, draft, state.categories, { isCurrent })
        : await createSellerProduct(draft, state.categories, { isCurrent });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        products: editingTarget
          ? previous.products.map(item => (item._id === editingTarget ? result.product : item))
          : [result.product, ...previous.products],
      }));
      setEditingId('');
      setDraft(productDraft());
      setFieldErrors({});
      setFormMessage(result.message);
    } catch (failure) {
      if (isCurrent()) {
        setFormError(getApiError(failure, failure.message || 'Unable to save product.'));
      }
    } finally {
      submitLock.current = false;
      setSaving(false);
    }
  }

  async function handleAvailabilityChange(product, nextActive) {
    if (toggleLock.current || state.access !== 'approved') return;
    toggleLock.current = true;
    setTogglingId(product._id);
    setActionError('');
    setActionMessage('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();

    try {
      const result = await updateSellerProductAvailability(product._id, nextActive, { isCurrent });
      if (!isCurrent()) return;
      setState(previous => ({
        ...previous,
        products: previous.products.map(item => (
          item._id === product._id ? { ...item, ...result.product, category: item.category } : item
        )),
      }));
      setConfirmDeactivateId('');
      setActionMessage(result.message);
    } catch (failure) {
      if (isCurrent()) {
        setActionError(getApiError(failure, failure.message || 'Unable to update product availability.'));
      }
    } finally {
      toggleLock.current = false;
      setTogglingId('');
    }
  }

  async function handleDeleteProduct(product) {
    if (deleteLock.current || state.access !== 'approved') return;
    deleteLock.current = true;
    setDeletingId(product._id);
    setActionError('');
    setActionMessage('');
    const current = generation.current;
    const token = getToken();
    const isCurrent = () => generation.current === current && token === getToken();
    try {
      const message = await deleteSellerProduct(product._id, { isCurrent });
      if (!isCurrent()) return;
      setState(previous => ({ ...previous, products: previous.products.filter(item => item._id !== product._id) }));
      if (editingId === product._id) resetForm();
      setConfirmDeleteId('');
      setActionMessage(message);
    } catch (failure) {
      if (isCurrent()) setActionError(getApiError(failure, failure.message || 'Unable to delete product.'));
    } finally {
      deleteLock.current = false;
      setDeletingId('');
    }
  }

  const editingProduct = editingId ? state.products.find(item => item._id === editingId) : null;
  const visibleProducts = filterSellerProducts(state.products, filters);

  return (
    <>
      <Navbar />
      <main className="mx-auto min-h-[65vh] max-w-6xl px-5 py-12 text-stone-800">
        <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-serif text-4xl text-[#70472c]">Manage products</h1>
            <p className="mt-2 text-stone-600">Add new crafts, update pricing or stock, and manage storefront availability.</p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link to="/seller/dashboard" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Seller dashboard
            </Link>
            <Link to="/seller/orders" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Manage orders
            </Link>
            <Link to="/seller" className="rounded-full border border-[#d9c7b4] px-5 py-2.5 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb]">
              Manage shop profile
            </Link>
          </div>
        </div>

        <button
          type="button"
          disabled={state.loading}
          onClick={refresh}
          className="mb-6 underline disabled:opacity-50"
        >
          {state.loading ? 'Loading…' : state.error ? 'Retry loading' : 'Refresh products'}
        </button>

        {state.loading && <p role="status">Loading your product catalog…</p>}
        {state.error && <p role="alert" className="mb-6 rounded-xl bg-red-50 p-5 text-red-700">{state.error}</p>}

        {state.access === 'denied' && (
          <section className="rounded-xl bg-[#f4eadb] p-6">
            <h2 className="text-xl font-semibold">Approved seller access required</h2>
            <p className="my-3">Product management is available only to approved seller accounts.</p>
            <Link to="/seller" className="underline">Check your application status</Link>
          </section>
        )}

        {state.access === 'approved' && (
          <div className="space-y-12">
            <section aria-labelledby="product-form-heading" className="rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2
                  id="product-form-heading"
                  ref={formHeadingRef}
                  tabIndex={-1}
                  className="font-serif text-2xl text-[#70472c] focus:outline-none"
                >
                  {editingProduct ? `Edit product: ${editingProduct.name}` : 'Add a new product'}
                </h2>
                {editingProduct && (
                  <button type="button" onClick={resetForm} className="text-sm underline">
                    Cancel editing
                  </button>
                )}
              </div>

              <p className="mb-5 text-sm text-stone-600">
                {editingProduct
                  ? 'Saving product details submits the updated listing for admin approval before changes appear publicly.'
                  : 'New products enter pending moderation and appear in the public shop once approved by an administrator.'}
              </p>

              {state.categories.length === 0 && (
                <p role="alert" className="mb-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-800">
                  No active categories were returned by the server. An active category is required to save a product.
                </p>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-5">
                <fieldset disabled={saving} className="grid gap-5 sm:grid-cols-2">
                  <div>
                    <label htmlFor="product-name" className="mb-1 block font-medium">Product name *</label>
                    <input
                      id="product-name"
                      type="text"
                      maxLength={100}
                      value={draft.name}
                      aria-invalid={Boolean(fieldErrors.name)}
                      aria-describedby={fieldErrors.name ? 'product-name-error' : undefined}
                      onChange={event => setDraft({ ...draft, name: event.target.value })}
                      className="w-full rounded-lg border p-3"
                    />
                    {fieldErrors.name && <p id="product-name-error" className="mt-1 text-sm text-red-700">{fieldErrors.name}</p>}
                  </div>

                  <div>
                    <label htmlFor="product-category" className="mb-1 block font-medium">Category *</label>
                    <select
                      id="product-category"
                      value={draft.category}
                      aria-invalid={Boolean(fieldErrors.category)}
                      aria-describedby={fieldErrors.category ? 'product-category-error' : undefined}
                      onChange={event => setDraft({ ...draft, category: event.target.value })}
                      className="w-full rounded-lg border bg-white p-3"
                    >
                      <option value="">Select a category</option>
                      {state.categories.map(category => (
                        <option key={category._id} value={category._id}>{category.name}</option>
                      ))}
                    </select>
                    {fieldErrors.category && <p id="product-category-error" className="mt-1 text-sm text-red-700">{fieldErrors.category}</p>}
                  </div>

                  <div>
                    <label htmlFor="product-price" className="mb-1 block font-medium">Price (LKR) *</label>
                    <input
                      id="product-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={draft.price}
                      aria-invalid={Boolean(fieldErrors.price)}
                      aria-describedby={fieldErrors.price ? 'product-price-error' : undefined}
                      onChange={event => setDraft({ ...draft, price: event.target.value })}
                      className="w-full rounded-lg border p-3"
                    />
                    {fieldErrors.price && <p id="product-price-error" className="mt-1 text-sm text-red-700">{fieldErrors.price}</p>}
                  </div>

                  <div>
                    <label htmlFor="product-stock" className="mb-1 block font-medium">Stock quantity *</label>
                    <input
                      id="product-stock"
                      type="number"
                      min="0"
                      step="1"
                      value={draft.stock}
                      aria-invalid={Boolean(fieldErrors.stock)}
                      aria-describedby={fieldErrors.stock ? 'product-stock-error' : undefined}
                      onChange={event => setDraft({ ...draft, stock: event.target.value })}
                      className="w-full rounded-lg border p-3"
                    />
                    {fieldErrors.stock && <p id="product-stock-error" className="mt-1 text-sm text-red-700">{fieldErrors.stock}</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="product-description" className="mb-1 block font-medium">Description *</label>
                    <textarea
                      id="product-description"
                      rows={4}
                      maxLength={2000}
                      value={draft.description}
                      aria-invalid={Boolean(fieldErrors.description)}
                      aria-describedby={fieldErrors.description ? 'product-description-error' : undefined}
                      onChange={event => setDraft({ ...draft, description: event.target.value })}
                      className="w-full rounded-lg border p-3"
                    />
                    {fieldErrors.description && <p id="product-description-error" className="mt-1 text-sm text-red-700">{fieldErrors.description}</p>}
                  </div>

                  <div>
                    <label htmlFor="product-materials" className="mb-1 block font-medium">Materials (comma-separated)</label>
                    <input
                      id="product-materials"
                      type="text"
                      placeholder="Terracotta clay, Natural glaze"
                      value={draft.materialsText}
                      onChange={event => setDraft({ ...draft, materialsText: event.target.value })}
                      className="w-full rounded-lg border p-3"
                    />
                  </div>

                  <div className="flex items-end pb-3">
                    <label className="inline-flex items-center gap-2 font-medium">
                      <input
                        type="checkbox"
                        checked={draft.customizationAvailable}
                        onChange={event => setDraft({ ...draft, customizationAvailable: event.target.checked })}
                      />
                      Customization available
                    </label>
                  </div>

                  <div className="sm:col-span-2">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">Product image URLs (up to {MAX_PRODUCT_IMAGES})</span>
                      {draft.images.length < MAX_PRODUCT_IMAGES && (
                        <button type="button" onClick={addImageRow} className="text-sm underline">
                          Add image URL
                        </button>
                      )}
                    </div>
                    <p className="mb-3 text-sm text-stone-500">
                      Enter publicly hosted HTTP or HTTPS image links. Direct file upload is not supported by the current backend.
                    </p>
                    <div className="space-y-3">
                      {draft.images.map((url, index) => (
                        <div key={index} className="flex flex-wrap items-center gap-3">
                          <label className="sr-only" htmlFor={`product-image-${index}`}>
                            Product image URL {index + 1}
                          </label>
                          <input
                            id={`product-image-${index}`}
                            type="url"
                            placeholder="https://example.com/craft.jpg"
                            value={url}
                            aria-invalid={Boolean(fieldErrors.images)}
                            aria-describedby={fieldErrors.images ? 'product-images-error' : undefined}
                            onChange={event => updateImageAt(index, event.target.value)}
                            className="min-w-0 flex-1 rounded-lg border p-3"
                          />
                          {isSafeImageUrl(url) && (
                            <img
                              src={url.trim()}
                              alt={`Preview ${index + 1}`}
                              className="h-12 w-12 rounded-lg border border-[#eadfd3] object-cover"
                            />
                          )}
                          {(draft.images.length > 1 || url.trim()) && (
                            <button
                              type="button"
                              onClick={() => removeImageRow(index)}
                              className="text-sm text-stone-600 underline"
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                    {fieldErrors.images && <p id="product-images-error" className="mt-2 text-sm text-red-700">{fieldErrors.images}</p>}
                  </div>
                </fieldset>

                {formError && <p role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{formError}</p>}
                {formMessage && <p role="status" className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{formMessage}</p>}

                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="submit"
                    disabled={saving}
                    className="rounded-full bg-[#8b5e3c] px-6 py-3 font-medium text-white transition hover:bg-[#70472c] disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : editingProduct ? 'Save product changes' : 'Create product'}
                  </button>
                  {editingProduct && (
                    <button type="button" onClick={resetForm} disabled={saving} className="underline disabled:opacity-50">
                      Discard edits
                    </button>
                  )}
                </div>
              </form>
            </section>

            <section aria-labelledby="catalog-heading">
              <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h2 id="catalog-heading" className="font-serif text-2xl text-[#70472c]">Your product listings</h2>
                  <p className="mt-1 text-sm text-stone-500">
                    Permanent deletion is not supported by the backend API; deactivate listings to hide them from buyers.
                  </p>
                </div>
                <p role="status" className="text-sm text-stone-600">
                  Showing {visibleProducts.length} of {state.products.length} product(s)
                </p>
              </div>

              <div className="mb-6 grid gap-4 rounded-2xl border border-[#eadfd3] bg-[#fffdf9] p-4 sm:grid-cols-3">
                <label className="text-sm font-medium">
                  Search listings
                  <input
                    type="search"
                    placeholder="Name, PRD ID, or category"
                    value={filters.search}
                    onChange={event => setFilters({ ...filters, search: event.target.value })}
                    className="mt-1 block w-full rounded-lg border p-2.5 font-normal"
                  />
                </label>
                <label className="text-sm font-medium">
                  Moderation status
                  <select
                    value={filters.status}
                    onChange={event => setFilters({ ...filters, status: event.target.value })}
                    className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                  >
                    <option value="all">All statuses</option>
                    {PRODUCT_STATUSES.map(status => (
                      <option key={status} value={status}>{status[0].toUpperCase() + status.slice(1)}</option>
                    ))}
                  </select>
                </label>
                <label className="text-sm font-medium">
                  Availability
                  <select
                    value={filters.availability}
                    onChange={event => setFilters({ ...filters, availability: event.target.value })}
                    className="mt-1 block w-full rounded-lg border bg-white p-2.5 font-normal"
                  >
                    <option value="all">All listings</option>
                    <option value="active">Active only</option>
                    <option value="inactive">Inactive only</option>
                  </select>
                </label>
              </div>

              {actionError && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{actionError}</p>}
              {actionMessage && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{actionMessage}</p>}

              {state.products.length === 0 ? (
                <p className="rounded-xl bg-stone-50 p-6">You have not created any products yet. Use the form above to add your first listing.</p>
              ) : visibleProducts.length === 0 ? (
                <div className="rounded-xl bg-stone-50 p-6">
                  <p>No products match your current filters.</p>
                  <button
                    type="button"
                    onClick={() => setFilters({ search: '', status: 'all', availability: 'all' })}
                    className="mt-2 text-sm underline"
                  >
                    Clear filters
                  </button>
                </div>
              ) : (
                <ul className="space-y-4">
                  {visibleProducts.map(product => {
                    const thumb = Array.isArray(product.images) ? product.images.find(isSafeImageUrl) : '';
                    const isConfirming = confirmDeactivateId === product._id;
                    const isBusy = togglingId === product._id;
                    const isDeleteConfirming = confirmDeleteId === product._id;
                    const isDeleting = deletingId === product._id;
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
                                  {product.isActive ? 'Active' : 'Inactive'}
                                </span>
                              </div>

                              <p className="text-sm text-stone-600 line-clamp-2">{product.description}</p>

                              <div className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                                <span className="font-semibold text-[#70472c]">{formatCurrency(product.price)}</span>
                                <span className={product.stock === 0 ? 'text-red-700' : product.stock <= 5 ? 'text-amber-800' : 'text-stone-700'}>
                                  {product.stock === 0 ? 'Out of stock' : `${product.stock} in stock`}
                                </span>
                                {(product.category?.name || state.categories.find(c => c._id === product.category)?.name) && (
                                  <span className="text-stone-600">
                                    Category: {product.category?.name || state.categories.find(c => c._id === product.category)?.name}
                                  </span>
                                )}
                                {product.customizationAvailable && <span className="text-stone-600">Customizable</span>}
                              </div>

                              {Array.isArray(product.materials) && product.materials.length > 0 && (
                                <p className="text-xs text-stone-500">Materials: {product.materials.join(', ')}</p>
                              )}

                              {product.status === 'rejected' && product.rejectionReason && (
                                <p role="note" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                                  Rejection reason: {product.rejectionReason}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              disabled={saving || isBusy}
                              onClick={() => startEdit(product)}
                              className="rounded-full border border-[#d9c7b4] px-4 py-2 text-sm font-medium text-[#70472c] hover:bg-[#f4eadb] disabled:opacity-50"
                            >
                              Edit
                            </button>

                            {product.status === 'approved' && product.isActive && (
                              <Link
                                to={`/products/${product._id}`}
                                className="text-sm underline"
                              >
                                View listing
                              </Link>
                            )}

                            {product.isActive ? (
                              <button
                                type="button"
                                disabled={isBusy || togglingId !== ''}
                                onClick={() => { setConfirmDeleteId(''); setConfirmDeactivateId(isConfirming ? '' : product._id); }}
                                className="rounded-full border border-red-200 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                              >
                                Deactivate
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy || togglingId !== ''}
                                onClick={() => handleAvailabilityChange(product, true)}
                                className="rounded-full bg-[#8b5e3c] px-4 py-2 text-sm font-medium text-white hover:bg-[#70472c] disabled:opacity-50"
                              >
                                {isBusy ? 'Updating…' : 'Activate'}
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={isBusy || isDeleting || deletingId !== ''}
                              onClick={() => { setConfirmDeactivateId(''); setConfirmDeleteId(isDeleteConfirming ? '' : product._id); }}
                              className="rounded-full border border-red-300 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-50"
                            >
                              Delete
                            </button>
                          </div>
                        </div>

                        {isConfirming && (
                          <div role="region" aria-label={`Confirm deactivating ${product.name}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                            <p>
                              Deactivate <strong>{product.name}</strong>? Buyers will no longer see this product in the shop or be able to purchase it until reactivated.
                            </p>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleAvailabilityChange(product, false)}
                                className="rounded-full bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50"
                              >
                                {isBusy ? 'Deactivating…' : 'Confirm deactivate'}
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeactivateId('')}
                                className="underline disabled:opacity-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        )}
                        {isDeleteConfirming && (
                          <div role="region" aria-label={`Confirm deleting ${product.name}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-900">
                            <p>Delete <strong>{product.name}</strong> permanently? Products with existing orders or reviews can’t be deleted; deactivate those listings instead.</p>
                            <div className="flex items-center gap-3">
                              <button type="button" disabled={isDeleting} onClick={() => handleDeleteProduct(product)} className="rounded-full bg-red-700 px-4 py-2 font-medium text-white hover:bg-red-800 disabled:opacity-50">{isDeleting ? 'Deleting…' : 'Confirm delete'}</button>
                              <button type="button" disabled={isDeleting} onClick={() => setConfirmDeleteId('')} className="underline disabled:opacity-50">Cancel</button>
                            </div>
                          </div>
                        )}
                      </li>
                    );
                  })}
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
