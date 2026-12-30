import axiosClient from "../api/axiosClient";

const orderService = {
  // Orders
  placeOrder: async (payload) => {
    return axiosClient.post("/orders", payload);
  },

  markPaymentFailed: async (payload) => {
    const response = await axiosClient.post("/orders/payment-failed", payload);
    return response.data;
  },

  getAllOrders: async (params = {}) => {
    const response = await axiosClient.get("/orders", { params });
    return response.data;
  },

  getOrderById: async (orderId) => {
    const response = await axiosClient.get(`/orders/${orderId}`);
    return response.data;
  },

  getOrderInvoice: async (orderId) => {
    const response = await axiosClient.get(`/orders/${orderId}/invoice`);
    return response.data;
  },

  downloadOrderInvoicePdf: async (orderId) => {
    const response = await axiosClient.get(`/orders/${orderId}/invoice/download`, {
      responseType: "blob",
    });
    return response.data;
  },

  cancelOrder: async (orderId) => {
    const response = await axiosClient.patch(`/orders/${orderId}/cancel`, {});
    return response.data;
  },

  // Delivery Addresses
  getAllAddresses: async () => {
    const response = await axiosClient.get("/addresses");
    return response.data;
  },

  saveAddress: async (addressData) => {
    const response = await axiosClient.post("/addresses", addressData);
    return response.data;
  },

  updateAddress: async (addressId, addressData) => {
    const response = await axiosClient.patch(
      `/addresses/${addressId}`,
      addressData,
    );
    return response.data;
  },

  deleteAddress: async (addressId) => {
    const response = await axiosClient.delete(`/addresses/${addressId}`);
    return response.data;
  },

  // Payments & Notifications
  createRazorpayOrder: async (payloadOrPrice) => {
    const body =
      typeof payloadOrPrice === "object" && payloadOrPrice !== null
        ? payloadOrPrice
        : { price: payloadOrPrice };
    const response = await axiosClient.post("/payments/orders", body);
    return response.data;
  },

  reconcilePaymentOrder: async (razorpayOrderId) => {
    const response = await axiosClient.get(
      `/payments/orders/${encodeURIComponent(razorpayOrderId)}/reconcile`,
    );
    return response.data;
  },

  sendConfirmationEmail: async (payload) => {
    const response = await axiosClient.post(
      "/order-emails/confirmation",
      payload,
    );
    return response.data;
  },

  subscribeNewsletter: async (email) => {
    const response = await axiosClient.post("/newsletter/subscriptions", {
      email,
    });
    return response.data;
  },
};

export default orderService;
