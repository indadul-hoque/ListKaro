import { useState, useMemo, useEffect } from "react";
import { useLocation, useNavigate, Link } from "react-router-dom";
import toast from "react-hot-toast";
import { orderService } from "../../services";
import { getApiErrorMessage } from "../../api/errorHandler";
import {
  Truck,
  MapPin,
  User,
  Phone,
  Mail,
  FileText,
  Plus,
  Pencil,
  Trash2,
  ArrowRight,
  CheckCircle2,
  Clock,
  ShieldCheck,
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

const OrderSummary = () => {
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState(null);
  const [showNewAddressForm, setShowNewAddressForm] = useState(false);
  const [editingAddressId, setEditingAddressId] = useState(null);
  const { state } = useLocation();
  const navigate = useNavigate();

  const storedCheckout = useMemo(() => readStoredCheckout(), []);

  // cart items from state or sessionStorage fallback
  const cartItems = useMemo(() => {
    if (state?.product && state?.quantity) {
      return [
        {
          _id: state.product._id,
          name: state.product.name,
          price: state.product.price,
          image: state.product.image,
          category: state.product.category,
          sellingUnit: state.product.sellingUnit || state.product.quantity,
          unitQuantity: state.product.sellingUnit || state.product.quantity,
          description: state.product.description,
          quantity: state.quantity,
        },
      ];
    }
    if (Array.isArray(state?.cartItems) && state.cartItems.length > 0) {
      return state.cartItems;
    }
    if (
      Array.isArray(storedCheckout?.cartItems) &&
      storedCheckout.cartItems.length > 0
    ) {
      return storedCheckout.cartItems;
    }
    return [];
  }, [state, storedCheckout]);

  // Calculate total amount of cart items
  const totalAmount = useMemo(() => {
    return cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  }, [cartItems]);

  // Normalized field structures matching Backend requirements
  const [formData, setFormData] = useState({
    fullName: "",
    deliveryAddress: "",
    pin: "",
    email: "",
    phoneNumber: "",
  });

  // Fetch all addresses and pre-select previously chosen address if returning from /payment
  useEffect(() => {
    const fetchAddresses = async () => {
      try {
        const data = await orderService.getAllAddresses();
        if (data?.addresses) {
          setAddresses(data.addresses);
          const preferredId =
            state?.selectedAddressId || storedCheckout?.selectedAddressId;
          if (preferredId) {
            const matched = data.addresses.find(
              (a) => (a._id || a.id) === preferredId,
            );
            if (matched) {
              setSelectedAddressId(matched._id || matched.id);
              setFormData({
                fullName: matched.fullName,
                deliveryAddress: matched.deliveryAddress,
                pin: matched.pin,
                email: matched.email,
                phoneNumber: matched.phoneNumber,
              });
            }
          }
        }
      } catch (error) {
        console.error("Error fetching addresses:", error);
        if (error.response?.status !== 404) {
          toast.error(getApiErrorMessage(error, "Failed to fetch addresses"));
        }
      }
    };
    fetchAddresses();
  }, [state?.selectedAddressId, storedCheckout?.selectedAddressId]);

  // Address handlers updated to use backend's MongoDB "_id"
  const handleSelectAddress = (addr) => {
    setSelectedAddressId(addr._id);
    setShowNewAddressForm(false);
    setEditingAddressId(null);
    setFormData({
      fullName: addr.fullName,
      deliveryAddress: addr.deliveryAddress,
      pin: addr.pin,
      email: addr.email,
      phoneNumber: addr.phoneNumber,
    });
    toast.success("Address selected!");
  };

  const handleAddNewAddressOption = () => {
    setSelectedAddressId("new");
    setEditingAddressId(null);
    setShowNewAddressForm(true);
    setFormData({
      fullName: "",
      deliveryAddress: "",
      pin: "",
      email: "",
      phoneNumber: "",
    });
  };

  const handleEditAddress = (e, addr) => {
    e.stopPropagation();
    setSelectedAddressId("new");
    setEditingAddressId(addr._id);
    setShowNewAddressForm(true);
    setFormData({
      fullName: addr.fullName,
      deliveryAddress: addr.deliveryAddress,
      pin: addr.pin,
      email: addr.email,
      phoneNumber: addr.phoneNumber,
    });
  };

  const handleDeleteAddress = async (e, addressId) => {
    e.stopPropagation();
    try {
      await orderService.deleteAddress(addressId);

      setAddresses(addresses.filter((addr) => addr._id !== addressId));
      if (selectedAddressId === addressId) {
        setSelectedAddressId(null);
        setFormData({
          fullName: "",
          deliveryAddress: "",
          pin: "",
          email: "",
          phoneNumber: "",
        });
      }
      toast.success("Address deleted successfully!");
    } catch (error) {
      console.error("Delete address error:", error);
      toast.error(getApiErrorMessage(error, "Failed to delete address."));
    }
  };

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSaveAddress = async (e) => {
    e.preventDefault();
    if (
      !formData.fullName ||
      !formData.deliveryAddress ||
      !formData.pin ||
      !formData.phoneNumber ||
      !formData.email
    ) {
      toast.error("Please fill all address fields.");
      return;
    }

    if (!/^\d{6}$/.test(String(formData.pin))) {
      return toast.error("Invalid PIN code. Must be 6 digits.");
    }
    if (!/^\d{10}$/.test(String(formData.phoneNumber))) {
      return toast.error("Invalid phone number. Must be 10 digits.");
    }

    try {
      if (editingAddressId) {
        const data = await orderService.updateAddress(editingAddressId, formData);

        // Defensive check: validation of proper payload data architecture
        const updatedAddress = data?.address || data;
        if (!updatedAddress || (!updatedAddress._id && !updatedAddress.id)) {
          throw new Error(
            "Invalid response format from database rewrite updates.",
          );
        }

        setAddresses(
          addresses.map((addr) =>
            addr._id === editingAddressId ? updatedAddress : addr,
          ),
        );
        setSelectedAddressId(updatedAddress._id || updatedAddress.id);
        setEditingAddressId(null);
        toast.success("Address updated successfully!");
        setShowNewAddressForm(false);
      } else {
        const data = await orderService.saveAddress(formData);

        // Fallback checks to see if backend sends database object under data root or data.address
        const newAddress = data?.address || data?.newAddress || data;

        if (!newAddress || (!newAddress._id && !newAddress.id)) {
          throw new Error(
            "Server confirmed action but missing database verification structural ID.",
          );
        }

        setAddresses([...addresses, newAddress]);
        setSelectedAddressId(newAddress._id || newAddress.id);
        toast.success("Address saved successfully in DB!");
        setShowNewAddressForm(false);
      }
    } catch (error) {
      console.error("Submit address validation failure:", error);
      toast.error(getApiErrorMessage(error, "Failed to save address."));
    }
  };

  const handleContinueToPayment = () => {
    if (!selectedAddressId || selectedAddressId === "new") {
      toast.error("Please save and select a delivery address first!");
      return;
    }
    if (cartItems.length === 0) {
      toast.error("Your cart is empty!");
      return;
    }

    const checkoutState = {
      selectedAddressId,
      formData: {
        fullName: String(formData.fullName || "").trim(),
        deliveryAddress: String(formData.deliveryAddress || "").trim(),
        pin: String(formData.pin || "").trim(),
        email: String(formData.email || "").trim(),
        phoneNumber: String(formData.phoneNumber || "").trim(),
      },
      cartItems,
      totalAmount,
    };

    try {
      sessionStorage.setItem(
        CHECKOUT_STORAGE_KEY,
        JSON.stringify(checkoutState),
      );
    } catch {
      // Ignore storage quota issues
    }

    navigate("/payment", { state: checkoutState });
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 py-8 bg-[#070d19] text-white min-h-screen">
      {/* Flipkart-style Checkout Stepper */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8 border-b border-gray-800 pb-5">
        <div className="flex items-center gap-3">
          <Truck className="text-cyan-400" size={28} />
          <h2 className="text-2xl font-black tracking-tight m-0">
            Order Summary
          </h2>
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
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
            <span className="w-4 h-4 rounded-full bg-cyan-400 text-black text-[10px] font-black flex items-center justify-center">
              2
            </span>
            Order Summary
          </span>
          <span className="text-gray-600">→</span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-gray-800/60 text-gray-400 border border-gray-800">
            <span className="w-4 h-4 rounded-full bg-gray-700 text-gray-300 text-[10px] font-black flex items-center justify-center">
              3
            </span>
            Payment
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT: Address Selector */}
        <div className="lg:col-span-7 space-y-6">
          <div className="dark:bg-[#0b1426] border border-gray-200/60 dark:border-gray-800/60 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center gap-2 mb-4">
              <MapPin size={18} className="text-cyan-500 dark:text-cyan-400" />
              <h3 className="text-base font-extrabold uppercase tracking-wider text-gray-400 m-0">
                Select Delivery Address
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
              {addresses.map((addr) => (
                <div
                  key={addr._id || addr.id}
                  onClick={() => handleSelectAddress(addr)}
                  className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between group relative ${
                    selectedAddressId === (addr._id || addr.id)
                      ? "bg-cyan-50/30 dark:bg-cyan-950/10 border-cyan-500 dark:border-cyan-400 shadow-sm"
                      : "border-gray-200 dark:border-gray-800/80 hover:border-gray-300 dark:hover:border-gray-700"
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between mb-1 pr-14">
                      <span className="font-bold text-sm text-gray-900 dark:text-white truncate">
                        {addr.fullName}
                      </span>
                      {selectedAddressId === (addr._id || addr.id) && (
                        <span className="w-2 h-2 rounded-full bg-cyan-500 dark:bg-cyan-400 animate-pulse" />
                      )}
                    </div>
                    <p className="text-xs text-gray-500 dark:text-gray-400 line-clamp-2 mb-2">
                      {addr.deliveryAddress}
                    </p>
                  </div>

                  <div className="absolute top-3 right-3 flex items-center gap-1.5 opacity-80 sm:opacity-0 group-hover:opacity-100 transition-opacity">
                    <button
                      type="button"
                      onClick={(e) => handleEditAddress(e, addr)}
                      className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 text-gray-400 hover:text-cyan-500 hover:border-cyan-500/30 dark:hover:text-cyan-400"
                    >
                      <Pencil size={12} />
                    </button>
                    <button
                      type="button"
                      onClick={(e) =>
                        handleDeleteAddress(e, addr._id || addr.id)
                      }
                      className="p-1.5 rounded-lg border border-gray-200 dark:border-gray-800 text-gray-400 hover:text-rose-500 hover:border-rose-500/30 dark:hover:text-rose-400"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>

                  <span className="text-[10px] text-gray-400 font-medium tracking-wide">
                    PIN: {addr.pin}
                  </span>
                </div>
              ))}

              <div
                onClick={handleAddNewAddressOption}
                className={`p-4 rounded-2xl border border-dashed transition-all duration-200 cursor-pointer flex flex-col items-center justify-center min-h-[100px] ${
                  showNewAddressForm && !editingAddressId
                    ? "bg-emerald-50/20 dark:bg-emerald-950/10 border-emerald-500 text-emerald-500"
                    : "border-gray-300 dark:border-gray-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 hover:border-gray-400"
                }`}
              >
                <Plus size={20} className="mb-1" />
                <span className="text-xs font-bold uppercase tracking-wider">
                  Add New Address
                </span>
              </div>
            </div>
          </div>

          {showNewAddressForm && (
            <div className="dark:bg-[#0b1426] border border-gray-200/60 dark:border-gray-800/60 rounded-3xl p-6 shadow-sm">
              <div className="flex items-center gap-2 mb-6">
                <User size={18} className="text-cyan-500 dark:text-cyan-400" />
                <h3 className="text-base font-extrabold uppercase tracking-wider text-gray-400 m-0">
                  {editingAddressId
                    ? "Edit Shipping Details"
                    : "New Shipping Address"}
                </h3>
              </div>

              <form onSubmit={handleSaveAddress} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">
                    Full Name
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      name="fullName"
                      placeholder="Receiver's name"
                      required
                      onChange={handleChange}
                      value={formData.fullName}
                      className="w-full pl-10 pr-4 py-2.5 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 focus:outline-none focus:border-cyan-500 text-white"
                    />
                    <User
                      size={16}
                      className="absolute left-3.5 top-3.5 text-gray-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">
                    Delivery Address
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="relative sm:col-span-2">
                      <input
                        type="text"
                        name="deliveryAddress"
                        placeholder="Full street address"
                        required
                        onChange={handleChange}
                        value={formData.deliveryAddress}
                        className="w-full pl-10 pr-4 py-2.5 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 text-sm focus:outline-none focus:border-cyan-500 text-white"
                      />
                      <MapPin
                        size={16}
                        className="absolute left-3.5 top-3.5 text-gray-400"
                      />
                    </div>
                    <input
                      type="text"
                      name="pin"
                      placeholder="PIN Code"
                      required
                      onChange={handleChange}
                      value={formData.pin}
                      className="pl-4 pr-4 py-2.5 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 text-sm focus:outline-none focus:border-cyan-500 text-white"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">
                      Email
                    </label>
                    <div className="relative">
                      <input
                        type="email"
                        name="email"
                        placeholder="name@example.com"
                        required
                        onChange={handleChange}
                        value={formData.email}
                        className="w-full pl-10 pr-4 py-2.5 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 text-sm focus:outline-none focus:border-cyan-500 text-white"
                      />
                      <Mail
                        size={16}
                        className="absolute left-3.5 top-3.5 text-gray-400"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-500 dark:text-gray-400 mb-1.5 uppercase tracking-wider">
                      Phone
                    </label>
                    <div className="relative">
                      <input
                        type="tel"
                        name="phoneNumber"
                        placeholder="10-digit mobile number"
                        required
                        onChange={handleChange}
                        value={formData.phoneNumber}
                        className="w-full pl-10 pr-4 py-2.5 bg-gray-800 rounded-xl border border-gray-200 dark:border-gray-800 text-sm focus:outline-none focus:border-cyan-500 text-white"
                      />
                      <Phone
                        size={16}
                        className="absolute left-3.5 top-3.5 text-gray-400"
                      />
                    </div>
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="w-full flex items-center justify-center gap-2 bg-cyan-600 hover:bg-cyan-500 text-white font-extrabold text-sm py-2.5 px-4 rounded-xl shadow-md transition-all"
                  >
                    <Plus size={16} />
                    {editingAddressId ? "Update Address" : "Save Address"}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>

        {/* RIGHT: Order Summary List */}
        <div className="lg:col-span-5 bg-[#0b1426] border border-gray-800/80 rounded-3xl p-6 shadow-sm lg:sticky lg:top-6 flex flex-col justify-between space-y-5">
          <div>
            <div className="flex items-center justify-between border-b border-gray-800 pb-3 mb-4">
              <div className="flex items-center gap-2">
                <FileText size={18} className="text-cyan-400" />
                <h3 className="text-sm font-extrabold uppercase tracking-wider text-gray-400 m-0">
                  Order Summary
                </h3>
              </div>
              <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-cyan-500/10 text-cyan-400">
                {cartItems.length}{" "}
                {cartItems.length === 1 ? "Product" : "Products"}
              </span>
            </div>

            <div className="max-h-72 overflow-y-auto pr-1 space-y-3 border-b border-gray-800/80 pb-4 mb-4">
              {cartItems.map((item, idx) => (
                <CheckoutItemCard key={item._id || idx} item={item} />
              ))}
            </div>

            <div className="space-y-2 text-sm border-b border-gray-800 pb-4 mb-4">
              <div className="flex justify-between text-gray-400">
                <span>
                  Price (
                  {cartItems.reduce(
                    (sum, item) => sum + (Number(item.quantity) || 1),
                    0,
                  )}{" "}
                  {cartItems.reduce(
                    (sum, item) => sum + (Number(item.quantity) || 1),
                    0,
                  ) === 1
                    ? "item"
                    : "items"}
                  )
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
            </div>

            <div className="flex justify-between items-center px-1">
              <p className="font-black text-sm uppercase tracking-wider text-gray-200 m-0">
                Total Payable
              </p>
              <p className="text-2xl font-black text-white m-0 tracking-tight">
                ₹{totalAmount.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="space-y-3 pt-1">
            <button
              type="button"
              onClick={handleContinueToPayment}
              disabled={
                !selectedAddressId ||
                selectedAddressId === "new" ||
                cartItems.length === 0
              }
              className="w-full flex items-center justify-center gap-2 bg-cyan-400 hover:bg-cyan-500 text-black font-extrabold text-sm py-3 px-4 rounded-xl transition-all disabled:opacity-40 disabled:pointer-events-none shadow-md cursor-pointer"
            >
              Continue
              <ArrowRight size={16} />
            </button>
            {(!selectedAddressId || selectedAddressId === "new") && (
              <p className="text-[11px] text-center text-amber-500 m-0 font-medium">
                * Save and select a delivery address to continue.
              </p>
            )}
            <div className="flex items-center gap-2.5 text-[11px] text-gray-400 bg-[#070d19] border border-gray-800/80 rounded-xl p-3">
              <ShieldCheck size={16} className="text-emerald-400 shrink-0" />
              <span>
                Safe and Secure Payments. Easy returns &amp; 100% authentic
                products.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default OrderSummary;
