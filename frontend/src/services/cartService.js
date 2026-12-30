import axiosClient from "../api/axiosClient";

const OCR_TIMEOUT_MS = 45000;

const cartService = {
  getUserCart: async () => {
    const response = await axiosClient.get("/cart");
    return response.data;
  },

  addToCart: async ({ productId, quantity = 1, source = "manual" }) => {
    const response = await axiosClient.post("/cart/items", {
      productId,
      quantity,
      source,
    });
    return response.data;
  },

  updateCartQuantity: async (productId, quantity) => {
    const response = await axiosClient.patch(`/cart/items/${productId}`, {
      quantity,
    });
    return response.data;
  },

  removeFromCart: async (productId) => {
    const response = await axiosClient.delete(`/cart/items/${productId}`);
    return response.data;
  },

  bulkUploadProducts: async (products) => {
    const response = await axiosClient.post("/ocr/bulk-cart", { products });
    return response.data;
  },

  uploadOcrList: async (formData) => {
    const response = await axiosClient.post("/ocr/extract", formData, {
      timeout: OCR_TIMEOUT_MS,
    });
    return response.data;
  },
};

export default cartService;
