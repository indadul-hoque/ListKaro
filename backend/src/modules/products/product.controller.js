import Product from "./product.model.js";
import cloudinary from "../../config/cloudinary.js";
import APIFeatures from "../../utils/apiFeatures.js";
import AppError from "../../utils/appError.js";
import asyncHandler from "../../middlewares/asyncHandler.js";

export const createProduct = asyncHandler(async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ success: false, message: "No image uploaded" });
    }

    const {
      name,
      description,
      price,
      category,
      stock,
      ["quantity.value"]: quantityValue,
      ["quantity.unit"]: quantityUnit,
    } = req.body;

    if (
      !name?.trim() ||
      !description?.trim() ||
      !price ||
      !category?.trim() ||
      !stock ||
      !quantityValue ||
      !quantityUnit?.trim()
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Please fill all required fields" });
    }

    const imageFiles = await Promise.all(
      req.files.map(
        (file) =>
          new Promise((resolve, reject) => {
            cloudinary.uploader
              .upload_stream({ resource_type: "image" }, (error, result) => {
                if (error) {
                  console.error("Cloudinary upload error:", error);
                  reject(error);
                } else {
                  resolve({ public_id: result.public_id, url: result.secure_url });
                }
              })
              .end(file.buffer);
          }),
      ),
    );

    const product = await Product.create({
      name,
      description,
      price: Number(price),
      category,
      stock: Number(stock),
      image: imageFiles,
      quantity: {
        value: Number(quantityValue),
        unit: quantityUnit,
      },
      user: req.user._id,
    });

    res.status(201).json({ success: true, product });
  } catch (error) {
    console.error("Server Error:", error);
    res
      .status(500)
      .json({ success: false, message: error.message || "Server Error" });
  }
});

export const searchProductsByKeyword = asyncHandler(async (req, res, next) => {
  const apiFeatures = new APIFeatures(Product.find(), req.query)
    .search()
    .filter();

  const allProducts = await apiFeatures.query;

  if (!allProducts || allProducts.length === 0) {
    return next(new AppError("No products found", 404));
  }

  res.status(200).json({
    success: true,
    totalProduct: allProducts.length,
    message: "Products fetched successfully",
    data: allProducts,
  });
});

export const getAllProducts = async (req, res, next) => {
  try {
    const products = await Product.find();
    if (!products) {
      return next(new AppError("Products not found", 404));
    }
    res.status(200).json({
      success: true,
      message: "Products found successfully.",
      data: products,
    });
  } catch (error) {
    next(error);
  }
};

export const updateProduct = async (req, res, next) => {
  try {
    const allowedFields = ["name", "description", "price", "category", "stock"];
    const updatedFields = {};

    for (const field of allowedFields) {
      if (req.body[field] !== undefined) {
        updatedFields[field] = req.body[field];
      }
    }

    if (req.body["quantity.value"] && req.body["quantity.unit"]) {
      updatedFields.quantity = {
        value: req.body["quantity.value"],
        unit: req.body["quantity.unit"],
      };
    }

    const updatedProduct = await Product.findByIdAndUpdate(
      req.params.id,
      updatedFields,
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedProduct) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Product updated successfully",
      data: updatedProduct,
    });
  } catch (error) {
    if (error.name === "ValidationError") {
      const firstError = Object.values(error.errors)[0].message;
      return res.status(400).json({
        success: false,
        message: firstError,
      });
    }

    console.error("Update product error:", error);
    next(error);
  }
};

export const deleteProduct = async (req, res, next) => {
  try {
    const product = await Product.findByIdAndDelete(req.params.id);
    if (!product) {
      return next(new AppError("Product not found", 404));
    }
    res.status(200).json({
      success: true,
      message: "Product deleted successfully",
      data: product,
    });
  } catch (error) {
    next(error);
  }
};

export const getSingleProduct = async (req, res, next) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return next(new AppError("Product not found", 404));
    }
    res.status(200).json({
      success: true,
      message: "Product fetched successfully",
      data: product,
    });
  } catch (error) {
    next(error);
  }
};

export const submitReview = async (req, res) => {
  try {
    const { rating, comment } = req.body;
    const productId = req.params.id;

    if (!rating || !comment?.trim()) {
      return res
        .status(400)
        .json({ success: false, message: "Rating and comment are required" });
    }

    const product = await Product.findById(productId);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found" });
    }

    const alreadyReviewed = product.reviews.find(
      (review) => review.user.toString() === req.user._id.toString(),
    );

    if (alreadyReviewed) {
      return res.status(400).json({
        success: false,
        message: "You have already reviewed this product",
      });
    }

    const newReview = {
      user: req.user._id,
      name: req.user.name,
      rating: Number(rating),
      comment,
    };

    product.reviews.push(newReview);
    product.noOfReviews = product.reviews.length;
    product.ratings = Number(
      (
        product.reviews.reduce((acc, review) => acc + review.rating, 0) /
        product.reviews.length
      ).toFixed(2),
    );

    await product.save();

    res.status(201).json({
      success: true,
      message: "Review submitted successfully",
      data: newReview,
    });
  } catch (error) {
    console.error("Error submitting review:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};
