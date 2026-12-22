import { useLocation, Link } from "react-router-dom";
import { useEffect, useMemo, useRef, useState } from "react";
import toast from "react-hot-toast";
import {
  CheckCircle2,
  Copy,
  Check,
  Truck,
  Package,
  ShoppingBag,
  CreditCard,
  MapPin,
  Clock,
} from "lucide-react";
import { orderService } from "../../services";

const LAST_ORDER_STORAGE_KEY = "listkaro_last_order";
const EMAIL_SENT_PREFIX = "listkaro_email_sent_";

const readLastOrderFromSession = () => {
  try {
    const raw = sessionStorage.getItem(LAST_ORDER_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export default function Placed() {
  const { state } = useLocation();
  const sessionOrder = useMemo(() => readLastOrderFromSession(), []);
  const orderSnapshot = state?.customerDetails ? state : sessionOrder;

  const [copiedField, setCopiedField] = useState(null);
  const emailTriggeredRef = useRef(false);

  const customerDetails = orderSnapshot?.customerDetails || null;
  const cartItems = orderSnapshot?.cartItems || null;
  const totalAmount = orderSnapshot?.totalAmount ?? 0;
  const paymentMode = orderSnapshot?.paymentMode || "cashOnDelivery";
  const orderId = orderSnapshot?.orderId || null;
  const razorpayPaymentId = orderSnapshot?.razorpayPaymentId || null;

  // Send confirmation email once per order
  useEffect(() => {
    if (!customerDetails?.email || !cartItems?.length) return;

    const dedupeKey = `${EMAIL_SENT_PREFIX}${orderId || `${customerDetails.email}_${totalAmount}`}`;
    let alreadySent = false;
    try {
      alreadySent = sessionStorage.getItem(dedupeKey) === "true";
    } catch {
      alreadySent = false;
    }

    if (emailTriggeredRef.current || alreadySent) return;
    emailTriggeredRef.current = true;

    const sendConfirmationEmail = async () => {
      try {
        await orderService.sendConfirmationEmail({
          to: customerDetails.email,
          name: customerDetails.name,
          items: cartItems,
          total: totalAmount,
          address: customerDetails.address,
          zip: customerDetails.zip,
          email: customerDetails.email,
          phone: customerDetails.phone,
        });
        try {
          sessionStorage.setItem(dedupeKey, "true");
        } catch {
          // Ignore storage quota errors
        }
      } catch (error) {
        emailTriggeredRef.current = false;
        console.error("Error sending email:", error);
      }
    };

    sendConfirmationEmail();
  }, [customerDetails, cartItems, totalAmount, orderId]);

  const handleCopy = (label, value) => {
    if (!value) return;
    navigator.clipboard.writeText(String(value));
    setCopiedField(label);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedField(null), 1800);
  };

  return (
    <div className="min-h-screen bg-[#070d19] text-white flex items-center justify-center py-12 px-4">
      <div className="max-w-xl w-full bg-[#0b1426] border border-gray-800/80 rounded-3xl p-6 sm:p-9 shadow-2xl relative overflow-hidden">
        <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-emerald-500 via-cyan-400 to-teal-400" />

        {/* Success Header */}
        <div className="text-center mb-8 mt-2">
          <div className="relative inline-flex items-center justify-center mb-5">
            <div className="absolute inset-0 bg-emerald-500/20 rounded-full scale-125 animate-pulse" />
            <div className="w-20 h-20 rounded-full bg-gradient-to-tr from-emerald-500 to-teal-400 flex items-center justify-center shadow-lg relative z-10">
              <CheckCircle2 size={42} className="text-white" strokeWidth={2.4} />
            </div>
          </div>

          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white mb-2">
            Order Placed Successfully!
          </h1>
          <p className="text-xs sm:text-sm text-gray-400 m-0">
            Thank you for shopping with ListKaro. Your order is confirmed and
            will be delivered soon.
          </p>
        </div>

        {/* Flipkart-style Order & Payment Reference Card */}
        <div className="bg-[#070d19] border border-gray-800 rounded-2xl p-5 space-y-4 mb-6">
          <div className="flex items-center justify-between gap-3">
            <span className="text-xs text-gray-400 font-semibold">
              Order ID
            </span>
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-xs sm:text-sm font-mono font-bold text-white truncate">
                {orderId || "Confirmed"}
              </span>
              {orderId && (
                <button
                  type="button"
                  onClick={() => handleCopy("Order ID", orderId)}
                  aria-label="Copy Order ID"
                  className="p-1.5 rounded-lg bg-gray-900 border border-gray-800 text-gray-400 hover:text-cyan-400 transition cursor-pointer shrink-0"
                >
                  {copiedField === "Order ID" ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-gray-800/80 pt-3">
            <span className="text-xs text-gray-400 font-semibold flex items-center gap-1.5">
              <CreditCard size={13} className="text-cyan-400" />
              Payment Method
            </span>
            <span className="text-xs font-bold text-white">
              {paymentMode === "online"
                ? "Online Payment (Paid)"
                : "Cash on Delivery (COD)"}
            </span>
          </div>

          {paymentMode === "online" && razorpayPaymentId && (
            <div className="flex items-center justify-between gap-3 border-t border-gray-800/80 pt-3">
              <span className="text-xs text-gray-400 font-semibold">
                Payment ID
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-mono font-bold text-emerald-400 truncate">
                  {razorpayPaymentId}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy("Payment ID", razorpayPaymentId)}
                  aria-label="Copy Payment ID"
                  className="p-1.5 rounded-lg bg-gray-900 border border-gray-800 text-gray-400 hover:text-cyan-400 transition cursor-pointer shrink-0"
                >
                  {copiedField === "Payment ID" ? (
                    <Check size={13} className="text-emerald-400" />
                  ) : (
                    <Copy size={13} />
                  )}
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-gray-800/80 pt-3">
            <span className="text-xs text-gray-400 font-semibold">
              {paymentMode === "online" ? "Amount Paid" : "Amount Payable"}
            </span>
            <span className="text-base font-black text-white">
              ₹{Number(totalAmount || 0).toFixed(2)}
            </span>
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-gray-800/80 pt-3">
            <span className="text-xs text-gray-400 font-semibold flex items-center gap-1.5">
              <Clock size={13} className="text-emerald-400" />
              Estimated Delivery
            </span>
            <span className="text-xs font-bold text-emerald-400">
              Arriving in 45 mins
            </span>
          </div>

          {customerDetails && (
            <div className="border-t border-gray-800/80 pt-3 flex items-start gap-2.5 text-xs text-gray-300">
              <MapPin size={14} className="text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-white block">
                  {customerDetails.name} • {customerDetails.phone}
                </span>
                <span className="text-gray-400">
                  {customerDetails.address} — PIN: {customerDetails.zip}
                </span>
              </div>
            </div>
          )}
        </div>

        <p className="text-[11px] text-center text-gray-500 mb-6">
          Your invoice receipt will be available in{" "}
          <strong className="text-gray-300">My Orders</strong> once your order
          is delivered.
        </p>

        {/* Actions */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {orderId && (
            <Link
              to="/track-shipment"
              state={{ orderId }}
              className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-cyan-400 hover:bg-cyan-500 text-black text-xs font-extrabold transition no-underline"
            >
              <Truck size={15} />
              Track Order
            </Link>
          )}
          <Link
            to="/orderlisting"
            className={`inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl border border-gray-700 hover:bg-gray-800 text-white text-xs font-bold transition no-underline ${
              orderId ? "" : "sm:col-span-2"
            }`}
          >
            <Package size={15} />
            My Orders
          </Link>
          <Link
            to="/products"
            className="inline-flex items-center justify-center gap-1.5 py-3 px-4 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-xs font-extrabold transition no-underline"
          >
            <ShoppingBag size={15} />
            Shop More
          </Link>
        </div>
      </div>
    </div>
  );
}
