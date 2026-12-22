import crypto from "crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import mongoose from "mongoose";
import {
  placeOrder,
  markPaymentFailed,
} from "../src/modules/orders/order.controller.js";
import Order from "../src/modules/orders/order.model.js";
import Product from "../src/modules/products/product.model.js";
import Cart from "../src/modules/cart/cart.model.js";
import { withTransaction } from "../src/utils/withTransaction.js";
import { env } from "../src/config/env.js";

vi.mock("../src/modules/orders/order.model.js");
vi.mock("../src/modules/products/product.model.js");
vi.mock("../src/modules/cart/cart.model.js");

const createMockRes = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn(),
});

const signRazorpay = (orderId, paymentId, secret) =>
  crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

describe("withTransaction", () => {
  it("runs work inside a Mongoose session transaction and always ends session", async () => {
    const mockSession = {
      withTransaction: vi.fn(async (cb) => await cb()),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    const startSpy = vi
      .spyOn(mongoose, "startSession")
      .mockResolvedValueOnce(mockSession);

    const result = await withTransaction(async (session) => {
      expect(session).toBe(mockSession);
      return "ok";
    });

    expect(result).toBe("ok");
    expect(mockSession.withTransaction).toHaveBeenCalledTimes(1);
    expect(mockSession.endSession).toHaveBeenCalledTimes(1);
    startSpy.mockRestore();
  });

  it("falls back to non-session execution on standalone MongoDB error code 20", async () => {
    const mockSession = {
      withTransaction: vi.fn().mockRejectedValueOnce({
        code: 20,
        message: "Transaction numbers are only allowed on a replica set member",
      }),
      endSession: vi.fn().mockResolvedValue(undefined),
    };
    const startSpy = vi
      .spyOn(mongoose, "startSession")
      .mockResolvedValueOnce(mockSession);

    const result = await withTransaction(async (session) => {
      expect(session).toBeNull();
      return "fallback-ok";
    });

    expect(result).toBe("fallback-ok");
    expect(mockSession.endSession).toHaveBeenCalledTimes(1);
    startSpy.mockRestore();
  });
});

describe("Order Controller - Transactional placeOrder", () => {
  const mockSession = {
    withTransaction: vi.fn(async (cb) => await cb()),
    endSession: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(mongoose, "startSession").mockResolvedValue(mockSession);
    env.razorpayKeySecret = "test_razorpay_secret";
  });

  it("rejects invalid Razorpay signature with 400 before starting transaction", async () => {
    const req = {
      userId: "user-1",
      body: {
        paymentMode: "online",
        razorpayOrderId: "order_123",
        razorpayPaymentId: "pay_123",
        razorpaySignature: "0".repeat(64),
      },
    };
    const res = createMockRes();

    await placeOrder(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      message: "Invalid Razorpay payment signature.",
    });
    expect(mongoose.startSession).not.toHaveBeenCalled();
  });

  it("is idempotent when online order is already marked paid", async () => {
    const orderId = "order_rzp_1";
    const paymentId = "pay_rzp_1";
    const signature = signRazorpay(orderId, paymentId, "test_razorpay_secret");

    const paidOrder = {
      _id: "db-order-1",
      paymentStatus: "paid",
      shipmentStatus: "confirmed",
    };
    Order.findOne.mockResolvedValueOnce(paidOrder);

    const req = {
      userId: "user-1",
      body: {
        paymentMode: "online",
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
      },
    };
    const res = createMockRes();

    await placeOrder(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      success: true,
      message: "Order already confirmed.",
      order: paidOrder,
    });
    expect(Product.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("confirms pending online order inside transaction, deducts stock, and clears cart", async () => {
    const orderId = "order_rzp_2";
    const paymentId = "pay_rzp_2";
    const signature = signRazorpay(orderId, paymentId, "test_razorpay_secret");

    const pendingOrder = {
      _id: "db-order-2",
      paymentStatus: "pending",
      shipmentStatus: "pending",
      orderItems: [{ _id: "prod-1", name: "Banana", quantity: 2 }],
      save: vi.fn().mockResolvedValueOnce({
        _id: "db-order-2",
        paymentStatus: "paid",
        shipmentStatus: "confirmed",
      }),
    };

    Order.findOne.mockResolvedValueOnce(pendingOrder);
    Product.findOneAndUpdate.mockResolvedValueOnce({ _id: "prod-1", stock: 8 });
    Cart.findOneAndUpdate.mockResolvedValueOnce({});

    const req = {
      userId: "user-1",
      body: {
        paymentMode: "online",
        razorpayOrderId: orderId,
        razorpayPaymentId: paymentId,
        razorpaySignature: signature,
      },
    };
    const res = createMockRes();

    await placeOrder(req, res);

    expect(Product.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: "prod-1", stock: { $gte: 2 } },
      { $inc: { stock: -2 } },
      { new: true, session: mockSession },
    );
    expect(Cart.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: "user-1" },
      { $pull: { products: { productId: { $in: ["prod-1"] } } } },
      { session: mockSession },
    );
    expect(pendingOrder.save).toHaveBeenCalledWith({ session: mockSession });
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("places COD order inside transaction and creates order with session", async () => {
    Product.findById.mockResolvedValueOnce({
      _id: "prod-1",
      name: "Apple",
      price: 50,
      stock: 10,
      category: "Fruits",
      image: [{ public_id: "img1", url: "https://example.com/a.jpg" }],
    });
    Product.findOneAndUpdate.mockResolvedValueOnce({ _id: "prod-1", stock: 8 });
    Cart.findOneAndUpdate.mockResolvedValueOnce({});
    Order.create.mockResolvedValueOnce([
      { _id: "cod-order-1", paymentMode: "cashOnDelivery" },
    ]);

    const req = {
      userId: "user-1",
      body: {
        paymentMode: "cashOnDelivery",
        customerDetails: {
          name: "Test User",
          address: "123 Main Street",
          zip: "700001",
          email: "test@example.com",
          phone: "9876543210",
        },
        cartItems: [{ _id: "prod-1", quantity: 2 }],
        totalAmount: 100,
      },
    };
    const res = createMockRes();

    await placeOrder(req, res);

    expect(Order.create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          userId: "user-1",
          totalAmount: 100,
          paymentMode: "cashOnDelivery",
          paymentStatus: "pending",
          shipmentStatus: "pending",
        }),
      ],
      { session: mockSession },
    );
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("records failed online payment status on pending order", async () => {
    Order.findOneAndUpdate.mockResolvedValueOnce({
      _id: "db-order-fail",
      paymentStatus: "failed",
      failureReason: "OTP declined",
    });

    const req = {
      userId: "user-1",
      body: {
        razorpayOrderId: "order_fail_1",
        razorpayPaymentId: "pay_fail_1",
        reason: "OTP declined",
      },
    };
    const res = createMockRes();

    await markPaymentFailed(req, res);

    expect(Order.findOneAndUpdate).toHaveBeenCalledWith(
      {
        "paymentDetails.razorpayOrderId": "order_fail_1",
        userId: "user-1",
        paymentStatus: { $ne: "paid" },
      },
      {
        $set: {
          paymentStatus: "failed",
          failureReason: "OTP declined",
          "paymentDetails.razorpayPaymentId": "pay_fail_1",
        },
      },
      { new: true },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });
});
