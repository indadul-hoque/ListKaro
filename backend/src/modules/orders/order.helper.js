import crypto from "node:crypto";
import mongoose from "mongoose";
import razorpayInstance from "../../config/razorpay.js";
import { env } from "../../config/env.js";
import {
  withTransaction,
  sessionOptions,
} from "../../utils/withTransaction.js";
import Order from "./order.model.js";
import Product from "../products/product.model.js";
import Category from "../category/category.model.js";
import Cart from "../cart/cart.model.js";

export class OrderHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const HEX_64_REGEX = /^[a-f0-9]{64}$/i;

/**
 * Verifies a Razorpay Checkout HMAC-SHA256 signature using constant-time comparison.
 */
export const verifyRazorpaySignature = ({
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) => {
  const secret = env.razorpayKeySecret;

  if (
    !secret ||
    typeof razorpayOrderId !== "string" ||
    typeof razorpayPaymentId !== "string" ||
    typeof razorpaySignature !== "string"
  ) {
    return false;
  }

  if (!HEX_64_REGEX.test(razorpaySignature)) {
    return false;
  }

  const generatedSignature = crypto
    .createHmac("sha256", secret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");

  const expected = Buffer.from(generatedSignature, "hex");
  const received = Buffer.from(razorpaySignature, "hex");

  return (
    expected.length === received.length &&
    crypto.timingSafeEqual(expected, received)
  );
};

/**
 * Verifies Razorpay webhook HMAC-SHA256 signature against the exact raw request body.
 */
export const verifyRazorpayWebhookSignature = ({ rawBody, signature }) => {
  const webhookSecret = env.razorpayWebhookSecret;

  if (!webhookSecret || !rawBody || typeof signature !== "string") {
    return false;
  }

  if (!HEX_64_REGEX.test(signature)) {
    return false;
  }

  const payloadBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(String(rawBody), "utf8");

  const generatedSignature = crypto
    .createHmac("sha256", webhookSecret)
    .update(payloadBuffer)
    .digest("hex");

  const expected = Buffer.from(generatedSignature, "hex");
  const received = Buffer.from(signature, "hex");

  return (
    expected.length === received.length &&
    crypto.timingSafeEqual(expected, received)
  );
};

/**
 * Fetches a payment directly from Razorpay and verifies order ownership,
 * captured status, currency, and exact paise amount.
 */
export const fetchAndVerifyCapturedPayment = async ({
  razorpayPaymentId,
  expectedRazorpayOrderId,
  expectedAmountInRupees,
}) => {
  if (!razorpayPaymentId || !expectedRazorpayOrderId) {
    throw new OrderHttpError(400, "Missing Razorpay payment or order ID.");
  }

  let payment;
  try {
    payment = await razorpayInstance.payments.fetch(razorpayPaymentId);
  } catch (error) {
    console.error("Razorpay payment fetch failed:", error);
    throw new OrderHttpError(
      502,
      "Unable to verify payment status with Razorpay right now. Please retry.",
    );
  }

  if (!payment || payment.order_id !== expectedRazorpayOrderId) {
    throw new OrderHttpError(
      400,
      "Payment does not belong to the expected Razorpay order.",
    );
  }

  if (payment.status !== "captured") {
    throw new OrderHttpError(
      400,
      `Payment is not captured yet (current status: ${payment.status || "unknown"}).`,
    );
  }

  const expectedAmountPaise = Math.round(Number(expectedAmountInRupees) * 100);
  const actualAmountPaise = Number(payment.amount);
  const currency = String(payment.currency || "").toUpperCase();

  if (currency !== "INR" || actualAmountPaise !== expectedAmountPaise) {
    throw new OrderHttpError(
      400,
      "Captured payment amount or currency does not match order total.",
    );
  }

  return {
    id: payment.id,
    status: payment.status,
    amountPaise: actualAmountPaise,
    currency,
  };
};

/**
 * Queries Razorpay for all payment attempts on an order to determine actual status
 * (used for failure verification and post-refresh recovery).
 */
export const inspectRazorpayOrderPayments = async ({
  razorpayOrderId,
  expectedAmountInRupees,
}) => {
  const response = await razorpayInstance.orders.fetchPayments(razorpayOrderId);
  const payments = Array.isArray(response?.items) ? response.items : [];
  const expectedPaise = Math.round(Number(expectedAmountInRupees) * 100);

  const capturedPayment = payments.find(
    (p) =>
      p.order_id === razorpayOrderId &&
      p.status === "captured" &&
      String(p.currency || "").toUpperCase() === "INR" &&
      Number(p.amount) === expectedPaise,
  );

  const hasPendingAuthorization = payments.some(
    (p) => p.status === "authorized" || p.status === "created",
  );

  const latestFailedPayment =
    payments.find((p) => p.status === "failed") || null;

  return {
    capturedPayment: capturedPayment || null,
    hasPendingAuthorization,
    latestFailedPayment,
  };
};

const ALLOWED_QUANTITY_UNITS = new Set([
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
]);
const QUANTITY_UNIT_ALIASES = {
  gm: "gram",
  grams: "gram",
  kilogram: "kg",
  kilograms: "kg",
  kgs: "kg",
  l: "litre",
  ltr: "litre",
  litres: "litre",
  liter: "litre",
  liters: "litre",
  millilitre: "ml",
  milliliters: "ml",
  pc: "pcs",
  piece: "pcs",
  pieces: "pcs",
  unit: "pcs",
  units: "pcs",
  packs: "pack",
  packets: "packet",
  pouches: "pouch",
  bottles: "bottle",
  boxes: "box",
  jars: "jar",
  cans: "can",
  dozens: "dozen",
};

const normalizeQuantityUnit = (unit) => {
  const normalized = String(unit ?? "")
    .trim()
    .toLowerCase();
  if (!normalized) return "";
  return QUANTITY_UNIT_ALIASES[normalized] || normalized;
};

const getOrderItemQuantityInfo = (item) => {
  const isObj = item?.quantity && typeof item.quantity === "object";
  const rawUnit =
    isObj && typeof item.quantity.unit === "string" && item.quantity.unit
      ? item.quantity.unit
      : item?.unit || "pcs";
  const normalizedUnit = normalizeQuantityUnit(rawUnit);
  const unit = ALLOWED_QUANTITY_UNITS.has(normalizedUnit)
    ? normalizedUnit
    : "pcs";
  const value = isObj
    ? Number(item.quantity.value) || 1
    : Number(item?.quantity) || 1;
  return { value, unit };
};

/**
 * Aggregates duplicate product IDs in cartItems, validates customer fields,
 * fetches authoritative product data from MongoDB, verifies stock, and computes total.
 */
export const validateAndBuildOrderData = async ({
  customerDetails,
  cartItems,
  totalAmount,
  session = null,
}) => {
  if (!customerDetails || !Array.isArray(cartItems) || cartItems.length === 0) {
    throw new OrderHttpError(400, "Missing required fields.");
  }

  const normalizedName = String(customerDetails.name ?? "").trim();
  const normalizedAddress = String(customerDetails.address ?? "").trim();
  const normalizedZip = String(customerDetails.zip ?? "").trim();
  const normalizedPhone = String(customerDetails.phone ?? "").trim();
  const normalizedEmail = String(customerDetails.email ?? "").trim();

  if (!normalizedName || !normalizedAddress) {
    throw new OrderHttpError(
      400,
      "Customer name and delivery address are required.",
    );
  }
  if (!/^\d{6}$/.test(normalizedZip)) {
    throw new OrderHttpError(400, "Invalid ZIP code (must be 6 digits).");
  }
  if (!/^\d{10}$/.test(normalizedPhone)) {
    throw new OrderHttpError(400, "Invalid phone number (must be 10 digits).");
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new OrderHttpError(400, "Invalid email address.");
  }

  // Aggregate duplicate product IDs so total requested quantity is checked against stock
  const aggregatedItemsMap = new Map();
  for (const item of cartItems) {
    const rawId =
      item._id || item.productId?._id || item.productId || item.product;
    const productId = rawId ? String(rawId).trim() : "";
    const isQtyObj = item.quantity && typeof item.quantity === "object";
    const rawQty = isQtyObj ? item.quantity.value : item.quantity;
    const quantity = Number(rawQty);
    const requestedUnit = isQtyObj
      ? normalizeQuantityUnit(item.quantity.unit)
      : item.unit
        ? normalizeQuantityUnit(item.unit)
        : "";

    if (!productId || !mongoose.Types.ObjectId.isValid(productId)) {
      throw new OrderHttpError(400, "Invalid product ID.");
    }

    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new OrderHttpError(400, "Invalid product quantity.");
    }

    if (requestedUnit && !ALLOWED_QUANTITY_UNITS.has(requestedUnit)) {
      throw new OrderHttpError(400, "Invalid product quantity unit.");
    }

    const existing = aggregatedItemsMap.get(productId);
    if (existing) {
      existing.quantity += quantity;
    } else {
      aggregatedItemsMap.set(productId, {
        productId,
        quantity,
        unit: requestedUnit || null,
        source: item.source || "manual",
      });
    }
  }

  const uniqueIds = Array.from(aggregatedItemsMap.keys());
  const opts = sessionOptions(session);
  const products = await Product.find({ _id: { $in: uniqueIds } }, null, opts);
  const productMap = new Map(products.map((p) => [String(p._id), p]));

  const categoryIds = Array.from(
    new Set(
      products
        .map((p) => p?.category)
        .filter(
          (cat) =>
            cat &&
            (cat instanceof mongoose.Types.ObjectId ||
              (typeof cat === "string" && mongoose.Types.ObjectId.isValid(cat))),
        )
        .map((cat) => String(cat)),
    ),
  );
  const categoryNameMap = new Map();
  if (categoryIds.length > 0) {
    const categoryDocs = await Category.find(
      { _id: { $in: categoryIds } },
      "name",
      opts,
    );
    for (const doc of categoryDocs) {
      categoryNameMap.set(String(doc._id), doc.name);
    }
  }

  let calculatedTotal = 0;
  const orderItemsArray = [];
  const purchasedProductIds = [];

  for (const entry of aggregatedItemsMap.values()) {
    const product = productMap.get(entry.productId);
    if (!product) {
      throw new OrderHttpError(404, `Product not found: ${entry.productId}`);
    }

    const availableStock =
      product.stock && typeof product.stock === "object"
        ? Number(product.stock.value ?? 0)
        : Number(product.stock ?? 0);
    if (availableStock < entry.quantity) {
      throw new OrderHttpError(400, `Insufficient stock for: ${product.name}`);
    }

    calculatedTotal += Number(product.price) * entry.quantity;

    const safeImages = Array.isArray(product.image)
      ? product.image
          .filter((img) => img && typeof img.url === "string" && img.url.trim())
          .map((img) => ({ public_id: img.public_id, url: img.url }))
      : [];

    const dbUnit = normalizeQuantityUnit(
      product.sellingUnit?.unit ?? product.quantity?.unit,
    );
    const unitName = ALLOWED_QUANTITY_UNITS.has(dbUnit)
      ? dbUnit
      : ALLOWED_QUANTITY_UNITS.has(entry.unit)
        ? entry.unit
        : "pcs";

    const categoryName =
      typeof product.category === "object" && product.category?.name
        ? product.category.name
        : product.category && categoryNameMap.has(String(product.category))
          ? categoryNameMap.get(String(product.category))
          : typeof product.category === "string" &&
              !mongoose.Types.ObjectId.isValid(product.category)
            ? product.category
            : "Grocery";

    orderItemsArray.push({
      _id: product._id,
      name: product.name,
      price: product.price,
      image: safeImages,
      category: categoryName,
      quantity: {
        value: entry.quantity,
        unit: unitName,
      },
      source: entry.source,
    });

    purchasedProductIds.push(product._id);
  }

  if (totalAmount !== undefined) {
    if (
      !Number.isFinite(Number(totalAmount)) ||
      Math.round(Number(totalAmount) * 100) !==
        Math.round(calculatedTotal * 100)
    ) {
      throw new OrderHttpError(
        400,
        `Price mismatch. Expected ₹${calculatedTotal.toFixed(2)}, received ₹${Number(totalAmount).toFixed(2)}.`,
      );
    }
  }

  return {
    normalizedCustomerDetails: {
      name: normalizedName,
      address: normalizedAddress,
      zip: Number(normalizedZip),
      email: normalizedEmail,
      phone: normalizedPhone,
    },
    orderItemsArray,
    purchasedProductIds,
    calculatedTotal,
  };
};

/**
 * Atomically deducts sellable package stock (`product.stock`) and removes
 * only the purchased items from `Cart.products`.
 */
export const deductStockAndClearCart = async ({
  orderItemsArray,
  purchasedProductIds,
  userId,
  deductStock = true,
  clearCart = true,
  session = null,
}) => {
  const opts = sessionOptions(session);

  if (deductStock) {
    // Aggregate items again in case an existing order record contains duplicates
    const qtyByProductId = new Map();
    for (const item of orderItemsArray) {
      const key = String(item._id);
      const { value: itemQty } = getOrderItemQuantityInfo(item);
      const prev = qtyByProductId.get(key);
      if (prev) {
        prev.quantity += itemQty;
      } else {
        qtyByProductId.set(key, {
          _id: item._id,
          name: item.name,
          quantity: itemQty,
        });
      }
    }

    const deductedItems = [];
    for (const item of qtyByProductId.values()) {
      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: item._id,
          "stock.value": { $gte: item.quantity },
        },
        {
          $inc: { "stock.value": -item.quantity },
        },
        { new: true, ...opts },
      );

      if (!updatedProduct) {
        // Without a replica-set transaction, roll back previously deducted items manually
        if (!session) {
          for (const deducted of deductedItems) {
            await Product.findByIdAndUpdate(deducted._id, {
              $inc: { "stock.value": deducted.quantity },
            });
          }
        }
        throw new OrderHttpError(400, `Insufficient stock for: ${item.name}`);
      }

      deductedItems.push(item);
    }
  }

  if (clearCart && purchasedProductIds?.length > 0) {
    await Cart.findOneAndUpdate(
      { userId },
      {
        $pull: {
          products: {
            productId: { $in: purchasedProductIds },
          },
        },
      },
      opts,
    );
  }
};

/**
 * Idempotently fulfills a captured online payment inside a MongoDB transaction.
 * Guarantees paymentStatus & fulfillmentStatus stay decoupled and stock is never deducted twice.
 */
export const fulfillPaidOrder = async ({
  existingOrder,
  userId,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature = null,
  verifiedPayment,
  webhookEventId = null,
}) => {
  if (
    existingOrder.paymentStatus === "paid" &&
    existingOrder.fulfillmentStatus === "fulfilled"
  ) {
    if (
      webhookEventId &&
      !existingOrder.processedWebhookEvents?.includes(webhookEventId)
    ) {
      await Order.findByIdAndUpdate(existingOrder._id, {
        $addToSet: { processedWebhookEvents: webhookEventId },
      });
    }
    return {
      status: 200,
      order: existingOrder,
      alreadyConfirmed: true,
    };
  }

  try {
    const result = await withTransaction(async (session) => {
      const opts = sessionOptions(session);
      const order = await Order.findById(existingOrder._id, null, opts);

      if (!order) {
        throw new OrderHttpError(404, "Pending order not found.");
      }

      if (
        order.paymentStatus === "paid" &&
        order.fulfillmentStatus === "fulfilled"
      ) {
        if (
          webhookEventId &&
          !order.processedWebhookEvents?.includes(webhookEventId)
        ) {
          order.processedWebhookEvents.push(webhookEventId);
          await order.save(opts);
        }
        return {
          status: 200,
          order,
          alreadyConfirmed: true,
        };
      }

      // Atomic stock/cart guard when running without replica-set transactions
      if (!session && !order.stockDeducted) {
        const claimed = await Order.findOneAndUpdate(
          {
            _id: order._id,
            stockDeducted: false,
            fulfillmentStatus: { $ne: "fulfilled" },
          },
          { $set: { stockDeducted: true } },
          { new: true },
        );
        if (!claimed) {
          const latest = await Order.findById(order._id);
          if (
            latest?.paymentStatus === "paid" &&
            latest?.fulfillmentStatus === "fulfilled"
          ) {
            return { status: 200, order: latest, alreadyConfirmed: true };
          }
          throw new OrderHttpError(
            409,
            "Order confirmation is already in progress. Please wait a moment.",
          );
        }
      }

      const purchasedProductIds = order.orderItems.map((item) => item._id);

      try {
        await deductStockAndClearCart({
          orderItemsArray: order.orderItems,
          purchasedProductIds,
          userId: userId || order.userId,
          deductStock: session ? !order.stockDeducted : true,
          clearCart: !order.cartCleared,
          session,
        });
      } catch (stockErr) {
        if (!session) {
          await Order.findByIdAndUpdate(order._id, {
            $set: { stockDeducted: false },
          });
        }
        throw stockErr;
      }

      order.paymentStatus = "paid";
      order.fulfillmentStatus = "fulfilled";
      order.shipmentStatus = "confirmed";
      order.stockDeducted = true;
      order.cartCleared = true;
      order.failureReason = null;
      order.paymentDetails = {
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature:
          razorpaySignature || order.paymentDetails?.razorpaySignature || null,
        capturedAmountPaise: verifiedPayment.amountPaise,
        currency: verifiedPayment.currency,
      };
      order.orderConfirmed = true;
      order.invoice = buildInvoiceReceipt(order);

      if (
        webhookEventId &&
        !order.processedWebhookEvents?.includes(webhookEventId)
      ) {
        order.processedWebhookEvents.push(webhookEventId);
      }

      const confirmedOrder = await order.save(opts);
      return {
        status: 200,
        order: confirmedOrder,
        alreadyConfirmed: false,
      };
    });

    return result;
  } catch (txError) {
    // Payment is captured at Razorpay, but fulfillment failed (e.g. out of stock).
    // Preserve payment proof and flag for manual review/refund without losing payment state.
    if (txError instanceof OrderHttpError && txError.status === 400) {
      await Order.findByIdAndUpdate(existingOrder._id, {
        $set: {
          paymentStatus: "paid",
          fulfillmentStatus: "manual_review",
          shipmentStatus: "pending",
          stockDeducted: false,
          failureReason: txError.message,
          "paymentDetails.razorpayOrderId": razorpayOrderId,
          "paymentDetails.razorpayPaymentId": razorpayPaymentId,
          "paymentDetails.razorpaySignature":
            razorpaySignature ||
            existingOrder.paymentDetails?.razorpaySignature ||
            null,
          "paymentDetails.capturedAmountPaise": verifiedPayment.amountPaise,
          "paymentDetails.currency": verifiedPayment.currency,
        },
        ...(webhookEventId
          ? { $addToSet: { processedWebhookEvents: webhookEventId } }
          : {}),
      });

      throw new OrderHttpError(
        409,
        `Payment was captured, but fulfillment could not complete (${txError.message}). Your payment reference is saved and flagged for manual review or refund.`,
      );
    }

    throw txError;
  }
};

/**
 * Executes Cash on Delivery order placement atomically inside a MongoDB transaction.
 */
export const createCodOrder = async ({
  userId,
  customerDetails,
  cartItems,
  totalAmount,
}) => {
  return await withTransaction(async (session) => {
    const {
      normalizedCustomerDetails,
      orderItemsArray,
      purchasedProductIds,
      calculatedTotal,
    } = await validateAndBuildOrderData({
      customerDetails,
      cartItems,
      totalAmount,
      session,
    });

    await deductStockAndClearCart({
      orderItemsArray,
      purchasedProductIds,
      userId,
      deductStock: true,
      clearCart: true,
      session,
    });

    const orderDraft = {
      _id: new mongoose.Types.ObjectId(),
      userId,
      customerDetails: normalizedCustomerDetails,
      orderItems: orderItemsArray,
      totalAmount: calculatedTotal,
      paymentMode: "cashOnDelivery",
      paymentStatus: "pending",
      fulfillmentStatus: "pending",
      shipmentStatus: "pending",
      stockDeducted: true,
      cartCleared: true,
      paymentDetails: {
        razorpayOrderId: null,
        razorpayPaymentId: null,
        razorpaySignature: null,
        capturedAmountPaise: null,
        currency: null,
      },
      orderConfirmed: true,
      createdAt: new Date(),
    };
    orderDraft.invoice = buildInvoiceReceipt(orderDraft);

    const [createdOrder] = await Order.create(
      [orderDraft],
      sessionOptions(session),
    );

    return createdOrder;
  });
};

/**
 * Builds a persistent structured invoice receipt from an Order document.
 */
export const buildInvoiceReceipt = (order) => {
  const idSuffix = String(order._id || "")
    .slice(-6)
    .toUpperCase();
  const createdYear = new Date(order.createdAt || Date.now()).getFullYear();
  const invoiceNumber =
    order.invoice?.invoiceNumber ||
    `INV-${createdYear}-${idSuffix || "000000"}`;

  const items = (order.orderItems || []).map((item) => {
    const { value: qtyValue, unit } = getOrderItemQuantityInfo(item);
    const unitPrice = Number(item.price) || 0;
    return {
      name: item.name,
      category: item.category || "Grocery",
      quantity: qtyValue,
      unit,
      unitPrice,
      lineTotal: Number((unitPrice * qtyValue).toFixed(2)),
    };
  });

  const subtotal = Number(
    items.reduce((sum, item) => sum + item.lineTotal, 0).toFixed(2),
  );
  const totalAmount = Number(order.totalAmount ?? subtotal);

  return {
    invoiceNumber,
    generatedAt: order.invoice?.generatedAt || new Date(),
    seller: {
      name: "ListKaro Commerce Private Limited",
      address: "Netaji Subhash Road, Kolkata, West Bengal 700001",
      gstin: "19AAACL1290F1Z2",
    },
    customer: {
      name: order.customerDetails?.name || "",
      address: order.customerDetails?.address || "",
      zip: order.customerDetails?.zip || "",
      email: order.customerDetails?.email || "",
      phone: order.customerDetails?.phone || "",
    },
    items,
    subtotal,
    deliveryCharges: 0,
    totalAmount,
    paymentMode: order.paymentMode,
    paymentStatus: order.paymentStatus,
    razorpayOrderId: order.paymentDetails?.razorpayOrderId || null,
    razorpayPaymentId: order.paymentDetails?.razorpayPaymentId || null,
  };
};

const sanitizePdfText = (value) =>
  String(value ?? "")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");

/**
 * Generates a valid PDF 1.4 invoice buffer directly on the backend without external dependencies.
 */
export const renderInvoicePdfBuffer = (invoice, orderId) => {
  const ops = [];
  const addText = (x, y, size, text, bold = false) => {
    const font = bold ? "F2" : "F1";
    ops.push(
      `BT /${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${sanitizePdfText(text)}) Tj ET`,
    );
  };
  const addRule = (x1, y, x2) => {
    ops.push(`0.75 w ${x1} ${y} m ${x2} ${y} l S`);
  };

  let y = 760;
  addText(48, y, 20, "ListKaro", true);
  addText(405, y + 2, 13, "TAX INVOICE", true);
  y -= 16;
  addText(48, y, 9, "Bill of Supply / Retail Receipt");
  addText(405, y, 9, `Invoice: ${invoice.invoiceNumber || "N/A"}`);
  y -= 13;
  addText(405, y, 9, `Order ID: ${String(orderId || "")}`);
  y -= 13;
  const issuedDate = invoice.generatedAt
    ? new Date(invoice.generatedAt).toLocaleDateString("en-IN")
    : new Date().toLocaleDateString("en-IN");
  addText(405, y, 9, `Date: ${issuedDate}`);

  y -= 14;
  addRule(48, y, 564);

  y -= 18;
  addText(48, y, 10, "Sold By:", true);
  addText(320, y, 10, "Billing & Shipping To:", true);
  y -= 14;
  addText(48, y, 9, invoice.seller?.name || "ListKaro Commerce Pvt Ltd");
  addText(320, y, 9, invoice.customer?.name || "Customer");
  y -= 13;
  addText(48, y, 9, invoice.seller?.address || "Kolkata, WB 700001");
  addText(320, y, 9, `${String(invoice.customer?.address || "").slice(0, 42)}`);
  y -= 13;
  addText(48, y, 9, `GSTIN: ${invoice.seller?.gstin || "19AAACL1290F1Z2"}`);
  addText(
    320,
    y,
    9,
    `PIN: ${invoice.customer?.zip || ""} | Ph: ${invoice.customer?.phone || ""}`,
  );
  y -= 13;
  addText(320, y, 9, `Email: ${invoice.customer?.email || ""}`);

  y -= 16;
  addRule(48, y, 564);
  y -= 16;
  addText(48, y, 10, "#", true);
  addText(72, y, 10, "Item", true);
  addText(320, y, 10, "Qty", true);
  addText(385, y, 10, "Unit Price", true);
  addText(485, y, 10, "Amount", true);
  y -= 8;
  addRule(48, y, 564);

  const items = Array.isArray(invoice.items) ? invoice.items : [];
  for (let i = 0; i < items.length && y > 130; i += 1) {
    const item = items[i];
    const qtyText =
      item.quantity && typeof item.quantity === "object"
        ? `${item.quantity.value ?? 1} ${item.quantity.unit || "pcs"}`
        : item.unit
          ? `${item.quantity || 1} ${item.unit}`
          : String(item.quantity || 1);
    y -= 16;
    addText(48, y, 9, String(i + 1));
    addText(72, y, 9, String(item.name || "").slice(0, 40));
    addText(320, y, 9, qtyText);
    addText(385, y, 9, `Rs. ${Number(item.unitPrice || 0).toFixed(2)}`);
    addText(485, y, 9, `Rs. ${Number(item.lineTotal || 0).toFixed(2)}`);
  }

  y -= 14;
  addRule(48, y, 564);
  y -= 18;
  addText(360, y, 10, "Subtotal:");
  addText(485, y, 10, `Rs. ${Number(invoice.subtotal || 0).toFixed(2)}`);
  y -= 15;
  addText(360, y, 10, "Delivery Charges:");
  addText(485, y, 10, "FREE");
  y -= 18;
  addText(360, y, 12, "Grand Total:", true);
  addText(
    485,
    y,
    12,
    `Rs. ${Number(invoice.totalAmount || 0).toFixed(2)}`,
    true,
  );

  y -= 28;
  addRule(48, y, 564);
  y -= 18;
  const modeLabel =
    invoice.paymentMode === "online"
      ? "Online Payment (Razorpay)"
      : "Cash on Delivery (COD)";
  addText(
    48,
    y,
    9,
    `Payment Method: ${modeLabel} (${invoice.paymentStatus || "pending"})`,
    true,
  );
  if (invoice.razorpayPaymentId) {
    y -= 14;
    addText(48, y, 9, `Razorpay Payment ID: ${invoice.razorpayPaymentId}`);
  }
  y -= 22;
  addText(
    48,
    y,
    8,
    "This is a computer-generated invoice issued by ListKaro and does not require a physical signature.",
  );

  const contentStream = ops.join("\n");
  const objects = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${Buffer.byteLength(contentStream, "utf8")} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, "utf8"));
    pdf += obj;
  }

  const xrefStart = Buffer.byteLength(pdf, "utf8");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return Buffer.from(pdf, "utf8");
};
