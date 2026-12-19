import toast from "react-hot-toast";
import { addCartItem } from "../utils/cart";
import { getApiError } from "../utils/api";
import useCart from "../hooks/useCart";

import useWishlist from "../hooks/useWishlist";
import { formatCurrency } from "../utils/formatCurrency";
import { Link } from "react-router-dom";
import { Heart } from "lucide-react";
import { toggleWishlistItem } from "../utils/wishlist";

/** @param {{ product: import("../types/domain").Product, onAddToCart?: (product: import("../types/domain").Product) => Promise<unknown> }} props */
function ProductCard({ product, onAddToCart }) {
  const { pending, loading } = useCart();
  const handleAdd = async () => {
    try { await (onAddToCart ? onAddToCart(product) : addCartItem(product)); toast.success("Added to cart"); }
    catch (error) { toast.error(getApiError(error, error.message)); }
  };
  const { items: savedItems, loading: wishlistLoading, pending: wishlistPending, error: wishlistError } = useWishlist();
  const wishlisted = savedItems.some((item) => item._id === product._id);
  const handleWishlistClick = async (event) => {
    event.preventDefault();
    event.stopPropagation();
    try {
      const saved = await toggleWishlistItem(product);
      toast.success(saved ? "Saved to your wishlist" : "Removed from your wishlist");
    } catch (error) { toast.error(getApiError(error, error.message)); }
  };

  const image =
    (typeof product.images?.[0] === "string" ? product.images[0] : null) ||
    product.images?.[0]?.url ||
    (typeof product.image === "string" ? product.image : null) ||
    product.image?.url ||
    "";

  const name = product.name || product.title || "Handmade Craft";

  return (
    <article className="group overflow-hidden rounded-2xl border border-stone-200 bg-white transition duration-300 hover:-translate-y-1 hover:shadow-xl">
      <div className="relative overflow-hidden bg-[#f4eadb]">
        <Link to={`/products/${product._id}`}>
        {image ? (
          <img
            src={image}
            alt={name}
            loading="lazy"
            className="h-64 w-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex h-64 items-center justify-center text-sm text-stone-500">
            Image unavailable
          </div>
        )}
        </Link>

        {/* Floating Wishlist Button */}
        <button
          type="button"
          onClick={handleWishlistClick}
          disabled={wishlistLoading || wishlistPending || !!wishlistError}
          aria-pressed={wishlisted}
          aria-label={wishlisted ? "Remove from saved items" : "Save to wishlist"}
          className={`absolute right-3 top-3 flex h-9 w-9 items-center justify-center rounded-full shadow-md backdrop-blur-sm transition ${
            wishlisted
              ? "bg-white text-rose-500 ring-2 ring-rose-200"
              : "bg-white/80 text-stone-500 hover:bg-white hover:text-rose-500"
          }`}
        >
          <Heart size={17} fill={wishlisted ? "currentColor" : "none"} strokeWidth={2} />
        </button>
      </div>

      <div className="p-5">
        <h3 className="truncate text-lg font-semibold text-stone-800">
          <Link
    to={`/products/${product._id}`}
    className="transition hover:text-[#8b5e3c]"
  >
          {name}
          </Link>
        </h3>

        <p className="mt-2 min-h-10 line-clamp-2 text-sm leading-5 text-stone-500">
          {product.description || "A unique creation made with care."}
        </p>

        <div className="mt-5 flex items-center justify-between gap-3">
          <p className="font-bold text-[#8b5e3c]">
            {formatCurrency(product.price)}
          </p>

            <button
              type="button"
              onClick={handleAdd}
              disabled={pending || loading || product.stock === 0}
              className="rounded-lg bg-[#8b5e3c] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#70472c]"
            >
              {product.stock === 0 ? "Out of stock" : pending ? "Updating..." : "Add to cart"}
            </button>
        </div>
      </div>
    </article>
  );
}

export default ProductCard;
