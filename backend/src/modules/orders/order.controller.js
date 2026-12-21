import Order from "./order.model.js";
import Product from "../products/product.model.js";
import Cart from "../cart/cart.model.js";
import { env } from "../../config/env.js";
import crypto from "crypto";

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
// PLACE ORDER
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

    // 1. Basic validation

    if (
      !customerDetails ||
      !Array.isArray(cartItems) ||
      cartItems.length === 0 ||
      totalAmount === undefined ||
      !paymentMode
    ) {
      return res.status(400).json({
        message: "Missing required fields.",
      });
    }

    if (!["online", "cashOnDelivery", "cod"].includes(paymentMode)) {
      return res.status(400).json({
        message: "Invalid payment mode.",
      });
    }

    const normalizedPaymentMode =
      paymentMode === "cod" ? "cashOnDelivery" : paymentMode;

    const normalizedZip = String(customerDetails.zip ?? "").trim();
    const normalizedPhone = String(customerDetails.phone ?? "").trim();
    const normalizedEmail = String(customerDetails.email ?? "").trim();

    if (!/^\d{6}$/.test(normalizedZip)) {
      return res.status(400).json({
        message: "Invalid ZIP code (must be 6 digits).",
      });
    }

    if (!/^\d{10}$/.test(normalizedPhone)) {
      return res.status(400).json({
        message: "Invalid phone number (must be 10 digits).",
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      return res.status(400).json({
        message: "Invalid email address.",
      });
    }

    // 2. Verify Razorpay signature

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
    }

    // 3. Validate products and calculate total

    let calculatedTotal = 0;
    const orderItemsArray = [];
    const purchasedProductIds = [];

    for (const item of cartItems) {
      const productId = item._id || item.productId?._id || item.productId || item.product;

      const quantity = Number(item.quantity);

      if (!productId || !Number.isInteger(quantity) || quantity <= 0) {
        return res.status(400).json({
          message: "Invalid product ID or quantity.",
        });
      }

      const product = await Product.findById(productId);

      if (!product) {
        return res.status(404).json({
          message: `Product not found: ${productId}`,
        });
      }

      const availableStock = Number(product.stock ?? 0);
      if (availableStock < quantity) {
        return res.status(400).json({
          message: `Insufficient stock for: ${product.name}`,
        });
      }

      calculatedTotal += product.price * quantity;

      // Save product snapshot in order

      orderItemsArray.push({
        _id: product._id,
        name: product.name,
        price: product.price,
        image: product.image,
        category: product.category,
        stock: availableStock,
        quantity,
        description: product.description,
        source: product.source,
      });

      purchasedProductIds.push(product._id);
    }

    // 4. Validate total amount

    if (
      !Number.isFinite(Number(totalAmount)) ||
      Math.round(Number(totalAmount) * 100) !==
        Math.round(calculatedTotal * 100)
    ) {
      return res.status(400).json({
        message: `Price mismatch. Expected ₹${calculatedTotal.toFixed(2)}, received ₹${Number(totalAmount).toFixed(2)}.`,
      });
    }

    // 5. Deduct stock atomically after validation (rollback on partial failure)
    const deductedItems = [];
    for (const item of orderItemsArray) {
      const updatedProduct = await Product.findOneAndUpdate(
        {
          _id: item._id,
          stock: { $gte: item.quantity },
        },
        {
          $inc: {
            stock: -item.quantity,
          },
        },
        { new: true },
      );

      if (!updatedProduct) {
        for (const deducted of deductedItems) {
          await Product.findByIdAndUpdate(deducted._id, {
            $inc: { stock: deducted.quantity },
          });
        }
        return res.status(400).json({
          message: `Insufficient stock for: ${item.name}`,
        });
      }

      deductedItems.push(item);
    }

    // 6. Create order

    const newOrder = new Order({
      userId,
      customerDetails: {
        name: String(customerDetails.name ?? "").trim(),
        address: String(customerDetails.address ?? "").trim(),
        zip: Number(normalizedZip),
        email: normalizedEmail,
        phone: normalizedPhone,
      },
      orderItems: orderItemsArray,
      totalAmount: calculatedTotal,
      paymentMode: normalizedPaymentMode,

      paymentStatus: normalizedPaymentMode === "online" ? "paid" : "pending",

      shipmentStatus:
        normalizedPaymentMode === "online" ? "confirmed" : "pending",

      paymentDetails:
        normalizedPaymentMode === "online"
          ? {
              razorpayOrderId,
              razorpayPaymentId,
              razorpaySignature,
            }
          : {
              razorpayOrderId: null,
              razorpayPaymentId: null,
              razorpaySignature: null,
            },
    });

    // 7. Save order in MongoDB

    const savedOrder = await newOrder.save();

    // 8. Remove ONLY purchased products from cart

    await Cart.findOneAndUpdate(
      { userId: userId },
      {
        $pull: {
          products: {
            productId: { $in: purchasedProductIds },
          },
        },
      },
    );

    // 9. Send success response

    return res.status(201).json({
      success: true,
      message: "Order placed successfully.",
      order: savedOrder,
    });
  } catch (error) {
    console.error("Order placement error:", error);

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
