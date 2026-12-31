import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  createProduct,
  updateProduct,
} from "../src/modules/products/product.controller.js";
import Product from "../src/modules/products/product.model.js";
import Category from "../src/modules/category/category.model.js";
import cloudinary from "../src/config/cloudinary.js";

vi.mock("../src/modules/products/product.model.js", () => ({
  default: {
    create: vi.fn(),
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

vi.mock("../src/modules/category/category.model.js", () => ({
  default: {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
  },
}));

vi.mock("../src/config/cloudinary.js", () => ({
  default: {
    uploader: {
      upload_stream: vi.fn(),
    },
  },
}));

const VALID_PROD_ID = "67a123456789abcdef012345";
const VALID_CAT_ID = "67b123456789abcdef012345";

const createMockRes = () => ({
  status: vi.fn().mockReturnThis(),
  json: vi.fn().mockReturnThis(),
  set: vi.fn().mockReturnThis(),
});

describe("Product Controller - updateProduct", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("updates all editable product fields including partial sellingUnit, stock, category, isActive, and uploaded images", async () => {
    const existingProduct = {
      _id: VALID_PROD_ID,
      name: "Old Tomatoes",
      description: "Old desc",
      price: 30,
      category: VALID_CAT_ID,
      sellingUnit: { value: 1, unit: "kg" },
      stock: { value: 10, unit: "kg" },
      image: [{ public_id: "old_img", url: "https://example.com/old.jpg" }],
      isActive: true,
    };

    Product.findById.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValueOnce(existingProduct),
    });

    Category.findOne.mockResolvedValueOnce({
      _id: VALID_CAT_ID,
      name: "Vegetables",
      slug: "vegetables",
    });

    cloudinary.uploader.upload_stream.mockImplementation((_opts, cb) => ({
      end: () =>
        cb(null, {
          public_id: "new_img",
          secure_url: "https://example.com/new.jpg",
        }),
    }));

    const updatedDoc = {
      ...existingProduct,
      name: "Fresh Tomatoes",
      description: "Juicy farm tomatoes",
      price: 45,
      sellingUnit: { value: 500, unit: "g" },
      stock: { value: 25, unit: "kg" },
      image: [{ public_id: "new_img", url: "https://example.com/new.jpg" }],
      isActive: false,
    };

    Product.findByIdAndUpdate.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValueOnce(updatedDoc),
    });

    Category.find.mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        lean: vi.fn().mockResolvedValueOnce([
          { _id: VALID_CAT_ID, name: "Vegetables", slug: "vegetables" },
        ]),
      }),
    });

    const req = {
      params: { id: VALID_PROD_ID },
      body: {
        name: " Fresh Tomatoes ",
        description: " Juicy farm tomatoes ",
        price: "45",
        category: "Vegetables",
        "sellingUnit[value]": "500",
        "sellingUnit[unit]": "g",
        "stock[value]": "25",
        isActive: "false",
      },
      files: [{ buffer: Buffer.from("fake-image") }],
    };
    const res = createMockRes();

    await updateProduct(req, res, vi.fn());

    expect(Product.findByIdAndUpdate).toHaveBeenCalledWith(
      VALID_PROD_ID,
      {
        name: "Fresh Tomatoes",
        description: "Juicy farm tomatoes",
        price: 45,
        isActive: false,
        category: VALID_CAT_ID,
        sellingUnit: { value: 500, unit: "g" },
        stock: { value: 25, unit: "kg" },
        image: [{ public_id: "new_img", url: "https://example.com/new.jpg" }],
      },
      { new: true, runValidators: true },
    );

    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        message: "Product updated successfully",
        data: expect.objectContaining({
          name: "Fresh Tomatoes",
          price: 45,
          category: "Vegetables",
          stock: 25,
          sellingUnit: { value: 500, unit: "g" },
        }),
      }),
    );
  });

  it("returns 400 when no valid update fields or files are provided", async () => {
    Product.findById.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValueOnce({
        _id: VALID_PROD_ID,
        sellingUnit: { value: 1, unit: "kg" },
        stock: { value: 10, unit: "kg" },
      }),
    });

    const res = createMockRes();
    await updateProduct(
      { params: { id: VALID_PROD_ID }, body: {}, files: [] },
      res,
      vi.fn(),
    );

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "No valid fields provided for update",
    });
    expect(Product.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it("returns 404 when product does not exist", async () => {
    Product.findById.mockReturnValueOnce({
      lean: vi.fn().mockResolvedValueOnce(null),
    });

    const res = createMockRes();
    await updateProduct(
      { params: { id: VALID_PROD_ID }, body: { price: 50 } },
      res,
      vi.fn(),
    );

    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({
      success: false,
      message: "Product not found",
    });
  });

  it("creates a product with dozen unit for sellingUnit and stock", async () => {
    Category.findOne.mockResolvedValueOnce({
      _id: VALID_CAT_ID,
      name: "Fruits",
      slug: "fruits",
    });
    cloudinary.uploader.upload_stream.mockImplementation((_opts, cb) => ({
      end: () =>
        cb(null, {
          public_id: "banana_img",
          secure_url: "https://example.com/banana.jpg",
        }),
    }));

    const createdDoc = {
      _id: VALID_PROD_ID,
      name: "Banana",
      description: "Fresh yellow bananas",
      price: 60,
      category: VALID_CAT_ID,
      sellingUnit: { value: 1, unit: "dozen" },
      stock: { value: 20, unit: "dozen" },
      image: [{ public_id: "banana_img", url: "https://example.com/banana.jpg" }],
    };
    Product.create.mockResolvedValueOnce(createdDoc);
    Category.find.mockReturnValueOnce({
      select: vi.fn().mockReturnValueOnce({
        lean: vi.fn().mockResolvedValueOnce([
          { _id: VALID_CAT_ID, name: "Fruits", slug: "fruits" },
        ]),
      }),
    });

    const req = {
      user: { _id: "67c123456789abcdef012345" },
      files: [{ buffer: Buffer.from("img") }],
      body: {
        name: "Banana",
        description: "Fresh yellow bananas",
        price: "60",
        category: "Fruits",
        "sellingUnit[value]": "1",
        "sellingUnit[unit]": "dozen",
        "stock[value]": "20",
      },
    };
    const res = createMockRes();

    await createProduct(req, res, vi.fn());

    expect(Product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        sellingUnit: { value: 1, unit: "dozen" },
        stock: { value: 20, unit: "dozen" },
      }),
    );
    expect(res.status).toHaveBeenCalledWith(201);
  });
});
