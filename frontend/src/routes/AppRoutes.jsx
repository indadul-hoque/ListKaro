import React, { Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./ProtectedRoute";

const Home = React.lazy(() => import("../pages/Home/Home"));
const UpList = React.lazy(() => import("../pages/ListUpload/UpList"));
const Profile = React.lazy(() => import("../pages/AboutUs/Profile"));
const About = React.lazy(() => import("../pages/AboutUs/About"));
const FAQ = React.lazy(() => import("../pages/FAQ/FAQ"));
const EmailVerificationPage = React.lazy(
  () => import("../pages/EmailPassword/EmailVerificationPage"),
);
const LoginPage = React.lazy(() => import("../pages/Auth/LoginPage"));
const Signup = React.lazy(() => import("../pages/Auth/Signup"));
const ForgotPasswordPage = React.lazy(
  () => import("../pages/EmailPassword/ForgotPasswordPage"),
);
const ResetPasswordPage = React.lazy(
  () => import("../pages/EmailPassword/ResetPasswordPage"),
);
const Dashboard = React.lazy(() => import("../adminpanel/Dashboard"));
const ShoppingCart = React.lazy(() => import("../pages/Cart/ShoppingCart"));
const OrderSummary = React.lazy(() => import("../pages/Order/OrderSummary"));
const Payment = React.lazy(() => import("../pages/Order/Payment"));
const Placed = React.lazy(() => import("../pages/Order/Placed"));
const Invoice = React.lazy(() => import("../pages/Order/Invoice"));
const OrderListing = React.lazy(() => import("../pages/Order/OrdersListing"));
const TrackShipment = React.lazy(() => import("../pages/Order/TrackShipment"));
const Products = React.lazy(() => import("../pages/Product/Products"));
const ProductDetails = React.lazy(
  () => import("../pages/Product/ProductDetails"),
);

const LoadingFallback = () => (
  <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900">
    <div className="flex flex-col items-center gap-4">
      <div className="w-12 h-12 border-4 border-primary-200 dark:border-primary-900 border-t-primary-600 dark:border-t-primary-500 rounded-full animate-spin" />
      <p className="text-sm font-semibold text-gray-500 dark:text-gray-400 animate-pulse">
        Loading ListKaro...
      </p>
    </div>
  </div>
);

export default function AppRoutes() {
  return (
    <Suspense fallback={<LoadingFallback />}>
      <Routes>
        <Route path="/" element={<Home />} />
        <Route path="/uploadlist" element={<UpList />} />
        <Route path="/about" element={<About />} />
        <Route path="/faq" element={<FAQ />} />
        <Route path="/emailverification" element={<EmailVerificationPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password/:token" element={<ResetPasswordPage />} />
        <Route path="/adminpanel" element={<Dashboard />} />
        <Route path="/shopping-cart" element={<ShoppingCart />} />
        <Route path="/products" element={<Products />} />
        <Route path="/product/:id" element={<ProductDetails />} />
        <Route path="/orderplaced" element={<Placed />} />

        <Route
          path="/profile"
          element={
            <ProtectedRoute>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/order-summary"
          element={
            <ProtectedRoute>
              <OrderSummary />
            </ProtectedRoute>
          }
        />
        <Route
          path="/payment"
          element={
            <ProtectedRoute>
              <Payment />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoice"
          element={
            <ProtectedRoute>
              <Invoice />
            </ProtectedRoute>
          }
        />
        <Route
          path="/invoice/:orderId"
          element={
            <ProtectedRoute>
              <Invoice />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orderlisting"
          element={
            <ProtectedRoute>
              <OrderListing />
            </ProtectedRoute>
          }
        />
        <Route
          path="/track-shipment"
          element={
            <ProtectedRoute>
              <TrackShipment />
            </ProtectedRoute>
          }
        />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
