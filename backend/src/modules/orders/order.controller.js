import Order from "./order.model.js";
import Product from "../products/product.model.js";
import Cart from "../cart/cart.model.js";
import { env } from "../../config/env.js";
import { withTransaction, sessionOptions } from "../../utils/withTransaction.js";
import crypto from "crypto";

class OrderHttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// ========================================
// RAZORPAY SIGNATURE VERIFICATION
// ========================================

const verifyRazarpaySignature = (
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
) => {
  const secret =
    env.razorpayKeySecret ||
    process.env.Razor_Sec_Key ||
    process.env.RAZOR_Sec_Key;

  if (!secret || !razorpaySignature) {
    return false;
  }

  // Razorpay signature is a 64-character hexadecimal string
  if (!/^[a-f0-9]{64}$/i.test(razorpaySignature)) {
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

// ========================================
// SHARED VALIDATION & TRANSACTION HELPERS
// ========================================

export const validateAndBuildOrderData = async ({
  customerDetails,
  cartItems,
  totalAmount,
  session = null,
}) => {
  if (
    !customerDetails ||
    !Array.isArray(cartItems) ||
    cartItems.length === 0 ||
    totalAmount === undefined
  ) {
    throw new OrderHttpError(400, "Missing required fields.");
  }

  const normalizedName = String(customerDetails.name ?? "").trim();
  const normalizedAddress = String(customerDetails.address ?? "").trim();
  const normalizedZip = String(customerDetails.zip ?? "").trim();
  const normalizedPhone = String(customerDetails.phone ?? "").trim();
  const normalizedEmail = String(customerDetails.email ?? "").trim();

  if (!normalizedName || !normalizedAddress) {
    throw new OrderHttpError(400, "Customer name and delivery address are required.");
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

  let calculatedTotal = 0;
  const orderItemsArray = [];
  const purchasedProductIds = [];
  const opts = sessionOptions(session);

  for (const item of cartItems) {
    const productId =
      item._id || item.productId?._id || item.productId || item.product;
    const quantity = Number(item.quantity);

    if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
      throw new OrderHttpError(400, "Invalid product ID or quantity.");
    }

    const product = await Product.findById(productId, null, opts);
    if (!product) {
      throw new OrderHttpError(404, `Product not found: ${productId}`);
    }

    const availableStock = Number(product.stock ?? 0);
    if (availableStock < quantity) {
      throw new OrderHttpError(
        400,
        `Insufficient stock for: ${product.name}`,
      );
    }

    calculatedTotal += product.price * quantity;

    const safeImages = Array.isArray(product.image)
      ? product.image
          .filter((img) => img && typeof img.url === "string" && img.url.trim())
          .map((img) => ({ public_id: img.public_id, url: img.url }))
      : [];

    orderItemsArray.push({
      _id: product._id,
      name: product.name,
      price: product.price,
      image: safeImages,
      category: product.category,
      quantity,
      source: item.source || "manual",
    });

    purchasedProductIds.push(product._id);
  }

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

const deductStockAndClearCart = async ({
  orderItemsArray,
  purchasedProductIds,
  userId,
  session = null,
}) => {
  const opts = sessionOptions(session);
  const deductedItems = [];

  for (const item of orderItemsArray) {
    const updatedProduct = await Product.findOneAndUpdate(
      {
        _id: item._id,
        stock: { $gte: item.quantity },
      },
      {
        $inc: { stock: -item.quantity },
      },
      { new: true, ...opts },
    );

    if (!updatedProduct) {
      if (!session) {
        for (const deducted of deductedItems) {
          await Product.findByIdAndUpdate(deducted._id, {
            $inc: { stock: deducted.quantity },
          });
        }
      }
      throw new OrderHttpError(400, `Insufficient stock for: ${item.name}`);
    }

    deductedItems.push(item);
  }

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
};

// ========================================
// PLACE ORDER (TRANSACTIONAL & IDEMPOTENT)
// ========================================

export const placeOrder = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized! Please log in.",
      });
    }

    const {
      customerDetails,
      cartItems,
      totalAmount,
      paymentMode,
      razorpayOrderId,
      razorpayPaymentId,
      razorpaySignature,
    } = req.body;

    if (!["online", "cashOnDelivery", "cod"].includes(paymentMode)) {
      return res.status(400).json({
        message: "Invalid payment mode.",
      });
    }

    const normalizedPaymentMode =
      paymentMode === "cod" ? "cashOnDelivery" : paymentMode;

    if (normalizedPaymentMode === "online") {
      if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
        return res.status(400).json({
          message: "Missing Razorpay payment details.",
        });
      }

      const isVerified = verifyRazarpaySignature(
        razorpayOrderId,
        razorpayPaymentId,
        razorpaySignature,
      );

      if (!isVerified) {
        return res.status(400).json({
          message: "Invalid Razorpay payment signature.",
        });
      }

      try {
        const result = await withTransaction(async (session) => {
          const opts = sessionOptions(session);

          const existingOrder = await Order.findOne(
            {
              "paymentDetails.razorpayOrderId": razorpayOrderId,
              userId,
            },
            null,
            opts,
          );

          if (existingOrder?.paymentStatus === "paid") {
            return {
              status: 200,
              order: existingOrder,
              alreadyConfirmed: true,
            };
          }

          if (existingOrder) {
            const purchasedProductIds = existingOrder.orderItems.map(
              (item) => item._id,
            );

            await deductStockAndClearCart({
              orderItemsArray: existingOrder.orderItems,
              purchasedProductIds,
              userId,
              session,
            });

            existingOrder.paymentStatus = "paid";
            existingOrder.shipmentStatus = "confirmed";
            existingOrder.failureReason = null;
            existingOrder.paymentDetails = {
              razorpayOrderId,
              razorpayPaymentId,
              razorpaySignature,
            };

            const confirmedOrder = await existingOrder.save(opts);
            return {
              status: 201,
              order: confirmedOrder,
              alreadyConfirmed: false,
            };
          }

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
            session,
          });

          const [createdOrder] = await Order.create(
            [
              {
                userId,
                customerDetails: normalizedCustomerDetails,
                orderItems: orderItemsArray,
                totalAmount: calculatedTotal,
                paymentMode: "online",
                paymentStatus: "paid",
                shipmentStatus: "confirmed",
                paymentDetails: {
                  razorpayOrderId,
                  razorpayPaymentId,
                  razorpaySignature,
                },
              },
            ],
            opts,
          );

          return {
            status: 201,
            order: createdOrder,
            alreadyConfirmed: false,
          };
        });

        return res.status(result.status).json({
          success: true,
          message: result.alreadyConfirmed
            ? "Order already confirmed."
            : "Order placed successfully.",
          order: result.order,
        });
      } catch (txError) {
        // Payment succeeded in Razorpay, but confirmation transaction failed (e.g. concurrent stock depletion).
        // Persist payment proof on the pending order so payment is never lost.
        await Order.findOneAndUpdate(
          {
            "paymentDetails.razorpayOrderId": razorpayOrderId,
            userId,
            paymentStatus: { $ne: "paid" },
          },
          {
            $set: {
              paymentStatus: "paid",
              shipmentStatus: "pending",
              failureReason: txError.message || "Order confirmation failed",
              paymentDetails: {
                razorpayOrderId,
                razorpayPaymentId,
                razorpaySignature,
              },
            },
          },
        );
        throw txError;
      }
    }

    // Cash on Delivery flow inside MongoDB transaction
    const savedOrder = await withTransaction(async (session) => {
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
        session,
      });

      const [createdOrder] = await Order.create(
        [
          {
            userId,
            customerDetails: normalizedCustomerDetails,
            orderItems: orderItemsArray,
            totalAmount: calculatedTotal,
            paymentMode: "cashOnDelivery",
            paymentStatus: "pending",
            shipmentStatus: "pending",
            paymentDetails: {
              razorpayOrderId: null,
              razorpayPaymentId: null,
              razorpaySignature: null,
            },
          },
        ],
        sessionOptions(session),
      );

      return createdOrder;
    });

    return res.status(201).json({
      success: true,
      message: "Order placed successfully.",
      order: savedOrder,
    });
  } catch (error) {
    console.error("Order placement error:", error);

    if (error instanceof OrderHttpError) {
      return res.status(error.status).json({
        message: error.message,
      });
    }

    if (error.name === "ValidationError") {
      return res.status(400).json({
        message: error.message,
      });
    }

    return res.status(500).json({
      message: "Failed to place order.",
    });
  }
};

// ========================================
// CANCEL ORDER
// ========================================

export const cancleOrder = async (req, res) => {
  try {
    const userId = req.userId;
    const orderId = req.params.orderId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized access.",
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId,
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found.",
      });
    }

    if (order.shipmentStatus === "cancelled") {
      return res.status(400).json({
        message: "Order is already cancelled.",
      });
    }

    if (order.shipmentStatus === "delivered") {
      return res.status(400).json({
        message: "Order is already delivered.",
      });
    }

    const doNotCancelOrder = ["preparing", "outForDelivery"];

    if (doNotCancelOrder.includes(order.shipmentStatus)) {
      return res.status(400).json({
        message:
          "Order cannot be cancelled as it is already being prepared or out for delivery.",
      });
    }

    order.shipmentStatus = "cancelled";

    await order.save();

    return res.status(200).json({
      message: "Order cancelled successfully.",
    });
  } catch (error) {
    console.error("Order cancellation error:", error);

    return res.status(500).json({
      message: "Failed to cancel order.",
    });
  }
};

// ========================================
// GET ALL ORDERS
// ========================================

export const getAllOrders = async (req, res) => {
  try {
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized access.",
      });
    }

    const orders = await Order.find({ userId }).sort({ createdAt: -1 });

    return res.status(200).json({
      message: "Your orders fetched successfully.",
      totalOrders: orders.length,
      orders,
    });
  } catch (error) {
    console.error("Get user orders error:", error);

    return res.status(500).json({
      message: "Failed to fetch orders.",
    });
  }
};

// ========================================
// GET ORDER BY ID
// ========================================

export const getOrderById = async (req, res) => {
  try {
    const userId = req.userId;
    const orderId = req.params.orderId;

    if (!userId) {
      return res.status(401).json({
        message: "Unauthorized access.",
      });
    }

    const order = await Order.findOne({
      _id: orderId,
      userId,
    });

    if (!order) {
      return res.status(404).json({
        message: "Order not found.",
      });
    }

    return res.status(200).json({
      message: "Order fetched successfully.",
      order,
    });
  } catch (error) {
    console.error("Get order by ID error:", error);

    return res.status(500).json({
      message: "Failed to fetch order.",
    });
  }
};

// ========================================
// MARK ONLINE PAYMENT FAILED
// ========================================

export const markPaymentFailed = async (req, res) => {
  try {
    const userId = req.userId;
    if (!userId) {
      return res.status(401).json({ message: "Unauthorized access." });
    }

    const { razorpayOrderId, razorpayPaymentId, reason } = req.body;
    if (!razorpayOrderId) {
      return res.status(400).json({ message: "razorpayOrderId is required." });
    }

    const updatedOrder = await Order.findOneAndUpdate(
      {
        "paymentDetails.razorpayOrderId": razorpayOrderId,
        userId,
        paymentStatus: { $ne: "paid" },
      },
      {
        $set: {
          paymentStatus: "failed",
          failureReason: String(reason || "Payment failed or declined").slice(
            0,
            300,
          ),
          ...(razorpayPaymentId
            ? { "paymentDetails.razorpayPaymentId": razorpayPaymentId }
            : {}),
        },
      },
      { new: true },
    );

    return res.status(200).json({
      success: true,
      message: "Payment failure recorded.",
      order: updatedOrder || null,
    });
  } catch (error) {
    console.error("Mark payment failed error:", error);
    return res.status(500).json({ message: "Failed to record payment failure." });
  }
};
