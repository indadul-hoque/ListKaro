import { Router } from "express";

import searchRoutes from "../modules/products/search.routes.js";
import productRoutes from "../modules/products/product.routes.js";
import ocrRoutes from "../modules/ocr/ocr.routes.js";
import authRoutes from "../modules/auth/auth.routes.js";
import newsletterRoutes from "../modules/newsletter/newsletter.routes.js";
import paymentRoutes from "../modules/orders/payment.routes.js";
import orderRoutes from "../modules/orders/order.routes.js";
import orderEmailRoutes from "../modules/orders/orderEmail.routes.js";
import cartRoutes from "../modules/cart/cart.routes.js";
import addressRoutes from "../modules/addresses/address.routes.js";
import categoryRoutes from "../modules/category/category.route.js";

const router = Router();

router.use("/search", searchRoutes);
router.use("/products", productRoutes);
router.use("/ocr", ocrRoutes);
router.use("/auth", authRoutes);
router.use("/newsletter", newsletterRoutes);
router.use("/payments", paymentRoutes);
router.use("/orders", orderRoutes);
router.use("/order-emails", orderEmailRoutes);
router.use("/cart", cartRoutes);
router.use("/addresses", addressRoutes);
router.use("/categories", categoryRoutes);

export default router;
