import axiosClient from "../api/axiosClient";

const authService = {
  signup: async ({ email, password, name, phone }) => {
    const response = await axiosClient.post("/auth/signup", {
      email,
      password,
      name,
      phone,
    });
    return response.data;
  },

  login: async ({ email, password }) => {
    const response = await axiosClient.post("/auth/login", {
      email,
      password,
    });
    return response.data;
  },

  logout: async () => {
    const response = await axiosClient.post("/auth/logout");
    return response.data;
  },

  verifyEmail: async (code) => {
    const response = await axiosClient.post("/auth/verify-email", { code });
    return response.data;
  },

  checkAuth: async () => {
    const response = await axiosClient.get("/auth/check-auth");
    return response.data;
  },

  forgotPassword: async (email) => {
    const response = await axiosClient.post("/auth/forgot-password", { email });
    return response.data;
  },

  resetPassword: async (token, password) => {
    const response = await axiosClient.post(`/auth/reset-password/${token}`, {
      password,
    });
    return response.data;
  },

  getUserProfile: async () => {
    const response = await axiosClient.get("/auth/user-profile");
    return response.data;
  },

  changePassword: async ({ oldPassword, newPassword, confirmPassword }) => {
    const response = await axiosClient.post("/auth/change-password", {
      oldPassword,
      newPassword,
      confirmPassword,
    });
    return response.data;
  },

  deleteUser: async () => {
    const response = await axiosClient.delete("/auth/delete-user");
    return response.data;
  },
};

export default authService;
