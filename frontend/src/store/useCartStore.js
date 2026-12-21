import { create } from "zustand";
import { getApiErrorMessage } from "../api/errorHandler";
import { cartService } from "../services";

export const useCartStore = create((set, get) => ({
  cartItems: [],
  loading: false,
  error: null,

  addToCart: async (productId, quantity = 1) => {
    set({ loading: true, error: null });
    try {
      const data = await cartService.addToCart({ productId, quantity });
      set({ cartItems: data.data || [], loading: false });
      return data;
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Failed to add to cart"),
        loading: false,
      });
      throw error;
    }
  },

  fetchCartItems: async () => {
    set({ loading: true, error: null });
    try {
      const data = await cartService.getUserCart();
      set({ cartItems: data.data || [], loading: false });
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Failed to load cart items"),
        loading: false,
      });
    }
  },

  updateQuantity: async (productId, newQuantity) => {
    const previousItems = get().cartItems;
    // Optimistic UI update
    set((state) => ({
      cartItems:
        newQuantity <= 0
          ? state.cartItems.filter((item) => item._id !== productId)
          : state.cartItems.map((item) =>
              item._id === productId
                ? { ...item, quantity: newQuantity }
                : item,
            ),
    }));

    try {
      const data = await cartService.updateCartQuantity(productId, newQuantity);
      set({ cartItems: data.data || [] });
      return data;
    } catch (error) {
      set({ cartItems: previousItems });
      throw error;
    }
  },

  removeItem: async (productId) => {
    const previousItems = get().cartItems;
    set((state) => ({
      cartItems: state.cartItems.filter((item) => item._id !== productId),
    }));
    try {
      const data = await cartService.removeFromCart(productId);
      if (Array.isArray(data?.data)) {
        set({ cartItems: data.data });
      }
    } catch (error) {
      set({ cartItems: previousItems });
      console.error("Failed to remove item:", getApiErrorMessage(error));
    }
  },

  getCartCount: () => get().cartItems.length,

  getTotalCartPrice: () =>
    get().cartItems.reduce(
      (total, item) =>
        total + (Number(item.price) || 0) * (Number(item.quantity) || 0),
      0,
    ),
}));
