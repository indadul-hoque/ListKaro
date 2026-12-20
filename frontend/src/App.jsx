import { useEffect, useCallback } from "react";
import {
  BrowserRouter as Router,
  useLocation,
  useNavigate,
  matchPath,
} from "react-router-dom";
import toast, { Toaster } from "react-hot-toast";
import "./App.css";
import useAutoLogout from "./hooks/useAutoLogout";
import { useAuthStore } from "./store";
import Navbar from "./components/Common/Navbar";
import ErrorBoundary from "./components/Common/ErrorBoundary";
import AppRoutes from "./routes/AppRoutes";

const HIDE_NAVBAR_ROUTES = [
  "/adminpanel",
  "/login",
  "/signup",
  "/forgot-password",
  "/emailverification",
  "/reset-password/:token",
  "/orderplaced",
];

function AppContent() {
  const location = useLocation();
  const navigate = useNavigate();
  const { isAuthenticated, checkAuth, logout } = useAuthStore();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  const handleAutoLogout = useCallback(async () => {
    await logout();
    toast.error("Session expired. Please login again.");
    navigate("/login");
  }, [logout, navigate]);

  useAutoLogout(isAuthenticated, handleAutoLogout, 2 * 24 * 60 * 60 * 1000);

  const shouldHideNavbar = HIDE_NAVBAR_ROUTES.some((route) =>
    matchPath({ path: route, exact: true }, location.pathname.toLowerCase()),
  );

  return (
    <>
      {!shouldHideNavbar && <Navbar />}

      <ErrorBoundary>
        <AppRoutes />
      </ErrorBoundary>

      <Toaster
        position="top-right"
        reverseOrder={true}
        toastOptions={{
          className: "bg-gray-800 text-white toast-container toast",
          style: {
            borderRadius: "6px",
            padding: "8px",
            background: "#607448ff",
            color: "#ffffff",
          },
        }}
      />
    </>
  );
}

function App() {
  return (
    <Router>
      <AppContent />
    </Router>
  );
}

export default App;
