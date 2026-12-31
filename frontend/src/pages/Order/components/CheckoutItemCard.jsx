/* eslint-disable react/prop-types */
import { Package } from "lucide-react";

export default function CheckoutItemCard({ item }) {
  const imgUrl = item.image?.[0]?.url;
  const unitInfo = item.sellingUnit || item.unitQuantity;
  const packLabel = unitInfo?.unit
    ? `${unitInfo.value > 1 ? `${unitInfo.value} ` : ""}${unitInfo.unit}`
    : null;
  const unitPrice = Number(item.price || 0);
  const qty = Number(item.quantity || 1);
  const lineTotal = unitPrice * qty;

  return (
    <div className="flex items-start gap-3 p-3 rounded-2xl bg-[#070d19]/70 border border-gray-800/80">
      <div className="w-14 h-14 rounded-xl bg-slate-900 border border-gray-800 flex items-center justify-center overflow-hidden shrink-0 p-1">
        {imgUrl ? (
          <img
            src={imgUrl}
            alt={item.name}
            className="w-full h-full object-contain"
          />
        ) : (
          <Package size={20} className="text-gray-500" />
        )}
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-xs font-bold text-white capitalize truncate m-0">
            {item.name}
          </h3>
          <span className="text-xs font-extrabold text-white shrink-0">
            ₹{lineTotal.toFixed(2)}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 mt-1">
          {item.category && (
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-cyan-500/10 text-cyan-400">
              {item.category}
            </span>
          )}
          {packLabel && (
            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-gray-800 text-gray-300">
              Pack: {packLabel}
            </span>
          )}
        </div>

        {item.description && (
          <p className="text-[11px] text-gray-400 line-clamp-1 mt-1 mb-0">
            {item.description}
          </p>
        )}

        <div className="flex items-center justify-between text-[11px] text-gray-400 mt-1.5">
          <span>
            Qty: <strong className="text-gray-200">{qty}</strong>
          </span>
          <span>₹{unitPrice.toFixed(2)} each</span>
        </div>
      </div>
    </div>
  );
}
