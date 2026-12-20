import { create } from "zustand";
import { getApiErrorMessage } from "../api/errorHandler";
import { productService } from "../services";

export const useProductStore = create((set) => ({
  products: [],
  loading: false,
  error: null,
  singleProduct: null,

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

  fetchProducts: async () => {
    set({ loading: true, error: null });
    try {
      const data = await productService.getAllProducts();
      set({ products: data.data, loading: false });
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Failed to fetch products"),
        loading: false,
      });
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
