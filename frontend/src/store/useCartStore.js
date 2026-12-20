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
      set({ cartItems: data.data, loading: false });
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
      set({ cartItems: data.data, loading: false });
    } catch (error) {
      set({
        error: getApiErrorMessage(error, "Failed to load cart items"),
        loading: false,
      });
    }
  },

  updateQuantity: (productId, newQuantity) => {
    set((state) => ({
      cartItems: state.cartItems.map((item) =>
        item._id === productId ? { ...item, quantity: newQuantity } : item,
      ),
    }));
  },

  removeItem: async (productId) => {
    try {
      await cartService.removeFromCart(productId);
      set((state) => ({
        cartItems: state.cartItems.filter((item) => item._id !== productId),
      }));
    } catch (error) {
      console.error("Failed to remove item:", getApiErrorMessage(error));
    }
  },

  getCartCount: () => get().cartItems.length,

  getTotalCartPrice: () =>
    get().cartItems.reduce(
      (total, item) => total + item.price * item.quantity,
      0,
    ),
}));
