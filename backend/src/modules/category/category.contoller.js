import Category from "./category.model.js";
import cloudinary from "../../config/cloudinary.js";
import asyncHandler from "../../middlewares/asyncHandler.js";

const escapeRegex = (str) =>
  String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildCategorySlug = (value) =>
  String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const parseBooleanFlag = (value, fallback = true) => {
  if (typeof value === "boolean") return value;
  if (typeof value === "string") {
    const normalized = value.trim().toLowerCase();
    if (normalized === "true") return true;
    if (normalized === "false") return false;
  }
  return fallback;
};

const uploadCategoryImage = (file) =>
  new Promise((resolve, reject) => {
    cloudinary.uploader
      .upload_stream({ resource_type: "image" }, (error, result) => {
        if (error) {
          reject(error);
        } else {
          resolve({ public_id: result.public_id, url: result.secure_url });
        }
      })
      .end(file.buffer);
  });

export const addCategory = asyncHandler(async (req, res) => {
  const { name, slug, description, image, isActive } = req.body || {};

  const normalizedName = String(name ?? "").trim();
  if (!normalizedName) {
    return res.status(400).json({
      success: false,
      message: "Category name is required",
    });
  }

  const normalizedSlug = buildCategorySlug(slug || normalizedName);
  if (!normalizedSlug) {
    return res.status(400).json({
      success: false,
      message: "A valid category slug could not be generated from the name",
    });
  }

  const existingCategory = await Category.findOne({
    $or: [
      { slug: normalizedSlug },
      { name: { $regex: `^${escapeRegex(normalizedName)}$`, $options: "i" } },
    ],
  }).lean();

  if (existingCategory) {
    return res.status(409).json({
      success: false,
      message: "Category with this name or slug already exists",
    });
  }

  let imagePayload;
  if (req.file?.buffer) {
    imagePayload = await uploadCategoryImage(req.file);
  } else if (image && typeof image === "object" && image.url) {
    imagePayload = {
      public_id: image.public_id ? String(image.public_id).trim() : undefined,
      url: String(image.url).trim(),
    };
  } else if (typeof image === "string" && image.trim()) {
    imagePayload = { url: image.trim() };
  }

  const categoryData = {
    name: normalizedName,
    slug: normalizedSlug,
    ...(description !== undefined && String(description).trim()
      ? { description: String(description).trim() }
      : {}),
    ...(imagePayload ? { image: imagePayload } : {}),
    ...(isActive !== undefined
      ? { isActive: parseBooleanFlag(isActive, true) }
      : {}),
  };

  const category = await Category.create(categoryData);

  res.set("Location", `/api/v1/categories/${category._id}`);
  return res.status(201).json({
    success: true,
    message: "Category added successfully",
    data: category,
  });
});

export const getAllCategories = asyncHandler(async (req, res) => {
  const filter =
    req.query?.includeInactive === "true" ? {} : { isActive: true };
  const categories = await Category.find(filter).sort({ name: 1 }).lean();

  res.set("Cache-Control", "public, max-age=60");
  return res.status(200).json({
    success: true,
    message: "Categories fetched successfully",
    totalCategories: categories.length,
    data: categories,
  });
});
