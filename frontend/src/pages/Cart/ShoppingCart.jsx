import React, { useEffect } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import {
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  CreditCard,
  Loader2,
  UserCheck,
  Package,
  Calculator,
} from "lucide-react";
import toast from "react-hot-toast";

import { useCartStore, useAuthStore } from "../../store/authStore";
import { getApiErrorMessage } from "../../api/errorHandler";

// Format currency consistently
const formatCurrency = (amount) => {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount || 0);
};

// Format quantity without unnecessary decimal zeros
const formatQuantity = (quantity) => {
  return Number(quantity.toFixed(3)).toString();
};

// Get category name from populated or unpopulated category data
const getCategoryName = (category) => {
  if (!category) return "General";

  if (typeof category === "object") {
    return category.name || "General";
  }

  return category;
};

const ShoppingCart = () => {
  const {
    cartItems,
    fetchCartItems,
    updateQuantity,
    removeItem,
    loading,
    error,
  } = useCartStore();

  const { isAuthenticated } = useAuthStore();

  const navigate = useNavigate();
  const location = useLocation();

  // Fetch cart only when the user is authenticated
  useEffect(() => {
    if (isAuthenticated) {
      fetchCartItems();
    }
  }, [isAuthenticated, fetchCartItems]);

  // Increase purchased selling units
  const handleIncreaseQuantity = async (productId, currentQuantity) => {
    try {
      await updateQuantity(productId, currentQuantity + 1);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not increase quantity"));
    }
  };

  // Decrease purchased selling units
  const handleDecreaseQuantity = async (productId, currentQuantity) => {
    if (currentQuantity <= 1) return;

    try {
      await updateQuantity(productId, currentQuantity - 1);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not decrease quantity"));
    }
  };

  // Remove product from cart
  const handleRemoveItem = async (productId) => {
    try {
      await removeItem(productId);
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Could not remove product"));
    }
  };

  // Navigate to checkout
  const handleCheckout = () => {
    if (!isAuthenticated) {
      navigate("/login", {
        state: { from: location },
      });
      return;
    }

    if (cartItems.length === 0) {
      toast.error("Your cart is empty");
      navigate("/products");
      return;
    }

    navigate("/order-summary", {
      state: {
        cartItems,
        totalAmount: totalAmount,
      },
    });
  };

  // Calculate each cart item's price and purchased quantity
  const calculatedItems = cartItems.map((item) => {
    const quantity = Number(item.quantity) || 0;
    const price = Number(item.price) || 0;

    const unitObj = item.sellingUnit || item.unitQuantity;
    const sellingUnitValue = Number(unitObj?.value) || 1;

    const sellingUnitName = unitObj?.unit || "pcs";

    // Actual quantity purchased
    const purchasedQuantity = quantity * sellingUnitValue;

    // Price for all purchased selling units
    const itemTotal = price * quantity;

    return {
      ...item,
      quantity,
      price,
      sellingUnitValue,
      sellingUnitName,
      purchasedQuantity,
      itemTotal,
    };
  });

  // Calculate subtotal
  const subtotal = calculatedItems.reduce(
    (total, item) => total + item.itemTotal,
    0,
  );

  const savings = 0;
  const shippingCharges = 0;
  const tax = 0;

  const totalAmount = subtotal - savings + shippingCharges + tax;

  const totalProducts = calculatedItems.length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 dark:bg-[#070d19] text-gray-900 dark:text-white transition-colors duration-200 min-h-screen">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-gray-100 dark:border-gray-800 pb-5">
        <div className="flex items-center gap-3">
          <ShoppingBag className="text-cyan-500 dark:text-cyan-400" size={28} />

          <h2 className="text-2xl font-black tracking-tight m-0">Your Cart</h2>

          <span className="ml-2 bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400 text-xs font-bold px-2.5 py-1 rounded-full">
            {isAuthenticated ? totalProducts : 0}{" "}
            {totalProducts === 1 ? "Item" : "Items"}
          </span>
        </div>

        <Link
          to="/products"
          className="inline-flex items-center justify-center bg-cyan-500 hover:bg-cyan-600 text-white font-bold text-xs px-5 py-2.5 rounded-xl transition-all duration-300 no-underline"
        >
          ← Back to Products
        </Link>
      </div>

      {/* Not authenticated */}
      {!isAuthenticated ? (
        <div className="text-center py-24 border border-dashed border-gray-200 dark:border-gray-800 rounded-3xl max-w-xl mx-auto flex flex-col items-center justify-center p-6">
          <div className="p-4 bg-cyan-500/10 text-cyan-500 rounded-full mb-4">
            <UserCheck size={40} />
          </div>

          <h3 className="text-lg font-bold mb-1.5">
            Please sign in to view your cart
          </h3>

          <p className="text-gray-500 dark:text-gray-400 text-xs mb-6 max-w-xs">
            Sign in to access your shopping cart.
          </p>

          <Link
            to="/login"
            state={{ from: location }}
            className="inline-flex items-center gap-2 bg-cyan-500 hover:bg-cyan-600 text-white text-xs font-bold px-6 py-3 rounded-xl"
          >
            Sign In to Account
          </Link>
        </div>
      ) : loading ? (
        /* Loading state */
        <div className="flex flex-col items-center justify-center py-32 gap-3">
          <Loader2 className="w-8 h-8 text-cyan-500 animate-spin" />

          <p className="text-gray-400 text-sm font-medium">
            Loading items inside cart...
          </p>
        </div>
      ) : error ? (
        /* Error state */
        <div className="text-center py-20 border border-dashed border-red-200 dark:border-red-900/30 rounded-2xl">
          <p className="text-red-500 font-semibold text-sm">{error}</p>
        </div>
      ) : calculatedItems.length === 0 ? (
        /* Empty cart */
        <div className="text-center py-24 border border-dashed border-gray-200 dark:border-gray-800 rounded-3xl max-w-xl mx-auto flex flex-col items-center justify-center p-6">
          <div className="p-4 dark:bg-[#0b1426] rounded-full text-gray-400 mb-4">
            <ShoppingBag size={40} />
          </div>

          <h3 className="text-lg font-bold mb-1">Your cart is empty</h3>

          <p className="text-gray-500 dark:text-gray-400 text-xs mb-6">
            Looks like you haven't added anything yet.
          </p>

          <Link
            to="/products"
            className="inline-flex items-center gap-2 bg-cyan-500 hover:bg-cyan-600 text-white text-xs font-bold px-6 py-3 rounded-xl"
          >
            Discover Products
          </Link>
        </div>
      ) : (
        /* Active cart */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Cart products */}
          <div className="lg:col-span-2 flex flex-col gap-4">
            {calculatedItems.map((item) => (
              <div
                key={item._id}
                className="dark:bg-[#0b1426] border border-gray-200/60 dark:border-gray-800/60 rounded-2xl p-4 flex flex-col sm:flex-row items-start justify-between gap-4 shadow-sm hover:shadow-md transition-shadow"
              >
                {/* Product information */}
                <div className="flex items-start gap-4 flex-1 w-full">
                  <div className="w-20 h-20 bg-white rounded-xl p-2 flex items-center justify-center shrink-0 overflow-hidden border border-gray-100">
                    <img
                      src={item.image?.[0]?.url || ""}
                      alt={item.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-sm text-gray-900 dark:text-white capitalize mb-1">
                      {item.name}
                    </h3>

                    <p className="text-xs text-gray-400 mb-2">
                      Category: {getCategoryName(item.category)}
                    </p>

                    {/* Price per selling unit */}
                    <div className="mb-3">
                      <p className="text-sm font-extrabold text-cyan-600 dark:text-cyan-400">
                        {formatCurrency(item.price)} /{" "}
                        {formatQuantity(item.sellingUnitValue)}{" "}
                        {item.sellingUnitName}
                      </p>

                      <p className="text-xs text-gray-500 mt-1">
                        Price per selling unit
                      </p>
                    </div>
                  </div>
                </div>

                {/* Quantity and remove controls */}
                <div className="flex items-center justify-between sm:justify-end gap-4 w-full sm:w-auto border-t sm:border-0 pt-3 sm:pt-0 border-gray-200 dark:border-gray-800">
                  <div className="flex items-center dark:bg-gray-900/50 border border-gray-200 dark:border-gray-800 rounded-xl p-1">
                    <button
                      type="button"
                      className="w-8 h-8 flex items-center justify-center text-gray-500 hover:text-gray-900 dark:hover:text-white disabled:opacity-30"
                      onClick={() =>
                        handleDecreaseQuantity(item._id, item.quantity)
                      }
                      disabled={item.quantity <= 1}
                      aria-label={`Decrease ${item.name} quantity`}
                    >
                      <Minus size={14} />
                    </button>

                    <span className="w-10 text-center font-bold text-xs">
                      {item.quantity}
                    </span>

                    <button
                      type="button"
                      className="w-8 h-8 flex items-center justify-center text-gray-500 hover:text-gray-900 dark:hover:text-white"
                      onClick={() =>
                        handleIncreaseQuantity(item._id, item.quantity)
                      }
                      aria-label={`Increase ${item.name} quantity`}
                    >
                      <Plus size={14} />
                    </button>
                  </div>

                  <button
                    type="button"
                    className="p-2.5 rounded-xl bg-gray-100 hover:bg-red-100 dark:bg-gray-900/40 dark:hover:bg-red-950/30 text-gray-500 hover:text-red-500 transition-colors"
                    onClick={() => handleRemoveItem(item._id)}
                    title="Remove Item"
                    aria-label={`Remove ${item.name}`}
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Price summary */}
          <div className="dark:bg-[#0b1426] border border-gray-200/60 dark:border-gray-800/60 rounded-3xl p-6 shadow-sm lg:sticky lg:top-6">
            <h3 className="text-base font-extrabold mb-5 uppercase tracking-wider text-xs text-gray-400">
              Order Price Summary
            </h3>

            {/* Individual product calculations */}
            <div className="flex flex-col gap-3 pb-4 border-b border-gray-200 dark:border-gray-800">
              {calculatedItems.map((item) => (
                <div key={item._id} className="flex flex-col gap-1">
                  <div className="flex justify-between gap-3 text-sm">
                    <span className="font-semibold truncate">{item.name}</span>

                    <span className="font-bold whitespace-nowrap">
                      {formatCurrency(item.itemTotal)}
                    </span>
                  </div>

                  <p className="text-xs text-gray-500">
                    {formatCurrency(item.price)} × {item.quantity} selling
                    unit(s)
                  </p>

                  <p className="text-xs text-gray-500">
                    Purchased: {formatQuantity(item.purchasedQuantity)}{" "}
                    {item.sellingUnitName}
                  </p>
                </div>
              ))}
            </div>

            {/* Subtotal and additional charges */}
            <div className="flex flex-col gap-3 py-4 border-b border-gray-200 dark:border-gray-800">
              <div className="flex justify-between items-center text-sm">
                <p className="text-gray-500 dark:text-gray-400">Subtotal</p>

                <p className="font-bold">{formatCurrency(subtotal)}</p>
              </div>

              <div className="flex justify-between items-center text-sm">
                <p className="text-gray-500 dark:text-gray-400">Savings</p>

                <p className="font-bold text-emerald-500">
                  -{formatCurrency(savings)}
                </p>
              </div>

              <div className="flex justify-between items-center text-sm">
                <p className="text-gray-500 dark:text-gray-400">
                  Shipping Charges
                </p>

                <p className="font-bold">
                  {shippingCharges === 0
                    ? "Free"
                    : formatCurrency(shippingCharges)}
                </p>
              </div>

              <div className="flex justify-between items-center text-sm">
                <p className="text-gray-500 dark:text-gray-400">Tax</p>

                <p className="font-bold">{formatCurrency(tax)}</p>
              </div>
            </div>

            {/* Final amount */}
            <div className="flex justify-between items-center pt-4 mb-6">
              <p className="font-black text-sm uppercase tracking-wider text-gray-700 dark:text-gray-300">
                Total Amount
              </p>

              <p className="text-xl font-black text-gray-900 dark:text-white">
                {formatCurrency(totalAmount)}
              </p>
            </div>

            {/* Checkout button */}
            <button
              type="button"
              className="w-full flex items-center justify-center gap-2 bg-cyan-500 hover:bg-cyan-600 dark:bg-cyan-400 dark:hover:bg-cyan-500 text-white dark:text-black py-3 px-4 rounded-xl font-bold text-sm shadow-md transition-all active:scale-[0.99]"
              onClick={handleCheckout}
            >
              <CreditCard size={16} />
              Proceed to Checkout
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default ShoppingCart;
