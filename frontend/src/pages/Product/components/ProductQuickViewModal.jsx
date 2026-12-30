/* eslint-disable react/prop-types */
import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  X,
  Star,
  ShoppingCart,
  Plus,
  Minus,
  ShieldCheck,
  Truck,
  ExternalLink,
  Package,
  Loader2,
  Bell,
  BellRing,
} from "lucide-react";

export default function ProductQuickViewModal({
  product,
  isNotified = false,
  onClose,
  onAddToCart,
  onToggleNotify,
}) {
  const [quantity, setQuantity] = useState(1);
  const [adding, setAdding] = useState(false);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setQuantity(1);
    setImgError(false);
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const handleEsc = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [product, onClose]);

  if (!product) return null;

  const stock =
    product.stock && typeof product.stock === "object"
      ? Number(product.stock.value ?? 0)
      : Number(product.stock ?? 0);
  const unitInfo = product.sellingUnit || product.quantity;
  const categoryLabel =
    typeof product.category === "object"
      ? product.category?.name || "Grocery"
      : product.category || "Grocery";
  const isOutOfStock = stock <= 0;
  const maxAllowed = Math.max(1, Math.min(stock, 10));
  const imageUrl = !imgError ? product.image?.[0]?.url : null;
  const reviewCount = Number(
    product.noOfReviews ?? product.reviews?.length ?? 0,
  );

  const handleConfirmAdd = async () => {
    if (isOutOfStock || adding) return;
    setAdding(true);
    try {
      const ok = await onAddToCart(product, quantity);
      if (ok) onClose();
    } finally {
      setAdding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-view-title"
    >
      <div
        className="relative w-full max-w-[740px] max-h-[90vh] overflow-y-auto bg-[#0b1426] border border-gray-800 rounded-3xl shadow-2xl grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close quick view"
          className="absolute top-3.5 right-3.5 z-10 w-8 h-8 rounded-full bg-gray-800/90 text-gray-300 hover:bg-gray-700 hover:text-white flex items-center justify-center transition cursor-pointer"
        >
          <X size={16} />
        </button>

        {/* Image */}
        <div className="bg-[#070d19] p-6 sm:p-8 flex items-center justify-center min-h-[260px] md:min-h-[360px]">
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={product.name}
              onError={() => setImgError(true)}
              className="w-full max-h-64 md:max-h-72 object-contain rounded-xl"
            />
          ) : (
            <Package size={56} className="text-gray-500" />
          )}
        </div>

        {/* Details */}
        <div className="p-6 flex flex-col justify-between space-y-5 min-w-0">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-3 pr-9">
              <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-400">
                {categoryLabel}
              </span>
              <span
                className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                  isOutOfStock
                    ? "bg-rose-500/15 text-rose-400"
                    : "bg-emerald-500/15 text-emerald-400"
                }`}
              >
                {isOutOfStock ? "Out of Stock" : `In Stock (${stock} left)`}
              </span>
            </div>

            <h3
              id="quick-view-title"
              className="text-xl sm:text-2xl font-extrabold text-white capitalize mb-2 break-words"
            >
              {product.name}
            </h3>

            <div className="flex items-center gap-2.5 mb-3">
              <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/20 text-amber-400 text-xs font-bold">
                <Star size={12} className="fill-amber-400 text-amber-400" />
                {(product.ratings ?? 0).toFixed(1)}
              </div>
              <span className="text-xs text-gray-400">
                {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
              </span>
            </div>

            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed line-clamp-4 mb-4">
              {product.description || "Fresh everyday essential delivered fast."}
            </p>

            <div className="space-y-2 text-xs text-gray-400">
              <div className="flex items-center gap-2">
                <Truck size={14} className="text-cyan-400 shrink-0" />
                <span>
                  Pack:{" "}
                  <strong className="text-gray-200">
                    {unitInfo?.value || 1}{" "}
                    {unitInfo?.unit || "pcs"}
                  </strong>
                </span>
              </div>
              <div className="flex items-center gap-2">
                <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
                <span>100% quality checked & sealed</span>
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-gray-800 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <span className="text-[10px] uppercase tracking-wider text-gray-400 block font-bold">
                  Total Price
                </span>
                <span className="text-2xl font-black text-white">
                  ₹{((product.price || 0) * quantity).toFixed(2)}
                </span>
              </div>

              {!isOutOfStock && (
                <div className="flex items-center bg-[#070d19] border border-gray-800 rounded-xl p-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                    aria-label="Decrease quantity"
                    className="p-1.5 text-gray-300 hover:text-white cursor-pointer"
                  >
                    <Minus size={14} />
                  </button>
                  <span className="px-3 text-xs font-bold text-white min-w-[28px] text-center">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setQuantity((q) => Math.min(maxAllowed, q + 1))
                    }
                    aria-label="Increase quantity"
                    className="p-1.5 text-gray-300 hover:text-white cursor-pointer"
                  >
                    <Plus size={14} />
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {isOutOfStock ? (
                <button
                  type="button"
                  onClick={() => onToggleNotify?.(product)}
                  className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition cursor-pointer ${
                    isNotified
                      ? "bg-amber-500/15 text-amber-300 border border-amber-500/40 hover:bg-amber-500/25"
                      : "bg-slate-800 hover:bg-slate-700 text-amber-400 border border-amber-500/30"
                  }`}
                >
                  {isNotified ? <BellRing size={14} /> : <Bell size={14} />}
                  {isNotified ? "We'll Notify You" : "Notify Me"}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={adding}
                  onClick={handleConfirmAdd}
                  className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold bg-cyan-400 hover:bg-cyan-500 text-black transition cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                >
                  {adding ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <ShoppingCart size={14} />
                  )}
                  Add to Cart
                </button>
              )}

              <Link
                to={`/product/${product._id}`}
                onClick={onClose}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-xl text-xs font-bold border border-gray-700 text-gray-200 hover:bg-gray-800 transition no-underline whitespace-nowrap shrink-0"
              >
                Details
                <ExternalLink size={13} />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
