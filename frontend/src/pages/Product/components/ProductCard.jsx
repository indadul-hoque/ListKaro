/* eslint-disable react/prop-types */
import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Star,
  Plus,
  Minus,
  ShoppingCart,
  Heart,
  Eye,
  Package,
  Clock,
  Loader2,
  Bell,
  BellRing,
} from "lucide-react";

const formatUnitLabel = (quantity) => {
  if (!quantity?.unit) return null;
  const val = quantity.value > 1 ? `${quantity.value} ` : "";
  return `${val}${quantity.unit}`;
};

export default function ProductCard({
  product,
  viewMode = "grid",
  cartQty = 0,
  isWishlisted = false,
  isNotified = false,
  onAddToCart,
  onUpdateCartQty,
  onToggleWishlist,
  onToggleNotify,
  onQuickView,
}) {
  const [imgError, setImgError] = useState(false);
  const [mutating, setMutating] = useState(false);

  console.log(product);
  const stock =
    product.stock && typeof product.stock === "object"
      ? Number(product.stock.value ?? 0)
      : Number(product.stock ?? 0);
  const isOutOfStock = stock <= 0;
  const isLowStock = stock > 0 && stock <= 5;
  const unitLabel = formatUnitLabel(product.sellingUnit || product.quantity);
  const categoryLabel =
    typeof product.category === "object"
      ? product.category?.name || "Grocery"
      : product.category || "Grocery";
  const imageUrl = !imgError ? product.image?.[0]?.url : null;
  const ratingValue = Number(product.ratings ?? 0);
  const reviewCount = Number(
    product.noOfReviews ?? product.reviews?.length ?? 0,
  );

  const handleAdd = async () => {
    if (isOutOfStock || mutating) return;
    setMutating(true);
    try {
      await onAddToCart(product);
    } finally {
      setMutating(false);
    }
  };

  const handleQtyChange = async (nextQty) => {
    if (mutating) return;
    setMutating(true);
    try {
      await onUpdateCartQty(product, nextQty);
    } finally {
      setMutating(false);
    }
  };

  const isList = viewMode === "list";

  return (
    <article
      className={`bg-[#0b1426] border border-gray-800/80 rounded-2xl overflow-hidden shadow-sm hover:shadow-lg hover:border-cyan-500/40 transition-all duration-200 group flex ${
        isList ? "flex-col sm:flex-row" : "flex-col"
      } ${isOutOfStock ? "opacity-80" : ""}`}
    >
      {/* Image Area */}
      <div
        className={`relative bg-[#070d19]/70 flex items-center justify-center overflow-hidden shrink-0 ${
          isList ? "w-full sm:w-52 h-48 sm:h-auto p-4" : "h-48 p-4"
        }`}
      >
        <Link
          to={`/product/${product._id}`}
          className="w-full h-full flex items-center justify-center"
        >
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={product.name}
              loading="lazy"
              onError={() => setImgError(true)}
              className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="flex flex-col items-center justify-center text-gray-600 gap-1.5">
              <Package size={36} strokeWidth={1.5} />
              <span className="text-[10px] font-semibold uppercase tracking-wider">
                No Image
              </span>
            </div>
          )}
        </Link>

        {/* Top Left Badges */}
        <div className="absolute top-2.5 left-2.5 flex flex-col gap-1.5 items-start">
          <span className="bg-slate-950/90 text-cyan-400 text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full backdrop-blur-sm">
            {categoryLabel}
          </span>
          {isLowStock && (
            <span className="bg-amber-500 text-black text-[10px] font-extrabold px-2 py-0.5 rounded-full shadow-sm">
              Only {stock} left
            </span>
          )}
          {isOutOfStock && (
            <span className="bg-rose-600 text-white text-[10px] font-extrabold px-2 py-0.5 rounded-full shadow-sm">
              Out of Stock
            </span>
          )}
        </div>

        {/* Top Right Quick Actions */}
        <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => onToggleWishlist(product._id)}
            aria-label={
              isWishlisted ? "Remove from wishlist" : "Add to wishlist"
            }
            className={`w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md border transition-all cursor-pointer ${
              isWishlisted
                ? "bg-rose-500 text-white border-rose-500 shadow-sm"
                : "bg-slate-900/80 text-gray-300 border-gray-700/70 hover:text-rose-400"
            }`}
          >
            <Heart size={14} className={isWishlisted ? "fill-current" : ""} />
          </button>

          <button
            type="button"
            onClick={() => onQuickView(product)}
            aria-label={`Quick view ${product.name}`}
            className="w-8 h-8 rounded-full flex items-center justify-center bg-slate-900/80 text-gray-300 border border-gray-700/70 hover:text-cyan-400 backdrop-blur-md transition-all cursor-pointer sm:opacity-0 sm:group-hover:opacity-100"
          >
            <Eye size={14} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="p-4 flex flex-col flex-1 min-w-0">
        {/* Pack Size, Stock Status & Delivery Meta */}
        <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
          <div className="flex items-center gap-1.5">
            {unitLabel && (
              <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-800/90 text-gray-300">
                {unitLabel}
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold ${
                isOutOfStock
                  ? "bg-rose-500/15 text-rose-400 border border-rose-500/25"
                  : "bg-emerald-500/15 text-emerald-400 border border-emerald-500/25"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isOutOfStock ? "bg-rose-400" : "bg-emerald-400"
                }`}
              />
              {isOutOfStock ? "Out of Stock" : "In Stock"}
            </span>
          </div>
          {!isOutOfStock && (
            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-emerald-400">
              <Clock size={11} />
              45 min
            </span>
          )}
        </div>

        {/* Title */}
        <Link
          to={`/product/${product._id}`}
          className="no-underline text-white hover:text-cyan-400 transition-colors"
        >
          <h3
            className="font-bold text-sm leading-snug line-clamp-2 capitalize mb-1"
            title={product.name}
          >
            {product.name}
          </h3>
        </Link>

        {/* Description */}
        <p
          className={`text-xs text-gray-400 mb-3 ${
            isList ? "line-clamp-2" : "line-clamp-1"
          }`}
          title={product.description}
        >
          {product.description || "Fresh quality everyday essential."}
        </p>

        {/* Ratings */}
        <div className="flex items-center gap-2 mb-4">
          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-400">
            <Star size={12} className="fill-amber-400 text-amber-400" />
            <span className="text-[11px] font-bold">
              {ratingValue > 0 ? ratingValue.toFixed(1) : "New"}
            </span>
          </div>
          {reviewCount > 0 && (
            <span className="text-[11px] text-gray-400">
              ({reviewCount} {reviewCount === 1 ? "review" : "reviews"})
            </span>
          )}
        </div>

        {/* Price + Cart Action Footer */}
        <div className="flex items-center justify-between gap-3 mt-auto pt-3 border-t border-gray-800/80">
          <div className="flex flex-col">
            <span className="text-lg font-black text-white leading-none">
              ₹{Number(product.price || 0).toFixed(2)}
            </span>
            {unitLabel && (
              <span className="text-[10px] text-gray-400 mt-0.5">
                per {unitLabel}
              </span>
            )}
          </div>

          {isOutOfStock ? (
            <button
              type="button"
              onClick={() => onToggleNotify?.(product)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition-all active:scale-95 cursor-pointer ${
                isNotified
                  ? "bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25"
                  : "bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30"
              }`}
            >
              {isNotified ? <BellRing size={14} /> : <Bell size={14} />}
              {isNotified ? "Notified" : "Notify Me"}
            </button>
          ) : cartQty > 0 ? (
            <div className="flex items-center bg-cyan-400 text-black rounded-xl shadow-sm overflow-hidden">
              <button
                type="button"
                disabled={mutating}
                onClick={() => handleQtyChange(cartQty - 1)}
                aria-label="Decrease quantity"
                className="px-2.5 py-2 hover:bg-black/10 transition cursor-pointer disabled:opacity-50"
              >
                <Minus size={14} strokeWidth={2.5} />
              </button>
              <span className="px-2 text-xs font-extrabold min-w-[24px] text-center">
                {mutating ? (
                  <Loader2 size={13} className="animate-spin mx-auto" />
                ) : (
                  cartQty
                )}
              </span>
              <button
                type="button"
                disabled={mutating || cartQty >= stock}
                onClick={() => handleQtyChange(cartQty + 1)}
                aria-label="Increase quantity"
                className="px-2.5 py-2 hover:bg-black/10 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Plus size={14} strokeWidth={2.5} />
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={mutating}
              onClick={handleAdd}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-cyan-400 hover:bg-cyan-500 text-black shadow-sm transition-all active:scale-95 cursor-pointer disabled:opacity-60"
            >
              {mutating ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <ShoppingCart size={14} />
              )}
              Add
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
