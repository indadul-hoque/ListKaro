import axiosClient from "../api/axiosClient";

const UPLOAD_TIMEOUT_MS = 30000;

const productService = {
  getAllProducts: async (params = {}, signal) => {
    const response = await axiosClient.get("/products/getAllProducts", {
      params,
      signal,
    });
    return response.data;
  },

  getSingleProduct: async (productId) => {
    const response = await axiosClient.get(`/products/singleProduct/${productId}`);
    return response.data;
  },

  searchProductsByKeyword: async (params) => {
    const response = await axiosClient.get("/products/searchProductsByKeyword", {
      params,
    });
    return response.data;
  },

  createProduct: async (formData) => {
    const response = await axiosClient.post("/products/createProduct", formData, {
      timeout: UPLOAD_TIMEOUT_MS,
    });
    return response.data;
  },

  updateProduct: async (productId, formData) => {
    const response = await axiosClient.put(
      `/products/updateProduct/${productId}`,
      formData,
      { timeout: UPLOAD_TIMEOUT_MS },
    );
    return response.data;
  },

  deleteProduct: async (productId) => {
    const response = await axiosClient.delete(`/products/deleteProduct/${productId}`);
    return response.data;
  },

  submitReview: async (productId, { rating, comment }) => {
    const response = await axiosClient.post(`/products/submitReview/${productId}`, {
      rating,
      comment,
    });
    return response.data;
  },
};

export default productService;
