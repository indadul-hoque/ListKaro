import axiosClient from "../api/axiosClient";

const UPLOAD_TIMEOUT_MS = 30000;

const productService = {
  getAllProducts: async (params = {}, signal) => {
    const response = await axiosClient.get("/products", {
      params,
      signal,
    });
    return response.data;
  },

  getSingleProduct: async (productId) => {
    const response = await axiosClient.get(`/products/${productId}`);
    return response.data;
  },

  searchProductsByKeyword: async (params) => {
    const response = await axiosClient.get("/products/search", {
      params,
    });
    return response.data;
  },

  createProduct: async (formData) => {
    const response = await axiosClient.post("/products", formData, {
      timeout: UPLOAD_TIMEOUT_MS,
    });
    return response.data;
  },

  updateProduct: async (productId, formData) => {
    const response = await axiosClient.patch(
      `/products/${productId}`,
      formData,
      { timeout: UPLOAD_TIMEOUT_MS },
    );
    return response.data;
  },

  deleteProduct: async (productId) => {
    const response = await axiosClient.delete(`/products/${productId}`);
    return response.data;
  },

  submitReview: async (productId, { rating, comment }) => {
    const response = await axiosClient.post(`/products/${productId}/reviews`, {
      rating,
      comment,
    });
    return response.data;
  },
};

export default productService;
