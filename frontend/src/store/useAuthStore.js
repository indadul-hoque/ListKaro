import { create } from "zustand";
import { persist } from "zustand/middleware";
import { setUnauthorizedHandler } from "../api/axiosClient";
import { getApiErrorMessage } from "../api/errorHandler";
import { authService } from "../services";

export const useAuthStore = create(
  persist(
    (set) => ({
      user: null,
      isAuthenticated: false,
      error: null,
      isLoading: false,
      isCheckingAuth: true,
      message: null,

      signup: async (email, password, name, phone) => {
        set({ isLoading: true, error: null });
        try {
          await authService.signup({ email, password, name, phone });
          set({ isLoading: false });
        } catch (error) {
          set({
            error: getApiErrorMessage(error, "Error signing up"),
            isLoading: false,
          });
          throw error;
        }
      },

      login: async (email, password) => {
        set({ isLoading: true, error: null });
        try {
          const data = await authService.login({ email, password });

          set({
            isAuthenticated: true,
            user: {
              ...data.user,
              isVerified: data.user?.isVerified ?? data.user?.isVarified,
            },
            error: null,
            isLoading: false,
          });
        } catch (error) {
          set({
            error: getApiErrorMessage(error, "Error logging in"),
            isLoading: false,
          });
          throw error;
        }
      },

      logout: async () => {
        set({ isLoading: true, error: null });
        try {
          await authService.logout();
        } catch (error) {
          console.error("Logout error:", getApiErrorMessage(error));
        } finally {
          set({
            user: null,
            isAuthenticated: false,
            error: null,
            isLoading: false,
          });
        }
      },

      verifyEmail: async (code) => {
        set({ isLoading: true, error: null });
        try {
          const data = await authService.verifyEmail(code);
          set({ isLoading: false });
          return data;
        } catch (error) {
          set({
            error: getApiErrorMessage(error, "Error verifying email"),
            isLoading: false,
          });
          throw error;
        }
      },

      checkAuth: async () => {
        set({ isCheckingAuth: true, error: null });
        try {
          const data = await authService.checkAuth();
          const user = data.user;
          set({
            user: {
              ...user,
              isVerified: user.isVerified ?? user.isVarified,
            },
            isAuthenticated: true,
            isCheckingAuth: false,
          });
        } catch {
          set({
            user: null,
            error: null,
            isCheckingAuth: false,
            isAuthenticated: false,
          });
        }
      },

      forgotPassword: async (email) => {
        set({ isLoading: true, error: null });
        try {
          const data = await authService.forgotPassword(email);
          set({ message: data.message, isLoading: false });
        } catch (error) {
          set({
            isLoading: false,
            error: getApiErrorMessage(error, "Error sending reset password email"),
          });
          throw error;
        }
      },

      resetPassword: async (token, password) => {
        set({ isLoading: true, error: null });
        try {
          const data = await authService.resetPassword(token, password);
          set({ message: data.message, isLoading: false });
        } catch (error) {
          set({
            isLoading: false,
            error: getApiErrorMessage(error, "Error resetting password"),
          });
          throw error;
        }
      },
    }),
    {
      name: "auth-storage",
      partialize: (state) => ({
        user: state.user,
        isAuthenticated: state.isAuthenticated,
      }),
    },
  ),
);

setUnauthorizedHandler(() => {
  useAuthStore.setState({
    user: null,
    isAuthenticated: false,
    error: null,
    isLoading: false,
  });
});
