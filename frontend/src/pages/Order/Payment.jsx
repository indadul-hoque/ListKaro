import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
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
  RefreshCw,
} from "lucide-react";
import { orderService } from "../../services";
import { useCartStore } from "../../store/authStore";
import { getApiErrorMessage } from "../../api/errorHandler";
import { currentConfig } from "../../config/env";
import CheckoutItemCard from "./components/CheckoutItemCard";

const CHECKOUT_STORAGE_KEY = "listkaro_checkout";
const PENDING_PAYMENT_KEY = "listkaro_pending_payment";
const LAST_ORDER_STORAGE_KEY = "listkaro_last_order";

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
const UNIT_ALIASES = {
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

const getItemQtyValue = (item) => {
  const rawQty = item?.quantity;
  return rawQty && typeof rawQty === "object"
    ? Number(rawQty.value) || 1
    : Number(rawQty) || 1;
};

const getItemQtyUnit = (item) => {
  const rawQty = item?.quantity;
  const rawUnit = String(
    (rawQty && typeof rawQty === "object" && rawQty.unit) ||
      item?.sellingUnit?.unit ||
      item?.unitQuantity?.unit ||
      item?.unit ||
      "pcs",
  )
    .trim()
    .toLowerCase();
  const normalized = UNIT_ALIASES[rawUnit] || rawUnit;
  return ALLOWED_QUANTITY_UNITS.has(normalized) ? normalized : "pcs";
};

const readSessionJson = (key) => {
  try {
    const raw = sessionStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeSessionJson = (key, value) => {
  try {
    if (value === null) {
      sessionStorage.removeItem(key);
    } else {
      sessionStorage.setItem(key, JSON.stringify(value));
    }
  } catch {
    // Ignore storage quota errors
  }
};

export default function Payment() {
  const { state } = useLocation();
  const navigate = useNavigate();
  const { fetchCartItems } = useCartStore();

  // --------------------------------------------------------------------------
  // 1. CHECKOUT DATA & UI STATE
  // --------------------------------------------------------------------------
  const storedCheckout = useMemo(
    () => readSessionJson(CHECKOUT_STORAGE_KEY),
    [],
  );
  const checkoutData = state?.cartItems?.length ? state : storedCheckout;

  const formData = checkoutData?.formData || null;
  const cartItems = useMemo(
    () => checkoutData?.cartItems || [],
    [checkoutData],
  );
  const totalAmount = useMemo(
    () =>
      checkoutData?.totalAmount ??
      cartItems.reduce(
        (sum, item) => sum + Number(item.price || 0) * getItemQtyValue(item),
        0,
      ),
    [checkoutData, cartItems],
  );

  const initialPending = useMemo(
    () => readSessionJson(PENDING_PAYMENT_KEY),
    [],
  );

  const [paymentMode, setPaymentMode] = useState("online");
  const [submitting, setSubmitting] = useState(false); // Opening Razorpay or placing COD
  const [confirmingOrder, setConfirmingOrder] = useState(false); // Calling POST /api/order after Razorpay pays
  const [reconciling, setReconciling] = useState(false); // Checking payment status after refresh/error
  const [pendingPayment, setPendingPayment] = useState(initialPending);
  const [paymentNotice, setPaymentNotice] = useState(null);
  const [manualReviewMessage, setManualReviewMessage] = useState(null);

  // Prevents double-clicks from triggering duplicate payment/order requests
  const actionLockRef = useRef(false);

  const normalizedCustomer = useMemo(
    () =>
      formData
        ? {
            name: String(formData.fullName || "").trim(),
            address: String(formData.deliveryAddress || "").trim(),
            zip: String(formData.pin || "").trim(),
            email: String(formData.email || "").trim(),
            phone: String(formData.phoneNumber || "").trim(),
          }
        : null,
    [formData],
  );

  // --------------------------------------------------------------------------
  // 2. SHARED PAYLOAD & NAVIGATION HELPERS
  // --------------------------------------------------------------------------

  /** Builds a consistent payload for /api/payment/create-order and /api/order. */
  const createOrderPayload = useCallback(
    (mode, extraPaymentData = {}) => ({
      customerDetails: normalizedCustomer,
      cartItems: cartItems.map((item) => ({
        _id: String(
          item._id ||
            item.productId?._id ||
            item.productId ||
            item.product?._id ||
            item.product ||
            "",
        ),
        quantity: {
          value: getItemQtyValue(item),
          unit: getItemQtyUnit(item),
        },
        source: item.source || "manual",
      })),
      totalAmount,
      paymentMode: mode,
      ...extraPaymentData,
    }),
    [normalizedCustomer, cartItems, totalAmount],
  );

  /** Called ONLY after backend confirms the order. Cleans storage and navigates to /orderplaced. */
  const finalizeOrderSuccess = useCallback(
    async (
      message,
      {
        orderId = null,
        mode = "cashOnDelivery",
        razorpayPaymentId = null,
      } = {},
    ) => {
      const placedSnapshot = {
        orderId,
        paymentMode: mode,
        razorpayPaymentId,
        customerDetails: normalizedCustomer,
        cartItems,
        totalAmount,
      };

      writeSessionJson(CHECKOUT_STORAGE_KEY, null);
      writeSessionJson(PENDING_PAYMENT_KEY, null);
      writeSessionJson(LAST_ORDER_STORAGE_KEY, placedSnapshot);

      await fetchCartItems();
      toast.success(message);
      navigate("/orderplaced", {
        replace: true,
        state: placedSnapshot,
      });
    },
    [normalizedCustomer, cartItems, totalAmount, fetchCartItems, navigate],
  );

  // --------------------------------------------------------------------------
  // 3. REFRESH / PENDING PAYMENT RECONCILIATION (GET /api/payment/reconcile/:id)
  // --------------------------------------------------------------------------

  /**
   * Asks the backend for the real status of a pending Razorpay order.
   * Used automatically on page reload and when the user clicks "Check Payment Status".
   */
  const reconcilePendingOrder = useCallback(
    async (razorpayOrderId, { silentIfPending = false } = {}) => {
      if (!razorpayOrderId) return;
      setReconciling(true);

      try {
        const data = await orderService.reconcilePaymentOrder(razorpayOrderId);

        if (data?.status === "confirmed" && data?.order) {
          await finalizeOrderSuccess("Payment confirmed! Order placed.", {
            orderId: data.order._id,
            mode: "online",
            razorpayPaymentId:
              data.order?.paymentDetails?.razorpayPaymentId || null,
          });
          return;
        }

        if (data?.status === "manual_review") {
          setManualReviewMessage(
            data.message ||
              "Your payment was captured, but stock could not be allocated. Our team will contact you for fulfillment or refund.",
          );
          setPaymentNotice(null);
          return;
        }

        if (data?.status === "failed") {
          writeSessionJson(PENDING_PAYMENT_KEY, null);
          setPendingPayment(null);
          setPaymentNotice({
            type: "error",
            title: "Previous Payment Failed",
            message:
              data?.order?.failureReason ||
              "Payment was declined by Razorpay. No payment was captured.",
          });
          return;
        }

        if (!silentIfPending) {
          setPaymentNotice({
            type: "warning",
            title: "Payment Status Pending",
            message: data?.hasPendingAuthorization
              ? "Your payment authorization is still processing with the bank. Please check again in a moment before starting a new payment."
              : "No captured payment was found yet for this attempt. You can retry payment or switch to Cash on Delivery.",
          });
        }
      } catch (error) {
        if (error?.response?.status === 409) {
          setManualReviewMessage(
            getApiErrorMessage(
              error,
              "Payment was captured, but fulfillment requires manual review.",
            ),
          );
          return;
        }
        if (error?.response?.status === 404) {
          writeSessionJson(PENDING_PAYMENT_KEY, null);
          setPendingPayment(null);
          return;
        }
        if (!silentIfPending) {
          toast.error(
            getApiErrorMessage(error, "Unable to verify payment status."),
          );
        }
      } finally {
        setReconciling(false);
      }
    },
    [finalizeOrderSuccess],
  );

  // Redirect back if checkout data is missing; otherwise recover any pending online payment
  useEffect(() => {
    if (!formData || cartItems.length === 0) {
      toast.error("Please select a delivery address and items first.");
      navigate("/order-summary", { replace: true });
      return;
    }

    if (initialPending?.razorpayOrderId) {
      reconcilePendingOrder(initialPending.razorpayOrderId, {
        silentIfPending: true,
      });
    }
  }, [
    formData,
    cartItems.length,
    navigate,
    initialPending?.razorpayOrderId,
    reconcilePendingOrder,
  ]);

  if (!formData || cartItems.length === 0 || !normalizedCustomer) {
    return null;
  }

  // --------------------------------------------------------------------------
  // 4. ONLINE PAYMENT FLOW (Create Razorpay Order -> Pay -> Verify & Confirm)
  // --------------------------------------------------------------------------

  /**
   * Step 2a (After Razorpay payment succeeds):
   * Sends payment proof to POST /api/order for signature + Razorpay capture verification
   * and stock deduction. Retries up to 3 times on transient network/5xx errors.
   */
  const confirmPaidOrder = async (paymentProof, maxAttempts = 3) => {
    setConfirmingOrder(true);
    setPaymentNotice(null);
    let lastError = null;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const res = await orderService.placeOrder(
          createOrderPayload("online", paymentProof),
        );

        if (res.status === 201 || res.status === 200) {
          setConfirmingOrder(false);
          await finalizeOrderSuccess("Payment successful! Order placed.", {
            orderId: res.data?.order?._id || null,
            mode: "online",
            razorpayPaymentId:
              res.data?.order?.paymentDetails?.razorpayPaymentId ||
              paymentProof.razorpayPaymentId ||
              null,
          });
          return true;
        }

        lastError = new Error(res.data?.message || "Order save failed");
      } catch (err) {
        lastError = err;
        const status = err?.response?.status;

        // 409 means Razorpay captured payment, but stock ran out concurrently
        if (status === 409) {
          const msg = getApiErrorMessage(
            err,
            "Payment was captured, but stock was unavailable. Flagged for manual review or refund.",
          );
          setManualReviewMessage(msg);
          setConfirmingOrder(false);
          toast.error(msg);
          return false;
        }

        const isRetryable =
          !status || status >= 500 || status === 408 || status === 429;
        if (!isRetryable || attempt === maxAttempts) {
          break;
        }
        await new Promise((resolve) => setTimeout(resolve, attempt * 800));
      }
    }

    // Save proof so user can click "Retry Confirming Order" without paying again
    const updatedPending = {
      razorpayOrderId: paymentProof.razorpayOrderId,
      proof: paymentProof,
    };
    writeSessionJson(PENDING_PAYMENT_KEY, updatedPending);
    setPendingPayment(updatedPending);
    setConfirmingOrder(false);

    const message = getApiErrorMessage(
      lastError,
      "Payment succeeded, but order confirmation could not complete yet. Click Retry Confirming Order.",
    );
    setPaymentNotice({
      type: "warning",
      title: "Order Confirmation Pending",
      message,
    });
    toast.error(message);
    return false;
  };

  /**
   * Step 2b (When Razorpay fires "payment.failed"):
   * Calls POST /api/order/payment-failed so the backend verifies actual status
   * with Razorpay before marking the order failed.
   */
  const handleOnlinePaymentFailure = async (razorpayOrderId, resp) => {
    setSubmitting(false);
    actionLockRef.current = false;

    const reason =
      resp?.error?.description ||
      resp?.error?.reason ||
      "Payment attempt did not complete.";

    try {
      const result = await orderService.markPaymentFailed({
        razorpayOrderId,
        razorpayPaymentId: resp?.error?.metadata?.payment_id,
        reason,
      });

      // Backend discovered Razorpay actually captured the payment -> recover order
      if (result?.status === "paid" && result?.order) {
        await finalizeOrderSuccess("Payment captured! Order placed.", {
          orderId: result.order._id,
          mode: "online",
          razorpayPaymentId:
            result.order?.paymentDetails?.razorpayPaymentId || null,
        });
        return;
      }

      if (result?.verifiedFailure) {
        writeSessionJson(PENDING_PAYMENT_KEY, null);
        setPendingPayment(null);
        setPaymentNotice({
          type: "error",
          title: "Payment Failed",
          message: `${result.message || reason} No payment was captured for this attempt.`,
        });
        toast.error(result.message || reason);
        return;
      }

      setPaymentNotice({
        type: "warning",
        title: "Payment Status Pending Verification",
        message:
          result?.message ||
          "We are verifying your payment status with Razorpay. Click Check Payment Status before retrying.",
      });
    } catch (verifyErr) {
      console.error("Failed to verify payment failure:", verifyErr);
      setPaymentNotice({
        type: "warning",
        title: "Unable to Confirm Payment Outcome",
        message:
          "Payment did not complete cleanly and status could not be verified yet. Please click Check Payment Status before retrying.",
      });
    }
  };

  /**
   * Step 1 (Online):
   * Creates a Razorpay order + pending DB order (POST /api/payment/create-order),
   * then opens the Razorpay Checkout popup.
   */
  const startOnlinePayment = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;

    // If payment already succeeded earlier and only order confirmation needs retry
    if (pendingPayment?.proof) {
      try {
        await confirmPaidOrder(pendingPayment.proof);
      } finally {
        actionLockRef.current = false;
      }
      return;
    }

    setSubmitting(true);
    setPaymentNotice(null);
    const payload = createOrderPayload("online");

    try {
      const razorpayOrder = await orderService.createRazorpayOrder({
        customerDetails: payload.customerDetails,
        cartItems: payload.cartItems,
        totalAmount: payload.totalAmount,
      });

      const pendingRecord = {
        razorpayOrderId: razorpayOrder.id,
        orderId: razorpayOrder.orderId || null,
      };
      writeSessionJson(PENDING_PAYMENT_KEY, pendingRecord);
      setPendingPayment(pendingRecord);

      if (!window.Razorpay) {
        throw new Error(
          "Razorpay checkout failed to load. Please refresh and try again.",
        );
      }

      const razorpayKey = razorpayOrder.keyId || currentConfig.RAZORPAY_KEY_ID;
      if (!razorpayKey) {
        throw new Error(
          "Razorpay key is missing in configuration. Please contact support.",
        );
      }

      const options = {
        key: razorpayKey,
        amount: razorpayOrder.amount,
        currency: razorpayOrder.currency,
        name: "ListKaro",
        order_id: razorpayOrder.id,
        description: "Order Payment",
        handler: async (rzpResponse) => {
          setSubmitting(false);
          const proof = {
            razorpayOrderId: razorpayOrder.id,
            razorpayPaymentId: rzpResponse.razorpay_payment_id,
            razorpaySignature: rzpResponse.razorpay_signature,
          };
          writeSessionJson(PENDING_PAYMENT_KEY, {
            ...pendingRecord,
            proof,
          });
          await confirmPaidOrder(proof);
          actionLockRef.current = false;
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false);
            actionLockRef.current = false;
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
      rzp.on("payment.failed", (resp) =>
        handleOnlinePaymentFailure(razorpayOrder.id, resp),
      );
      rzp.open();
    } catch (error) {
      setSubmitting(false);
      actionLockRef.current = false;
      console.error(
        "Payment init error:",
        error?.response?.data || error,
        "Sent cartItems:",
        payload.cartItems,
      );
      const msg = getApiErrorMessage(
        error,
        "Failed to initiate payment. Please try again.",
      );
      setPaymentNotice({
        type: "error",
        title: "Could Not Start Payment",
        message: msg,
      });
      toast.error(msg);
    }
  };

  // --------------------------------------------------------------------------
  // 5. CASH ON DELIVERY FLOW (POST /api/order directly, no Razorpay)
  // --------------------------------------------------------------------------

  /** Places a Cash on Delivery order directly via POST /api/order. */
  const placeCashOnDeliveryOrder = async () => {
    if (actionLockRef.current) return;
    actionLockRef.current = true;
    setSubmitting(true);
    setPaymentNotice(null);
    const payload = createOrderPayload("cashOnDelivery");

    try {
      const response = await orderService.placeOrder(payload);
      if (response.status === 201 || response.status === 200) {
        await finalizeOrderSuccess("Order placed! Pay on delivery.", {
          orderId: response.data?.order?._id || null,
          mode: "cashOnDelivery",
        });
      } else {
        toast.error("Failed to place order: " + response.data?.message);
      }
    } catch (err) {
      console.error(
        "COD order error:",
        err?.response?.data || err,
        "Sent cartItems:",
        payload.cartItems,
      );
      toast.error(
        getApiErrorMessage(err, "Failed to place COD order. Please try again."),
      );
    } finally {
      setSubmitting(false);
      actionLockRef.current = false;
    }
  };

  // --------------------------------------------------------------------------
  // 6. PRIMARY BUTTON DISPATCHER & DERIVED UI VALUES
  // --------------------------------------------------------------------------
  const handleConfirmAction = () => {
    if (paymentMode === "cashOnDelivery") {
      placeCashOnDeliveryOrder();
    } else {
      startOnlinePayment();
    }
  };

  const totalItemCount = cartItems.reduce(
    (sum, item) => sum + getItemQtyValue(item),
    0,
  );

  const isBusy = submitting || confirmingOrder || reconciling;

  // --------------------------------------------------------------------------
  // 7. RENDER UI
  // --------------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#070d19] text-white py-8 px-4">
      <div className="max-w-[1440px] mx-auto">
        {/* Header & Checkout Stepper */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-gray-800 pb-5">
          <div className="flex items-center gap-3">
            <Link
              to="/order-summary"
              state={{ ...checkoutData }}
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
          {/* LEFT: Address Strip + Banners + Payment Method Cards */}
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
                disabled={isBusy}
                className="px-4 py-2 rounded-xl text-xs font-bold border border-gray-700 text-cyan-400 hover:bg-gray-800 transition cursor-pointer shrink-0 self-start sm:self-center disabled:opacity-50"
              >
                Change
              </button>
            </div>

            {/* Manual Review Banner (captured payment + out of stock) */}
            {manualReviewMessage && (
              <div className="bg-amber-950/30 border border-amber-500/40 rounded-2xl p-4 flex items-start gap-3 text-amber-200">
                <AlertCircle
                  size={20}
                  className="text-amber-400 shrink-0 mt-0.5"
                />
                <div className="text-xs space-y-2">
                  <p className="font-bold text-sm m-0">
                    Payment Saved — Fulfillment Under Review
                  </p>
                  <p className="m-0 text-amber-200/90">{manualReviewMessage}</p>
                  <Link
                    to="/orderlisting"
                    className="inline-flex items-center gap-1.5 text-cyan-400 font-bold underline"
                  >
                    View My Orders
                  </Link>
                </div>
              </div>
            )}

            {/* Payment Notice / Error / Pending Verification Banner */}
            {paymentNotice && !manualReviewMessage && (
              <div
                className={`rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border ${
                  paymentNotice.type === "error"
                    ? "bg-rose-950/30 border-rose-500/40 text-rose-200"
                    : "bg-amber-500/10 border-amber-500/40 text-amber-200"
                }`}
              >
                <div className="flex items-start gap-3">
                  <AlertCircle
                    size={20}
                    className={`shrink-0 mt-0.5 ${
                      paymentNotice.type === "error"
                        ? "text-rose-400"
                        : "text-amber-400"
                    }`}
                  />
                  <div className="text-xs space-y-1">
                    <p className="font-bold text-sm m-0">
                      {paymentNotice.title}
                    </p>
                    <p className="m-0 opacity-90">{paymentNotice.message}</p>
                  </div>
                </div>

                {pendingPayment?.razorpayOrderId && (
                  <button
                    type="button"
                    disabled={reconciling}
                    onClick={() =>
                      reconcilePendingOrder(pendingPayment.razorpayOrderId)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold bg-gray-900 border border-gray-700 text-cyan-400 hover:bg-gray-800 transition cursor-pointer shrink-0 disabled:opacity-50"
                  >
                    <RefreshCw
                      size={13}
                      className={reconciling ? "animate-spin" : ""}
                    />
                    Check Payment Status
                  </button>
                )}
              </div>
            )}

            {/* Payment Confirmation Retry Banner */}
            {pendingPayment?.proof && !manualReviewMessage && (
              <div className="bg-amber-500/10 border border-amber-500/40 rounded-2xl p-4 flex items-start gap-3 text-amber-200">
                <AlertCircle
                  size={20}
                  className="text-amber-400 shrink-0 mt-0.5"
                />
                <div className="text-xs space-y-1">
                  <p className="font-bold text-sm m-0">
                    Payment received (Ref:{" "}
                    {pendingPayment.proof.razorpayPaymentId})
                  </p>
                  <p className="m-0 text-amber-200/80">
                    Click <strong>Retry Confirming Order</strong> below to
                    finish saving your order without paying again.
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
                  onClick={() =>
                    !pendingPayment?.proof &&
                    !isBusy &&
                    setPaymentMode("online")
                  }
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
                      disabled={Boolean(pendingPayment?.proof) || isBusy}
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
                        <div className="mt-5 flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleConfirmAction();
                            }}
                            disabled={isBusy || Boolean(manualReviewMessage)}
                            className="w-full sm:w-auto min-w-[240px] inline-flex items-center justify-center gap-2 bg-cyan-400 hover:bg-cyan-500 text-black font-extrabold text-sm py-3 px-6 rounded-xl shadow-md transition-all disabled:opacity-50 disabled:pointer-events-none cursor-pointer"
                          >
                            {isBusy ? (
                              <>
                                <Loader2 size={16} className="animate-spin" />
                                {confirmingOrder
                                  ? "Confirming Order..."
                                  : reconciling
                                    ? "Verifying Payment..."
                                    : "Opening Razorpay..."}
                              </>
                            ) : pendingPayment?.proof ? (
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
                    !pendingPayment?.proof &&
                    !isBusy &&
                    setPaymentMode("cashOnDelivery")
                  }
                  className={`p-6 transition-colors ${
                    pendingPayment?.proof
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
                      disabled={Boolean(pendingPayment?.proof) || isBusy}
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
                            disabled={isBusy || Boolean(manualReviewMessage)}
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
                {cartItems.length}{" "}
                {cartItems.length === 1 ? "Product" : "Products"}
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
