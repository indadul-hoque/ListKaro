import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import {
  ArrowLeft,
  Download,
  FileText,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import { orderService } from "../../services";
import { getApiErrorMessage } from "../../api/errorHandler";

export default function Invoice() {
  const { orderId: paramOrderId } = useParams();
  const { state } = useLocation();
  const orderId = paramOrderId || state?.orderId || null;

  const [invoice, setInvoice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!orderId) {
      setError("No order selected for invoice.");
      setLoading(false);
      return;
    }

    const fetchInvoice = async () => {
      setLoading(true);
      setError(null);
      try {
        const data = await orderService.getOrderInvoice(orderId);
        setInvoice(data.invoice);
      } catch (err) {
        setError(getApiErrorMessage(err, "Unable to load invoice."));
      } finally {
        setLoading(false);
      }
    };

    fetchInvoice();
  }, [orderId]);

  const handleDownloadPdf = async () => {
    if (!orderId || downloading) return;
    setDownloading(true);
    try {
      const pdfBlob = await orderService.downloadOrderInvoicePdf(orderId);
      const blobUrl = window.URL.createObjectURL(
        new Blob([pdfBlob], { type: "application/pdf" }),
      );
      const link = document.createElement("a");
      link.href = blobUrl;
      link.download = `ListKaro_Invoice_${invoice?.invoiceNumber || orderId}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(blobUrl);
      toast.success("Invoice PDF downloaded!");
    } catch (err) {
      toast.error(getApiErrorMessage(err, "Failed to download invoice PDF."));
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#070d19] text-white py-10 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Link
            to="/orderlisting"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0b1426] border border-gray-800 text-xs font-bold text-gray-300 hover:text-white transition no-underline"
          >
            <ArrowLeft size={15} />
            Back to Orders
          </Link>

          {invoice && (
            <button
              type="button"
              onClick={handleDownloadPdf}
              disabled={downloading}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-cyan-400 hover:bg-cyan-500 text-black text-xs font-extrabold transition shadow-md cursor-pointer disabled:opacity-50"
            >
              {downloading ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Download size={15} />
              )}
              {downloading ? "Downloading PDF..." : "Download PDF Invoice"}
            </button>
          )}
        </div>

        {loading ? (
          <div className="bg-[#0b1426] border border-gray-800 rounded-3xl p-16 text-center space-y-3">
            <Loader2 size={32} className="animate-spin text-cyan-400 mx-auto" />
            <p className="text-xs text-gray-400 m-0">
              Loading saved invoice from server...
            </p>
          </div>
        ) : error ? (
          <div className="bg-[#0b1426] border border-rose-500/30 rounded-3xl p-10 text-center space-y-4">
            <AlertCircle size={36} className="text-rose-400 mx-auto" />
            <div>
              <h2 className="text-lg font-extrabold text-white mb-1">
                Invoice Unavailable
              </h2>
              <p className="text-xs text-gray-400 m-0">{error}</p>
            </div>
            <Link
              to="/orderlisting"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gray-800 hover:bg-gray-700 text-white text-xs font-bold no-underline"
            >
              Go to My Orders
            </Link>
          </div>
        ) : (
          <div className="bg-white text-slate-900 rounded-3xl shadow-2xl overflow-hidden p-6 sm:p-10 space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-dashed border-slate-300">
              <div>
                <h1 className="text-2xl font-black tracking-tight text-slate-900 m-0">
                  List<span className="text-emerald-600">Karo</span>
                </h1>
                <p className="text-xs text-slate-500 mt-1 mb-0">
                  Tax Invoice / Bill of Supply
                </p>
              </div>
              <div className="sm:text-right text-xs space-y-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 font-bold mb-1">
                  <CheckCircle2 size={13} />
                  Delivered
                </div>
                <p className="m-0">
                  <strong className="text-slate-700">Invoice #:</strong>{" "}
                  {invoice.invoiceNumber}
                </p>
                <p className="m-0">
                  <strong className="text-slate-700">Order ID:</strong>{" "}
                  {orderId}
                </p>
                <p className="m-0">
                  <strong className="text-slate-700">Issued:</strong>{" "}
                  {invoice.generatedAt
                    ? new Date(invoice.generatedAt).toLocaleDateString("en-IN")
                    : "N/A"}
                </p>
              </div>
            </div>

            {/* Seller & Buyer */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 pb-6 border-b border-dashed border-slate-300 text-xs">
              <div className="space-y-1">
                <p className="font-extrabold uppercase tracking-wider text-emerald-700 mb-1.5 flex items-center gap-1.5">
                  <FileText size={13} />
                  Sold By
                </p>
                <p className="font-bold text-slate-900 m-0">
                  {invoice.seller?.name}
                </p>
                <p className="text-slate-600 m-0">{invoice.seller?.address}</p>
                <p className="text-slate-600 m-0">
                  <strong>GSTIN:</strong> {invoice.seller?.gstin}
                </p>
              </div>

              <div className="space-y-1 sm:border-l sm:border-dashed sm:border-slate-300 sm:pl-6">
                <p className="font-extrabold uppercase tracking-wider text-emerald-700 mb-1.5">
                  Billing &amp; Shipping To
                </p>
                <p className="font-bold text-slate-900 m-0">
                  {invoice.customer?.name}
                </p>
                <p className="text-slate-600 m-0">
                  {invoice.customer?.address}
                </p>
                <p className="text-slate-600 m-0">
                  PIN: <strong>{invoice.customer?.zip}</strong> • Phone:{" "}
                  {invoice.customer?.phone}
                </p>
                <p className="text-slate-500 m-0">{invoice.customer?.email}</p>
              </div>
            </div>

            {/* Items Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-slate-800">
                    <th className="py-2.5 px-3 font-bold">#</th>
                    <th className="py-2.5 px-3 font-bold">Product</th>
                    <th className="py-2.5 px-3 font-bold text-center">Qty</th>
                    <th className="py-2.5 px-3 font-bold text-right">
                      Unit Price
                    </th>
                    <th className="py-2.5 px-3 font-bold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-dashed divide-slate-200">
                  {(invoice.items || []).map((item, idx) => (
                    <tr key={idx}>
                      <td className="py-3 px-3 text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-slate-900 capitalize block">
                          {item.name}
                        </span>
                        {item.category && (
                          <span className="text-[10px] text-slate-500 uppercase">
                            {item.category}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-center font-semibold">
                        {typeof item.quantity === "object" && item.quantity
                          ? `${item.quantity.value ?? 1} ${item.quantity.unit || "pcs"}`
                          : item.unit
                            ? `${item.quantity} ${item.unit}`
                            : item.quantity}
                      </td>
                      <td className="py-3 px-3 text-right">
                        ₹{Number(item.unitPrice || 0).toFixed(2)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-slate-900">
                        ₹{Number(item.lineTotal || 0).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Totals & Payment Summary */}
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 pt-4 border-t border-dashed border-slate-300 text-xs">
              <div className="space-y-1 text-slate-600">
                <p className="m-0">
                  <strong>Payment Method:</strong>{" "}
                  {invoice.paymentMode === "online"
                    ? "Online Payment (Razorpay)"
                    : "Cash on Delivery (COD)"}
                </p>
                {invoice.razorpayPaymentId && (
                  <p className="m-0">
                    <strong>Payment ID:</strong> {invoice.razorpayPaymentId}
                  </p>
                )}
              </div>

              <div className="w-full sm:w-64 space-y-2">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>₹{Number(invoice.subtotal || 0).toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Delivery Charges</span>
                  <span className="font-bold text-emerald-600">FREE</span>
                </div>
                <div className="flex justify-between text-base font-black text-slate-900 pt-2 border-t border-slate-300">
                  <span>Grand Total</span>
                  <span>₹{Number(invoice.totalAmount || 0).toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
