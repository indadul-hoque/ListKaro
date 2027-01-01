import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, ChevronRight, LayoutGrid, RefreshCw } from "lucide-react";
import { useCategoryStore } from "../../store";

export default function CategoriesSection() {
  const categoryScrollRef = useRef(null);
  const [failedImages, setFailedImages] = useState({});

  const { categories, loading, error, hasFetched, fetchCategories } =
    useCategoryStore();

  useEffect(() => {
    if (!hasFetched) {
      fetchCategories();
    }
  }, [hasFetched, fetchCategories]);

  const scrollCategories = (direction) => {
    if (categoryScrollRef.current) {
      categoryScrollRef.current.scrollBy({
        left: direction === "left" ? -320 : 320,
        behavior: "smooth",
      });
    }
  };

  const handleImageError = (id) => {
    setFailedImages((prev) => ({ ...prev, [id]: true }));
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-20">
      <div className="bg-[#031424] rounded-3xl p-6 sm:p-8 lg:p-12 shadow-2xl border border-slate-800/40">
        {/* Header & Scroll Controls */}
        <div className="flex items-end justify-between mb-8">
          <div>
            <h2 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight">
              Shop by Category
            </h2>
            <p className="text-sm text-slate-400 mt-1">
              Browse through our wide range of products
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => scrollCategories("left")}
              className="p-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700 text-white shadow-md active:scale-95 transition-transform duration-150 ease-out cursor-pointer transform-gpu"
              aria-label="Scroll left"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              onClick={() => scrollCategories("right")}
              className="p-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-600 hover:to-blue-700 text-white shadow-md active:scale-95 transition-transform duration-150 ease-out cursor-pointer transform-gpu"
              aria-label="Scroll right"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>

        {/* Categories Content */}
        {loading && categories.length === 0 ? (
          <div className="flex gap-5 overflow-x-auto pb-4 scrollbar-none">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="flex-none w-36 sm:w-44 bg-[#061b2e] rounded-2xl p-3 border border-slate-800/60 animate-pulse"
              >
                <div className="aspect-square rounded-xl bg-slate-900 mb-3" />
                <div className="h-3.5 w-2/3 mx-auto rounded bg-slate-800" />
              </div>
            ))}
          </div>
        ) : error && categories.length === 0 ? (
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 rounded-2xl bg-[#061b2e] border border-slate-800/60 p-5 text-sm text-slate-300">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => fetchCategories()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25 font-semibold text-xs transition cursor-pointer"
            >
              <RefreshCw size={14} />
              Retry
            </button>
          </div>
        ) : categories.length === 0 ? (
          <div className="rounded-2xl bg-[#061b2e] border border-slate-800/60 p-6 text-center text-sm text-slate-400">
            No categories available yet.
          </div>
        ) : (
          <div
            className="flex gap-5 overflow-x-auto pb-4 scrollbar-none snap-x snap-mandatory transform-gpu"
            ref={categoryScrollRef}
            style={{
              scrollbarWidth: "none",
              msOverflowStyle: "none",
              WebkitOverflowScrolling: "touch",
            }}
          >
            {categories.map((cat) => {
              const catKey = cat._id || cat.slug || cat.name;
              const imgUrl = !failedImages[catKey] ? cat.image?.url : null;

              return (
                <Link
                  to={`/products?category=${encodeURIComponent(cat.name)}`}
                  key={catKey}
                  className="flex-none w-36 sm:w-44 bg-[#061b2e] rounded-2xl p-3 border border-slate-800/60 text-center shadow-sm group hover:border-cyan-500/40 transition-all duration-200 ease-out snap-start transform-gpu backface-hidden"
                >
                  <div className="aspect-square rounded-xl bg-slate-950 overflow-hidden mb-3 flex items-center justify-center transform-gpu">
                    {imgUrl ? (
                      <img
                        src={imgUrl}
                        alt={cat.name}
                        loading="lazy"
                        onError={() => handleImageError(catKey)}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 ease-out transform-gpu will-change-transform"
                      />
                    ) : (
                      <LayoutGrid
                        size={32}
                        className="text-cyan-500/60 group-hover:text-cyan-400 transition-colors"
                      />
                    )}
                  </div>
                  <span className="font-bold text-slate-200 text-xs sm:text-sm group-hover:text-cyan-400 transition-colors duration-200 block truncate capitalize">
                    {cat.name}
                  </span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
