import { create } from "zustand";
import { getApiErrorMessage } from "../api/errorHandler";
import { categoryService } from "../services";

let activeCategoriesController = null;

export const useCategoryStore = create((set) => ({
  categories: [],
  loading: false,
  error: null,
  hasFetched: false,

  fetchCategories: async (params = {}) => {
    if (activeCategoriesController) {
      activeCategoriesController.abort();
    }
    const controller = new AbortController();
    activeCategoriesController = controller;

    set({ loading: true, error: null });
    try {
      const data = await categoryService.getAllCategories(
        params,
        controller.signal,
      );
      const list = Array.isArray(data?.data) ? data.data : [];
      set({
        categories: list,
        loading: false,
        error: null,
        hasFetched: true,
      });
      return list;
    } catch (error) {
      if (error?.name === "CanceledError" || error?.code === "ERR_CANCELED") {
        return null;
      }
      set({
        loading: false,
        error: getApiErrorMessage(error, "Failed to load categories"),
      });
      return null;
    }
  },
}));
