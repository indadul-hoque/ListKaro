import { useState, useMemo, useEffect } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import { orderService } from "../../services";
import { useCartStore } from "../../store/authStore";
import { getApiErrorMessage } from "../../api/errorHandler";
import { currentConfig } from "../../config/env";
import {
  CreditCard,
  Truck,
  ShieldCheck,
  MapPin,
  CheckCircle2,
  Loader2,
  AlertCircle,
  Lock,
  ArrowLeft,
  Wallet,
  Smartphone,
  Clock,
} from "lucide-react";
import CheckoutItemCard from "./components/CheckoutItemCard";

const CHECKOUT_STORAGE_KEY = "listkaro_checkout";

const readStoredCheckout = () => {
  try {
    const raw = sessionStorage.getItem(CHECKOUT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export default function Payment() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { fetchCartItems } = useCartStore();

  const stored = useMemo(() => readStoredCheckout(), []);
  const checkoutData = state?.cartItems?.length ? state : stored;

  const formData = checkoutData?.formData || null;
  const cartItems = useMemo(
    () => checkoutData?.cartItems || [],
    [checkoutData],
  );
  const totalAmount = useMemo(
    () =>
      checkoutData?.totalAmount ??
      cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [checkoutData, cartItems],
  );

  const [paymentMode, setPaymentMode] = useState("online");
  const [submitting, setSubmitting] = useState(false);
  const [confirmingOrder, setConfirmingOrder] = useState(false);
  const [pendingPaymentProof, setPendingPaymentProof] = useState(null);
  const [paymentError, setPaymentError] = useState(null);

  useEffect(() => {
    if (!formData || cartItems.length === 0) {
      toast.error("Please select a delivery address and items first.");
      navigate("/order-summary", { replace: true });
    }
  }, [formData, cartItems.length, navigate]);

  if (!formData || cartItems.length === 0) {
    return null;
  }

  const normalizedCustomer = {
    name: String(formData.fullName || "").trim(),
    address: String(formData.deliveryAddress || "").trim(),
    zip: String(formData.pin || "").trim(),
    email: String(formData.email || "").trim(),
    phone: String(formData.phoneNumber || "").trim(),
  };

  const buildOrderPayload = (mode, extraPaymentData = {}) => ({
    customerDetails: normalizedCustomer,
    cartItems: cartItems.map((item) => ({
      _id: String(item._id || item.productId?._id || item.productId || ""),
      quantity: Number(item.quantity) || 1,
      source: item.source || "manual",
    })),
    totalAmount,
    paymentMode: mode,
    ...extraPaymentData,
  });

  const finalizeSuccess = async (message) => {
    try {
      sessionStorage.removeItem(CHECKOUT_STORAGE_KEY);
      localStorage.removeItem("emailSent");
    } catch {
      // Ignore storage errors
    }
    await fetchCartItems();
    toast.success(message);
    navigate("/orderplaced", {
      replace: true,
      state: {
        customerDetails: normalizedCustomer,
        cartItems,
        totalAmount,
      },
    });
  };

  const confirmOnlineOrderWithRetry = async (paymentProof, maxAttempts = 3) => {
    setConfirmingOrder(true);
    setPaymentError(null);
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const res = await orderService.placeOrder(
          buildOrderPayload("online", paymentProof),
        );
        if (res.status === 201 || res.status === 200) {
          setPendingPaymentProof(null);
          setConfirmingOrder(false);
          await finalizeSuccess("Payment successful! Order placed.");
          return true;
        }
        lastError = new Error(res.data?.message || "Order save failed");
      } catch (err) {
        lastError = err;
        const status = err?.response?.status;
        const isRetryable =
          !status || status >= 500 || status === 408 || status === 429;
        if (!isRetryable || attempt === maxAttempts) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
      }
    }

    setPendingPaymentProof(paymentProof);
    setConfirmingOrder(false);
    console.error("Order save error after payment:", lastError);
    toast.error(
      getApiErrorMessage(
        lastError,
        "Payment succeeded, but order confirmation timed out. Click Retry Confirming Order.",
      ),
    );
    return false;
  };

  const handleCODOrder = async () => {
    setSubmitting(true);
    setPaymentError(null);
    try {
      const response = await orderService.placeOrder(
        buildOrderPayload("cashOnDelivery"),
      );
      if (response.status === 201 || response.status === 200) {
        await finalizeSuccess("Order placed! Pay on delivery.");
      } else {
        toast.error("Failed to place order: " + response.data?.message);
      }
    } catch (err) {
      console.error("COD order error:", err);
      toast.error(
        getApiErrorMessage(err, "Failed to place COD order. Please try again."),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleOnlinePayment = async () => {
    if (pendingPaymentProof) {
      await confirmOnlineOrderWithRetry(pendingPaymentProof);
      return;
    }

    setSubmitting(true);
    setPaymentError(null);

    try {
      const payload = buildOrderPayload("online");
      const razorpayOrder = await orderService.createRazorpayOrder({
        customerDetails: payload.customerDetails,
        cartItems: payload.cartItems,
        totalAmount: payload.totalAmount,
      });

      const options = {
        key: currentConfig.RAZORPAY_KEY_ID,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        name: "ListKaro",
        order_id: razorpayOrder.id,
        description: "Order Payment",
        handler: async function (rzpResponse) {
          setSubmitting(false);
          const proof = {
            razorpayOrderId: razorpayOrder.id,
            razorpayPaymentId: rzpResponse.razorpay_payment_id,
            razorpaySignature: rzpResponse.razorpay_signature,
          };
          await confirmOnlineOrderWithRetry(proof);
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
          },
        },
        prefill: {
          name: normalizedCustomer.name,
          email: normalizedCustomer.email,
          contact: normalizedCustomer.phone,
        },
        notes: { address: normalizedCustomer.address },
        theme: { color: "#00b074" },
      };

      const rzp = new window.Razorpay(options);
      rzp.on("payment.failed", async (resp) => {
        setSubmitting(false);
        const reason =
          resp?.error?.description ||
          resp?.error?.reason ||
          "Payment was declined or failed.";
        setPaymentError(reason);
        toast.error(reason);

        try {
          await orderService.markPaymentFailed({
            razorpayOrderId: razorpayOrder.id,
            razorpayPaymentId: resp?.error?.metadata?.payment_id,
            reason,
          });
        } catch (markErr) {
          console.error("Failed to record payment failure:", markErr);
        }
      });
      rzp.open();
    } catch (error) {
      setSubmitting(false);
      console.error("Payment init error:", error);
      const msg = getApiErrorMessage(
        error,
        "Failed to initiate payment. Please try again.",
      );
      setPaymentError(msg);
      toast.error(msg);
    }
  };

  const handleConfirmAction = () => {
    if (paymentMode === "cashOnDelivery") {
      handleCODOrder();
    } else {
      handleOnlinePayment();
    }
  };

  const totalItemCount = cartItems.reduce(
    (sum, item) => sum + (Number(item.quantity) || 1),
    0,
  );

  return (
    <div className="min-h-screen bg-[#070d19] text-white py-8 px-4">
      <div className="max-w-[1440px] mx-auto">
        {/* Header & Checkout Stepper */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-gray-800 pb-5">
          <div className="flex items-center gap-3">
            <Link
              to="/order-summary"
              state={{
                ...checkoutData,
              }}
              aria-label="Back to Order Summary"
              className="p-2 rounded-xl bg-[#0b1426] border border-gray-800 text-gray-300 hover:text-white hover:border-gray-700 transition"
            >
              <ArrowLeft size={18} />
            </Link>
            <CreditCard className="text-cyan-400" size={26} />
            <h1 className="text-2xl font-black tracking-tight m-0">
              Payment Options
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 text-xs font-bold">
            <Link
              to="/shopping-cart"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 no-underline"
            >
              <CheckCircle2 size={14} />
              Cart
            </Link>
            <span className="text-gray-600">→</span>
            <Link
              to="/order-summary"
              state={checkoutData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 no-underline"
            >
              <CheckCircle2 size={14} />
              Order Summary
            </Link>
            <span className="text-gray-600">→</span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              <span className="w-4 h-4 rounded-full bg-cyan-400 text-black text-[10px] font-black flex items-center justify-center">
                3
              </span>
              Payment
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* LEFT: Address Strip + Flipkart-Style Payment Options */}
          <div className="lg:col-span-8 space-y-6">
            {/* Delivery Address Summary */}
            <div className="bg-[#0b1426] border border-gray-800/80 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="p-2.5 rounded-xl bg-emerald-500/10 text-emerald-400 shrink-0 mt-0.5">
                  <MapPin size={18} />
                </div>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="text-[11px] font-extrabold uppercase tracking-wider text-gray-400">
                      Delivering To
                    </span>
                    <span className="text-xs font-bold text-white">
                      {normalizedCustomer.name}
                    </span>
                    <span className="text-xs text-gray-400">
                      • {normalizedCustomer.phone}
                    </span>
                  </div>
                  <p className="text-xs text-gray-300 m-0">
                    {normalizedCustomer.address} — PIN:{" "}
                    <strong className="text-white">
                      {normalizedCustomer.zip}
                    </strong>
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() =>
                  navigate("/order-summary", { state: checkoutData })
                }
                className="px-4 py-2 rounded-xl text-xs font-bold border border-gray-700 text-cyan-400 hover:bg-gray-800 transition cursor-pointer shrink-0 self-start sm:self-center"
              >
                Change
              </button>
            </div>

            {/* Payment Failed Banner */}
            {paymentError && (
              <div className="bg-rose-950/30 border border-rose-500/40 rounded-2xl p-4 flex items-start gap-3 text-rose-300">
                <AlertCircle size={20} className="text-rose-400 shrink-0 mt-0.5" />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-sm text-rose-200 m-0">
                    Payment Not Completed
                  </p>
                  <p className="m-0">{paymentError}</p>
                  <p className="m-0 text-rose-300/80">
                    No amount was charged for this failed attempt. You can retry
                    online payment or switch to Cash on Delivery below.
                  </p>
                </div>
              </div>
            )}

            {/* Payment Confirmation Retry Banner */}
            {pendingPaymentProof && (
              <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 flex items-start gap-3 text-amber-200">
                <AlertCircle
                  size={20}
                  className="text-amber-400 shrink-0 mt-0.5"
                />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-sm m-0">
                    Payment received (Ref: {pendingPaymentProof.razorpayPaymentId})
                  </p>
                  <p className="m-0 text-amber-200/80">
                    Your payment succeeded. Click{" "}
                    <strong>Retry Confirming Order</strong> below to finish
                    saving your order without paying again.
                  </p>
                </div>
              </div>
            )}

            {/* Payment Method Cards */}
            <div className="bg-[#0b1426] border border-gray-800/80 rounded-3xl overflow-hidden shadow-sm">
              <div className="px-6 py-4 border-b border-gray-800/80 flex items-center justify-between">
                <h2 className="text-sm font-extrabold uppercase tracking-wider text-gray-300 m-0">
                  Choose Payment Method
                </h2>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-400">
                  <Lock size={12} />
                  256-bit Encrypted
                </span>
              </div>

              <div className="divide-y divide-gray-800/80">
                {/* Option 1: Online Payment */}
                <div
                  onClick={() => !pendingPaymentProof && setPaymentMode("online")}
                  className={`p-6 transition-colors cursor-pointer ${
                    paymentMode === "online"
                      ? "bg-cyan-950/15"
                      : "hover:bg-slate-900/40"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={paymentMode === "online"}
                      onChange={() => setPaymentMode("online")}
                      disabled={Boolean(pendingPaymentProof)}
                      className="mt-1 accent-cyan-400 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-base text-white flex items-center gap-2">
                          <CreditCard size={18} className="text-cyan-400" />
                          UPI / Credit &amp; Debit Cards / Netbanking
                        </span>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                          Instant Confirmation
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mb-3">
                        Pay securely via Razorpay using Google Pay, PhonePe,
                        Paytm, any UPI ID, Card, Netbanking, or Wallet.
                      </p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-300">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#070d19] border border-gray-800">
                          <Smartphone size={12} className="text-cyan-400" />
                          UPI
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#070d19] border border-gray-800">
                          <CreditCard size={12} className="text-blue-400" />
                          Cards
                        </span>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#070d19] border border-gray-800">
                          <Wallet size={12} className="text-purple-400" />
                          Wallets &amp; Netbanking
                        </span>
                      </div>

                      {paymentMode === "online" && (
                        <div className="mt-5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleConfirmAction();
                            }}
                            disabled={submitting || confirmingOrder}
                            className="w-full sm:w-auto min-w-[240px] inline-flex items-center justify-center gap-2 bg-cyan-400 hover:bg-cyan-500 text-black font-extrabold text-sm py-3 px-6 rounded-xl shadow-md transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                          >
                            {submitting || confirmingOrder ? (
                              <>
                                <Loader2 size={16} className="animate-spin" />
                                {confirmingOrder
                                  ? "Confirming Order..."
                                  : "Opening Razorpay..."}
                              </>
                            ) : pendingPaymentProof ? (
                              "Retry Confirming Order"
                            ) : (
                              `Pay ₹${totalAmount.toFixed(2)}`
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Option 2: Cash on Delivery */}
                <div
                  onClick={() =>
                    !pendingPaymentProof && setPaymentMode("cashOnDelivery")
                  }
                  className={`p-6 transition-colors ${
                    pendingPaymentProof
                      ? "opacity-50 cursor-not-allowed"
                      : "cursor-pointer"
                  } ${
                    paymentMode === "cashOnDelivery"
                      ? "bg-emerald-950/15"
                      : "hover:bg-slate-900/40"
                  }`}
                >
                  <div className="flex items-start gap-4">
                    <input
                      type="radio"
                      name="paymentMode"
                      checked={paymentMode === "cashOnDelivery"}
                      onChange={() => setPaymentMode("cashOnDelivery")}
                      disabled={Boolean(pendingPaymentProof)}
                      className="mt-1 accent-emerald-400 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                        <span className="font-bold text-base text-white flex items-center gap-2">
                          <Truck size={18} className="text-emerald-400" />
                          Cash on Delivery (COD)
                        </span>
                        <span className="text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-gray-800 text-gray-300">
                          Pay at Doorstep
                        </span>
                      </div>
                      <p className="text-xs text-gray-400 mb-0">
                        Pay via cash or UPI scan when your order arrives at your
                        doorstep.
                      </p>

                      {paymentMode === "cashOnDelivery" && (
                        <div className="mt-5">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleConfirmAction();
                            }}
                            disabled={submitting || confirmingOrder}
                            className="w-full sm:w-auto min-w-[240px] inline-flex items-center justify-center gap-2 bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold text-sm py-3 px-6 rounded-xl shadow-md transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                          >
                            {submitting ? (
                              <>
                                <Loader2 size={16} className="animate-spin" />
                                Placing Order...
                              </>
                            ) : (
                              `Place Order (COD) • ₹${totalAmount.toFixed(2)}`
                            )}
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: Sticky Price Details */}
          <aside className="lg:col-span-4 bg-[#0b1426] border border-gray-800/80 rounded-3xl p-6 lg:sticky lg:top-24 space-y-5 shadow-sm">
            <div className="flex items-center justify-between border-b border-gray-800 pb-3">
              <h2 className="text-sm font-extrabold uppercase tracking-wider text-gray-400 m-0">
                Price Details
              </h2>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400">
                {cartItems.length} {cartItems.length === 1 ? "Product" : "Products"}
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto pr-1 space-y-3 border-b border-gray-800/80 pb-4">
              {cartItems.map((item, idx) => (
                <CheckoutItemCard key={item._id || idx} item={item} />
              ))}
            </div>

            <div className="space-y-2.5 text-sm border-b border-gray-800 pb-4">
              <div className="flex justify-between text-gray-400">
                <span>
                  Price ({totalItemCount}{" "}
                  {totalItemCount === 1 ? "item" : "items"})
                </span>
                <span className="font-semibold text-white">
                  ₹{totalAmount.toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span className="inline-flex items-center gap-1.5">
                  Delivery Charges
                  <span className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400 font-semibold">
                    <Clock size={10} /> 45 min
                  </span>
                </span>
                <span className="font-bold text-emerald-400">FREE</span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span>Handling &amp; Packaging</span>
                <span className="font-bold text-emerald-400">FREE</span>
              </div>
              <div className="flex justify-between text-gray-400">
                <span>Payment Mode</span>
                <span className="font-semibold text-cyan-400">
                  {paymentMode === "online"
                    ? "Online (Razorpay)"
                    : "Cash on Delivery"}
                </span>
              </div>
            </div>

            <div className="flex justify-between items-center">
              <span className="font-black text-sm uppercase tracking-wider text-gray-200">
                Total Payable
              </span>
              <span className="text-2xl font-black text-white">
                ₹{totalAmount.toFixed(2)}
              </span>
            </div>

            <div className="pt-2 flex items-center gap-2.5 text-[11px] text-gray-400 bg-[#070d19] border border-gray-800/80 rounded-xl p-3">
              <ShieldCheck size={18} className="text-emerald-400 shrink-0" />
              <span>
                Safe and Secure Payments. Easy returns &amp; 100% authentic
                products.
              </span>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
