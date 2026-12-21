/* eslint-disable react/prop-types */
import { useState, useEffect } from "react";
import { Star, RotateCcw, Check } from "lucide-react";

const PRICE_PRESETS = [
  { label: "Under ₹50", min: "", max: "50" },
  { label: "₹50 – ₹150", min: "50", max: "150" },
  { label: "₹150 – ₹500", min: "150", max: "500" },
  { label: "Over ₹500", min: "500", max: "" },
];

const RATING_OPTIONS = [
  { label: "4★ & above", value: "4" },
  { label: "3★ & above", value: "3" },
  { label: "All ratings", value: "" },
];

export default function FilterSidebar({
  facets,
  filters,
  onFilterChange,
  onClearAll,
  activeFilterCount,
}) {
  const [minInput, setMinInput] = useState(filters.minPrice || "");
  const [maxInput, setMaxInput] = useState(filters.maxPrice || "");

  useEffect(() => {
    setMinInput(filters.minPrice || "");
    setMaxInput(filters.maxPrice || "");
  }, [filters.minPrice, filters.maxPrice]);

  const handlePriceApply = (e) => {
    e.preventDefault();
    onFilterChange({
      minPrice: minInput.trim(),
      maxPrice: maxInput.trim(),
    });
  };

  const categories = facets?.categories || [];
  const totalMatching = facets?.totalMatchingWithoutCategory ?? 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-gray-800">
        <span className="text-xs font-extrabold uppercase tracking-wider text-gray-200">
          Filters
        </span>
        {activeFilterCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-400 hover:underline cursor-pointer"
          >
            <RotateCcw size={12} />
            Reset ({activeFilterCount})
          </button>
        )}
      </div>

      {/* Categories */}
      <div>
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
          Category
        </h4>
        <div className="space-y-1 max-h-60 overflow-y-auto pr-1">
          <button
            type="button"
            onClick={() => onFilterChange({ category: "all" })}
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
              !filters.category || filters.category.toLowerCase() === "all"
                ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                : "text-gray-300 hover:bg-gray-800/60"
            }`}
          >
            <span>All Products</span>
            <span className="text-[11px] font-bold opacity-75">
              {totalMatching}
            </span>
          </button>

          {categories.map((cat) => {
            const isSelected =
              filters.category?.toLowerCase() === cat.name.toLowerCase();
            return (
              <button
                key={cat.slug || cat.name}
                type="button"
                onClick={() => onFilterChange({ category: cat.name })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold capitalize transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-cyan-500/15 text-cyan-300 border border-cyan-500/30"
                    : "text-gray-300 hover:bg-gray-800/60"
                }`}
              >
                <span className="truncate pr-2">{cat.name}</span>
                <span className="text-[11px] font-bold opacity-75 shrink-0">
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Price Range */}
      <div className="pt-4 border-t border-gray-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
          Price Range
        </h4>

        <div className="flex flex-wrap gap-1.5 mb-3">
          {PRICE_PRESETS.map((preset) => {
            const isActive =
              (filters.minPrice || "") === preset.min &&
              (filters.maxPrice || "") === preset.max;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  onFilterChange({
                    minPrice: isActive ? "" : preset.min,
                    maxPrice: isActive ? "" : preset.max,
                  })
                }
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                  isActive
                    ? "bg-cyan-400 text-black border-transparent"
                    : "border-gray-800 text-gray-300 hover:border-cyan-500/40"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <form onSubmit={handlePriceApply} className="flex items-center gap-2">
          <input
            type="number"
            min="0"
            placeholder="Min ₹"
            value={minInput}
            onChange={(e) => setMinInput(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-[#070d19] border border-gray-800 text-white focus:outline-none focus:border-cyan-400"
          />
          <span className="text-gray-400 text-xs">–</span>
          <input
            type="number"
            min="0"
            placeholder="Max ₹"
            value={maxInput}
            onChange={(e) => setMaxInput(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-[#070d19] border border-gray-800 text-white focus:outline-none focus:border-cyan-400"
          />
          <button
            type="submit"
            className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-cyan-400 text-black hover:opacity-90 transition cursor-pointer shrink-0"
          >
            Go
          </button>
        </form>
      </div>

      {/* Minimum Rating */}
      <div className="pt-4 border-t border-gray-800">
        <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400 mb-3">
          Customer Rating
        </h4>
        <div className="space-y-1.5">
          {RATING_OPTIONS.map((opt) => {
            const isSelected = (filters.minRating || "") === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => onFilterChange({ minRating: opt.value })}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                  isSelected
                    ? "bg-amber-500/10 text-amber-400 border border-amber-500/30"
                    : "text-gray-300 hover:bg-gray-800/60"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {opt.value && (
                    <Star
                      size={13}
                      className="fill-amber-400 text-amber-400"
                    />
                  )}
                  {opt.label}
                </span>
                {isSelected && <Check size={13} />}
              </button>
            );
          })}
        </div>
      </div>

      {/* Availability */}
      <div className="pt-4 border-t border-gray-800">
        <label className="flex items-center justify-between cursor-pointer select-none">
          <div>
            <span className="text-xs font-bold text-gray-200 block">
              In Stock Only
            </span>
            <span className="text-[11px] text-gray-400">
              Hide unavailable items
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={filters.inStock === "true"}
            onClick={() =>
              onFilterChange({
                inStock: filters.inStock === "true" ? "" : "true",
              })
            }
            className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
              filters.inStock === "true" ? "bg-emerald-500" : "bg-gray-700"
            }`}
          >
            <span
              className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                filters.inStock === "true" ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </label>
      </div>
    </div>
  );
}
