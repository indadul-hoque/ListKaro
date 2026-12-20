import React from "react";
import { Link } from "react-router-dom";

export default function Footer() {
  const linkClass =
    "text-xs text-slate-400 hover:text-emerald-400 transition-colors duration-200";

  const headingClass =
    "text-[11px] font-bold uppercase tracking-wider text-slate-800 dark:text-white";

  return (
    <footer className="w-full mt-16 sm:mt-20 text-slate-400 transition-colors duration-300">
      <div className="max-w-7xl mx-auto px-5 sm:px-6 lg:px-8">
        {/* Main Footer Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-10 border-t border-slate-200/10 py-10 sm:py-14">
          {/* Brand */}
          <div className="col-span-2 md:col-span-1 lg:col-span-1 flex flex-col gap-4 min-w-0">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 shrink-0 flex items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500/10 to-blue-500/10 border border-cyan-500/20 p-1.5">
                <img
                  src="/siteLogo.png"
                  alt="ListKaro logo"
                  className="h-full w-full object-contain"
                />
              </div>

              <span className="text-2xl font-black tracking-tight leading-none whitespace-nowrap text-slate-900 dark:text-white">
                List<span className="text-[#00b074]">Karo</span>
              </span>
            </div>

            <p className="text-xs text-slate-400 leading-relaxed max-w-sm">
              Your premium, ultra-fast hub for fresh groceries, home staples,
              and essentials delivered directly to your doorstep in 45 minutes
              flat.
            </p>
          </div>

          {/* Categories */}
          <div className="flex flex-col gap-4">
            <h4 className={headingClass}>Categories</h4>
            <div className="flex flex-col gap-3">
              <Link to="/dairy-products" className={linkClass}>
                Dairy Products
              </Link>
              <Link to="/Fruits" className={linkClass}>
                Fruits & Berries
              </Link>
              <Link to="/vegetables" className={linkClass}>
                Fresh Vegetables
              </Link>
              <Link to="/canned-products" className={linkClass}>
                Canned Packets
              </Link>
              <Link to="/snacks" className={linkClass}>
                Snacks & Treats
              </Link>
            </div>
          </div>

          {/* About Us */}
          <div className="flex flex-col gap-4">
            <h4 className={headingClass}>About Us</h4>
            <div className="flex flex-col gap-3">
              <Link to="/about" className={linkClass}>
                Our Company
              </Link>
              <Link to="/about" className={linkClass}>
                Developers Team
              </Link>
              <Link to="/about" className={linkClass}>
                News & Blog
              </Link>
              <Link to="/about" className={linkClass}>
                Contact Support
              </Link>
            </div>
          </div>

          {/* Support */}
          <div className="flex flex-col gap-4">
            <h4 className={headingClass}>Support</h4>
            <div className="flex flex-col gap-3">
              <Link to="/completepayment" className={linkClass}>
                Secure Payment
              </Link>
              <Link to="/delivery" className={linkClass}>
                Delivery Timings
              </Link>
              <Link to="/returns" className={linkClass}>
                Easy Returns
              </Link>
              <Link to="/faq" className={linkClass}>
                Help & FAQ
              </Link>
            </div>
          </div>
        </div>

        {/* Copyright Section */}
        <div className="border-t border-slate-200/5 py-7 flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
          <p className="text-[11px] text-slate-500">
            © 2026 ListKaro. All rights reserved.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-3">
            <Link
              to="/privacy-policy"
              className="text-[11px] text-slate-500 hover:text-emerald-400 transition-colors"
            >
              Privacy Policy
            </Link>

            <Link
              to="/terms"
              className="text-[11px] text-slate-500 hover:text-emerald-400 transition-colors"
            >
              Terms of Service
            </Link>

            <Link
              to="/cookie-policy"
              className="text-[11px] text-slate-500 hover:text-emerald-400 transition-colors"
            >
              Cookie Controls
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
