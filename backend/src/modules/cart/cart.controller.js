import mongoose from "mongoose";
import Cart from "./cart.model.js";
import Product from "../products/product.model.js";
import Category from "../category/category.model.js";

const getProductStockValue = (product) =>
  product?.stock && typeof product.stock === "object"
    ? Number(product.stock.value ?? 0)
    : Number(product?.stock ?? 0);

const getProductSellingUnit = (product) =>
  product?.sellingUnit?.unit
    ? product.sellingUnit
    : product?.quantity?.unit
      ? product.quantity
      : { value: 1, unit: "pcs" };

const formatCartProducts = async (products = []) => {
  const validItems = products.filter((item) => item.productId && item.productId._id);
  const categoryIds = Array.from(
    new Set(
      validItems
        .map((item) => item.productId.category)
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
    const docs = await Category.find({ _id: { $in: categoryIds } })
      .select("name")
      .lean();
    for (const doc of docs) {
      categoryNameMap.set(String(doc._id), doc.name);
    }
  }

  return validItems.map((item) => {
    const prod = item.productId;
    const rawCat = prod.category;
    const categoryName =
      typeof rawCat === "object" && rawCat?.name
        ? rawCat.name
        : rawCat && categoryNameMap.has(String(rawCat))
          ? categoryNameMap.get(String(rawCat))
          : typeof rawCat === "string" && !mongoose.Types.ObjectId.isValid(rawCat)
            ? rawCat
            : "Grocery";

    const sellingUnit = getProductSellingUnit(prod);
    const stockDetails =
      prod?.stock && typeof prod.stock === "object"
        ? {
            value: Number(prod.stock.value ?? 0),
            unit: prod.stock.unit || sellingUnit.unit || "pcs",
          }
        : {
            value: Number(prod?.stock ?? 0),
            unit: sellingUnit.unit || "pcs",
          };

    return {
      _id: prod._id,
      name: prod.name,
      price: prod.price,
      image: prod.image,
      category: categoryName,
      stock: stockDetails,
      sellingUnit,
      unitQuantity: sellingUnit,
      quantity: item.quantity,
      description: prod.description || "",
      source: item.source || "manual",
    };
  });
};

export const addToCart = async (req, res) => {
  try {
    const { productId, quantity = 1, source = "manual" } = req.body;
    const userId = req.userId;
    const requestedQty = Number(quantity);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized - You are not logged in",
      });
    }

    if (!Number.isFinite(requestedQty) || requestedQty < 1) {
      return res.status(400).json({
        success: false,
        message: "Quantity must be at least 1",
      });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const availableStock = getProductStockValue(product);
    if (availableStock < requestedQty) {
      return res.status(400).json({
        success: false,
        message:
          availableStock === 0
            ? "This product is currently out of stock"
            : `Only ${availableStock} left in stock`,
      });
    }

    let cart = await Cart.findOne({ userId });

    if (!cart) {
      cart = new Cart({
        userId,
        products: [{ productId, quantity: requestedQty, source }],
      });
    } else {
      const existingProductIndex = cart.products.findIndex(
        (item) => item.productId.toString() === productId,
      );

      if (existingProductIndex > -1) {
        const nextQty = cart.products[existingProductIndex].quantity + requestedQty;
        if (nextQty > availableStock) {
          return res.status(400).json({
            success: false,
            message: `Only ${availableStock} available in stock`,
          });
        }
        cart.products[existingProductIndex].quantity = nextQty;
      } else {
        cart.products.push({ productId, quantity: requestedQty, source });
      }
    }

    await cart.save();
    const populatedCart = await Cart.findOne({ userId }).populate(
      "products.productId",
    );

    return res.status(200).json({
      success: true,
      message: "Product added to cart successfully",
      data: await formatCartProducts(populatedCart.products),
    });
  } catch (error) {
    console.error("Error adding to cart:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const getUserCart = async (req, res) => {
  try {
    if (!req.userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized - user not logged in",
      });
    }

    const cart = await Cart.findOne({ userId: req.userId }).populate(
      "products.productId",
    );

    if (!cart || !cart.products || cart.products.length === 0) {
      return res.status(200).json({
        success: true,
        message: "Cart is empty",
        data: [],
      });
    }

    const formattedProducts = await formatCartProducts(cart.products);

    if (formattedProducts.length === 0) {
      return res.status(200).json({
        success: true,
        message: "No valid products found in cart",
        data: [],
      });
    }

    return res.status(200).json({
      success: true,
      message: "Cart items fetched successfully",
      userId: cart.userId,
      data: formattedProducts,
    });
  } catch (error) {
    console.error("Error fetching cart:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const updateCartItemQuantity = async (req, res) => {
  try {
    const { productId } = req.params;
    const { quantity } = req.body;
    const userId = req.userId;
    const nextQty = Number(quantity);

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized - You are not logged in",
      });
    }

    if (!Number.isFinite(nextQty)) {
      return res.status(400).json({
        success: false,
        message: "Valid quantity is required",
      });
    }

    const cart = await Cart.findOne({ userId });
    if (!cart) {
      return res.status(404).json({
        success: false,
        message: "Cart not found",
      });
    }

    if (nextQty <= 0) {
      cart.products = cart.products.filter(
        (item) => item.productId.toString() !== productId,
      );
    } else {
      const product = await Product.findById(productId);
      if (!product) {
        return res.status(404).json({
          success: false,
          message: "Product not found",
        });
      }
      const availableStock = getProductStockValue(product);
      if (nextQty > availableStock) {
        return res.status(400).json({
          success: false,
          message: `Only ${availableStock} available in stock`,
        });
      }

      const itemIndex = cart.products.findIndex(
        (item) => item.productId.toString() === productId,
      );
      if (itemIndex === -1) {
        cart.products.push({ productId, quantity: nextQty, source: "manual" });
      } else {
        cart.products[itemIndex].quantity = nextQty;
      }
    }

    await cart.save();
    const populatedCart = await Cart.findOne({ userId }).populate(
      "products.productId",
    );

    return res.status(200).json({
      success: true,
      message: "Cart updated successfully",
      data: await formatCartProducts(populatedCart?.products || []),
    });
  } catch (error) {
    console.error("Error updating cart quantity:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};

export const removeItemFromCart = async (req, res) => {
  try {
    const { productId } = req.params;
    const userId = req.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Unauthorized - You are not logged in",
      });
    }

    const updatedCart = await Cart.findOneAndUpdate(
      { userId },
      {
        $pull: {
          products: { productId },
        },
      },
      { new: true },
    ).populate("products.productId");

    if (!updatedCart) {
      return res.status(404).json({
        success: false,
        message: "Cart not found or product not found in cart",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Product removed from cart successfully",
      data: await formatCartProducts(updatedCart.products),
    });
  } catch (error) {
    console.error("Error removing item from cart:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
};
