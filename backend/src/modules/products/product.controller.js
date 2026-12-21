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

const escapeRegex = (str) =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const SORT_OPTIONS = {
  featured: { ratings: -1, noOfReviews: -1, createdAt: -1 },
  popular: { noOfReviews: -1, ratings: -1, createdAt: -1 },
  rating_desc: { ratings: -1, noOfReviews: -1 },
  price_asc: { price: 1, _id: 1 },
  price_desc: { price: -1, _id: 1 },
  newest: { createdAt: -1, _id: -1 },
};

export const getAllProducts = asyncHandler(async (req, res) => {
  const {
    search,
    keyword,
    category,
    minPrice,
    maxPrice,
    minRating,
    inStock,
    sort = "featured",
    page,
    limit,
  } = req.query;

  const baseFilter = {};
  const searchTerm = (search || keyword || "").trim();
  if (searchTerm) {
    const safeRegex = { $regex: escapeRegex(searchTerm), $options: "i" };
    baseFilter.$or = [
      { name: safeRegex },
      { description: safeRegex },
      { category: safeRegex },
    ];
  }

  const parsedMinPrice = Number(minPrice);
  const parsedMaxPrice = Number(maxPrice);
  if (
    (minPrice !== undefined && minPrice !== "" && !Number.isNaN(parsedMinPrice)) ||
    (maxPrice !== undefined && maxPrice !== "" && !Number.isNaN(parsedMaxPrice))
  ) {
    baseFilter.price = {};
    if (minPrice !== undefined && minPrice !== "" && !Number.isNaN(parsedMinPrice)) {
      baseFilter.price.$gte = Math.max(0, parsedMinPrice);
    }
    if (maxPrice !== undefined && maxPrice !== "" && !Number.isNaN(parsedMaxPrice)) {
      baseFilter.price.$lte = Math.max(0, parsedMaxPrice);
    }
  }

  const parsedMinRating = Number(minRating);
  if (minRating !== undefined && minRating !== "" && !Number.isNaN(parsedMinRating) && parsedMinRating > 0) {
    baseFilter.ratings = { $gte: parsedMinRating };
  }

  if (inStock === "true") {
    baseFilter.stock = { $gt: 0 };
  }

  const productFilter = { ...baseFilter };
  if (category && category.trim() !== "" && category.trim().toLowerCase() !== "all") {
    productFilter.category = {
      $regex: `^${escapeRegex(category.trim())}$`,
      $options: "i",
    };
  }

  const isPaginated = page !== undefined || limit !== undefined;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const perPage = Math.min(48, Math.max(1, parseInt(limit, 10) || 12));
  const sortCriteria = SORT_OPTIONS[sort] || SORT_OPTIONS.featured;

  const productsQuery = Product.find(productFilter).sort(sortCriteria).lean();
  if (isPaginated) {
    productsQuery.skip((currentPage - 1) * perPage).limit(perPage);
  }

  const [products, total, categoryFacets, priceStats] = await Promise.all([
    productsQuery,
    Product.countDocuments(productFilter),
    Product.aggregate([
      { $match: baseFilter },
      {
        $group: {
          _id: { $toLower: { $ifNull: ["$category", "others"] } },
          name: { $first: { $ifNull: ["$category", "Others"] } },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1, name: 1 } },
    ]),
    Product.aggregate([
      {
        $group: {
          _id: null,
          min: { $min: "$price" },
          max: { $max: "$price" },
          totalAll: { $sum: 1 },
        },
      },
    ]),
  ]);

  const totalPages = isPaginated ? Math.max(1, Math.ceil(total / perPage)) : 1;
  const stats = priceStats[0] || { min: 0, max: 0, totalAll: total };

  res.status(200).json({
    success: true,
    message: "Products found successfully.",
    data: products,
    pagination: {
      total,
      page: isPaginated ? currentPage : 1,
      limit: isPaginated ? perPage : total || products.length,
      totalPages,
      hasNextPage: isPaginated && currentPage < totalPages,
      hasPrevPage: isPaginated && currentPage > 1,
    },
    facets: {
      totalAll: stats.totalAll,
      totalMatchingWithoutCategory: categoryFacets.reduce((sum, c) => sum + c.count, 0),
      priceRange: {
        min: Math.floor(stats.min || 0),
        max: Math.ceil(stats.max || 0),
      },
      categories: categoryFacets.map((c) => ({
        name: c.name,
        slug: c._id,
        count: c.count,
      })),
    },
  });
});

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
