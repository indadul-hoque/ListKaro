# ListKaro — Production Readiness, Missing Features, Required APIs & Security Audit

> **Scope:** Full-stack audit of `frontend/` and `backend/` source code in the ListKaro repository.  
> **Goal:** Turn ListKaro from a student/prototype MERN + Azure OCR project into a reliable, secure, real-world e-commerce & grocery delivery product.

---

## 1. Executive Summary: Current Architecture & Reality Check

ListKaro currently has a solid core idea and UI foundation:
- **Frontend:** React 19, Vite, Tailwind CSS v4, React Router v7, Zustand (`authStore.js`), Axios, Lucide icons, `html2pdf.js`, Razorpay Checkout script.
- **Backend:** Node.js (`cluster` mode in `server.js`), Express, MongoDB/Mongoose, JWT (`jsonwebtoken`), `bcryptjs`, Azure Computer Vision OCR v3.2, Cloudinary + Multer, Razorpay SDK, Gmail OAuth2 HTTP API + Nodemailer.

However, **right now the application cannot function end-to-end in production** due to:
1. **Critical security holes** (anyone can sign up as `"admin"`, modify/delete products, spoof Razorpay payments for free orders, trigger unauthenticated emails, or abuse unauthenticated payment order creation).
2. **Broken frontend-to-backend route wiring** (many frontend Axios calls omit the route prefix mounted in `backend/routers/index.js`, causing `404` errors on addresses, orders, OCR, bulk upload, and newsletter).
3. **Core e-commerce gaps** (no real stock/inventory locking, no admin order/user management, no cart quantity persistence, hardcoded homepage products, unimplemented search/wishlist/profile-update/coupon flows).

---

## 2. Broken Wiring & Critical Bugs Found in Existing Code

Before adding new features, fix these existing bugs observed directly in the codebase:

### 2.1 Frontend ↔ Backend URL Mismatches (`404` Errors)
In `backend/routers/index.js`, routes are mounted under `/api/<prefix>/...`, but multiple frontend pages call `/api/...` directly without the prefix:

| Feature | Frontend File & Current Call | Actual Backend Route (`backend/routers/index.js`) |
|---|---|---|
| Addresses | `OrderSummary.jsx`: `/get-all-address`, `/save-address`, `/update-address/:id`, `/delete-address/:id` | `/api/address/get-all-address`, `/api/address/save-address`, `/api/address/update-address/:addressId`, `/api/address/delete-address/:addressId` |
| Place Order | `OrderSummary.jsx`: `POST ${API_URL}/order` | `POST /api/order/order` |
| List Orders | `OrdersListing.jsx`, `Profile.jsx`: `GET ${API_URL}/get-all-orders` | `GET /api/order/get-all-orders` |
| Order Details / Cancel | `TrackShipment.jsx`: `GET ${API_URL}/get-order-by-id/:id`, `PUT ${API_URL}/cancel-order/:id` | `GET /api/order/get-order-by-id/:orderId`, `PUT /api/order/cancel-order/:orderId` |
| Razorpay Create Order | `OrderSummary.jsx`: `POST ${API_URL}/payment` | `POST /api/payment/payment` |
| OCR & Bulk Upload | `authStore.js` (`useBulkUploadStore`): `/upload-ocr`, `/bulk-upload` | `/api/ocr/upload-ocr`, `/api/ocr/bulk-upload` |
| Newsletter | `NewsLetter.jsx`: `axios.post("http://localhost:5000/api/subscribe")` (`axios` isn't even imported!) | `POST /api/newsletter/subscribe` |
| Order Confirmation Email | `Placed.jsx`: `POST ${DEPLOYMENT_URL}/api/sendconfirmationemail` | `POST /api/order-email/sendconfirmationemail` |

### 2.2 Broken Data Logic & UI Bugs
- **Stock vs. Pack Size Confusion (`products.model.js`, `orders.controller.js`, `ProductDetails.jsx`):**
  - `Product` schema has both `stock` (inventory count) and `quantity: { value, unit }` (pack size, e.g., `1 litre`, `500 g`).
  - `cart.controler.js` checks `product.stock`, while `orders.controller.js` (`placeOrder`) checks and decrements `product.quantity.value` (corrupting the product's pack weight/size and never reducing `product.stock`!). `ProductDetails.jsx` also computes `isInStock` from `product.quantity?.value > 0` instead of `product.stock > 0`.
- **Order Placement Does Not Clear Cart (`orders.controller.js` / `OrderSummary.jsx`):**
  - Placing an order from the cart does not clear the user's `Cart` document in MongoDB or `cartItems` in Zustand.
- **Cart Quantity Updates Are Client-Only (`authStore.js` & `ShoppingCart.jsx`):**
  - `useCartStore.updateQuantity` only mutates local Zustand memory; refreshing `/shopping-cart` reverts quantities back to the database state.
- **Invoice & Order Listing Bugs (`Placed.jsx` & `OrdersListing.jsx`):**
  - `Placed.jsx` calculates every line item's net amount as `totalAmount` (the whole order total) and unit price as `totalAmount / item.quantity`, hardcodes `"Cash On Delivery (COD)"` and `"We will deliver it never :)"`, uses `localStorage.getItem("emailSent")` (which blocks emails on all subsequent orders), and falls back to `localStorage.getItem("orderData")` with a fake `mockOrderNo` instead of the real MongoDB order ID.
  - `OrdersListing.jsx` filters by `order.status`, while `order_model.js` uses `shipmentStatus`; it also links to `/invoice`, which does not exist in `App.jsx`.
  - `Profile.jsx` checks `order.shipmentStatus === "Delivered"` (capital `D`), whereas the schema enum is `"delivered"`.
- **Broken Navigation Links & Search (`App.jsx`, `Navbar.jsx`, `Categories.jsx`, `Footer.jsx`, `Products.jsx`):**
  - Links to `/wishlist`, `/dairy-products`, `/fruits`, `/Fruits`, `/vegetable`, `/vegetables`, `/snacks`, `/beverages`, `/meat`, `/frozen`, `/sweets`, `/canned-products`, `/bakery`, `/rice`, `/biscuits`, `/completepayment`, and `/invoice` have **no matching `<Route>` in `App.jsx`**.
  - `Navbar.jsx` search redirects to `/products?search=...`, but `Products.jsx` only reads `?category=` and ignores `?search=`.
  - `Navbar.jsx` cart badge total is hardcoded to `₹0.00`.
- **Mock Homepage Components (`FlashDeals.jsx`, `TrendingProducts.jsx`, `DealOfTheDay.jsx`):**
  - Products are hardcoded arrays; `Add`, `ShoppingBag`, `Heart`, and `Eye` buttons have no click handlers.
- **Duplicate/Unused Files & Typos:**
  - `backend/controlers/searchProduct.controler.js` queries `https://dummyjson.com/products/search` instead of ListKaro's MongoDB `Product` collection.
  - `backend/middleware/auth.middleware.js` duplicates `verifyToken.js` (and `verifyToken.js` should be the single auth middleware).
  - Typo `isVarified`, `varificationOTP`, `varifyEmail` in user models/controllers causes `authStore.js` (`response.data.user.isVarified`) to read `undefined` on login because the backend returns `isVerified: user.isVarified`.
  - `frontend/src/config.js` points production to `https://listkaro-1.onrender.com/api`, whereas `deploy-backend-url.js` points to `https://listkaro-production.up.railway.app`.
  - `EmailVerificationPage.jsx` runs `handleVerification` in `useEffect` whenever all 6 digits are filled AND on form submit, risking duplicate API calls; `ResetPasswordPage.jsx` button label says `"Send Reset Link"` instead of `"Reset Password"`.

---

## 3. Features Needed to Make ListKaro a Real Production Product

### 3.1 Customer-Facing Storefront Features
1. **Real Product Search, Filtering, Sorting & Pagination:**
   - Wire `Navbar.jsx` search and `Products.jsx` to backend search, category filtering, price sorting, in-stock filter, and pagination/infinite scroll (do not fetch all products in a single `Product.find()`).
2. **Dynamic Homepage Sections:**
   - Load Flash Deals, Trending Products, and Deal of the Day from the database (with real product IDs, prices, discounts, and working "Add to Cart" / "Quick View" / "Wishlist" actions).
3. **Working Wishlist:**
   - Backend persistence (`Wishlist` model or user subdocument) and a `/wishlist` page in `App.jsx`.
4. **Full Cart Management:**
   - Persist quantity changes (`+` / `-`), enforce `product.stock` limits on both frontend and backend, show real subtotal in `Navbar.jsx`, and support guest cart (in `localStorage`) that merges into the user's DB cart upon login.
5. **Coupons / Promo Codes & Pricing Breakdown:**
   - Real server-side coupon validation (expiry, min order value, usage limit per user, percentage/flat discount) for promo codes like those advertised in `PromoCards.jsx` (`IamHungry`, `FreshStart`), plus shipping fee threshold logic (e.g., free over ₹499 as shown in `Navbar.jsx`, GST/tax calculation).
6. **Reliable Checkout, Payment Verification & Order Lifecycle:**
   - Server-computed totals (never trust client `totalAmount`), Razorpay payment failure/retry handling, Razorpay webhook handling (for cases where the user closes the browser after paying), automatic cart clearing on order success, and real invoice generation from saved order records (`/invoice/:orderId`).
7. **Complete User Profile & Account Management:**
   - Functional "Edit Profile" (`name`, `phone`, profile picture upload via Cloudinary), resend OTP / verification code with cooldown timer, and address validation + default address selection.
8. **Smart OCR List-to-Cart Improvements (`UpList.jsx` & `ocr.controler.js`):**
   - Currently `extractProductDataFromImage` immediately adds exact-match items to the cart **and** returns `lines` to `UpList.jsx`, where clicking "Add Items to Cart" runs `bulkUploadProducts` and adds them **a second time**!
   - **Production flow:** OCR should only *parse and suggest* matched catalog products (with fuzzy search + confidence + selectable alternatives + price preview), let the user review/edit quantities/swap items, and then add to cart once.
9. **Transactional Notifications:**
   - Automated order confirmation, status update (confirmed → preparing → out for delivery → delivered → cancelled), and refund emails triggered **server-side** inside order/admin controllers—never from an unauthenticated frontend call (`Placed.jsx`).
10. **Legal & Trust Pages:**
    - Real Privacy Policy, Terms of Service, Return/Refund Policy, Delivery Policy, and Contact/Support ticket form (replacing `#` links in `Footer.jsx` and non-functional support buttons in `TrackShipment.jsx`).

### 3.2 Admin, Store Operations & Inventory Features
Right now `frontend/src/adminpanel/Dashboard.jsx` only lists/creates/edits/deletes products and is **not protected by admin auth**. A real product needs:
1. **Role-Protected Admin Portal (`/adminpanel`):**
   - Route guard checking `user?.role === "admin"` on frontend AND `verifyToken` + `roleBasedAccess("admin")` on every admin backend endpoint.
2. **Order Management & Fulfillment Dashboard:**
   - View all customer orders, filter by status/date/payment mode, update `shipmentStatus` (`pending` → `confirmed` → `preparing` → `outForDelivery` → `delivered` / `cancelled`), update `paymentStatus`, and handle cancellations/refunds.
3. **Inventory & Catalog Management:**
   - Track `stock` accurately, low-stock alerts, soft-delete/archive products (`isActive`), product image deletion/replacement in Cloudinary (currently `updateProduct` ignores uploaded images and `deleteProduct` leaves orphaned images in Cloudinary), category management, and discount/flash-deal flags.
4. **Customer & Coupon Management:**
   - View customers, block/unblock or restore soft-deleted accounts, and create/deactivate promo codes.
5. **Analytics & Audit Logs:**
   - Daily/monthly revenue, order volume, top-selling products, failed OCR queries (to see what users search for that you don't stock yet), and admin action audit logs.

---

## 4. APIs Needed to Implement (and Fix)

> All protected routes should use `verifyToken` (and `roleBasedAccess("admin")` for admin actions). Base prefix: `/api`.

### 4.1 Authentication & User Profile (`/api/auth`)
| Method | Endpoint | Purpose & Status |
|---|---|---|
| `POST` | `/api/auth/signup` | **Fix:** Remove `role` from `req.body` (always force `"user"`), validate email/phone/password strength, generate cryptographic OTP, rate-limit. |
| `POST` | `/api/auth/verify-email` | **Fix:** Require both `email` + `code`, limit verification attempts (e.g. max 5 tries), enforce 15-min expiry, return consistent `isVerified`. |
| `POST` | `/api/auth/resend-otp` | **New:** Resend verification OTP with cooldown (e.g. 60s) and rate limit. |
| `POST` | `/api/auth/login` | **Fix:** Rate-limit, prevent user enumeration, issue short-lived Access Token + HttpOnly Refresh Token (or HttpOnly session cookie only). |
| `POST` | `/api/auth/refresh-token` | **New:** Rotate refresh token and issue a fresh access token. |
| `POST` | `/api/auth/logout` | **Fix:** Clear cookies with matching `httpOnly`/`secure`/`sameSite` options and revoke refresh token in DB. |
| `PATCH` | `/api/auth/update-profile` | **New:** Update `name`, `phone`, and `avatar` (Cloudinary) for logged-in user (fixes non-working "Save Changes" in `Profile.jsx`). |
| `POST` | `/api/auth/forgot-password` | **Fix:** Return generic `200` message regardless of email existence; store **hashed** (`SHA-256`) reset token in DB; use `CLIENT_URL` env var cleanly. |
| `POST` | `/api/auth/reset-password/:token` | **Fix:** Hash incoming `:token` to match DB; validate password strength; invalidate active sessions/refresh tokens. |

### 4.2 Products, Search & Categories (`/api/products`)
| Method | Endpoint | Purpose & Status |
|---|---|---|
| `GET` | `/api/products` | **Fix/Replace `getAllProducts`:** Add server-side pagination (`page`, `limit`), category filter, price range, search (`$text` index or escaped regex), and sorting (`price`, `ratings`, `createdAt`). |
| `GET` | `/api/products/featured` | **New:** Return Flash Deals, Trending Products, and Deal of the Day for `Home.jsx`. |
| `GET` | `/api/products/categories` | **New:** Return active categories with product counts & images. |
| `POST` | `/api/products/createProduct` | **Fix:** Keep `verifyToken, roleBasedAccess("admin")`, validate inputs, restrict Multer file size & types. |
| `PUT` | `/api/products/updateProduct/:id` | **Fix:** **Add `roleBasedAccess("admin")`**; whitelist editable fields (do not spread `req.body`); handle new Cloudinary image uploads and clean up removed images. |
| `DELETE` | `/api/products/deleteProduct/:id` | **Fix:** **Add `roleBasedAccess("admin")`**; delete associated Cloudinary images or soft-delete (`isActive: false`) so past orders/carts don't break. |
| `POST` | `/api/products/submitReview/:id` | **Fix:** Verify the user actually purchased & received the product (verified buyer check), validate `1 <= rating <= 5`, allow editing/deleting own review. |

*(Remove or replace `backend/controlers/searchProduct.controler.js` which currently proxies `dummyjson.com`.)*

### 4.3 Cart & Wishlist (`/api/cart`, `/api/wishlist`)
| Method | Endpoint | Purpose & Status |
|---|---|---|
| `GET` | `/api/cart/user-cart` | Existing — also return server-computed `subtotal`, `shipping`, `tax`, `total`. |
| `POST` | `/api/cart/add-to-cart` | **Fix:** Validate `quantity >= 1` integer and check `existingQty + quantity <= product.stock`. |
| `PATCH` | `/api/cart/update-quantity` | **New:** Persist quantity updates (`{ productId, quantity }`) with stock validation; remove item if `quantity === 0`. |
| `POST` | `/api/cart/merge` | **New:** Merge guest `localStorage` cart into DB cart on login. |
| `DELETE` | `/api/cart/clear` | **New:** Clear user cart (also executed automatically inside order creation). |
| `GET` / `POST` / `DELETE` | `/api/wishlist`, `/api/wishlist/:productId` | **New:** Add/remove/list wishlist items (fixes `/wishlist` link in `Navbar.jsx` & `ProductDetails.jsx`). |

### 4.4 OCR & Smart List Parsing (`/api/ocr`)
| Method | Endpoint | Purpose & Status |
|---|---|---|
| `POST` | `/api/ocr/parse-list` | **New/Refactor `upload-ocr`:** Extract text with Azure OCR, parse items + quantities, fuzzy-match against `Product` catalog, and **return matched suggestions + unmatched lines WITHOUT mutating Cart yet**. Always delete temp file in `finally`. |
| `POST` | `/api/ocr/bulk-upload` | **Fix:** Validate `products` array, cap max items (e.g. 50), escape regex special chars or use MongoDB `$text` search, check `product.stock`, and add confirmed items to Cart. |

### 4.5 Coupons, Payments & Orders (`/api/coupons`, `/api/payment`, `/api/order`)
| Method | Endpoint | Purpose & Status |
|---|---|---|
| `POST` | `/api/coupons/apply` | **New:** Validate promo code (`IamHungry`, `FreshStart`, etc.), check expiry/min-cart/usage limit, return discount breakdown. |
| `POST` | `/api/payment/create-order` | **Fix `/api/payment/payment`:** Require `verifyToken`, compute payable amount **server-side** from cart/product IDs + coupon (never accept `price` from client), create Razorpay order. |
| `POST` | `/api/payment/verify` | **New:** Verify Razorpay `HMAC-SHA256` signature (`razorpay_order_id + "|" + razorpay_payment_id`) using `Razor_Sec_Key`. |
| `POST` | `/api/payment/webhook` | **New:** Razorpay server-to-server webhook (`payment.captured`, `payment.failed`, `refund.processed`) verified via `X-Razorpay-Signature` header (using raw body buffer). |
| `POST` | `/api/order/order` | **Fix:** Require verified payment (for `online` mode, verify signature or webhook state + check `razorpayOrder.amount`), use MongoDB **transaction / atomic `$inc` with `stock >= qty`**, deduct `product.stock` (NOT `product.quantity.value`), clear `Cart`, and trigger confirmation email **server-side**. |
| `PUT` | `/api/order/cancel-order/:orderId` | **Fix:** Restore `product.stock` atomically upon cancellation; initiate Razorpay refund if `paymentStatus === "paid"`. |
| `GET` | `/api/order/invoice/:orderId` | **New:** Return authoritative invoice JSON/PDF data for a user's order (used by `Placed.jsx` and `OrdersListing.jsx`). |

*(Remove `/api/order-email/sendconfirmationemail` as a public endpoint; send order emails internally from `orders.controller.js` after order creation.)*

### 4.6 Admin Operations (`/api/admin`)
| Method | Endpoint | Purpose & Status |
|---|---|---|
| `GET` | `/api/admin/dashboard-stats` | **New:** Revenue, order counts by status, low-stock products, user growth (`roleBasedAccess("admin")`). |
| `GET` | `/api/admin/orders` | **New:** Paginated list of all orders with filters (`shipmentStatus`, `paymentMode`, date range). |
| `PATCH` | `/api/admin/orders/:orderId/status` | **New:** Update `shipmentStatus` / `paymentStatus` and trigger customer email notification. |
| `GET` / `PATCH` | `/api/admin/users`, `/api/admin/users/:id` | **New:** Manage users (view, restore soft-deleted, ban/unban). |
| `POST` / `PATCH` / `DELETE` | `/api/admin/coupons` | **New:** Create and manage discount coupons. |

---

## 5. How to Secure ListKaro from Attackers

Below are the concrete vulnerabilities discovered in the current codebase and exactly how to fix each one.

### Priority 1: Critical (Fix Immediately Before Any Public Launch)

1. **Block Admin Privilege Escalation on Signup (`backend/controlers/user.controlers.js`)**
   - **Vulnerability:** `signup()` reads `role` from `req.body` and saves `role: role || "user"` in `PendingUser`, then copies `pendingUser.role` into `User` on verification. Anyone can send `{"role": "admin"}` to `/api/auth/signup` and gain full admin privileges.
   - **Fix:** Ignore `req.body.role` completely in `signup()`. Hardcode `role: "user"` in both `PendingUser` creation and `User` creation. Promote admins only via a secure database seed script or existing-admin-only endpoint.

2. **Enforce Admin Authorization on Product Mutation & Admin Routes (`backend/routers/products.route.js`, `backend/controlers/products.controler.js`, `frontend/src/App.jsx`)**
   - **Vulnerability:** `PUT /api/products/updateProduct/:id` and `DELETE /api/products/deleteProduct/:id` only check `verifyToken` — **missing `roleBasedAccess("admin")`**. Furthermore, `updateProduct` passes `{ ...req.body }` directly to `findByIdAndUpdate`, allowing mass assignment of `ratings`, `reviews`, `user`, etc. On the frontend, `/adminpanel` has no auth/role guard.
   - **Fix:**
     - Add `roleBasedAccess("admin")` to `PUT /updateProduct/:id` and `DELETE /deleteProduct/:id`.
     - Whitelist allowed fields explicitly in `updateProduct` (`name`, `description`, `price`, `category`, `stock`, `quantity`).
     - Wrap `/adminpanel` in a `<ProtectedAdminRoute>` component in React.

3. **Verify Razorpay Payment Signatures & Stop Trusting Client Prices (`backend/routers/payment_route.js`, `backend/controlers/orders.controller.js`)**
   - **Vulnerability:**
     1. `POST /api/payment/payment` has **no `verifyToken`**, creates Razorpay orders for any client-supplied `price` (even negative/zero or ₹1).
     2. `placeOrder` accepts `razorpayOrderId`, `razorpayPaymentId`, `razorpaySignature` and sets `paymentStatus: "paid"` **without verifying the cryptographic HMAC signature**! An attacker can send fake strings and receive paid orders for free.
   - **Fix:**
     - Protect `POST /api/payment/payment` with `verifyToken` and compute the order amount server-side from the database prices of the items (never trust `req.body.price`).
     - Verify Razorpay signature on the server before marking any order `"paid"`:
       ```js
       const expectedSignature = crypto
         .createHmac("sha256", process.env.Razor_Sec_Key)
         .update(`${razorpayOrderId}|${razorpayPaymentId}`)
         .digest("hex");
       if (!crypto.timingSafeEqual(Buffer.from(expectedSignature), Buffer.from(razorpaySignature))) {
         return res.status(400).json({ message: "Invalid payment signature" });
       }
       ```
     - Verify the Razorpay order's `amount` via Razorpay API (`instance.orders.fetch(razorpayOrderId)`) or store pending order mappings in DB, and implement a Razorpay webhook verified with `X-Razorpay-Signature`.

4. **Close the Unauthenticated Email Relay & HTML Injection Hole (`backend/nodemailer/orderEmail.js`)**
   - **Vulnerability:** `POST /api/order-email/sendconfirmationemail` has **zero authentication**, lets anyone send emails to arbitrary `to` addresses via your company Gmail credentials (`Company_Mail` / `Company_Pass`), and injects unescaped `name`, `address`, `items` directly into HTML (phishing & spam abuse, risking account suspension).
   - **Fix:** Remove the public `/api/order-email` HTTP route entirely. Trigger order confirmation emails internally on the server inside `placeOrder` after order verification, and HTML-escape all dynamic fields.

5. **Fix Atomic Inventory Deduction & Stock Race Conditions (`backend/controlers/orders.controller.js`)**
   - **Vulnerability:** `placeOrder` checks/decrements `product.quantity.value` (wrong field!) in a sequential loop and checks `totalAmount` **after** already saving decremented products—so a failing price check or concurrent checkout corrupts stock and enables overselling.
   - **Fix:** Validate all items & compute `calculatedTotal` *before* mutating anything, use MongoDB transactions (`mongoose.startSession()`), and perform atomic conditional updates:
     ```js
     const updated = await Product.findOneAndUpdate(
       { _id: productId, stock: { $gte: quantity } },
       { $inc: { stock: -quantity } },
       { new: true, session }
     );
     if (!updated) throw new Error(`Insufficient stock for ${product.name}`);
     ```

---

### Priority 2: High (Auth, Injection & File Upload Hardening)

6. **Eliminate NoSQL Operator Injection & ReDoS (`apiFunctionality.js`, `bulkUpload.controler.js`, `ocr.controler.js`, `user.controlers.js`)**
   - **Vulnerability:**
     - `APIFunctionality.filter()` passes `req.query` directly into `Product.find(queryCopy)` (attackers can pass `?price[$gt]=0` or `$where`).
     - `search()`, `bulkUploadProducts()`, and `extractProductDataFromImage()` interpolate raw strings into `new RegExp(...)` (ReDoS — CPU denial of service).
     - `login`, `forgotPassword`, `varifyEmail` pass `req.body` fields directly into Mongoose queries without asserting `typeof === "string"`.
   - **Fix:**
     - Validate all request bodies/params/queries with **Zod** or **Joi** (reject non-string objects in email/password/OTP fields).
     - Use `express-mongo-sanitize` (or strip keys starting with `$` or containing `.` recursively) and whitelist allowed filter fields in `APIFunctionality.filter()`.
     - Escape regex special characters (`str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")`) or use MongoDB `$text` indexes before building any `RegExp`.

7. **Add Rate Limiting & Brute-Force Protection (All Auth & Public Endpoints)**
   - **Vulnerability:** Zero rate limiting across the entire API (`backend/tests/stress-login.js` shows `/api/auth/login` can be hammered freely). `varifyEmail` checks a 6-digit OTP (`varificationOTP`) **without** scoping to an email and with **no max attempt limit**, allowing brute-forcing 1,000,000 combinations to hijack any pending signup!
   - **Fix:**
     - Install `express-rate-limit` (backed by Redis in multi-core/cluster or multi-instance production):
       - Global API limit (e.g., `100 req / 15 min` per IP).
       - Strict auth limit on `/login`, `/signup`, `/forgot-password`, `/verify-email` (e.g., `5–10 req / 15 min` per IP + email).
     - Require `{ email, code }` together in `verify-email`, generate OTPs with `crypto.randomInt(100000, 1000000)`, hash OTPs before saving, expire in **15 minutes** (matching the email template), and invalidate after 5 failed attempts.

8. **Harden Authentication & Stop Storing JWTs in `localStorage` (`authStore.js`, `generateTokenAndSetCookie.js`, `user.controlers.js`)**
   - **Vulnerability:**
     - The backend sets an `httpOnly` cookie **and** sends the raw JWT in JSON (`login`), which `authStore.js` stores in `localStorage.setItem("token", ...)`. Any XSS script can steal `localStorage` tokens.
     - Passwords reset tokens (`resetPasswordToken`) are stored in **plaintext** in MongoDB.
     - `JWT_SECRET` tokens remain valid for 7 days even after logout, password change, or account deletion.
     - `forgotPassword` and `checkIsEmailVerified` reveal whether an email exists (`"User not found"`), enabling user enumeration.
   - **Fix:**
     - Remove `token` from JSON login response and stop storing JWTs in `localStorage`; rely solely on `HttpOnly; Secure; SameSite` cookies (use `sameSite: "lax"` if frontend and backend share a root domain like `app.listkaro.com` + `api.listkaro.com`, or `"none"` with CSRF protection if cross-site).
     - Use short-lived Access Tokens (e.g. 15 min) + rotated Refresh Tokens stored hashed in DB (`tokenVersion` or refresh-token collection) so logout/password-change/soft-delete immediately revokes sessions.
     - Hash `resetPasswordToken` with `SHA-256` before storing in `User`, and return generic messages on login/forgot-password (`"If that email exists, a link was sent"`).
     - Enforce password policy server-side (matching `PasswordStrengthMeter.jsx`: min 8+ chars, upper/lower/number/special) — currently the backend accepts `"1"` as a password!

9. **Secure File Uploads (`ocr_route.js`, `ocr.controler.js`, `products.controler.js`)**
   - **Vulnerability:**
     - `ocr_route.js` uses `multer({ dest: 'uploads/' })` with **no file size limit** and **no file type check**; temp files are only deleted on success (`fs.unlinkSync(imagePath)` is skipped on errors, leaving orphaned files in `backend/uploads/`).
     - `products.controler.js` uses `multer.memoryStorage()` with **no file size limit** and **no file count/MIME limit** (attacker can upload 1 GB files to crash Node workers with Out-Of-Memory).
   - **Fix:**
     - Configure Multer `limits: { fileSize: 5 * 1024 * 1024, files: 5 }` and `fileFilter` allowing only `image/jpeg`, `image/png`, `image/webp`.
     - Validate file magic bytes (e.g. with `file-type`) before sending to Azure OCR or Cloudinary.
     - Always delete temp OCR files inside a `try { ... } finally { await fs.promises.unlink(imagePath).catch(() => {}); }` block.

---

### Priority 3: Medium & Infrastructure Hardening

10. **HTTP Security Headers, Body Limits & CORS (`backend/app.js`, `backend/config/cors.config.js`)**
    - Install `helmet()` in `app.js` (sets `X-Content-Type-Options`, `X-Frame-Options`, `HSTS`, `Referrer-Policy`, etc., and disables `X-Powered-By`).
    - Configure Content Security Policy (CSP) allowing only your frontend, Razorpay (`checkout.razorpay.com`), and Cloudinary domains.
    - Move `app.get("/health", ...)` **above** `app.use(errorHandleMiddleware)` in `app.js`.
    - In `cors.config.js`, validate exact origin whitelist; for state-changing cookie requests in cross-origin setups, add CSRF protection (double-submit token or custom header verification).

11. **Error Handling & Secrets Hygiene**
    - **Stop leaking internal errors:** In `user.controlers.js`, `products.controler.js`, and `orders.controller.js`, several `catch` blocks return raw `error.message` (which can leak Mongoose/DB internals). Return generic messages in production and log details server-side.
    - Fix `handleError.js` typo (`this.construtor` → `this.constructor`) and `error.js` status code (`11000` duplicate key should return `409 Conflict`, not `404`).
    - **Rotate & secure secrets:**
      - Add a root `.gitignore` covering `.env`, `backend/uploads/`, `.idea/`, `dist/`, `node_modules/`.
      - Remove hardcoded test credentials from `backend/tests/stress-login.js`.
      - Move `REACT_APP_RAZORPAY_KEY_ID` out of `frontend/src/rozorPay.js` into `import.meta.env.VITE_RAZORPAY_KEY_ID`, and unify `config.js` / `deploy-backend-url.js` into a single `VITE_API_URL` environment variable.
      - Ensure `MONGO_URI`, `JWT_SECRET`, `AZURE_KEY`, `Razor_Sec_Key`, `CLOUDINARY_API_SECRET`, `GOOGLE_REFRESH_TOKEN` are never committed to Git history (rotate any that were ever pushed).

12. **Server Process & Database Production Readiness (`backend/server.js`)**
    - **Cluster mode inside containers:** `server.js` forks `availableParallelism()` workers; on host-shared PaaS (Render/Railway), `availableParallelism()` may report host CPU cores (e.g., 32+) inside a 512 MB container, causing immediate OOM crashes. Make worker count configurable via `WEB_CONCURRENCY` (default `1` in containers).
    - **Graceful shutdown:** In `server.js`, `process.exit(0)` runs synchronously outside `server.close(...)`, killing active requests. Move `await mongoose.connection.close()` and `process.exit(0)` inside the `server.close(() => ...)` callback.
    - **Database indexes:** Add explicit MongoDB indexes on `Order({ userId: 1, createdAt: -1 })`, `Cart({ userId: 1 })`, `Addresses({ userId: 1 })`, and `Product({ category: 1 })` + text index on `Product({ name: "text", description: "text" })`.

---

## 6. Recommended Production Launch Roadmap

1. **Phase 1 — Security & Stability (Must-do before exposing URL publicly):**
   - Strip `role` from signup; add `roleBasedAccess("admin")` to product update/delete; protect `/api/payment/*`; verify Razorpay HMAC signature + server-side price calculation; delete public `/api/order-email`; fix `stock` vs `quantity.value` atomic deduction; add `helmet`, `express-rate-limit`, Zod validation, Multer limits, and `finally` temp-file cleanup.
2. **Phase 2 — Fix Broken Wiring & Core Shopping Flow:**
   - Fix all mismatched `/api/*` URLs across `OrderSummary.jsx`, `OrdersListing.jsx`, `TrackShipment.jsx`, `Profile.jsx`, `NewsLetter.jsx`, `Placed.jsx`, and `authStore.js`.
   - Fix `Products.jsx` `?search=` query, add missing routes (`/wishlist`, `/invoice/:orderId`, category redirects), persist cart quantities in DB, clear cart on order placement, and make OCR a two-step preview → confirm flow.
3. **Phase 3 — Real Product & Admin Operations:**
   - Implement Admin Order Management, Dashboard Analytics, Coupon engine, Razorpay Webhook, server-triggered transactional emails, and Cloudinary cleanup.
4. **Phase 4 — Observability & Testing:**
   - Add structured logging (`pino` / `winston`), error tracking (Sentry), automated integration tests for auth, checkout, signature verification, and stock concurrency (Vitest + Supertest + `mongodb-memory-server`, which are already installed in `backend/package.json`).
