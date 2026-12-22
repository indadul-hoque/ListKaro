import axiosClient from "../api/axiosClient";

const orderService = {
  // Orders
  placeOrder: async (payload) => {
    return axiosClient.post("/order", payload);
  },

  markPaymentFailed: async (payload) => {
    const response = await axiosClient.post("/order/payment-failed", payload);
    return response.data;
  },

  getAllOrders: async () => {
    const response = await axiosClient.get("/order/get-all-orders");
    return response.data;
  },

  getOrderById: async (orderId) => {
    const response = await axiosClient.get(`/order/get-order-by-id/${orderId}`);
    return response.data;
  },

  getOrderInvoice: async (orderId) => {
    const response = await axiosClient.get(`/order/${orderId}/invoice`);
    return response.data;
  },

  downloadOrderInvoicePdf: async (orderId) => {
    const response = await axiosClient.get(`/order/${orderId}/invoice/download`, {
      responseType: "blob",
    });
    return response.data;
  },

  cancelOrder: async (orderId) => {
    const response = await axiosClient.put(
      `/order/cancel-order/${orderId}`,
      {},
    );
    return response.data;
  },

  // Delivery Addresses
  getAllAddresses: async () => {
    const response = await axiosClient.get("/address/get-all-address");
    return response.data;
  },

  saveAddress: async (addressData) => {
    const response = await axiosClient.post(
      "/address/save-address",
      addressData,
    );
    return response.data;
  },

  updateAddress: async (addressId, addressData) => {
    const response = await axiosClient.put(
      `/address/update-address/${addressId}`,
      addressData,
    );
    return response.data;
  },

  deleteAddress: async (addressId) => {
    const response = await axiosClient.delete(
      `/address/delete-address/${addressId}`,
    );
    return response.data;
  },

  // Payments & Notifications
  createRazorpayOrder: async (payloadOrPrice) => {
    const body =
      typeof payloadOrPrice === "object" && payloadOrPrice !== null
        ? payloadOrPrice
        : { price: payloadOrPrice };
    const response = await axiosClient.post("/payment/create-order", body);
    return response.data;
  },

  reconcilePaymentOrder: async (razorpayOrderId) => {
    const response = await axiosClient.get(
      `/payment/reconcile/${encodeURIComponent(razorpayOrderId)}`,
    );
    return response.data;
  },

  sendConfirmationEmail: async (payload) => {
    const response = await axiosClient.post(
      "/order-email/sendconfirmationemail",
      payload,
    );
    return response.data;
  },

  subscribeNewsletter: async (email) => {
    const response = await axiosClient.post("/newsletter/subscribe", { email });
    return response.data;
  },
};

export default orderService;
