import { useEffect, useMemo, useState } from "react";
import api, { getApiError } from "../utils/api";
import toast from "react-hot-toast";
import Navbar from "../components/navBar";
import Footer from "../components/footer";
import ProductCard from "../components/ProductCard";
import useWishlist from "../hooks/useWishlist";
import useCart from "../hooks/useCart";
import { isPersonalizationEnabled, readRecentProductViews, recommendProducts, setPersonalizationEnabled } from "../utils/recommendations";

function HomePage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [personalizationEnabled, setPersonalizationEnabledState] = useState(isPersonalizationEnabled);
  const [personalizationRevision, setPersonalizationRevision] = useState(0);
  const { items: savedItems } = useWishlist();
  const { items: cartItems } = useCart();
  const recentViews = useMemo(() => readRecentProductViews(), [personalizationRevision]);
  const recommendations = useMemo(
    () => recommendProducts(products, { savedItems, cartItems, recentViews }),
    [products, savedItems, cartItems, recentViews],
  );
  const hasPersonalSignals = savedItems.length > 0 || cartItems.length > 0 || recentViews.length > 0;

  const togglePersonalization = () => {
    const nextValue = !personalizationEnabled;
    if (!setPersonalizationEnabled(nextValue)) {
      toast.error("Could not save this preference in browser storage.");
      return;
    }
    setPersonalizationEnabledState(nextValue);
    setPersonalizationRevision((value) => value + 1);
    toast.success(nextValue ? "Personalized recommendations are on for this account on this device." : "Personalization is off and recent browsing history was cleared.");
  };

  useEffect(() => {
    const fetchProducts = async () => {
      try {

        const response = await api.get(`/products`);
        const result = response.data;

        const productList = Array.isArray(result)
          ? result
          : result.products || result.data?.products || result.data || [];

        setProducts(Array.isArray(productList) ? productList : []);
      } catch (error) {
        console.error("Error fetching products:", error);
        toast.error(
          getApiError(error, "Unable to load products.")
        );
      } finally {
        setLoading(false);
      }
    };

    fetchProducts();
  }, []);

  return (
    <main className="min-h-screen bg-[#fffdf9] text-stone-800">
      <Navbar />
      {/* Hero Section */}
      <section className="flex min-h-[460px] items-center bg-[#f4eadb] px-6 py-16 sm:px-10 lg:px-[8%]">
        <div className="max-w-2xl">
          <p className="text-xs font-bold tracking-[0.25em] text-[#94633d]">
            HANDMADE WITH LOVE
          </p>

          <h1 className="mt-5 text-4xl font-bold leading-tight sm:text-5xl lg:text-6xl">
            Discover the Beauty of
            <span className="block text-[#a56d42]">
              Handmade Crafts
            </span>
          </h1>

          <p className="mt-5 max-w-xl leading-8 text-stone-600">
            Explore unique handmade creations from talented local artisans.
            Find something special for yourself or someone you love.
          </p>

          <a
            href="#products"
            className="mt-7 inline-block rounded-md bg-[#8b5e3c] px-6 py-3 font-semibold text-white transition hover:bg-[#70472c]"
          >
            Explore Products
          </a>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-6 pt-12 sm:px-10" aria-labelledby="recommendations-heading">
        <div className="rounded-3xl border border-[#eadfd3] bg-[#fff9f0] p-6 sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[#94633d]">A MORE PERSONAL COLLECTION</p>
              <h2 id="recommendations-heading" className="mt-2 text-2xl font-bold text-[#493324] sm:text-3xl">
                {personalizationEnabled && hasPersonalSignals ? "Picked around your interests" : "Crafts you might enjoy"}
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
                {personalizationEnabled
                  ? hasPersonalSignals
                    ? "Suggestions use your saved crafts, cart, and recent product views on this device."
                    : "Browse, save, or add crafts to your cart to shape future suggestions."
                  : "Turn on device-only personalization to shape suggestions from your saved crafts and recent views."}
              </p>
            </div>
            <button
              type="button"
              aria-pressed={personalizationEnabled}
              onClick={togglePersonalization}
              className={`shrink-0 rounded-full px-5 py-3 text-sm font-semibold transition ${personalizationEnabled ? "border border-[#8b5e3c] bg-white text-[#70472c]" : "bg-[#8b5e3c] text-white hover:bg-[#70472c]"}`}
            >
              {personalizationEnabled ? "Turn personalization off" : "Turn personalization on"}
            </button>
          </div>
          {personalizationEnabled && !loading && recommendations.length > 0 && (
            <div className="mt-7 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {recommendations.map((product) => <ProductCard key={product._id} product={product} />)}
            </div>
          )}
          {personalizationEnabled && !loading && recommendations.length === 0 && (
            <p role="status" className="mt-6 rounded-2xl bg-white/70 p-5 text-sm text-stone-600">
              No matching crafts are available right now. Check back as new handmade pieces arrive.
            </p>
          )}
        </div>
      </section>

      {/* Products Section */}
      <section
        id="products"
        className="mx-auto max-w-7xl px-6 py-16 sm:px-10"
      >
        <div className="mb-10 text-center">
          <p className="text-xs font-bold tracking-[0.25em] text-[#94633d]">
            OUR COLLECTION
          </p>

          <h2 className="mt-3 text-3xl font-bold sm:text-4xl">
            Discover Unique Crafts
          </h2>

          <p className="mt-3 text-stone-500">
            Handmade creations, made with care.
          </p>
        </div>

        {loading && (
          <p className="py-10 text-center text-stone-500">
            Loading products...
          </p>
        )}

        {!loading && products.length === 0 && (
          <p className="py-10 text-center text-stone-500">
            No products available yet.
          </p>
        )}

        {!loading && products.length > 0 && (
          <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {products.map((product, index) => (
              <ProductCard
                key={product._id || product.id || product.sku || index}
                product={product}
              />
            ))}
          </div>
        )}
      </section>
      <Footer />
    </main>
  );
}

export default HomePage;
