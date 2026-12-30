import express from "express";
import { searchProduct } from "./search.controller.js";

const router = express.Router();

router.get("/products", searchProduct);

export default router;
