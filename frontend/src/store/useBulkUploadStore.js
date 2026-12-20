import { create } from "zustand";
import { getApiErrorMessage } from "../api/errorHandler";
import { cartService } from "../services";
import { useAuthStore } from "./useAuthStore";

export const useBulkUploadStore = create((set) => ({
  loading: false,
  error: null,

  bulkUploadProducts: async (products) => {
    set({ loading: true, error: null });
    try {
      if (!useAuthStore.getState().isAuthenticated) {
        throw new Error("Please login first.");
      }

      const data = await cartService.bulkUploadProducts(products);
      set({ loading: false });
      return data;
    } catch (error) {
      const message = getApiErrorMessage(error, "Error during bulk upload");
      set({ error: message, loading: false });
      throw error;
    }
  },

  uploadList: async (formData) => {
    set({ loading: true, error: null });
    try {
      const data = await cartService.uploadOcrList(formData);
      set({ loading: false });
      return data;
    } catch (error) {
      const errorMessage = getApiErrorMessage(error, "Failed to upload list");
      set({ error: errorMessage, loading: false });
      throw error;
    }
  },
}));
