import crypto from "node:crypto";
import { describe, it, expect, vi, beforeEach } from "vitest";
import mongoose from "mongoose";
import {
  placeOrder,
  markPaymentFailed,
  getOrderInvoice,
  downloadOrderInvoice,
} from "../src/modules/orders/order.controller.js";
import {
  createRazorpayOrder,
  reconcilePaymentOrder,
  handleRazorpayWebhook,
} from "../src/modules/orders/payment.controller.js";
import { validateAndBuildOrderData } from "../src/modules/orders/order.helper.js";
import Order from "../src/modules/orders/order.model.js";
import Product from "../src/modules/products/product.model.js";
import Cart from "../src/modules/cart/cart.model.js";
import razorpayInstance from "../src/config/razorpay.js";
import { withTransaction } from "../src/utils/withTransaction.js";
import { env } from "../src/config/env.js";

vi.mock("../src/modules/orders/order.model.js");
vi.mock("../src/modules/products/product.model.js");
vi.mock("../src/modules/cart/cart.model.js");
vi.mock("../src/config/razorpay.js", () => ({
  default: {
    orders: {
      create: vi.fn(),
      fetchPayments: vi.fn(),
    },
    payments: {
      fetch: vi.fn(),
    },
  },
}));

const VALID_PROD_ID = "507f1f77bcf86cd799439011";
const VALID_PROD_ID_2 = "507f1f77bcf86cd799439012";

const createMockRes = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn(),
  send: vi.fn(),
  setHeader: vi.fn(),
});

const signRazorpay = (orderId, paymentId, secret) =>
  crypto
    .createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

const signWebhook = (rawBody, secret) =>
  crypto.createHmac("sha256", secret).update(rawBody).digest("hex");

const validCustomer = {
  name: "Test User",
  address: "123 Main Street",
  zip: "700001",
  email: "test@example.com",
  phone: "9876543210",
};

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

describe("order.helper - validateAndBuildOrderData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("aggregates duplicate product IDs before validating stock", async () => {
    Product.find.mockResolvedValueOnce([
      {
        _id: VALID_PROD_ID,
        name: "Banana",
        price: 50,
        stock: 5,
        category: "Fruits",
        image: [{ public_id: "p1", url: "https://example.com/b.jpg" }],
      },
    ]);

    await expect(
      validateAndBuildOrderData({
        customerDetails: validCustomer,
        cartItems: [
          { _id: VALID_PROD_ID, quantity: 3 },
          { _id: VALID_PROD_ID, quantity: 3 },
        ],
        totalAmount: 300,
      }),
    ).rejects.toThrow("Insufficient stock for: Banana");
  });

  it("rejects mismatched client totalAmount against database prices", async () => {
    Product.find.mockResolvedValueOnce([
      {
        _id: VALID_PROD_ID,
        name: "Apple",
        price: 100,
        stock: 10,
        category: "Fruits",
        image: [],
      },
    ]);

    await expect(
      validateAndBuildOrderData({
        customerDetails: validCustomer,
        cartItems: [{ _id: VALID_PROD_ID, quantity: 2 }],
        totalAmount: 10,
      }),
    ).rejects.toThrow("Price mismatch");
  });

  it("saves quantity { value, unit } with user-selected value and unit while computing price accurately", async () => {
    Product.find.mockResolvedValueOnce([
      {
        _id: VALID_PROD_ID,
        name: "Paneer",
        price: 120,
        stock: 10,
        category: "Dairy",
        quantity: { value: 1, unit: "kg" },
        image: [{ public_id: "p1", url: "https://example.com/paneer.jpg" }],
      },
    ]);

    const built = await validateAndBuildOrderData({
      customerDetails: validCustomer,
      cartItems: [{ _id: VALID_PROD_ID, quantity: { value: 2, unit: "kg" } }],
      totalAmount: 240,
    });

    expect(built.calculatedTotal).toBe(240);
    expect(built.orderItemsArray).toEqual([
      expect.objectContaining({
        _id: VALID_PROD_ID,
        name: "Paneer",
        price: 120,
        quantity: { value: 2, unit: "kg" },
      }),
    ]);
    expect(built.orderItemsArray[0].packCount).toBeUndefined();
  });

  it("rejects invalid quantity unit sent from frontend", async () => {
    await expect(
      validateAndBuildOrderData({
        customerDetails: validCustomer,
        cartItems: [
          { _id: VALID_PROD_ID, quantity: { value: 2, unit: "invalid_unit" } },
        ],
        totalAmount: 240,
      }),
    ).rejects.toThrow("Invalid product quantity unit.");
  });
});

describe("Order & Payment Controllers", () => {
  const mockSession = {
    withTransaction: vi.fn(async (cb) => await cb()),
    endSession: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(mongoose, "startSession").mockResolvedValue(mockSession);
    env.razorpayKeySecret = "test_razorpay_secret";
    env.razorpayWebhookSecret = "test_webhook_secret";
  });

  it("createRazorpayOrder converts rupees to paise and creates a pending order", async () => {
    Product.find.mockResolvedValueOnce([
      {
        _id: VALID_PROD_ID,
        name: "Milk",
        price: 60.5,
        stock: 10,
        category: "Dairy",
        image: [{ public_id: "m1", url: "https://example.com/m.jpg" }],
      },
    ]);
    razorpayInstance.orders.create.mockResolvedValueOnce({
      id: "order_rzp_100",
      amount: 12100,
      currency: "INR",
    });
    Order.create.mockResolvedValueOnce([
      { _id: "db_pending_1", paymentStatus: "pending" },
    ]);

    const req = {
      userId: "user-1",
      body: {
        customerDetails: validCustomer,
        cartItems: [{ _id: VALID_PROD_ID, quantity: 2 }],
        totalAmount: 121,
      },
    };
    const res = createMockRes();

    await createRazorpayOrder(req, res);

    expect(razorpayInstance.orders.create).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 12100,
        currency: "INR",
      }),
    );
    expect(Order.create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          paymentMode: "online",
          paymentStatus: "pending",
          fulfillmentStatus: "pending",
          stockDeducted: false,
          cartCleared: false,
        }),
      ],
      { session: mockSession },
    );
    expect(res.status).toHaveBeenCalledWith(200);
  });

  it("rejects invalid Razorpay signature before calling Razorpay SDK", async () => {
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
    expect(razorpayInstance.payments.fetch).not.toHaveBeenCalled();
  });

  it("rejects online confirmation when Razorpay payment is not captured", async () => {
    const orderId = "order_uncaptured";
    const paymentId = "pay_uncaptured";
    const signature = signRazorpay(orderId, paymentId, "test_razorpay_secret");

    Order.findOne.mockResolvedValueOnce({
      _id: "db-order-u",
      totalAmount: 100,
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
    });
    razorpayInstance.payments.fetch.mockResolvedValueOnce({
      id: paymentId,
      order_id: orderId,
      status: "authorized",
      amount: 10000,
      currency: "INR",
    });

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

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      message: "Payment is not captured yet (current status: authorized).",
    });
    expect(Product.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("returns 200 idempotently when online order is paid AND fulfilled", async () => {
    const orderId = "order_done";
    const paymentId = "pay_done";
    const signature = signRazorpay(orderId, paymentId, "test_razorpay_secret");

    const doneOrder = {
      _id: "db-done-1",
      paymentStatus: "paid",
      fulfillmentStatus: "fulfilled",
      shipmentStatus: "confirmed",
    };
    Order.findOne.mockResolvedValueOnce(doneOrder);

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
      order: doneOrder,
    });
    expect(Product.findOneAndUpdate).not.toHaveBeenCalled();
  });

  it("retries fulfillment safely when paymentStatus is paid but fulfillmentStatus is pending", async () => {
    const orderId = "order_paid_unfulfilled";
    const paymentId = "pay_paid_unfulfilled";
    const signature = signRazorpay(orderId, paymentId, "test_razorpay_secret");

    const paidPendingFulfill = {
      _id: "db-retry-1",
      userId: "user-1",
      totalAmount: 100,
      paymentStatus: "paid",
      fulfillmentStatus: "pending",
      shipmentStatus: "pending",
      stockDeducted: false,
      cartCleared: false,
      processedWebhookEvents: [],
      orderItems: [{ _id: VALID_PROD_ID, name: "Banana", quantity: 2 }],
      save: vi.fn().mockResolvedValueOnce({
        _id: "db-retry-1",
        paymentStatus: "paid",
        fulfillmentStatus: "fulfilled",
        shipmentStatus: "confirmed",
      }),
    };

    Order.findOne.mockResolvedValueOnce(paidPendingFulfill);
    Order.findById.mockResolvedValueOnce(paidPendingFulfill);
    razorpayInstance.payments.fetch.mockResolvedValueOnce({
      id: paymentId,
      order_id: orderId,
      status: "captured",
      amount: 10000,
      currency: "INR",
    });
    Product.findOneAndUpdate.mockResolvedValueOnce({
      _id: VALID_PROD_ID,
      stock: 8,
    });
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
      { _id: VALID_PROD_ID, "stock.value": { $gte: 2 } },
      { $inc: { "stock.value": -2 } },
      { new: true, session: mockSession },
    );
    expect(Cart.findOneAndUpdate).toHaveBeenCalledWith(
      { userId: "user-1" },
      { $pull: { products: { productId: { $in: [VALID_PROD_ID] } } } },
      { session: mockSession },
    );
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        message: "Order placed successfully.",
      }),
    );
  });

  it("flags manual_review and preserves payment proof with 409 when stock runs out after capture", async () => {
    const orderId = "order_oos";
    const paymentId = "pay_oos";
    const signature = signRazorpay(orderId, paymentId, "test_razorpay_secret");

    const pendingOrder = {
      _id: "db-oos-1",
      userId: "user-1",
      totalAmount: 100,
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
      stockDeducted: false,
      cartCleared: false,
      orderItems: [{ _id: VALID_PROD_ID, name: "Potato", quantity: 5 }],
    };

    Order.findOne.mockResolvedValueOnce(pendingOrder);
    Order.findById.mockResolvedValueOnce(pendingOrder);
    Order.findByIdAndUpdate.mockResolvedValueOnce({});
    razorpayInstance.payments.fetch.mockResolvedValueOnce({
      id: paymentId,
      order_id: orderId,
      status: "captured",
      amount: 10000,
      currency: "INR",
    });
    Product.findOneAndUpdate.mockResolvedValueOnce(null);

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

    expect(Order.findByIdAndUpdate).toHaveBeenCalledWith(
      "db-oos-1",
      expect.objectContaining({
        $set: expect.objectContaining({
          paymentStatus: "paid",
          fulfillmentStatus: "manual_review",
          stockDeducted: false,
        }),
      }),
    );
    expect(res.status).toHaveBeenCalledWith(409);
  });

  it("places COD order independently of Razorpay with pending payment and shipment status", async () => {
    Product.find.mockResolvedValueOnce([
      {
        _id: VALID_PROD_ID,
        name: "Apple",
        price: 50,
        stock: 10,
        category: "Fruits",
        image: [{ public_id: "img1", url: "https://example.com/a.jpg" }],
      },
      {
        _id: VALID_PROD_ID_2,
        name: "Milk",
        price: 30,
        stock: 5,
        category: "Dairy",
        image: [],
      },
    ]);
    Product.findOneAndUpdate
      .mockResolvedValueOnce({ _id: VALID_PROD_ID, stock: 8 })
      .mockResolvedValueOnce({ _id: VALID_PROD_ID_2, stock: 4 });
    Cart.findOneAndUpdate.mockResolvedValueOnce({});
    Order.create.mockResolvedValueOnce([
      { _id: "cod-order-1", paymentMode: "cashOnDelivery" },
    ]);

    const req = {
      userId: "user-1",
      body: {
        paymentMode: "cashOnDelivery",
        customerDetails: validCustomer,
        cartItems: [
          { _id: VALID_PROD_ID, quantity: 2 },
          { _id: VALID_PROD_ID_2, quantity: 1 },
        ],
        totalAmount: 130,
      },
    };
    const res = createMockRes();

    await placeOrder(req, res);

    expect(razorpayInstance.orders.create).not.toHaveBeenCalled();
    expect(razorpayInstance.payments.fetch).not.toHaveBeenCalled();
    expect(Order.create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          userId: "user-1",
          totalAmount: 130,
          paymentMode: "cashOnDelivery",
          paymentStatus: "pending",
          fulfillmentStatus: "pending",
          shipmentStatus: "pending",
          stockDeducted: true,
          cartCleared: true,
        }),
      ],
      { session: mockSession },
    );
    expect(res.status).toHaveBeenCalledWith(201);
  });

  it("markPaymentFailed recovers order when Razorpay shows payment was actually captured", async () => {
    const orderDoc = {
      _id: "db-rec-1",
      userId: "user-1",
      totalAmount: 50,
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
      stockDeducted: false,
      cartCleared: false,
      processedWebhookEvents: [],
      orderItems: [{ _id: VALID_PROD_ID, name: "Apple", quantity: 1 }],
      save: vi.fn().mockResolvedValueOnce({
        _id: "db-rec-1",
        paymentStatus: "paid",
        fulfillmentStatus: "fulfilled",
      }),
    };

    Order.findOne.mockResolvedValueOnce(orderDoc);
    Order.findById.mockResolvedValueOnce(orderDoc);
    razorpayInstance.orders.fetchPayments.mockResolvedValueOnce({
      items: [
        {
          id: "pay_captured_99",
          order_id: "order_rec_1",
          status: "captured",
          amount: 5000,
          currency: "INR",
        },
      ],
    });
    Product.findOneAndUpdate.mockResolvedValueOnce({
      _id: VALID_PROD_ID,
      stock: 9,
    });
    Cart.findOneAndUpdate.mockResolvedValueOnce({});

    const req = {
      userId: "user-1",
      body: {
        razorpayOrderId: "order_rec_1",
        reason: "Client callback error",
      },
    };
    const res = createMockRes();

    await markPaymentFailed(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        status: "paid",
      }),
    );
  });

  it("markPaymentFailed marks failed only when Razorpay confirms failed payment", async () => {
    const orderDoc = {
      _id: "db-fail-1",
      userId: "user-1",
      totalAmount: 50,
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
    };

    Order.findOne.mockResolvedValueOnce(orderDoc);
    razorpayInstance.orders.fetchPayments.mockResolvedValueOnce({
      items: [
        {
          id: "pay_fail_99",
          order_id: "order_fail_1",
          status: "failed",
          error_description: "OTP invalid",
        },
      ],
    });
    Order.findOneAndUpdate.mockResolvedValueOnce({
      ...orderDoc,
      paymentStatus: "failed",
      failureReason: "OTP invalid",
    });

    const req = {
      userId: "user-1",
      body: {
        razorpayOrderId: "order_fail_1",
        razorpayPaymentId: "pay_fail_99",
      },
    };
    const res = createMockRes();

    await markPaymentFailed(req, res);

    expect(Order.findOneAndUpdate).toHaveBeenCalledWith(
      { _id: "db-fail-1", paymentStatus: { $ne: "paid" } },
      expect.objectContaining({
        $set: expect.objectContaining({
          paymentStatus: "failed",
          failureReason: "OTP invalid",
        }),
      }),
      { new: true },
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "failed",
        verifiedFailure: true,
      }),
    );
  });

  it("reconcilePaymentOrder confirms captured order after page refresh", async () => {
    const orderDoc = {
      _id: "db-recon-1",
      userId: "user-1",
      totalAmount: 75,
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
      stockDeducted: false,
      cartCleared: false,
      processedWebhookEvents: [],
      orderItems: [{ _id: VALID_PROD_ID, name: "Potato", quantity: 3 }],
      save: vi.fn().mockResolvedValueOnce({
        _id: "db-recon-1",
        paymentStatus: "paid",
        fulfillmentStatus: "fulfilled",
      }),
    };

    Order.findOne.mockResolvedValueOnce(orderDoc);
    Order.findById.mockResolvedValueOnce(orderDoc);
    razorpayInstance.orders.fetchPayments.mockResolvedValueOnce({
      items: [
        {
          id: "pay_recon_1",
          order_id: "order_recon_1",
          status: "captured",
          amount: 7500,
          currency: "INR",
        },
      ],
    });
    Product.findOneAndUpdate.mockResolvedValueOnce({
      _id: VALID_PROD_ID,
      stock: 7,
    });
    Cart.findOneAndUpdate.mockResolvedValueOnce({});

    const req = {
      userId: "user-1",
      params: { razorpayOrderId: "order_recon_1" },
    };
    const res = createMockRes();

    await reconcilePaymentOrder(req, res);

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        status: "confirmed",
      }),
    );
  });

  it("handleRazorpayWebhook verifies raw-body signature and ignores duplicate event IDs", async () => {
    const bodyObj = {
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_wh_1",
            order_id: "order_wh_1",
          },
        },
      },
    };
    const rawBody = Buffer.from(JSON.stringify(bodyObj), "utf8");
    const validSig = signWebhook(rawBody, "test_webhook_secret");

    Order.findOne.mockResolvedValueOnce({
      _id: "db-wh-1",
      processedWebhookEvents: ["evt_dup_1"],
    });

    const dupReq = {
      rawBody,
      body: bodyObj,
      headers: {
        "x-razorpay-signature": validSig,
        "x-razorpay-event-id": "evt_dup_1",
      },
    };
    const dupRes = createMockRes();

    await handleRazorpayWebhook(dupReq, dupRes);
    expect(dupRes.status).toHaveBeenCalledWith(200);
    expect(dupRes.json).toHaveBeenCalledWith({
      success: true,
      duplicate: true,
    });

    const badReq = {
      rawBody,
      body: bodyObj,
      headers: {
        "x-razorpay-signature": "0".repeat(64),
        "x-razorpay-event-id": "evt_bad_1",
      },
    };
    const badRes = createMockRes();

    await handleRazorpayWebhook(badReq, badRes);
    expect(badRes.status).toHaveBeenCalledWith(400);
  });

  it("getOrderInvoice blocks undelivered orders with 403 and serves saved invoice when delivered", async () => {
    Order.findOne.mockResolvedValueOnce({
      _id: VALID_PROD_ID,
      userId: "user-1",
      shipmentStatus: "confirmed",
    });

    const undeliveredRes = createMockRes();
    await getOrderInvoice(
      { userId: "user-1", params: { orderId: VALID_PROD_ID } },
      undeliveredRes,
    );
    expect(undeliveredRes.status).toHaveBeenCalledWith(403);

    const deliveredOrder = {
      _id: VALID_PROD_ID,
      userId: "user-1",
      shipmentStatus: "delivered",
      paymentMode: "online",
      paymentStatus: "paid",
      customerDetails: validCustomer,
      orderItems: [{ name: "Banana", category: "Fruits", quantity: 2, price: 30 }],
      totalAmount: 60,
      paymentDetails: { razorpayOrderId: "order_1", razorpayPaymentId: "pay_1" },
      save: vi.fn().mockResolvedValueOnce(true),
    };
    Order.findOne.mockResolvedValueOnce(deliveredOrder);

    const deliveredRes = createMockRes();
    await getOrderInvoice(
      { userId: "user-1", params: { orderId: VALID_PROD_ID } },
      deliveredRes,
    );

    expect(deliveredOrder.save).toHaveBeenCalledTimes(1);
    expect(deliveredRes.status).toHaveBeenCalledWith(200);
    expect(deliveredRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        invoice: expect.objectContaining({
          totalAmount: 60,
          razorpayPaymentId: "pay_1",
        }),
      }),
    );
  });

  it("downloadOrderInvoice returns a valid PDF buffer for delivered orders", async () => {
    const deliveredOrder = {
      _id: VALID_PROD_ID,
      userId: "user-1",
      shipmentStatus: "delivered",
      invoice: {
        invoiceNumber: "INV-2026-439011",
        generatedAt: new Date("2026-12-22T00:00:00Z"),
        seller: {
          name: "ListKaro Commerce Private Limited",
          address: "Kolkata",
          gstin: "19AAACL1290F1Z2",
        },
        customer: validCustomer,
        items: [
          { name: "Potato", quantity: 1, unitPrice: 25, lineTotal: 25 },
        ],
        subtotal: 25,
        deliveryCharges: 0,
        totalAmount: 25,
        paymentMode: "cashOnDelivery",
        paymentStatus: "pending",
      },
    };
    Order.findOne.mockResolvedValueOnce(deliveredOrder);

    const res = createMockRes();
    await downloadOrderInvoice(
      { userId: "user-1", params: { orderId: VALID_PROD_ID } },
      res,
    );

    expect(res.setHeader).toHaveBeenCalledWith(
      "Content-Type",
      "application/pdf",
    );
    expect(res.setHeader).toHaveBeenCalledWith(
      "Content-Disposition",
      'attachment; filename="ListKaro_Invoice_INV-2026-439011.pdf"',
    );
    expect(res.status).toHaveBeenCalledWith(200);
    const sentBuffer = res.send.mock.calls[0][0];
    expect(Buffer.isBuffer(sentBuffer)).toBe(true);
    expect(sentBuffer.toString("utf8", 0, 8)).toBe("%PDF-1.4");
    expect(sentBuffer.toString("utf8")).toContain("INV-2026-439011");
  });

  it("builds invoice and PDF with quantity value + unit", async () => {
    const deliveredOrder = {
      _id: VALID_PROD_ID,
      userId: "user-1",
      shipmentStatus: "delivered",
      paymentMode: "cashOnDelivery",
      paymentStatus: "pending",
      customerDetails: validCustomer,
      orderItems: [
        {
          _id: VALID_PROD_ID,
          name: "Paneer",
          category: "Dairy",
          quantity: { value: 2, unit: "kg" },
          price: 120,
        },
      ],
      totalAmount: 240,
      save: vi.fn().mockResolvedValueOnce(true),
    };
    Order.findOne.mockResolvedValueOnce(deliveredOrder);

    const invoiceRes = createMockRes();
    await getOrderInvoice(
      { userId: "user-1", params: { orderId: VALID_PROD_ID } },
      invoiceRes,
    );

    expect(invoiceRes.status).toHaveBeenCalledWith(200);
    expect(invoiceRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        invoice: expect.objectContaining({
          totalAmount: 240,
          items: [
            expect.objectContaining({
              name: "Paneer",
              quantity: 2,
              unit: "kg",
              unitPrice: 120,
              lineTotal: 240,
            }),
          ],
        }),
      }),
    );

    Order.findOne.mockResolvedValueOnce({
      ...deliveredOrder,
      invoice: invoiceRes.json.mock.calls[0][0].invoice,
    });
    const pdfRes = createMockRes();
    await downloadOrderInvoice(
      { userId: "user-1", params: { orderId: VALID_PROD_ID } },
      pdfRes,
    );
    const sentBuffer = pdfRes.send.mock.calls[0][0];
    expect(sentBuffer.toString("utf8")).toContain("2 kg");
  });
});
