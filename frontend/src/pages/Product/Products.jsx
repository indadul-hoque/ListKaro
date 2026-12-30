import { useEffect, useMemo, useState, useCallback } from "react";
import {
  Link,
  useLocation,
  useNavigate,
  useSearchParams,
} from "react-router-dom";
import toast from "react-hot-toast";
import {
  Search,
  SlidersHorizontal,
  X,
  LayoutGrid,
  List,
  ArrowUpDown,
  PackageX,
  AlertTriangle,
  RefreshCw,
  ShoppingBag,
  ArrowRight,
  Upload,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import {
  useAuthStore,
  useCartStore,
  useProductStore,
} from "../../store/authStore";
import { getApiErrorMessage } from "../../api/errorHandler";
import Footer from "../../components/Common/Footer";
import ProductCard from "./components/ProductCard";
import FilterSidebar from "./components/FilterSidebar";
import ProductSkeleton from "./components/ProductSkeleton";
import ProductQuickViewModal from "./components/ProductQuickViewModal";

const SORT_OPTIONS = [
  { value: "featured", label: "Featured" },
  { value: "popular", label: "Most Popular" },
  { value: "price_asc", label: "Price: Low to High" },
  { value: "price_desc", label: "Price: High to Low" },
  { value: "rating_desc", label: "Top Rated" },
  { value: "newest", label: "Newest Arrivals" },
];

const LIMIT_OPTIONS = [12, 24, 36];

const buildPageRange = (current, total) => {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages = [1];
  if (current > 3) pages.push("...");
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let i = start; i <= end; i++) pages.push(i);
  if (current < total - 2) pages.push("...");
  pages.push(total);
  return pages;
};

export default function Products() {
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const {
    products,
    pagination,
    facets,
    loading,
    error,
    wishlistIds,
    notifyIds,
    toggleWishlist,
    toggleNotify,
    fetchProducts,
  } = useProductStore();

  const {
    cartItems,
    fetchCartItems,
    addToCart,
    updateQuantity,
    getCartCount,
    getTotalCartPrice,
  } = useCartStore();

  const { isAuthenticated } = useAuthStore();

  // Derive normalized filters directly from URL query string
  const filters = useMemo(() => {
    const search =
      searchParams.get("search") || searchParams.get("keyword") || "";
    const category = searchParams.get("category") || "all";
    const minPrice = searchParams.get("minPrice") || "";
    const maxPrice = searchParams.get("maxPrice") || "";
    const minRating = searchParams.get("minRating") || "";
    const inStock = searchParams.get("inStock") || "";
    const sort = searchParams.get("sort") || "featured";
    const page = Math.max(
      1,
      parseInt(searchParams.get("page") || "1", 10) || 1,
    );
    const limit = LIMIT_OPTIONS.includes(Number(searchParams.get("limit")))
      ? Number(searchParams.get("limit"))
      : 12;

    return {
      search,
      category,
      minPrice,
      maxPrice,
      minRating,
      inStock,
      sort,
      page,
      limit,
    };
  }, [searchParams]);

  const [searchInput, setSearchInput] = useState(filters.search);
  const [viewMode, setViewMode] = useState("grid");
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState(null);

  // Sync local search input when URL changes externally (e.g. Navbar search)
  useEffect(() => {
    setSearchInput(filters.search);
  }, [filters.search]);

  // Helper to update URL search params cleanly
  const updateParams = useCallback(
    (updates, resetPage = true) => {
      const next = new URLSearchParams(searchParams);
      next.delete("keyword");

      Object.entries(updates).forEach(([key, value]) => {
        if (
          value === undefined ||
          value === null ||
          value === "" ||
          (key === "category" && String(value).toLowerCase() === "all") ||
          (key === "sort" && value === "featured")
        ) {
          next.delete(key);
        } else {
          next.set(key, String(value));
        }
      });

      if (resetPage && updates.page === undefined) {
        next.delete("page");
      }

      setSearchParams(next, { replace: false });
    },
    [searchParams, setSearchParams],
  );

  // Debounce inline search typing -> URL
  useEffect(() => {
    if (searchInput.trim() === filters.search.trim()) return undefined;
    const timer = setTimeout(() => {
      updateParams({ search: searchInput.trim() });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, updateParams]);

  // Fetch products whenever URL filters change
  const loadCatalog = useCallback(() => {
    fetchProducts({
      search: filters.search,
      category:
        filters.category.toLowerCase() !== "all" ? filters.category : undefined,
      minPrice: filters.minPrice,
      maxPrice: filters.maxPrice,
      minRating: filters.minRating,
      inStock: filters.inStock,
      sort: filters.sort,
      page: filters.page,
      limit: filters.limit,
    });
  }, [fetchProducts, filters]);

  useEffect(() => {
    loadCatalog();
  }, [loadCatalog]);

  // Load authenticated user's cart so product cards reflect live quantities
  useEffect(() => {
    if (isAuthenticated) {
      fetchCartItems();
    }
  }, [isAuthenticated, fetchCartItems]);

  // Lock body scroll when mobile filter drawer is open
  useEffect(() => {
    if (!mobileFiltersOpen) return undefined;
    const handleEsc = (e) => {
      if (e.key === "Escape") setMobileFiltersOpen(false);
    };
    window.addEventListener("keydown", handleEsc);
    return () => window.removeEventListener("keydown", handleEsc);
  }, [mobileFiltersOpen]);

  // Map productId -> quantity currently in cart for O(1) card lookup
  const cartQtyMap = useMemo(() => {
    const map = new Map();
    if (!isAuthenticated || !Array.isArray(cartItems)) return map;
    cartItems.forEach((item) => {
      const id = item._id || item.productId?._id || item.productId;
      if (id) {
        map.set(String(id), Number(item.quantity) || 0);
      }
    });
    return map;
  }, [cartItems, isAuthenticated]);

  const requireAuth = () => {
    if (!isAuthenticated) {
      toast.error("Please sign in to add items to your cart");
      navigate("/login", { state: { from: location } });
      return false;
    }
    return true;
  };

  const handleAddToCart = async (product, qty = 1) => {
    if (!requireAuth()) return false;
    try {
      await addToCart(product._id, Number(qty) || 1);
      toast.success(`Added ${product.name} to cart`);
      return true;
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not add item to cart"));
      return false;
    }
  };

  const handleUpdateCartQty = async (product, nextQty) => {
    if (!requireAuth()) return;
    try {
      await updateQuantity(product._id, nextQty);
      if (nextQty <= 0) {
        toast.success(`Removed ${product.name} from cart`);
      }
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not update cart quantity"));
    }
  };

  const handleToggleWishlist = (productId) => {
    const added = toggleWishlist(productId);
    toast.success(added ? "Saved to wishlist" : "Removed from wishlist");
  };

  const handleToggleNotify = (product) => {
    const subscribed = toggleNotify(product._id);
    if (subscribed) {
      toast.success(`We'll notify you when ${product.name} is back in stock!`);
    } else {
      toast.success(`Stock notification removed for ${product.name}`);
    }
  };

  const handleClearAllFilters = () => {
    setSearchInput("");
    setSearchParams({}, { replace: false });
  };

  // Active filter chips for quick inspection and removal
  const activeChips = useMemo(() => {
    const chips = [];
    if (filters.search) {
      chips.push({
        key: "search",
        label: `Search: "${filters.search}"`,
        onRemove: () => {
          setSearchInput("");
          updateParams({ search: "" });
        },
      });
    }
    if (filters.category && filters.category.toLowerCase() !== "all") {
      chips.push({
        key: "category",
        label: `Category: ${filters.category}`,
        onRemove: () => updateParams({ category: "all" }),
      });
    }
    if (filters.minPrice || filters.maxPrice) {
      const priceLabel =
        filters.minPrice && filters.maxPrice
          ? `₹${filters.minPrice} – ₹${filters.maxPrice}`
          : filters.minPrice
            ? `From ₹${filters.minPrice}`
            : `Under ₹${filters.maxPrice}`;
      chips.push({
        key: "price",
        label: priceLabel,
        onRemove: () => updateParams({ minPrice: "", maxPrice: "" }),
      });
    }
    if (filters.minRating) {
      chips.push({
        key: "rating",
        label: `${filters.minRating}★ & above`,
        onRemove: () => updateParams({ minRating: "" }),
      });
    }
    if (filters.inStock === "true") {
      chips.push({
        key: "inStock",
        label: "In Stock Only",
        onRemove: () => updateParams({ inStock: "" }),
      });
    }
    return chips;
  }, [filters, updateParams]);

  const totalProducts = pagination?.total ?? products.length;
  const currentPage = pagination?.page ?? 1;
  const totalPages = pagination?.totalPages ?? 1;
  const perPage = pagination?.limit ?? filters.limit;
  const startItem = totalProducts === 0 ? 0 : (currentPage - 1) * perPage + 1;
  const endItem = Math.min(totalProducts, currentPage * perPage);

  const cartCount = isAuthenticated ? getCartCount() : 0;
  const cartTotal = isAuthenticated ? getTotalCartPrice() : 0;

  const pageHeading = filters.search
    ? `Results for "${filters.search}"`
    : filters.category && filters.category.toLowerCase() !== "all"
      ? filters.category
      : "All Groceries & Essentials";

  return (
    <div className="min-h-screen flex flex-col bg-[#070d19] text-white transition-colors duration-200">
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Catalog Header + Inline Search + Upload List CTA */}
        <div className="bg-[#0b1426] border border-gray-800/80 rounded-2xl p-5 sm:p-6 mb-6 shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs text-gray-400 mb-1">
                <Link to="/" className="hover:text-cyan-400 transition-colors">
                  Home
                </Link>
                <span>/</span>
                <span className="text-gray-200 font-semibold capitalize">
                  {filters.category.toLowerCase() === "all"
                    ? "Products"
                    : filters.category}
                </span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight capitalize text-white">
                {pageHeading}
              </h1>
              <p className="text-xs sm:text-sm text-gray-400 mt-1">
                {loading
                  ? "Updating catalog..."
                  : totalProducts > 0
                    ? `Showing ${startItem}–${endItem} of ${totalProducts} products`
                    : "No matching products found"}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
              {/* Inline Catalog Search */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  updateParams({ search: searchInput.trim() });
                }}
                className="relative flex-1 sm:w-72 md:w-80"
              >
                <Search
                  size={16}
                  className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder="Filter catalog by name or item..."
                  aria-label="Search products in catalog"
                  className="w-full pl-10 pr-9 py-2.5 rounded-xl text-xs sm:text-sm bg-[#070d19] border border-gray-800 text-white placeholder-gray-500 focus:outline-none focus:border-cyan-400 transition"
                />
                {searchInput && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput("");
                      updateParams({ search: "" });
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-200 cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </form>

              <Link
                to="/uploadlist"
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 transition no-underline shrink-0"
              >
                <Upload size={14} />
                Upload Shopping List
              </Link>
            </div>
          </div>
        </div>

        {/* Main 2-Column Layout: Sidebar + Results */}
        <div className="flex flex-col lg:flex-row gap-6 items-start">
          {/* Desktop Sticky Filter Sidebar */}
          <aside className="hidden lg:block w-64 xl:w-72 shrink-0 bg-[#0b1426] border border-gray-800/80 rounded-2xl p-5 sticky top-28 shadow-sm">
            <FilterSidebar
              facets={facets}
              filters={filters}
              onFilterChange={(updates) => updateParams(updates)}
              onClearAll={handleClearAllFilters}
              activeFilterCount={activeChips.length}
            />
          </aside>

          {/* Right Results Column */}
          <div className="flex-1 min-w-0 w-full">
            {/* Toolbar */}
            <div className="bg-[#0b1426] border border-gray-800/80 rounded-2xl px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMobileFiltersOpen(true)}
                  className="lg:hidden inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold bg-[#070d19] border border-gray-800 text-gray-200 cursor-pointer"
                >
                  <SlidersHorizontal size={14} className="text-cyan-400" />
                  Filters
                  {activeChips.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-cyan-400 text-black font-extrabold">
                      {activeChips.length}
                    </span>
                  )}
                </button>

                <span className="hidden sm:inline text-xs font-semibold text-gray-400">
                  {facets?.totalAll
                    ? `${facets.totalAll} total items in store`
                    : "Fresh daily stock"}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 ml-auto">
                {/* Sort Selector */}
                <div className="flex items-center gap-1.5 bg-[#070d19] border border-gray-800 rounded-xl px-2.5 py-1.5">
                  <ArrowUpDown size={13} className="text-gray-400 shrink-0" />
                  <select
                    aria-label="Sort products"
                    value={filters.sort}
                    onChange={(e) => updateParams({ sort: e.target.value })}
                    className="bg-transparent border-none rounded text-xs font-semibold text-gray-200 focus:outline-none cursor-pointer pr-1"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="bg-[#0b1426] text-white"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Items Per Page */}
                <select
                  aria-label="Items per page"
                  value={filters.limit}
                  onChange={(e) =>
                    updateParams({ limit: Number(e.target.value) })
                  }
                  className="bg-[#070d19] border border-gray-800 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-gray-200 focus:outline-none cursor-pointer"
                >
                  {LIMIT_OPTIONS.map((n) => (
                    <option
                      key={n}
                      value={n}
                      className="bg-[#0b1426] text-white"
                    >
                      {n} / page
                    </option>
                  ))}
                </select>

                {/* View Mode Toggle */}
                <div className="flex items-center bg-[#070d19] border border-gray-800 rounded-xl p-1">
                  <button
                    type="button"
                    onClick={() => setViewMode("grid")}
                    aria-label="Grid view"
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      viewMode === "grid"
                        ? "bg-cyan-400 text-black shadow-xs"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    <LayoutGrid size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("list")}
                    aria-label="List view"
                    className={`p-1.5 rounded-lg transition cursor-pointer ${
                      viewMode === "list"
                        ? "bg-cyan-400 text-black shadow-xs"
                        : "text-gray-400 hover:text-white"
                    }`}
                  >
                    <List size={14} />
                  </button>
                </div>
              </div>
            </div>

            {/* Active Filter Chips */}
            {activeChips.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 mb-5">
                {activeChips.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 capitalize"
                  >
                    {chip.label}
                    <button
                      type="button"
                      onClick={chip.onRemove}
                      aria-label={`Remove ${chip.label}`}
                      className="hover:text-rose-400 transition cursor-pointer"
                    >
                      <X size={12} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={handleClearAllFilters}
                  className="text-xs font-bold text-gray-400 hover:text-rose-400 px-2 py-1 cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* API Error State */}
            {error && !loading && (
              <div className="bg-rose-950/25 border border-rose-900/50 rounded-2xl p-6 mb-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <AlertTriangle
                    size={22}
                    className="text-rose-400 shrink-0 mt-0.5"
                  />
                  <div>
                    <h3 className="text-sm font-bold text-rose-300">
                      Unable to load products
                    </h3>
                    <p className="text-xs text-rose-400 mt-0.5">{error}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={loadCatalog}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white transition cursor-pointer shrink-0"
                >
                  <RefreshCw size={13} />
                  Retry
                </button>
              </div>
            )}

            {/* Loading Skeleton */}
            {loading && (
              <ProductSkeleton count={filters.limit} viewMode={viewMode} />
            )}

            {/* Empty State */}
            {!loading && !error && products.length === 0 && (
              <div className="flex flex-col items-center justify-center text-center py-16 px-6 bg-[#0b1426] border border-dashed border-gray-800 rounded-3xl my-4">
                <div className="p-4 bg-cyan-400/10 text-cyan-400 rounded-full mb-4">
                  <PackageX size={40} strokeWidth={1.5} />
                </div>
                <h2 className="text-lg font-extrabold text-white mb-1.5">
                  No matching products found
                </h2>
                <p className="text-xs sm:text-sm text-gray-400 max-w-md mb-6 leading-relaxed">
                  {activeChips.length > 0
                    ? "Try adjusting or clearing your active search terms and filters to explore more items."
                    : "Our catalog is currently being restocked. Please check back shortly."}
                </p>
                {activeChips.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="px-5 py-2.5 rounded-xl text-xs font-bold bg-cyan-400 hover:bg-cyan-500 text-black transition cursor-pointer"
                  >
                    Reset All Filters
                  </button>
                )}
              </div>
            )}

            {/* Products Grid / List */}
            {!loading && !error && products.length > 0 && (
              <>
                <div
                  className={
                    viewMode === "list"
                      ? "space-y-4"
                      : "grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5"
                  }
                >
                  {products.map((product) => (
                    <ProductCard
                      key={product._id}
                      product={product}
                      viewMode={viewMode}
                      cartQty={cartQtyMap.get(String(product._id)) || 0}
                      isWishlisted={wishlistIds.includes(product._id)}
                      isNotified={notifyIds.includes(product._id)}
                      onAddToCart={(prod) => handleAddToCart(prod, 1)}
                      onUpdateCartQty={handleUpdateCartQty}
                      onToggleWishlist={handleToggleWishlist}
                      onToggleNotify={handleToggleNotify}
                      onQuickView={setQuickViewProduct}
                    />
                  ))}
                </div>

                {/* Pagination */}
                {totalPages > 1 && (
                  <nav
                    aria-label="Catalog pagination"
                    className="mt-8 flex flex-wrap items-center justify-between gap-4 bg-[#0b1426] border border-gray-800/80 rounded-2xl px-4 py-3"
                  >
                    <span className="text-xs text-gray-400 font-medium">
                      Page <strong className="text-white">{currentPage}</strong>{" "}
                      of <strong className="text-white">{totalPages}</strong>
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={currentPage <= 1}
                        onClick={() =>
                          updateParams({ page: currentPage - 1 }, false)
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border border-gray-800 text-gray-200 hover:bg-gray-800 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                      >
                        <ChevronLeft size={14} />
                        Prev
                      </button>

                      {buildPageRange(currentPage, totalPages).map(
                        (item, idx) =>
                          item === "..." ? (
                            <span
                              key={`dots-${idx}`}
                              className="px-2 text-xs text-gray-500"
                            >
                              ...
                            </span>
                          ) : (
                            <button
                              key={item}
                              type="button"
                              onClick={() =>
                                updateParams({ page: item }, false)
                              }
                              className={`w-8 h-8 rounded-xl text-xs font-bold transition cursor-pointer ${
                                item === currentPage
                                  ? "bg-cyan-400 text-black shadow-sm"
                                  : "text-gray-300 hover:bg-gray-800"
                              }`}
                            >
                              {item}
                            </button>
                          ),
                      )}

                      <button
                        type="button"
                        disabled={currentPage >= totalPages}
                        onClick={() =>
                          updateParams({ page: currentPage + 1 }, false)
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold border border-gray-800 text-gray-200 hover:bg-gray-800 disabled:opacity-40 disabled:pointer-events-none cursor-pointer"
                      >
                        Next
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </main>

      {/* Mobile Slide-Over Filter Drawer */}
      {mobileFiltersOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="Product filters"
        >
          <div
            className="fixed inset-0 bg-black/65 backdrop-blur-xs"
            onClick={() => setMobileFiltersOpen(false)}
          />
          <div className="relative z-10 w-80 max-w-[85vw] h-full bg-[#0b1426] border-r border-gray-800 p-5 overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <span className="text-sm font-black uppercase tracking-wider text-white">
                Refine Catalog
              </span>
              <button
                type="button"
                onClick={() => setMobileFiltersOpen(false)}
                aria-label="Close filters"
                className="p-1.5 rounded-lg bg-gray-800 text-gray-300 cursor-pointer"
              >
                <X size={16} />
              </button>
            </div>
            <FilterSidebar
              facets={facets}
              filters={filters}
              onFilterChange={(updates) => {
                updateParams(updates);
              }}
              onClearAll={() => {
                handleClearAllFilters();
                setMobileFiltersOpen(false);
              }}
              activeFilterCount={activeChips.length}
            />
            <button
              type="button"
              onClick={() => setMobileFiltersOpen(false)}
              className="mt-6 w-full py-2.5 rounded-xl text-xs font-bold bg-cyan-400 text-black cursor-pointer"
            >
              Show {totalProducts} Results
            </button>
          </div>
        </div>
      )}

      {/* Quick View Modal */}
      <ProductQuickViewModal
        product={quickViewProduct}
        isNotified={
          quickViewProduct ? notifyIds.includes(quickViewProduct._id) : false
        }
        onClose={() => setQuickViewProduct(null)}
        onAddToCart={handleAddToCart}
        onToggleNotify={handleToggleNotify}
      />

      {/* Sticky Floating Cart Bar when user has items */}
      {isAuthenticated && cartCount > 0 && (
        <div className="sticky bottom-4 z-30 max-w-md mx-auto px-4 mb-4">
          <Link
            to="/shopping-cart"
            className="flex items-center justify-between gap-4 bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3.5 rounded-2xl shadow-xl shadow-emerald-950/30 border border-emerald-400/30 transition-all no-underline"
          >
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-white/15">
                <ShoppingBag size={18} />
              </div>
              <div>
                <span className="text-xs font-bold block">
                  {cartCount} {cartCount === 1 ? "item" : "items"} in cart
                </span>
                <span className="text-sm font-black">
                  ₹{cartTotal.toFixed(2)}
                </span>
              </div>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider bg-white/15 px-3 py-1.5 rounded-xl">
              View Cart
              <ArrowRight size={14} />
            </span>
          </Link>
        </div>
      )}

      <Footer />
    </div>
  );
}
