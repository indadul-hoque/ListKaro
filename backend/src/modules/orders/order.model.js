import mongoose from "mongoose";

const orderSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    customerDetails: {
      name: { type: String, required: true },
      address: { type: String, required: true },
      zip: { type: Number, required: true },
      email: { type: String, required: true },
      phone: { type: String, required: true },
    },
    orderItems: [
      {
        _id: { type: mongoose.Schema.Types.ObjectId, required: true },
        name: { type: String, required: true },
        price: { type: Number, required: true },
        quantity: {
          value: {
            type: Number,
            required: true,
            default: 1,
          },
          unit: {
            type: String,
            enum: [
              "kg",
              "g",
              "gram",
              "litre",
              "ml",
              "pcs",
              "pack",
              "packet",
              "pouch",
              "bottle",
              "box",
              "jar",
              "can",
              "dozen",
            ],
            required: true,
            default: "pcs",
          },
        },
        category: String,
        source: String,
        image: [
          {
            public_id: String,
            url: { type: String },
          },
          { _id: false },
        ],
      },
    ],
    totalAmount: {
      type: Number,
      required: true,
    },
    paymentMode: {
      type: String,
      required: true,
      enum: ["cashOnDelivery", "online"],
    },
    paymentStatus: {
      type: String,
      required: true,
      enum: ["pending", "paid", "failed"],
      default: "pending",
    },
    fulfillmentStatus: {
      type: String,
      required: true,
      enum: ["pending", "fulfilled", "manual_review"],
      default: "pending",
    },
    stockDeducted: {
      type: Boolean,
      default: false,
    },
    cartCleared: {
      type: Boolean,
      default: false,
    },
    paymentDetails: {
      razorpayOrderId: { type: String, default: null },
      razorpayPaymentId: { type: String, default: null },
      razorpaySignature: { type: String, default: null },
      capturedAmountPaise: { type: Number, default: null },
      currency: { type: String, default: null },
    },
    processedWebhookEvents: {
      type: [String],
      default: [],
    },
    failureReason: {
      type: String,
      default: null,
    },
    orderConfirmed: {
      type: Boolean,
      default: false,
      index: true,
    },
    invoice: {
      invoiceNumber: { type: String, default: null },
      generatedAt: { type: Date, default: null },
      seller: {
        name: { type: String, default: "ListKaro Commerce Private Limited" },
        address: {
          type: String,
          default: "Netaji Subhash Road, Kolkata, West Bengal 700001",
        },
        gstin: { type: String, default: "19AAACL1290F1Z2" },
      },
      customer: {
        name: String,
        address: String,
        zip: Number,
        email: String,
        phone: String,
      },
      items: [
        {
          name: String,
          category: String,
          quantity: Number,
          unit: String,
          unitPrice: Number,
          lineTotal: Number,
        },
      ],
      subtotal: { type: Number, default: 0 },
      deliveryCharges: { type: Number, default: 0 },
      totalAmount: { type: Number, default: 0 },
      paymentMode: String,
      paymentStatus: String,
      razorpayOrderId: { type: String, default: null },
      razorpayPaymentId: { type: String, default: null },
    },
    shipmentStatus: {
      type: String,
      required: true,
      enum: [
        "pending",
        "confirmed",
        "preparing",
        "outForDelivery",
        "delivered",
        "cancelled",
      ],
      default: "pending",
    },
  },
  { timestamps: true },
);

orderSchema.index(
  { "paymentDetails.razorpayOrderId": 1 },
  {
    unique: true,
    partialFilterExpression: {
      "paymentDetails.razorpayOrderId": { $type: "string" },
    },
  },
);

orderSchema.index(
  { "paymentDetails.razorpayPaymentId": 1 },
  {
    unique: true,
    partialFilterExpression: {
      "paymentDetails.razorpayPaymentId": { $type: "string" },
    },
  },
);

const Order = mongoose.model("Order", orderSchema);
export default Order;
