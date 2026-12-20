import express from "express";
import { searchProduct } from "./search.controller.js";

const router = express.Router();

router.get("/searchProducts", searchProduct);

export default router;
