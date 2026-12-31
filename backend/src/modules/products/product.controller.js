import mongoose from "mongoose";
import Product from "./product.model.js";
import Category from "../category/category.model.js";
import cloudinary from "../../config/cloudinary.js";
import APIFeatures from "../../utils/apiFeatures.js";
import AppError from "../../utils/appError.js";
import asyncHandler from "../../middlewares/asyncHandler.js";

const ALLOWED_UNITS = new Set([
  "kg",
  "g",
  "gram",
  "litre",
  "ml",
  "pcs",
  "pack",
  "packet",
  "pouch",
  "bottle",
  "box",
  "jar",
  "can",
  "dozen",
]);
const UNIT_ALIASES = {
  gm: "gram",
  grams: "gram",
  kilogram: "kg",
  kilograms: "kg",
  kgs: "kg",
  l: "litre",
  ltr: "litre",
  liter: "litre",
  liters: "litre",
  litres: "litre",
  millilitre: "ml",
  milliliters: "ml",
  pc: "pcs",
  piece: "pcs",
  pieces: "pcs",
  unit: "pcs",
  units: "pcs",
  packs: "pack",
  packets: "packet",
  pouches: "pouch",
  bottles: "bottle",
  boxes: "box",
  jars: "jar",
  cans: "can",
  dozens: "dozen",
};

const normalizeUnit = (rawUnit, fallback = "pcs") => {
  const cleaned = String(rawUnit ?? "")
    .trim()
    .toLowerCase();
  const mapped = UNIT_ALIASES[cleaned] || cleaned;
  return ALLOWED_UNITS.has(mapped) ? mapped : fallback;
};

const extractUnitValue = (body, prefix) =>
  body?.[prefix]?.value ??
  body?.[`${prefix}.value`] ??
  body?.[`${prefix}[value]`];

const extractUnitName = (body, prefix) =>
  body?.[prefix]?.unit ?? body?.[`${prefix}.unit`] ?? body?.[`${prefix}[unit]`];

const parseBooleanInput = (value) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return null;
};

const uploadImagesToCloudinary = (files = []) =>
  Promise.all(
    files.map(
      (file) =>
        new Promise((resolve, reject) => {
          cloudinary.uploader
            .upload_stream({ resource_type: "image" }, (error, result) => {
              if (error) {
                console.error("Cloudinary upload error:", error);
                reject(error);
              } else {
                resolve({
                  public_id: result.public_id,
                  url: result.secure_url,
                });
              }
            })
            .end(file.buffer);
        }),
    ),
  );

const resolveCategoryId = async (categoryInput) => {
  if (!categoryInput) return null;
  const raw = String(categoryInput).trim();
  if (!raw) return null;

  if (mongoose.Types.ObjectId.isValid(raw)) {
    return new mongoose.Types.ObjectId(raw);
  }

  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  let categoryDoc = await Category.findOne({
    $or: [
      { slug },
      { name: { $regex: `^${escapeRegex(raw)}$`, $options: "i" } },
    ],
  });

  if (!categoryDoc) {
    categoryDoc = await Category.create({
      name: raw,
      slug: slug || raw.toLowerCase(),
    });
  }

  return categoryDoc._id;
};

const formatProductForResponse = (product, categoryNameMap = new Map()) => {
  if (!product) return product;
  const plain =
    typeof product.toObject === "function"
      ? product.toObject()
      : { ...product };

  const unitSource = plain.sellingUnit?.unit
    ? plain.sellingUnit
    : plain.quantity?.unit
      ? plain.quantity
      : { value: 1, unit: "pcs" };

  const sellingUnit = {
    value: Number(unitSource.value) > 0 ? Number(unitSource.value) : 1,
    unit: normalizeUnit(unitSource.unit, "pcs"),
  };

  const stockValue =
    plain.stock && typeof plain.stock === "object"
      ? Number(plain.stock.value ?? 0)
      : Number(plain.stock ?? 0);
  const stockUnit =
    plain.stock && typeof plain.stock === "object" && plain.stock.unit
      ? normalizeUnit(plain.stock.unit, sellingUnit.unit)
      : sellingUnit.unit;

  let categoryName = plain.categoryName;
  let categoryId = plain.categoryId || null;

  if (!categoryName) {
    if (plain.category && typeof plain.category === "object") {
      if (plain.category.name) {
        categoryName = plain.category.name;
        categoryId = String(plain.category._id || categoryId || "");
      } else {
        const key = String(plain.category);
        categoryName = categoryNameMap.get(key) || "Grocery";
        categoryId = key;
      }
    } else if (typeof plain.category === "string") {
      if (mongoose.Types.ObjectId.isValid(plain.category)) {
        categoryId = plain.category;
        categoryName = categoryNameMap.get(plain.category) || "Grocery";
      } else {
        categoryName = plain.category;
      }
    } else {
      categoryName = "Grocery";
    }
  }

  return {
    ...plain,
    category: categoryName,
    ...(categoryId ? { categoryId: String(categoryId) } : {}),
    sellingUnit,
    quantity: sellingUnit,
    stock: stockValue,
    stockDetails: {
      value: stockValue,
      unit: stockUnit,
    },
  };
};

const hydrateProductsCategories = async (products = []) => {
  const categoryIds = Array.from(
    new Set(
      products
        .map((p) => p?.category)
        .filter(
          (cat) =>
            cat &&
            (cat instanceof mongoose.Types.ObjectId ||
              (typeof cat === "string" &&
                mongoose.Types.ObjectId.isValid(cat))),
        )
        .map((cat) => String(cat)),
    ),
  );

  const categoryNameMap = new Map();
  if (categoryIds.length > 0) {
    const docs = await Category.find({ _id: { $in: categoryIds } })
      .select("name slug")
      .lean();
    for (const doc of docs) {
      categoryNameMap.set(String(doc._id), doc.name);
    }
  }

  return products.map((p) => formatProductForResponse(p, categoryNameMap));
};

export const createProduct = asyncHandler(async (req, res) => {
  try {
    if (!req.files || req.files.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "No image uploaded" });
    }

    const { name, description, price, category, stock } = req.body;
    const rawUnitVal =
      extractUnitValue(req.body, "sellingUnit") ??
      extractUnitValue(req.body, "quantity");
    const rawUnitName =
      extractUnitName(req.body, "sellingUnit") ??
      extractUnitName(req.body, "quantity");
    const rawStockVal = extractUnitValue(req.body, "stock") ?? stock;
    const rawStockUnit = extractUnitName(req.body, "stock") ?? rawUnitName;

    if (
      !name?.trim() ||
      !description?.trim() ||
      !price ||
      !category?.trim() ||
      rawStockVal === undefined ||
      rawStockVal === "" ||
      !rawUnitVal ||
      !rawUnitName?.trim()
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Please fill all required fields" });
    }

    const categoryId = await resolveCategoryId(category);
    if (!categoryId) {
      return res
        .status(400)
        .json({ success: false, message: "Valid category is required" });
    }

    const sellingUnitValue = Number(rawUnitVal);
    const sellingUnitName = normalizeUnit(rawUnitName, "");
    const stockValue = Number(rawStockVal);
    const stockUnitName = normalizeUnit(rawStockUnit, sellingUnitName);

    if (
      !Number.isFinite(sellingUnitValue) ||
      sellingUnitValue <= 0 ||
      !sellingUnitName ||
      !Number.isFinite(stockValue) ||
      stockValue < 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid stock or selling unit values",
      });
    }

    const imageFiles = await uploadImagesToCloudinary(req.files);

    const product = await Product.create({
      name,
      description,
      price: Number(price),
      category: categoryId,
      stock: {
        value: stockValue,
        unit: stockUnitName,
      },
      image: imageFiles,
      sellingUnit: {
        value: sellingUnitValue,
        unit: sellingUnitName,
      },
      user: req.user._id,
    });

    const [formattedProduct] = await hydrateProductsCategories([product]);
    res.set("Location", `/api/v1/products/${product._id}`);
    res.status(201).json({
      success: true,
      product: formattedProduct,
      data: formattedProduct,
    });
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

  const allProducts = await apiFeatures.query.lean();

  if (!allProducts || allProducts.length === 0) {
    return next(new AppError("No products found", 404));
  }

  const formattedProducts = await hydrateProductsCategories(allProducts);

  res.status(200).json({
    success: true,
    totalProduct: formattedProducts.length,
    message: "Products fetched successfully",
    data: formattedProducts,
  });
});

const escapeRegex = (str) => String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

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

  const preLookupMatch = { isActive: { $ne: false } };

  const parsedMinPrice = Number(minPrice);
  const parsedMaxPrice = Number(maxPrice);
  if (
    (minPrice !== undefined &&
      minPrice !== "" &&
      !Number.isNaN(parsedMinPrice)) ||
    (maxPrice !== undefined && maxPrice !== "" && !Number.isNaN(parsedMaxPrice))
  ) {
    preLookupMatch.price = {};
    if (
      minPrice !== undefined &&
      minPrice !== "" &&
      !Number.isNaN(parsedMinPrice)
    ) {
      preLookupMatch.price.$gte = Math.max(0, parsedMinPrice);
    }
    if (
      maxPrice !== undefined &&
      maxPrice !== "" &&
      !Number.isNaN(parsedMaxPrice)
    ) {
      preLookupMatch.price.$lte = Math.max(0, parsedMaxPrice);
    }
  }

  const parsedMinRating = Number(minRating);
  if (
    minRating !== undefined &&
    minRating !== "" &&
    !Number.isNaN(parsedMinRating) &&
    parsedMinRating > 0
  ) {
    preLookupMatch.ratings = { $gte: parsedMinRating };
  }

  const postLookupMatch = {};
  const searchTerm = (search || keyword || "").trim();
  if (searchTerm) {
    const safeRegex = { $regex: escapeRegex(searchTerm), $options: "i" };
    postLookupMatch.$or = [
      { name: safeRegex },
      { description: safeRegex },
      { _categoryName: safeRegex },
    ];
  }

  if (inStock === "true") {
    postLookupMatch._stockValue = { $gt: 0 };
  }

  const categoryMatch = {};
  const trimmedCategory = category ? category.trim() : "";
  if (trimmedCategory && trimmedCategory.toLowerCase() !== "all") {
    if (mongoose.Types.ObjectId.isValid(trimmedCategory)) {
      categoryMatch.$or = [
        { category: new mongoose.Types.ObjectId(trimmedCategory) },
        { category: trimmedCategory },
      ];
    } else {
      const catRegex = {
        $regex: `^${escapeRegex(trimmedCategory)}$`,
        $options: "i",
      };
      categoryMatch.$or = [
        { _categoryName: catRegex },
        { _categorySlug: trimmedCategory.toLowerCase() },
      ];
    }
  }

  const isPaginated = page !== undefined || limit !== undefined;
  const currentPage = Math.max(1, parseInt(page, 10) || 1);
  const perPage = Math.min(48, Math.max(1, parseInt(limit, 10) || 12));
  const sortCriteria = SORT_OPTIONS[sort] || SORT_OPTIONS.featured;

  const productItemsStages = [
    ...(Object.keys(categoryMatch).length > 0
      ? [{ $match: categoryMatch }]
      : []),
    { $sort: sortCriteria },
    ...(isPaginated
      ? [{ $skip: (currentPage - 1) * perPage }, { $limit: perPage }]
      : []),
    { $project: { _categoryDoc: 0 } },
  ];

  const [aggResult, priceStats] = await Promise.all([
    Product.aggregate([
      { $match: preLookupMatch },
      {
        $lookup: {
          from: "categories",
          localField: "category",
          foreignField: "_id",
          as: "_categoryDoc",
        },
      },
      {
        $addFields: {
          _categoryName: {
            $cond: [
              { $eq: [{ $type: "$category" }, "string"] },
              "$category",
              {
                $ifNull: [
                  { $arrayElemAt: ["$_categoryDoc.name", 0] },
                  "Others",
                ],
              },
            ],
          },
          _categorySlug: {
            $toLower: {
              $cond: [
                { $eq: [{ $type: "$category" }, "string"] },
                "$category",
                {
                  $ifNull: [
                    { $arrayElemAt: ["$_categoryDoc.slug", 0] },
                    "others",
                  ],
                },
              ],
            },
          },
          _stockValue: {
            $cond: [
              { $eq: [{ $type: "$stock" }, "object"] },
              { $ifNull: ["$stock.value", 0] },
              { $ifNull: ["$stock", 0] },
            ],
          },
        },
      },
      ...(Object.keys(postLookupMatch).length > 0
        ? [{ $match: postLookupMatch }]
        : []),
      {
        $facet: {
          products: productItemsStages,
          totalCount: [
            ...(Object.keys(categoryMatch).length > 0
              ? [{ $match: categoryMatch }]
              : []),
            { $count: "count" },
          ],
          categoryFacets: [
            {
              $group: {
                _id: "$_categorySlug",
                name: { $first: "$_categoryName" },
                count: { $sum: 1 },
              },
            },
            { $sort: { count: -1, name: 1 } },
          ],
        },
      },
    ]),
    Product.aggregate([
      { $match: { isActive: { $ne: false } } },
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

  const facetResult = aggResult[0] || {};
  const rawProducts = facetResult.products || [];
  const total = facetResult.totalCount?.[0]?.count || 0;
  const categoryFacets = facetResult.categoryFacets || [];

  const products = rawProducts.map((item) => {
    const { _categoryName, _categorySlug, _stockValue, ...rest } = item;
    return formatProductForResponse({
      ...rest,
      categoryName: _categoryName,
      categoryId:
        rest.category instanceof mongoose.Types.ObjectId
          ? String(rest.category)
          : undefined,
    });
  });

  const totalPages = isPaginated ? Math.max(1, Math.ceil(total / perPage)) : 1;
  const stats = priceStats[0] || { min: 0, max: 0, totalAll: total };

  res.set("Cache-Control", "public, max-age=60");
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
      totalMatchingWithoutCategory: categoryFacets.reduce(
        (sum, c) => sum + c.count,
        0,
      ),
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

const parseJsonObject = (value) => {
  if (value && typeof value === "object") return value;
  if (typeof value === "string" && value.trim().startsWith("{")) {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  }
  return null;
};

const readUnitPart = (body, keys, part) => {
  for (const key of keys) {
    const obj = parseJsonObject(body?.[key]);
    const val =
      obj?.[part] ?? body?.[`${key}.${part}`] ?? body?.[`${key}[${part}]`];
    if (val !== undefined && val !== null && String(val).trim() !== "") {
      return val;
    }
  }
  return undefined;
};

const mergeUnitUpdate = (
  body,
  keys,
  existingField,
  fallbackUnit = "pcs",
  allowScalar = false,
) => {
  const existingObj =
    existingField && typeof existingField === "object"
      ? existingField
      : { value: Number(existingField ?? 0), unit: fallbackUnit };

  let rawVal = readUnitPart(body, keys, "value");
  if (
    rawVal === undefined &&
    allowScalar &&
    typeof body?.[keys[0]] !== "object" &&
    !String(body?.[keys[0]] ?? "").trim().startsWith("{") &&
    String(body?.[keys[0]] ?? "").trim() !== ""
  ) {
    rawVal = body?.[keys[0]];
  }
  const rawUnit = readUnitPart(body, keys, "unit");

  if (rawVal === undefined && rawUnit === undefined) return undefined;

  const value =
    rawVal !== undefined ? Number(rawVal) : Number(existingObj.value ?? 0);
  const unit =
    rawUnit !== undefined
      ? normalizeUnit(rawUnit, "")
      : normalizeUnit(existingObj.unit, fallbackUnit);

  if (!Number.isFinite(value) || value < 0) {
    throw new AppError(`Invalid ${keys[0]} value (${rawVal})`, 400);
  }
  if (!unit) {
    throw new AppError(
      `Invalid ${keys[0]} unit "${rawUnit}". Allowed: ${Array.from(ALLOWED_UNITS).join(", ")}`,
      400,
    );
  }
  return { value, unit };
};

const resolveUpdatedImages = async (req, existingImages = []) => {
  if (Array.isArray(req.files) && req.files.length > 0) {
    const uploaded = await uploadImagesToCloudinary(req.files);
    const append =
      String(req.body?.imageAction || "").toLowerCase() === "append";
    return append ? [...existingImages, ...uploaded] : uploaded;
  }
  if (req.body?.image === undefined) return undefined;

  const parsed =
    typeof req.body.image === "string"
      ? JSON.parse(req.body.image)
      : req.body.image;
  const valid = Array.isArray(parsed)
    ? parsed
        .filter((img) => img?.public_id && img?.url)
        .map((img) => ({
          public_id: String(img.public_id).trim(),
          url: String(img.url).trim(),
        }))
    : [];

  if (valid.length === 0) {
    throw new AppError(
      "Product image must be a non-empty array with public_id and url",
      400,
    );
  }
  return valid;
};

const buildProductUpdatePayload = async (
  body = {},
  existingProduct,
  reqFiles,
) => {
  const updates = {};

  // 1. Basic scalar fields (ignore blank strings from form-data)
  if (body.name !== undefined && String(body.name).trim() !== "") {
    updates.name = String(body.name).trim();
  }
  if (
    body.description !== undefined &&
    String(body.description).trim() !== ""
  ) {
    updates.description = String(body.description).trim();
  }
  if (body.price !== undefined && String(body.price).trim() !== "") {
    updates.price = Number(body.price);
  }

  if (body.isActive !== undefined && String(body.isActive).trim() !== "") {
    const isActive = parseBooleanInput(body.isActive);
    if (isActive === null)
      throw new AppError("isActive must be a boolean", 400);
    updates.isActive = isActive;
  }

  // 2. Category (ObjectId or name)
  if (body.category !== undefined && String(body.category).trim() !== "") {
    const categoryId = await resolveCategoryId(body.category);
    if (!categoryId) throw new AppError("Valid category is required", 400);
    updates.category = categoryId;
  }

  // 3. Selling unit & stock (full or partial update)
  const sellingUnit = mergeUnitUpdate(
    body,
    ["sellingUnit", "quantity"],
    existingProduct.sellingUnit || existingProduct.quantity,
  );
  if (sellingUnit) {
    if (sellingUnit.value <= 0) {
      throw new AppError("sellingUnit value must be greater than 0", 400);
    }
    updates.sellingUnit = sellingUnit;
  }

  const stock = mergeUnitUpdate(
    body,
    ["stock"],
    existingProduct.stock,
    updates.sellingUnit?.unit || existingProduct.sellingUnit?.unit || "pcs",
    true,
  );
  if (stock) updates.stock = stock;

  // 4. Images (uploaded files or JSON array)
  const images = await resolveUpdatedImages(
    { body, files: reqFiles },
    existingProduct.image,
  );
  if (images) updates.image = images;

  return updates;
};

export const updateProduct = async (req, res, next) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid product ID",
      });
    }

    const existingProduct = await Product.findById(req.params.id).lean();
    if (!existingProduct) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const body = req.body || {};
    const updatePayload = await buildProductUpdatePayload(
      body,
      existingProduct,
      req.files,
    );

    if (!updatePayload || Object.keys(updatePayload).length === 0) {
      return res.status(400).json({
        success: false,
        message: "No valid fields provided for update",
      });
    }
    const updatedProduct = await Product.findByIdAndUpdate(
      req.params.id,
      updatePayload,
      { new: true, runValidators: true },
    ).lean();
    if (!updatedProduct) {
      return res.status(404).json({
        success: false,
        message: "Product not found after update",
      });
    }

    const [formattedProduct] = await hydrateProductsCategories([
      updatedProduct,
    ]);
    res.status(200).json({
      success: true,
      message: "Product updated successfully",
      data: formattedProduct,
    });
  } catch (error) {
    if (error instanceof AppError) {
      return res.status(error.statusCode).json({
        success: false,
        message: error.message,
      });
    }
    if (error.name === "ValidationError") {
      const firstError = Object.values(error.errors)[0].message;
      return res.status(400).json({
        success: false,
        message: firstError,
      });
    }
    if (error instanceof SyntaxError) {
      return res.status(400).json({
        success: false,
        message: "Invalid JSON format in image field",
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
    const product = await Product.findById(req.params.id).lean();
    if (!product) {
      return next(new AppError("Product not found", 404));
    }
    const [formattedProduct] = await hydrateProductsCategories([product]);
    res.set("Cache-Control", "public, max-age=60");
    res.status(200).json({
      success: true,
      message: "Product fetched successfully",
      data: formattedProduct,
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
      return res.status(409).json({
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
