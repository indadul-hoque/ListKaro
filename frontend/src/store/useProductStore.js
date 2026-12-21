import { create } from "zustand";
import { getApiErrorMessage } from "../api/errorHandler";
import { productService } from "../services";

let activeProductsController = null;
let latestRequestId = 0;

const WISHLIST_STORAGE_KEY = "listkaro_wishlist";
const NOTIFY_STORAGE_KEY = "listkaro_stock_alerts";

const readStoredIds = (key) => {
  try {
    const raw = localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

export const useProductStore = create((set, get) => ({
  products: [],
  pagination: {
    total: 0,
    page: 1,
    limit: 12,
    totalPages: 1,
    hasNextPage: false,
    hasPrevPage: false,
  },
  facets: {
    totalAll: 0,
    totalMatchingWithoutCategory: 0,
    priceRange: { min: 0, max: 0 },
    categories: [],
  },
  wishlistIds: readStoredIds(WISHLIST_STORAGE_KEY),
  notifyIds: readStoredIds(NOTIFY_STORAGE_KEY),
  loading: false,
  error: null,
  singleProduct: null,

  toggleWishlist: (productId) => {
    const current = get().wishlistIds;
    const exists = current.includes(productId);
    const updated = exists
      ? current.filter((id) => id !== productId)
      : [...current, productId];
    try {
      localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
    set({ wishlistIds: updated });
    return !exists;
  },

  toggleNotify: (productId) => {
    const current = get().notifyIds;
    const exists = current.includes(productId);
    const updated = exists
      ? current.filter((id) => id !== productId)
      : [...current, productId];
    try {
      localStorage.setItem(NOTIFY_STORAGE_KEY, JSON.stringify(updated));
    } catch {
      // Ignore storage quota errors
    }
    set({ notifyIds: updated });
    return !exists;
  },

  createProduct: async (formData) => {
    set({ loading: true, error: null });
    try {
      const data = await productService.createProduct(formData);
      set((state) => ({
        products: [...state.products, data.product],
        loading: false,
      }));
      return data;
    } catch (error) {
      const message = getApiErrorMessage(error, "Failed to create product");
      set({ error: message, loading: false });
      throw error;
    }
  },

  fetchSingleProduct: async (productId) => {
    set({ loading: true, error: null });
    try {
      const data = await productService.getSingleProduct(productId);
      set({ singleProduct: data.data, loading: false });
      return data;
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Failed to fetch single product"),
        loading: false,
      });
    }
  },

  fetchProducts: async (params = {}) => {
    if (activeProductsController) {
      activeProductsController.abort();
    }
    const controller = new AbortController();
    activeProductsController = controller;
    const requestId = ++latestRequestId;

    set({ loading: true, error: null });
    try {
      const cleanParams = Object.fromEntries(
        Object.entries(params).filter(
          ([, value]) => value !== undefined && value !== null && value !== "",
        ),
      );
      const data = await productService.getAllProducts(
        cleanParams,
        controller.signal,
      );
      if (requestId !== latestRequestId) return data;

      set({
        products: data.data || [],
        pagination: data.pagination || {
          total: (data.data || []).length,
          page: 1,
          limit: (data.data || []).length || 12,
          totalPages: 1,
          hasNextPage: false,
          hasPrevPage: false,
        },
        facets: data.facets || {
          totalAll: (data.data || []).length,
          totalMatchingWithoutCategory: (data.data || []).length,
          priceRange: { min: 0, max: 0 },
          categories: [],
        },
        loading: false,
        error: null,
      });
      return data;
    } catch (error) {
      if (error?.name === "CanceledError" || error?.code === "ERR_CANCELED") {
        return null;
      }
      if (requestId !== latestRequestId) return null;

      set({
        error: getApiErrorMessage(error, "Failed to fetch products"),
        loading: false,
      });
      return null;
    }
  },

  updateProduct: async (productId, updatedData) => {
    set({ loading: true, error: null });
    try {
      const data = await productService.updateProduct(productId, updatedData);
      set((state) => ({
        products: state.products.map((product) =>
          product._id === productId ? data.data || data : product,
        ),
      }));
      return data;
    } catch (error) {
      const message = getApiErrorMessage(error, "Failed to update product");
      set({ error: message });
      throw error;
    } finally {
      set({ loading: false });
    }
  },

  deleteProduct: async (productId) => {
    set({ loading: true, error: null });
    try {
      await productService.deleteProduct(productId);
      set((state) => ({
        products: state.products.filter((product) => product._id !== productId),
        loading: false,
      }));
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Failed to delete product"),
        loading: false,
      });
    }
  },
}));
